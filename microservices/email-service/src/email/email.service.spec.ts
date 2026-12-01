import { EmailService } from './email.service.js';

const email = { to: 'a@example.com', subject: 'Hi', text: 'Hello' };

describe('EmailService', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends nothing unless the mode is exactly "live"', async () => {
    vi.stubEnv('EMAIL_MODE', 'LIVE');

    const result = await new EmailService().send(email);

    expect(result.id).toMatch(/^test-/);
  });

  it('says what is missing in live mode', async () => {
    vi.stubEnv('EMAIL_MODE', 'live');
    vi.stubEnv('SES_FROM_EMAIL', '');

    await expect(new EmailService().send(email)).rejects.toThrow();
  });
});
