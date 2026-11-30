import { UberClient } from '../uber/uber.client.js';
import { DeliveryService } from './delivery.service.js';

const stop = {
  name: 'A',
  phone: '+919999999999',
  street: '1 Road',
  city: 'Bengaluru',
  state: 'KA',
  zipCode: '560001',
  country: 'IN',
};
const order = {
  quoteId: 'dqt_12345',
  pickup: stop,
  dropoff: stop,
  item: { name: 'Box', quantity: 1 },
};

describe('Uber Direct delivery', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('UBER_CUSTOMER_ID', 'customer');
    vi.stubEnv('UBER_CLIENT_ID', 'id');
    vi.stubEnv('UBER_CLIENT_SECRET', 'secret');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('simulates a delivery in test mode without calling Uber', async () => {
    vi.stubEnv('UBER_MODE', 'test');
    const service = new DeliveryService(new UberClient());

    const created = await service.create(order);
    const canceled = await service.cancel(created.id);

    expect(created.status).toBe('pending');
    expect(canceled.status).toBe('canceled');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['sandbox', true],
    ['live', false],
  ])('in %s mode asks for the robot courier: %s', async (mode, expected) => {
    vi.stubEnv('UBER_MODE', mode);
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 't' }))
      .mockResolvedValueOnce(
        Response.json({ id: 'del_1', fee: 500, currency: 'usd' }),
      );

    const result = await new DeliveryService(new UberClient()).create(order);
    const sent = String(fetchMock.mock.calls[1][1]?.body);

    expect(sent.includes('robo_courier_specification')).toBe(expected);
    expect(result.amount).toBe(5);
  });
});
