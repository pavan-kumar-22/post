import { z } from 'zod';

const pincode = z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode');
const text = z.string().trim().min(1).max(190);
const positive = z.number().positive().max(1000);

export const serviceabilitySchema = z.object({
  pickupPostcode: pincode,
  deliveryPostcode: pincode,
  weight: positive,
  cod: z.boolean(),
});
export type Serviceability = z.infer<typeof serviceabilitySchema>;

export const createShipmentSchema = z.object({
  customer: z.object({
    name: text,
    email: z.email(),
    phone: z.string().regex(/^[6-9]\d{9}$/),
    address: text,
    city: text,
    state: text,
    pincode,
  }),
  item: z.object({
    name: text,
    sku: text,
    units: z.number().int().positive().max(1000),
    price: z.number().positive().max(1_000_000),
  }),
  parcel: z.object({
    length: positive.min(0.5),
    breadth: positive.min(0.5),
    height: positive.min(0.5),
    weight: positive,
  }),
  paymentMethod: z.enum(['Prepaid', 'COD']),
});
export type CreateShipment = z.infer<typeof createShipmentSchema>;

export const trackSchema = z.object({
  awb: z.string().regex(/^[A-Za-z0-9-]{5,40}$/),
});
