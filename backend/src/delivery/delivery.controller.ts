import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { callService } from '../rpc.js';
import { UBER_SERVICE } from './delivery.constants.js';
import { createSchema, idSchema, quoteSchema } from './delivery.schemas.js';
import type { CreateRequest, QuoteRequest } from './delivery.schemas.js';

/**
 * HTTP front door; the work happens in the Uber Direct microservice.
 * No sign-in yet: live mode books real couriers, so add authentication
 * before exposing these publicly.
 */
@Controller('delivery')
export class DeliveryController {
  constructor(@Inject(UBER_SERVICE) private readonly client: ClientProxy) {}

  @Get('mode')
  mode() {
    return this.send('delivery.mode', {});
  }

  @Post('quote')
  @HttpCode(200)
  quote(@Body({ schema: quoteSchema }) body: QuoteRequest) {
    return this.send('delivery.quote', body);
  }

  @Post('orders')
  create(@Body({ schema: createSchema }) body: CreateRequest) {
    return this.send('delivery.create', body);
  }

  @Get('orders/:id')
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.send('delivery.get', { id });
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(@Param('id', { schema: idSchema }) id: string) {
    return this.send('delivery.cancel', { id });
  }

  private send(pattern: string, payload: object) {
    return callService(this.client, pattern, payload);
  }
}
