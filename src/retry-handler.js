/**
 * Retry handler with exponential backoff strategy
 * Handles retry logic for failed payment processing attempts
 */

class RetryHandler {
  constructor(options = {}) {
    this.maxAttempts = options.maxAttempts || 3;
    this.initialDelayMs = options.initialDelayMs || 100;
    this.maxDelayMs = options.maxDelayMs || 5000;
    this.backoffMultiplier = options.backoffMultiplier || 2;
    this.jitterFactor = options.jitterFactor || 0.1; // 10% jitter
  }

  /**
   * Calculate delay with exponential backoff and jitter
   */
  calculateDelay(attemptNumber) {
    if (attemptNumber <= 0) {
      return 0;
    }

    // Exponential backoff: initialDelay * (multiplier ^ (attempt - 1))
    let delay = this.initialDelayMs * Math.pow(this.backoffMultiplier, attemptNumber - 1);

    // Cap at max delay
    delay = Math.min(delay, this.maxDelayMs);

    // Add jitter to prevent thundering herd
    const jitter = delay * this.jitterFactor * (Math.random() * 2 - 1);
    delay = Math.max(0, delay + jitter);

    return Math.floor(delay);
  }

  /**
   * Determine if error is retryable
   */
  isRetryable(error) {
    // Don't retry if explicitly marked as non-retryable
    if (error.retryable === false) {
      return false;
    }

    // Retry on gateway errors, timeouts, and network errors
    const retryableErrors = [
      'GATEWAY_ERROR',
      'TimeoutError',
      'TIMEOUT_ERROR',
      'ECONNREFUSED',
      'ECONNRESET',
      'ETIMEDOUT',
    ];

    return retryableErrors.some(
      type => error.code === type || error.name === type || error.message.includes(type)
    );
  }

  /**
   * Execute function with retry logic
   */
  async executeWithRetry(fn, context = {}) {
    let lastError;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;

        if (!this.isRetryable(error) || attempt === this.maxAttempts) {
          throw error;
        }

        const delay = this.calculateDelay(attempt);
        context.onRetry?.({
          attempt,
          delay,
          error: error.message,
        });

        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw lastError;
  }

  /**
   * Get retry metadata for tracking
   */
  getRetryMetadata(attemptNumber) {
    return {
      attempt: attemptNumber,
      maxAttempts: this.maxAttempts,
      isRetryableAttempt: attemptNumber < this.maxAttempts,
      nextRetryDelayMs: this.calculateDelay(attemptNumber + 1),
    };
  }
}

module.exports = RetryHandler;
