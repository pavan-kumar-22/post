import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { WHATSAPP_SERVICE } from './whatsapp.constants.js';
import { WhatsappController } from './whatsapp.controller.js';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: WHATSAPP_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.WHATSAPP_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.WHATSAPP_SERVICE_PORT ?? 4008),
          },
        }),
      },
    ]),
  ],
  controllers: [WhatsappController],
})
export class WhatsappModule {}
