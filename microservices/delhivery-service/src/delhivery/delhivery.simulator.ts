import { randomInt } from 'node:crypto';

/**
 * Made-up replies for test mode, shaped like Delhivery's. Nothing is sent over
 * the network, so no shipment is created and no token is needed.
 */
export function simulate(path: string): unknown {
  if (path.startsWith('/c/api/pin-codes/')) {
    return { delivery_codes: [{ postal_code: { cod: 'Y', pre_paid: 'Y' } }] };
  }
  if (path.startsWith('/api/kinko/')) {
    return [{ total_amount: path.includes('md=E') ? 95 : 55 }];
  }
  if (path === '/api/cmu/create.json') {
    return {
      success: true,
      packages: [
        { status: 'Success', waybill: `TEST${randomInt(1e9, 9e9)}` },
      ],
    };
  }
  if (path.startsWith('/api/v1/packages/')) {
    return {
      ShipmentData: [
        {
          Shipment: {
            Status: { Status: 'In Transit (sample)' },
            Scans: [
              {
                ScanDetail: {
                  ScanDateTime: '2026-01-01T15:00:00',
                  Scan: 'Shipment picked up',
                  ScannedLocation: 'Sample pickup point',
                },
              },
              {
                ScanDetail: {
                  ScanDateTime: '2026-01-02T10:00:00',
                  Scan: 'Shipment in transit',
                  ScannedLocation: 'Sample hub',
                },
              },
            ],
          },
        },
      ],
    };
  }
  throw new Error(`Test mode has no reply for ${path}`);
}
