export interface Point {
  lat: number;
  lng: number;
}

export interface Place extends Point {
  id: string;
  name: string;
  address: string;
  rating?: number;
  phone?: string;
}

export interface Suggestion {
  placeId: string;
  text: string;
}

export interface Distance {
  distanceMeters: number;
  durationSeconds: number;
}

export interface Route extends Distance {
  path: Point[];
}

export type TravelMode = 'DRIVE' | 'TWO_WHEELER' | 'WALK';

/** What the maps service needs from whoever supplies map data. */
export interface MapsProvider {
  autocomplete(input: string, near?: Point): Promise<Suggestion[]>;
  place(placeId: string): Promise<Place>;
  search(query: string, near: Point): Promise<Place[]>;
  geocode(address: string): Promise<Place[]>;
  reverse(point: Point): Promise<Place[]>;
  route(
    origin: Point,
    destination: Point,
    mode: TravelMode,
  ): Promise<Route | undefined>;
  /** One entry per destination, `undefined` where there is no route. */
  distances(
    origin: Point,
    destinations: Point[],
  ): Promise<(Distance | undefined)[]>;
}
