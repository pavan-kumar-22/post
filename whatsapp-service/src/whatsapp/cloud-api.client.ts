import { Injectable, Logger } from "@nestjs/common";
import { RpcException } from "@nestjs/microservices";

const HINTS: Record<number, string> = {
  190: "The access token is invalid or has expired",
  131047:
    "More than 24 hours since this person last messaged you: send a template instead",
  132001: "This template does not exist or is not approved in this language",
};

/** The WhatsApp Cloud API's message endpoint. */
@Injectable()
export class CloudApiClient {
  private readonly logger = new Logger(CloudApiClient.name);

  /** Returns Meta's message ID. */
  async send(message: object) {
    const phoneId = this.setting("WHATSAPP_PHONE_NUMBER_ID");
    const token = this.setting("WHATSAPP_ACCESS_TOKEN");
    const version = process.env.WHATSAPP_API_VERSION || "v27.0";

    let response: Response;
    try {
      response = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(phoneId)}/messages`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(message),
          signal: AbortSignal.timeout(12_000),
        },
      );
    } catch (error) {
      this.logger.error(`WhatsApp request failed: ${String(error)}`);
      throw new RpcException({
        statusCode: 502,
        message: "Could not reach WhatsApp",
      });
    }

    const data = (await response.json().catch(() => null)) as {
      messages?: { id: string }[];
      error?: {
        code?: number;
        message?: string;
        error_data?: { details?: string };
      };
    } | null;
    const id = data?.messages?.[0]?.id;
    if (response.ok && id) return id;

    const error = data?.error;
    this.logger.error(
      `WhatsApp answered ${response.status}: ${JSON.stringify(error)}`,
    );
    throw new RpcException({
      // A bad token is our configuration; other 4xx are about this message.
      statusCode: error?.code !== 190 && response.status < 500 ? 400 : 502,
      message:
        HINTS[error?.code ?? 0] ??
        error?.error_data?.details ??
        error?.message ??
        "WhatsApp could not send the message",
    });
  }

  private setting(name: string) {
    const value = process.env[name];
    if (!value) {
      throw new RpcException({
        statusCode: 503,
        message: `WhatsApp is not configured: set ${name}`,
      });
    }
    return value;
  }
}
