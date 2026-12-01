import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { CommerceModule } from '../commerce/commerce.module.js';
import { DELHIVERY_SERVICE, SHIPPING_SERVICE } from './shipping.constants.js';
import { ShippingController } from './shipping.controller.js';

/** One TCP client per shipping company, set by <PREFIX>_HOST and _PORT. */
const client = (name: symbol, prefix: string, port: number) => ({
  name,
  useFactory: () => ({
    transport: Transport.TCP as const,
    options: {
      host: process.env[`${prefix}_HOST`] ?? '127.0.0.1',
      port: Number(process.env[`${prefix}_PORT`] ?? port),
    },
  }),
});

@Module({
  imports: [
    CommerceModule,
    ClientsModule.registerAsync([
      client(SHIPPING_SERVICE, 'SHIPPING_SERVICE', 4003),
      client(DELHIVERY_SERVICE, 'DELHIVERY_SERVICE', 4006),
    ]),
  ],
  controllers: [ShippingController],
})
export class ShippingModule {}
