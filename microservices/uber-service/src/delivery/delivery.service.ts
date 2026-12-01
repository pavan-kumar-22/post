import { Injectable, Logger } from '@nestjs/common';
import { UberClient } from '../uber/uber.client.js';
import { uberMode } from '../uber/uber.mode.js';
import type { UberDelivery, UberQuote } from '../uber/uber.types.js';
import type { CreateRequest, QuoteRequest, Stop } from './delivery.schemas.js';

/** Uber takes each address as a JSON string. */
const address = ({ street, city, state, zipCode, country }: Stop) =>
  JSON.stringify({
    street_address: [street],
    city,
    state,
    zip_code: zipCode,
    country,
  });

// Fees arrive in hundredths (cents or paise).
const money = (fee: number, currency: string) => ({
  amount: fee / 100,
  currency: currency.toUpperCase(),
});

@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);

  constructor(private readonly uber: UberClient) {}

  getMode() {
    return { mode: uberMode() };
  }

  async quote({ pickup, dropoff }: QuoteRequest) {
    const quote = await this.uber.post<UberQuote>('/delivery_quotes', {
      pickup_address: address(pickup),
      dropoff_address: address(dropoff),
    });
    return {
      quoteId: quote.id,
      ...money(quote.fee, quote.currency),
      minutes: quote.duration,
      expires: quote.expires,
    };
  }

  async create({ quoteId, pickup, dropoff, item }: CreateRequest) {
    const delivery = await this.uber.post<UberDelivery>('/deliveries', {
      quote_id: quoteId,
      // A repeated request for the same quote must not book a second courier.
      idempotency_key: quoteId,
      pickup_address: address(pickup),
      pickup_name: pickup.name,
      pickup_phone_number: pickup.phone,
      dropoff_address: address(dropoff),
      dropoff_name: dropoff.name,
      dropoff_phone_number: dropoff.phone,
      manifest_items: [
        { name: item.name, quantity: item.quantity, size: 'small' },
      ],
      // Uber's simulated courier. Never sent in live mode.
      ...(uberMode() === 'sandbox' && {
        test_specifications: { robo_courier_specification: { mode: 'auto' } },
      }),
    });
    if (uberMode() === 'sandbox' && delivery.live_mode) {
      this.logger.error(
        `Sandbox mode created a LIVE delivery ${delivery.id}: production credentials are set`,
      );
    }
    return this.view(delivery);
  }

  async get(id: string) {
    return this.view(await this.uber.get<UberDelivery>(`/deliveries/${id}`));
  }

  async cancel(id: string) {
    return this.view(
      await this.uber.post<UberDelivery>(`/deliveries/${id}/cancel`),
    );
  }

  private view(delivery: UberDelivery) {
    return {
      id: delivery.id,
      status: delivery.status,
      ...money(delivery.fee, delivery.currency),
      trackingUrl: delivery.tracking_url,
      live: delivery.live_mode === true,
    };
  }
}
