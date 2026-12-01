import { z } from 'zod';

const point = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
const text = z.string().trim().min(2).max(200);

export const autocompleteSchema = z.object({
  input: text,
  near: point.optional(),
});
export const placeSchema = z.object({
  placeId: z.string().regex(/^[A-Za-z0-9_-]{5,300}$/),
});
export const searchSchema = z.object({ query: text, near: point });
export const geocodeSchema = z.object({ address: text });
export const reverseSchema = point;
export const routeSchema = z.object({
  origin: point,
  destination: point,
  mode: z.enum(['DRIVE', 'TWO_WHEELER', 'WALK']),
});
