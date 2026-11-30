import { DelhiveryClient } from '../delhivery/delhivery.client.js';
import { ShippingService } from './shipping.service.js';

const query = {
  pickupPostcode: '520001',
  deliveryPostcode: '520002',
  weight: 1,
  cod: false,
};

describe('Delhivery shipping', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const service = new ShippingService(new DelhiveryClient());

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('DELHIVERY_TOKEN', 'token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(['test', '', 'LIVE'])(
    'sends nothing to Delhivery when the mode is "%s"',
    async (mode) => {
      vi.stubEnv('DELHIVERY_MODE', mode);

      const result = await service.serviceability(query);

      expect(result.couriers).toHaveLength(2);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['staging', 'https://staging-express.delhivery.com/'],
    ['live', 'https://track.delhivery.com/'],
  ])('uses the %s server', async (mode, base) => {
    vi.stubEnv('DELHIVERY_MODE', mode);
    fetchMock.mockResolvedValue(Response.json({ delivery_codes: [] }));

    await service.serviceability(query);

    expect(String(fetchMock.mock.calls[0][0]).startsWith(base)).toBe(true);
  });
});
