import {add, cmp, div, format, gte, mul, neg, q, sub, zero} from './rational.mjs';

export const CLOTH_WIDTH = 8;

export const point = (x, y) => ({x:q(x), y:q(y)});

export function makeWindow(value) {
  const bounds = {x0:q(value?.x0), x1:q(value?.x1), y0:q(value?.y0), y1:q(value?.y1)};
  if (!(cmp(bounds.x1, bounds.x0) > 0) || !(cmp(bounds.y1, bounds.y0) > 0)) {
    throw new RangeError('The ink window needs a positive width and height.');
  }
  return bounds;
}

// A pick's two edges are straight between their own left and right uses, so
// the actual row may lean without being squared up.
export function lineAt(from, to, x) {
  return add(q(from), mul(div(sub(q(to), q(from)), CLOTH_WIDTH), q(x)));
}

export function cellPolygon(row, column) {
  if (!Number.isInteger(column) || column < 0 || column >= CLOTH_WIDTH) throw new RangeError('Choose one of the eight cloth columns.');
  const left = q(column);
  const right = add(left, 1);
  const startLeft = lineAt(row.leftFrom, row.rightFrom, left);
  const startRight = lineAt(row.leftFrom, row.rightFrom, right);
  const endLeft = lineAt(row.leftTo, row.rightTo, left);
  const endRight = lineAt(row.leftTo, row.rightTo, right);
  return [point(left, startLeft), point(right, startRight), point(right, endRight), point(left, endLeft)];
}

export function polygonArea(polygon) {
  if (polygon.length < 3) return zero;
  let total = zero;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    total = add(total, sub(mul(a.x, b.y), mul(b.x, a.y)));
  }
  total = total.n < 0n ? neg(total) : total;
  return div(total, {n:2n, d:1n});
}

function crossing(a, b, fa, fb) {
  const t = div(fa, sub(fa, fb));
  return {x:add(a.x, mul(t, sub(b.x, a.x))), y:add(a.y, mul(t, sub(b.y, a.y)))};
}

function halfPlane(polygon, signed) {
  const out = [];
  for (let i = 0; i < polygon.length; i++) {
    const previous = polygon[i === 0 ? polygon.length - 1 : i - 1];
    const current = polygon[i];
    const fp = signed(previous);
    const fc = signed(current);
    if (gte(fc, zero)) {
      if (!gte(fp, zero)) out.push(crossing(previous, current, fp, fc));
      out.push(current);
    } else if (gte(fp, zero)) {
      out.push(crossing(previous, current, fp, fc));
    }
  }
  return out;
}

export function clipPolygon(polygon, window) {
  let result = polygon.map(vertex => ({x:q(vertex.x), y:q(vertex.y)}));
  for (const signed of [
    p => sub(p.x, window.x0),
    p => sub(window.x1, p.x),
    p => sub(p.y, window.y0),
    p => sub(window.y1, p.y),
  ]) {
    result = halfPlane(result, signed);
    if (!result.length) return result;
  }
  return result;
}

export function overlapArea(polygon, window) {
  const clipped = clipPolygon(polygon, window);
  return clipped.length < 3 ? zero : polygonArea(clipped);
}

export const showArea = (value, decimals = 8) => format(value, decimals);
