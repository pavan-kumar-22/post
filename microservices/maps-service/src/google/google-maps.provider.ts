import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import type {
  Distance,
  MapsProvider,
  Place,
  Point,
  Route,
  Suggestion,
  TravelMode,
} from '../maps/maps.types.js';
import { decodePolyline } from './polyline.js';

const PLACES = 'https://places.googleapis.com/v1';
const ROUTES = 'https://routes.googleapis.com';
const GEOCODE = 'https://maps.googleapis.com/maps/api/geocode/json';
// Google bills by the fields requested; rating and phone cost more.
const PLACE_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'rating',
  'nationalPhoneNumber',
];

interface GooglePlace {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location: { latitude: number; longitude: number };
  rating?: number;
  nationalPhoneNumber?: string;
}

interface GeocodeReply {
  status: string;
  error_message?: string;
  results: {
    place_id: string;
    formatted_address: string;
    geometry: { location: Point };
  }[];
}

const latLng = ({ lat, lng }: Point) => ({ latitude: lat, longitude: lng });
const waypoint = (point: Point) => ({ location: { latLng: latLng(point) } });

const toPlace = (place: GooglePlace): Place => ({
  id: place.id,
  name: place.displayName?.text ?? '',
  address: place.formattedAddress ?? '',
  lat: place.location.latitude,
  lng: place.location.longitude,
  rating: place.rating,
  phone: place.nationalPhoneNumber,
});

@Injectable()
export class GoogleMapsProvider implements MapsProvider {
  private readonly logger = new Logger(GoogleMapsProvider.name);

  async autocomplete(input: string, near?: Point): Promise<Suggestion[]> {
    const reply = await this.call<{
      suggestions?: {
        placePrediction?: { placeId: string; text: { text: string } };
      }[];
    }>(
      `${PLACES}/places:autocomplete`,
      'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text',
      {
        input,
        ...(near && {
          locationBias: { circle: { center: latLng(near), radius: 50_000 } },
        }),
      },
    );
    return (reply.suggestions ?? []).flatMap(({ placePrediction }) =>
      placePrediction
        ? [
            {
              placeId: placePrediction.placeId,
              text: placePrediction.text.text,
            },
          ]
        : [],
    );
  }

  async place(placeId: string) {
    const reply = await this.call<GooglePlace>(
      `${PLACES}/places/${encodeURIComponent(placeId)}`,
      'id,displayName,formattedAddress,location',
    );
    return toPlace(reply);
  }

  async search(query: string, near: Point) {
    const reply = await this.call<{ places?: GooglePlace[] }>(
      `${PLACES}/places:searchText`,
      PLACE_FIELDS.map((field) => `places.${field}`).join(','),
      {
        textQuery: query,
        pageSize: 10,
        locationBias: { circle: { center: latLng(near), radius: 10_000 } },
      },
    );
    return (reply.places ?? []).map(toPlace);
  }

  geocode(address: string) {
    return this.geocoding({ address });
  }

  reverse({ lat, lng }: Point) {
    return this.geocoding({ latlng: `${lat},${lng}` });
  }

  async route(
    origin: Point,
    destination: Point,
    mode: TravelMode,
  ): Promise<Route | undefined> {
    const reply = await this.call<{
      routes?: {
        distanceMeters?: number;
        duration: string;
        polyline: { encodedPolyline: string };
      }[];
    }>(
      `${ROUTES}/directions/v2:computeRoutes`,
      'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
      {
        origin: waypoint(origin),
        destination: waypoint(destination),
        travelMode: mode,
      },
    );
    const route = reply.routes?.[0];
    return (
      route && {
        distanceMeters: route.distanceMeters ?? 0,
        durationSeconds: parseInt(route.duration, 10),
        path: decodePolyline(route.polyline.encodedPolyline),
      }
    );
  }

  async distances(origin: Point, destinations: Point[]) {
    if (destinations.length === 0) return [];
    const reply = await this.call<
      {
        destinationIndex?: number;
        distanceMeters?: number;
        duration?: string;
        condition?: string;
      }[]
    >(
      `${ROUTES}/distanceMatrix/v2:computeRouteMatrix`,
      'originIndex,destinationIndex,duration,distanceMeters,condition',
      {
        origins: [{ waypoint: waypoint(origin) }],
        destinations: destinations.map((point) => ({
          waypoint: waypoint(point),
        })),
        travelMode: 'DRIVE',
      },
    );
    const result = new Array<Distance | undefined>(destinations.length);
    for (const entry of reply) {
      if (entry.condition !== 'ROUTE_EXISTS') continue;
      // Zero values are left out of Google's replies.
      result[entry.destinationIndex ?? 0] = {
        distanceMeters: entry.distanceMeters ?? 0,
        durationSeconds: parseInt(entry.duration ?? '0', 10),
      };
    }
    return result;
  }

  private async geocoding(params: Record<string, string>): Promise<Place[]> {
    const query = new URLSearchParams({ ...params, key: this.key() });
    const reply = await this.fetchJson<GeocodeReply>(`${GEOCODE}?${query}`);
    if (!['OK', 'ZERO_RESULTS'].includes(reply.status)) {
      this.fail(`Geocoding ${reply.status}: ${reply.error_message}`);
    }
    return reply.results.slice(0, 5).map((result) => ({
      id: result.place_id,
      name: result.formatted_address,
      address: result.formatted_address,
      ...result.geometry.location,
    }));
  }

  /** A Places or Routes request: POST when there is a body, otherwise GET. */
  private call<T>(url: string, fields: string, body?: object) {
    return this.fetchJson<T>(url, {
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': this.key(),
        'x-goog-fieldmask': fields,
      },
    });
  }

  private key() {
    const key = process.env.GOOGLE_MAPS_API_KEY;
    if (!key) {
      throw new RpcException({
        statusCode: 503,
        message: 'Google Maps is not configured: set GOOGLE_MAPS_API_KEY',
      });
    }
    return key;
  }

  private async fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      this.fail(`Request failed: ${String(error)}`);
    }
    if (!response.ok) {
      this.fail(`Google answered ${response.status}: ${await response.text()}`);
    }
    return (await response.json()) as T;
  }

  /** Logs the detail (never the URL, which can hold the key). */
  private fail(detail: string): never {
    this.logger.error(detail);
    throw new RpcException({
      statusCode: 502,
      message:
        'Google Maps rejected the request: check the key, enabled APIs and billing',
    });
  }
}
