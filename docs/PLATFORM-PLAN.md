# Commerce, POS and Home Services Platform: plan and phases

Date: 1 December 2026 · Status: **approved; phase 0 done, waiting for your review before phase 1**

### Phase 0 result
All 16 end-to-end checks of `npm run test:flows` pass. Section 2 describes the code
**before** phase 0.

| Problem (2.3) | Now |
| --- | --- |
| 1, 3 Settlements | Paid from the ledger, GST included; later returns deducted |
| 2 Returns | Window checked, stock returned, matching commission reversed, part returns |
| 4 Dealer share | Owed only for approved stages or after inspection |
| 5 Contract | Required before the advance |
| 6 Double payment | One open payment for each stage; the same page is reopened |
| 7 Direct jobs | Income and GST recorded on approval; kept out of commission totals |
| 8 Counter prices | Device price kept and flagged when it differs from the catalogue |
| 9 Accept time | Admin sees late orders and can cancel them (not automatic) |
| 10 Refunds | Recorded with a reference. Sending money through the gateway is phase 6 |
| 12 Migrations | Added |
| Found during testing | Dealers had no way to report progress: route added |


---

## 1. What we are building

One platform, one backend, four apps, reusable services.

- A customer buys products from nearby shops (delivery or pickup) and books home services
  (carpentry, fencing, roofing sheets and more).
- A shop sells online and at the counter (POS) from **one stock**.
- Field staff measure, quote and do the work.
- Dealers take service leads.
- You (admin) configure everything and see every rupee and every commission.
- Customers get proper PDFs.
- Each reusable part can be taken into another project without rewriting it.

---

## 2. Where the code is today (checked, not assumed)

### 2.1 What was run on the current code

| Check | Result |
| --- | --- |
| Type check: backend and all 11 services | Passed |
| Unit tests: backend and services that have tests | Passed (notification service has none) |
| Build and lint: all four web apps | Passed |
| End-to-end test of the **older** shop and service flows | All steps passed |
| Newer features (POS, dealers, returns, settlements, contract, milestones, change orders, settings, PDFs through the API) | **No end-to-end test** |
| Screens clicked in a browser | **Not done** |

46 files are changed or new and **not committed**. Part of your pasted plan is already
written there.

### 2.2 Status by area

| Area | Backend | Screens |
| --- | --- | --- |
| OTP login and roles | Working | In `frontend` |
| Shops, products, stock, online orders, delivery choice | Working | In `frontend` |
| Feet calculator, rate card, material list, job journey | Working | In `frontend` |
| POS sync, dealer leads, returns, settlements, commissions | Written, untested | Admin views only |
| Contract OTP, milestones, change orders | Written, untested | Partly |
| App mode (shop / services / both) | Setting is stored | No customer app uses it |
| PDF service | Written, fixed to this business | Admin buttons only |
| `ecomService`, `serviceperson`, `shopowner` | n/a | **Empty starter pages** |
| Capacitor, offline POS, offline field work | Not started | Not started |

### 2.3 Problems found in the code. Fix these first.

| # | Problem | Effect |
| --- | --- | --- |
| 1 | A shop settlement leaves out GST, although the ledger owes the shop that GST | **Shops are underpaid** and a balance stays open forever |
| 2 | Approving a return does not put stock back, ignores the return window, and reverses all commission | Wrong stock, late returns accepted |
| 3 | A return after settlement is not deducted from the next settlement | Platform loses money |
| 4 | A dealer's share becomes payable when the customer pays the advance | You could pay a dealer **before the work is done** |
| 5 | The advance can be paid without signing the contract | Contract rule is not enforced |
| 6 | The same service stage can open several payments | A customer can pay twice |
| 7 | Direct-job profit is added to the same total as commission, and direct-job money is never moved to income | Dashboard totals and ledger are misleading |
| 8 | POS accepts the price and GST sent by the device without flagging differences | Bills can differ from the catalogue unnoticed |
| 9 | The shop "accept within 5 minutes" time is saved but nothing acts on it | Orders can wait forever |
| 10 | Refunds are only recorded; nothing returns money to the customer | Manual work, easy to miss |
| 11 | PDF fonts cannot show Telugu or the ₹ sign | Telugu names print wrongly |
| 12 | Database changes run as edits at startup, with no migration history | Risky once real data exists |

---

## 3. Target design

```mermaid
flowchart TB
  subgraph Apps
    A[frontend 5180<br/>Admin]
    C[ecomService 5181<br/>Customer, Android and iOS]
    O[shopowner 5183<br/>Shop, POS, Dealer]
    S[serviceperson 5182<br/>Field staff]
  end
  subgraph Backend["backend 3000: one API, all business rules"]
    AUTH[Login, roles, settings]
    SHOP[Catalogue, stock, orders, POS, returns]
    SVC[Enquiries, leads, quotes, contracts, projects]
    MONEY[Payments, ledger, commission, settlements]
    DOC[Documents and notifications]
  end
  DB[(PostgreSQL)]
  subgraph MS[microservices: no business rules, reusable]
    PAY[payment] 
    MSG[sms, whatsapp, email, push]
    SHIP[uber, delhivery, shiprocket]
    MAP[maps]
    FILE[storage]
    PDF[pdf engine]
  end
  Apps --> Backend --> DB
  Backend --> MS
```

### 3.1 Rules that keep it reusable

| Part | Rule |
| --- | --- |
| `backend` | All business rules live here. Apps never calculate money. Modules grouped by domain: `identity`, `commerce`, `services`, `finance`, `documents` |
| `microservices/*` | Never read business tables. Input is plain data, output is plain data. Each has `health`, `mode` (test/live), its own `.env.example`, a README with sample requests, and works from TCP **or** HTTP with an API key, so non-NestJS projects can use it |
| `packages/shared` (new) | One copy of the API client, login, money and date formats, Telugu/English text and form components, used by all four apps |
| Settings | Anything that differs between businesses (names, logo, tax, commission, categories) is data, not code |

To reuse a service in another project: copy its folder, copy `.env.example`, start it,
send the documented JSON. Today the services read `backend/.env`; each will also accept
its own `.env`.

---

## 4. The PDF engine (reusable in any application)

Today's service knows only five documents of this business. The new one knows **no
business at all**. The calling app sends the values and the layout blocks; **only what it
sends is shown**.

### 4.1 Request

```json
{
  "paper": "A4",
  "locale": "en-IN",
  "theme": { "color": "#1d4ed8", "logoUrl": "https://example.com/logo.png" },
  "blocks": [
    { "type": "header", "title": "QUOTATION", "company": "Your Company",
      "details": ["GSTIN 00XXXXX0000X0X0", "Vijayawada"] },
    { "type": "fields", "columns": 2, "items": [
      { "label": "Quote no", "value": "Q-2026-0042" },
      { "label": "Customer", "value": "రవి కుమార్" } ] },
    { "type": "table",
      "columns": [
        { "key": "work", "label": "Work" },
        { "key": "size", "label": "Size", "align": "right" },
        { "key": "amount", "label": "Amount", "align": "right", "format": "money" } ],
      "rows": [ { "work": "Roofing sheet work", "size": "300 sq ft", "amount": 3600000 } ] },
    { "type": "totals", "items": [ { "label": "Total", "value": 3600000, "format": "money", "strong": true } ] },
    { "type": "text", "title": "Terms", "lines": ["Valid for 7 days"] },
    { "type": "qr", "value": "https://example.com/q/42" },
    { "type": "signature", "label": "Customer", "signedNote": "Verified by OTP" }
  ],
  "footer": { "text": "Thank you", "pageNumbers": true }
}
```

A different application (a school, a clinic) sends different blocks to the same service.
No code change.

### 4.2 Features

| Feature | Detail |
| --- | --- |
| Blocks | header, fields, table, totals, text, image, QR, signature, spacer, page break |
| Paper | A4, A5, 80 mm and 58 mm thermal receipt |
| Languages | English and Telugu with embedded fonts; ₹ sign |
| Saved templates | Optional: store a layout once, then send only `template` and `data` |
| Output | File bytes, or saved through the storage service with a link |
| Access | TCP and HTTP with API key; input size limits; images only from allowed hosts |

**Who owns what:** invoice numbers, tax rules and wording belong to the calling app (our
backend keeps `documents` templates and a gap-free number series). The engine only draws.

### 4.3 Documents this platform will produce

Customer order invoice, counter receipt, service quotation, signed contract, milestone and
final invoice, payment receipt, credit note for returns, shop and dealer settlement
statement, material list for staff.

---

## 5. The four apps

### 5.1 Admin: `frontend`

| Section | Contents |
| --- | --- |
| Dashboard | Today's sales (online and counter), jobs, leads, money owed, alerts |
| App settings | Customer app mode (shop / services / both), service categories, banners, tax, advance %, lead timer and lock, return window |
| People | Shops, dealers, staff, riders; approval and documents |
| Shop operations | All orders and counter bills, stock, returns, refunds |
| Service operations | Requests, assign staff or send leads, quotes, contracts, milestones, inspection |
| Price book | Rates, costs, material rules, commission rules |
| Finance | Commission by source, ledger, settlements, statements, profit per job |
| Developer tests | Today's integration test pages, moved to one place |

### 5.2 Customer: `ecomService` (web, Android, iOS with Capacitor)

Start screen follows `app-config`: Shop, Services or Both. Phone login. Shop: search,
categories, nearby shops, cart across shops, delivery or pickup per shop, payment,
tracking, return, invoices. Services: feet calculator, site visit booking with photos,
quote, OTP contract, advance and milestone payments, progress timeline, warranty
complaint. Telugu and English. Bottom navigation, safe areas, back button, push
notifications, offline message.

### 5.3 Shop: `shopowner` (tablet and phone first)

| Tab | Contents |
| --- | --- |
| Billing (POS) | Barcode or search, cash/UPI/card, hold bill, receipt print and WhatsApp, **works without internet**, day closing |
| Online orders | New order alert, accept timer, pack, send or customer pickup |
| Stock | One stock for counter and online, purchases, adjustments, low stock |
| Money | Counter and online sales, commission, amount payable, statements |
| Leads | For shops that are also dealers: accept before the timer, quote, jobs |
| Staff | Cashier logins with limited access |

### 5.4 Field staff: `serviceperson` (phone first, works offline)

Today list with map directions; start and reach site; multi-line measurements with feet;
photos queued until online; quote from the price book; material checklist (quantities
only, no costs); milestone progress with proof photos; expenses with bill photo; customer
sign-off; earnings history.

---

## 6. Commission and money tracking

Every source is recorded separately and shown in admin.

| Source | How you earn | Recorded when |
| --- | --- | --- |
| Online product sale | Percent: shop rate, else category rate | Order delivered |
| Delivery | Fee charged minus courier cost | Order delivered; cost when booked |
| Counter (POS) sale | 0% (setting can change it) | Bill synced, for visibility |
| Dealer job | Percent of job value without GST | Customer paid **and** milestone approved |
| Direct job | Profit: value without GST minus actual cost | Inspection passed |
| Field staff | Not income: wage or per-job payout owed to staff | Milestone approved |
| Return or cancellation | Reverses the matching share | Approval |

Rules: money in paise; every event writes a balanced ledger entry; nothing is edited, only
reversed; each report total must equal the ledger total (tested automatically).

---

## 7. One complete example

All prices, rates and costs below are **made-up examples**. This example assumes product
prices **include** GST (18%) and commission is on the value **without** GST (decisions 2
and 3).

### 7.1 Setup (admin)

App mode **Both**. Shop A (hardware) commission 7%. Shop B (timber) 8%, also a dealer.
Raju is field staff. Advance 40%, milestones 40 / 30 / 20 / 10.

### 7.2 Shop flow

1. Shop A has 10 boxes of screws at ₹500.
2. Counter sale of 3 boxes while offline. The bill is saved on the device with a unique ID;
   device stock shows 7. When online it syncs once, even if sent twice. Server stock: 7.
   Commission ₹0.
3. A customer adds 2 boxes from Shop A (Uber, ₹45) and a lockset ₹1,200 from Shop B
   (pickup). Total **₹2,245**. Stock is held for 10 minutes.
4. Payment confirmation arrives. Stock becomes 5. Both shops are alerted. The invoice PDF
   appears in the customer app.
5. Shop A accepts, packs, sends. Shop B packs; the customer collects with a pickup code.

| | Item value | Without GST | Commission | Shop is owed |
| --- | --- | --- | --- | --- |
| Shop A | 1,000.00 | 847.46 | 59.32 | 940.68 |
| Shop B | 1,200.00 | 1,016.95 | 81.36 | 1,118.64 |

Ledger on delivery: customer money ₹2,245.00 = shops ₹2,059.32 + commission ₹140.68 +
delivery ₹45.00. GST on your commission and marketplace tax deductions are added after a
CA confirms them.

If the customer returns one box within 7 days: stock back to 6, ₹500 refunded, commission
₹29.66 reversed, and ₹470.34 taken from Shop A's next settlement.

### 7.3 Service flow: 20 ft × 15 ft sheet roof

1. Customer calculates **300 sq ft** × ₹120 = ₹36,000 and books a visit.
2. Admin chooses **our team** (Raju) or **dealer**.
3. Raju measures, adds photos and transport ₹1,200. The system lists material: 12 sheets,
   100 ft purlin pipe, 150 screws.
4. Quote: ₹37,200 + GST 18% ₹6,696 = **₹43,896**. Admin checks cost and sends the PDF.
5. Customer approves, signs with OTP (contract PDF), pays 40%.

| Stage | Share | Amount | Released after |
| --- | --- | --- | --- |
| Advance | 40% | 17,558.40 | Contract signed |
| Frame done | 30% | 13,168.80 | Photos approved |
| Sheets fixed | 20% | 8,779.20 | Photos approved |
| Final | 10% | 4,389.60 | Inspection passed |

A change in size creates a change order that the customer approves; remaining stages are
recalculated.

**If our team does it:** sample expected cost ₹29,150 (material ₹23,450, labour ₹4,500,
transport ₹1,200), expected profit ₹8,050. If actual expenses are ₹30,200, real profit is
**₹7,000**.

**If a dealer does it:** Shop B has 30 minutes to accept; customer phone stays hidden until
then; the first acceptance wins and locks the customer for 12 months. Commission 10% of
₹37,200 = **₹3,720**. The dealer's share is released stage by stage, only after approval.

---

## 8. Phases

Each phase ends with a demo and its checks passing. The next one starts after you agree.
Size: S small, M medium, L large.

| Phase | Name | Size | Done when |
| --- | --- | --- | --- |
| 0 | Make the base safe | M | Money problems fixed; new features have end-to-end tests |
| 1 | Reusable foundation and PDF engine | L | A non-commerce sample creates a Telugu PDF with no code change |
| 2 | Admin | L | The whole example can be configured and monitored |
| 3 | Customer app and Android build | L | Example customer steps work on an Android phone |
| 4 | Shop app and offline POS | L | Bills made offline sync once; stock matches |
| 5 | Field staff app | M | A job is measured offline and completed |
| 6 | Money completion | M | Refunds, settlements and statements reconcile with the ledger |
| 7 | Release | M | Staging and production running, backups restored once, APK signed |

### Phase 0: make the base safe
- Commit the current work as the starting point.
- Fix problems 1 to 10 and 12 from section 2.3.
- Add database migrations.
- End-to-end tests: POS sync twice, stock conflict, dealer race and expiry, returns,
  settlement equals ledger, contract before payment, duplicate payment.

### Phase 1: reusable foundation
- PDF engine as in section 4 (starts with a Telugu rendering test).
- Service standard: health, mode, own `.env`, README, HTTP with API key.
- `packages/shared`; app settings enforced by the backend.
- Routing library and configurable API address in all apps.
- Rate limits and role checks on every route.

### Phase 2: admin
- Sections in 5.1. Move customer, shop and staff screens out of `frontend` as each new app
  replaces them.

### Phase 3: customer app
- Section 5.2, product photos, push notifications, Capacitor Android project.
- iOS project is prepared; building it needs a Mac and an Apple developer account.

### Phase 4: shop app
- Section 5.3, device database, sync queue, thermal printer, cashier role, dealer leads.

### Phase 5: field staff app
- Section 5.4, offline queue for measurements and photos, staff payouts.

### Phase 6: money completion
- Gateway refunds, split payments (after approval), GST invoices and credit notes,
  settlement statements, daily reconciliation.

### Phase 7: release
- Hosting, secrets, monitoring, backups, load and security checks, user training.

---

## 9. Decisions for your approval

| # | Question | My recommendation |
| --- | --- | --- |
| 1 | PDF drawing method | Pure Node library (light). If the Telugu test is not clean, use a browser engine instead |
| 2 | Product prices include GST? | Yes, as printed MRP |
| 3 | Commission on value with or without GST? | Without GST |
| 4 | Commission on counter sales? | 0%, changeable in settings |
| 5 | Payment gateway | Keep Cashfree; add split payment in phase 6 after your CA agrees |
| 6 | Can a shop also be a dealer? | Yes, as a tab in the shop app |
| 7 | Shared code | One `packages/shared` used by all apps, not four copies |
| 8 | `frontend` after the new apps | Admin and developer tests only |
| 9 | Order of apps | Customer, shop, staff. Change it if field work is more urgent |

## 10. Outside this code: needed from you

| Item | Needed by |
| --- | --- |
| CA advice: GST, marketplace tax deductions, who issues invoices | Phase 0 for tax rules, phase 6 for invoices |
| Lawyer: contract wording, privacy policy | Phase 3 |
| Live SMS account and templates | Before anyone outside you signs in (test code is public) |
| Delivery partner accounts; confirm Uber Direct serves your area | Phase 4 |
| Android phone, thermal printer | Phases 3 and 4 |
| Real rates, sheet sizes, material costs | Phase 2 |

## 11. Where this differs from the pasted plan

| Pasted plan | This plan | Why |
| --- | --- | --- |
| Start with new features | Start with fixing money rules | New features would build on wrong totals |
| PDF templates for five business documents | General block engine; business templates stay in the backend | You want it in many applications |
| Duplicate shared frontend code per app | One shared package | A fix is made once |
| Payment webhook replaces polling | Webhook **and** status check | Webhooks can be late or missed |
| Dealer share on payment | Release after approved work | Protects your money |

---

**To approve:** reply "approved", or give changes by decision number. Work then starts with
phase 0 only.
