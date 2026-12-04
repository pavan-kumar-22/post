import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const folder = () =>
  resolve(
    process.env.PDF_TEMPLATE_DIR ||
      join(import.meta.dirname, '../../../../templates'),
  );

const lookUp = (data: unknown, path: string) =>
  path.split('.').reduce<unknown>((value, key) => {
    if (value && typeof value === 'object' && Object.hasOwn(value, key)) {
      return (value as Record<string, unknown>)[key];
    }
    return undefined;
  }, data);

/**
 * Fills "{{path}}" places. A text that is only a placeholder takes the value as
 * it is, so numbers stay numbers and "{{items}}" can supply table rows.
 */
export function fill(layout: unknown, data: object): unknown {
  if (typeof layout === 'string') {
    const only = layout.match(/^\{\{\s*([\w.]+)\s*\}\}$/);
    if (only) return lookUp(data, only[1]) ?? '';
    return layout.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, path: string) =>
      String(lookUp(data, path) ?? ''),
    );
  }
  if (Array.isArray(layout)) return layout.map((item) => fill(item, data));
  if (layout && typeof layout === 'object') {
    return Object.fromEntries(
      Object.entries(layout).map(([key, value]) => [key, fill(value, data)]),
    );
  }
  return layout;
}

/** `name` is already limited to safe characters by the request schema. */
export async function loadTemplate(name: string): Promise<unknown> {
  return JSON.parse(await readFile(join(folder(), `${name}.json`), 'utf8'));
}
