import { z } from 'zod';

export const createOrderSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(100),
  phone: z.string().regex(/^[6-9]\d{9}$/),
});
export type CreateOrder = z.infer<typeof createOrderSchema>;
