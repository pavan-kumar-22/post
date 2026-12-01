import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { UBER_SERVICE } from '../delivery/delivery.constants.js';
import { MAPS_SERVICE } from '../maps/maps.constants.js';
import { PAYMENT_SERVICE } from '../payments/payments.constants.js';
import { callService } from '../rpc.js';
import {
  DELHIVERY_SERVICE,
  SHIPPING_SERVICE,
} from '../shipping/shipping.constants.js';
import { SMS_SERVICE } from '../sms/sms.constants.js';

/** The integration microservices the business modules use. */
@Injectable()
export class ProvidersService {
  constructor(
    @Inject(SMS_SERVICE) private readonly sms: ClientProxy,
    @Inject(PAYMENT_SERVICE) private readonly payments: ClientProxy,
    @Inject(MAPS_SERVICE) private readonly maps: ClientProxy,
    @Inject(UBER_SERVICE) private readonly uber: ClientProxy,
    @Inject(SHIPPING_SERVICE) private readonly shiprocket: ClientProxy,
    @Inject(DELHIVERY_SERVICE) private readonly delhivery: ClientProxy,
  ) {}

  sendOtp(phone: string) {
    return this.call<{ sessionId: string; testOtp?: string }>(
      this.sms,
      'sms.send-otp',
      { phone },
    );
  }

  verifyOtp(sessionId: string, otp: string) {
    return this.call(this.sms, 'sms.verify-otp', { sessionId, otp });
  }

  createPayment(payment: {
    amountPaise: number;
    name: string;
    phone: string;
    /** Path on the website the buyer returns to. */
    returnPath: string;
  }) {
    return this.call<{
      orderId: string;
      paymentSessionId: string;
      mode: string;
    }>(this.payments, 'payments.create-for-amount', payment);
  }

  payment(orderId: string) {
    return this.call<{ status: string; amount: string }>(
      this.payments,
      'payments.get-order',
      { orderId },
    );
  }

  async distanceMeters(origin: object, destination: object) {
    const route = await this.call<{ distanceMeters: number }>(
      this.maps,
      'maps.route',
      { origin, destination, mode: 'DRIVE' },
    );
    return route.distanceMeters;
  }

  uberCall<T>(pattern: 'delivery.quote' | 'delivery.create', payload: object) {
    return this.call<T>(this.uber, pattern, payload);
  }

  courier<T>(
    company: 'SHIPROCKET' | 'DELHIVERY',
    pattern: 'shipping.serviceability' | 'shipping.create-order',
    payload: object,
  ) {
    const client = company === 'DELHIVERY' ? this.delhivery : this.shiprocket;
    return this.call<T>(client, pattern, payload);
  }

  private call<T>(client: ClientProxy, pattern: string, payload: object) {
    return callService(client, pattern, payload) as Promise<T>;
  }
}
