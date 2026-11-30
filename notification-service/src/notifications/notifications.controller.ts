import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { sendNotificationSchema } from './notifications.schemas.js';
import { NotificationsService } from './notifications.service.js';

@Controller()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @MessagePattern('notifications.send')
  send(@Payload() payload: unknown) {
    const result = sendNotificationSchema.safeParse(payload);
    if (!result.success) {
      throw new RpcException({
        statusCode: 400,
        message: result.error.issues.map(
          (issue) => `${issue.path.join('.')}: ${issue.message}`,
        ),
      });
    }
    return this.notifications.send(result.data);
  }
}
