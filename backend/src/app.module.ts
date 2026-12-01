import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CommerceModule } from './commerce/commerce.module.js';
import { DeliveryModule } from './delivery/delivery.module.js';
import { EmailModule } from './email/email.module.js';
import { MapsModule } from './maps/maps.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PdfModule } from './pdf/pdf.module.js';
import { ShippingModule } from './shipping/shipping.module.js';
import { SmsModule } from './sms/sms.module.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { WhatsappModule } from './whatsapp/whatsapp.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'backend',
    }),
    PaymentsModule,
    NotificationsModule,
    ShippingModule,
    UploadsModule,
    MapsModule,
    DeliveryModule,
    WhatsappModule,
    SmsModule,
    EmailModule,
    PdfModule,
    CommerceModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
