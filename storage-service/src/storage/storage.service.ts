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
import { RpcException } from '@nestjs/microservices';
import { detectImageType } from './image-type.js';

export const MAX_BYTES = 5 * 1024 * 1024;
const PREVIEW_SECONDS = 60 * 60;
const TEST_FOLDER = join(import.meta.dirname, '../..');

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  /** S3 is used only when this is set to exactly "live". */
  getMode(): 'test' | 'live' {
    return process.env.S3_MODE === 'live' ? 'live' : 'test';
  }

  async upload(file: Buffer) {
    if (file.length === 0 || file.length > MAX_BYTES) {
      throw new RpcException({
        statusCode: 400,
        message: 'The image must be between 1 byte and 5 MB',
      });
    }
    const type = detectImageType(file);
    if (!type) {
      throw new RpcException({
        statusCode: 400,
        message: 'Only JPG, PNG, GIF and WEBP images are allowed',
      });
    }
    // The server names the file, so uploads cannot overwrite each other.
    const key = `uploads/${randomUUID()}.${type.extension}`;
    const url =
      this.getMode() === 'live'
        ? await this.saveToS3(key, file, type.contentType)
        : await this.saveLocally(key, file, type.contentType);

    return { key, url, size: file.length, mode: this.getMode() };
  }

  private async saveLocally(key: string, file: Buffer, contentType: string) {
    const path = join(TEST_FOLDER, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, file);
    // The preview carries the image itself, so no file server is needed.
    return `data:${contentType};base64,${file.toString('base64')}`;
  }

  private async saveToS3(key: string, file: Buffer, contentType: string) {
    const { AWS_REGION, AWS_S3_BUCKET } = process.env;
    const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY } = process.env;
    if (
      !AWS_REGION ||
      !AWS_S3_BUCKET ||
      !AWS_ACCESS_KEY_ID ||
      !AWS_SECRET_ACCESS_KEY
    ) {
      throw new RpcException({
        statusCode: 503,
        message:
          'S3 is not configured: set AWS_REGION, AWS_S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY',
      });
    }
    // The SDK reads the access keys from the environment itself.
    const s3 = new S3Client({ region: AWS_REGION });
    const object = { Bucket: AWS_S3_BUCKET, Key: key };
    try {
      await s3.send(
        new PutObjectCommand({
          ...object,
          Body: file,
          ContentType: contentType,
        }),
      );
      // The bucket stays private; this link opens the image for one hour.
      return await getSignedUrl(s3, new GetObjectCommand(object), {
        expiresIn: PREVIEW_SECONDS,
      });
    } catch (error) {
      this.logger.error(`S3 upload failed: ${String(error)}`);
      throw new RpcException({
        statusCode: 502,
        message: 'S3 upload failed: check the keys, region and bucket',
      });
    } finally {
      s3.destroy();
    }
  }
}
