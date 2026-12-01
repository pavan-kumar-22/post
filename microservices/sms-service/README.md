# sms-service

SMS one-time codes and templates with 2Factor. It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `sms.mode`
- `sms.send-otp`
- `sms.verify-otp`
- `sms.send`

## Call it from NestJS (TCP, port 4009)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4009 },
});
const reply = await firstValueFrom(
  client.send('sms.send-otp', {"phone":"+919999999999"}),
);
```

## Call it from anything else (HTTP)

Set `SMS_SERVICE_HTTP_PORT` (for example 5009) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5009/rpc/sms.send-otp \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{"phone":"+919999999999"}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
