import {add, q, sub, sum, zero} from './rational.mjs';

export const WARP_COLORS = Object.freeze(['chalk','moss','flax','rust','chalk','moss','flax','rust']);
export const THREADING = Object.freeze([0,1,2,3,0,1,2,3]);
export const LIFTS = Object.freeze([5,10,5,10,5,10]);
export const CARRIERS = Object.freeze(['A','A','B','A','B','B']);

const manuscript = values => Object.freeze({
  warpColors:WARP_COLORS,
  weftColors:Object.freeze({A:'indigo',B:'rust'}),
  threading:THREADING,
  lifts:LIFTS,
  carriers:CARRIERS,
  initialSides:Object.freeze({A:'left',B:'right'}),
  leftUses:Object.freeze([1,1,1,1,1,1]),
  ...values,
});

export const drafts = Object.freeze([
  manuscript({
    id:'straight-run',
    label:'齐行稿',
    description:'Every pick takes one on each selvedge, so the rows stay square.',
    rightUses:Object.freeze([1,1,1,1,1,1]),
  }),
  manuscript({
    id:'oblique-row',
    label:'歪行稿',
    description:'Pick 3 takes three on the right; every other pick takes one.',
    rightUses:Object.freeze([1,1,3,1,1,1]),
  }),
]);

export const getDraft = id => {
  const draft = drafts.find(draft => draft.id === id);
  if (!draft) throw new RangeError('Choose an existing proof draft.');
  return draft;
};

function rise(threading, mask) {
  return threading.map(harness => Boolean(mask & (1 << harness)));
}

// Rows chain each selvedge forward from the previous row's last edge. A row
// with a zero (or negative) selvedge use, or an explicit start edge that does
// not meet the previous row's end, is not written at all.
export function buildRows(draft, {leftUses = draft.leftUses, rightUses = draft.rightUses, leftStarts = [], rightStarts = []} = {}) {
  if (!leftUses || !rightUses || leftUses.length !== draft.lifts.length || rightUses.length !== draft.lifts.length) {
    throw new RangeError('Give both selvedges a use for every pick.');
  }
  const rows = [];
  const rejected = [];
  let leftEdge = zero;
  let rightEdge = zero;
  for (let index = 0; index < draft.lifts.length; index++) {
    const number = index + 1;
    const leftUse = q(leftUses[index]);
    const rightUse = q(rightUses[index]);
    if (leftUse.n <= 0n || rightUse.n <= 0n) {
      rejected.push({pick:number, reason:'A selvedge use of zero or less leaves the whole pick unwritten.'});
      break;
    }
    const declaredLeft = leftStarts[index] === undefined ? null : q(leftStarts[index]);
    const declaredRight = rightStarts[index] === undefined ? null : q(rightStarts[index]);
    if ((declaredLeft && sub(declaredLeft, leftEdge).n !== 0n) || (declaredRight && sub(declaredRight, rightEdge).n !== 0n)) {
      rejected.push({pick:number, reason:'The start edge does not meet the previous pick; the whole pick is unwritten.'});
      break;
    }
    const row = {
      number,
      mask:draft.lifts[index],
      shuttle:draft.carriers[index],
      color:draft.weftColors[draft.carriers[index]],
      upper:rise(draft.threading, draft.lifts[index]),
      leftFrom:leftEdge,
      leftTo:add(leftEdge, leftUse),
      rightFrom:rightEdge,
      rightTo:add(rightEdge, rightUse),
      leftUse,
      rightUse,
    };
    leftEdge = row.leftTo;
    rightEdge = row.rightTo;
    rows.push(row);
  }
  const leftLength = rows.length ? rows.at(-1).leftTo : zero;
  const rightLength = rows.length ? rows.at(-1).rightTo : zero;
  return {rows,rejected,leftLength,rightLength};
}

export function draftSummary(draft) {
  return {
    id:draft.id,
    label:draft.label,
    picks:draft.lifts.length,
    leftLength:sum(draft.leftUses.map(q)),
    rightLength:sum(draft.rightUses.map(q)),
  };
}

export const orders = Object.freeze([
  Object.freeze({
    id:'label',
    label:'标识单',
    summary:'Full-width window 3–4. Accepts only an 8-area imprint resting wholly on pick 4.',
    window:Object.freeze({x0:0,x1:8,y0:3,y1:4}),
    kind:'label',
  }),
  Object.freeze({
    id:'rework',
    label:'返工单',
    summary:'Same window. Pick 3 must touch at least 6, its first column at most 0.125. Window ink in total is not a pass.',
    window:Object.freeze({x0:0,x1:8,y0:3,y1:4}),
    kind:'rework',
  }),
  Object.freeze({
    id:'rework-length',
    label:'返工单 · 右边成品 7.5',
    summary:'The rework checks plus a finished right length of at most 7.5.',
    window:Object.freeze({x0:0,x1:8,y0:3,y1:4}),
    kind:'rework-length',
    maxRightLength:'7.5',
  }),
]);

export const getOrder = id => {
  const order = orders.find(order => order.id === id);
  if (!order) throw new RangeError('Choose an existing proof order.');
  return order;
};
