/**
 * Example usage of Payment Processing System
 * Demonstrates all key features and use cases
 */

const PaymentProcessor = require('./src/payment-processor');
const Logger = require('./src/logger');

const logger = new Logger('Examples');

async function runExamples() {
  // Initialize processor
  const processor = new PaymentProcessor({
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
  });

  console.log('\n========================================');
  console.log('Payment Processing System - Examples');
  console.log('========================================\n');

  try {
    // Example 1: Basic Payment Initiation
    console.log('📋 Example 1: Basic Payment Initiation');
    console.log('─'.repeat(50));
    const payment1 = await processor.initiatePayment({
      amount: 99.99,
      currency: 'USD',
      idempotencyKey: 'example-001',
      metadata: { orderId: 'ORDER-123' },
    });
    console.log('✓ Payment initiated:', {
      id: payment1.id,
      state: payment1.state,
      amount: payment1.amount,
    });
    await sleep(1000);

    // Example 2: Idempotency - Same request returns same payment
    console.log('\n📋 Example 2: Idempotency Test');
    console.log('─'.repeat(50));
    const payment2 = await processor.initiatePayment({
      amount: 99.99,
      currency: 'USD',
      idempotencyKey: 'example-001',
    });
    console.log('✓ Duplicate request returns same payment:', {
      sameId: payment1.id === payment2.id,
      paymentId: payment2.id,
    });

    // Example 3: Multiple concurrent payments
    console.log('\n📋 Example 3: Concurrent Payments');
    console.log('─'.repeat(50));
    const startTime = Date.now();
    const payments = await Promise.all([
      processor.initiatePayment({
        amount: 50.00,
        currency: 'USD',
        metadata: { type: 'concurrent-1' },
      }),
      processor.initiatePayment({
        amount: 75.50,
        currency: 'USD',
        metadata: { type: 'concurrent-2' },
      }),
      processor.initiatePayment({
        amount: 125.00,
        currency: 'USD',
        metadata: { type: 'concurrent-3' },
      }),
    ]);
    const duration = Date.now() - startTime;
    console.log(`✓ Created 3 payments concurrently in ${duration}ms:`, {
      count: payments.length,
      ids: payments.map(p => p.id.substring(0, 8) + '...'),
    });
    await sleep(2000);

    // Example 4: Check payment status
    console.log('\n📋 Example 4: Check Payment Status');
    console.log('─'.repeat(50));
    const status = processor.getPaymentStatus(payment1.id);
    console.log('✓ Payment status:', {
      id: status.id.substring(0, 8) + '...',
      state: status.state,
      attempt: status.attempt,
      events: status.events.length,
    });

    // Example 5: Webhook callback handling
    console.log('\n📋 Example 5: Webhook Callback Handling');
    console.log('─'.repeat(50));
    const testPayment = await processor.initiatePayment({
      amount: 150.00,
      currency: 'USD',
      idempotencyKey: 'example-webhook-001',
    });
    await sleep(2000); // Wait for payment to finish processing

    // Simulate webhook callback after payment is complete
    const webhookResult = await processor.handleWebhookCallback(testPayment.id, {
      state: 'success',
      message: 'Payment approved by gateway',
      transactionId: 'TXN-987654321',
    });
    console.log('✓ Webhook processed:', {
      paymentId: testPayment.id.substring(0, 8) + '...',
      newState: webhookResult.state || webhookResult.queued,
      timestamp: webhookResult.updatedAt || 'queued',
    });

    // Example 6: Duplicate webhook handling
    console.log('\n📋 Example 6: Duplicate Webhook Detection');
    console.log('─'.repeat(50));
    const currentPaymentStatus = processor.getPaymentStatus(testPayment.id);
    const eventsBefore = currentPaymentStatus.events.length;
    
    // Send duplicate webhook
    await processor.handleWebhookCallback(testPayment.id, {
      state: 'success',
      message: 'Payment approved by gateway',
      transactionId: 'TXN-987654321',
    });
    
    const eventsAfter = processor.getPaymentStatus(testPayment.id).events.length;
    console.log('✓ Duplicate webhook detection:', {
      eventsBefore,
      eventsAfter,
      duplicateDetected: eventsBefore === eventsAfter,
    });

    // Example 7: System statistics
    console.log('\n📋 Example 7: System Statistics');
    console.log('─'.repeat(50));
    const stats = processor.getStatistics();
    console.log('✓ System statistics:', {
      totalPayments: stats.payments.total,
      byState: stats.payments.byState,
      gatewaySuccessRate: `${stats.gateway.successRate.toFixed(2)}%`,
      averageGatewayDuration: `${stats.gateway.averageDuration.toFixed(0)}ms`,
    });

    // Example 8: List all payments
    console.log('\n📋 Example 8: List All Payments');
    console.log('─'.repeat(50));
    const allPayments = processor.getAllPayments();
    console.log('✓ All payments:', {
      total: allPayments.length,
      successCount: allPayments.filter(p => p.state === 'SUCCESS').length,
      failureCount: allPayments.filter(p => p.state === 'FAILED').length,
      pendingCount: allPayments.filter(p => p.state === 'PENDING').length,
    });

    // Example 9: Event sourcing - Full history
    console.log('\n📋 Example 9: Event Sourcing & Full History');
    console.log('─'.repeat(50));
    const paymentWithHistory = processor.getPaymentStatus(payment1.id);
    console.log('✓ Payment event history:');
    paymentWithHistory.events.forEach((event, index) => {
      console.log(`  ${index + 1}. [${event.state}] ${event.description}`);
      if (event.timestamp) {
        console.log(`     Time: ${event.timestamp}`);
      }
    });

    // Example 10: Error handling
    console.log('\n📋 Example 10: Error Handling & Validation');
    console.log('─'.repeat(50));
    try {
      await processor.initiatePayment({
        amount: -100, // Invalid amount
        currency: 'USD',
      });
    } catch (error) {
      console.log('✓ Validation error caught:', {
        type: error.name,
        code: error.code,
        message: error.message,
      });
    }

    try {
      processor.getPaymentStatus('non-existent-id');
    } catch (error) {
      console.log('✓ Not found error caught:', {
        type: error.name,
        code: error.code,
        statusCode: error.statusCode,
      });
    }

    // Summary
    console.log('\n========================================');
    console.log('Examples Completed Successfully! ✓');
    console.log('========================================\n');
    console.log('Key Features Demonstrated:');
    console.log('✓ Payment initiation');
    console.log('✓ Idempotency');
    console.log('✓ Concurrent processing');
    console.log('✓ Status tracking');
    console.log('✓ Webhook callbacks');
    console.log('✓ Duplicate detection');
    console.log('✓ Statistics & monitoring');
    console.log('✓ Event sourcing');
    console.log('✓ Error handling');
    console.log('✓ Validation');
    console.log('');

  } catch (error) {
    logger.error('Example failed', error);
    process.exit(1);
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Run examples if this file is executed directly
if (require.main === module) {
  runExamples().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { runExamples };
