import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { loadImages } from './engine/images.js';
import { renderDocument } from './engine/render.js';
import { fill, loadTemplate } from './engine/templates.js';
import { documentSchema, templateRequest } from './pdf.schemas.js';

const refuse = (message: string | string[]) =>
  new RpcException({ statusCode: 400, message });

/**
 * Draws any document from blocks, or from a saved template and data. It knows
 * nothing about the application that asks: only what is sent is printed.
 */
@Injectable()
export class PdfService {
  async generate(payload: unknown) {
    const input = await this.read(payload);
    const images = await loadImages(input.blocks).catch((error: unknown) => {
      throw refuse((error as Error).message);
    });
    const { buffer, pages } = await renderDocument(input, images);
    const name = (input.filename ?? 'document')
      .replace(/\.pdf$/i, '')
      .replace(/[^A-Za-z0-9_-]+/g, '-');
    return {
      filename: `${name}.pdf`,
      contentType: 'application/pdf',
      pages,
      size: buffer.length,
      base64: buffer.toString('base64'),
    };
  }

  private async read(payload: unknown) {
    let source = payload;
    if (payload && typeof payload === 'object' && 'template' in payload) {
      const request = templateRequest.safeParse(payload);
      if (!request.success) throw refuse('Send "template" and "data"');
      const layout = await loadTemplate(request.data.template).catch(() => {
        throw refuse(`Unknown template ${request.data.template}`);
      });
      source = fill(layout, request.data.data);
    }
    const result = documentSchema.safeParse(source);
    if (!result.success) {
      throw refuse(
        result.error.issues.map(
          (issue) => `${issue.path.join('.')}: ${issue.message}`,
        ),
      );
    }
    return result.data;
  }
}
