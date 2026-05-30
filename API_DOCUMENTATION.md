# Payment Processing System - API Documentation

## Overview

A comprehensive payment processing system that simulates real-world payment gateway behavior with enterprise-grade reliability features.

### Key Features

- **Payment Lifecycle Management**: Pending → Processing → Success/Failed states
- **Intelligent Retry Logic**: Exponential backoff with jitter to prevent thundering herd
- **Idempotency**: Duplicate request safety using idempotency keys
- **Concurrency Control**: Prevents parallel processing of same payment using locks
- **External Gateway Simulation**: Realistic behavior with configurable success/failure/timeout rates
- **Webhook/Callback Handling**: Asynchronous updates with duplicate and conflict detection
- **Data Consistency**: Event sourcing pattern for full audit trail
- **Comprehensive Logging**: Structured JSON logging for observability

## Architecture

```
┌─────────────┐
│  API Routes │
└──────┬──────┘
       │
       ▼
┌──────────────────────┐
│ PaymentProcessor     │
│ (Orchestration)      │
└──────┬───────────────┘
       │
       ├─────────────────┬──────────────────┬────────────────┐
       ▼                 ▼                  ▼                ▼
   ┌────────┐     ┌─────────────┐    ┌────────┐    ┌──────────────┐
   │ Store  │     │ RetryHandler│    │Gateway │    │ErrorHandling │
   │(State) │     │(Backoff)    │    │Sim     │    │  & Validation│
   └────────┘     └─────────────┘    └────────┘    └──────────────┘
```

### Components

1. **PaymentProcessor**: Orchestrates entire payment lifecycle
2. **PaymentStore**: Manages payment state with concurrency locks
3. **RetryHandler**: Exponential backoff with jitter strategy
4. **GatewaySimulator**: Simulates external payment gateway
5. **Logger**: Structured JSON logging
6. **ErrorHandler**: Custom error classes for specific scenarios

## API Endpoints

### 1. Initiate Payment

**POST** `/payments`

Initiates a new payment with idempotency support.

**Request Body:**
```json
{
  "amount": 100.50,
  "currency": "USD",
  "idempotencyKey": "unique-key-12345",
  "maxAttempts": 3,
  "metadata": {
    "orderId": "order-123",
    "userId": "user-456"
  }
}
```

**Response (201 Created):**
```json
{
  "success": true,
  "message": "Payment initiated successfully",
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "idempotencyKey": "unique-key-12345",
    "amount": 100.50,
    "currency": "USD",
    "state": "PENDING",
    "attempt": 0,
    "maxAttempts": 3,
    "createdAt": "2024-01-15T10:30:00Z",
    "updatedAt": "2024-01-15T10:30:00Z",
    "metadata": {
      "orderId": "order-123",
      "userId": "user-456"
    },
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

**Error Responses:**
- `400 Bad Request`: Invalid amount, currency, or format
- `409 Conflict`: Invalid state (on retry scenarios)

---

### 2. Get Payment Status

**GET** `/payments/:paymentId`

Retrieves current payment status and full event history.

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "state": "SUCCESS",
    "amount": 100.50,
    "currency": "USD",
    "attempt": 1,
    "maxAttempts": 3,
    "createdAt": "2024-01-15T10:30:00Z",
    "updatedAt": "2024-01-15T10:30:05Z",
    "events": [
      {
        "timestamp": "2024-01-15T10:30:00Z",
        "state": "PENDING",
        "description": "Payment initiated"
      },
      {
        "timestamp": "2024-01-15T10:30:01Z",
        "state": "PROCESSING",
        "description": "Payment processing started"
      },
      {
        "timestamp": "2024-01-15T10:30:05Z",
        "state": "SUCCESS",
        "description": "Payment processed successfully",
        "details": {
          "transactionId": "TXN-1234567890",
          "gatewayTimestamp": "2024-01-15T10:30:05Z"
        }
      }
    ]
  }
}
```

**Error Responses:**
- `404 Not Found`: Payment not found

---

### 3. Handle Webhook Callback

**POST** `/payments/:paymentId/webhook`

Processes asynchronous updates from payment gateway with duplicate detection.

**Request Body:**
```json
{
  "state": "success",
  "message": "Payment approved by gateway",
  "transactionId": "GW-TXN-987654321"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Webhook processed successfully",
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "state": "SUCCESS",
    "updatedAt": "2024-01-15T10:30:05Z"
  }
}
```

**Webhook Scenarios Handled:**
- **Early Callbacks**: Queued if payment is locked, processed after
- **Duplicate Callbacks**: Detected by signature, not re-processed
- **Conflicting States**: Existing state preserved (e.g., SUCCESS over FAILED)
- **Out-of-order Updates**: Last event in queue takes precedence

---

### 4. Retry Failed Payment

**POST** `/payments/:paymentId/retry`

Manually triggers retry of a failed payment.

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Payment retry initiated",
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "state": "PENDING",
    "attempt": 0,
    "updatedAt": "2024-01-15T10:35:00Z"
  }
}
```

---

### 5. Get System Statistics

**GET** `/stats`

Retrieves system health and performance metrics.

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "payments": {
      "total": 150,
      "byState": {
        "PENDING": 5,
        "PROCESSING": 2,
        "SUCCESS": 140,
        "FAILED": 3
      },
      "averageRetries": 0.45,
      "lockedPayments": 2
    },
    "gateway": {
      "totalRequests": 165,
      "processedRequests": 165,
      "successCount": 140,
      "failureCount": 25,
      "successRate": 84.84,
      "averageDuration": 1250
    },
    "timestamp": "2024-01-15T10:40:00Z"
  }
}
```

---

### 6. Health Check

**GET** `/health`

Simple health status endpoint.

**Response (200 OK):**
```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:40:00Z"
}
```

---

### 7. List All Payments

**GET** `/payments`

Retrieves all payments (for monitoring and debugging).

**Response (200 OK):**
```json
{
  "success": true,
  "count": 150,
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "state": "SUCCESS",
      "amount": 100.50,
      "currency": "USD",
      ...
    }
    ...
  ]
}
```

## Key Concepts

### Idempotency

Ensures duplicate requests don't create multiple payments:

```bash
curl -X POST http://localhost:3002/payments \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 100,
    "currency": "USD",
    "idempotencyKey": "unique-order-123"
  }'

# Same request - returns same payment
curl -X POST http://localhost:3002/payments \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 100,
    "currency": "USD",
    "idempotencyKey": "unique-order-123"
  }'
```

### Concurrency Control

Prevents race conditions:

```
Request 1: PENDING → PROCESSING (acquires lock)
Request 2: Tries to acquire lock → ConcurrencyError
Request 1: PROCESSING → SUCCESS (releases lock)
Request 2: Can now retry
```

### Retry Logic with Exponential Backoff

```
Attempt 1: Fail → Wait ~100ms (with jitter)
Attempt 2: Fail → Wait ~200ms (with jitter)
Attempt 3: Fail → Wait ~400ms (capped at 5000ms with jitter)
Max retries exceeded → Payment marked as FAILED
```

### Event Sourcing

Every state change is recorded:

```json
{
  "events": [
    {
      "timestamp": "2024-01-15T10:30:00Z",
      "state": "PENDING",
      "description": "Payment initiated",
      "details": {}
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

## Error Codes

| Code | HTTP | Description |
|------|------|-------------|
| `VALIDATION_ERROR` | 400 | Invalid request parameters |
| `IDEMPOTENCY_ERROR` | 409 | Idempotency key conflict |
| `CONCURRENCY_ERROR` | 409 | Payment already being processed |
| `GATEWAY_ERROR` | 502 | External gateway failure (retryable) |
| `TIMEOUT_ERROR` | 502 | Gateway request timeout |
| `MAX_RETRIES_EXCEEDED` | 502 | Payment failed after max retries |
| `PAYMENT_NOT_FOUND` | 404 | Payment not found |
| `INVALID_STATE_TRANSITION` | 400 | Invalid state change |

## Configuration

### Environment Variables

```bash
# Logging
LOG_LEVEL=INFO  # DEBUG, INFO, WARN, ERROR

# Server
PORT=3002

# Gateway simulation
GATEWAY_SUCCESS_RATE=0.85        # 85% success
GATEWAY_FAILURE_RATE=0.10        # 10% failure
GATEWAY_TIMEOUT_RATE=0.05        # 5% timeout
GATEWAY_MIN_DELAY=100            # ms
GATEWAY_MAX_DELAY=2000           # ms
GATEWAY_TIMEOUT=5000             # ms

# Retry behavior
RETRY_MAX_ATTEMPTS=3
RETRY_INITIAL_DELAY=100          # ms
RETRY_MAX_DELAY=5000             # ms
RETRY_BACKOFF_MULTIPLIER=2
RETRY_JITTER_FACTOR=0.1          # 10%
```

### Runtime Configuration

```javascript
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
  webhookTimeout: 10000,
});
```

## Observability

### Structured Logging

All events logged as JSON for easy parsing:

```json
{
  "timestamp": "2024-01-15T10:30:01Z",
  "level": "INFO",
  "context": "PaymentProcessor",
  "message": "Payment processed successfully",
  "paymentId": "550e8400-e29b-41d4-a716-446655440000",
  "transactionId": "TXN-1234567890",
  "attempts": 1
}
```

### Metrics Available

- Payment state distribution
- Success/failure rates
- Average retry attempts
- Gateway request latency
- Locked payments (concurrency)
- Request history

## Testing

Run comprehensive test suite:

```bash
npm test
```

Tests cover:
- Payment initiation and validation
- Idempotency
- Concurrency control
- Retry logic
- Webhook handling
- State transitions
- Edge cases
- API integration

## Performance Characteristics

- **Average Payment Processing**: ~200ms (with network simulation)
- **Concurrent Payments**: No limit (lock-based)
- **Memory**: O(n) where n = number of payments
- **Scalability**: Can be extended with persistent storage and message queues

## Future Enhancements

- Queue-based retry handling (Redis, RabbitMQ)
- Resilience patterns (Circuit Breaker, Rate Limiter)
- Distributed tracing (OpenTelemetry)
- Persistent storage (PostgreSQL, MongoDB)
- Multi-region support
- Load balancing
- Payment webhooks to external systems
