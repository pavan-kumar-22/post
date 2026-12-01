# Checkout, push notifications, shipping, image upload and maps

| Folder | What it is | Port |
| --- | --- | --- |
| `frontend` | React pages: `/` (Cashfree checkout), `/notifications`, `/shipping`, `/upload`, `/maps` | 5180 |
| `ecomService` | Customer website (yours to build) | 5181 |
| `serviceperson` | Field staff website (yours to build) | 5182 |
| `shopowner` | Shop owner website (yours to build) | 5183 |
| `backend` | HTTP API gateway | 3000 |
| `microservices/shipping-service` | Shiprocket microservice (TCP) | 4003 |
| `microservices/storage-service` | AWS S3 image upload microservice (TCP) | 4004 |
| `microservices/maps-service` | Google Maps microservice (TCP) | 4005 |
| `microservices/delhivery-service` | Delhivery microservice (TCP) | 4006 |
| `microservices/uber-service` | Uber Direct microservice (TCP) | 4007 |
| `microservices/whatsapp-service` | WhatsApp Cloud API microservice (TCP) | 4008 |
| `microservices/sms-service` | 2Factor SMS microservice (TCP) | 4009 |
| `microservices/email-service` | Amazon SES email microservice (TCP) | 4010 |
| `microservices/payment-service` | Cashfree and PostgreSQL microservice (TCP) | 4001 |
| `microservices/notification-service` | Firebase Cloud Messaging microservice (TCP) | 4002 |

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

Windows Terminal opens two tabs: one with the backend and the four websites, one with
the services. In `ecomService`, `serviceperson` and `shopowner`, call the backend as
`/api/...`; the dev server forwards it. Payment pages return to `FRONTEND_URL`, which
locally is the `frontend` app.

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

## WhatsApp modes

Page: `/whatsapp`. API: `GET /whatsapp/mode`, `POST /whatsapp/send`,
`GET /whatsapp/messages`, `GET` and `POST /whatsapp/webhook`.

`WHATSAPP_MODE` in `backend/.env`:

- `test` (default): nothing is sent; replies are samples.
- `live`: calls Meta. Meta's free test number works here.

To try Meta's test number: create an app at developers.facebook.com, add WhatsApp,
and on **API Setup** copy the phone number ID and access token (the temporary token
expires quickly) and add your own number as a recipient. Set `WHATSAPP_MODE=live`,
`WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` and `ADMIN_KEY`.
Send the `hello_world` template first: plain text only works within 24 hours of the
person's last message to you.

To receive replies, give Meta the public https address
`https://your-domain/whatsapp/webhook` with `WHATSAPP_VERIFY_TOKEN`, set
`WHATSAPP_APP_SECRET`, and subscribe to the `messages` field. The message list is
held in memory and cleared on restart.

## SMS and email modes

In live mode, the WhatsApp, SMS and email routes need the `x-admin-key` header
equal to `ADMIN_KEY` (the pages ask for it).

SMS (`/sms`, 2Factor.in), `SMS_MODE`:

- `test` (default): nothing is sent; the code is `123456`.
- `live`: needs `TWOFACTOR_API_KEY`. `TWOFACTOR_OTP_TEMPLATE` is optional; template
  messages also need `TWOFACTOR_SENDER_ID` and a template approved in 2Factor (DLT).
  A code expires after 10 minutes and allows 5 tries; resending waits 30 seconds.

API: `GET /sms/mode`, `POST /sms/otp`, `POST /sms/otp/verify`, `POST /sms/send`.
The 2Factor request formats follow third-party guides: confirm them with 2Factor.

Email (`/email`, Amazon SES), `EMAIL_MODE`:

- `test` (default): nothing is sent.
- `live`: needs `SES_REGION`, a verified `SES_FROM_EMAIL`, the AWS keys and the
  `ses:SendEmail` permission. While the SES account is in its sandbox, recipients must
  be verified too; `success@simulator.amazonses.com` can be used for testing.

API: `GET /email/mode`, `POST /email/send`.

## Image upload modes

`S3_MODE` in `backend/.env`:

- `test` (default): images are saved in `microservices/storage-service/uploads/`. AWS is not contacted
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

## Shop and services platform

The business logic is in `backend/src/commerce`; it calls the integration services.
Tables are created in the `commerce` schema of `DATABASE_URL` on first use.

Start: set `ADMIN_PHONE` in `backend/.env`, run `npm run dev`, then sign in with that
number (`POST /auth/otp`, then `POST /auth/login`). Send the returned token as
`Authorization: Bearer <token>`. Money fields are in paise.

| Who | Routes |
| --- | --- |
| Anyone | `GET /categories`, `/shops`, `/products?shopId&q` |
| Signed in | `GET /auth/me`, `POST /auth/logout` |
| Customer, shop sales | `POST /checkout/options`, `POST /orders`, `GET /orders`, `GET /orders/:id` |
| Customer, services | `POST /enquiries`, `GET /enquiries`, `GET /enquiries/:id`, `POST /enquiries/:id/approve`, `/reject`, `/pay` |
| Shop owner | `GET /shop/summary`, `GET` and `POST /shop/products`, `PATCH /shop/products/:id`, `POST /shop/products/:id/stock`, `GET /shop/orders`, `POST /shop/orders/:id` with `{ action }` |
| Field staff | `GET /staff/jobs`, `POST /staff/jobs/:id/measurements`, `/quote`, `/progress` |
| Admin | `GET /admin/summary`, `POST /admin/categories`, `/admin/shops`, `GET` and `POST /admin/staff`, `GET /admin/enquiries`, `POST /admin/enquiries/:id/assign`, `/quote`, `/send-quote`, `/inspection` |

### Carpentry, fencing and roofing sheets

Web pages: `/services` (prices and feet calculator), `/my-jobs`, `/staff`, `/admin`.

1. Admin signs in at `/admin` and fills the rate card: for each work type the unit,
   selling price, material cost, labour cost, wastage and minimum units.
2. Customers choose work on `/services`, enter feet and see the price, then request a
   visit.
3. Admin plans the visit; staff enter measurements and make the quote from the rate card.
4. Admin sends it; the customer approves and pays; staff update progress and expenses.
5. Admin sees expected and actual cost and profit for each job.

| Measured by | Calculation |
| --- | --- |
| Square feet (roofing sheets, doors) | length x width x quantity x rate |
| Running feet (fencing, railings) | length x quantity x rate |
| Piece | quantity x rate |
| Fixed | one amount |

Cost = size x (material cost x (1 + wastage%) + labour cost). `SERVICE_GST_PERCENT`
adds GST to quotes; GST is not counted as sales. API: `GET /service-items`,
`POST /estimate`, `/admin/service-items`, `/admin/enquiries/:id/costing`, and
`POST .../expenses`.

#### Material list

On `/admin`, open a work type and add its material rules, or load the roofing or
fencing starter list and then set your own sizes and costs.

| Rule | Quantity (before wastage) |
| --- | --- |
| Sheets | up(length / cover width) x up(width / sheet length) x quantity |
| Pipe rows (purlins) | (up(width / spacing) + 1) x length x quantity, in feet |
| Posts | (up(length / spacing) + 1) x amount per post x quantity |
| Per measured unit | size x amount |
| Per job | amount, once for each line |

"up" means round up. Wastage is added and the result rounded up to whole units. For
roofs, **length** runs along the side where sheets sit next to each other and
**width** is the slope that the sheet length covers. A work type with a material list
takes its expected cost from the list plus labour; the single "material cost" and its
wastage are then ignored. The office sees quantities and cost; assigned staff see
quantities only. A saved quote keeps its list, so save the quote again after changing
rules.

### Web pages by user

| Page | Who | What |
| --- | --- | --- |
| `/shop` | Customer | Products, cart, delivery choice, payment |
| `/orders` | Customer | Order status and tracking |
| `/services`, `/my-jobs` | Customer | Feet calculator, requests, quotes, payments |
| `/seller` | Shop owner | Summary, orders, products and stock |
| `/staff` | Field staff | Jobs, measurements, quotes, progress, expenses |
| `/admin` | Office | Jobs, rate card, materials, staff, categories, shops |

Rules in this version:

- Stock is held for 10 minutes while the customer pays. An order is paid only when the
  payment service confirms it. A payment that arrives after the stock is gone is marked
  `REFUND_DUE`.
- Shop order steps: accept (or reject), pack, dispatch (books the chosen courier),
  deliver. Pickup orders go from pack to deliver.
- Commission: the shop's rate, otherwise the category's, fixed at delivery.
- Services: assign, measure, quote, office sends it, customer approves, pays the
  advance (`ADVANCE_PERCENT`), progress, inspection, final payment.
- Shop delivery costs Rs 20, plus Rs 8 per km after 2 km, up to 10 km.

Not included yet: POS counter billing, dealer leads, refunds to the customer, payouts
to shops, GST invoices, notifications and contract signing. Refunds and payouts are
recorded in the ledger and must be paid by hand.

With `SMS_MODE=test` the sign-in code is `123456`, so anyone can sign in as any
number. Use it only on your own computer. Production refuses sign-in unless
`SMS_MODE=live`.

## Money rules

- Product prices include GST. Commission is worked out on the value without GST.
- A shop's order is settled after the return time (`returnWindowDays`) when no return is
  waiting. Approved returns are deducted, from a later settlement if already paid.
- A return can cover some items. It restocks them (unless the admin says not to) and
  reverses the matching commission.
- Service advance needs a contract signed with an OTP. Money paid is held until the
  office approves that stage or passes the inspection; only then is a dealer owed or a
  direct job counted as income.
- An order a shop did not accept in time can be cancelled by the admin. Refunds are
  sent by hand and recorded under the order.

## Tests

```sh
npm run test:flows
```

Builds and starts the backend and the services it needs on spare ports, runs every
business flow against a temporary database schema and Cashfree sandbox, then removes
its data. Stop it from running against production keys; it refuses
`CASHFREE_ENV=production`.

Database changes are migrations in `backend/src/commerce/migrations.ts`, applied on
first use. Never edit one that has run; add a new one.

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
- Keep ports 4001 to 4010 private.
- Set `CASHFREE_ENV=production`, an https `FRONTEND_URL` and `PUBLIC_API_URL`.
- Serve the frontend so that `/api/*` is forwarded to the backend (the Vite proxy is for development only).
