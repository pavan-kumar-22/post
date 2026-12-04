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
    (value) =>
      value.startsWith('https://') ||
      value.startsWith('data:image/') ||
      /^\/files\/uploads\/[0-9a-f-]{36}\.(jpg|png|gif|webp)$/.test(value),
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
    /** Names of materials the customer will bring. */
    customerMaterials: z.array(text).max(30).optional(),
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

/** Where the work is. A map position is useful but not needed. */
const siteAddress = address.extend({
  state: z.string().trim().max(100).default(''),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

const short = z.string().trim().max(190).optional();
const measure = z.number().positive().max(100_000).optional();

/** What the customer asked for, in their own words and sizes. */
const requestDetails = z.object({
  workType: short,
  jobType: z.enum(['NEW', 'REPAIR']).default('NEW'),
  material: short,
  design: short,
  finish: short,
  length: measure,
  width: measure,
  height: measure,
  unit: z.enum(['FEET', 'INCHES', 'METRES', 'SQFT']).default('FEET'),
  quantity: measure,
  email: z.union([z.literal(''), z.email().max(190)]).optional(),
  preferredVisitAt: z.iso.datetime({ offset: true }).optional(),
});

export const newEnquiry = z.object({
  category: serviceCategory,
  description: longText.min(5),
  address: siteAddress,
  details: requestDetails.optional(),
  photos: z
    .array(z.object({ kind: z.enum(['SITE', 'REFERENCE']), url: photoUrl }))
    .max(10)
    .default([]),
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

export const workOrder = z
  .object({
    supervisorId: id.optional(),
    /** Names of the people who do the work. */
    crew: z.array(text.max(60)).max(20).default([]),
    startOn: z.iso.date(),
    expectedOn: z.iso.date(),
  })
  .refine((order) => order.expectedOn >= order.startOn, {
    message: 'The finish date cannot be before the start date',
    path: ['expectedOn'],
  });
export type WorkOrder = z.infer<typeof workOrder>;

export const hold = z
  .object({ hold: z.boolean(), reason: z.string().trim().max(300).default('') })
  .refine((body) => !body.hold || body.reason.length >= 3, {
    message: 'Say why the work is on hold',
    path: ['reason'],
  });
export type Hold = z.infer<typeof hold>;

export const reportRange = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
export type ReportRange = z.infer<typeof reportRange>;

export const manualPayment = z.object({
  method: z.enum(['CASH', 'UPI', 'BANK', 'CHEQUE']),
  reference: text,
  /** What was received: must match what is due, to avoid a wrong entry. */
  amountPaise: paise,
});
export type ManualPayment = z.infer<typeof manualPayment>;

export const milestonesSetup = z.object({
  milestones: z
    .array(
      z.object({
        title: text,
        percent: z.number().int().min(1).max(100),
        dueOn: z.enum(['PROGRESS', 'START', 'COMPLETION']).default('PROGRESS'),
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
    nameTe: z.string().trim().max(190).default(''),
    unit: z.string().trim().min(1).max(20),
    basis: z.enum([
      'PER_UNIT',
      'SHEETS',
      'ROWS',
      'POSTS',
      'PER_JOB',
      'FORMULA',
    ]),
    value: feetSize.optional(),
    value2: feetSize.optional(),
    formula: z.string().trim().min(1).max(200).optional(),
    wastagePct: z.number().min(0).max(100).default(0),
    /** From the shared material list; its current price is then used. */
    materialId: id.optional(),
    unitCostPaise: cost.default(0),
    customerCanSupply: z.boolean().default(false),
  })
  .refine((rule) => rule.basis === 'FORMULA' || rule.value !== undefined, {
    message: 'Enter the size or amount',
    path: ['value'],
  })
  .refine((rule) => rule.basis !== 'FORMULA' || rule.formula !== undefined, {
    message: 'Enter the formula',
    path: ['formula'],
  })
  .refine((rule) => rule.basis !== 'SHEETS' || rule.value2 !== undefined, {
    message: 'Enter the sheet length',
    path: ['value2'],
  });
const materialRules = z
  .array(materialRule)
  .max(30)
  .refine(
    (rules) => new Set(rules.map((rule) => rule.name)).size === rules.length,
    'Give each material a different name',
  );

export const newMaterial = z.object({
  name: text,
  nameTe: z.string().trim().max(190).default(''),
  unit: z.string().trim().min(1).max(20),
  costPaise: cost,
});
export type NewMaterial = z.infer<typeof newMaterial>;

export const materialChange = z.object({
  nameTe: z.string().trim().max(190).optional(),
  costPaise: cost.optional(),
  active: z.boolean().optional(),
});
export type MaterialChange = z.infer<typeof materialChange>;

/** Something to ask about a service, of the customer or at the site visit. */
const question = z
  .object({
    key: z.string().regex(/^[a-z0-9_]{1,40}$/, 'Use small letters and _'),
    label: text,
    labelTe: z.string().trim().max(190).default(''),
    type: z.enum(['TEXT', 'NUMBER', 'YES_NO', 'CHOICE', 'PHOTO']),
    options: z.array(text).min(2).max(20).optional(),
    required: z.boolean().default(false),
    ask: z.enum(['CUSTOMER', 'STAFF']).default('CUSTOMER'),
  })
  .refine((q) => q.type !== 'CHOICE' || q.options !== undefined, {
    message: 'Enter the choices',
    path: ['options'],
  });
const questions = z
  .array(question)
  .max(20)
  .refine(
    (list) => new Set(list.map((q) => q.key)).size === list.length,
    'Give each question a different key',
  );

const jobType = z.enum(['NEW', 'REPAIR']);
const priceMethod = z.enum(['RATE', 'COST_PLUS']);
const marginBps = z.number().int().min(0).max(100_000);
/** Photos of a design: uploaded here, or an https address. */
const images = z
  .array(
    z.union([
      httpsUrl,
      z.string().regex(/^\/files\/uploads\/[0-9a-f-]{36}\.(jpg|png|gif|webp)$/),
    ]),
  )
  .max(6);

export const serviceItem = z.object({
  category: serviceCategory,
  name: text,
  nameTe: z.string().trim().max(190).default(''),
  description: longText.default(''),
  unit: z.enum(['SQFT', 'RFT', 'PIECE', 'FIXED']),
  descriptionTe: longText.default(''),
  jobType: jobType.default('NEW'),
  priceMethod: priceMethod.default('RATE'),
  /** Needed for RATE pricing; not used for COST_PLUS. */
  ratePaise: cost.default(0),
  marginBps: marginBps.default(0),
  transportPaise: cost.default(0),
  images: images.default([]),
  questions: questions.default([]),
  materialCostPaise: cost,
  labourCostPaise: cost,
  wastagePct: z.number().min(0).max(100).default(0),
  minUnits: z.number().min(0).max(100_000).default(0),
  materials: materialRules.default([]),
});
export type ServiceItem = z.infer<typeof serviceItem>;

export const serviceItemChange = z.object({
  name: text.optional(),
  nameTe: z.string().trim().max(190).optional(),
  description: longText.optional(),
  descriptionTe: longText.optional(),
  jobType: jobType.optional(),
  priceMethod: priceMethod.optional(),
  marginBps: marginBps.optional(),
  transportPaise: cost.optional(),
  images: images.optional(),
  questions: questions.optional(),
  ratePaise: cost.optional(),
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
