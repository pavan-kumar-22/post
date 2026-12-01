import { PdfService } from './pdf.service.js';

describe('PdfService', () => {
  const service = new PdfService();

  it('reports health', () => {
    expect(service.health()).toEqual({ ok: true, service: 'pdf-service' });
  });

  it('generates a valid A4 tax invoice PDF', async () => {
    const result = await service.generate({
      type: 'INVOICE',
      documentNo: 'INV-2026-001',
      issuedAt: '2026-12-01',
      brandName: 'Nirman Bazaar',
      customer: { name: 'Ramesh', phone: '+919876543210' },
      lines: [
        {
          title: 'Roofing Screws Box',
          qty: 2,
          unit: 'box',
          ratePaise: 50000,
          taxPaise: 18000,
          totalPaise: 100000,
        },
      ],
      summary: {
        subtotalPaise: 100000,
        deliveryPaise: 4500,
        gstPaise: 18000,
        commissionPaise: 0,
        refundsPaise: 0,
        advancePaidPaise: 0,
        totalPaise: 122500,
      },
    });
    expect(result.filename).toBe('invoice-INV-2026-001.pdf');
    expect(result.contentType).toBe('application/pdf');
    const decoded = Buffer.from(result.base64, 'base64');
    expect(decoded.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('generates a POS receipt PDF', async () => {
    const result = await service.generate({
      type: 'POS_RECEIPT',
      documentNo: 'POS-1001',
      issuedAt: '2026-12-01 10:00',
      brandName: 'Sri Sai Hardware',
      customer: { name: 'Walk-in' },
      lines: [
        {
          title: 'Hinge 4in',
          qty: 3,
          ratePaise: 15000,
          taxPaise: 0,
          totalPaise: 45000,
        },
      ],
      summary: {
        subtotalPaise: 45000,
        deliveryPaise: 0,
        gstPaise: 0,
        commissionPaise: 0,
        refundsPaise: 0,
        advancePaidPaise: 0,
        totalPaise: 45000,
      },
      meta: { paymentMode: 'UPI' },
    });
    expect(Buffer.from(result.base64, 'base64').subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
