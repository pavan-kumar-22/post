import { randomUUID } from 'node:crypto';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import type { Email } from './email.schemas.js';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  /** Amazon SES is contacted only when this is set to exactly "live". */
  getMode(): 'test' | 'live' {
    return process.env.EMAIL_MODE === 'live' ? 'live' : 'test';
  }

  async send(email: Email) {
    if (this.getMode() === 'test') {
      return { id: `test-${randomUUID()}` };
    }
    const region = process.env.SES_REGION || process.env.AWS_REGION;
    const from = process.env.SES_FROM_EMAIL;
    const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY } = process.env;
    if (!region || !from || !AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY) {
      throw new RpcException({
        statusCode: 503,
        message:
          'SES is not configured: set SES_REGION, SES_FROM_EMAIL, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY',
      });
    }
    // The SDK reads the access keys from the environment itself.
    const ses = new SESv2Client({ region });
    try {
      const { MessageId } = await ses.send(
        new SendEmailCommand({
          FromEmailAddress: from,
          Destination: { ToAddresses: [email.to] },
          Content: {
            Simple: {
              Subject: { Data: email.subject, Charset: 'UTF-8' },
              Body: { Text: { Data: email.text, Charset: 'UTF-8' } },
            },
          },
        }),
      );
      return { id: MessageId };
    } catch (error) {
      const { name, message } = error as Error;
      this.logger.error(`SES send failed: ${name} ${message}`);
      // MessageRejected usually means an unverified address in the SES sandbox.
      const rejected = name === 'MessageRejected';
      throw new RpcException({
        statusCode: rejected ? 400 : 502,
        message: rejected
          ? message
          : 'SES could not send: check the keys, region and sender address',
      });
    } finally {
      ses.destroy();
    }
  }
}
