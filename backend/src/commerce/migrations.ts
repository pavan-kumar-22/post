import { SCHEMA_SQL } from './schema.js';

/**
 * Database changes in the order they are applied. Never edit a migration that
 * has run somewhere: add a new one. "~" stands for the schema name.
 */
export const MIGRATIONS: { id: string; sql: string }[] = [
  // Safe on a database created before migrations existed.
  { id: '001-base', sql: SCHEMA_SQL },
  {
    id: '002-money-rules',
    sql: `
ALTER TABLE ~.shop_orders ADD COLUMN delivered_at timestamptz;
UPDATE ~.shop_orders so SET delivered_at = COALESCE(
  (SELECT min(at) FROM ~.ledger_entries l WHERE l.ref = 'shop-order:' || so.id),
  now()
) WHERE so.status IN ('DELIVERED', 'RETURNED');

ALTER TABLE ~.returns ADD COLUMN items jsonb NOT NULL DEFAULT '[]';
ALTER TABLE ~.returns ADD COLUMN restocked boolean NOT NULL DEFAULT false;
ALTER TABLE ~.commission_records
  ADD COLUMN reversed_paise bigint NOT NULL DEFAULT 0;

-- Which money-owed ledger lines each settlement paid.
CREATE TABLE ~.settlement_entries (
  ledger_id bigint PRIMARY KEY REFERENCES ~.ledger_entries,
  settlement_id uuid NOT NULL REFERENCES ~.settlements
);

CREATE TABLE ~.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES ~.orders,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  reference text NOT NULL,
  by_user uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

-- A device bill ID only has to be unique within its shop.
ALTER TABLE ~.pos_bills DROP CONSTRAINT IF EXISTS pos_bills_client_uuid_key;
ALTER TABLE ~.pos_bills ADD UNIQUE (shop_id, client_uuid);
ALTER TABLE ~.pos_bills
  ADD COLUMN price_differences jsonb NOT NULL DEFAULT '[]';

ALTER TABLE ~.service_milestones ADD COLUMN approved_at timestamptz;

-- One open payment for each stage of a job.
UPDATE ~.service_payments p SET status = 'SUPERSEDED'
 WHERE p.status = 'PENDING' AND EXISTS (
   SELECT 1 FROM ~.service_payments n
    WHERE n.enquiry_id = p.enquiry_id AND n.purpose = p.purpose
      AND n.milestone_id IS NOT DISTINCT FROM p.milestone_id
      AND n.status = 'PENDING' AND n.created_at > p.created_at
 );
CREATE UNIQUE INDEX service_payments_one_pending ON ~.service_payments (
  enquiry_id, purpose,
  COALESCE(milestone_id, '00000000-0000-0000-0000-000000000000'::uuid)
) WHERE status = 'PENDING';
`,
  },
  {
    id: '003-service-creation',
    sql: `
-- One price for each material, shared by every service.
CREATE TABLE ~.materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  name_te text NOT NULL DEFAULT '',
  unit text NOT NULL,
  cost_paise bigint NOT NULL CHECK (cost_paise >= 0),
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE ~.material_prices (
  id bigserial PRIMARY KEY,
  material_id uuid NOT NULL REFERENCES ~.materials ON DELETE CASCADE,
  cost_paise bigint NOT NULL,
  by_user uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ~.service_items
  ADD COLUMN description_te text NOT NULL DEFAULT '',
  ADD COLUMN job_type text NOT NULL DEFAULT 'NEW'
    CHECK (job_type IN ('NEW', 'REPAIR')),
  ADD COLUMN price_method text NOT NULL DEFAULT 'RATE'
    CHECK (price_method IN ('RATE', 'COST_PLUS')),
  ADD COLUMN margin_bps int NOT NULL DEFAULT 0 CHECK (margin_bps >= 0),
  ADD COLUMN transport_paise bigint NOT NULL DEFAULT 0
    CHECK (transport_paise >= 0),
  ADD COLUMN image_url text NOT NULL DEFAULT '',
  ADD COLUMN questions jsonb NOT NULL DEFAULT '[]';

-- Cost-plus services have no selling rate of their own.
ALTER TABLE ~.service_items DROP CONSTRAINT service_items_rate_paise_check;
ALTER TABLE ~.service_items ADD CONSTRAINT service_items_rate_check
  CHECK (rate_paise >= 0 AND (price_method = 'COST_PLUS' OR rate_paise > 0));
`,
  },
  {
    id: '004-customer-requests',
    sql: `
CREATE SEQUENCE ~.request_numbers;
ALTER TABLE ~.enquiries
  ADD COLUMN request_no text,
  ADD COLUMN details jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN photos jsonb NOT NULL DEFAULT '[]';
UPDATE ~.enquiries e SET request_no = n.number
  FROM (
    SELECT id, 'REQ-' || to_char(created_at, 'YYYY') || '-' ||
           to_char(nextval('~.request_numbers'), 'FM999990000') AS number
      FROM (SELECT id, created_at FROM ~.enquiries ORDER BY created_at) o
  ) n
 WHERE n.id = e.id;
ALTER TABLE ~.enquiries
  ALTER COLUMN request_no SET DEFAULT
    'REQ-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' ||
    to_char(nextval('~.request_numbers'), 'FM999990000'),
  ALTER COLUMN request_no SET NOT NULL;
CREATE UNIQUE INDEX enquiries_request_no ON ~.enquiries (request_no);
`,
  },
  {
    id: '005-payment-plan',
    sql: `
-- When a stage falls due: with progress, before work starts, or after it ends.
ALTER TABLE ~.service_milestones ADD COLUMN due_on text NOT NULL
  DEFAULT 'PROGRESS' CHECK (due_on IN ('PROGRESS', 'START', 'COMPLETION'));
-- Money taken outside the gateway is recorded and verified by the office.
ALTER TABLE ~.service_payments
  ADD COLUMN method text NOT NULL DEFAULT 'ONLINE',
  ADD COLUMN reference text NOT NULL DEFAULT '',
  ADD COLUMN verified_by uuid;
`,
  },
  {
    id: '006-design-photos',
    sql: `
ALTER TABLE ~.service_items ADD COLUMN images jsonb NOT NULL DEFAULT '[]';
UPDATE ~.service_items SET images = jsonb_build_array(image_url)
 WHERE image_url <> '';
`,
  },
  {
    id: '007-quotation-tracking',
    sql: `
ALTER TABLE ~.service_quotations
  ADD COLUMN shared_at timestamptz,
  ADD COLUMN viewed_at timestamptz;
`,
  },
  {
    id: '008-work-orders',
    sql: `
CREATE SEQUENCE ~.work_order_numbers;
ALTER TABLE ~.enquiries
  ADD COLUMN work_order_no text UNIQUE,
  ADD COLUMN work_order_at timestamptz,
  ADD COLUMN supervisor_id uuid REFERENCES ~.users,
  ADD COLUMN start_on date,
  ADD COLUMN expected_on date,
  ADD COLUMN crew jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN on_hold boolean NOT NULL DEFAULT false,
  ADD COLUMN hold_reason text NOT NULL DEFAULT '';
`,
  },
];
