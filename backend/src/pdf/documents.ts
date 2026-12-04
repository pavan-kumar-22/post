/**
 * What each of this platform's documents shows. The PDF service only draws the
 * blocks; wording, numbering and tax lines are decided here. Money is paise.
 */

export interface Brand {
  appName: string;
}

interface Party {
  name: string;
  phone?: string;
  street?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface Line {
  name: string;
  qty: string;
  ratePaise: number;
  amountPaise: number;
}

const place = (p: Party) =>
  [p.street, p.city, p.state, p.pincode].filter(Boolean).join(', ');

const header = (title: string, company: string, details: string[] = []) => ({
  type: 'header',
  title,
  company,
  details: details.filter(Boolean),
});

const field = (label: string, value: unknown, format?: string) => ({
  label,
  value: value ?? '',
  ...(format && { format }),
});

const items = (lines: Line[]) => ({
  type: 'table',
  columns: [
    { key: 'name', label: 'Item', width: 4 },
    { key: 'qty', label: 'Qty', width: 1.6, align: 'right' },
    { key: 'ratePaise', label: 'Rate', align: 'right', format: 'money' },
    { key: 'amountPaise', label: 'Amount', align: 'right', format: 'money' },
  ],
  rows: lines,
});

const totals = (rows: [string, number, boolean?][]) => ({
  type: 'totals',
  items: rows.map(([label, value, strong]) => ({
    label,
    value,
    format: 'money',
    ...(strong && { strong }),
  })),
});

const page = (filename: string, blocks: object[], paper = 'A4') => ({
  filename,
  paper,
  blocks,
  footer: {
    text: 'This is a computer generated document.',
    pageNumbers: paper === 'A4',
  },
});

export function orderInvoice(
  brand: Brand,
  order: {
    number: string;
    date: string;
    status: string;
    customer: Party;
    lines: (Line & { shop: string })[];
    taxPaise: number;
    deliveryPaise: number;
    totalPaise: number;
  },
) {
  return page(`invoice-${order.number}`, [
    header('TAX INVOICE', brand.appName),
    {
      type: 'fields',
      columns: 2,
      items: [
        field('Order no', order.number),
        field('Date', order.date, 'date'),
        field('Billed to', `${order.customer.name} ${order.customer.phone}`),
        field('Status', order.status),
        field('Address', place(order.customer)),
      ],
    },
    items(
      order.lines.map((line) => ({
        ...line,
        name: `${line.name}\nSold by ${line.shop}`,
      })),
    ),
    totals([
      ['Items (incl. GST)', order.totalPaise - order.deliveryPaise],
      ['Delivery', order.deliveryPaise],
      ['Total', order.totalPaise, true],
      ['GST included above', order.taxPaise],
    ]),
  ]);
}

export function counterReceipt(bill: {
  number: string;
  date: string;
  paymentMode: string;
  shop: Party;
  customer: Party;
  lines: Line[];
  taxPaise: number;
  totalPaise: number;
}) {
  return page(
    `receipt-${bill.number}`,
    [
      header('RECEIPT', bill.shop.name, [
        place(bill.shop),
        bill.shop.phone ? `Ph: ${bill.shop.phone}` : '',
      ]),
      {
        type: 'fields',
        columns: 1,
        items: [
          field('Bill', bill.number),
          field('Date', bill.date, 'datetime'),
          field('Customer', `${bill.customer.name} ${bill.customer.phone}`),
          field('Paid by', bill.paymentMode),
        ],
      },
      items(bill.lines),
      totals([
        ['Total', bill.totalPaise, true],
        ['GST included above', bill.taxPaise],
      ]),
    ],
    '80mm',
  );
}

/** Printed on a quotation, before there is a signed contract. */
const QUOTE_TERMS = [
  'This quotation is valid for 15 days.',
  'Payment: 10% advance after approval, 60% before the work starts and 30% after completion.',
  'Changes in size, material or work after approval are priced and approved separately.',
];

export function serviceDocument(
  brand: Brand,
  job: {
    kind: 'QUOTE' | 'CONTRACT';
    number: string;
    date: string;
    category: string;
    customer: Party;
    lines: Line[];
    subtotalPaise: number;
    gstPaise: number;
    totalPaise: number;
    paidPaise: number;
    terms: string[];
    signedAt?: string;
  },
) {
  const contract = job.kind === 'CONTRACT';
  return page(`${job.kind.toLowerCase()}-${job.number}`, [
    header(contract ? 'SERVICE CONTRACT' : 'QUOTATION', brand.appName, [
      `${job.category} service`,
    ]),
    {
      type: 'fields',
      columns: 2,
      items: [
        field('Number', job.number),
        field('Date', job.date, 'date'),
        field('Customer', `${job.customer.name} ${job.customer.phone}`),
        field('Site', place(job.customer)),
      ],
    },
    items(job.lines),
    totals([
      ['Subtotal', job.subtotalPaise],
      ['GST', job.gstPaise],
      ['Total', job.totalPaise, true],
      ['Paid', job.paidPaise],
      ['Balance', Math.max(0, job.totalPaise - job.paidPaise)],
    ]),
    {
      type: 'text',
      title: contract ? 'Terms' : 'Payment terms and conditions',
      lines: (job.terms.length ? job.terms : QUOTE_TERMS).map(
        (term, i) => `${i + 1}. ${term}`,
      ),
    },
    ...(contract
      ? [
          {
            type: 'signature',
            label: `Customer: ${job.customer.name}`,
            signedNote: `Signed with a one-time code on ${job.signedAt}`,
          },
        ]
      : []),
  ]);
}

export function paymentReceipt(
  brand: Brand,
  r: {
    number: string;
    date: string;
    requestNo: string;
    customer: Party;
    purpose: string;
    method: string;
    reference: string;
    receivedPaise: number;
    paidTillNowPaise: number;
    contractPaise: number;
  },
) {
  return page(`receipt-${r.number}`, [
    header('PAYMENT RECEIPT', brand.appName),
    {
      type: 'fields',
      columns: 2,
      items: [
        field('Receipt no', r.number),
        field('Date', r.date, 'date'),
        field('Received from', `${r.customer.name} ${r.customer.phone}`),
        field('Request', r.requestNo),
        field('Payment for', r.purpose),
        field(
          'Paid by',
          `${r.method}${r.reference ? ` · ${r.reference}` : ''}`,
        ),
      ],
    },
    totals([
      ['Amount received', r.receivedPaise, true],
      ['Contract value', r.contractPaise],
      ['Received so far', r.paidTillNowPaise],
      ['Balance', Math.max(0, r.contractPaise - r.paidTillNowPaise)],
    ]),
  ]);
}

export function settlementStatement(
  brand: Brand,
  settlement: {
    number: string;
    date: string;
    partyName: string;
    partyType: string;
    status: string;
    payoutRef: string;
    grossPaise: number;
    commissionPaise: number;
    refundsPaise: number;
    netPaise: number;
  },
) {
  return page(`settlement-${settlement.number}`, [
    header('SETTLEMENT STATEMENT', brand.appName),
    {
      type: 'fields',
      columns: 2,
      items: [
        field('Statement no', settlement.number),
        field('Date', settlement.date, 'date'),
        field(
          'Partner',
          `${settlement.partyName} (${settlement.partyType.toLowerCase()})`,
        ),
        field('Status', settlement.status),
        field('Payment reference', settlement.payoutRef || 'Not paid yet'),
      ],
    },
    totals([
      ['Sales', settlement.grossPaise],
      ['Less commission', -settlement.commissionPaise],
      ['Less returns', -settlement.refundsPaise],
      ['Payable', settlement.netPaise, true],
    ]),
  ]);
}
