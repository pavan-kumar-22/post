import { z } from 'zod';

const text = z.string().trim().min(1).max(190);
const longText = z.string().trim().max(2000);
const paise = z.number().int().min(1).max(1_000_000_000);
const bps = z.number().int().min(0).max(10_000);
const httpsUrl = z.url({ protocol: /^https$/ }).max(500);
const photoUrl = z
  .string()
  .trim()
  .min(1)
  .max(2_000_000)
  .refine(
    (value) => value.startsWith('https://') || value.startsWith('data:image/'),
    'Enter an https image URL or uploaded image',
  );

export const id = z.uuid();

/** An Indian mobile number, normalised to +91XXXXXXXXXX. */
export const phone = z
  .string()
  .regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number')
  .transform((value) => `+91${value.slice(-10)}`);

export const address = z.object({
  name: text,
  phone,
  street: text,
  city: text,
  state: text,
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Address = z.infer<typeof address>;

export const otpRequest = z.object({ phone });
export const login = z.object({
  sessionId: z.string().min(5).max(80),
  otp: z.string().regex(/^\d{4,6}$/, 'Enter the code'),
  name: z.string().trim().max(100).optional(),
});
export type Login = z.infer<typeof login>;

export const serviceCategory = z.enum([
  'CARPENTRY',
  'FENCING',
  'ROOFING',
  'ALUMINIUM',
  'DOORS_WINDOWS',
  'FURNITURE',
  'OTHER',
]);

export const platformConfigUpdate = z.object({
  appName: text.optional(),
  customerAppMode: z
    .enum(['BOTH', 'COMMERCE_ONLY', 'SERVICES_ONLY'])
    .optional(),
  enabledServiceCategories: z.array(serviceCategory).min(1).optional(),
  serviceGstPercent: z.number().min(0).max(28).optional(),
  advancePercent: z.number().int().min(10).max(100).optional(),
  leadExpiryMinutes: z.number().int().min(5).max(1440).optional(),
  leadLockMonths: z.number().int().min(1).max(60).optional(),
  defaultCommerceCommissionBps: bps.optional(),
  dealerCommissionBps: bps.optional(),
  shopAcceptMinutes: z.number().int().min(1).max(120).optional(),
  returnWindowDays: z.number().int().min(0).max(60).optional(),
});
export type PlatformConfigUpdate = z.infer<typeof platformConfigUpdate>;

export const newCategory = z.object({ name: text, commissionBps: bps });
export type NewCategory = z.infer<typeof newCategory>;

export const newShop = address.omit({ name: true, phone: true }).extend({
  name: text,
  phone,
  ownerPhone: phone,
  commissionBps: bps.optional(),
  ownDelivery: z.boolean().default(true),
});
export type NewShop = z.infer<typeof newShop>;

export const staffMember = z.object({ phone, name: text });
export type StaffMember = z.infer<typeof staffMember>;

export const newDealer = z.object({
  phone,
  businessName: text,
  city: text,
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  categories: z.array(serviceCategory).min(1),
  commissionBps: bps.default(1000),
});
export type NewDealer = z.infer<typeof newDealer>;

export const dispatchLeads = z.object({
  dealerIds: z.array(id).min(1).max(20).optional(),
  expiresMinutes: z.number().int().min(5).max(1440).optional(),
});
export type DispatchLeads = z.infer<typeof dispatchLeads>;

export const leadResponse = z.object({
  accept: z.boolean(),
  etaDays: z.number().int().min(1).max(365).optional(),
  note: longText.default(''),
});
export type LeadResponse = z.infer<typeof leadResponse>;

export const newProduct = z.object({
  categoryId: id,
  name: text,
  description: longText.default(''),
  pricePaise: paise.min(100),
  weightGrams: z.number().int().min(1).max(100_000),
  imageUrl: httpsUrl.optional(),
  openingStock: z.number().int().min(0).max(100_000),
  hsnCode: z.string().trim().max(30).default(''),
  gstBps: bps.default(0),
  barcode: z.string().trim().max(64).default(''),
});
export type NewProduct = z.infer<typeof newProduct>;

export const productChange = z.object({
  pricePaise: paise.min(100).optional(),
  active: z.boolean().optional(),
  hsnCode: z.string().trim().max(30).optional(),
  gstBps: bps.optional(),
  barcode: z.string().trim().max(64).optional(),
});
export type ProductChange = z.infer<typeof productChange>;

export const stockChange = z.object({
  qty: z
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((value) => value !== 0, 'Enter a quantity'),
  reason: text,
});
export type StockChange = z.infer<typeof stockChange>;

export const productSearch = z.object({
  shopId: id.optional(),
  q: z.string().trim().max(100).optional(),
});
export type ProductSearch = z.infer<typeof productSearch>;

const cart = z
  .array(z.object({ productId: id, qty: z.number().int().min(1).max(100) }))
  .min(1)
  .max(30);

export const deliveryMethod = z.enum([
  'PICKUP',
  'SHOP',
  'UBER',
  'DELHIVERY',
  'SHIPROCKET',
]);
export type DeliveryMethod = z.infer<typeof deliveryMethod>;

export const checkout = z.object({ items: cart, address });
export type Checkout = z.infer<typeof checkout>;

export const newOrder = checkout.extend({
  /** The delivery method chosen for each shop ID. */
  delivery: z.record(id, deliveryMethod),
});
export type NewOrder = z.infer<typeof newOrder>;

export const shopOrderAction = z.object({
  action: z.enum(['accept', 'reject', 'pack', 'dispatch', 'deliver']),
});
export type ShopOrderAction = z.infer<typeof shopOrderAction>['action'];

export const returnRequest = z.object({
  reason: longText.min(3),
  /** Left out to return the whole order from that shop. */
  items: z
    .array(z.object({ productId: id, qty: z.number().int().min(1).max(100) }))
    .min(1)
    .max(30)
    .optional(),
});
export type ReturnRequest = z.infer<typeof returnRequest>;

export const returnDecision = z.object({
  approve: z.boolean(),
  /** False when the returned goods cannot be sold again. */
  restock: z.boolean().default(true),
});

export const refund = z.object({
  amountPaise: z.number().int().min(1).max(1_000_000_000),
  reference: text,
});
export type Refund = z.infer<typeof refund>;
export type ReturnDecision = z.infer<typeof returnDecision>;

export const posBillItem = z.object({
  productId: id,
  qty: z.number().int().min(1).max(10_000),
  unitPricePaise: paise,
  gstBps: bps.default(0),
});

export const posBill = z.object({
  clientUuid: z.string().trim().min(8).max(80),
  billNo: z.string().trim().min(1).max(40),
  customerName: z.string().trim().max(120).default('Walk-in'),
  customerPhone: z.string().trim().max(20).default(''),
  paymentMode: z.enum(['CASH', 'UPI', 'CARD']),
  billedAt: z.iso.datetime({ offset: true }).optional(),
  items: z.array(posBillItem).min(1).max(100),
});
export type PosBill = z.infer<typeof posBill>;

export const posSync = z.object({
  bills: z.array(posBill).min(1).max(100),
});
export type PosSync = z.infer<typeof posSync>;

const feet = z.number().positive().max(100_000);
const cost = z.number().int().min(0).max(1_000_000_000);

/** A rate-card item with sizes in feet, or a charge typed in by hand. */
const quoteLine = z.union([
  z.strictObject({
    serviceItemId: id,
    lengthFt: feet.optional(),
    widthFt: feet.optional(),
    qty: z.number().int().min(1).max(10_000),
  }),
  z.strictObject({
    description: text,
    qty: z.number().positive().max(100_000),
    ratePaise: paise,
    costPaise: cost.optional(),
  }),
]);
export type QuoteLine = z.infer<typeof quoteLine>;
const quoteLines = z.array(quoteLine).min(1).max(50);

export const newEnquiry = z.object({
  category: serviceCategory,
  description: longText.min(5),
  address,
  /** Sizes tried in the calculator, kept for the site visit. */
  estimate: quoteLines.optional(),
});
export type NewEnquiry = z.infer<typeof newEnquiry>;

export const assignment = z.object({
  staffId: id,
  visitAt: z.iso.datetime({ offset: true }),
});
export type Assignment = z.infer<typeof assignment>;

export const measurements = z.object({
  items: z
    .array(
      z.object({
        name: text,
        lengthFt: z.number().positive().max(10_000),
        widthFt: z.number().positive().max(10_000).optional(),
        qty: z.number().int().min(1).max(10_000),
        note: z.string().trim().max(500).default(''),
        photoUrls: z.array(photoUrl).max(10).default([]),
      }),
    )
    .min(1)
    .max(50),
});
export type Measurements = z.infer<typeof measurements>;

export const quote = z.object({ lines: quoteLines });
export type Quote = z.infer<typeof quote>;

export const signContract = z.object({
  sessionId: z.string().min(5).max(80),
  otp: z.string().regex(/^\d{4,6}$/, 'Enter the code'),
});
export type SignContract = z.infer<typeof signContract>;

export const milestonesSetup = z.object({
  milestones: z
    .array(
      z.object({
        title: text,
        percent: z.number().int().min(1).max(100),
      }),
    )
    .min(1)
    .max(10)
    .refine(
      (list) => list.reduce((s, m) => s + m.percent, 0) === 100,
      'Milestone percentages must add up to 100',
    ),
});
export type MilestonesSetup = z.infer<typeof milestonesSetup>;

export const changeOrderCreate = z.object({
  description: longText.min(3),
  amountDeltaPaise: z
    .number()
    .int()
    .min(-100_000_000)
    .max(100_000_000)
    .refine((v) => v !== 0, 'Enter a non-zero change amount'),
});
export type ChangeOrderCreate = z.infer<typeof changeOrderCreate>;

export const changeOrderDecision = z.object({
  approve: z.boolean(),
});
export type ChangeOrderDecision = z.infer<typeof changeOrderDecision>;

const feetSize = z.number().positive().max(10_000);

export const materialRule = z
  .object({
    name: text,
    unit: z.string().trim().min(1).max(20),
    basis: z.enum(['PER_UNIT', 'SHEETS', 'ROWS', 'POSTS', 'PER_JOB']),
    value: feetSize,
    value2: feetSize.optional(),
    wastagePct: z.number().min(0).max(100).default(0),
    unitCostPaise: cost,
  })
  .refine((rule) => rule.basis !== 'SHEETS' || rule.value2 !== undefined, {
    message: 'Enter the sheet length',
    path: ['value2'],
  });
const materialRules = z.array(materialRule).max(30);

export const serviceItem = z.object({
  category: serviceCategory,
  name: text,
  nameTe: z.string().trim().max(190).default(''),
  description: longText.default(''),
  unit: z.enum(['SQFT', 'RFT', 'PIECE', 'FIXED']),
  ratePaise: paise,
  materialCostPaise: cost,
  labourCostPaise: cost,
  wastagePct: z.number().min(0).max(100).default(0),
  minUnits: z.number().min(0).max(100_000).default(0),
  materials: materialRules.default([]),
});
export type ServiceItem = z.infer<typeof serviceItem>;

export const serviceItemChange = z.object({
  ratePaise: paise.optional(),
  materialCostPaise: cost.optional(),
  labourCostPaise: cost.optional(),
  wastagePct: z.number().min(0).max(100).optional(),
  minUnits: z.number().min(0).max(100_000).optional(),
  active: z.boolean().optional(),
  materials: materialRules.optional(),
});
export type ServiceItemChange = z.infer<typeof serviceItemChange>;

export const expense = z.object({
  type: z.enum(['MATERIAL', 'LABOUR', 'TRANSPORT', 'OTHER']),
  amountPaise: paise,
  note: text,
});
export type Expense = z.infer<typeof expense>;

export const progress = z.object({
  note: longText.min(1),
  percent: z.number().int().min(0).max(100),
  photoUrls: z.array(photoUrl).max(10).default([]),
});
export type Progress = z.infer<typeof progress>;

export const settlementRun = z.object({
  partyType: z.enum(['SHOP', 'DEALER']),
  partyId: id,
});
export type SettlementRun = z.infer<typeof settlementRun>;

export const settlementPay = z.object({
  payoutRef: text,
});
export type SettlementPay = z.infer<typeof settlementPay>;
