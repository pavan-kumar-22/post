import { Module } from '@nestjs/common';
import { ShiprocketClient } from '../shiprocket/shiprocket.client.js';
import { ShippingController } from './shipping.controller.js';
import { ShippingService } from './shipping.service.js';

@Module({
  controllers: [ShippingController],
  providers: [ShippingService, ShiprocketClient],
})
export class ShippingModule {}
