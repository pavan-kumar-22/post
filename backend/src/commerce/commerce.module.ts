import { Module } from '@nestjs/common';
import { AuthService } from './auth.js';
import { CatalogueService } from './catalogue.service.js';
import { CheckoutService } from './checkout.service.js';
import { CommissionsService } from './commissions.service.js';
import { ConfigService } from './config.service.js';
import {
  AdminController,
  AuthController,
  ConfigController,
  EnquiriesController,
  RateCardController,
  StaffController,
} from './controllers.js';
import { DatabaseService } from './database.service.js';
import { DealersService } from './dealers.service.js';
import { FulfilmentService } from './fulfilment.service.js';
import { OrdersService } from './orders.service.js';
import { PosService } from './pos.service.js';
import { ProvidersService } from './providers.service.js';
import { RateCardService } from './rate-card.service.js';
import { ServicesService } from './services.service.js';

/** The business itself: contract services. The shop, POS and dealer screens are switched off for
 * this release by leaving their controllers out; add them back to use them. */
@Module({
  controllers: [
    AuthController,
    ConfigController,
    RateCardController,
    EnquiriesController,
    StaffController,
    AdminController,
  ],
  providers: [
    DatabaseService,
    ConfigService,
    ProvidersService,
    AuthService,
    CatalogueService,
    CheckoutService,
    CommissionsService,
    OrdersService,
    FulfilmentService,
    PosService,
    DealersService,
    ServicesService,
    RateCardService,
  ],
  exports: [
    DatabaseService,
    ConfigService,
    AuthService,
    OrdersService,
    ServicesService,
  ],
})
export class CommerceModule {}
