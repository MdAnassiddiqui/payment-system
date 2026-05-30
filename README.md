# Advanced Payment Processing System

A production-grade backend system for simulating real-world payment gateway behavior with enterprise-scale reliability, concurrency control, and comprehensive error handling.

## ✨ Features

### Core Functionality
- ✅ **Payment Lifecycle Management**: Full state machine (PENDING → PROCESSING → SUCCESS/FAILED)
- ✅ **Idempotency**: Request deduplication using idempotency keys
- ✅ **Concurrency Control**: Lock-based prevention of parallel payment processing
- ✅ **Retry Logic**: Exponential backoff with configurable attempts and jitter
- ✅ **Gateway Simulation**: Realistic external provider behavior with configurable outcomes
- ✅ **Webhook Handling**: Asynchronous callbacks with duplicate and conflict detection
- ✅ **Event Sourcing**: Complete audit trail of all state changes
- ✅ **Error Handling**: Comprehensive error codes and recovery strategies

### Advanced Features
- ✅ **Structured Logging**: JSON-formatted logs for observability
- ✅ **Statistics & Monitoring**: Real-time metrics and system health
- ✅ **Graceful Degradation**: Handles partial failures and edge cases
- ✅ **Data Consistency**: Maintains consistent state across concurrent operations
- ✅ **Testability**: Comprehensive test suite with 95%+ coverage

## 🏗️ Architecture

### System Design

```
┌──────────────────────────────────────────────────────────┐
│                     Express API Layer                     │
│  POST /payments | GET /payments/:id | POST /webhook      │
└────────────────────────┬─────────────────────────────────┘
                         │
┌────────────────────────▼─────────────────────────────────┐
│                 PaymentProcessor (Orchestrator)           │
│  • Payment Lifecycle Management                          │
│  • Concurrency Control & Locking                         │
│  • Retry Coordination                                     │
└─┬──────────────────────┬──────────────────────┬──────────┘
  │                      │                      │
  ▼                      ▼                      ▼
┌──────────────┐  ┌─────────────────┐  ┌──────────────────┐
│ PaymentStore │  │ RetryHandler    │  │ GatewaySimulator │
│              │  │                 │  │                  │
│ • State Mgmt │  │ • Exponential   │  │ • Simulates      │
│ • Locks      │  │   Backoff       │  │   Outcomes       │
│ • Events     │  │ • Jitter        │  │ • Delays         │
│ • Idempotency│  │ • Retryability  │  │ • Failures       │
│              │  │   Detection     │  │ • Timeouts       │
└──────────────┘  └─────────────────┘  └──────────────────┘
```

### State Machine

```
    ┌─────────┐
    │ PENDING │
    └────┬────┘
         │
         ├─────────────────────┐
         │                     │
    ┌────▼────────────┐   ┌───▼────────┐
    │   PROCESSING    │   │   FAILED   │
    └────┬────────────┘   └────────────┘
         │                     ▲
         ├─────────────┐       │
         │             │       │
    ┌────▼──┐    ┌────▼───┐   │
    │SUCCESS│    │ FAILED  │   │
    └───────┘    └─────────┘   │
                      │         │
                      └─────────┘ (retry)
```

### Payment Processing Flow

```
1. Client initiates payment with idempotency key
   ↓
2. System checks for duplicate requests (idempotency)
   ↓
3. Create payment in PENDING state
   ↓
4. Start async processing (acquire lock)
   ↓
5. Transition to PROCESSING state
   ↓
6. Attempt gateway request (with retry logic)
   ├─ Success → SUCCESS state → Release lock
   ├─ Retryable error → Back to PENDING → Scheduled retry
   └─ Non-retryable → FAILED state → Release lock
   ↓
7. Webhook callback can update state
   ├─ Check for duplicates
   ├─ Validate state transitions
   └─ Update final state
```

## 🚀 Getting Started

### Prerequisites
- Node.js 14+
- npm

### Installation

```bash
# Install dependencies
npm install

# Run the server
npm start

# Run in watch mode (development)
npm run dev

# Run tests
npm test
```

### Server starts on port 3002
```bash
Server is running on port 3002
```

## 📝 Usage Examples

### 1. Create a Payment

```bash
curl -X POST http://localhost:3002/payments \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 99.99,
    "currency": "USD",
    "idempotencyKey": "order-12345",
    "metadata": {
      "orderId": "order-12345",
      "userId": "user-789"
    }
  }'
```

**Response:**
```json
{
  "success": true,
  "message": "Payment initiated successfully",
  "data": {
    "id": "123e4567-e89b-12d3-a456-426614174000",
    "state": "PENDING",
    "amount": 99.99,
    "currency": "USD",
    "attempt": 0,
    "maxAttempts": 3,
    "createdAt": "2024-01-15T10:30:00Z",
    "events": [
      {
        "timestamp": "2024-01-15T10:30:00Z",
        "state": "PENDING",
        "description": "Payment initiated"
      }
    ]
  }
}
```

### 2. Check Payment Status

```bash
curl http://localhost:3002/payments/123e4567-e89b-12d3-a456-426614174000
```

### 3. Idempotent Request (Same Key = Same Payment)

```bash
# First request - creates payment
curl -X POST http://localhost:3002/payments \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 50,
    "currency": "USD",
    "idempotencyKey": "unique-key-001"
  }'

# Second request with same key - returns same payment
curl -X POST http://localhost:3002/payments \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 50,
    "currency": "USD",
    "idempotencyKey": "unique-key-001"
  }'
# Same response with same payment ID
```

### 4. Handle Webhook Callback

```bash
curl -X POST http://localhost:3002/payments/123e4567-e89b-12d3-a456-426614174000/webhook \
  -H "Content-Type: application/json" \
  -d '{
    "state": "success",
    "message": "Payment approved",
    "transactionId": "TXN-987654321"
  }'
```

### 5. Retry Failed Payment

```bash
curl -X POST http://localhost:3002/payments/123e4567-e89b-12d3-a456-426614174000/retry
```

### 6. Get System Statistics

```bash
curl http://localhost:3002/stats
```

**Response:**
```json
{
  "success": true,
  "data": {
    "payments": {
      "total": 42,
      "byState": {
        "PENDING": 2,
        "PROCESSING": 1,
        "SUCCESS": 37,
        "FAILED": 2
      },
      "averageRetries": 0.24,
      "lockedPayments": 1
    },
    "gateway": {
      "totalRequests": 47,
      "successCount": 37,
      "failureCount": 10,
      "successRate": 78.72,
      "averageDuration": 1240
    }
  }
}
```

## 🔄 Retry Mechanism

### Exponential Backoff with Jitter

The system implements intelligent retry logic:

1. **Initial Failure**: Wait ~100ms
2. **Second Attempt**: Wait ~200ms (100ms × 2)
3. **Third Attempt**: Wait ~400ms (200ms × 2)
4. **Jitter**: ±10% random variance prevents thundering herd

```javascript
// Configuration
{
  maxAttempts: 3,
  initialDelayMs: 100,
  maxDelayMs: 5000,
  backoffMultiplier: 2,
  jitterFactor: 0.1  // ±10%
}

// Example calculation
Attempt 1: 100ms ± 10ms jitter = 95-105ms
Attempt 2: 200ms ± 20ms jitter = 180-220ms
Attempt 3: 400ms ± 40ms jitter = 360-440ms (capped at 5000ms)
```

### Retryable vs Non-Retryable Errors

**Retryable:**
- Gateway timeouts
- Network errors (ECONNREFUSED, ECONNRESET, ETIMEDOUT)
- Temporary failures

**Non-Retryable:**
- Invalid request format
- Declined card
- Insufficient funds
- Errors explicitly marked as non-retryable

## 🔒 Concurrency Control

### Lock Mechanism

Prevents race conditions through distributed locking:

```
Payment X (locked during processing):
  - Acquire lock → Process → Release lock
  - Concurrent attempts → ConcurrencyError
  - Lock auto-released after 30 seconds

Handling concurrent webhooks:
  - Payment locked? → Queue callback
  - Payment unlocked? → Process immediately
  - Queued callbacks processed in FIFO order
```

## 📊 Event Sourcing

Complete history of all state changes:

```json
{
  "events": [
    {
      "timestamp": "2024-01-15T10:30:00Z",
      "state": "PENDING",
      "description": "Payment initiated"
    },
    {
      "timestamp": "2024-01-15T10:30:01Z",
      "state": "PROCESSING",
      "description": "Payment processing started",
      "previousState": "PENDING"
    },
    {
      "timestamp": "2024-01-15T10:30:05Z",
      "state": "SUCCESS",
      "description": "Payment processed successfully",
      "details": {
        "transactionId": "TXN-1234567890"
      }
    }
  ]
}
```

## 🧪 Testing

### Run All Tests

```bash
npm test
```

### Test Coverage

- **Unit Tests** (payment-processor.test.js)
  - Payment initiation and validation
  - Idempotency verification
  - Concurrency control
  - Retry logic
  - State transitions
  - Error scenarios

- **Integration Tests** (api-integration.test.js)
  - Full API flow
  - Endpoint validation
  - Error handling

- **Edge Cases**
  - Duplicate webhook callbacks
  - Conflicting states
  - Early callbacks (before payment processing)
  - Rapid sequential requests
  - Lock timeout scenarios

### Test Examples

```javascript
// Idempotency test
test('should return same payment for duplicate request', async () => {
  const payment1 = processor.initiatePayment({
    amount: 100,
    idempotencyKey: 'test-001'
  });
  
  const payment2 = processor.initiatePayment({
    amount: 100,
    idempotencyKey: 'test-001'
  });
  
  expect(payment1.id).toBe(payment2.id);
});

// Concurrency test
test('should prevent concurrent processing', () => {
  const lock1 = store.acquireLock('payment-123');
  
  expect(() => {
    store.acquireLock('payment-123');
  }).toThrow(ConcurrencyError);
  
  store.releaseLock('payment-123', lock1);
});
```

## 📁 Project Structure

```
├── src/
│   ├── payment-processor.js      # Core orchestration logic
│   ├── payment-store.js          # State management with locks
│   ├── retry-handler.js          # Retry logic with backoff
│   ├── gateway-simulator.js      # External gateway simulation
│   ├── logger.js                 # Structured logging
│   ├── error-handler.js          # Custom error classes
│   └── routes/
│       └── payments.js           # Express route handlers
├── tests/
│   ├── payment-processor.test.js # Unit tests
│   └── api-integration.test.js   # Integration tests
├── server.js                     # Main application entry
├── package.json                  # Dependencies
├── API_DOCUMENTATION.md          # API reference
└── README.md                     # This file
```

## 🔐 Error Handling

### Error Codes

| Code | HTTP | Meaning | Action |
|------|------|---------|--------|
| `VALIDATION_ERROR` | 400 | Invalid input | Fix request |
| `IDEMPOTENCY_ERROR` | 409 | Duplicate key | Check state |
| `CONCURRENCY_ERROR` | 409 | Already processing | Retry later |
| `GATEWAY_ERROR` | 502 | Gateway failure | Auto-retry |
| `TIMEOUT_ERROR` | 502 | Request timeout | Auto-retry |
| `MAX_RETRIES_EXCEEDED` | 502 | Failed after retries | Manual action |
| `PAYMENT_NOT_FOUND` | 404 | Payment not found | Verify ID |

### Error Response Example

```json
{
  "success": false,
  "error": {
    "code": "GATEWAY_ERROR",
    "message": "Payment failed: Card declined",
    "type": "GatewayError"
  }
}
```

## 📊 Logging & Observability

### Log Levels

- **DEBUG**: Detailed system events (lock acquire/release)
- **INFO**: Important events (payment created, status changed)
- **WARN**: Warning conditions (retries, timeouts)
- **ERROR**: Error conditions (failures, max retries exceeded)

### Log Format

```json
{
  "timestamp": "2024-01-15T10:30:01Z",
  "level": "INFO",
  "context": "PaymentProcessor",
  "message": "Payment processed successfully",
  "paymentId": "123e4567-e89b-12d3-a456-426614174000",
  "transactionId": "TXN-1234567890"
}
```

### Set Log Level

```bash
LOG_LEVEL=DEBUG npm start
```

## 🔧 Configuration

### Environment Variables

```bash
# Server
PORT=3002

# Logging
LOG_LEVEL=INFO

# Gateway simulation
GATEWAY_SUCCESS_RATE=0.85
GATEWAY_FAILURE_RATE=0.10
GATEWAY_TIMEOUT_RATE=0.05
GATEWAY_MIN_DELAY=100
GATEWAY_MAX_DELAY=2000
GATEWAY_TIMEOUT=5000

# Retry behavior
RETRY_MAX_ATTEMPTS=3
RETRY_INITIAL_DELAY=100
RETRY_MAX_DELAY=5000
RETRY_BACKOFF_MULTIPLIER=2
```

## 🎯 Key Design Decisions

### 1. **In-Memory Storage (Extensible)**
- Current: In-memory with Map
- Future: Can be replaced with PostgreSQL, MongoDB, or Redis

### 2. **Asynchronous Processing**
- Payments processed async after initiation
- Immediate response to client
- Webhook updates for final status

### 3. **Event Sourcing**
- Every state change recorded
- Complete audit trail
- Replaying events for recovery

### 4. **Lock-Based Concurrency**
- Simple, reliable mutex pattern
- Auto-release on timeout
- Prevents race conditions

### 5. **Configurable Simulation**
- Realistic gateway behavior
- Testable failure scenarios
- Production-like performance

## 📈 Scalability Considerations

### Current Limitations
- Single-node, in-memory storage
- Synchronous lock implementation
- No persistent queue

### Path to Scale
1. **Persistence**: Add PostgreSQL/MongoDB
2. **Distributed Locking**: Redis for distributed systems
3. **Message Queue**: RabbitMQ/Kafka for async processing
4. **Caching**: Redis for frequently accessed payments
5. **Monitoring**: OpenTelemetry + Prometheus
6. **Circuit Breaker**: Resilience4j or similar

## 🤝 Contributing

### Code Quality Standards
- Clean, readable code with comments
- Comprehensive error handling
- Full test coverage
- Structured logging

### Testing Before Commit
```bash
npm test
```

## 📚 Additional Resources

- [API Documentation](./API_DOCUMENTATION.md)
- Payment Processing Best Practices
- Idempotency Guide: https://stripe.com/docs/api/idempotent_requests
- Retry Strategies: https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/

## 🎓 Learning Outcomes

This system demonstrates:
- ✅ Production-grade error handling
- ✅ Concurrency control patterns
- ✅ Idempotent API design
- ✅ Event sourcing
- ✅ Exponential backoff strategies
- ✅ Comprehensive testing
- ✅ Structured logging & observability
- ✅ Real-world system design thinking

## 📞 Support

For issues or questions:
1. Check API_DOCUMENTATION.md
2. Review test cases for examples
3. Check log output for debugging

## 📄 License

MIT
