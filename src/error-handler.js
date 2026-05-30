/**
 * Custom error classes for payment processing system
 */

class PaymentError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'PaymentError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

class ValidationError extends PaymentError {
  constructor(message) {
    super(message, 'VALIDATION_ERROR', 400);
    this.name = 'ValidationError';
  }
}

class IdempotencyError extends PaymentError {
  constructor(message, existingPaymentId) {
    super(message, 'IDEMPOTENCY_ERROR', 409);
    this.name = 'IdempotencyError';
    this.existingPaymentId = existingPaymentId;
  }
}

class ConcurrencyError extends PaymentError {
  constructor(message) {
    super(message, 'CONCURRENCY_ERROR', 409);
    this.name = 'ConcurrencyError';
  }
}

class GatewayError extends PaymentError {
  constructor(message, retryable = true) {
    super(message, 'GATEWAY_ERROR', 502);
    this.name = 'GatewayError';
    this.retryable = retryable;
  }
}

class TimeoutError extends GatewayError {
  constructor(message = 'Gateway request timeout') {
    super(message, true);
    this.name = 'TimeoutError';
  }
}

class MaxRetriesExceededError extends PaymentError {
  constructor(message, attempts) {
    super(message, 'MAX_RETRIES_EXCEEDED', 502);
    this.name = 'MaxRetriesExceededError';
    this.attempts = attempts;
  }
}

class PaymentNotFoundError extends PaymentError {
  constructor(paymentId) {
    super(`Payment not found: ${paymentId}`, 'PAYMENT_NOT_FOUND', 404);
    this.name = 'PaymentNotFoundError';
    this.paymentId = paymentId;
  }
}

class InvalidStateTransitionError extends PaymentError {
  constructor(currentState, targetState) {
    super(
      `Invalid state transition from ${currentState} to ${targetState}`,
      'INVALID_STATE_TRANSITION',
      400
    );
    this.name = 'InvalidStateTransitionError';
    this.currentState = currentState;
    this.targetState = targetState;
  }
}

module.exports = {
  PaymentError,
  ValidationError,
  IdempotencyError,
  ConcurrencyError,
  GatewayError,
  TimeoutError,
  MaxRetriesExceededError,
  PaymentNotFoundError,
  InvalidStateTransitionError,
};
