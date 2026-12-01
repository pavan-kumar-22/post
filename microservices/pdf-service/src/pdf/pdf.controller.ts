import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { PdfService } from './pdf.service.js';

@Controller()
export class PdfController {
  constructor(private readonly pdf: PdfService) {}

  @MessagePattern('pdf.health')
  health() {
    return { ok: true, service: 'pdf-service' };
  }

  @MessagePattern('pdf.generate')
  generate(@Payload() payload: unknown) {
    return this.pdf.generate(payload);
  }
}
