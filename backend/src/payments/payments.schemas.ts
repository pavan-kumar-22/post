import { z } from 'zod';

export const createOrderSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(100),
  phone: z
    .string()
    .regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'),
});
export type CreateOrder = z.infer<typeof createOrderSchema>;

export const orderIdSchema = z.string().regex(/^order_[a-f0-9]{32}$/);
