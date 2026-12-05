// Exact rational arithmetic for cloth geometry. Areas such as 0.03125 are
// recorded exactly instead of being inferred from a cell's centre point.
function gcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}

function make(n, d = 1n) {
  if (d === 0n) throw new RangeError('A rational denominator cannot be zero.');
  if (d < 0n) { n = -n; d = -d; }
  const factor = gcd(n, d);
  return {n: n / factor, d: d / factor};
}

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

export function q(value) {
  if (typeof value === 'object' && value && typeof value.n === 'bigint' && typeof value.d === 'bigint') {
    return make(value.n, value.d);
  }
  let text;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError('Use a finite measurement.');
    text = Number.isInteger(value) ? String(value) : String(value);
  } else if (typeof value === 'bigint') {
    return make(value, 1n);
  } else {
    text = String(value).trim();
  }
  const match = DECIMAL.exec(text);
  const intPart = match?.[2] ?? '';
  const fracPart = match?.[3] ?? '';
  if (!match || (intPart === '' && fracPart === '')) throw new RangeError(`Use a number, not "${text}".`);
  const digits = `${intPart}${fracPart}` || '0';
  let numerator = BigInt((match[1] === '-' ? '-' : '') + digits);
  let denominator = 10n ** BigInt(fracPart.length);
  const exponent = Number(match[4] ?? 0);
  if (exponent > 0) numerator *= 10n ** BigInt(exponent);
  else if (exponent < 0) denominator *= 10n ** BigInt(-exponent);
  return make(numerator, denominator);
}

export const add = (a, b) => { a = q(a); b = q(b); return make(a.n * b.d + b.n * a.d, a.d * b.d); };
export const sub = (a, b) => { a = q(a); b = q(b); return make(a.n * b.d - b.n * a.d, a.d * b.d); };
export const mul = (a, b) => { a = q(a); b = q(b); return make(a.n * b.n, a.d * b.d); };
export const div = (a, b) => { a = q(a); b = q(b); if (b.n === 0n) throw new RangeError('Cannot divide by zero.'); return make(a.n * b.d, a.d * b.n); };
export const neg = a => { a = q(a); return {n: -a.n, d: a.d}; };
export const abs = a => a.n < 0n ? neg(a) : q(a);
export const cmp = (a, b) => { a = q(a); b = q(b); const left = a.n * b.d; const right = b.n * a.d; return left < right ? -1 : left > right ? 1 : 0; };
export const eq = (a, b) => cmp(a, b) === 0;
export const lt = (a, b) => cmp(a, b) < 0;
export const lte = (a, b) => cmp(a, b) <= 0;
export const gt = (a, b) => cmp(a, b) > 0;
export const gte = (a, b) => cmp(a, b) >= 0;
export const min = (a, b) => lt(a, b) ? q(a) : q(b);
export const max = (a, b) => gt(a, b) ? q(a) : q(b);
export const isZero = a => q(a).n === 0n;
export const isPositive = a => q(a).n > 0n;
export const zero = make(0n, 1n);
export const one = make(1n, 1n);
export const two = make(2n, 1n);
export const half = make(1n, 2n);
export const toNumber = a => { a = q(a); return Number(a.n) / Number(a.d); };
export const toString = a => { a = q(a); return a.d === 1n ? String(a.n) : `${a.n}/${a.d}`; };
export function format(a, decimals = 6) {
  const value = toNumber(a);
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(decimals)));
}
export const sum = values => values.reduce((total, value) => add(total, value), zero);
