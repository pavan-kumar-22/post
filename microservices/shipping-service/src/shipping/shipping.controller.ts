import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import type { z } from 'zod';
import {
  createShipmentSchema,
  serviceabilitySchema,
  trackSchema,
} from './shipping.schemas.js';
import { ShippingService } from './shipping.service.js';

@Controller()
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @MessagePattern('shipping.mode')
  mode() {
    return this.shipping.getMode();
  }

  @MessagePattern('shipping.serviceability')
  serviceability(@Payload() payload: unknown) {
    return this.shipping.serviceability(parse(serviceabilitySchema, payload));
  }

  @MessagePattern('shipping.create-order')
  createOrder(@Payload() payload: unknown) {
    return this.shipping.createOrder(parse(createShipmentSchema, payload));
  }

  @MessagePattern('shipping.track')
  track(@Payload() payload: unknown) {
    return this.shipping.track(parse(trackSchema, payload).awb);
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
