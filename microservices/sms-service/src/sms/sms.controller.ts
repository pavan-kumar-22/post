import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import type { z } from 'zod';
import { messageSchema, otpSchema, verifySchema } from './sms.schemas.js';
import { SmsService } from './sms.service.js';

@Controller()
export class SmsController {
  constructor(private readonly sms: SmsService) {}

  @MessagePattern('sms.mode')
  mode() {
    return { mode: this.sms.getMode() };
  }

  @MessagePattern('sms.send-otp')
  sendOtp(@Payload() payload: unknown) {
    return this.sms.sendOtp(parse(otpSchema, payload).phone);
  }

  @MessagePattern('sms.verify-otp')
  verifyOtp(@Payload() payload: unknown) {
    return this.sms.verifyOtp(parse(verifySchema, payload));
  }

  @MessagePattern('sms.send')
  send(@Payload() payload: unknown) {
    return this.sms.sendMessage(parse(messageSchema, payload));
  }
}

function parse<S extends z.ZodType>(schema: S, payload: unknown): z.infer<S> {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new RpcException({
      statusCode: 400,
      message: result.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`,
      ),
    });
  }
  return result.data;
}
