import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { UBER_SERVICE } from '../delivery/delivery.constants.js';
import { MAPS_SERVICE } from '../maps/maps.constants.js';
import { PAYMENT_SERVICE } from '../payments/payments.constants.js';
import {
  DELHIVERY_SERVICE,
  SHIPPING_SERVICE,
} from '../shipping/shipping.constants.js';
import { SMS_SERVICE } from '../sms/sms.constants.js';
import { AuthService } from './auth.js';
import { CatalogueService } from './catalogue.service.js';
import { CheckoutService } from './checkout.service.js';
import {
  AdminController,
  AuthController,
  CatalogueController,
  EnquiriesController,
  OrdersController,
  RateCardController,
  ShopController,
  StaffController,
} from './controllers.js';
import { DatabaseService } from './database.service.js';
import { FulfilmentService } from './fulfilment.service.js';
import { OrdersService } from './orders.service.js';
import { ProvidersService } from './providers.service.js';
import { RateCardService } from './rate-card.service.js';
import { ServicesService } from './services.service.js';

/** A TCP client set by <PREFIX>_HOST and <PREFIX>_PORT. */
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

/** The business itself: shops, orders and home services. */
@Module({
  imports: [
    ClientsModule.registerAsync([
      client(PAYMENT_SERVICE, 'PAYMENT_SERVICE', 4001),
      client(SHIPPING_SERVICE, 'SHIPPING_SERVICE', 4003),
      client(MAPS_SERVICE, 'MAPS_SERVICE', 4005),
      client(DELHIVERY_SERVICE, 'DELHIVERY_SERVICE', 4006),
      client(UBER_SERVICE, 'UBER_SERVICE', 4007),
      client(SMS_SERVICE, 'SMS_SERVICE', 4009),
    ]),
  ],
  controllers: [
    AuthController,
    CatalogueController,
    RateCardController,
    OrdersController,
    ShopController,
    EnquiriesController,
    StaffController,
    AdminController,
  ],
  providers: [
    DatabaseService,
    ProvidersService,
    AuthService,
    CatalogueService,
    CheckoutService,
    OrdersService,
    FulfilmentService,
    ServicesService,
    RateCardService,
  ],
})
export class CommerceModule {}
