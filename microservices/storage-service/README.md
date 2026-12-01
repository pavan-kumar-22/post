# storage-service

Image upload to AWS S3 (test and live modes). It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `storage.mode`
- `storage.upload`

## Call it from NestJS (TCP, port 4004)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4004 },
});
const reply = await firstValueFrom(
  client.send('storage.mode', {}),
);
```

## Call it from anything else (HTTP)

Set `STORAGE_SERVICE_HTTP_PORT` (for example 5004) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5004/rpc/storage.mode \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
