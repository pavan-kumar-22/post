import { z } from 'zod';

export const emailSchema = z.object({
  to: z.email().max(254),
  subject: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[^\r\n]*$/, 'The subject must be one line'),
  text: z.string().trim().min(1).max(20_000),
});
export type Email = z.infer<typeof emailSchema>;
