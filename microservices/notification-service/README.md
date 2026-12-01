# notification-service

Firebase push notifications. It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `notifications.send`

## Call it from NestJS (TCP, port 4002)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4002 },
});
const reply = await firstValueFrom(
  client.send('notifications.send', {"token":"<device token>","type":"general","title":"Hello","body":"Message text"}),
);
```

## Call it from anything else (HTTP)

Set `NOTIFICATION_SERVICE_HTTP_PORT` (for example 5002) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5002/rpc/notifications.send \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{"token":"<device token>","type":"general","title":"Hello","body":"Message text"}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
