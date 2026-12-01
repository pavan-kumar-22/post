import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { EMAIL_SERVICE } from './email.constants.js';
import { EmailController } from './email.controller.js';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: EMAIL_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.EMAIL_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.EMAIL_SERVICE_PORT ?? 4010),
          },
        }),
      },
    ]),
  ],
  controllers: [EmailController],
})
export class EmailModule {}
