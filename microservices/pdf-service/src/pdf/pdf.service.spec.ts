import { runs } from './engine/text.js';
import { fill } from './engine/templates.js';
import { formatValue } from './engine/format.js';
import { PdfService } from './pdf.service.js';

const service = new PdfService();
const place = { locale: 'en-IN', currency: 'INR', timeZone: 'Asia/Kolkata' };

const text = (value: string) => ({
  blocks: [{ type: 'text', lines: [value] }],
});

describe('PDF engine', () => {
  it('picks a font that has each character', () => {
    const parts = runs('Roof రేకులు ₹500', 400);

    expect(parts.map((part) => part.font)).toEqual([
      'latin-400',
      'telugu-400',
      'latin-ext-400',
      'latin-400',
    ]);
    expect(parts.map((part) => part.text).join('')).toBe('Roof రేకులు ₹500');
  });

  it('formats rupees from paise and dates in India time', () => {
    expect(formatValue(4_389_600, 'money', place)).toBe('₹43,896.00');
    expect(formatValue('2026-12-01T20:00:00Z', 'date', place)).toContain('2 ');
  });

  it('fills a saved template, keeping numbers and rows as they are', () => {
    const rows = [{ amount: 100 }];

    expect(
      fill({ a: '{{n}}', b: 'No {{n}}', rows: '{{items}}' }, {
        n: 7,
        items: rows,
      }),
    ).toEqual({ a: 7, b: 'No 7', rows });
    expect(fill('{{constructor.name}}', {})).toBe('');
  });

  it('draws a template from another kind of application', async () => {
    const result = await service.generate({
      template: 'school-fee-receipt',
      data: {
        receiptNo: 'F-12',
        date: '2026-12-01',
        school: { name: 'Sample School', address: 'Guntur' },
        student: { name: 'రవి కుమార్', class: '7' },
        items: [{ head: 'Term fee', amount: 1_200_000 }],
        total: 1_200_000,
        verifyUrl: 'https://example.com/r/12',
      },
    });

    expect(result.filename).toBe('fee-receipt-F-12.pdf');
    expect(
      Buffer.from(result.base64, 'base64').subarray(0, 4).toString(),
    ).toBe('%PDF');
    expect(result.pages).toBe(1);
  });

  it('continues long tables on new pages', async () => {
    const result = await service.generate({
      blocks: [
        {
          type: 'table',
          columns: [{ key: 'name', label: 'Name' }],
          rows: Array.from({ length: 120 }, (_, i) => ({ name: `Row ${i}` })),
        },
      ],
    });

    expect(result.pages).toBeGreaterThan(2);
  });

  it('makes a receipt as long as its content', async () => {
    const short = await service.generate({ ...text('Hi'), paper: '58mm' });
    const long = await service.generate({
      ...text('A long line '.repeat(60)),
      paper: '58mm',
    });

    expect(short.pages).toBe(1);
    expect(long.size).toBeGreaterThan(short.size);
  });

  it('refuses images from hosts that are not listed', async () => {
    await expect(
      service.generate({
        blocks: [{ type: 'image', src: 'https://evil.example/a.png' }],
      }),
    ).rejects.toThrow();
  });

  it('refuses a request without blocks', async () => {
    await expect(service.generate({ blocks: [] })).rejects.toThrow();
    await expect(
      service.generate({ template: '../x', data: {} }),
    ).rejects.toThrow();
  });
});
