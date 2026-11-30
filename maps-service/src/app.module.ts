import { Module } from '@nestjs/common';
import { MapsModule } from './maps/maps.module.js';

@Module({ imports: [MapsModule] })
export class AppModule {}
