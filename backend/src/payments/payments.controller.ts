import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Logger,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { OrdersService } from '../commerce/orders.service.js';
import { ServicesService } from '../commerce/services.service.js';
import { PaymentsService } from '../integrations/payments/payments.service.js';
import { orderIdSchema } from './payments.schemas.js';

/** Payment status for the buyer, and Cashfree's notifications. */
@Controller('payments')
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);

  constructor(
    private readonly payments: PaymentsService,
    private readonly orders: OrdersService,
    private readonly services: ServicesService,
  ) {}

  @Get('orders/:orderId')
  getOrder(@Param('orderId', { schema: orderIdSchema }) orderId: string) {
    return this.payments.getOrder(orderId);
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
    const result: { received: boolean; orderId?: string; status?: string } =
      await this.payments.handleWebhook(request.rawBody, timestamp, signature);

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
}
