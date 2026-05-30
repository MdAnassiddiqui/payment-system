const express = require('express');
const PaymentProcessor = require('./src/payment-processor');
const createPaymentRoutes = require('./src/routes/payments');
const Logger = require('./src/logger');

const app = express();
const logger = new Logger('Server');

// Middleware
app.use(express.json());

// Initialize payment processor with configuration
const paymentProcessor = new PaymentProcessor({
  gateway: {
    successRate: 0.85,
    failureRate: 0.10,
    timeoutRate: 0.05,
    minDelayMs: 100,
    maxDelayMs: 2000,
    timeoutMs: 5000,
  },
  retry: {
    maxAttempts: 3,
    initialDelayMs: 100,
    maxDelayMs: 5000,
    backoffMultiplier: 2,
    jitterFactor: 0.1,
  },
  webhookTimeout: 10000,
});

// Health check endpoint
app.get('/', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'Payment Processing System',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Payment routes
app.use('/', createPaymentRoutes(paymentProcessor));

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found',
      path: req.path,
    },
  });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error', err);
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
  });
});

// Start server
const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  logger.info(`Server is running on port ${PORT}`);
});