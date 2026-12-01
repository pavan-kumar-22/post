# pdf-service

Any PDF document from blocks or saved templates (English and Telugu). It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `pdf.health`
- `pdf.generate`

## Call it from NestJS (TCP, port 4011)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4011 },
});
const reply = await firstValueFrom(
  client.send('pdf.generate', {"blocks":[{"type":"header","company":"Your company","title":"RECEIPT"},{"type":"totals","items":[{"label":"Total","value":125000,"format":"money","strong":true}]}]}),
);
```

## Call it from anything else (HTTP)

Set `PDF_SERVICE_HTTP_PORT` (for example 5011) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5011/rpc/pdf.generate \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{"blocks":[{"type":"header","company":"Your company","title":"RECEIPT"},{"type":"totals","items":[{"label":"Total","value":125000,"format":"money","strong":true}]}]}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
