import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { ShiprocketClient } from '../shiprocket/shiprocket.client.js';
import { shiprocketMode } from '../shiprocket/shiprocket.mode.js';
import type {
  CreateShipment,
  Serviceability,
} from './shipping.schemas.js';

interface Courier {
  courier_company_id: number;
  courier_name: string;
  rate: number;
  etd: string;
}

interface CreatedOrder {
  order_id?: number;
  shipment_id?: number;
  status?: string;
  message?: string;
}

interface Tracking {
  tracking_data?: {
    error?: string;
    track_url?: string;
    shipment_track?: { current_status?: string }[];
    shipment_track_activities?:
      | { date: string; activity: string; location: string }[]
      | null;
  };
}

@Injectable()
export class ShippingService {
  constructor(private readonly shiprocket: ShiprocketClient) {}

  getMode() {
    return { mode: shiprocketMode() };
  }

  async serviceability(query: Serviceability) {
    const params = new URLSearchParams({
      pickup_postcode: query.pickupPostcode,
      delivery_postcode: query.deliveryPostcode,
      weight: String(query.weight),
      cod: query.cod ? '1' : '0',
    });
    const result = await this.shiprocket.get<{
      message?: string;
      data?: { available_courier_companies?: Courier[] };
    }>(`/courier/serviceability/?${params}`);

    const couriers = result.data?.available_courier_companies ?? [];
    return {
      message: couriers.length
        ? undefined
        : (result.message ?? 'No courier serves this route'),
      couriers: couriers.map((courier) => ({
        id: courier.courier_company_id,
        name: courier.courier_name,
        rate: courier.rate,
        estimatedDelivery: courier.etd,
      })),
    };
  }

  async createOrder({ customer, item, parcel, paymentMethod }: CreateShipment) {
    const pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION;
    if (!pickupLocation && shiprocketMode() === 'live') {
      throw new RpcException({
        statusCode: 503,
        message: 'Set SHIPROCKET_PICKUP_LOCATION to create orders',
      });
    }
    const orderId = `ORD-${randomUUID().replaceAll('-', '').slice(0, 20)}`;
    const created = await this.shiprocket.post<CreatedOrder>(
      '/orders/create/adhoc',
      {
        order_id: orderId,
        order_date: indiaTime(new Date()),
        pickup_location: pickupLocation,
        billing_customer_name: customer.name,
        billing_last_name: '',
        billing_address: customer.address,
        billing_city: customer.city,
        billing_pincode: customer.pincode,
        billing_state: customer.state,
        billing_country: 'India',
        billing_email: customer.email,
        billing_phone: customer.phone,
        shipping_is_billing: true,
        order_items: [
          {
            name: item.name,
            sku: item.sku,
            units: item.units,
            selling_price: item.price,
          },
        ],
        payment_method: paymentMethod,
        sub_total: Math.round(item.price * item.units * 100) / 100,
        ...parcel,
      },
    );
    // Some rejections, such as a wrong pickup location, arrive with status 200.
    if (!created.shipment_id) {
      throw new RpcException({
        statusCode: 400,
        message: created.message ?? 'Shiprocket did not create the order',
      });
    }
    return {
      orderId,
      shiprocketOrderId: created.order_id,
      shipmentId: created.shipment_id,
      status: created.status,
    };
  }

  async track(awb: string) {
    const { tracking_data: data } = await this.shiprocket.get<Tracking>(
      `/courier/track/awb/${encodeURIComponent(awb)}`,
    );
    return {
      status: data?.shipment_track?.[0]?.current_status || 'Unknown',
      message: data?.error || undefined,
      trackUrl: data?.track_url || undefined,
      activities: (data?.shipment_track_activities ?? []).map(
        ({ date, activity, location }) => ({ date, activity, location }),
      ),
    };
  }
}

/** Shiprocket expects "YYYY-MM-DD HH:mm" in Indian time. */
function indiaTime(date: Date) {
  return date
    .toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' })
    .slice(0, 16);
}
