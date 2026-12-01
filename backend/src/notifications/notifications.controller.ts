import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { SignedInOrAdminKey } from '../commerce/auth.js';
import { callService } from '../rpc.js';
import { NOTIFICATION_SERVICE } from './notifications.constants.js';
import { sendNotificationSchema } from './notifications.schemas.js';
import type { SendNotification } from './notifications.schemas.js';

/** HTTP front door; the work happens in the notification microservice. */
@Controller('notifications')
export class NotificationsController {
  constructor(
    @Inject(NOTIFICATION_SERVICE) private readonly client: ClientProxy,
  ) {}

  @Post('send')
  @HttpCode(200)
  @UseGuards(SignedInOrAdminKey('ADMIN'))
  send(@Body({ schema: sendNotificationSchema }) body: SendNotification) {
    return callService(this.client, 'notifications.send', body);
  }
}
