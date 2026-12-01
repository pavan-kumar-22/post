import { z } from 'zod';

const phone = z
  .string()
  .regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number');

export const otpSchema = z.object({ phone });
export type SendOtp = z.infer<typeof otpSchema>;

export const verifySchema = z.object({
  sessionId: z.string().regex(/^[A-Za-z0-9-]{5,80}$/),
  otp: z.string().regex(/^\d{4,6}$/, 'Enter the 4 to 6 digit code'),
});
export type VerifyOtp = z.infer<typeof verifySchema>;

export const messageSchema = z.object({
  phone,
  templateName: z.string().trim().min(1).max(100),
  variables: z.array(z.string().min(1).max(200)).max(10).default([]),
});
export type TemplateMessage = z.infer<typeof messageSchema>;
