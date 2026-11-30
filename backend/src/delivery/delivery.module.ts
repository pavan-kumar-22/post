import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { UBER_SERVICE } from './delivery.constants.js';
import { DeliveryController } from './delivery.controller.js';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: UBER_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.UBER_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.UBER_SERVICE_PORT ?? 4007),
          },
        }),
      },
    ]),
  ],
  controllers: [DeliveryController],
})
export class DeliveryModule {}
