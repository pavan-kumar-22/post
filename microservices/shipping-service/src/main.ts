import './env.js';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import type { MicroserviceOptions } from '@nestjs/microservices';
import { AppModule } from './app.module.js';
import { startHttpBridge } from './http-bridge.js';

async function bootstrap() {
  // TCP traffic is unauthenticated: keep this port private.
  const host = process.env.SHIPPING_SERVICE_HOST ?? '127.0.0.1';
  const port = Number(process.env.SHIPPING_SERVICE_PORT ?? 4003);
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AppModule,
    { transport: Transport.TCP, options: { host, port } },
  );
  app.enableShutdownHooks();
  await app.listen();
  startHttpBridge('shipping-service', 'SHIPPING_SERVICE', { host, port });
  console.log(`Shipping service listening on tcp://${host}:${port}`);
}
await bootstrap();
