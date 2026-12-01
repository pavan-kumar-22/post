import { z } from "zod";

const to = z.string().regex(/^\+[1-9]\d{7,14}$/);

export const sendSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    to,
    body: z.string().trim().min(1).max(4096),
  }),
  z.object({
    type: z.literal("template"),
    to,
    template: z.string().regex(/^[a-z0-9_]{1,512}$/),
    language: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/),
    parameters: z.array(z.string().min(1).max(1024)).max(20),
  }),
  z.object({
    type: z.literal("image"),
    to,
    link: z.url({ protocol: /^https$/ }),
    caption: z.string().max(1024).optional(),
  }),
]);
export type SendMessage = z.infer<typeof sendSchema>;

export const verifySchema = z.object({
  mode: z.string(),
  token: z.string(),
  challenge: z.string().max(500),
});

export const webhookSchema = z.object({
  rawBody: z.string(),
  signature: z.string(),
});
