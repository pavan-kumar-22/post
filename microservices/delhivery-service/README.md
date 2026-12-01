# delhivery-service

Delhivery couriers (test, staging, live). It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `shipping.mode`
- `shipping.serviceability`
- `shipping.create-order`
- `shipping.track`

## Call it from NestJS (TCP, port 4006)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4006 },
});
const reply = await firstValueFrom(
  client.send('shipping.serviceability', {"pickupPostcode":"520001","deliveryPostcode":"520002","weight":1,"cod":false}),
);
```

## Call it from anything else (HTTP)

Set `DELHIVERY_SERVICE_HTTP_PORT` (for example 5006) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5006/rpc/shipping.serviceability \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{"pickupPostcode":"520001","deliveryPostcode":"520002","weight":1,"cod":false}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
