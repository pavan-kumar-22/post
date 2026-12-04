import { Module } from '@nestjs/common';
import { CommerceModule } from '../commerce/commerce.module.js';
import { UploadsController } from './uploads.controller.js';

@Module({
  imports: [CommerceModule],
  controllers: [UploadsController],
})
export class UploadsModule {}
