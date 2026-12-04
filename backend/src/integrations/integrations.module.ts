import { Global, Module } from '@nestjs/common';
import { CashfreeService } from './payments/cashfree.service.js';
import { PaymentsDatabase } from './payments/payments.database.js';
import { PaymentsRepository } from './payments/payments.repository.js';
import { PaymentsService } from './payments/payments.service.js';
import { PdfService } from './pdf/pdf.service.js';
import { SmsService } from './sms/sms.service.js';
import { TwoFactorClient } from './sms/two-factor.client.js';
import { StorageService } from './storage/storage.service.js';

const services = [SmsService, StorageService, PdfService, PaymentsService];

/** Outside providers (SMS, files, PDF, payments), inside this one app. */
@Global()
@Module({
  providers: [
    ...services,
    TwoFactorClient,
    CashfreeService,
    PaymentsDatabase,
    PaymentsRepository,
  ],
  exports: services,
})
export class IntegrationsModule {}
