import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { GoogleMapsProvider } from '../google/google-maps.provider.js';
import type { MapsProvider, Point, TravelMode } from './maps.types.js';
import { SimulatorProvider } from './simulator.provider.js';

@Injectable()
export class MapsService {
  constructor(
    private readonly google: GoogleMapsProvider,
    private readonly simulator: SimulatorProvider,
  ) {}

  /** Google is called only when this is set to exactly "live". */
  getMode(): 'test' | 'live' {
    return process.env.GOOGLE_MAPS_MODE === 'live' ? 'live' : 'test';
  }

  get provider(): MapsProvider {
    return this.getMode() === 'live' ? this.google : this.simulator;
  }

  /** Places matching `query`, nearest by road first. */
  async search(query: string, near: Point) {
    const { provider } = this;
    const places = await provider.search(query, near);
    const distances = await provider.distances(near, places);
    return places
      .map((place, index) => ({ ...place, ...distances[index] }))
      .sort(
        (a, b) =>
          (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity),
      );
  }

  async route(origin: Point, destination: Point, mode: TravelMode) {
    const route = await this.provider.route(origin, destination, mode);
    if (!route) {
      throw new RpcException({ statusCode: 404, message: 'No route found' });
    }
    return route;
  }
}
