# maps-service

Google Maps search, geocoding and routes. It holds no business rules and reads no business tables, so the folder can
be copied into another project.

## Run on its own

```sh
npm ci
cp .env.example .env   # then fill it in
npm run build
npm run start:prod
```

## Messages

- `maps.mode`
- `maps.autocomplete`
- `maps.place`
- `maps.search`
- `maps.geocode`
- `maps.reverse`
- `maps.route`

## Call it from NestJS (TCP, port 4005)

```ts
const client = ClientProxyFactory.create({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 4005 },
});
const reply = await firstValueFrom(
  client.send('maps.geocode', {"address":"Benz Circle, Vijayawada"}),
);
```

## Call it from anything else (HTTP)

Set `MAPS_SERVICE_HTTP_PORT` (for example 5005) and a `SERVICE_API_KEY` of at least 24
characters, then:

```sh
curl -X POST http://127.0.0.1:5005/rpc/maps.geocode \
  -H "x-api-key: $SERVICE_API_KEY" -H "content-type: application/json" \
  -d '{"address":"Benz Circle, Vijayawada"}'
```

`GET /health` needs no key. TCP traffic is not authenticated: keep that port private.
