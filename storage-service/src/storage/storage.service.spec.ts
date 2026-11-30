import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { detectImageType } from './image-type.js';
import { MAX_BYTES, StorageService } from './storage.service.js';

const png = Buffer.from('89504e470d0a1a0a0000000d', 'hex');

describe('detectImageType', () => {
  it('reads the type from the content', () => {
    expect(detectImageType(png)?.extension).toBe('png');
    expect(detectImageType(Buffer.from('<svg></svg>'))).toBeUndefined();
    expect(detectImageType(Buffer.from('<html>'))).toBeUndefined();
  });
});

describe('StorageService in test mode', () => {
  const service = new StorageService();

  beforeEach(() => {
    vi.stubEnv('S3_MODE', 'test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('saves the image locally and returns a preview', async () => {
    const result = await service.upload(png);
    const path = join(import.meta.dirname, '../..', result.key);

    try {
      expect(result.mode).toBe('test');
      expect(result.url).toMatch(/^data:image\/png;base64,/);
      expect(await readFile(path)).toEqual(png);
    } finally {
      await rm(path, { force: true });
    }
  });

  it('rejects files that are not images or are too large', async () => {
    await expect(service.upload(Buffer.from('hello'))).rejects.toThrow();
    await expect(service.upload(Buffer.alloc(MAX_BYTES + 1))).rejects.toThrow();
  });
});
