# payment-service

Cashfree payments with order storage in PostgreSQL. It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `payments.product`
- `payments.create-order`
- `payments.create-for-amount`
- `payments.get-order`
- `payments.webhook`

## Call it from NestJS (TCP, port 4001)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4001 },
});
const reply = await firstValueFrom(
  client.send('payments.create-order', {"name":"Ravi","email":"ravi@example.com","phone":"9999999999"}),
);
```

## Call it from anything else (HTTP)

Set `PAYMENT_SERVICE_HTTP_PORT` (for example 5001) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5001/rpc/payments.create-order \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{"name":"Ravi","email":"ravi@example.com","phone":"9999999999"}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
