import { Module } from '@nestjs/common';
import { CashfreeService } from '../cashfree/cashfree.service.js';
import { DatabaseService } from '../database/database.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsRepository } from './payments.repository.js';
import { PaymentsService } from './payments.service.js';

@Module({
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentsRepository,
    CashfreeService,
    DatabaseService,
  ],
})
export class PaymentsModule {}
