import { z } from 'zod';

const text = z.string().trim().min(1).max(190);

const stop = z.object({
  name: text,
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  street: text,
  city: text,
  state: text,
  zipCode: text,
  country: z.string().regex(/^[A-Z]{2}$/),
});
export type Stop = z.infer<typeof stop>;

export const quoteSchema = z.object({ pickup: stop, dropoff: stop });
export type QuoteRequest = z.infer<typeof quoteSchema>;

export const createSchema = quoteSchema.extend({
  quoteId: text,
  item: z.object({ name: text, quantity: z.number().int().min(1).max(100) }),
});
export type CreateRequest = z.infer<typeof createSchema>;

export const idSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{5,100}$/),
});
