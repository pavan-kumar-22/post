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
];
