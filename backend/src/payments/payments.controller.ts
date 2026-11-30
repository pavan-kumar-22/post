import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import type { Request } from 'express';
import { callService } from '../rpc.js';
import { PAYMENT_SERVICE } from './payments.constants.js';
import { createOrderSchema, orderIdSchema } from './payments.schemas.js';
import type { CreateOrder } from './payments.schemas.js';

/** HTTP front door; the work happens in the payment microservice. */
@Controller('payments')
export class PaymentsController {
  constructor(@Inject(PAYMENT_SERVICE) private readonly client: ClientProxy) {}

  @Get('product')
  product() {
    return this.send('payments.product', {});
  }

  @Post('orders')
  createOrder(@Body({ schema: createOrderSchema }) body: CreateOrder) {
    return this.send('payments.create-order', body);
  }

  @Get('orders/:orderId')
  getOrder(@Param('orderId', { schema: orderIdSchema }) orderId: string) {
    return this.send('payments.get-order', { orderId });
  }

  @Post('webhook')
  @HttpCode(200)
  webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-webhook-timestamp') timestamp?: string,
    @Headers('x-webhook-signature') signature?: string,
  ) {
    if (!request.rawBody || !timestamp || !signature) {
      throw new BadRequestException('Missing webhook body or signature');
    }
    return this.send('payments.webhook', {
      rawBody: request.rawBody.toString('base64'),
      timestamp,
      signature,
    });
  }

  private send(pattern: string, payload: object) {
    return callService(this.client, pattern, payload);
  }
}
