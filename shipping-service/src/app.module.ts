import { Module } from '@nestjs/common';
import { ShippingModule } from './shipping/shipping.module.js';

@Module({ imports: [ShippingModule] })
export class AppModule {}
