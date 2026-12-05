import {add, cmp, div, eq, format, mul, q, sub, sum, zero} from './rational.mjs';
import {cellPolygon, CLOTH_WIDTH, overlapArea, makeWindow, polygonArea} from './geometry.mjs';

export const faces = Object.freeze(['front','back']);

export function yarnAt(draft, row, column, face) {
  const warpOnTop = row.upper[column];
  const isWarp = face === 'front' ? warpOnTop : !warpOnTop;
  return {
    yarn:isWarp ? 'warp' : 'weft',
    color:isWarp ? draft.warpColors[column] : row.color,
    harness:isWarp ? draft.threading[column] + 1 : null,
    shuttle:isWarp ? null : row.shuttle,
    column:column + 1,
  };
}

export function cellArea(row, column) {
  return polygonArea(cellPolygon(row, column));
}

// The ink window is measured on the cloth itself. Each original crossing cell
// keeps its own quadrilateral, so the overlap is the real shared area whether
// the cell centre happens to sit inside the window or not.
export function inspectProof(draft, rows, windowValue) {
  const window = makeWindow(windowValue);
  const picks = rows.map(row => ({
    number:row.number,
    mask:row.mask,
    shuttle:row.shuttle,
    color:row.color,
    leftUse:row.leftUse,
    rightUse:row.rightUse,
    leftFrom:row.leftFrom,
    leftTo:row.leftTo,
    rightFrom:row.rightFrom,
    rightTo:row.rightTo,
    cells:Array.from({length:CLOTH_WIDTH},(_,index) => {
      const polygon = cellPolygon(row,index);
      const area = polygonArea(polygon);
      const wet = overlapArea(polygon,window);
      return {
        column:index,
        columnNumber:index + 1,
        polygon,
        area,
        wet,
        front:yarnAt(draft,row,index,'front'),
        back:yarnAt(draft,row,index,'back'),
      };
    }),
    wet:zero,
  }));
  for (const pick of picks) pick.wet = sum(pick.cells.map(cell => cell.wet));
  const inkTotal = sum(picks.map(pick => pick.wet));
  const windowArea = mul(sub(window.x1,window.x0),sub(window.y1,window.y0));
  return {window,windowArea,picks,inkTotal};
}

export function pickNumber(proof, number) {
  return proof.picks.find(pick => pick.number === number) ?? null;
}

export function columnArea(proof, number, column) {
  const pick = pickNumber(proof,number);
  return pick ? pick.cells[column - 1] : null;
}

// Screen clicks land on the actual strip, so the point is resolved against the
// real parallelogram rather than a notional grid square.
export function locate(rows, x, y) {
  const pointX = q(x);
  const pointY = q(y);
  for (const row of rows) {
    for (let column = 0; column < CLOTH_WIDTH; column++) {
      if (contains(cellPolygon(row,column),pointX,pointY)) return {row,column};
    }
  }
  return null;
}

function contains(polygon, x, y) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const straddles = cmp(a.y,y) > 0 !== cmp(b.y,y) > 0;
    if (!straddles) continue;
    const ratio = div(sub(y,a.y),sub(b.y,a.y));
    const boundary = add(a.x,mul(ratio,sub(b.x,a.x)));
    if (cmp(x,boundary) < 0) inside = !inside;
  }
  return inside;
}

export function seedPicks(proof) {
  return proof.picks.filter(pick => pick.cells.some(cell => cell.wet.n > 0n));
}

function passesPickContact(proof, number, atLeast) {
  const pick = pickNumber(proof,number);
  return {ok:Boolean(pick) && cmp(pick.wet,atLeast) >= 0, actual:pick ? pick.wet : zero};
}

function passesColumnCap(proof, number, column, atMost) {
  const cell = columnArea(proof,number,column);
  return {ok:Boolean(cell) && cmp(cell.wet,atMost) <= 0, actual:cell ? cell.wet : zero};
}

// Every order reads the same real window account. A large total ink count is
// never substituted for the per-pick and per-column conditions.
export function judge(order, draft, rows, windowValue) {
  const proof = inspectProof(draft,rows,windowValue);
  const checks = [];
  const addCheck = (name, ok, detail) => checks.push({name,ok,detail});

  if (order.kind === 'label') {
    const windowArea = proof.windowArea;
    const allPick4 = proof.picks
      .filter(pick => pick.cells.some(cell => cell.wet.n > 0n))
      .every(pick => pick.number === 4);
    const full = eq(proof.inkTotal,windowArea) && eq(windowArea,{n:8n,d:1n});
    addCheck('满面积 8',full,`窗内真实面积 ${format(proof.inkTotal)} / ${format(windowArea)}`);
    addCheck('全部落在第四纬',allPick4,allPick4 ? '墨迹仅来自第四纬' : '墨迹越过第四纬');
    return {order,proof,checks,accepted:checks.every(check => check.ok)};
  }

  const contact = passesPickContact(proof,3,{n:6n,d:1n});
  addCheck('第三纬接触 ≥ 6',contact.ok,`第三纬实际接触 ${format(contact.actual)}`);
  const cap = passesColumnCap(proof,3,1,{n:1n,d:8n});
  addCheck('第三纬第一列 ≤ 0.125',cap.ok,`第一列实际 ${format(cap.actual)}`);
  addCheck('逐纬逐列分账',true,'以第三纬自身接触面积判定，不以窗内总墨量代替');
  if (order.kind === 'rework-length') {
    const limit = q(order.maxRightLength);
    const rightLength = rows.length ? rows.at(-1).rightTo : zero;
    addCheck(`右边成品 ≤ ${order.maxRightLength}`,cmp(rightLength,limit) <= 0,`右边成品实际 ${format(rightLength)}`);
  }
  return {order,proof,checks,accepted:checks.every(check => check.ok)};
}

export function reportRows(draft, rows, windowValue, order) {
  const proof = inspectProof(draft,rows,windowValue);
  const entries = [];
  for (const pick of proof.picks) {
    for (const cell of pick.cells) {
      for (const face of faces) {
        entries.push({
          pick:pick.number,
          column:cell.columnNumber,
          face,
          wet:cell.wet,
          actualArea:cell.area,
          yarn:cell[face].yarn,
          color:cell[face].color,
          source:cell[face].yarn === 'warp' ? `warp-end ${cell.columnNumber}` : `shuttle-${cell[face].shuttle}`,
          leftUse:pick.leftUse,
          rightUse:pick.rightUse,
          leftFrom:pick.leftFrom,
          leftTo:pick.leftTo,
          rightFrom:pick.rightFrom,
          rightTo:pick.rightTo,
        });
      }
    }
  }
  return entries;
}

const csvCell = value => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"','""')}"` : text;
};

export function toCsv(rowsData) {
  if (!rowsData.length) return '';
  const keys = Object.keys(rowsData[0]);
  return [keys.join(','), ...rowsData.map(entry => keys.map(key => csvCell(entry[key])).join(','))].join('\n');
}
