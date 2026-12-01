import { Body, Controller, Get, Inject, Post, UseGuards } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { LiveModeGuard } from '../live-mode.guard.js';
import { callService } from '../rpc.js';
import { EMAIL_SERVICE } from './email.constants.js';
import { emailSchema } from './email.schemas.js';
import type { Email } from './email.schemas.js';

/** HTTP front door; the work happens in the email microservice. */
@Controller('email')
export class EmailController {
  constructor(@Inject(EMAIL_SERVICE) private readonly client: ClientProxy) {}

  @Get('mode')
  mode() {
    return callService(this.client, 'email.mode', {});
  }

  @Post('send')
  @UseGuards(LiveModeGuard('EMAIL_MODE'))
  send(@Body({ schema: emailSchema }) body: Email) {
    return callService(this.client, 'email.send', body);
  }
}
