# email-service

Email with Amazon SES. It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `email.mode`
- `email.send`

## Call it from NestJS (TCP, port 4010)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4010 },
});
const reply = await firstValueFrom(
  client.send('email.send', {"to":"a@example.com","subject":"Hello","text":"Message"}),
);
```

## Call it from anything else (HTTP)

Set `EMAIL_SERVICE_HTTP_PORT` (for example 5010) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5010/rpc/email.send \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{"to":"a@example.com","subject":"Hello","text":"Message"}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
