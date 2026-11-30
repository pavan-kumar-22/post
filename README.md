# Checkout, push notifications, shipping, image upload and maps

| Folder | What it is | Port |
| --- | --- | --- |
| `frontend` | React pages: `/` (Cashfree checkout), `/notifications`, `/shipping`, `/upload`, `/maps` | 5180 |
| `backend` | HTTP API gateway | 3000 |
| `shipping-service` | Shiprocket microservice (TCP) | 4003 |
| `storage-service` | AWS S3 image upload microservice (TCP) | 4004 |
| `maps-service` | Google Maps microservice (TCP) | 4005 |
| `delhivery-service` | Delhivery microservice (TCP) | 4006 |
| `uber-service` | Uber Direct microservice (TCP) | 4007 |
| `payment-service` | Cashfree and PostgreSQL microservice (TCP) | 4001 |
| `notification-service` | Firebase Cloud Messaging microservice (TCP) | 4002 |

## Setup

1. Run `npm i` in this folder. On Windows it opens a split terminal window with one
   pane per app, each installing its packages. Wait for every pane to finish.
2. Copy `backend/.env.example` to `backend/.env` and fill it in. All three server
   projects read this one file. Cashfree keys come from the Cashfree merchant dashboard
   (Test mode for sandbox).
   Shiprocket needs an API user (Shiprocket panel, Settings > API) and the nickname of a
   pickup location.
3. Put the `VITE_FIREBASE_*_TEST` web settings in `frontend/.env`.

## Run

From this folder:

```sh
npm run dev
```

A Windows Terminal window opens, split into one pane per app. If a usual port is busy,
the next free port is used and the other apps are told about it. Use the web address
printed by the command (normally http://localhost:5180). Close the window to stop
everything.

`npm run dev:one` runs all apps in the current terminal on the ports from
`backend/.env`. Without Windows Terminal, both commands run in the current terminal.

## Shiprocket modes

`SHIPROCKET_MODE` in `backend/.env`:

- `test` (default): the shipping service returns sample data and never contacts
  Shiprocket. No login is needed. This is a simulator in this project, not a Shiprocket
  sandbox, so it does not check your credentials, pickup location or real rates.
- `live`: requests go to your real account, and "Create order" creates real orders.

Restart the apps after changing it.

## Choosing a shipping company

The Shipping page lets the customer choose Shiprocket or Delhivery. The API takes
`provider=shiprocket` (default) or `provider=delhivery`: as a query parameter on
`GET` routes and a body field on `POST /shipping/orders`. `GET /shipping/providers`
lists them with their modes.

`DELHIVERY_MODE` in `backend/.env`:

- `test` (default): sample data from this project. No token needed.
- `staging`: Delhivery's test server. Needs a staging `DELHIVERY_TOKEN` from your
  Delhivery relationship manager and the registered warehouse name.
- `live`: real account and real shipments.

## Uber Direct modes

Page: `/delivery`. API: `GET /delivery/mode`, `POST /delivery/quote`,
`POST /delivery/orders`, `GET /delivery/orders/:id`, `POST /delivery/orders/:id/cancel`.

`UBER_MODE` in `backend/.env`:

- `test` (default): sample data from this project, held in memory.
- `sandbox`: Uber's API with **test** credentials from the Developers tab of
  direct.uber.com; requests Uber's simulated courier.
- `live`: production credentials; books real couriers.

Test and production use the same Uber address, so the credentials decide whether a
delivery is real. Never put production credentials in `sandbox` mode. Confirm that
Uber Direct's API is offered in your country before going further.

## Image upload modes

`S3_MODE` in `backend/.env`:

- `test` (default): images are saved in `storage-service/uploads/`. AWS is not contacted
  and no keys are needed.
- `live`: images go to the private bucket `AWS_S3_BUCKET`, and the preview uses a link
  that expires after one hour. The access key needs `s3:PutObject` and `s3:GetObject`
  on `arn:aws:s3:::your-bucket/uploads/*`.

## Maps modes

`GOOGLE_MAPS_MODE` in `backend/.env`:

- `test` (default): sample places and straight-line routes; the page draws a sketch
  instead of a map. Google is not contacted.
- `live`: real, billed requests.

For live mode, in Google Cloud turn on billing and enable **Places API (New)**,
**Routes API**, **Geocoding API** and **Maps JavaScript API**. Use two keys:

| Setting | File | Restrict the key to |
| --- | --- | --- |
| `GOOGLE_MAPS_API_KEY` | `backend/.env` | Places, Routes and Geocoding APIs (and your server IP) |
| `VITE_GOOGLE_MAPS_API_KEY` | `frontend/.env` | Maps JavaScript API and your website address |

Set daily quotas in Google Cloud to limit cost.

## Push to GitHub

```sh
npm run push -- "your message"
```

Commits and pushes this repository. `npm run push -- --dry-run` only lists the changes. It stops if a `.env` file or
`node_modules` would be uploaded.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/payments/product` | Item and price |
| POST | `/payments/orders` | `{ name, email, phone }`, creates a Cashfree order |
| GET | `/payments/orders/:orderId` | Payment status |
| POST | `/payments/webhook` | Cashfree webhook (signature checked) |
| GET | `/shipping/serviceability?pickupPostcode&deliveryPostcode&weight&cod` | Couriers and rates |
| POST | `/shipping/orders` | Creates a real Shiprocket order |
| GET | `/shipping/track/:awb` | Tracking |
| POST | `/uploads` | Multipart field `file`: JPG, PNG, GIF or WEBP up to 5 MB |
| GET | `/maps/autocomplete?input` | Address suggestions |
| GET | `/maps/places/:placeId` | One place |
| GET | `/maps/search?query&lat&lng` | Nearby places, nearest by road first |
| GET | `/maps/geocode?address` | Address to coordinates |
| GET | `/maps/reverse?lat&lng` | Coordinates to address |
| POST | `/maps/route` | `{ origin, destination, mode }`: distance, time and path |
| POST | `/notifications/send` | `{ token, type, title, body }`; `type` is `general`, `order`, `payment` or `offer` |

## Before going live

- Add sign-in to `/notifications/send` and rate limiting to the public routes.
- Add sign-in to `POST /shipping/orders` and `POST /uploads`.
- Keep ports 4001 to 4007 private.
- Set `CASHFREE_ENV=production`, an https `FRONTEND_URL` and `PUBLIC_API_URL`.
- Serve the frontend so that `/api/*` is forwarded to the backend (the Vite proxy is for development only).
