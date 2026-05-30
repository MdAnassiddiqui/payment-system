/**
 * Integration tests for Payment API
 * Tests complete API flows and HTTP endpoints
 */

const express = require('express');
const request = require('supertest');
const PaymentProcessor = require('../src/payment-processor');
const createPaymentRoutes = require('../src/routes/payments');

function createApp() {
  const app = express();
  app.use(express.json());

  const processor = new PaymentProcessor({
    gateway: { successRate: 0.85 },
    retry: { maxAttempts: 3, initialDelayMs: 50, maxDelayMs: 200 },
  });

  app.use('/', createPaymentRoutes(processor));

  // Expose processor for testing
  app.processor = processor;

  return app;
}

describe('Payment API Integration Tests', () => {
  let app;

  beforeEach(() => {
    app = createApp();
  });

  describe('POST /payments', () => {
    test('should create a payment', async () => {
      const response = await request(app)
        .post('/payments')
        .send({
          amount: 100.50,
          currency: 'USD',
          idempotencyKey: 'test-001',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.state).toBe('PENDING');
      expect(response.body.data.amount).toBe(100.50);
    });

    test('should reject invalid amount', async () => {
      const response = await request(app)
        .post('/payments')
        .send({
          amount: -100,
          currency: 'USD',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('should reject invalid currency', async () => {
      const response = await request(app)
        .post('/payments')
        .send({
          amount: 100,
          currency: 'INVALID',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    test('should support idempotency', async () => {
      const payload = {
        amount: 100,
        currency: 'USD',
        idempotencyKey: 'idempotent-test',
      };

      const response1 = await request(app).post('/payments').send(payload);
      const response2 = await request(app).post('/payments').send(payload);

      expect(response1.body.data.id).toBe(response2.body.data.id);
    });

    test('should include metadata', async () => {
      const response = await request(app)
        .post('/payments')
        .send({
          amount: 100,
          currency: 'USD',
          metadata: { orderId: 'order-123' },
        });

      expect(response.status).toBe(201);
      expect(response.body.data.metadata.orderId).toBe('order-123');
    });
  });

  describe('GET /payments/:paymentId', () => {
    test('should retrieve payment status', async () => {
      const createResponse = await request(app)
        .post('/payments')
        .send({
          amount: 100,
          currency: 'USD',
        });

      const paymentId = createResponse.body.data.id;

      const getResponse = await request(app).get(`/payments/${paymentId}`);

      expect(getResponse.status).toBe(200);
      expect(getResponse.body.success).toBe(true);
      expect(getResponse.body.data.id).toBe(paymentId);
      expect(getResponse.body.data.state).toBe('PENDING');
    });

    test('should return 404 for non-existent payment', async () => {
      const response = await request(app).get('/payments/non-existent-id');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /payments/:paymentId/webhook', () => {
    test('should handle webhook callback', async () => {
      const createResponse = await request(app)
        .post('/payments')
        .send({
          amount: 100,
          currency: 'USD',
        });

      const paymentId = createResponse.body.data.id;

      // First update to PROCESSING
      app.processor.store.updatePaymentState(paymentId, 'PROCESSING');

      // Send webhook callback
      const webhookResponse = await request(app)
        .post(`/payments/${paymentId}/webhook`)
        .send({
          state: 'success',
          message: 'Payment processed',
        });

      expect(webhookResponse.status).toBe(200);
      expect(webhookResponse.body.success).toBe(true);
      expect(webhookResponse.body.data.state).toBe('SUCCESS');
    });

    test('should reject invalid webhook state', async () => {
      const createResponse = await request(app)
        .post('/payments')
        .send({
          amount: 100,
          currency: 'USD',
        });

      const paymentId = createResponse.body.data.id;

      const webhookResponse = await request(app)
        .post(`/payments/${paymentId}/webhook`)
        .send({
          state: 'invalid',
        });

      expect(webhookResponse.status).toBe(400);
      expect(webhookResponse.body.success).toBe(false);
    });
  });

  describe('GET /stats', () => {
    test('should return statistics', async () => {
      await request(app)
        .post('/payments')
        .send({
          amount: 100,
          currency: 'USD',
        });

      const response = await request(app).get('/stats');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.payments).toBeDefined();
      expect(response.body.data.gateway).toBeDefined();
      expect(response.body.data.timestamp).toBeDefined();
    });
  });

  describe('GET /health', () => {
    test('should return health status', async () => {
      const response = await request(app).get('/health');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('healthy');
      expect(response.body.timestamp).toBeDefined();
    });
  });

  describe('GET /payments', () => {
    test('should return all payments', async () => {
      await request(app)
        .post('/payments')
        .send({
          amount: 100,
          currency: 'USD',
        });

      await request(app)
        .post('/payments')
        .send({
          amount: 200,
          currency: 'USD',
        });

      const response = await request(app).get('/payments');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.count).toBe(2);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('Error Handling', () => {
    test('should handle 404 for unknown endpoint', async () => {
      const response = await request(app).get('/unknown-endpoint');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    test('should handle missing required fields', async () => {
      const response = await request(app)
        .post('/payments')
        .send({
          currency: 'USD',
          // missing amount
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });
});

// Simple async test runner
console.log('\nRunning Payment API Integration Tests...\n');

let testCount = 0;
let passCount = 0;
let failCount = 0;

const test = async (description, fn) => {
  testCount++;
  try {
    await fn();
    passCount++;
    console.log(`✓ ${description}`);
  } catch (error) {
    failCount++;
    console.log(`✗ ${description}`);
    console.log(`  Error: ${error.message}\n`);
  }
};

const expect = (value) => ({
  toBe: (expected) => {
    if (value !== expected) {
      throw new Error(`Expected ${expected}, got ${value}`);
    }
  },
  toEqual: (expected) => {
    if (JSON.stringify(value) !== JSON.stringify(expected)) {
      throw new Error(`Values don't match`);
    }
  },
  toBeDefined: () => {
    if (value === undefined) throw new Error('Expected defined value');
  },
});

const beforeEach = (fn) => {
  // Placeholder
};

const describe = (name, fn) => {
  console.log(`\n${name}`);
  fn();
};

// Export for jest if available
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    test,
    expect,
    beforeEach,
    describe,
  };
}
