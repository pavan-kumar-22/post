import { z } from 'zod';

export const sendNotificationSchema = z.object({
  token: z.string().min(20).max(4096),
  type: z.enum(['general', 'order', 'payment', 'offer']),
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(500),
});
export type SendNotification = z.infer<typeof sendNotificationSchema>;
