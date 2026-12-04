# Home services: end-to-end flow and phases

Superseded on 3 Dec 2026 by the fencing and wood work requirement document: see README.md. Earlier remaining
items of `PLATFORM-PLAN.md`.

## 1. Who does what

| Who | App | Does |
|---|---|---|
| Admin (office) | `frontend` | Creates services, materials and formulas; receives requests; assigns staff; checks cost and profit; sends the estimate; follows work and money |
| Customer | `ecomService` | Picks a service, answers questions, adds photos, gets an estimate, approves, signs, pays, follows work |
| Field staff | `serviceperson` | Visits, asks questions, measures, photographs, prepares the estimate, does and updates the work |

## 2. What a service is made of

Everything starts here. The admin creates each service once:

| Part | Example: roofing sheet shed |
|---|---|
| Name and description, English and Telugu | Roofing sheet shed / రేకుల షెడ్డు |
| Kind of job | New construction, or Repair (a repair is its own service, with its own materials and price) |
| Measured by | square feet, running feet, pieces, or one fixed price |
| Materials | sheets, purlin pipe, screws: each with a counting rule and a price from the material list |
| Who may bring a material | ours, or the customer may supply it |
| Labour, transport, wastage | per unit and per job |
| Price method | **Rate**: a selling price per unit. **Cost plus**: materials + labour + transport + margin % |
| Questions | "Is there power at the site?", "Height needed?": asked to the customer or by staff |
| Photos | what the finished work looks like |

**Material list.** One price per material (with history). Change a sheet price once and every
service uses it for new estimates. Saved quotes keep their old prices.

**Formulas.** Ready rules (sheets covering an area, pipe rows, fence posts, per unit, per job)
plus a typed formula for anything else, for example `ceil(length / 3.5) * ceil(width / 12) * qty`.

**Customer's own material.** It is left out of our cost. With Rate pricing the price drops by what
that material would have cost us, so our profit stays the same. With Cost plus it is not charged
and earns no margin. The price never goes below labour and transport. The customer sees how much
of it to bring, and the contract will say we do not guarantee it.

## 3. The flow

```
 1 Admin creates services ──► shown in the customer app (English / Telugu)
 2 Customer picks a service, new or repair, answers questions, adds photos,
   gives address and a preferred visit time, sees a rough price by feet
 3 Admin is notified ──► checks ──► assigns a person and visit time
 4 Customer and staff are told. Reschedule or cancel is possible
 5 Staff visits: checks in, asks the questions, measures each area, photographs
 6 The system counts materials and prices from the measurements
   Staff adds anything extra and notes what the customer will supply
 7 Admin reviews cost, margin and profit, may adjust, sends the estimate
 8 Customer approves ──► signs with OTP ──► pays advance
 9 Material is bought, work done in stages with photos; extra work needs approval
10 Admin inspects ──► final payment ──► closed
11 Warranty; a repair request can point back to the earlier job; rating
12 Reports: estimated against actual cost, profit by job, service and material
```

## 4. What exists and what is missing

| Step | Today | Missing |
|---|---|---|
| 1 Services | Price list with unit, rate, costs, counting rules, Telugu name | Shared material list, new/repair, cost plus, formulas, customer material, questions, descriptions |
| 2 Request | Category, text, address, feet calculator | Choosing a service, photos, answers, visit time, Telugu screens |
| 3–4 Assign | Assign with a visit time | Admin notification, customer and staff messages, reschedule, cancel |
| 5 Visit | Measurements with photos | Check-in, questions, photo upload to storage |
| 6 Estimate | Quote from measurements, material list, versions | Filled in automatically from measurements |
| 7 Review | Cost and profit view, send | Discount or adjustment with a reason |
| 8–10 | Approve, OTP contract, advance, stages, change orders, progress, inspection, final payment | Telugu documents, material used against estimate |
| 11–12 | Profit per job | Warranty, repair link, rating, service and material reports |

## 5. Phases

Each phase ends with automated checks and something you can try. The next starts after you agree.

| Phase | Builds | You can try |
|---|---|---|
| **S1 Service creation** | Material list with price history; new/repair; rate or cost plus; formulas; customer material; questions; price preview | Create a service in admin and see its price, cost and profit for any size |
| **S2 Customer request** | Service pages in English and Telugu; request with questions, photos, visit time; admin inbox and notification | Send a request as a customer and see it arrive in admin |
| **S3 Assign and visit** | Assign, reschedule, cancel; staff job screen in Telugu; check-in, questions, measurements, photos; automatic estimate | Do a full site visit on a phone |
| **S4 Estimate to completion** | Admin review and adjustment; Telugu and English quote and contract PDF; material bought and used | One job from estimate to closed |
| **S5 After the work** | Warranty, repair link, rating, reports | See profit by service and material |

## 6. Test mode

| Thing | While building | For live use you need |
|---|---|---|
| Sign-in codes | `SMS_MODE=test`, code shown on screen | 2Factor key |
| Photos | storage service test mode | AWS S3 keys and bucket |
| Notifications | the admin inbox in the app needs no keys | Firebase for push (already configured, it has no separate test mode) |
| Payments | Cashfree sandbox | Cashfree production keys |
| Telugu text | typed by the admin for each service; app labels built in | nothing |

Automatic translation of typed text (Google Translate) is not planned: it needs a paid key and
makes mistakes with trade words. Customer messages are shown as written.

## 7. Choices made (say if you want them different)

1. Site visit is free.
2. Staff prepare the estimate; only admin sends it. Staff see material quantities, not our costs.
3. Service GST stays added on top of the price, as set in admin settings.
4. The seven categories stay fixed; you can add any number of services inside them.
