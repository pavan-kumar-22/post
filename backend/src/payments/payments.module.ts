import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { CommerceModule } from '../commerce/commerce.module.js';
import { PAYMENT_SERVICE } from './payments.constants.js';
import { PaymentsController } from './payments.controller.js';

@Module({
  imports: [
    CommerceModule,
    ClientsModule.registerAsync([
      {
        name: PAYMENT_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.PAYMENT_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.PAYMENT_SERVICE_PORT ?? 4001),
          },
        }),
      },
    ]),
  ],
  controllers: [PaymentsController],
})
export class PaymentsModule {}
