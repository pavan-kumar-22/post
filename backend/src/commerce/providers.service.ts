import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { amountPaymentSchema } from '../integrations/payments/payments.schemas.js';
import { PaymentsService } from '../integrations/payments/payments.service.js';
import { SmsService } from '../integrations/sms/sms.service.js';

/** Couriers belong to the shop features, which this release does not include. */
const noDelivery = (): never => {
  throw new ServiceUnavailableException('Delivery is not part of this release');
};

/** The outside providers the business modules use. */
@Injectable()
export class ProvidersService {
  constructor(
    private readonly sms: SmsService,
    private readonly payments: PaymentsService,
  ) {}

  sendOtp(phone: string) {
    return this.sms.sendOtp(phone);
  }

  verifyOtp(sessionId: string, otp: string) {
    return this.sms.verifyOtp({ sessionId, otp });
  }

  createPayment(payment: {
    amountPaise: number;
    name: string;
    phone: string;
    /** Path on the website the buyer returns to. */
    returnPath: string;
  }) {
    return this.payments.createForAmount(amountPaymentSchema.parse(payment));
  }

  payment(orderId: string) {
    return this.payments.getOrder(orderId);
  }

  async distanceMeters(_origin: object, _destination: object): Promise<number> {
    return noDelivery();
  }

  async uberCall<T>(_pattern: string, _payload: object): Promise<T> {
    return noDelivery();
  }

  async courier<T>(
    _company: 'SHIPROCKET' | 'DELHIVERY',
    _pattern: string,
    _payload: object,
  ): Promise<T> {
    return noDelivery();
  }
}
