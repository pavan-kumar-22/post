import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { generatePdfSchema } from './pdf.schemas.js';
import { PdfService } from './pdf.service.js';

@Controller()
export class PdfController {
  constructor(private readonly pdf: PdfService) {}

  @MessagePattern('pdf.health')
  health() {
    return this.pdf.health();
  }

  @MessagePattern('pdf.generate')
  generate(@Payload() payload: unknown) {
    const parsed = generatePdfSchema.safeParse(payload);
    if (!parsed.success) {
      throw new RpcException({
        statusCode: 400,
        message: parsed.error.issues.map(
          (issue) => `${issue.path.join('.')}: ${issue.message}`,
        ),
      });
    }
    return this.pdf.generate(parsed.data);
  }
}
