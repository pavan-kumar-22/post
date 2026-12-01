import { Controller } from "@nestjs/common";
import { MessagePattern, Payload, RpcException } from "@nestjs/microservices";
import type { z } from "zod";
import { sendSchema, verifySchema, webhookSchema } from "./whatsapp.schemas.js";
import { WhatsappService } from "./whatsapp.service.js";

@Controller()
export class WhatsappController {
  constructor(private readonly whatsapp: WhatsappService) {}

  @MessagePattern("whatsapp.mode")
  mode() {
    return { mode: this.whatsapp.getMode() };
  }

  @MessagePattern("whatsapp.messages")
  messages() {
    return this.whatsapp.messages();
  }

  @MessagePattern("whatsapp.send")
  send(@Payload() payload: unknown) {
    return this.whatsapp.send(parse(sendSchema, payload));
  }

  @MessagePattern("whatsapp.verify")
  verify(@Payload() payload: unknown) {
    const { mode, token, challenge } = parse(verifySchema, payload);
    return this.whatsapp.verify(mode, token, challenge);
  }

  @MessagePattern("whatsapp.webhook")
  webhook(@Payload() payload: unknown) {
    const { rawBody, signature } = parse(webhookSchema, payload);
    return this.whatsapp.webhook(Buffer.from(rawBody, "base64"), signature);
  }
}

function parse<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new RpcException({
      statusCode: 400,
      message: result.error.issues.map(
        (issue) => `${issue.path.join(".")}: ${issue.message}`,
      ),
    });
  }
  return result.data;
}
