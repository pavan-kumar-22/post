/**
 * Tables of the business modules. "~" stands for the schema name. Safe to run
 * on every start.
 * Money is always in paise.
 */
export const SCHEMA_SQL = `
CREATE SCHEMA IF NOT EXISTS ~;

CREATE TABLE IF NOT EXISTS ~.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE,
  name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ~.user_roles (
  user_id uuid NOT NULL REFERENCES ~.users ON DELETE CASCADE,
  role text NOT NULL,
  PRIMARY KEY (user_id, role)
);
ALTER TABLE ~.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
ALTER TABLE ~.user_roles
  ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('ADMIN', 'SHOP_OWNER', 'FIELD_STAFF', 'DEALER', 'RIDER'));

CREATE TABLE IF NOT EXISTS ~.otp_logins (
  session_id text PRIMARY KEY,
  phone text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS ~.sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES ~.users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS ~.app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.audit_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid,
  entity text NOT NULL,
  entity_id text NOT NULL,
  action text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  commission_bps int NOT NULL CHECK (commission_bps BETWEEN 0 AND 10000)
);
CREATE TABLE IF NOT EXISTS ~.shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES ~.users,
  name text NOT NULL,
  phone text NOT NULL,
  street text NOT NULL,
  city text NOT NULL,
  state text NOT NULL,
  pincode text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  commission_bps int CHECK (commission_bps BETWEEN 0 AND 10000),
  own_delivery boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS ~.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES ~.shops,
  category_id uuid NOT NULL REFERENCES ~.categories,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_paise bigint NOT NULL CHECK (price_paise > 0),
  weight_grams int NOT NULL CHECK (weight_grams > 0),
  image_url text,
  low_stock_at int NOT NULL DEFAULT 5,
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE ~.products ADD COLUMN IF NOT EXISTS hsn_code text NOT NULL DEFAULT '';
ALTER TABLE ~.products ADD COLUMN IF NOT EXISTS gst_bps int NOT NULL DEFAULT 0;
ALTER TABLE ~.products ADD COLUMN IF NOT EXISTS barcode text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS ~.stock (
  product_id uuid PRIMARY KEY REFERENCES ~.products ON DELETE CASCADE,
  on_hand int NOT NULL CHECK (on_hand >= 0),
  reserved int NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand)
);
CREATE TABLE IF NOT EXISTS ~.stock_movements (
  id bigserial PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES ~.products,
  type text NOT NULL,
  qty int NOT NULL,
  ref text NOT NULL DEFAULT '',
  actor_id uuid,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES ~.users,
  status text NOT NULL,
  total_paise bigint NOT NULL,
  refund_due_paise bigint NOT NULL DEFAULT 0,
  address jsonb NOT NULL,
  payment_ref text,
  payment_session_id text,
  reserved_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE ~.orders ADD COLUMN IF NOT EXISTS tax_paise bigint NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS ~.shop_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES ~.orders ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES ~.shops,
  status text NOT NULL,
  subtotal_paise bigint NOT NULL,
  delivery_method text NOT NULL,
  delivery_paise bigint NOT NULL,
  delivery_ref text,
  tracking_url text,
  commission_paise bigint
);
ALTER TABLE ~.shop_orders ADD COLUMN IF NOT EXISTS tax_paise bigint NOT NULL DEFAULT 0;
ALTER TABLE ~.shop_orders ADD COLUMN IF NOT EXISTS accept_by timestamptz;
ALTER TABLE ~.shop_orders ADD COLUMN IF NOT EXISTS settlement_id uuid;

CREATE TABLE IF NOT EXISTS ~.order_items (
  id bigserial PRIMARY KEY,
  shop_order_id uuid NOT NULL REFERENCES ~.shop_orders ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES ~.products,
  name text NOT NULL,
  qty int NOT NULL CHECK (qty > 0),
  unit_price_paise bigint NOT NULL
);
ALTER TABLE ~.order_items ADD COLUMN IF NOT EXISTS tax_paise bigint NOT NULL DEFAULT 0;
ALTER TABLE ~.order_items ADD COLUMN IF NOT EXISTS hsn_code text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS ~.returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_order_id uuid NOT NULL REFERENCES ~.shop_orders ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES ~.users,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'REFUNDED')),
  refund_paise bigint NOT NULL CHECK (refund_paise > 0),
  commission_reversed_paise bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS ~.pos_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES ~.shops,
  client_uuid text NOT NULL UNIQUE,
  bill_no text NOT NULL,
  customer_name text NOT NULL DEFAULT 'Walk-in',
  customer_phone text NOT NULL DEFAULT '',
  subtotal_paise bigint NOT NULL,
  tax_paise bigint NOT NULL DEFAULT 0,
  total_paise bigint NOT NULL,
  payment_mode text NOT NULL CHECK (payment_mode IN ('CASH', 'UPI', 'CARD')),
  has_stock_conflict boolean NOT NULL DEFAULT false,
  conflict_items jsonb NOT NULL DEFAULT '[]',
  billed_at timestamptz NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ~.pos_bill_items (
  id bigserial PRIMARY KEY,
  bill_id uuid NOT NULL REFERENCES ~.pos_bills ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES ~.products,
  name text NOT NULL,
  qty int NOT NULL CHECK (qty > 0),
  unit_price_paise bigint NOT NULL,
  gst_bps int NOT NULL DEFAULT 0,
  tax_paise bigint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ~.dealers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES ~.users,
  business_name text NOT NULL,
  phone text NOT NULL,
  city text NOT NULL,
  pincode text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  categories jsonb NOT NULL DEFAULT '[]',
  commission_bps int NOT NULL DEFAULT 1000 CHECK (commission_bps BETWEEN 0 AND 10000),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES ~.users,
  category text NOT NULL,
  description text NOT NULL,
  address jsonb NOT NULL,
  status text NOT NULL DEFAULT 'NEW',
  staff_id uuid REFERENCES ~.users,
  visit_at timestamptz,
  measurements jsonb NOT NULL DEFAULT '[]',
  quote jsonb,
  total_paise bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE ~.enquiries ADD COLUMN IF NOT EXISTS estimate jsonb;
ALTER TABLE ~.enquiries ADD COLUMN IF NOT EXISTS fulfilment_type text NOT NULL DEFAULT 'DIRECT';
ALTER TABLE ~.enquiries ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES ~.dealers;
ALTER TABLE ~.enquiries ADD COLUMN IF NOT EXISTS quote_version int NOT NULL DEFAULT 0;
ALTER TABLE ~.enquiries ADD COLUMN IF NOT EXISTS contract jsonb;
ALTER TABLE ~.enquiries ADD COLUMN IF NOT EXISTS signed_at timestamptz;

CREATE TABLE IF NOT EXISTS ~.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  dealer_id uuid NOT NULL REFERENCES ~.dealers,
  status text NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED')),
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  responded_at timestamptz,
  locked_until timestamptz,
  eta_days int,
  note text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS leads_one_accepted_idx
  ON ~.leads (enquiry_id) WHERE status = 'ACCEPTED';

CREATE TABLE IF NOT EXISTS ~.enquiry_updates (
  id bigserial PRIMARY KEY,
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  note text NOT NULL,
  percent int NOT NULL CHECK (percent BETWEEN 0 AND 100),
  photo_urls jsonb NOT NULL DEFAULT '[]',
  by_user uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.service_quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  version int NOT NULL,
  created_by uuid NOT NULL,
  dealer_id uuid REFERENCES ~.dealers,
  quote jsonb NOT NULL,
  subtotal_paise bigint NOT NULL,
  gst_paise bigint NOT NULL,
  total_paise bigint NOT NULL,
  commission_bps int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'SUPERSEDED')),
  valid_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.service_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  seq int NOT NULL,
  title text NOT NULL,
  percent int NOT NULL CHECK (percent BETWEEN 1 AND 100),
  amount_paise bigint NOT NULL,
  status text NOT NULL DEFAULT 'LOCKED' CHECK (status IN ('LOCKED', 'DUE', 'PAID')),
  proof_urls jsonb NOT NULL DEFAULT '[]',
  paid_at timestamptz
);

CREATE TABLE IF NOT EXISTS ~.service_change_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  description text NOT NULL,
  amount_delta_paise bigint NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_by uuid NOT NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.service_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  purpose text NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  payment_ref text NOT NULL,
  payment_session_id text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE ~.service_payments DROP CONSTRAINT IF EXISTS service_payments_purpose_check;
ALTER TABLE ~.service_payments
  ADD CONSTRAINT service_payments_purpose_check
  CHECK (purpose IN ('ADVANCE', 'MILESTONE', 'FINAL'));
ALTER TABLE ~.service_payments ADD COLUMN IF NOT EXISTS milestone_id uuid;

CREATE TABLE IF NOT EXISTS ~.service_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  name text NOT NULL,
  name_te text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  unit text NOT NULL CHECK (unit IN ('SQFT', 'RFT', 'PIECE', 'FIXED')),
  rate_paise bigint NOT NULL CHECK (rate_paise > 0),
  material_cost_paise bigint NOT NULL CHECK (material_cost_paise >= 0),
  labour_cost_paise bigint NOT NULL CHECK (labour_cost_paise >= 0),
  wastage_pct numeric(5,2) NOT NULL DEFAULT 0,
  min_units numeric(10,2) NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE ~.service_items
  ADD COLUMN IF NOT EXISTS materials jsonb NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS ~.enquiry_expenses (
  id bigserial PRIMARY KEY,
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('MATERIAL', 'LABOUR', 'TRANSPORT', 'OTHER')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  note text NOT NULL,
  by_user uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.commission_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('SHOP_ORDER', 'DEALER_LEAD', 'DIRECT_SERVICE')),
  source_id uuid NOT NULL,
  party_type text NOT NULL CHECK (party_type IN ('SHOP', 'DEALER', 'PLATFORM')),
  party_id uuid,
  base_paise bigint NOT NULL,
  rate_bps int NOT NULL,
  commission_paise bigint NOT NULL,
  status text NOT NULL DEFAULT 'ACCRUED' CHECK (status IN ('ACCRUED', 'SETTLED', 'REVERSED')),
  settlement_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ~.settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_type text NOT NULL CHECK (party_type IN ('SHOP', 'DEALER')),
  party_id uuid NOT NULL,
  party_name text NOT NULL,
  gross_paise bigint NOT NULL,
  commission_paise bigint NOT NULL,
  refunds_paise bigint NOT NULL DEFAULT 0,
  net_payable_paise bigint NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID')),
  payout_ref text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE TABLE IF NOT EXISTS ~.ledger_entries (
  id bigserial PRIMARY KEY,
  txn_id uuid NOT NULL,
  account text NOT NULL,
  party_id uuid,
  debit_paise bigint NOT NULL DEFAULT 0 CHECK (debit_paise >= 0),
  credit_paise bigint NOT NULL DEFAULT 0 CHECK (credit_paise >= 0),
  ref text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
`;
