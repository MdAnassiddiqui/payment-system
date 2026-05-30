/**
 * Payment store with concurrency control
 * Manages payment state with prevention of parallel processing
 */

const { ConcurrencyError, PaymentNotFoundError } = require('./error-handler');
const Logger = require('./logger');

class PaymentStore {
  constructor() {
    this.payments = new Map();
    this.locks = new Map(); // Track processing locks to prevent concurrent modification
    this.idempotencyKeys = new Map(); // Track idempotency keys to prevent duplicates
    this.logger = new Logger('PaymentStore');
  }

  /**
   * Create a new payment
   */
  createPayment(paymentData) {
    const payment = {
      id: paymentData.id,
      idempotencyKey: paymentData.idempotencyKey,
      amount: paymentData.amount,
      currency: paymentData.currency,
      state: 'PENDING',
      attempt: 0,
      maxAttempts: paymentData.maxAttempts || 3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metadata: paymentData.metadata || {},
      events: [
        {
          timestamp: new Date().toISOString(),
          state: 'PENDING',
          description: 'Payment initiated',
        },
      ],
    };

    this.payments.set(payment.id, payment);

    // Track idempotency key
    if (paymentData.idempotencyKey) {
      this.idempotencyKeys.set(paymentData.idempotencyKey, payment.id);
    }

    this.logger.info('Payment created', {
      paymentId: payment.id,
      amount: payment.amount,
      idempotencyKey: payment.idempotencyKey,
    });

    return payment;
  }

  /**
   * Get payment by ID
   */
  getPayment(paymentId) {
    const payment = this.payments.get(paymentId);
    if (!payment) {
      throw new PaymentNotFoundError(paymentId);
    }
    return this._deepClone(payment);
  }

  /**
   * Get payment by idempotency key
   */
  getPaymentByIdempotencyKey(idempotencyKey) {
    const paymentId = this.idempotencyKeys.get(idempotencyKey);
    if (paymentId) {
      return this.getPayment(paymentId);
    }
    return null;
  }

  /**
   * Acquire lock for payment processing
   * Prevents concurrent modification of the same payment
   */
  acquireLock(paymentId, timeoutMs = 30000) {
    if (this.locks.has(paymentId)) {
      throw new ConcurrencyError(
        `Payment ${paymentId} is already being processed. Cannot acquire lock.`
      );
    }

    const lockId = Math.random().toString(36).substr(2, 9);
    const lockTimer = setTimeout(() => {
      this.locks.delete(paymentId);
      this.logger.warn('Lock released due to timeout', { paymentId, lockId });
    }, timeoutMs);

    this.locks.set(paymentId, { lockId, lockTimer });

    this.logger.debug('Lock acquired', { paymentId, lockId });

    return lockId;
  }

  /**
   * Release lock for payment
   */
  releaseLock(paymentId, lockId) {
    const lock = this.locks.get(paymentId);
    if (lock && lock.lockId === lockId) {
      clearTimeout(lock.lockTimer);
      this.locks.delete(paymentId);
      this.logger.debug('Lock released', { paymentId, lockId });
      return true;
    }
    return false;
  }

  /**
   * Check if payment is locked
   */
  isLocked(paymentId) {
    return this.locks.has(paymentId);
  }

  /**
   * Update payment state with validation
   */
  updatePaymentState(paymentId, newState, details = {}) {
    const payment = this.payments.get(paymentId);
    if (!payment) {
      throw new PaymentNotFoundError(paymentId);
    }

    const validTransitions = {
      PENDING: ['PROCESSING', 'FAILED'],
      PROCESSING: ['SUCCESS', 'FAILED', 'PENDING'],
      SUCCESS: [],
      FAILED: ['PENDING', 'PROCESSING'], // Allow retry
    };

    const allowedTransitions = validTransitions[payment.state] || [];
    if (!allowedTransitions.includes(newState)) {
      this.logger.warn('Invalid state transition attempted', {
        paymentId,
        currentState: payment.state,
        targetState: newState,
      });
      // Log but don't fail - idempotent behavior for certain transitions
      return payment;
    }

    const previousState = payment.state;
    payment.state = newState;
    payment.updatedAt = new Date().toISOString();

    // Increment attempt count when transitioning to PROCESSING or FAILED
    if (newState === 'PROCESSING' || (newState === 'FAILED' && previousState !== 'FAILED')) {
      payment.attempt += 1;
    }

    // Add event to history
    payment.events.push({
      timestamp: new Date().toISOString(),
      state: newState,
      previousState,
      description: details.description || `Payment transitioned to ${newState}`,
      details: details.metadata || {},
    });

    this.logger.info('Payment state updated', {
      paymentId,
      previousState,
      newState,
      attempt: payment.attempt,
      description: details.description,
    });

    return payment;
  }

  /**
   * Handle webhook callback - ensures idempotent processing
   */
  processWebhookCallback(paymentId, callbackData) {
    const payment = this.payments.get(paymentId);
    if (!payment) {
      throw new PaymentNotFoundError(paymentId);
    }

    // Check if we've already processed this callback
    const callbackSignature = JSON.stringify(callbackData);
    const isDuplicate = payment.events.some(
      event => event.webhookSignature === callbackSignature && event.timestamp > new Date(Date.now() - 5000).toISOString()
    );

    if (isDuplicate) {
      this.logger.debug('Duplicate webhook callback detected', { paymentId });
      return payment;
    }

    // Handle conflicting states
    if (payment.state === 'SUCCESS' && callbackData.state === 'FAILED') {
      this.logger.warn('Webhook callback conflicts with current state', {
        paymentId,
        currentState: payment.state,
        callbackState: callbackData.state,
      });
      // Prefer the existing SUCCESS state over the callback
      return payment;
    }

    // Update state based on callback
    const newState = callbackData.state.toUpperCase();
    const updatedPayment = this.updatePaymentState(paymentId, newState, {
      description: `Webhook callback received: ${callbackData.message}`,
      metadata: { webhookData: callbackData },
    });

    // Mark this callback as processed
    const lastEvent = updatedPayment.events[updatedPayment.events.length - 1];
    lastEvent.webhookSignature = callbackSignature;

    return updatedPayment;
  }

  /**
   * Get all payments (for monitoring/debugging)
   */
  getAllPayments() {
    return Array.from(this.payments.values()).map(p => this._deepClone(p));
  }

  /**
   * Get payment statistics
   */
  getStatistics() {
    const payments = Array.from(this.payments.values());
    const stats = {
      total: payments.length,
      byState: {
        PENDING: 0,
        PROCESSING: 0,
        SUCCESS: 0,
        FAILED: 0,
      },
      averageRetries: 0,
      lockedPayments: this.locks.size,
    };

    payments.forEach(p => {
      stats.byState[p.state]++;
    });

    if (stats.total > 0) {
      stats.averageRetries = payments.reduce((sum, p) => sum + p.attempt, 0) / stats.total;
    }

    return stats;
  }

  /**
   * Deep clone payment object
   */
  _deepClone(payment) {
    return JSON.parse(JSON.stringify(payment));
  }

  /**
   * Clear all data (for testing)
   */
  clear() {
    this.payments.clear();
    this.locks.clear();
    this.idempotencyKeys.clear();
    this.logger.debug('Store cleared');
  }
}

module.exports = PaymentStore;
