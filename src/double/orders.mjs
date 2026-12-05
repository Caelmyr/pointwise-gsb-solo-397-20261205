import {reinforcementTie, requiredTies} from './spec.mjs';
import {hasTie, wovenBands} from './loom.mjs';
import {boardContext} from './inspect.mjs';
import {findRoute} from './needle.mjs';

export const orders = Object.freeze([
  Object.freeze({id: 'standard', label: 'Standard ticket · either needle may pass'}),
  Object.freeze({id: 'rigid', label: 'Rigid ticket · the two-hole gauge must pass'}),
  Object.freeze({id: 'reinforced', label: 'Reinforced ticket · third knot plus a soft passage'}),
]);

const same = (tie, target) => tie.col === target.col && tie.band === target.band;

// Each ticket is checked independently against the same physical weaving.
export function evaluate(state, orderId = state.order) {
  const board = boardContext(state);
  const bandsWoven = wovenBands(state).filter(Boolean).length;
  const clothDone = bandsWoven === 4;
  const missingRequired = requiredTies.filter(target => !hasTie(state, target.col, target.band))
    .map(target => ({...target, reason: 'required'}));
  const reinforced = hasTie(state, reinforcementTie.col, reinforcementTie.band);
  const soft = findRoute(board, 'soft');
  const rigid = findRoute(board, 'rigid');

  const checks = {clothDone, bandsWoven, missingRequired, reinforced, soft, rigid};
  if (orderId === 'standard') {
    checks.pass = clothDone && missingRequired.length === 0 && (soft.reachable || rigid.reachable);
    checks.needle = soft.reachable || rigid.reachable ? (soft.reachable ? 'soft' : 'rigid') : 'none';
  } else if (orderId === 'rigid') {
    // A soft probe passing never excuses a blocked rigid gauge.
    checks.pass = clothDone && missingRequired.length === 0 && rigid.reachable;
    checks.needle = rigid.reachable ? 'rigid' : 'none';
  } else if (orderId === 'reinforced') {
    checks.pass = clothDone && missingRequired.length === 0 && reinforced && soft.reachable;
    checks.needle = soft.reachable ? 'soft' : 'none';
  } else {
    throw new RangeError('Choose a known work order.');
  }
  return {order: orderId, ...checks};
}
