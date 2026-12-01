import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from './database.service.js';
import { gstIncluded, ownDeliveryFee } from './money.js';
import { ProvidersService } from './providers.service.js';
import type { Address, Checkout, DeliveryMethod } from './schemas.js';

export interface Shop {
  id: string;
  name: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  own_delivery: boolean;
}

export interface CartLine {
  productId: string;
  name: string;
  qty: number;
  unitPaise: number;
  gstBps: number;
  taxPaise: number;
  hsnCode: string;
  weightGrams: number;
}

export interface ShopCart {
  shop: Shop;
  lines: CartLine[];
  subtotalPaise: number;
  taxPaise: number;
}

export interface DeliveryOption {
  method: DeliveryMethod;
  label: string;
  feePaise: number;
  time: string;
}

/** The address shape Uber's service expects. */
export const uberStop = (place: {
  name: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  pincode: string;
}) => ({
  name: place.name,
  phone: place.phone,
  street: place.street,
  city: place.city,
  state: place.state,
  zipCode: place.pincode,
  country: 'IN',
});

/** Prices a cart on the server and finds how each shop can deliver it. */
@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly providers: ProvidersService,
  ) {}

  async options({ items, address }: Checkout) {
    const carts = await this.carts(items);
    return Promise.all(
      carts.map(async (cart) => ({
        shopId: cart.shop.id,
        shopName: cart.shop.name,
        subtotalPaise: cart.subtotalPaise,
        taxPaise: cart.taxPaise,
        items: cart.lines,
        delivery: await this.deliveryOptions(cart, address),
      })),
    );
  }

  /** Groups the cart by shop, with current prices from the database. */
  async carts(items: Checkout['items']): Promise<ShopCart[]> {
    const wanted = new Map<string, number>();
    for (const { productId, qty } of items) {
      wanted.set(productId, (wanted.get(productId) ?? 0) + qty);
    }
    const products = await this.db.query<{
      id: string;
      shop_id: string;
      name: string;
      price_paise: number;
      gst_bps: number;
      hsn_code: string;
      weight_grams: number;
      available: number;
    }>(
      `SELECT p.id, p.shop_id, p.name, p.price_paise, p.gst_bps, p.hsn_code,
              p.weight_grams, st.on_hand - st.reserved AS available
         FROM ~.products p
         JOIN ~.shops s ON s.id = p.shop_id AND s.active
         JOIN ~.stock st ON st.product_id = p.id
        WHERE p.active AND p.id = ANY($1::uuid[])`,
      [[...wanted.keys()]],
    );
    if (products.length !== wanted.size) {
      throw new BadRequestException('A product is no longer available');
    }
    const shops = await this.db.query<Shop>(
      'SELECT * FROM ~.shops WHERE id = ANY($1::uuid[])',
      [[...new Set(products.map((product) => product.shop_id))]],
    );
    return shops.map((shop) => {
      const lines = products
        .filter((product) => product.shop_id === shop.id)
        .map((product) => {
          const qty = wanted.get(product.id)!;
          if (qty > product.available) {
            throw new BadRequestException(
              `Only ${product.available} left of ${product.name}`,
            );
          }
          const lineTotal = qty * product.price_paise;
          return {
            productId: product.id,
            name: product.name,
            qty,
            unitPaise: product.price_paise,
            gstBps: product.gst_bps ?? 0,
            taxPaise: gstIncluded(lineTotal, product.gst_bps ?? 0),
            hsnCode: product.hsn_code ?? '',
            weightGrams: product.weight_grams,
          };
        });
      const taxPaise = lines.reduce((sum, line) => sum + line.taxPaise, 0);
      const paid = lines.reduce(
        (sum, line) => sum + line.qty * line.unitPaise,
        0,
      );
      // Prices include GST, so the subtotal is what remains without it.
      return { shop, lines, subtotalPaise: paid - taxPaise, taxPaise };
    });
  }

  /**
   * Pickup is always offered. A provider that cannot deliver, or is not
   * running, is simply left out.
   */
  async deliveryOptions(
    cart: ShopCart,
    address: Address,
    only?: DeliveryMethod,
  ): Promise<DeliveryOption[]> {
    const finders: Record<
      DeliveryMethod,
      () => Promise<DeliveryOption | undefined>
    > = {
      PICKUP: async () => ({
        method: 'PICKUP',
        label: 'Collect from the shop',
        feePaise: 0,
        time: 'When the shop has packed it',
      }),
      SHOP: () => this.ownDelivery(cart.shop, address),
      UBER: () => this.uber(cart.shop, address),
      DELHIVERY: () => this.courier('DELHIVERY', cart, address),
      SHIPROCKET: () => this.courier('SHIPROCKET', cart, address),
    };
    const methods = only ? [only] : (Object.keys(finders) as DeliveryMethod[]);
    const found = await Promise.all(
      methods.map((method) =>
        finders[method]().catch((error: unknown) => {
          this.logger.warn(`${method} unavailable: ${String(error)}`);
          return undefined;
        }),
      ),
    );
    return found.filter((option) => option !== undefined);
  }

  private async ownDelivery(
    shop: Shop,
    address: Address,
  ): Promise<DeliveryOption | undefined> {
    if (!shop.own_delivery) return undefined;
    const meters = await this.providers.distanceMeters(
      { lat: shop.lat, lng: shop.lng },
      { lat: address.lat, lng: address.lng },
    );
    const feePaise = ownDeliveryFee(meters);
    return feePaise === undefined
      ? undefined
      : {
          method: 'SHOP',
          label: 'Delivered by the shop',
          feePaise,
          time: 'Today',
        };
  }

  private async uber(shop: Shop, address: Address): Promise<DeliveryOption> {
    const quote = await this.providers.uberCall<{
      amount: number;
      currency: string;
      minutes?: number;
    }>('delivery.quote', {
      pickup: uberStop(shop),
      dropoff: uberStop(address),
    });
    if (quote.currency !== 'INR') throw new Error('Quote is not in rupees');
    return {
      method: 'UBER',
      label: 'Uber Direct',
      feePaise: Math.round(quote.amount * 100),
      time: quote.minutes ? `About ${quote.minutes} minutes` : 'Same day',
    };
  }

  private async courier(
    company: 'DELHIVERY' | 'SHIPROCKET',
    cart: ShopCart,
    address: Address,
  ): Promise<DeliveryOption | undefined> {
    const grams = cart.lines.reduce(
      (sum, line) => sum + line.qty * line.weightGrams,
      0,
    );
    const { couriers } = await this.providers.courier<{
      couriers: {
        name: string;
        rate?: number;
        estimatedDelivery?: string;
      }[];
    }>(company, 'shipping.serviceability', {
      pickupPostcode: cart.shop.pincode,
      deliveryPostcode: address.pincode,
      weight: grams / 1000,
      cod: false,
    });
    const [cheapest] = couriers
      .filter((courier) => courier.rate !== undefined)
      .sort((a, b) => a.rate! - b.rate!);
    return cheapest
      ? {
          method: company,
          label: cheapest.name,
          feePaise: Math.round(cheapest.rate! * 100),
          time: cheapest.estimatedDelivery || 'A few days',
        }
      : undefined;
  }
}
