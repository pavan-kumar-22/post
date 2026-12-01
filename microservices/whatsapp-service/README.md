# whatsapp-service

WhatsApp Cloud API messages and webhooks. It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `whatsapp.mode`
- `whatsapp.messages`
- `whatsapp.send`
- `whatsapp.verify`
- `whatsapp.webhook`

## Call it from NestJS (TCP, port 4008)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4008 },
});
const reply = await firstValueFrom(
  client.send('whatsapp.send', {"type":"text","to":"+919999999999","body":"Hello"}),
);
```

## Call it from anything else (HTTP)

Set `WHATSAPP_SERVICE_HTTP_PORT` (for example 5008) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5008/rpc/whatsapp.send \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{"type":"text","to":"+919999999999","body":"Hello"}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
