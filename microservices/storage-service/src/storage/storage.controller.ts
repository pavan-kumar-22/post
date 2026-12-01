import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { StorageService } from './storage.service.js';

@Controller()
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @MessagePattern('storage.mode')
  mode() {
    return { mode: this.storage.getMode() };
  }

  @MessagePattern('storage.upload')
  upload(@Payload() payload: { data?: unknown }) {
    if (typeof payload?.data !== 'string') {
      throw new RpcException({ statusCode: 400, message: 'Missing file' });
    }
    return this.storage.upload(Buffer.from(payload.data, 'base64'));
  }
}
