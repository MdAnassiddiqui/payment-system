/**
 * Comprehensive tests for payment processing system
 */

const PaymentProcessor = require('../src/payment-processor');
const PaymentStore = require('../src/payment-store');
const GatewaySimulator = require('../src/gateway-simulator');
const RetryHandler = require('../src/retry-handler');
const {
  ValidationError,
  ConcurrencyError,
  PaymentNotFoundError,
  MaxRetriesExceededError,
} = require('../src/error-handler');

describe('Payment Processing System', () => {
  let processor;

  beforeEach(() => {
    processor = new PaymentProcessor({
      gateway: { successRate: 0.85 },
      retry: { maxAttempts: 3, initialDelayMs: 50, maxDelayMs: 200 },
    });
  });

  afterEach(() => {
    processor.clear();
  });

  describe('Payment Initiation', () => {
    test('should initiate a valid payment', async () => {
      const payment = await processor.initiatePayment({
        amount: 100.50,
        currency: 'USD',
        idempotencyKey: 'test-001',
      });

      expect(payment).toBeDefined();
      expect(payment.state).toBe('PENDING');
      expect(payment.amount).toBe(100.50);
      expect(payment.currency).toBe('USD');
      expect(payment.idempotencyKey).toBe('test-001');
    });

    test('should validate payment amount', async () => {
      await expect(
        processor.initiatePayment({
          amount: -100,
          currency: 'USD',
        })
      ).rejects.toThrow(ValidationError);

      await expect(
        processor.initiatePayment({
          amount: 0,
          currency: 'USD',
        })
      ).rejects.toThrow(ValidationError);
    });

    test('should validate currency format', async () => {
      await expect(
        processor.initiatePayment({
          amount: 100,
          currency: 'INVALID',
        })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('Idempotency', () => {
    test('should return same payment for duplicate request with idempotency key', async () => {
      const idempotencyKey = 'idempotent-test-001';

      const payment1 = await processor.initiatePayment({
        amount: 100,
        currency: 'USD',
        idempotencyKey,
      });

      const payment2 = await processor.initiatePayment({
        amount: 100,
        currency: 'USD',
        idempotencyKey,
      });

      expect(payment1.id).toBe(payment2.id);
      expect(payment1.createdAt).toBe(payment2.createdAt);
    });

    test('should create different payments without idempotency key', async () => {
      const payment1 = await processor.initiatePayment({
        amount: 100,
        currency: 'USD',
      });

      const payment2 = await processor.initiatePayment({
        amount: 100,
        currency: 'USD',
      });

      expect(payment1.id).not.toBe(payment2.id);
    });
  });

  describe('Concurrency Control', () => {
    test('should prevent concurrent processing of same payment', async () => {
      const store = new PaymentStore();
      const payment = store.createPayment({
        id: 'test-payment-001',
        amount: 100,
        currency: 'USD',
      });

      const lock1 = store.acquireLock(payment.id);
      expect(lock1).toBeDefined();

      expect(() => {
        store.acquireLock(payment.id);
      }).toThrow(ConcurrencyError);

      store.releaseLock(payment.id, lock1);

      // Should be able to acquire lock after release
      const lock2 = store.acquireLock(payment.id);
      expect(lock2).toBeDefined();
      store.releaseLock(payment.id, lock2);
    });

    test('should auto-release lock after timeout', async () => {
      const store = new PaymentStore();
      const payment = store.createPayment({
        id: 'test-payment-002',
        amount: 100,
        currency: 'USD',
      });

      store.acquireLock(payment.id, 100); // 100ms timeout
      expect(store.isLocked(payment.id)).toBe(true);

      await new Promise(resolve => setTimeout(resolve, 150));
      expect(store.isLocked(payment.id)).toBe(false);
    });
  });

  describe('Payment Store', () => {
    test('should retrieve payment by ID', async () => {
      const store = new PaymentStore();
      const created = store.createPayment({
        id: 'test-001',
        amount: 50.25,
        currency: 'EUR',
      });

      const retrieved = store.getPayment('test-001');
      expect(retrieved.amount).toBe(50.25);
      expect(retrieved.currency).toBe('EUR');
    });

    test('should throw error for non-existent payment', () => {
      const store = new PaymentStore();

      expect(() => {
        store.getPayment('non-existent-id');
      }).toThrow(PaymentNotFoundError);
    });

    test('should update payment state with event tracking', () => {
      const store = new PaymentStore();
      const payment = store.createPayment({
        id: 'test-002',
        amount: 100,
        currency: 'USD',
      });

      store.updatePaymentState('test-002', 'PROCESSING', {
        description: 'Started processing',
      });

      const updated = store.getPayment('test-002');
      expect(updated.state).toBe('PROCESSING');
      expect(updated.events.length).toBe(2); // PENDING + PROCESSING
      expect(updated.events[1].state).toBe('PROCESSING');
    });

    test('should track attempt count', () => {
      const store = new PaymentStore();
      const payment = store.createPayment({
        id: 'test-003',
        amount: 100,
        currency: 'USD',
      });

      expect(payment.attempt).toBe(0);

      store.updatePaymentState('test-003', 'PROCESSING');
      let updated = store.getPayment('test-003');
      expect(updated.attempt).toBe(1);

      store.updatePaymentState('test-003', 'FAILED');
      updated = store.getPayment('test-003');
      expect(updated.attempt).toBe(1); // Should not increment on direct FAILED
    });
  });

  describe('Retry Handler', () => {
    test('should calculate exponential backoff with jitter', () => {
      const retry = new RetryHandler({
        initialDelayMs: 100,
        backoffMultiplier: 2,
        maxDelayMs: 1000,
      });

      const delay1 = retry.calculateDelay(1);
      const delay2 = retry.calculateDelay(2);
      const delay3 = retry.calculateDelay(3);

      expect(delay1).toBeGreaterThanOrEqual(100 * 0.9); // With jitter
      expect(delay2).toBeGreaterThanOrEqual(200 * 0.9);
      expect(delay2).toBeGreaterThan(delay1);
      expect(delay3).toBeGreaterThan(delay2);
    });

    test('should cap delay at max', () => {
      const retry = new RetryHandler({
        initialDelayMs: 100,
        backoffMultiplier: 10,
        maxDelayMs: 500,
      });

      const delay = retry.calculateDelay(10);
      expect(delay).toBeLessThanOrEqual(500);
    });

    test('should identify retryable errors', () => {
      const retry = new RetryHandler();

      const retryableError = new Error('Gateway timeout');
      retryableError.name = 'TimeoutError';
      expect(retry.isRetryable(retryableError)).toBe(true);

      const nonRetryableError = new Error('Invalid request');
      nonRetryableError.retryable = false;
      expect(retry.isRetryable(nonRetryableError)).toBe(false);
    });
  });

  describe('Gateway Simulator', () => {
    test('should simulate payment processing', async () => {
      const gateway = new GatewaySimulator({ successRate: 1 });

      const result = await gateway.processPayment({
        id: 'test-001',
        amount: 100,
        currency: 'USD',
      });

      expect(result.status).toBe('SUCCESS');
      expect(result.transactionId).toBeDefined();
    });

    test('should simulate timeout', async () => {
      const gateway = new GatewaySimulator({
        successRate: 0,
        failureRate: 0,
        timeoutRate: 1,
        timeoutMs: 100,
      });

      await expect(
        gateway.processPayment({
          id: 'test-001',
          amount: 100,
          currency: 'USD',
        })
      ).rejects.toThrow();
    });

    test('should track request history', async () => {
      const gateway = new GatewaySimulator({ successRate: 1 });

      await gateway.processPayment({
        id: 'test-001',
        amount: 100,
        currency: 'USD',
      });

      const stats = gateway.getStatistics();
      expect(stats.processedRequests).toBe(1);
      expect(stats.successCount).toBe(1);
    });
  });

  describe('Webhook Handling', () => {
    test('should process webhook callback', async () => {
      const store = new PaymentStore();
      const payment = store.createPayment({
        id: 'test-001',
        amount: 100,
        currency: 'USD',
      });

      store.updatePaymentState('test-001', 'PROCESSING');

      const updated = store.processWebhookCallback('test-001', {
        state: 'success',
        message: 'Payment approved',
      });

      expect(updated.state).toBe('SUCCESS');
    });

    test('should handle duplicate webhook callbacks', () => {
      const store = new PaymentStore();
      const payment = store.createPayment({
        id: 'test-001',
        amount: 100,
        currency: 'USD',
      });

      store.updatePaymentState('test-001', 'PROCESSING');

      const callback = {
        state: 'success',
        message: 'Payment approved',
      };

      store.processWebhookCallback('test-001', callback);
      const eventCount1 = store.getPayment('test-001').events.length;

      // Process same callback again
      store.processWebhookCallback('test-001', callback);
      const eventCount2 = store.getPayment('test-001').events.length;

      expect(eventCount2).toBe(eventCount1); // No new event added
    });

    test('should handle conflicting webhook states', () => {
      const store = new PaymentStore();
      const payment = store.createPayment({
        id: 'test-001',
        amount: 100,
        currency: 'USD',
      });

      store.updatePaymentState('test-001', 'PROCESSING');
      store.updatePaymentState('test-001', 'SUCCESS');

      // Try to set to FAILED after SUCCESS - should keep SUCCESS
      store.processWebhookCallback('test-001', {
        state: 'failed',
        message: 'Payment declined',
      });

      const updated = store.getPayment('test-001');
      expect(updated.state).toBe('SUCCESS'); // Prefer existing SUCCESS
    });
  });

  describe('Statistics and Monitoring', () => {
    test('should provide payment statistics', async () => {
      const store = new PaymentStore();

      store.createPayment({ id: 'test-001', amount: 100, currency: 'USD' });
      store.createPayment({ id: 'test-002', amount: 200, currency: 'USD' });

      store.updatePaymentState('test-001', 'SUCCESS');
      store.updatePaymentState('test-002', 'FAILED');

      const stats = store.getStatistics();

      expect(stats.total).toBe(2);
      expect(stats.byState.SUCCESS).toBe(1);
      expect(stats.byState.FAILED).toBe(1);
    });

    test('should provide gateway statistics', async () => {
      const gateway = new GatewaySimulator({ successRate: 1 });

      await gateway.processPayment({
        id: 'test-001',
        amount: 100,
        currency: 'USD',
      });

      const stats = gateway.getStatistics();
      expect(stats.totalRequests).toBe(1);
      expect(stats.successCount).toBe(1);
      expect(stats.successRate).toBe(100);
    });
  });

  describe('Edge Cases', () => {
    test('should handle payment status retrieval for non-existent payment', () => {
      expect(() => {
        processor.getPaymentStatus('non-existent-id');
      }).toThrow(PaymentNotFoundError);
    });

    test('should validate metadata', async () => {
      const payment = await processor.initiatePayment({
        amount: 100,
        currency: 'USD',
        metadata: { orderId: '123', userId: 'user-456' },
      });

      expect(payment.metadata.orderId).toBe('123');
    });

    test('should support custom max attempts', async () => {
      const payment = await processor.initiatePayment({
        amount: 100,
        currency: 'USD',
        maxAttempts: 5,
      });

      expect(payment.maxAttempts).toBe(5);
    });

    test('should handle rapid sequential requests', async () => {
      const payments = await Promise.all([
        processor.initiatePayment({ amount: 100, currency: 'USD' }),
        processor.initiatePayment({ amount: 200, currency: 'USD' }),
        processor.initiatePayment({ amount: 300, currency: 'USD' }),
      ]);

      expect(payments.length).toBe(3);
      payments.forEach(p => expect(p.id).toBeDefined());
    });
  });
});

// Run tests
console.log('Running Payment Processing System Tests...\n');

// Simple test runner
let testCount = 0;
let passCount = 0;
let failCount = 0;

const test = (description, fn) => {
  testCount++;
  try {
    fn();
    passCount++;
    console.log(`✓ ${description}`);
  } catch (error) {
    failCount++;
    console.log(`✗ ${description}`);
    console.log(`  Error: ${error.message}\n`);
  }
};

const expect = (value) => ({
  toBeDefined: () => {
    if (value === undefined) throw new Error('Expected defined value');
  },
  toBe: (expected) => {
    if (value !== expected) {
      throw new Error(`Expected ${expected}, got ${value}`);
    }
  },
  toThrow: (ErrorType) => {
    try {
      value();
      throw new Error('Expected function to throw');
    } catch (e) {
      if (ErrorType && !(e instanceof ErrorType)) {
        throw new Error(`Expected ${ErrorType.name}, got ${e.constructor.name}`);
      }
    }
  },
  rejects: {
    toThrow: async (ErrorType) => {
      try {
        await value;
        throw new Error('Expected promise to reject');
      } catch (e) {
        if (ErrorType && !(e instanceof ErrorType)) {
          throw new Error(`Expected ${ErrorType.name}, got ${e.constructor.name}`);
        }
      }
    },
  },
  toBeGreaterThan: (expected) => {
    if (value <= expected) throw new Error(`Expected > ${expected}, got ${value}`);
  },
  toBeGreaterThanOrEqual: (expected) => {
    if (value < expected) throw new Error(`Expected >= ${expected}, got ${value}`);
  },
  toBeLessThanOrEqual: (expected) => {
    if (value > expected) throw new Error(`Expected <= ${expected}, got ${value}`);
  },
  toEqual: (expected) => {
    if (JSON.stringify(value) !== JSON.stringify(expected)) {
      throw new Error(`Values don't match`);
    }
  },
});

const beforeEach = (fn) => {
  // Placeholder for test setup
};

const afterEach = (fn) => {
  // Placeholder for test cleanup
};

const describe = (name, fn) => {
  console.log(`\n${name}`);
  fn();
};

// Export for Jest if available
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    test,
    expect,
    beforeEach,
    afterEach,
    describe,
  };
}
