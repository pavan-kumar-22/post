import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { MAPS_SERVICE } from './maps.constants.js';
import { MapsController } from './maps.controller.js';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: MAPS_SERVICE,
        useFactory: () => ({
          transport: Transport.TCP,
          options: {
            host: process.env.MAPS_SERVICE_HOST ?? '127.0.0.1',
            port: Number(process.env.MAPS_SERVICE_PORT ?? 4005),
          },
        }),
      },
    ]),
  ],
  controllers: [MapsController],
})
export class MapsModule {}
