import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { RpcException } from "@nestjs/microservices";
import { CloudApiClient } from "./cloud-api.client.js";
import { MessageStore } from "./message.store.js";
import type { SendMessage } from "./whatsapp.schemas.js";

interface WebhookBody {
  entry?: {
    changes?: {
      value?: {
        messages?: {
          id: string;
          from?: string;
          from_user_id?: string;
          timestamp: string;
          type: string;
          text?: { body: string };
        }[];
        statuses?: { id: string; status: string }[];
      };
    }[];
  }[];
}

/** The request body Meta expects for each kind of message. */
function toCloudMessage(message: SendMessage) {
  const base = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: message.to,
    type: message.type,
  };
  if (message.type === "text") {
    return { ...base, text: { body: message.body } };
  }
  if (message.type === "image") {
    return { ...base, image: { link: message.link, caption: message.caption } };
  }
  return {
    ...base,
    template: {
      name: message.template,
      language: { code: message.language },
      ...(message.parameters.length > 0 && {
        components: [
          {
            type: "body",
            parameters: message.parameters.map((text) => ({
              type: "text",
              text,
            })),
          },
        ],
      }),
    },
  };
}

const summary = (message: SendMessage) =>
  message.type === "text"
    ? message.body
    : message.type === "image"
      ? `Image: ${message.caption ?? message.link}`
      : `Template: ${message.template}`;

@Injectable()
export class WhatsappService {
  constructor(
    private readonly cloud: CloudApiClient,
    private readonly store: MessageStore,
  ) {}

  /** Meta is contacted only when this is set to exactly "live". */
  getMode(): "test" | "live" {
    return process.env.WHATSAPP_MODE === "live" ? "live" : "test";
  }

  messages() {
    return this.store.list();
  }

  async send(message: SendMessage) {
    const test = this.getMode() === "test";
    const id = test
      ? `wamid.test.${randomUUID()}`
      : await this.cloud.send(toCloudMessage(message));
    // "accepted" is not delivery; webhooks report what happens next.
    const status = test ? "delivered" : "accepted";

    this.store.add({
      id,
      direction: "sent",
      contact: message.to,
      text: summary(message),
      status,
      at: new Date().toISOString(),
    });
    if (test) {
      this.store.add({
        id: `${id}.reply`,
        direction: "received",
        contact: message.to,
        text: "Sample reply (test mode)",
        status: "received",
        at: new Date().toISOString(),
      });
    }
    return { id, status };
  }

  /** Meta's one-time check that the webhook address belongs to us. */
  verify(mode: string, token: string, challenge: string) {
    if (
      mode !== "subscribe" ||
      !same(token, this.secret("WHATSAPP_VERIFY_TOKEN"))
    ) {
      throw new RpcException({
        statusCode: 403,
        message: "Verification failed",
      });
    }
    return { challenge };
  }

  webhook(rawBody: Buffer, signature: string) {
    const expected = createHmac("sha256", this.secret("WHATSAPP_APP_SECRET"))
      .update(rawBody)
      .digest("hex");
    if (!same(signature, `sha256=${expected}`)) {
      throw new RpcException({ statusCode: 401, message: "Invalid signature" });
    }

    const body = JSON.parse(rawBody.toString("utf8")) as WebhookBody;
    const values = (body.entry ?? []).flatMap((entry) =>
      (entry.changes ?? []).flatMap((change) => change.value ?? []),
    );
    for (const value of values) {
      for (const message of value.messages ?? []) {
        this.store.add({
          id: message.id,
          direction: "received",
          // People with a username may have no phone number here.
          contact: message.from ?? message.from_user_id ?? "unknown",
          text: message.text?.body ?? `(${message.type} message)`,
          status: "received",
          at: new Date(Number(message.timestamp) * 1000).toISOString(),
        });
      }
      for (const { id, status } of value.statuses ?? []) {
        this.store.setStatus(id, status);
      }
    }
    return { received: true };
  }

  private secret(name: string) {
    const value = process.env[name];
    if (!value) {
      throw new RpcException({
        statusCode: 503,
        message: `WhatsApp webhooks are not configured: set ${name}`,
      });
    }
    return value;
  }
}

/** Compares secrets without revealing how much of them matched. */
function same(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
