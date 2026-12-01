import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import type { Request } from 'express';
import { callService } from '../rpc.js';
import { LiveModeGuard } from '../live-mode.guard.js';
import { WHATSAPP_SERVICE } from './whatsapp.constants.js';
import { sendSchema } from './whatsapp.schemas.js';
import type { SendMessage } from './whatsapp.schemas.js';

/** HTTP front door; the work happens in the WhatsApp microservice. */
@Controller('whatsapp')
export class WhatsappController {
  constructor(@Inject(WHATSAPP_SERVICE) private readonly client: ClientProxy) {}

  @Get('mode')
  mode() {
    return this.send('whatsapp.mode', {});
  }

  @Get('messages')
  @UseGuards(LiveModeGuard('WHATSAPP_MODE'))
  messages() {
    return this.send('whatsapp.messages', {});
  }

  @Post('send')
  @UseGuards(LiveModeGuard('WHATSAPP_MODE'))
  sendMessage(@Body({ schema: sendSchema }) body: SendMessage) {
    return this.send('whatsapp.send', body);
  }

  /** Meta calls this once to confirm the webhook address. */
  @Get('webhook')
  @Header('content-type', 'text/plain')
  async verify(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
  ) {
    const reply = (await this.send('whatsapp.verify', {
      mode,
      token,
      challenge,
    })) as { challenge: string };
    return reply.challenge;
  }

  /** Incoming messages and delivery statuses, signed by Meta. */
  @Post('webhook')
  @HttpCode(200)
  webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature?: string,
  ) {
    if (!request.rawBody || !signature) {
      throw new BadRequestException('Missing webhook body or signature');
    }
    return this.send('whatsapp.webhook', {
      rawBody: request.rawBody.toString('base64'),
      signature,
    });
  }

  private send(pattern: string, payload: object) {
    return callService(this.client, pattern, payload);
  }
}
