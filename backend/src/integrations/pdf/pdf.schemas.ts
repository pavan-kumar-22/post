import { z } from 'zod';

const line = z.string().max(2000);
const short = z.string().max(200);
const align = z.enum(['left', 'center', 'right']);
const format = z.enum(['text', 'number', 'money', 'date', 'datetime']);
const value = z.union([
  z.string().max(4000),
  z.number(),
  z.boolean(),
  z.null(),
]);
/** A data: URI, or an https address on an allowed host. */
const image = z.string().min(10).max(3_000_000);

const block = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('header'),
    title: short.optional(),
    company: short.optional(),
    details: z.array(short).max(10).default([]),
    logo: image.optional(),
  }),
  z.object({
    type: z.literal('fields'),
    columns: z.number().int().min(1).max(4).default(2),
    items: z
      .array(z.object({ label: short, value, format: format.optional() }))
      .max(60),
  }),
  z.object({
    type: z.literal('table'),
    columns: z
      .array(
        z.object({
          key: z.string().min(1).max(60),
          label: short,
          /** Share of the width compared with the other columns. */
          width: z.number().positive().max(100).optional(),
          align: align.optional(),
          format: format.optional(),
        }),
      )
      .min(1)
      .max(8),
    rows: z.array(z.record(z.string(), value)).max(1000),
  }),
  z.object({
    type: z.literal('totals'),
    items: z
      .array(
        z.object({
          label: short,
          value,
          format: format.optional(),
          strong: z.boolean().optional(),
        }),
      )
      .max(30),
  }),
  z.object({
    type: z.literal('text'),
    title: short.optional(),
    lines: z.array(line).max(200),
    align: align.optional(),
    size: z.number().min(6).max(30).optional(),
  }),
  z.object({
    type: z.literal('image'),
    src: image,
    width: z.number().min(10).max(520).default(160),
    align: align.default('left'),
  }),
  z.object({
    type: z.literal('qr'),
    value: z.string().min(1).max(1000),
    size: z.number().min(40).max(260).default(96),
    align: align.default('left'),
    caption: short.optional(),
  }),
  z.object({
    type: z.literal('signature'),
    label: short,
    signedNote: short.optional(),
    image: image.optional(),
  }),
  z.object({
    type: z.literal('spacer'),
    height: z.number().min(0).max(400).default(12),
  }),
  z.object({ type: z.literal('divider') }),
  z.object({ type: z.literal('pageBreak') }),
]);
export type Block = z.infer<typeof block>;

export const documentSchema = z.object({
  filename: z.string().max(120).optional(),
  paper: z.enum(['A4', 'A5', '80mm', '58mm']).default('A4'),
  locale: z.string().max(20).default('en-IN'),
  /** For money values, which are whole minor units such as paise. */
  currency: z.string().length(3).default('INR'),
  timeZone: z.string().max(60).default('Asia/Kolkata'),
  theme: z
    .object({
      color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .default('#1d4ed8'),
    })
    .default({ color: '#1d4ed8' }),
  blocks: z.array(block).min(1).max(100),
  footer: z
    .object({
      text: short.optional(),
      pageNumbers: z.boolean().default(false),
    })
    .optional(),
});
export type DocumentInput = z.infer<typeof documentSchema>;

/** A saved layout, filled with the caller's data. */
export const templateRequest = z.object({
  template: z.string().regex(/^[a-z0-9_-]{1,60}$/),
  data: z.record(z.string(), z.unknown()),
});
