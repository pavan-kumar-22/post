import { Module } from '@nestjs/common';
import { GoogleMapsProvider } from '../google/google-maps.provider.js';
import { MapsController } from './maps.controller.js';
import { MapsService } from './maps.service.js';
import { SimulatorProvider } from './simulator.provider.js';

@Module({
  controllers: [MapsController],
  providers: [MapsService, GoogleMapsProvider, SimulatorProvider],
})
export class MapsModule {}
