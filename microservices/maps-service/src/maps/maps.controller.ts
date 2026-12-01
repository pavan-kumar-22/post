import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import type { z } from 'zod';
import {
  autocompleteSchema,
  geocodeSchema,
  placeSchema,
  reverseSchema,
  routeSchema,
  searchSchema,
} from './maps.schemas.js';
import { MapsService } from './maps.service.js';

@Controller()
export class MapsController {
  constructor(private readonly maps: MapsService) {}

  @MessagePattern('maps.mode')
  mode() {
    return { mode: this.maps.getMode() };
  }

  @MessagePattern('maps.autocomplete')
  autocomplete(@Payload() payload: unknown) {
    const { input, near } = parse(autocompleteSchema, payload);
    return this.maps.provider.autocomplete(input, near);
  }

  @MessagePattern('maps.place')
  place(@Payload() payload: unknown) {
    return this.maps.provider.place(parse(placeSchema, payload).placeId);
  }

  @MessagePattern('maps.search')
  search(@Payload() payload: unknown) {
    const { query, near } = parse(searchSchema, payload);
    return this.maps.search(query, near);
  }

  @MessagePattern('maps.geocode')
  geocode(@Payload() payload: unknown) {
    return this.maps.provider.geocode(parse(geocodeSchema, payload).address);
  }

  @MessagePattern('maps.reverse')
  reverse(@Payload() payload: unknown) {
    return this.maps.provider.reverse(parse(reverseSchema, payload));
  }

  @MessagePattern('maps.route')
  route(@Payload() payload: unknown) {
    const { origin, destination, mode } = parse(routeSchema, payload);
    return this.maps.route(origin, destination, mode);
  }
}

function parse<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new RpcException({
      statusCode: 400,
      message: result.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`,
      ),
    });
  }
  return result.data;
}
