import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as fontkit from 'fontkit';

/**
 * Text that mixes scripts. No single small font has English, the rupee sign and
 * Telugu, so each stretch of text is drawn with the first font that can.
 * To support another language, add its font files to FONTS.
 */
const FONTS = [
  { key: 'latin', file: '@fontsource/noto-sans/files/noto-sans-latin' },
  { key: 'latin-ext', file: '@fontsource/noto-sans/files/noto-sans-latin-ext' },
  {
    key: 'telugu',
    file: '@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu',
  },
];
const require = createRequire(import.meta.url);

export type Weight = 400 | 700;

interface Face {
  name: string;
  data: Buffer;
  has: (codePoint: number) => boolean;
}

const faces = new Map<Weight, Face[]>();

function facesFor(weight: Weight) {
  let list = faces.get(weight);
  if (!list) {
    list = FONTS.map(({ key, file }) => {
      const data = readFileSync(
        require.resolve(`${file}-${weight}-normal.woff`),
      );
      const font = fontkit.create(data) as fontkit.Font;
      return {
        name: `${key}-${weight}`,
        data,
        has: (codePoint: number) => font.hasGlyphForCodePoint(codePoint),
      };
    });
    faces.set(weight, list);
  }
  return list;
}

export function registerFonts(doc: PDFKit.PDFDocument) {
  for (const weight of [400, 700] as const) {
    for (const face of facesFor(weight)) doc.registerFont(face.name, face.data);
  }
}

interface Run {
  font: string;
  text: string;
}

/** Splits one line into stretches that share a font. */
export function runs(text: string, weight: Weight): Run[] {
  const list = facesFor(weight);
  const result: Run[] = [];
  for (const char of text) {
    const code = char.codePointAt(0)!;
    const current = result.at(-1);
    // Spaces and joiners stay with the text around them.
    const neutral = code === 32 || code === 0x200c || code === 0x200d;
    const face = list.find((f) => f.has(code));
    const keep =
      current &&
      (neutral || list.find((f) => f.name === current.font)!.has(code));
    if (keep) current.text += char;
    else if (face) result.push({ font: face.name, text: char });
    // A character no font has is shown as a question mark, never dropped.
    else if (current) current.text += '?';
    else result.push({ font: list[0].name, text: '?' });
  }
  return result;
}

export interface Style {
  size: number;
  weight?: Weight;
  color?: string;
  align?: 'left' | 'center' | 'right';
}

export const lineHeight = (size: number) => Math.ceil(size * 1.6);

export function widthOf(doc: PDFKit.PDFDocument, text: string, style: Style) {
  return runs(text, style.weight ?? 400).reduce(
    (sum, run) =>
      sum + doc.font(run.font).fontSize(style.size).widthOfString(run.text),
    0,
  );
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Breaks text into lines no wider than `width`. */
export function wrap(
  doc: PDFKit.PDFDocument,
  text: string,
  width: number,
  style: Style,
) {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r/g, '').split('\n')) {
    let current = '';
    for (const word of paragraph.split(/ +/)) {
      const candidate = current ? `${current} ${word}` : word;
      if (widthOf(doc, candidate, style) <= width) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      current = word;
      // A word longer than the line breaks between whole letters.
      while (widthOf(doc, current, style) > width) {
        let head = '';
        for (const { segment } of graphemes.segment(current)) {
          if (head && widthOf(doc, head + segment, style) > width) break;
          head += segment;
        }
        if (head.length === current.length) break;
        lines.push(head);
        current = current.slice(head.length);
      }
    }
    lines.push(current);
  }
  return lines;
}

/** Draws already wrapped lines and returns the height used. */
export function drawLines(
  doc: PDFKit.PDFDocument,
  lines: string[],
  x: number,
  y: number,
  width: number,
  style: Style,
) {
  const height = lineHeight(style.size);
  lines.forEach((text, index) => {
    const used = widthOf(doc, text, style);
    let left = x;
    if (style.align === 'right') left = x + width - used;
    if (style.align === 'center') left = x + (width - used) / 2;
    // One shared baseline, so different fonts line up.
    const baseline = y + index * height + style.size * 1.15;
    for (const run of runs(text, style.weight ?? 400)) {
      doc
        .font(run.font)
        .fontSize(style.size)
        .fillColor(style.color ?? '#111827')
        .text(run.text, left, baseline, {
          lineBreak: false,
          baseline: 'alphabetic',
        });
      left += doc.widthOfString(run.text);
    }
  });
  return lines.length * height;
}
