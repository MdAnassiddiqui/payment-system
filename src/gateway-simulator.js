/**
 * External payment gateway simulator
 * Simulates real-world gateway behavior with random outcomes, delays, and failures
 */

const { TimeoutError, GatewayError } = require('./error-handler');
const Logger = require('./logger');

class GatewaySimulator {
  constructor(options = {}) {
    this.successRate = options.successRate || 0.85; // 85% success rate by default
    this.failureRate = options.failureRate || 0.10; // 10% failure rate
    this.timeoutRate = options.timeoutRate || 0.05; // 5% timeout rate
    this.minDelayMs = options.minDelayMs || 100;
    this.maxDelayMs = options.maxDelayMs || 2000;
    this.timeoutMs = options.timeoutMs || 5000;
    this.logger = new Logger('GatewaySimulator');
    this.callCount = 0;
    this.requestHistory = [];
  }

  /**
   * Simulate processing a payment through external gateway
   */
  async processPayment(paymentData) {
    this.callCount++;
    const requestId = Math.random().toString(36).substr(2, 9);
    const startTime = Date.now();

    this.logger.debug('Gateway request initiated', {
      requestId,
      amount: paymentData.amount,
      currency: paymentData.currency,
    });

    try {
      // Simulate processing with timeout
      const result = await Promise.race([
        this._processPaymentInternal(paymentData, requestId),
        this._createTimeout(this.timeoutMs, requestId),
      ]);

      const duration = Date.now() - startTime;
      this.logger.info('Gateway request completed', {
        requestId,
        result: result.status,
        duration,
      });

      this.requestHistory.push({
        requestId,
        paymentId: paymentData.id,
        status: result.status,
        duration,
        timestamp: new Date().toISOString(),
      });

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger.error('Gateway request failed', error, {
        requestId,
        duration,
      });

      this.requestHistory.push({
        requestId,
        paymentId: paymentData.id,
        status: 'ERROR',
        error: error.message,
        duration,
        timestamp: new Date().toISOString(),
      });

      throw error;
    }
  }

  /**
   * Internal payment processing with simulated outcomes
   */
  async _processPaymentInternal(paymentData, requestId) {
    // Simulate network delay
    const delay = this._randomDelay(this.minDelayMs, this.maxDelayMs);
    await this._sleep(delay);

    const rand = Math.random();

    // Determine outcome based on configured rates
    if (rand < this.successRate) {
      return {
        status: 'SUCCESS',
        transactionId: `TXN-${Date.now()}-${requestId}`,
        timestamp: new Date().toISOString(),
        amount: paymentData.amount,
        currency: paymentData.currency,
      };
    }

    if (rand < this.successRate + this.failureRate) {
      // Simulate gateway failure
      const failureReasons = [
        'Insufficient funds',
        'Card declined',
        'Invalid card number',
        'Fraud detected',
        'Daily limit exceeded',
      ];
      const reason = failureReasons[Math.floor(Math.random() * failureReasons.length)];

      throw new GatewayError(`Payment failed: ${reason}`, true);
    }

    // Timeout scenario
    throw new TimeoutError('Gateway request timeout');
  }

  /**
   * Create timeout promise
   */
  _createTimeout(ms, requestId) {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        reject(new TimeoutError(`Request ${requestId} timed out after ${ms}ms`));
      }, ms);
    });
  }

  /**
   * Random delay between min and max
   */
  _randomDelay(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  /**
   * Sleep utility
   */
  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get gateway statistics
   */
  getStatistics() {
    const successCount = this.requestHistory.filter(r => r.status === 'SUCCESS').length;
    const failureCount = this.requestHistory.filter(r => r.status === 'ERROR').length;
    const totalRequests = this.requestHistory.length;

    return {
      totalRequests: this.callCount,
      processedRequests: totalRequests,
      successCount,
      failureCount,
      successRate: totalRequests > 0 ? (successCount / totalRequests) * 100 : 0,
      averageDuration: totalRequests > 0
        ? this.requestHistory.reduce((sum, r) => sum + r.duration, 0) / totalRequests
        : 0,
      lastRequests: this.requestHistory.slice(-10),
    };
  }

  /**
   * Simulate specific outcome for testing
   */
  setOutcome(paymentId, outcome) {
    // This can be used for testing specific scenarios
    this.forcedOutcomes = this.forcedOutcomes || {};
    this.forcedOutcomes[paymentId] = outcome;
  }

  /**
   * Clear history (for testing)
   */
  clear() {
    this.callCount = 0;
    this.requestHistory = [];
    this.forcedOutcomes = {};
    this.logger.debug('Gateway simulator cleared');
  }
}

module.exports = GatewaySimulator;
