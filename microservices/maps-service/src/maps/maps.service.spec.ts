import { GoogleMapsProvider } from '../google/google-maps.provider.js';
import { decodePolyline } from '../google/polyline.js';
import { MapsService } from './maps.service.js';
import { SimulatorProvider } from './simulator.provider.js';

const here = { lat: 12.9716, lng: 77.5946 };

describe('decodePolyline', () => {
  it("decodes the example from Google's format description", () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]);
  });
});

describe('MapsService', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const service = new MapsService(
    new GoogleMapsProvider(),
    new SimulatorProvider(),
  );

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('GOOGLE_MAPS_API_KEY', 'key');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('lists the nearest first in test mode without calling Google', async () => {
    vi.stubEnv('GOOGLE_MAPS_MODE', 'test');

    const places = await service.search('plumber', here);
    const distances = places.map((place) => place.distanceMeters!);

    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('matches live distances to places by index', async () => {
    vi.stubEnv('GOOGLE_MAPS_MODE', 'live');
    const place = (id: string) => ({
      id,
      location: { latitude: 1, longitude: 2 },
    });
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ places: [place('far'), place('near'), place('none')] }),
      )
      // Google returns matrix entries in any order and omits zero indexes.
      .mockResolvedValueOnce(
        Response.json([
          {
            destinationIndex: 1,
            distanceMeters: 10,
            duration: '5s',
            condition: 'ROUTE_EXISTS',
          },
          {
            distanceMeters: 900,
            duration: '60s',
            condition: 'ROUTE_EXISTS',
          },
          { destinationIndex: 2, condition: 'ROUTE_NOT_FOUND' },
        ]),
      );

    const places = await service.search('plumber', here);

    expect(places.map((item) => item.id)).toEqual(['near', 'far', 'none']);
    expect(places[1].distanceMeters).toBe(900);
  });
});
