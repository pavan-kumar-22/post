import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { CommerceModule } from '../commerce/commerce.module.js';
import { NOTIFICATION_SERVICE } from './notifications.constants.js';
import { NotificationsController } from './notifications.controller.js';

@Module({
  imports: [
    CommerceModule,
    ClientsModule.registerAsync([
      {
        name: NOTIFICATION_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.NOTIFICATION_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.NOTIFICATION_SERVICE_PORT ?? 4002),
          },
        }),
      },
    ]),
  ],
  controllers: [NotificationsController],
})
export class NotificationsModule {}
