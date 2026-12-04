import type { Block } from '../pdf.schemas.js';
import type { Images } from './render.js';

const MAX_BYTES = 2 * 1024 * 1024;

/** Only PNG and JPEG, checked by their first bytes. */
function isPicture(data: Buffer) {
  const start = data.subarray(0, 4).toString('hex');
  return start === '89504e47' || start.startsWith('ffd8ff');
}

async function load(source: string): Promise<Buffer> {
  if (source.startsWith('data:image/')) {
    const comma = source.indexOf(',');
    return Buffer.from(source.slice(comma + 1), 'base64');
  }
  const url = new URL(source);
  // Only listed hosts, so a request cannot make this server fetch anything.
  const allowed = (process.env.PDF_IMAGE_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean);
  if (url.protocol !== 'https:' || !allowed.includes(url.hostname)) {
    throw new Error(`Images from ${url.hostname} are not allowed`);
  }
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Image answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

export async function loadImages(blocks: Block[]): Promise<Images> {
  const sources = blocks.flatMap((block) => {
    if (block.type === 'header') return block.logo ?? [];
    if (block.type === 'image') return block.src;
    if (block.type === 'signature') return block.image ?? [];
    return [];
  });
  const images: Images = new Map();
  for (const source of new Set(sources)) {
    const data = await load(source);
    if (data.length > MAX_BYTES || !isPicture(data)) {
      throw new Error('Images must be PNG or JPEG, at most 2 MB');
    }
    images.set(source, data);
  }
  return images;
}
