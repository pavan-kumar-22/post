import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, Logger } from '@nestjs/common';
import { ServiceError } from '../service-error.js';
import { detectImageType } from './image-type.js';

export const MAX_BYTES = 5 * 1024 * 1024;
/** backend/, whether running from src or dist. */
const TEST_FOLDER = join(import.meta.dirname, '../../..');
const STORED = /^[0-9a-f-]{36}\.(jpg|png|gif|webp)$/;

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  /** S3 is used only when this is set to exactly "live". */
  getMode(): 'test' | 'live' {
    return process.env.S3_MODE === 'live' ? 'live' : 'test';
  }

  async upload(file: Buffer) {
    if (file.length === 0 || file.length > MAX_BYTES) {
      throw new ServiceError({
        statusCode: 400,
        message: 'The image must be between 1 byte and 5 MB',
      });
    }
    const type = detectImageType(file);
    if (!type) {
      throw new ServiceError({
        statusCode: 400,
        message: 'Only JPG, PNG, GIF and WEBP images are allowed',
      });
    }
    // The server names the file, so uploads cannot overwrite each other.
    const key = `uploads/${randomUUID()}.${type.extension}`;
    if (this.getMode() === 'live') {
      await this.saveToS3(key, file, type.contentType);
    } else {
      await this.saveLocally(key, file);
    }
    // A lasting address: the backend opens the file each time it is asked.
    const url = `/files/${key}`;
    return { key, url, size: file.length, mode: this.getMode() };
  }

  /** Where one stored image can be read from now. */
  async locate(name: string) {
    if (!STORED.test(name)) {
      throw new ServiceError({ statusCode: 404, message: 'File not found' });
    }
    const key = `uploads/${name}`;
    if (this.getMode() === 'test') {
      return { path: join(TEST_FOLDER, key) };
    }
    const { s3, bucket } = this.bucket();
    try {
      // The bucket stays private; this link works for five minutes.
      return {
        url: await getSignedUrl(
          s3,
          new GetObjectCommand({ Bucket: bucket, Key: key }),
          { expiresIn: 300 },
        ),
      };
    } finally {
      s3.destroy();
    }
  }

  private async saveLocally(key: string, file: Buffer) {
    const path = join(TEST_FOLDER, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, file);
  }

  private bucket() {
    const { AWS_REGION, AWS_S3_BUCKET } = process.env;
    const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY } = process.env;
    if (
      !AWS_REGION ||
      !AWS_S3_BUCKET ||
      !AWS_ACCESS_KEY_ID ||
      !AWS_SECRET_ACCESS_KEY
    ) {
      throw new ServiceError({
        statusCode: 503,
        message:
          'S3 is not configured: set AWS_REGION, AWS_S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY',
      });
    }
    // The SDK reads the access keys from the environment itself.
    return { s3: new S3Client({ region: AWS_REGION }), bucket: AWS_S3_BUCKET };
  }

  private async saveToS3(key: string, file: Buffer, contentType: string) {
    const { s3, bucket } = this.bucket();
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file,
          ContentType: contentType,
        }),
      );
    } catch (error) {
      this.logger.error(`S3 upload failed: ${String(error)}`);
      throw new ServiceError({
        statusCode: 502,
        message: 'S3 upload failed: check the keys, region and bucket',
      });
    } finally {
      s3.destroy();
    }
  }
}
