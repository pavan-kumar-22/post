import { Module } from '@nestjs/common';
import { DelhiveryClient } from '../delhivery/delhivery.client.js';
import { ShippingController } from './shipping.controller.js';
import { ShippingService } from './shipping.service.js';

@Module({
  controllers: [ShippingController],
  providers: [ShippingService, DelhiveryClient],
})
export class ShippingModule {}
