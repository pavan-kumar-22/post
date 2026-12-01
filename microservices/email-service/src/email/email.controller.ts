import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { emailSchema } from './email.schemas.js';
import { EmailService } from './email.service.js';

@Controller()
export class EmailController {
  constructor(private readonly email: EmailService) {}

  @MessagePattern('email.mode')
  mode() {
    return { mode: this.email.getMode() };
  }

  @MessagePattern('email.send')
  send(@Payload() payload: unknown) {
    const result = emailSchema.safeParse(payload);
    if (!result.success) {
      throw new RpcException({
        statusCode: 400,
        message: result.error.issues.map(
          (issue) => `${issue.path.join('.')}: ${issue.message}`,
        ),
      });
    }
    return this.email.send(result.data);
  }
}
