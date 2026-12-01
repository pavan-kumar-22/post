import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { FileInterceptor } from '@nestjs/platform-express';
import { SignedInOrAdminKey } from '../commerce/auth.js';
import { callService } from '../rpc.js';
import { STORAGE_SERVICE } from './uploads.constants.js';

const MAX_BYTES = 5 * 1024 * 1024;

/** HTTP front door; the work happens in the storage microservice. */
@Controller('uploads')
export class UploadsController {
  constructor(@Inject(STORAGE_SERVICE) private readonly client: ClientProxy) {}

  @Get('mode')
  mode() {
    return callService(this.client, 'storage.mode', {});
  }

  @Post()
  @UseGuards(SignedInOrAdminKey())
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_BYTES, files: 1 } }),
  )
  upload(@UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException('Choose an image to upload');
    return callService(this.client, 'storage.upload', {
      data: file.buffer.toString('base64'),
    });
  }
}
