import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { LiveModeGuard } from '../live-mode.guard.js';
import { callService } from '../rpc.js';
import { SMS_SERVICE } from './sms.constants.js';
import { messageSchema, otpSchema, verifySchema } from './sms.schemas.js';
import type { SendOtp, TemplateMessage, VerifyOtp } from './sms.schemas.js';

/**
 * HTTP front door; the work happens in the SMS microservice. Live mode needs
 * the access key; letting the public request codes also needs rate limiting.
 */
@Controller('sms')
export class SmsController {
  constructor(@Inject(SMS_SERVICE) private readonly client: ClientProxy) {}

  @Get('mode')
  mode() {
    return this.send('sms.mode', {});
  }

  @Post('otp')
  @UseGuards(LiveModeGuard('SMS_MODE'))
  sendOtp(@Body({ schema: otpSchema }) body: SendOtp) {
    return this.send('sms.send-otp', body);
  }

  @Post('otp/verify')
  @HttpCode(200)
  @UseGuards(LiveModeGuard('SMS_MODE'))
  verifyOtp(@Body({ schema: verifySchema }) body: VerifyOtp) {
    return this.send('sms.verify-otp', body);
  }

  @Post('send')
  @UseGuards(LiveModeGuard('SMS_MODE'))
  sendMessage(@Body({ schema: messageSchema }) body: TemplateMessage) {
    return this.send('sms.send', body);
  }

  private send(pattern: string, payload: object) {
    return callService(this.client, pattern, payload);
  }
}
