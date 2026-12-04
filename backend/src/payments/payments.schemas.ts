import { z } from 'zod';

export const orderIdSchema = z.string().regex(/^order_[a-f0-9]{32}$/);
