export interface ImageType {
  contentType: string;
  extension: string;
}

/**
 * Identifies an image from its first bytes, because the file name and the type
 * sent by the browser can claim anything. SVG is left out: it can run scripts.
 */
export function detectImageType(file: Buffer): ImageType | undefined {
  const startsWith = (signature: string, offset = 0) =>
    file
      .subarray(offset, offset + signature.length / 2)
      .equals(Buffer.from(signature, 'hex'));

  if (startsWith('ffd8ff')) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (startsWith('89504e470d0a1a0a')) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (startsWith('474946383761') || startsWith('474946383961')) {
    return { contentType: 'image/gif', extension: 'gif' };
  }
  // "RIFF....WEBP"
  if (startsWith('52494646') && startsWith('57454250', 8)) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return undefined;
}
