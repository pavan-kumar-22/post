import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { CommerceModule } from '../commerce/commerce.module.js';
import { STORAGE_SERVICE } from './uploads.constants.js';
import { UploadsController } from './uploads.controller.js';

@Module({
  imports: [
    CommerceModule,
    ClientsModule.registerAsync([
      {
        name: STORAGE_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.STORAGE_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.STORAGE_SERVICE_PORT ?? 4004),
          },
        }),
      },
    ]),
  ],
  controllers: [UploadsController],
})
export class UploadsModule {}
