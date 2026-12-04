import {shed} from './reed.mjs';
import {moveShuttle} from './shuttles.mjs';

export function insertPick(threading, bench, picks, action, limit) {
  if (picks.length >= limit) throw new RangeError('The sample already has all its picks.');
  const upper = shed(threading, action.mask);
  const {bench:nextBench,passage} = moveShuttle(bench, action.shuttle, action.from);
  const pick = {number:picks.length + 1, mask:action.mask, shuttle:passage.id, color:passage.color, from:passage.departure, to:passage.arrival, upper};
  return {picks:[...picks,pick], bench:nextBench};
}
