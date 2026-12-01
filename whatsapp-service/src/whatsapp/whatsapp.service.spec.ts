import { createHmac } from "node:crypto";
import { CloudApiClient } from "./cloud-api.client.js";
import { MessageStore } from "./message.store.js";
import { WhatsappService } from "./whatsapp.service.js";

const text = { type: "text" as const, to: "+919999999999", body: "Hi" };

describe("WhatsappService", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let service: WhatsappService;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("WHATSAPP_APP_SECRET", "secret");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token");
    service = new WhatsappService(new CloudApiClient(), new MessageStore());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends nothing to Meta in test mode", async () => {
    vi.stubEnv("WHATSAPP_MODE", "test");

    await service.send(text);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(service.messages()).toHaveLength(2);
  });

  it("records webhooks once and never moves a status backwards", async () => {
    vi.stubEnv("WHATSAPP_MODE", "live");
    fetchMock.mockResolvedValue(Response.json({ messages: [{ id: "m1" }] }));
    await service.send(text);

    const body = Buffer.from(
      JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [
                    { id: "in1", from: "91", timestamp: "1", type: "image" },
                  ],
                  statuses: [
                    { id: "m1", status: "read" },
                    { id: "m1", status: "delivered" },
                  ],
                },
              },
            ],
          },
        ],
      }),
    );
    const hash = createHmac("sha256", "secret").update(body).digest("hex");
    service.webhook(body, `sha256=${hash}`);
    service.webhook(body, `sha256=${hash}`);

    expect(service.messages().map((m) => [m.id, m.status])).toEqual([
      ["in1", "received"],
      ["m1", "read"],
    ]);
    expect(() => service.webhook(body, "sha256=bad")).toThrow();
  });
});
