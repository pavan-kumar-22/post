import { randomUUID } from 'node:crypto';
import { RpcException } from '@nestjs/microservices';
import type { UberDelivery } from './uber.types.js';

const STEPS = ['pending', 'pickup', 'pickup_complete', 'dropoff', 'delivered'];
const SECONDS_PER_STEP = 15;

/**
 * Test mode: made-up replies shaped like Uber's, kept in memory. A delivery
 * moves one step forward every 15 seconds. Nothing is sent over the network.
 */
export class UberSimulator {
  private readonly deliveries = new Map<
    string,
    { createdAt: number; canceled: boolean }
  >();

  reply(path: string, body?: object): object {
    if (path === '/delivery_quotes') {
      return {
        id: `dqt_test_${randomUUID()}`,
        fee: 12_000,
        currency: 'inr',
        duration: 35,
        expires: new Date(Date.now() + 15 * 60_000).toISOString(),
      };
    }
    if (path === '/deliveries' && body) {
      const id = `del_test_${randomUUID().replaceAll('-', '')}`;
      this.deliveries.set(id, { createdAt: Date.now(), canceled: false });
      return this.delivery(id);
    }
    const [, , id, action] = path.split('/');
    const found = this.deliveries.get(id);
    if (!found) {
      throw new RpcException({
        statusCode: 404,
        message: 'Delivery not found (test deliveries reset on restart)',
      });
    }
    if (action === 'cancel') {
      if (this.delivery(id).status === 'delivered') {
        throw new RpcException({
          statusCode: 400,
          message: 'A delivered order cannot be canceled',
        });
      }
      found.canceled = true;
    }
    return this.delivery(id);
  }

  private delivery(id: string): UberDelivery {
    const { createdAt, canceled } = this.deliveries.get(id)!;
    const step = Math.floor(
      (Date.now() - createdAt) / (SECONDS_PER_STEP * 1000),
    );
    return {
      id,
      status: canceled ? 'canceled' : STEPS[Math.min(step, STEPS.length - 1)],
      fee: 12_000,
      currency: 'inr',
      live_mode: false,
    };
  }
}
