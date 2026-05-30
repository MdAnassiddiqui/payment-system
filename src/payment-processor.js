/**
 * Core payment processor
 * Orchestrates payment processing with retry logic, concurrency control, and error handling
 */

const { v4: uuidv4 } = require('uuid');
const {
  ValidationError,
  IdempotencyError,
  MaxRetriesExceededError,
  GatewayError,
} = require('./error-handler');
const Logger = require('./logger');
const PaymentStore = require('./payment-store');
const RetryHandler = require('./retry-handler');
const GatewaySimulator = require('./gateway-simulator');

class PaymentProcessor {
  constructor(options = {}) {
    this.store = new PaymentStore();
    this.gateway = new GatewaySimulator(options.gateway || {});
    this.retryHandler = new RetryHandler(options.retry || {});
    this.logger = new Logger('PaymentProcessor');
    this.webhookCallbacks = new Map(); // Store pending webhook callbacks
    this.webhookTimeout = options.webhookTimeout || 10000; // 10 seconds
  }

  /**
   * Initiate a payment
   * Returns payment with idempotency support
   */
  async initiatePayment(paymentRequest) {
    this.logger.info('Payment initiation requested', {
      amount: paymentRequest.amount,
      idempotencyKey: paymentRequest.idempotencyKey,
    });

    // Validate request
    this._validatePaymentRequest(paymentRequest);

    // Check for idempotency - return existing payment if found
    if (paymentRequest.idempotencyKey) {
      const existingPayment = this.store.getPaymentByIdempotencyKey(paymentRequest.idempotencyKey);
      if (existingPayment) {
        this.logger.info('Idempotent request - returning existing payment', {
          paymentId: existingPayment.id,
          idempotencyKey: paymentRequest.idempotencyKey,
        });
        return existingPayment;
      }
    }

    // Create new payment
    const paymentId = uuidv4();
    const payment = this.store.createPayment({
      id: paymentId,
      idempotencyKey: paymentRequest.idempotencyKey,
      amount: paymentRequest.amount,
      currency: paymentRequest.currency,
      maxAttempts: paymentRequest.maxAttempts || this.retryHandler.maxAttempts,
      metadata: paymentRequest.metadata || {},
    });

    // Start async processing
    this._processPaymentAsync(payment).catch(error => {
      this.logger.error('Async payment processing failed', error, { paymentId });
    });

    return payment;
  }

  /**
   * Process payment asynchronously with retry logic
   */
  async _processPaymentAsync(payment) {
    const lockId = this.store.acquireLock(payment.id);

    try {
      // Update to PROCESSING state
      this.store.updatePaymentState(payment.id, 'PROCESSING', {
        description: 'Payment processing started',
      });

      // Attempt to process with retry logic
      const result = await this.retryHandler.executeWithRetry(
        () => this.gateway.processPayment({
          id: payment.id,
          amount: payment.amount,
          currency: payment.currency,
        }),
        {
          onRetry: (info) => {
            this.logger.warn('Retrying payment processing', {
              paymentId: payment.id,
              attempt: info.attempt,
              nextDelayMs: info.delay,
              error: info.error,
            });
          },
        }
      );

      // Success
      this.store.updatePaymentState(payment.id, 'SUCCESS', {
        description: 'Payment processed successfully',
        metadata: {
          transactionId: result.transactionId,
          gatewayTimestamp: result.timestamp,
        },
      });

      this.logger.info('Payment processed successfully', {
        paymentId: payment.id,
        transactionId: result.transactionId,
        attempts: this.store.getPayment(payment.id).attempt,
      });
    } catch (error) {
      await this._handlePaymentFailure(payment.id, error);
    } finally {
      this.store.releaseLock(payment.id, lockId);
    }
  }

  /**
   * Handle payment failure with appropriate state transitions
   */
  async _handlePaymentFailure(paymentId, error) {
    const payment = this.store.getPayment(paymentId);

    if (payment.attempt >= payment.maxAttempts) {
      // Max retries exceeded
      this.store.updatePaymentState(paymentId, 'FAILED', {
        description: `Payment failed after ${payment.attempt} attempts: ${error.message}`,
        metadata: { error: error.code || 'UNKNOWN_ERROR' },
      });

      this.logger.error('Payment failed - max retries exceeded', error, {
        paymentId,
        attempts: payment.attempt,
        maxAttempts: payment.maxAttempts,
      });

      throw new MaxRetriesExceededError(
        `Payment processing failed after ${payment.maxAttempts} attempts`,
        payment.maxAttempts
      );
    }

    // If retryable, transition back to PENDING for retry
    if (error.retryable !== false) {
      this.store.updatePaymentState(paymentId, 'PENDING', {
        description: `Payment processing failed, will retry: ${error.message}`,
        metadata: { error: error.code || 'UNKNOWN_ERROR' },
      });

      this.logger.warn('Payment processing failed, scheduled for retry', {
        paymentId,
        attempt: payment.attempt,
        maxAttempts: payment.maxAttempts,
        error: error.message,
      });

      // Schedule retry
      const delayMs = this.retryHandler.calculateDelay(payment.attempt);
      setTimeout(() => {
        const currentPayment = this.store.getPayment(paymentId);
        if (currentPayment.state === 'PENDING') {
          this._processPaymentAsync(currentPayment).catch(err => {
            this.logger.error('Scheduled retry failed', err, { paymentId });
          });
        }
      }, delayMs);
    } else {
      // Non-retryable error
      this.store.updatePaymentState(paymentId, 'FAILED', {
        description: `Payment failed with non-retryable error: ${error.message}`,
        metadata: { error: error.code || 'UNKNOWN_ERROR' },
      });

      this.logger.error('Payment failed - non-retryable error', error, { paymentId });
    }
  }

  /**
   * Get payment status
   */
  getPaymentStatus(paymentId) {
    return this.store.getPayment(paymentId);
  }

  /**
   * Handle webhook callback from external payment gateway
   * Supports idempotent processing of duplicate callbacks
   */
  async handleWebhookCallback(paymentId, callbackData) {
    this.logger.info('Webhook callback received', {
      paymentId,
      callbackState: callbackData.state,
    });

    // Validate callback data
    if (!callbackData.state || !['success', 'failed', 'pending'].includes(callbackData.state.toLowerCase())) {
      throw new ValidationError('Invalid callback state');
    }

    // Try to acquire lock - if payment is being processed, queue the callback
    if (this.store.isLocked(paymentId)) {
      this.logger.info('Payment is locked, queueing webhook callback', { paymentId });
      return this._queueWebhookCallback(paymentId, callbackData);
    }

    const lockId = this.store.acquireLock(paymentId, 5000); // Short timeout for webhook handling

    try {
      const payment = this.store.processWebhookCallback(paymentId, callbackData);
      this.logger.info('Webhook callback processed', { paymentId, newState: payment.state });
      return payment;
    } finally {
      this.store.releaseLock(paymentId, lockId);

      // Process any queued callbacks
      await this._processQueuedCallbacks(paymentId);
    }
  }

  /**
   * Queue webhook callback for later processing
   */
  _queueWebhookCallback(paymentId, callbackData) {
    if (!this.webhookCallbacks.has(paymentId)) {
      this.webhookCallbacks.set(paymentId, []);
    }
    this.webhookCallbacks.get(paymentId).push(callbackData);

    // Set timeout to discard old callbacks
    setTimeout(() => {
      const callbacks = this.webhookCallbacks.get(paymentId);
      if (callbacks && callbacks.length > 0) {
        this.webhookCallbacks.delete(paymentId);
      }
    }, this.webhookTimeout);

    return { queued: true, paymentId };
  }

  /**
   * Process queued webhook callbacks
   */
  async _processQueuedCallbacks(paymentId) {
    const callbacks = this.webhookCallbacks.get(paymentId);
    if (!callbacks || callbacks.length === 0) {
      return;
    }

    this.logger.debug('Processing queued webhook callbacks', { paymentId, count: callbacks.length });

    while (callbacks.length > 0) {
      const callback = callbacks.shift();
      try {
        await this.handleWebhookCallback(paymentId, callback);
      } catch (error) {
        this.logger.error('Failed to process queued callback', error, { paymentId });
      }
    }

    if (callbacks.length === 0) {
      this.webhookCallbacks.delete(paymentId);
    }
  }

  /**
   * Manually retry a failed payment
   */
  async retryPayment(paymentId) {
    this.logger.info('Manual retry requested', { paymentId });

    const payment = this.store.getPayment(paymentId);

    if (payment.state !== 'FAILED') {
      throw new ValidationError(`Cannot retry payment in ${payment.state} state`);
    }

    if (payment.attempt >= payment.maxAttempts) {
      // Reset attempt counter to allow retry
      payment.attempt = payment.maxAttempts - 1;
    }

    // Reset to PENDING and start processing
    this.store.updatePaymentState(paymentId, 'PENDING', {
      description: 'Payment manually retried',
    });

    await this._processPaymentAsync(this.store.getPayment(paymentId));

    return this.store.getPayment(paymentId);
  }

  /**
   * Validate payment request
   */
  _validatePaymentRequest(request) {
    if (!request.amount || request.amount <= 0) {
      throw new ValidationError('Amount must be greater than 0');
    }

    if (!request.currency || request.currency.length !== 3) {
      throw new ValidationError('Currency must be a 3-letter code');
    }

    if (request.maxAttempts && (request.maxAttempts < 1 || request.maxAttempts > 10)) {
      throw new ValidationError('Max attempts must be between 1 and 10');
    }
  }

  /**
   * Get system statistics
   */
  getStatistics() {
    return {
      payments: this.store.getStatistics(),
      gateway: this.gateway.getStatistics(),
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Get all payments (for monitoring)
   */
  getAllPayments() {
    return this.store.getAllPayments();
  }

  /**
   * Clear all data (for testing)
   */
  clear() {
    this.store.clear();
    this.gateway.clear();
    this.webhookCallbacks.clear();
    this.logger.debug('Payment processor cleared');
  }
}

module.exports = PaymentProcessor;
