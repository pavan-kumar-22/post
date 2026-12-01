import { Module } from '@nestjs/common';
import { SmsModule } from './sms/sms.module.js';

@Module({ imports: [SmsModule] })
export class AppModule {}
