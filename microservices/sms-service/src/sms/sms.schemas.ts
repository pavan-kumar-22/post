import { z } from 'zod';

/** An Indian mobile number, with or without +91, normalised to +91. */
const phone = z
  .string()
  .regex(/^(\+91)?[6-9]\d{9}$/)
  .transform((value) => `+91${value.slice(-10)}`);

export const otpSchema = z.object({ phone });
export const verifySchema = z.object({
  sessionId: z.string().regex(/^[A-Za-z0-9-]{5,80}$/),
  otp: z.string().regex(/^\d{4,6}$/),
});
export type VerifyOtp = z.infer<typeof verifySchema>;

export const messageSchema = z.object({
  phone,
  templateName: z.string().trim().min(1).max(100),
  variables: z.array(z.string().min(1).max(200)).max(10),
});
export type TemplateMessage = z.infer<typeof messageSchema>;
