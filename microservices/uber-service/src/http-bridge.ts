import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';

// The same file in every service, so each folder can be used on its own.

const MAX_BODY = 5 * 1024 * 1024;
const digest = (value: string) => createHash('sha256').update(value).digest();

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw { statusCode: 413, message: 'Body too large' };
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw { statusCode: 400, message: 'The body must be JSON' };
  }
}

/**
 * Optional HTTP access for applications that do not speak NestJS TCP:
 *   POST /rpc/<message>   with header x-api-key and a JSON body
 *   GET  /health
 * Off unless <PREFIX>_HTTP_PORT is set. It needs SERVICE_API_KEY (24+ chars)
 * and listens on this computer only unless SERVICE_HTTP_HOST says otherwise.
 */
export function startHttpBridge(
  service: string,
  prefix: string,
  tcp: { host: string; port: number },
) {
  const port = Number(process.env[`${prefix}_HTTP_PORT`] || 0);
  if (!port) return;
  const key = process.env.SERVICE_API_KEY ?? '';
  if (key.length < 24) {
    throw new Error(
      'Set SERVICE_API_KEY (at least 24 characters) to open HTTP access',
    );
  }
  const client = ClientProxyFactory.create({
    transport: Transport.TCP,
    options: {
      host: tcp.host === '0.0.0.0' ? '127.0.0.1' : tcp.host,
      port: tcp.port,
    },
  });

  const server = createServer((request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    const handle = async () => {
      if (request.method === 'GET' && request.url === '/health') {
        return reply(200, { ok: true, service });
      }
      const given = String(request.headers['x-api-key'] ?? '');
      if (!timingSafeEqual(digest(given), digest(key))) {
        return reply(401, { message: 'Wrong or missing x-api-key' });
      }
      const pattern = request.url?.match(/^\/rpc\/([a-z]+\.[a-z0-9-]+)$/)?.[1];
      if (request.method !== 'POST' || !pattern) {
        return reply(404, { message: 'Use POST /rpc/<message>' });
      }
      const payload = (await readJson(request)) as object;
      const result = await firstValueFrom(
        client.send<unknown>(pattern, payload).pipe(timeout(30_000)),
      );
      return reply(200, result);
    };
    handle().catch((error: unknown) => {
      const { statusCode, message } = (error ?? {}) as {
        statusCode?: number;
        message?: unknown;
      };
      if (typeof statusCode === 'number') {
        return reply(statusCode, { message });
      }
      if (String(message ?? error).includes('no matching message handler')) {
        return reply(404, { message: 'Unknown message' });
      }
      return reply(502, { message: 'The service could not do that' });
    });
  });
  const host = process.env.SERVICE_HTTP_HOST || '127.0.0.1';
  server.listen(port, host, () =>
    console.log(`${service} HTTP access on http://${host}:${port}`),
  );
}
