import { Module } from '@nestjs/common';
import { SmsController } from './sms.controller.js';
import { SmsService } from './sms.service.js';
import { TwoFactorClient } from './two-factor.client.js';

@Module({
  controllers: [SmsController],
  providers: [SmsService, TwoFactorClient],
})
export class SmsModule {}
