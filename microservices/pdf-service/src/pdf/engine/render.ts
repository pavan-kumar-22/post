import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { Block, DocumentInput } from '../pdf.schemas.js';
import { formatValue } from './format.js';
import { drawLines, lineHeight, registerFonts, wrap } from './text.js';
import type { Style } from './text.js';

/** Image sources already fetched and checked. */
export type Images = Map<string, Buffer>;

const MM = 72 / 25.4;
const PAPERS = {
  A4: { width: 595.28, height: 841.89, margin: 40 },
  A5: { width: 419.53, height: 595.28, margin: 28 },
  '80mm': { width: 80 * MM, height: 0, margin: 10 },
  '58mm': { width: 58 * MM, height: 0, margin: 6 },
};
const MUTED = '#6b7280';
const RULE = '#d1d5db';

class Page {
  readonly receipt: boolean;
  readonly margin: number;
  readonly width: number;
  readonly size: number;
  y: number;

  constructor(
    readonly doc: PDFKit.PDFDocument,
    readonly input: DocumentInput,
    private readonly paper: (typeof PAPERS)['A4'],
  ) {
    this.receipt = paper.height === 0;
    this.margin = paper.margin;
    this.width = paper.width - 2 * paper.margin;
    this.size = input.paper === '58mm' ? 7 : this.receipt ? 8 : 9.5;
    this.y = paper.margin;
  }

  private get bottom() {
    const footer = this.input.footer ? lineHeight(this.size) * 2 : 0;
    return this.paper.height - this.margin - footer;
  }

  newPage() {
    if (this.receipt) return;
    this.doc.addPage();
    this.y = this.margin;
  }

  /** Starts a new page unless `height` still fits. Returns true if it did. */
  ensure(height: number) {
    if (this.receipt || this.y + height <= this.bottom) return false;
    if (this.y <= this.margin) return false;
    this.newPage();
    return true;
  }

  /** Writes wrapped text across the given width and moves down. */
  text(
    value: string,
    style: Partial<Style> = {},
    x = this.margin,
    width = this.width,
  ) {
    const full = { size: this.size, ...style };
    for (const line of wrap(this.doc, value, width, full)) {
      this.ensure(lineHeight(full.size));
      this.y += drawLines(this.doc, [line], x, this.y, width, full);
    }
  }

  rule(color = RULE) {
    this.doc
      .moveTo(this.margin, this.y)
      .lineTo(this.margin + this.width, this.y)
      .lineWidth(0.7)
      .strokeColor(color)
      .stroke();
  }

  left(align: 'left' | 'center' | 'right', width: number) {
    if (align === 'right') return this.margin + this.width - width;
    if (align === 'center') return this.margin + (this.width - width) / 2;
    return this.margin;
  }

  show(value: unknown, format?: string) {
    return formatValue(value, format, this.input);
  }
}

type Draw<T extends Block['type']> = (
  page: Page,
  block: Extract<Block, { type: T }>,
  images: Images,
) => void;

const picture = (
  page: Page,
  data: Buffer,
  width: number,
  x: number,
  y: number,
) => {
  const info = (
    page.doc as unknown as {
      openImage(source: Buffer): { width: number; height: number };
    }
  ).openImage(data);
  const height = (width * info.height) / info.width;
  page.doc.image(data, x, y, { width, height });
  return height;
};

const header: Draw<'header'> = (page, block, images) => {
  const color = page.input.theme.color;
  const logo = block.logo ? images.get(block.logo) : undefined;
  const big = page.size * (page.receipt ? 1.4 : 1.8);
  if (page.receipt) {
    if (logo) {
      const width = page.width * 0.4;
      page.y += picture(page, logo, width, page.left('center', width), page.y);
    }
    const centred = { align: 'center' as const };
    if (block.company) {
      page.text(block.company, { ...centred, size: big, weight: 700 });
    }
    for (const detail of block.details) page.text(detail, centred);
    if (block.title) page.text(block.title, { ...centred, weight: 700, color });
  } else {
    const top = page.y;
    const logoWidth = logo ? 56 : 0;
    let logoBottom = top;
    if (logo) logoBottom += picture(page, logo, logoWidth, page.margin, top);
    const x = page.margin + (logo ? logoWidth + 10 : 0);
    const width = page.width * 0.58 - (x - page.margin);
    if (block.company) {
      page.text(block.company, { size: big, weight: 700 }, x, width);
    }
    for (const detail of block.details) {
      page.text(detail, { color: MUTED }, x, width);
    }
    const leftBottom = page.y;
    page.y = top;
    if (block.title) {
      page.text(
        block.title,
        { size: page.size * 1.5, weight: 700, color, align: 'right' },
        page.margin + page.width * 0.6,
        page.width * 0.4,
      );
    }
    page.y = Math.max(page.y, leftBottom, logoBottom);
  }
  page.y += 6;
  page.rule(color);
  page.y += 8;
};

const fields: Draw<'fields'> = (page, block) => {
  const columns = page.receipt ? 1 : block.columns;
  const gap = 12;
  const width = (page.width - gap * (columns - 1)) / columns;
  const label = { size: page.size * 0.85, color: MUTED };
  const text = { size: page.size };
  for (let i = 0; i < block.items.length; i += columns) {
    const cells = block.items.slice(i, i + columns).map((item) => ({
      label: wrap(page.doc, item.label, width, label),
      value: wrap(page.doc, page.show(item.value, item.format), width, text),
    }));
    const height = Math.max(
      ...cells.map(
        (c) =>
          c.label.length * lineHeight(label.size) +
          c.value.length * lineHeight(text.size),
      ),
    );
    page.ensure(height);
    cells.forEach((cell, column) => {
      const x = page.margin + column * (width + gap);
      const used = drawLines(page.doc, cell.label, x, page.y, width, label);
      drawLines(page.doc, cell.value, x, page.y + used, width, text);
    });
    page.y += height + 3;
  }
  page.y += 5;
};

const table: Draw<'table'> = (page, block) => {
  const { columns, rows } = block;
  const cellText = (row: (typeof rows)[number], index: number) =>
    page.show(row[columns[index].key], columns[index].format);

  // A narrow receipt has no room for many columns: stack each row instead.
  if (page.receipt && columns.length > 2) {
    page.rule();
    for (const row of rows) {
      page.y += 3;
      page.text(cellText(row, 0), { weight: 700 });
      const rest = columns
        .slice(1)
        .map((column, i) => `${column.label}: ${cellText(row, i + 1)}`)
        .join('  ');
      page.text(rest, { align: 'right' });
    }
    page.y += 3;
    page.rule();
    page.y += 6;
    return;
  }

  const weights = columns.map((c, i) => c.width ?? (i === 0 ? 3 : 1.5));
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => (w / total) * page.width);
  const pad = 4;
  const drawRow = (values: string[], style: Style, background?: string) => {
    const cells = values.map((value, i) =>
      wrap(page.doc, value, widths[i] - 2 * pad, style),
    );
    const height =
      Math.max(...cells.map((c) => c.length)) * lineHeight(style.size) + 4;
    const moved = page.ensure(height);
    if (moved && !background) drawHeading();
    if (background) {
      page.doc
        .rect(page.margin, page.y, page.width, height)
        .fill(background);
    }
    let x = page.margin;
    cells.forEach((cell, i) => {
      drawLines(page.doc, cell, x + pad, page.y + 2, widths[i] - 2 * pad, {
        ...style,
        align: columns[i].align ?? 'left',
      });
      x += widths[i];
    });
    page.y += height;
    page.rule();
  };
  const drawHeading = () =>
    drawRow(
      columns.map((c) => c.label),
      { size: page.size * 0.9, weight: 700 },
      '#f3f4f6',
    );

  page.ensure(lineHeight(page.size) * 3);
  drawHeading();
  for (const row of rows) {
    drawRow(
      columns.map((_, i) => cellText(row, i)),
      { size: page.size },
    );
  }
  page.y += 8;
};

const totals: Draw<'totals'> = (page, block) => {
  const width = page.receipt ? page.width : page.width * 0.5;
  const x = page.margin + page.width - width;
  for (const item of block.items) {
    const style: Style = {
      size: item.strong ? page.size * 1.15 : page.size,
      weight: item.strong ? 700 : 400,
    };
    const label = wrap(page.doc, item.label, width * 0.55, style);
    const value = wrap(
      page.doc,
      page.show(item.value, item.format),
      width * 0.45,
      style,
    );
    const height =
      Math.max(label.length, value.length) * lineHeight(style.size);
    page.ensure(height);
    drawLines(page.doc, label, x, page.y, width * 0.55, style);
    drawLines(page.doc, value, x + width * 0.55, page.y, width * 0.45, {
      ...style,
      align: 'right',
    });
    page.y += height;
  }
  page.y += 8;
};

const text: Draw<'text'> = (page, block) => {
  const size = block.size ?? page.size;
  if (block.title) page.text(block.title, { size, weight: 700 });
  for (const line of block.lines) {
    page.text(line, { size, align: block.align });
  }
  page.y += 6;
};

const image: Draw<'image'> = (page, block, images) => {
  const data = images.get(block.src)!;
  const width = Math.min(block.width, page.width);
  page.ensure(width * 0.75);
  page.y +=
    picture(page, data, width, page.left(block.align, width), page.y) + 8;
};

const qr: Draw<'qr'> = (page, block) => {
  const { modules } = QRCode.create(block.value, {
    errorCorrectionLevel: 'M',
  });
  const size = Math.min(block.size, page.width);
  page.ensure(size + (block.caption ? lineHeight(page.size) : 0));
  const x = page.left(block.align, size);
  const dot = size / modules.size;
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (modules.get(row, column)) {
        page.doc.rect(x + column * dot, page.y + row * dot, dot, dot);
      }
    }
  }
  page.doc.fill('#000000');
  page.y += size + 3;
  if (block.caption) {
    page.text(block.caption, { align: block.align, color: MUTED });
  }
  page.y += 6;
};

const signature: Draw<'signature'> = (page, block, images) => {
  const width = Math.min(220, page.width);
  page.ensure(80);
  const x = page.margin + page.width - width;
  const data = block.image ? images.get(block.image) : undefined;
  page.y += data ? picture(page, data, width * 0.5, x, page.y) : 28;
  page.doc
    .moveTo(x, page.y)
    .lineTo(x + width, page.y)
    .strokeColor(RULE)
    .stroke();
  page.y += 2;
  page.text(block.label, { color: MUTED }, x, width);
  if (block.signedNote) {
    page.text(block.signedNote, { color: '#15803d', weight: 700 }, x, width);
  }
  page.y += 8;
};

const DRAW: { [T in Block['type']]: Draw<T> } = {
  header,
  fields,
  table,
  totals,
  text,
  image,
  qr,
  signature,
  spacer: (page, block) => {
    page.y += block.height;
  },
  divider: (page) => {
    page.y += 4;
    page.rule();
    page.y += 8;
  },
  pageBreak: (page) => page.newPage(),
};

function draw(input: DocumentInput, images: Images, height: number) {
  const paper = PAPERS[input.paper];
  const doc = new PDFDocument({
    size: [paper.width, height],
    // Positions are managed here, so the library never adds pages itself.
    margin: 0,
    bufferPages: true,
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  registerFonts(doc);
  const page = new Page(doc, input, paper);
  for (const block of input.blocks) {
    (DRAW[block.type] as Draw<Block['type']>)(page, block, images);
  }

  const footer = input.footer;
  if (footer && page.receipt && footer.text) {
    page.text(footer.text, { align: 'center', color: MUTED });
  }
  const end = page.y;
  const { count } = doc.bufferedPageRange();
  if (footer && !page.receipt) {
    for (let i = 0; i < count; i++) {
      doc.switchToPage(i);
      const y = paper.height - paper.margin - lineHeight(page.size);
      const style = { size: page.size * 0.85, color: MUTED };
      if (footer.text) {
        drawLines(doc, [footer.text], page.margin, y, page.width, style);
      }
      if (footer.pageNumbers) {
        drawLines(doc, [`${i + 1} / ${count}`], page.margin, y, page.width, {
          ...style,
          align: 'right',
        });
      }
    }
  }
  doc.end();
  return { done, end, pages: count };
}

export async function renderDocument(input: DocumentInput, images: Images) {
  const paper = PAPERS[input.paper];
  if (paper.height) {
    const result = draw(input, images, paper.height);
    return { buffer: await result.done, pages: result.pages };
  }
  // A receipt is as long as its content: measure first, then draw.
  const measured = draw(input, images, 20_000);
  await measured.done;
  const result = draw(input, images, measured.end + paper.margin);
  return { buffer: await result.done, pages: result.pages };
}
