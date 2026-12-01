import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { CommerceModule } from '../commerce/commerce.module.js';
import { PDF_SERVICE } from './pdf.constants.js';
import { PdfController } from './pdf.controller.js';
import { PdfGatewayService } from './pdf.service.js';

@Module({
  imports: [
    CommerceModule,
    ClientsModule.registerAsync([
      {
        name: PDF_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.PDF_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.PDF_SERVICE_PORT ?? 4011),
          },
        }),
      },
    ]),
  ],
  controllers: [PdfController],
  providers: [PdfGatewayService],
})
export class PdfModule {}
