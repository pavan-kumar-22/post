import { z } from 'zod';

const lat = z.coerce.number().min(-90).max(90);
const lng = z.coerce.number().min(-180).max(180);
const point = z.object({ lat, lng });
const text = z.string().trim().min(2).max(200);

export const autocompleteSchema = z.object({
  input: text,
  lat: lat.optional(),
  lng: lng.optional(),
});
export type Autocomplete = z.infer<typeof autocompleteSchema>;

export const placeIdSchema = z.string().regex(/^[A-Za-z0-9_-]{5,300}$/);

export const searchSchema = z.object({ query: text, lat, lng });
export type Search = z.infer<typeof searchSchema>;

export const geocodeSchema = z.object({ address: text });
export type Geocode = z.infer<typeof geocodeSchema>;

export const reverseSchema = point;
export type Reverse = z.infer<typeof reverseSchema>;

export const routeSchema = z.object({
  origin: point,
  destination: point,
  mode: z.enum(['DRIVE', 'TWO_WHEELER', 'WALK']).default('DRIVE'),
});
export type RouteRequest = z.infer<typeof routeSchema>;
