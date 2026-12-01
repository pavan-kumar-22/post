# uber-service

Uber Direct deliveries (test, sandbox, live). It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `delivery.mode`
- `delivery.quote`
- `delivery.create`
- `delivery.get`
- `delivery.cancel`

## Call it from NestJS (TCP, port 4007)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4007 },
});
const reply = await firstValueFrom(
  client.send('delivery.mode', {}),
);
```

## Call it from anything else (HTTP)

Set `UBER_SERVICE_HTTP_PORT` (for example 5007) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5007/rpc/delivery.mode \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
