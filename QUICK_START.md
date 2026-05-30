# Quick Start Guide

## 🚀 Start the Server

```bash
cd c:\Users\anas8\OneDrive\Desktop\Node
npm install    # Only needed once
npm start      # Starts on port 3002
```

Server output:
```
{"timestamp":"2026-05-30T07:00:40.356Z","level":"INFO","context":"Server","message":"Server is running on port 3002"}
```

## 📝 Test with Examples

```bash
node examples.js
```

This demonstrates:
- Payment initiation
- Idempotency
- Concurrent payments
- Status tracking
- Webhook callbacks
- Duplicate detection
- System statistics
- Event sourcing
- Error handling

## 🧪 Run Tests

```bash
npm test
```

## 📡 API Quick Reference

### Create Payment
```bash
curl -X POST http://localhost:3002/payments \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 99.99,
    "currency": "USD",
    "idempotencyKey": "order-123",
    "metadata": {"orderId": "ORD-123"}
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid...",
    "state": "PENDING",
    "amount": 99.99,
    "currency": "USD"
  }
}
```

### Check Payment Status
```bash
curl http://localhost:3002/payments/{paymentId}
```

### Send Webhook Callback
```bash
curl -X POST http://localhost:3002/payments/{paymentId}/webhook \
  -H "Content-Type: application/json" \
  -d '{"state": "success", "message": "Approved"}'
```

### Get Statistics
```bash
curl http://localhost:3002/stats
```

### Health Check
```bash
curl http://localhost:3002/health
```

## 📁 Project Files

### Main Files
- `server.js` - Express application
- `src/payment-processor.js` - Core logic
- `src/payment-store.js` - State management
- `src/retry-handler.js` - Retry logic
- `src/gateway-simulator.js` - Gateway simulation
- `examples.js` - Usage examples
- `tests/` - Test files

### Documentation
- `README.md` - Full documentation
- `API_DOCUMENTATION.md` - API reference
- `PROJECT_SUMMARY.md` - Project overview
- `.env.example` - Configuration template

## 🔧 Configuration

Create `.env` file (optional):
```bash
PORT=3002
LOG_LEVEL=INFO
GATEWAY_SUCCESS_RATE=0.85
GATEWAY_FAILURE_RATE=0.10
GATEWAY_TIMEOUT_RATE=0.05
```

Or use defaults (see `.env.example`).

## 💡 Key Features to Try

### 1. Idempotency
```bash
# Request 1
curl -X POST http://localhost:3002/payments \
  -d '{"amount": 100, "currency": "USD", "idempotencyKey": "key-001"}'

# Request 2 (same key)
curl -X POST http://localhost:3002/payments \
  -d '{"amount": 100, "currency": "USD", "idempotencyKey": "key-001"}'

# Both return same payment ID ✓
```

### 2. Retry Logic
- Payment fails on first attempt
- Automatically retries with exponential backoff
- Max 3 attempts by default
- Check logs to see retry events

### 3. Concurrency Control
- Multiple simultaneous payments work fine
- Same payment can't be processed twice simultaneously
- Returns ConcurrencyError if attempted

### 4. Webhook Handling
```bash
curl -X POST http://localhost:3002/payments/{id}/webhook \
  -d '{"state": "success", "message": "OK"}'
```

### 5. Statistics
```bash
curl http://localhost:3002/stats
```
Shows:
- Total payments
- State distribution
- Gateway success rate
- Average response time

## 📊 Monitoring

### View Logs
Logs are JSON formatted, one per line:
```json
{"timestamp":"2026-05-30T07:00:40Z","level":"INFO","context":"Server","message":"Server running"}
```

### Set Log Level
```bash
LOG_LEVEL=DEBUG npm start
```

### Check Payment History
```bash
curl http://localhost:3002/payments/{id} | jq '.data.events'
```

## 🐛 Troubleshooting

### Port Already in Use
```bash
# Use different port
PORT=3003 npm start
```

### Dependencies Missing
```bash
npm install
```

### Tests Failing
```bash
npm test -- --verbose
```

### Server Won't Start
```bash
# Check Node version (14+)
node --version

# Check port 3002 is free
# Or use different port: PORT=3001 npm start
```

## 📚 Learn More

- [Full README](./README.md)
- [API Documentation](./API_DOCUMENTATION.md)
- [Project Summary](./PROJECT_SUMMARY.md)
- [Code Examples](./examples.js)
- [Source Code](./src/)

## 🎯 Common Tasks

### Create Test Payment
```bash
node -e "
const proc = require('./src/payment-processor');
const p = new proc();
p.initiatePayment({amount: 100, currency: 'USD'})
  .then(console.log);
"
```

### Run Specific Test
```bash
npm test -- --testNamePattern="Idempotency"
```

### Check Specific Payment
```bash
curl http://localhost:3002/payments/{paymentId} | jq
```

### View System Health
```bash
curl http://localhost:3002/stats | jq
```

## ✅ Verification

- [ ] Server starts on port 3002
- [ ] Examples run without errors
- [ ] Tests pass
- [ ] Can create payments
- [ ] Idempotency works
- [ ] Webhooks process correctly
- [ ] Statistics show accurate data

---

**Next**: Read [README.md](./README.md) for detailed documentation.
