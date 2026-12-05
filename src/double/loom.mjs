import {bandCount, carriers, pairCount, plan, threading, warpColors} from './spec.mjs';

export const storageKey = 'thread-harbor/double/1';

export function pairEnds(col) {
  if (!Number.isInteger(col) || col < 0 || col >= pairCount) throw new RangeError('Choose a column 0–3.');
  return {upper: col, lower: col + pairCount};
}

function bench() {
  return Object.fromEntries(Object.values(carriers).map(c => [c.id, {...c, side: c.startSide}]));
}

export function makeDoubleLoom() {
  return {
    kind: 'double',
    threading: threading.slice(),
    warpColors: warpColors.slice(),
    bench: bench(),
    picks: [],
    moves: [],
    ties: [],
    order: 'standard',
    needle: null,
  };
}

export function nextMove(state) {
  return state.moves.length >= plan.length ? null : plan[state.moves.length];
}

// The four ends that actually move for one layer, in pair order, plus the
// recorded rise/fall of each of those four ends and their original yarn colors.
export function layerShed(threadingValues, mask, layer) {
  const offset = layer === 'upper' ? 0 : pairCount;
  return Array.from({length: pairCount}, (_, col) => {
    const end = offset + col;
    const harness = threadingValues[end];
    return {col, end, harness, raised: Boolean(mask & (1 << harness)), color: warpColors[end]};
  });
}

export function weave(state, action) {
  const expected = nextMove(state);
  if (!expected) throw new RangeError('All four bands are already woven.');
  const carrier = state.bench[action?.shuttle];
  if (!carrier) throw new RangeError('Choose shuttle A or B.');
  if (action.shuttle !== expected.shuttle) {
    throw new RangeError(`Band ${expected.band + 1} needs the ${expected.layer} weft from shuttle ${expected.shuttle} first.`);
  }
  const mask = action.mask ?? expected.mask;
  if (mask !== expected.mask) throw new RangeError(`This ${expected.layer} pick lifts harness ${expected.mask.toString(2)} on the mill card.`);
  if (action.from !== carrier.side) throw new RangeError(`Shuttle ${action.shuttle} is parked at the ${carrier.side} edge.`);
  const arrival = carrier.side === 'left' ? 'right' : 'left';
  const fullUpper = threading.map(harness => Boolean(mask & (1 << harness)));
  const pick = {
    number: state.picks.length + 1,
    band: expected.band,
    layer: expected.layer,
    shuttle: carrier.id,
    color: carrier.color,
    mask,
    from: carrier.side,
    to: arrival,
    upper: fullUpper,
  };
  const nextBench = {...state.bench, [carrier.id]: {...carrier, side: arrival}};
  const move = {shuttle: carrier.id, from: carrier.side, mask};
  const needle = state.needle && expected.band === state.needle.entryBand ? null : state.needle;
  return {...state, picks: [...state.picks, pick], moves: [...state.moves, move], bench: nextBench, needle};
}

export function wovenBands(state) {
  const counts = Array(bandCount).fill(0);
  for (const pick of state.picks) counts[pick.band] += 1;
  return counts.map(count => count === 2);
}

export function bandComplete(state, band) {
  return wovenBands(state)[band] === true;
}

function inside(col, band) {
  return Number.isInteger(col) && Number.isInteger(band) && col >= 0 && col < pairCount && band >= 0 && band < bandCount;
}

export function hasTie(state, col, band) {
  return state.ties.some(tie => tie.col === col && tie.band === band);
}

export function addTie(state, col, band) {
  if (!inside(col, band)) throw new RangeError('Choose a cell inside the 4×4 interlayer.');
  if (!bandComplete(state, band)) throw new RangeError('Finish both wefts of this band before tightening a knot.');
  if (hasTie(state, col, band)) throw new RangeError('This cell is already tied.');
  if (state.needle && occupies(state.needle, col, band)) throw new RangeError('The needle is occupying this cell.');
  return {...state, ties: [...state.ties, {col, band}]};
}

export function removeTie(state, col, band) {
  if (!hasTie(state, col, band)) throw new RangeError('There is no knot at this cell.');
  return {...state, ties: state.ties.filter(tie => !(tie.col === col && tie.band === band))};
}

export function undoPick(state) {
  if (!state.moves.length) return state;
  const lastBand = state.picks.at(-1).band;
  if (state.ties.some(tie => tie.band === lastBand)) {
    throw new RangeError('Undo the knots in this band before unweaving its weft.');
  }
  const moves = state.moves.slice(0, -1);
  const rebuilt = moves.reduce((current, move) => weave(current, move), makeDoubleLoom());
  return {...rebuilt, ties: state.ties, order: state.order, needle: null};
}

// Serialize the real weaving, knots and current needle session.
export function serialize(state) {
  return JSON.stringify({
    version: 2,
    kind: 'double',
    moves: state.moves,
    ties: state.ties.map(tie => ({...tie})),
    order: state.order,
    needle: state.needle,
  });
}

export function restore(raw) {
  const record = JSON.parse(raw);
  if (record?.version !== 2 || record.kind !== 'double') throw new RangeError('Expected a Double Harbor record.');
  if (!Array.isArray(record.moves) || !Array.isArray(record.ties)) throw new RangeError('The record is missing its weaving or knots.');
  let state = makeDoubleLoom();
  for (const move of record.moves) {
    state = weave(state, move);
  }
  for (const tie of record.ties) {
    state = addTie(state, tie.col, tie.band);
  }
  if (record.order && !['standard', 'rigid', 'reinforced'].includes(record.order)) {
    throw new RangeError('The record names an unknown work order.');
  }
  if (record.needle) state = {...state, needle: restoreNeedle(state, record.needle)};
  return {...state, order: record.order ?? 'standard'};
}

function restoreNeedle(state, saved) {
  if (!['soft', 'rigid'].includes(saved?.kind)) throw new RangeError('The saved needle session is invalid.');
  if (!bandComplete(state, saved.entryBand)) throw new RangeError('The entry band is no longer woven.');
  const cells = saved.kind === 'soft' ? [saved.head] : saved.holes;
  if (!cells.every(cell => inside(cell.col, cell.band) && !hasTie(state, cell.col, cell.band))) {
    throw new RangeError('The saved needle sits on a knot or outside the cloth.');
  }
  return JSON.parse(JSON.stringify(saved));
}

export function setOrder(state, order) {
  if (!['standard', 'rigid', 'reinforced'].includes(order)) throw new RangeError('Choose a known work order.');
  return {...state, order};
}

export function occupies(needle, col, band) {
  const cells = needle.kind === 'soft' ? [needle.head] : needle.holes;
  return cells.some(cell => cell.col === col && cell.band === band);
}
