import { z } from 'zod';

const to = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, 'Use the country code, like +919999999999');

export const sendSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text'),
    to,
    body: z.string().trim().min(1).max(4096),
  }),
  z.object({
    type: z.literal('template'),
    to,
    template: z
      .string()
      .regex(/^[a-z0-9_]{1,512}$/, 'Use small letters, numbers and _'),
    language: z
      .string()
      .regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, 'Use a code like en_US')
      .default('en_US'),
    parameters: z.array(z.string().min(1).max(1024)).max(20).default([]),
  }),
  z.object({
    type: z.literal('image'),
    to,
    link: z.url({ protocol: /^https$/, error: 'Use an https image address' }),
    caption: z.string().max(1024).optional(),
  }),
]);
export type SendMessage = z.infer<typeof sendSchema>;
