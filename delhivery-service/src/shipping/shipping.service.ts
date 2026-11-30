import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { DelhiveryClient } from '../delhivery/delhivery.client.js';
import { delhiveryMode } from '../delhivery/delhivery.mode.js';
import type { CreateShipment, Serviceability } from './shipping.schemas.js';

const SERVICES = [
  { id: 'S', name: 'Delhivery Surface' },
  { id: 'E', name: 'Delhivery Express' },
];

interface CreateReply {
  success?: boolean;
  rmk?: string;
  packages?: {
    status?: string;
    waybill?: string;
    remarks?: string | string[];
  }[];
}

interface TrackReply {
  Error?: string;
  ShipmentData?: {
    Shipment: {
      Status?: { Status?: string };
      Scans?: {
        ScanDetail: {
          ScanDateTime: string;
          Scan: string;
          ScannedLocation: string;
        };
      }[];
    };
  }[];
}

/** Same messages and reply shapes as the Shiprocket service. */
@Injectable()
export class ShippingService {
  constructor(private readonly delhivery: DelhiveryClient) {}

  getMode() {
    return { mode: delhiveryMode() };
  }

  async serviceability(query: Serviceability) {
    const { delivery_codes } = await this.delhivery.get<{
      delivery_codes?: { postal_code: { cod?: string } }[];
    }>(`/c/api/pin-codes/json/?filter_codes=${query.deliveryPostcode}`);

    const area = delivery_codes?.[0]?.postal_code;
    if (!area) {
      return {
        message: 'Delhivery does not deliver to this pincode',
        couriers: [],
      };
    }
    if (query.cod && area.cod !== 'Y') {
      return {
        message: 'Cash on delivery is not available for this pincode',
        couriers: [],
      };
    }
    const couriers = await Promise.all(
      SERVICES.map(async (service) => ({
        ...service,
        rate: await this.rate(service.id, query),
      })),
    );
    return { couriers };
  }

  async createOrder({ customer, item, parcel, paymentMethod }: CreateShipment) {
    const configured = process.env.DELHIVERY_PICKUP_LOCATION;
    if (!configured && delhiveryMode() !== 'test') {
      throw new RpcException({
        statusCode: 503,
        message: 'Set DELHIVERY_PICKUP_LOCATION to create orders',
      });
    }
    const orderId = `ORD-${randomUUID().replaceAll('-', '').slice(0, 20)}`;
    const total = Math.round(item.price * item.units * 100) / 100;
    const reply = await this.delhivery.postData<CreateReply>(
      '/api/cmu/create.json',
      {
        shipments: [
          {
            order: orderId,
            name: customer.name,
            add: customer.address,
            pin: customer.pincode,
            city: customer.city,
            state: customer.state,
            country: 'India',
            phone: customer.phone,
            payment_mode: paymentMethod,
            cod_amount: paymentMethod === 'COD' ? total : 0,
            total_amount: total,
            products_desc: item.name,
            quantity: item.units,
            // Delhivery takes grams; the form collects kilograms.
            weight: Math.round(parcel.weight * 1000),
            shipment_length: parcel.length,
            shipment_width: parcel.breadth,
            shipment_height: parcel.height,
          },
        ],
        pickup_location: { name: configured ?? 'test' },
      },
    );

    const created = reply.packages?.[0];
    if (!created?.waybill || created.status !== 'Success') {
      const remarks = [created?.remarks].flat().filter(Boolean).join(', ');
      throw new RpcException({
        statusCode: 400,
        message: remarks || reply.rmk || 'Delhivery did not create the order',
      });
    }
    return {
      orderId,
      shipmentId: created.waybill,
      awb: created.waybill,
      status: 'Created',
    };
  }

  async track(awb: string) {
    const reply = await this.delhivery.get<TrackReply>(
      `/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`,
    );
    const shipment = reply.ShipmentData?.[0]?.Shipment;
    if (!shipment) {
      throw new RpcException({
        statusCode: 404,
        message: reply.Error ?? 'Shipment not found',
      });
    }
    return {
      status: shipment.Status?.Status ?? 'Unknown',
      // Newest first, like the Shiprocket service.
      activities: (shipment.Scans ?? [])
        .map(({ ScanDetail: scan }) => ({
          date: scan.ScanDateTime,
          activity: scan.Scan,
          location: scan.ScannedLocation,
        }))
        .sort((a, b) => b.date.localeCompare(a.date)),
    };
  }

  /** A price estimate; the courier list still works if Delhivery gives none. */
  private async rate(service: string, query: Serviceability) {
    const params = new URLSearchParams({
      md: service,
      cgm: String(Math.round(query.weight * 1000)),
      ss: 'Delivered',
      o_pin: query.pickupPostcode,
      d_pin: query.deliveryPostcode,
    });
    try {
      const [charge] = await this.delhivery.get<{ total_amount?: number }[]>(
        `/api/kinko/v1/invoice/charges/.json?${params}`,
      );
      return charge?.total_amount;
    } catch {
      return undefined;
    }
  }
}
