import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Logger,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import type { Request } from 'express';
import { OrdersService } from '../commerce/orders.service.js';
import { ServicesService } from '../commerce/services.service.js';
import { callService } from '../rpc.js';
import { PAYMENT_SERVICE } from './payments.constants.js';
import { createOrderSchema, orderIdSchema } from './payments.schemas.js';
import type { CreateOrder } from './payments.schemas.js';

/** HTTP front door; the work happens in the payment microservice. */
@Controller('payments')
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);

  constructor(
    @Inject(PAYMENT_SERVICE) private readonly client: ClientProxy,
    private readonly orders: OrdersService,
    private readonly services: ServicesService,
  ) {}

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
  async webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-webhook-timestamp') timestamp?: string,
    @Headers('x-webhook-signature') signature?: string,
  ) {
    if (!request.rawBody || !timestamp || !signature) {
      throw new BadRequestException('Missing webhook body or signature');
    }
    const result = (await this.send('payments.webhook', {
      rawBody: request.rawBody.toString('base64'),
      timestamp,
      signature,
    })) as { received: boolean; orderId?: string; status?: string };

    if (result.orderId && result.status === 'PAID') {
      await Promise.all([
        this.orders.confirmByPaymentRef(result.orderId),
        this.services.confirmByPaymentRef(result.orderId),
      ]).catch((error: unknown) =>
        this.logger.warn(`Webhook commerce sync failed: ${String(error)}`),
      );
    }
    return result;
  }

  private send(pattern: string, payload: object) {
    return callService(this.client, pattern, payload);
  }
}
