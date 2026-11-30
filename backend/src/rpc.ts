import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { catchError, firstValueFrom, throwError, timeout } from 'rxjs';

/** Calls a microservice and turns its errors into HTTP errors. */
export function callService(
  client: ClientProxy,
  pattern: string,
  payload: object,
) {
  return firstValueFrom(
    client.send<object>(pattern, payload).pipe(
      timeout(30_000),
      catchError((error: unknown) => throwError(() => toHttpException(error))),
    ),
  );
}

function toHttpException(error: unknown) {
  const { statusCode, message } = (error ?? {}) as {
    statusCode?: unknown;
    message?: string | string[];
  };
  if (typeof statusCode === 'number') {
    return new HttpException({ statusCode, message }, statusCode);
  }
  // Connection refused, timeout or an unexpected failure in the service.
  return new ServiceUnavailableException('Service is unavailable');
}
