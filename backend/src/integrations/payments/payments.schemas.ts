import { z } from 'zod';

export const createOrderSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(100),
  phone: z.string().regex(/^[6-9]\d{9}$/),
});
export type CreateOrder = z.infer<typeof createOrderSchema>;

/** Sent only by the backend, which works out the amount itself. */
export const amountPaymentSchema = z.object({
  amountPaise: z.number().int().min(100).max(1_000_000_000),
  name: z.string().trim().min(1).max(100),
  phone: z.string().regex(/^(\+91)?[6-9]\d{9}$/),
  returnPath: z.string().regex(/^\/[a-z0-9/-]{1,150}$/),
});
export type AmountPayment = z.infer<typeof amountPaymentSchema>;
