import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import type { MapsProvider, Place, Point, TravelMode } from './maps.types.js';

// Central Bengaluru.
const HOME: Point = { lat: 12.9716, lng: 77.5946 };
const OFFSETS = [
  [0.012, 0.008],
  [-0.006, 0.019],
  [0.021, -0.014],
  [-0.017, -0.009],
];
const SPEED_KMH: Record<TravelMode, number> = {
  DRIVE: 25,
  TWO_WHEELER: 30,
  WALK: 5,
};

/** Straight-line distance in metres. */
function metres(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.round(Math.hypot(x, y) * 6_371_000);
}

function estimate(a: Point, b: Point, mode: TravelMode) {
  const distanceMeters = metres(a, b);
  return {
    distanceMeters,
    durationSeconds: Math.round(distanceMeters / (SPEED_KMH[mode] / 3.6)),
  };
}

function samples(label: string, near: Point): Place[] {
  return OFFSETS.map(([lat, lng], index) => ({
    id: `sample-${index}`,
    name: `Sample ${label} ${index + 1}`,
    address: `${index + 1} Sample Road (test data)`,
    lat: near.lat + lat,
    lng: near.lng + lng,
    rating: 4.8 - index * 0.3,
    phone: '00000 00000',
  }));
}

/**
 * Test mode: made-up places and straight-line routes. Nothing is sent to
 * Google, so no key or billing is needed.
 */
@Injectable()
export class SimulatorProvider implements MapsProvider {
  async autocomplete(input: string) {
    return samples('address', HOME).map((place, index) => ({
      placeId: place.id,
      text: `${input} - sample result ${index + 1}`,
    }));
  }

  async place(placeId: string) {
    const place = samples('place', HOME).find((item) => item.id === placeId);
    if (!place) {
      throw new RpcException({ statusCode: 404, message: 'Place not found' });
    }
    return place;
  }

  async search(query: string, near: Point) {
    return samples(query, near);
  }

  async geocode(address: string) {
    return [{ id: 'sample-geocode', name: address, address, ...HOME }];
  }

  async reverse(point: Point) {
    const address = 'Sample address near this point (test data)';
    return [{ id: 'sample-reverse', name: address, address, ...point }];
  }

  async route(origin: Point, destination: Point, mode: TravelMode) {
    const corner = { lat: origin.lat, lng: destination.lng };
    return {
      ...estimate(origin, destination, mode),
      path: [origin, corner, destination],
    };
  }

  async distances(origin: Point, destinations: Point[]) {
    return destinations.map((point) => estimate(origin, point, 'DRIVE'));
  }
}
