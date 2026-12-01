import { SmsService, TEST_OTP } from './sms.service.js';
import { TwoFactorClient } from './two-factor.client.js';

const phone = '+919999999999';

describe('SmsService in test mode', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let service: SmsService;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('SMS_MODE', 'test');
    service = new SmsService(new TwoFactorClient());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('accepts the right code once without contacting 2Factor', async () => {
    const { sessionId } = await service.sendOtp(phone);
    const verify = () => service.verifyOtp({ sessionId, otp: TEST_OTP });

    await expect(verify()).resolves.toEqual({ verified: true });
    await expect(verify()).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('limits resending and wrong guesses', async () => {
    const { sessionId } = await service.sendOtp(phone);
    await expect(service.sendOtp(phone)).rejects.toThrow();

    for (let i = 0; i < 5; i++) {
      await expect(
        service.verifyOtp({ sessionId, otp: '000000' }),
      ).rejects.toThrow();
    }
    await expect(
      service.verifyOtp({ sessionId, otp: TEST_OTP }),
    ).rejects.toThrow();
  });
});
