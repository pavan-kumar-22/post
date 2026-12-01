import { ShiprocketClient } from './shiprocket.client.js';

const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status });

describe('ShiprocketClient', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const logins = () =>
    fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/login'))
      .length;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('SHIPROCKET_MODE', 'live');
    vi.stubEnv('SHIPROCKET_EMAIL', 'api@example.com');
    vi.stubEnv('SHIPROCKET_PASSWORD', 'secret');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(['test', '', 'LIVE'])(
    'sends nothing to Shiprocket when the mode is "%s"',
    async (mode) => {
      vi.stubEnv('SHIPROCKET_MODE', mode);

      await new ShiprocketClient().post('/orders/create/adhoc', {});

      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('signs in once for concurrent and later requests', async () => {
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/auth/login')
        ? reply(200, { token: 't1' })
        : reply(200, {}),
    );
    const client = new ShiprocketClient();

    await Promise.all([client.get('/a'), client.get('/b')]);
    await client.get('/c');

    expect(logins()).toBe(1);
  });

  it('signs in again when the token is refused', async () => {
    fetchMock
      .mockResolvedValueOnce(reply(200, { token: 'old' }))
      .mockResolvedValueOnce(reply(401, {}))
      .mockResolvedValueOnce(reply(200, { token: 'new' }))
      .mockResolvedValueOnce(reply(200, { ok: true }));

    await expect(new ShiprocketClient().get('/a')).resolves.toEqual({
      ok: true,
    });
    expect(logins()).toBe(2);
  });
});
