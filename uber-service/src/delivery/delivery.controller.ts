import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import type { z } from 'zod';
import { createSchema, idSchema, quoteSchema } from './delivery.schemas.js';
import { DeliveryService } from './delivery.service.js';

@Controller()
export class DeliveryController {
  constructor(private readonly delivery: DeliveryService) {}

  @MessagePattern('delivery.mode')
  mode() {
    return this.delivery.getMode();
  }

  @MessagePattern('delivery.quote')
  quote(@Payload() payload: unknown) {
    return this.delivery.quote(parse(quoteSchema, payload));
  }

  @MessagePattern('delivery.create')
  create(@Payload() payload: unknown) {
    return this.delivery.create(parse(createSchema, payload));
  }

  @MessagePattern('delivery.get')
  get(@Payload() payload: unknown) {
    return this.delivery.get(parse(idSchema, payload).id);
  }

  @MessagePattern('delivery.cancel')
  cancel(@Payload() payload: unknown) {
    return this.delivery.cancel(parse(idSchema, payload).id);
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
