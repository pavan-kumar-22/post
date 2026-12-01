/**
 * Tables of the business modules. "~" stands for the schema name. Safe to run
 * on every start; changing an existing table needs a migration.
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
  role text NOT NULL CHECK (role IN ('ADMIN', 'SHOP_OWNER', 'FIELD_STAFF')),
  PRIMARY KEY (user_id, role)
);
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
CREATE TABLE IF NOT EXISTS ~.order_items (
  id bigserial PRIMARY KEY,
  shop_order_id uuid NOT NULL REFERENCES ~.shop_orders ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES ~.products,
  name text NOT NULL,
  qty int NOT NULL CHECK (qty > 0),
  unit_price_paise bigint NOT NULL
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
CREATE TABLE IF NOT EXISTS ~.enquiry_updates (
  id bigserial PRIMARY KEY,
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  note text NOT NULL,
  percent int NOT NULL CHECK (percent BETWEEN 0 AND 100),
  photo_urls jsonb NOT NULL DEFAULT '[]',
  by_user uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ~.service_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('ADVANCE', 'FINAL')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  payment_ref text NOT NULL,
  payment_session_id text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT now()
);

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
-- Rules that turn feet into a shopping list.
ALTER TABLE ~.service_items
  ADD COLUMN IF NOT EXISTS materials jsonb NOT NULL DEFAULT '[]';
-- The sizes the customer typed before the site visit.
ALTER TABLE ~.enquiries
  ADD COLUMN IF NOT EXISTS estimate jsonb;
-- What a job really cost, entered as the money is spent.
CREATE TABLE IF NOT EXISTS ~.enquiry_expenses (
  id bigserial PRIMARY KEY,
  enquiry_id uuid NOT NULL REFERENCES ~.enquiries ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('MATERIAL', 'LABOUR', 'TRANSPORT', 'OTHER')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  note text NOT NULL,
  by_user uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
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
