import { Module } from '@nestjs/common';
import { UberClient } from '../uber/uber.client.js';
import { DeliveryController } from './delivery.controller.js';
import { DeliveryService } from './delivery.service.js';

@Module({
  controllers: [DeliveryController],
  providers: [DeliveryService, UberClient],
})
export class DeliveryModule {}
