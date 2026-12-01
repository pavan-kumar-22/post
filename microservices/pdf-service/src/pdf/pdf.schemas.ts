import { z } from 'zod';

const lineSchema = z.object({
  title: z.string().min(1).max(300),
  subtitle: z.string().max(300).optional(),
  hsn: z.string().max(30).optional(),
  qty: z.number().nonnegative(),
  unit: z.string().max(30).optional(),
  ratePaise: z.number().int(),
  taxPaise: z.number().int().default(0),
  totalPaise: z.number().int(),
});

const partySchema = z.object({
  name: z.string().min(1).max(200),
  phone: z.string().max(30).optional(),
  address: z.string().max(500).optional(),
  gstin: z.string().max(30).optional(),
});

export const generatePdfSchema = z.object({
  type: z.enum([
    'INVOICE',
    'POS_RECEIPT',
    'SERVICE_QUOTE',
    'SERVICE_CONTRACT',
    'SETTLEMENT_STATEMENT',
  ]),
  documentNo: z.string().min(1).max(80),
  issuedAt: z.string().min(1).max(60),
  brandName: z.string().min(1).max(120).default('Local Commerce & Services'),
  brandSubtitle: z.string().max(200).optional(),
  brandGstin: z.string().max(30).optional(),
  seller: partySchema.optional(),
  customer: partySchema,
  lines: z.array(lineSchema).min(1).max(200),
  summary: z.object({
    subtotalPaise: z.number().int(),
    deliveryPaise: z.number().int().default(0),
    gstPaise: z.number().int().default(0),
    commissionPaise: z.number().int().default(0),
    refundsPaise: z.number().int().default(0),
    advancePaidPaise: z.number().int().default(0),
    totalPaise: z.number().int(),
    balanceDuePaise: z.number().int().optional(),
  }),
  meta: z
    .object({
      status: z.string().max(60).optional(),
      paymentMode: z.string().max(60).optional(),
      validUntil: z.string().max(60).optional(),
      signedAt: z.string().max(60).optional(),
      otpVerified: z.boolean().optional(),
      terms: z.array(z.string().max(400)).max(20).optional(),
      notes: z.string().max(1000).optional(),
    })
    .optional(),
});

export type GeneratePdfInput = z.infer<typeof generatePdfSchema>;
