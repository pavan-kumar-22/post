# Fencing and wood work: contract management

Customers send a requirement; the office inspects, estimates, quotes, collects payments
in stages and follows the work to completion.

| Folder | What it is | Local address |
| --- | --- | --- |
| `backend` | One NestJS app with all business rules, PostgreSQL, SMS codes, photos, PDF and payments | http://localhost:3000 |
| `frontend` | Admin website | http://localhost:5180 |
| `ecomService` | Customer website | http://localhost:5181 |
| `shared` | Colours, components and business details used by both websites | |

`microservices`, `serviceperson` and `shopowner` are kept for later. They are not
installed, run or needed.

## Run

```sh
npm i        # installs backend, frontend and ecomService
npm run dev  # runs those three
```

Copy `backend/.env.example` to `backend/.env` first. Set `DATABASE_URL` and
`ADMIN_PHONE`. In test mode the sign-in code is `123456` and nothing is sent.

## Change the look and the business details

| To change | Edit |
| --- | --- |
| Colours, buttons, cards, corners | `shared/theme.css` |
| Company name, phone, WhatsApp, address, gallery, testimonials, service choices | `shared/business.js` |
| Company name printed on PDFs, GST % | Admin website, Settings |
| Shared components (status, quotation, payments, sign-in) | `shared/ui.jsx` |
| Telugu words | `shared/te.js` (customer) and `shared/te-admin.js` (admin): English on the left, Telugu on the right |

## Telugu

Both websites have a **తెలుగు / English** button. Words are in `shared/te.js` and
`shared/te-admin.js`; a word missing there shows in English.

When you add or change text on a screen:

```sh
npm run translate             # lists words with no Telugu (nothing is sent anywhere)
npm run translate -- --live   # translates them with Google and saves shared/te-auto.json
```

Live needs `GOOGLE_TRANSLATE_API_KEY` in `backend/.env`: in Google Cloud turn on the
**Cloud Translation API** and create a key limited to it. Only the screens' own words are
sent, never a customer's name, address or typed text. Words you write by hand in `te.js`
or `te-admin.js` always win over Google's, so a bad translation is fixed by writing the
right one there. Sentences with a number or name inside must be written as
`tr('Pay {0} online', amount)` so the Telugu can put the number in the right place. Have a
Telugu speaker read the screens before launch.

## Designs and prices

1. Admin, Designs & prices, Add design: up to 6 photos, name (English and Telugu), category,
   price per sq ft, running ft or piece, details, and your own material and labour cost.
2. The design appears on the customer website at once. Hide it with "Show on the website".
3. The customer opens it, enters sizes and sees the estimate with GST.
4. "Request this work" sends it with the sizes. Admin sees the same estimate and can make
   the quotation from it, or measure the site first.

Customers never see your costs.

## The flow

1. Customer chooses Fencing & Rekulu or Wood Works, gives sizes and photos, and gets a
   request ID such as `REQ-2026-0001`.
2. Admin reviews, plans a visit if needed, and records verified measurements. The
   customer's own sizes are kept.
3. Admin builds the estimate and sends it; it can be shared on WhatsApp as a PDF.
4. Customer approves and signs with a one-time code. Payment stages are set: 10% advance,
   60% before the work, 30% after completion.
5. Money is paid online, or admin records cash, UPI, bank or cheque.
6. Work cannot start until the 60% is recorded. Admin posts progress and photos.
7. Admin makes the work order (team, supervisor, dates) once the advance is in; it can be put on
   hold, and no progress can be posted while on hold.
8. Final inspection, then the last 30% closes the job.

Material price list: Admin, Materials. Material formulas: inside each design.

## Deploy

One server can run everything.

```sh
npm i
VITE_API_URL=https://api.example.com npm run build
npm start          # the backend; use pm2 or systemd to keep it running
```

- Serve `ecomService/dist` and `frontend/dist` as static sites (Nginx, S3 with
  CloudFront, or similar) and send unknown paths to `index.html`.
- Build from the whole repository: both websites use `shared`.
- In `backend/.env` set `NODE_ENV=production`, `SMS_MODE=live`, `CORS_ORIGINS` to the two
  website addresses, `FRONTEND_URL` to the customer website and `PUBLIC_API_URL` to the
  backend. With `NODE_ENV=production`, sign-in is refused unless `SMS_MODE=live`.
- `VITE_API_URL` is read when building, so build again if the address changes.
- With `S3_MODE=test`, photos stay on the server's disk in `backend/uploads`: use
  `live` or back that folder up.
- Serve everything over https.

## Check

```sh
npm run test:flows
```

Builds and starts the backend on a spare port with a temporary database schema, runs
the whole business flow, then removes its data. It refuses to run with
`CASHFREE_ENV=production`. Database changes are in
`backend/src/commerce/migrations.ts`: add new ones, never edit one that has run.

## Done and not yet done

| Area | State |
| --- | --- |
| Customer website, request with photos, account | Done |
| Admin requests, inspection, quotation, PDF, WhatsApp share | Done |
| Approval, signing, 10/60/30 payments, progress, completion | Done |
| Estimate builder with material and labour rate on every line | Not yet |
| Quotation shared and viewed dates | Done |
| Payment receipts (PDF) | Done |
| Work order (number, team, supervisor, dates, hold) | Done |
| Reports (conversion, money, profit by job, customers, spreadsheet export) | Done |
| Telugu on both websites (button in the top bar or side menu) | Done |
| Gallery upload from admin | Not yet |
| Limit on sign-in code requests (6 per 10 minutes per address) | Done. Behind a proxy set TRUST_PROXY=1 |

Shop, POS, dealer and courier code is still in `backend/src/commerce`, with its pages
switched off.
