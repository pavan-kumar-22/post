/**
 * The small calculator behind admin-typed material formulas, for example
 * "ceil(length / 3.5) * ceil(width / 12) * qty". It only does arithmetic on the
 * job's sizes: the text is parsed here and never run as code.
 */

export const FORMULA_VARIABLES = [
  'length',
  'width',
  'qty',
  'units',
  'area',
  'perimeter',
] as const;

export type FormulaValues = Record<(typeof FORMULA_VARIABLES)[number], number>;

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  ceil: (x) => Math.ceil(x - 1e-9),
  floor: (x) => Math.floor(x + 1e-9),
  round: (x) => Math.round(x),
  max: Math.max,
  min: Math.min,
};

const ARGUMENTS: Record<string, number> = {
  ceil: 1,
  floor: 1,
  round: 1,
  max: 2,
  min: 2,
};

export class FormulaError extends Error {}

type Node = (values: FormulaValues) => number;

/** Turns the text into a function, or says what is wrong with it. */
export function compile(text: string): Node {
  if (text.length > 200) throw new FormulaError('The formula is too long');
  const tokens = text.match(/\d+(?:\.\d+)?|[A-Za-z_]+|\S/g) ?? [];
  let at = 0;
  const peek = () => tokens[at];
  const take = (expected?: string) => {
    const token = tokens[at++];
    if (token === undefined || (expected && token !== expected)) {
      throw new FormulaError(
        expected ? `"${expected}" is missing` : 'The formula is not complete',
      );
    }
    return token;
  };

  const sum = (): Node => {
    let left = product();
    while (peek() === '+' || peek() === '-') {
      const minus = take() === '-';
      const a = left;
      const b = product();
      left = minus ? (v) => a(v) - b(v) : (v) => a(v) + b(v);
    }
    return left;
  };

  const product = (): Node => {
    let left = value();
    while (peek() === '*' || peek() === '/') {
      const divide = take() === '/';
      const a = left;
      const b = value();
      left = divide ? (v) => a(v) / b(v) : (v) => a(v) * b(v);
    }
    return left;
  };

  const value = (): Node => {
    const token = take();
    if (token === '(') {
      const inner = sum();
      take(')');
      return inner;
    }
    if (token === '-') {
      const inner = value();
      return (v) => -inner(v);
    }
    if (/^\d/.test(token)) {
      const number = Number(token);
      return () => number;
    }
    if (Object.hasOwn(FUNCTIONS, token)) {
      take('(');
      const args = [sum()];
      while (peek() === ',') {
        take();
        args.push(sum());
      }
      take(')');
      if (args.length !== ARGUMENTS[token]) {
        throw new FormulaError(`${token} needs ${ARGUMENTS[token]} value(s)`);
      }
      return (v) => FUNCTIONS[token](...args.map((arg) => arg(v)));
    }
    const name = FORMULA_VARIABLES.find((entry) => entry === token);
    if (name) return (v) => v[name];
    throw new FormulaError(
      `"${token}" is not known. Use ${FORMULA_VARIABLES.join(', ')}`,
    );
  };

  const result = sum();
  if (at < tokens.length) {
    throw new FormulaError(`"${tokens[at]}" is not expected there`);
  }
  return result;
}

export function evaluate(text: string, values: FormulaValues) {
  const result = compile(text)(values);
  if (!Number.isFinite(result) || result < 0 || result > 10_000_000) {
    throw new FormulaError('The formula does not give a usable quantity');
  }
  return result;
}
