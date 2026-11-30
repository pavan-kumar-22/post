import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { cert, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import type { Messaging } from 'firebase-admin/messaging';
import type { SendNotification } from './notifications.schemas.js';

const BAD_TOKEN_CODES = [
  'messaging/invalid-argument',
  'messaging/invalid-registration-token',
  'messaging/registration-token-not-registered',
];

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  private messaging: Messaging;

  onModuleInit() {
    const projectId = process.env.FB_PROJECT_ID;
    const clientEmail = process.env.FB_CLIENT_EMAIL;
    const privateKey = process.env.FB_PRIVATE_KEY?.replace(/\\n/g, '\n');
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error(
        'Set FB_PROJECT_ID, FB_CLIENT_EMAIL and FB_PRIVATE_KEY',
      );
    }
    const app = initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
    this.messaging = getMessaging(app);
  }

  async send({ token, type, title, body }: SendNotification) {
    try {
      // Data-only, so the web app decides how to show it and shows it once.
      const messageId = await this.messaging.send({
        token,
        data: { type, title, body },
        webpush: { headers: { Urgency: 'high' } },
      });
      return { messageId };
    } catch (error) {
      const { code, message } = error as { code?: string; message?: string };
      this.logger.error(`FCM send failed: ${code} ${message}`);
      if (code && BAD_TOKEN_CODES.includes(code)) {
        throw new RpcException({
          statusCode: 400,
          message: 'The device token is invalid or no longer registered',
        });
      }
      throw new RpcException({
        statusCode: 502,
        message: 'Firebase could not send the notification',
      });
    }
  }
}
