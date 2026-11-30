import { z } from 'zod';

const text = z.string().trim().min(1).max(190);

const stop = z.object({
  name: text,
  phone: z
    .string()
    .regex(/^\+[1-9]\d{7,14}$/, 'Use the country code, like +919999999999'),
  street: text,
  city: text,
  state: text,
  zipCode: text,
  country: z.string().regex(/^[A-Z]{2}$/, 'Use a 2-letter country code'),
});

export const quoteSchema = z.object({ pickup: stop, dropoff: stop });
export type QuoteRequest = z.infer<typeof quoteSchema>;

export const createSchema = quoteSchema.extend({
  quoteId: text,
  item: z.object({
    name: text,
    quantity: z.coerce.number().int().min(1).max(100),
  }),
});
export type CreateRequest = z.infer<typeof createSchema>;

export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{5,100}$/);
