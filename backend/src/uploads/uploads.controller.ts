import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { SignedInOrAdminKey } from '../commerce/auth.js';
import { StorageService } from '../integrations/storage/storage.service.js';

const MAX_BYTES = 5 * 1024 * 1024;

@Controller()
export class UploadsController {
  constructor(private readonly storage: StorageService) {}

  @Get('uploads/mode')
  mode() {
    return { mode: this.storage.getMode() };
  }

  @Post('uploads')
  @UseGuards(SignedInOrAdminKey())
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_BYTES, files: 1 } }),
  )
  upload(@UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException('Choose an image to upload');
    return this.storage.upload(file.buffer);
  }

  /**
   * Shows a stored image. Names are random and unguessable, so a link works
   * like a private share link and can be used directly in <img>.
   */
  @Get('files/uploads/:name')
  async file(@Param('name') name: string, @Res() res: Response) {
    const found = await this.storage.locate(name);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (found.url) return res.redirect(found.url);
    res.sendFile(found.path!, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  }
}
