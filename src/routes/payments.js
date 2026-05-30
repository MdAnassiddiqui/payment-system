/**
 * Payment API routes
 * Express routes for payment processing endpoints
 */

const express = require('express');
const Logger = require('../logger');
const { PaymentError } = require('../error-handler');

function createPaymentRoutes(paymentProcessor) {
  const router = express.Router();
  const logger = new Logger('PaymentRoutes');

  /**
   * POST /payments - Initiate a payment
   * Request body:
   * {
   *   "amount": 100.50,
   *   "currency": "USD",
   *   "idempotencyKey": "unique-key-123",
   *   "metadata": { "orderId": "order-123" }
   * }
   */
  router.post('/payments', async (req, res) => {
    try {
      const { amount, currency, idempotencyKey, metadata, maxAttempts } = req.body;

      logger.info('POST /payments', {
        amount,
        currency,
        idempotencyKey,
        path: req.path,
      });

      const payment = await paymentProcessor.initiatePayment({
        amount,
        currency,
        idempotencyKey,
        metadata,
        maxAttempts,
      });

      res.status(201).json({
        success: true,
        data: payment,
        message: 'Payment initiated successfully',
      });
    } catch (error) {
      handleError(error, res, logger);
    }
  });

  /**
   * GET /payments/:paymentId - Get payment status
   */
  router.get('/payments/:paymentId', (req, res) => {
    try {
      const { paymentId } = req.params;

      logger.info('GET /payments/:paymentId', { paymentId });

      const payment = paymentProcessor.getPaymentStatus(paymentId);

      res.status(200).json({
        success: true,
        data: payment,
      });
    } catch (error) {
      handleError(error, res, logger);
    }
  });

  /**
   * POST /payments/:paymentId/retry - Retry a failed payment
   */
  router.post('/payments/:paymentId/retry', async (req, res) => {
    try {
      const { paymentId } = req.params;

      logger.info('POST /payments/:paymentId/retry', { paymentId });

      const payment = await paymentProcessor.retryPayment(paymentId);

      res.status(200).json({
        success: true,
        data: payment,
        message: 'Payment retry initiated',
      });
    } catch (error) {
      handleError(error, res, logger);
    }
  });

  /**
   * POST /payments/:paymentId/webhook - Handle webhook callback from gateway
   * Request body:
   * {
   *   "state": "success|failed|pending",
   *   "message": "Payment processed",
   *   "transactionId": "TXN-123"
   * }
   */
  router.post('/payments/:paymentId/webhook', async (req, res) => {
    try {
      const { paymentId } = req.params;
      const callbackData = req.body;

      logger.info('POST /payments/:paymentId/webhook', {
        paymentId,
        callbackState: callbackData.state,
      });

      const result = await paymentProcessor.handleWebhookCallback(paymentId, callbackData);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Webhook processed successfully',
      });
    } catch (error) {
      handleError(error, res, logger);
    }
  });

  /**
   * GET /payments - List all payments (for monitoring/debugging)
   */
  router.get('/payments', (req, res) => {
    try {
      logger.info('GET /payments');

      const payments = paymentProcessor.getAllPayments();

      res.status(200).json({
        success: true,
        data: payments,
        count: payments.length,
      });
    } catch (error) {
      handleError(error, res, logger);
    }
  });

  /**
   * GET /stats - Get system statistics
   */
  router.get('/stats', (req, res) => {
    try {
      logger.info('GET /stats');

      const stats = paymentProcessor.getStatistics();

      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      handleError(error, res, logger);
    }
  });

  /**
   * GET /health - Health check
   */
  router.get('/health', (req, res) => {
    res.status(200).json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}

/**
 * Error handler middleware
 */
function handleError(error, res, logger) {
  if (error instanceof PaymentError) {
    logger.warn('Payment error', { error: error.message, code: error.code });
    return res.status(error.statusCode || 400).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        type: error.name,
      },
    });
  }

  logger.error('Unexpected error', error);
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
  });
}

module.exports = createPaymentRoutes;
