import { z } from 'zod';

export const emailSchema = z.object({
  to: z.email().max(254),
  // No line breaks in a subject.
  subject: z.string().trim().min(1).max(200).regex(/^[^\r\n]*$/),
  text: z.string().trim().min(1).max(20_000),
});
export type Email = z.infer<typeof emailSchema>;
