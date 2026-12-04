import { Module } from '@nestjs/common';
import { CommerceModule } from '../commerce/commerce.module.js';
import { PdfController } from './pdf.controller.js';
import { PdfGatewayService } from './pdf.service.js';

@Module({
  imports: [CommerceModule],
  controllers: [PdfController],
  providers: [PdfGatewayService],
})
export class PdfModule {}
