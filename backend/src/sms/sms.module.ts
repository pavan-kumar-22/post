import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SMS_SERVICE } from './sms.constants.js';
import { SmsController } from './sms.controller.js';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: SMS_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.SMS_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.SMS_SERVICE_PORT ?? 4009),
          },
        }),
      },
    ]),
  ],
  controllers: [SmsController],
})
export class SmsModule {}
