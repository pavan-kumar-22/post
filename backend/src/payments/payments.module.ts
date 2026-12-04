import { Module } from '@nestjs/common';
import { CommerceModule } from '../commerce/commerce.module.js';
import { PaymentsController } from './payments.controller.js';

@Module({
  imports: [CommerceModule],
  controllers: [PaymentsController],
})
export class PaymentsModule {}
