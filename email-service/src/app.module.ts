import { Module } from '@nestjs/common';
import { EmailModule } from './email/email.module.js';

@Module({ imports: [EmailModule] })
export class AppModule {}
