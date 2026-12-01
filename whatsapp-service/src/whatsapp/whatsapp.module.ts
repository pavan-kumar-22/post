import { Module } from "@nestjs/common";
import { CloudApiClient } from "./cloud-api.client.js";
import { MessageStore } from "./message.store.js";
import { WhatsappController } from "./whatsapp.controller.js";
import { WhatsappService } from "./whatsapp.service.js";

@Module({
  controllers: [WhatsappController],
  providers: [WhatsappService, CloudApiClient, MessageStore],
})
export class WhatsappModule {}
