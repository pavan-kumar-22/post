import './env.js';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ObserveInstrument } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
    // Webhook signatures are computed over the exact bytes received.
    rawBody: true,
  });
  const allowed = process.env.CORS_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  // Behind a proxy (Nginx, a load balancer) the real visitor address is used.
  if (process.env.TRUST_PROXY) {
    app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  }
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowed?.length) {
        return callback(null, allowed.includes(origin));
      }
      const local =
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        origin === 'capacitor://localhost' ||
        origin === 'ionic://localhost';
      return callback(null, local);
    },
    credentials: true,
    allowedHeaders: [
      'content-type',
      'authorization',
      'x-admin-key',
      'idempotency-key',
    ],
  });
  // WhatsApp webhooks can be up to 3 MB.
  app.useBodyParser('json', { limit: '3mb' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
