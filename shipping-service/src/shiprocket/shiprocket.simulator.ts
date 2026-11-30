import { randomInt } from 'node:crypto';

/**
 * Made-up replies for test mode, shaped like Shiprocket's. Nothing is sent over
 * the network, so no order is created and no credentials are needed.
 */
export function simulate(path: string): object {
  if (path.startsWith('/courier/serviceability/')) {
    return {
      data: {
        available_courier_companies: [
          {
            courier_company_id: 1,
            courier_name: 'Test Courier Surface',
            rate: 60,
            etd: 'In 5 days (sample)',
          },
          {
            courier_company_id: 2,
            courier_name: 'Test Courier Air',
            rate: 110,
            etd: 'In 2 days (sample)',
          },
        ],
      },
    };
  }
  if (path === '/orders/create/adhoc') {
    return {
      order_id: randomInt(10_000_000, 99_999_999),
      shipment_id: randomInt(10_000_000, 99_999_999),
      status: 'NEW',
    };
  }
  if (path.startsWith('/courier/track/awb/')) {
    return {
      tracking_data: {
        shipment_track: [{ current_status: 'In Transit (sample)' }],
        shipment_track_activities: [
          {
            date: '2026-01-02 10:00:00',
            activity: 'Shipment in transit',
            location: 'Sample hub',
          },
          {
            date: '2026-01-01 15:00:00',
            activity: 'Shipment picked up',
            location: 'Sample pickup point',
          },
        ],
      },
    };
  }
  throw new Error(`Test mode has no reply for ${path}`);
}
