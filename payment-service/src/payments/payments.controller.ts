import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { createOrderSchema } from './payments.schemas.js';
import { PaymentsService } from './payments.service.js';

@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @MessagePattern('payments.product')
  product() {
    return this.payments.getProduct();
  }

  @MessagePattern('payments.create-order')
  createOrder(@Payload() payload: unknown) {
    const result = createOrderSchema.safeParse(payload);
    if (!result.success) {
      throw new RpcException({
        statusCode: 400,
        message: result.error.issues.map(
          (issue) => `${issue.path.join('.')}: ${issue.message}`,
        ),
      });
    }
    return this.payments.createOrder(result.data);
  }

  @MessagePattern('payments.get-order')
  getOrder(@Payload() payload: { orderId: string }) {
    return this.payments.getOrder(payload.orderId);
  }

  @MessagePattern('payments.webhook')
  webhook(
    @Payload()
    payload: {
      rawBody: string;
      timestamp: string;
      signature: string;
    },
  ) {
    return this.payments.handleWebhook(
      Buffer.from(payload.rawBody, 'base64'),
      payload.timestamp,
      payload.signature,
    );
  }
}
