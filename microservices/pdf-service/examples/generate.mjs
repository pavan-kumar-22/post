// Any program can make a PDF over HTTP. No NestJS, no shared code.
//
//   PDF_URL=http://127.0.0.1:5011 SERVICE_API_KEY=... node examples/generate.mjs out.pdf
import { writeFile } from 'node:fs/promises';

const url = process.env.PDF_URL ?? 'http://127.0.0.1:5011';

const response = await fetch(`${url}/rpc/pdf.generate`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-api-key': process.env.SERVICE_API_KEY ?? '',
  },
  body: JSON.stringify({
    filename: 'clinic-bill',
    blocks: [
      {
        type: 'header',
        company: 'Sample Clinic (నమూనా క్లినిక్)',
        details: ['Guntur'],
        title: 'BILL',
      },
      {
        type: 'table',
        columns: [
          { key: 'service', label: 'Service' },
          { key: 'fee', label: 'Fee', align: 'right', format: 'money' },
        ],
        rows: [
          { service: 'Consultation', fee: 50000 },
          { service: 'రక్త పరీక్ష (Blood test)', fee: 35000 },
        ],
      },
      {
        type: 'totals',
        items: [
          { label: 'Total', value: 85000, format: 'money', strong: true },
        ],
      },
    ],
  }),
});
const result = await response.json();
if (!response.ok) throw new Error(JSON.stringify(result));
const target = process.argv[2] ?? result.filename;
await writeFile(target, Buffer.from(result.base64, 'base64'));
console.log(`Wrote ${target} (${result.pages} page, ${result.size} bytes)`);
