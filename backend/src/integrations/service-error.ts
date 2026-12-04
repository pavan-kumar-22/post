import { HttpException } from '@nestjs/common';

/** A failure with the HTTP status the caller should get. */
export class ServiceError extends HttpException {
  constructor(error: { statusCode: number; message: string | string[] }) {
    super(error, error.statusCode);
  }
}
