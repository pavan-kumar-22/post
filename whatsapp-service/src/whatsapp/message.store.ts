import { Injectable } from "@nestjs/common";

export interface StoredMessage {
  id: string;
  direction: "sent" | "received";
  /** The other person's number or WhatsApp user ID. */
  contact: string;
  text: string;
  status: string;
  at: string;
}

const LIMIT = 100;

/**
 * The latest messages, kept in memory: they are cleared on restart. Use a
 * database if the history matters.
 */
@Injectable()
export class MessageStore {
  private readonly messages = new Map<string, StoredMessage>();

  list() {
    return [...this.messages.values()].reverse();
  }

  /** Meta repeats webhooks, so a message already stored is left alone. */
  add(message: StoredMessage) {
    if (this.messages.has(message.id)) return;
    this.messages.set(message.id, message);
    if (this.messages.size > LIMIT) {
      this.messages.delete(this.messages.keys().next().value!);
    }
  }

  /** Statuses can arrive out of order; a later stage is never undone. */
  setStatus(id: string, status: string) {
    const message = this.messages.get(id);
    const order = ["accepted", "sent", "delivered", "read"];
    if (!message) return;
    if (
      status === "failed" ||
      order.indexOf(status) > order.indexOf(message.status)
    ) {
      message.status = status;
    }
  }
}
