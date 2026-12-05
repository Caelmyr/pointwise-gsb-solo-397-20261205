import assert from 'node:assert/strict';
import test from 'node:test';
import {entry, goal, plan, reinforcementTie, requiredTies} from '../src/double/spec.mjs';
import {
  addTie, bandComplete, hasTie, makeDoubleLoom, nextMove, removeTie, restore, serialize,
  setOrder, undoPick, weave,
} from '../src/double/loom.mjs';
import {interlayerBoard, inspectTie, layerGrid} from '../src/double/inspect.mjs';
import {
  backstep, cellOpen, findRoute, rigidTurnMap, shiftRigid, startNeedle, stepSoft, turnRigid,
} from '../src/double/needle.mjs';
import {boardContext} from '../src/double/inspect.mjs';
import {evaluate} from '../src/double/orders.mjs';
import {buildReport} from '../src/double/report.mjs';

// Weave the whole prescribed sample: upper first, then lower, band by band.
function weaveAll(loom = makeDoubleLoom()) {
  let state = loom;
  while (nextMove(state)) {
    const move = nextMove(state);
    state = weave(state, {shuttle: move.shuttle, from: state.bench[move.shuttle].side, mask: move.mask});
  }
  return state;
}
const tieAll = (state, knots) => knots.reduce((current, knot) => addTie(current, knot.col, knot.band), state);
const baseTies = () => requiredTies.map(knot => ({...knot}));

// Prescribed double-layer weaving.
test('the plan alternates upper then lower picks across four bands', () => {
  assert.deepEqual(plan.map(step => [step.band, step.layer, step.shuttle, step.mask]),
    [[0, 'upper', 'A', 1], [0, 'lower', 'B', 4], [1, 'upper', 'A', 2], [1, 'lower', 'B', 8],
      [2, 'upper', 'A', 1], [2, 'lower', 'B', 4], [3, 'upper', 'A', 2], [3, 'lower', 'B', 8]]);
});
test('each shuttle only touches its own layer and returns to its real start edge', () => {
  const state = weaveAll();
  assert.equal(state.bench.A.side, 'left');
  assert.equal(state.bench.B.side, 'right');
  const upper = state.picks.filter(pick => pick.layer === 'upper');
  const lower = state.picks.filter(pick => pick.layer === 'lower');
  assert.ok(upper.every(pick => pick.shuttle === 'A'));
  assert.ok(lower.every(pick => pick.shuttle === 'B'));
  assert.deepEqual([upper[0].from, upper[0].to], ['left', 'right']);
  assert.deepEqual([lower[0].from, lower[0].to], ['right', 'left']);
});
test('the lower weft records the lower four ends rising and falling separately', () => {
  const state = weaveAll();
  const lowerFirst = state.picks.find(pick => pick.band === 0 && pick.layer === 'lower');
  // Harness 3 raised: ends threaded on harness 3 are end 3 (index 2) and end 7 (index 6).
  assert.deepEqual(lowerFirst.upper, [false, false, true, false, false, false, true, false]);
  const lowerLayer = layerGrid(state, 'lower')[0];
  assert.deepEqual(lowerLayer.cells.map(site => site.end), [4, 5, 6, 7]);
  assert.deepEqual(lowerLayer.cells.map(site => site.raised), [false, false, true, false]);
});
test('a pick refuses the wrong shuttle, wrong edge or wrong harness', () => {
  const state = makeDoubleLoom();
  assert.throws(() => weave(state, {shuttle: 'B', from: 'right', mask: 4}), /upper weft/);
  assert.throws(() => weave(state, {shuttle: 'A', from: 'right', mask: 1}), /parked at the left/);
  assert.throws(() => weave(state, {shuttle: 'A', from: 'left', mask: 2}), /lifts harness/);
});
test('unwoven bands are never open passages', () => {
  const state = makeDoubleLoom();
  assert.equal(bandComplete(state, entry.band), false);
  assert.throws(() => startNeedle(boardContext(state), 'soft'), /entry band/);
});

// Knots are real actions, never inferred from matching colors.
test('a knot needs both wefts of the band, then traces the pair and two wefts', () => {
  const partial = weave(makeDoubleLoom(), {shuttle: 'A', from: 'left', mask: 1});
  assert.throws(() => addTie(partial, 0, 0), /Finish both wefts/);
  const full = weaveAll();
  const tied = addTie(full, 0, 0);
  assert.equal(hasTie(tied, 0, 0), true);
  const detail = inspectTie(tied, 0, 0);
  assert.deepEqual(detail.ends, {upper: 1, lower: 5});
  assert.equal(detail.upperWeft.pick, 1);
  assert.equal(detail.lowerWeft.pick, 2);
});
test('same color cells stay loose until a knot is actually tied', () => {
  const full = weaveAll();
  const board = interlayerBoard(full);
  // Warp colors repeat per pair, but the interlayer reports no knot on its own.
  assert.ok(board.flat().every(cell => cell.tie === false));
});
test('unweaving refuses while a knot still belongs to that band', () => {
  const tiedBand3 = addTie(tieAll(weaveAll(), baseTies()), 0, 3);
  assert.throws(() => undoPick(tiedBand3), /Undo the knots/);
  const loose = removeTie(tiedBand3, 0, 3);
  const undone = undoPick(loose);
  assert.equal(undone.picks.length, 7);
});

// Soft probe.
test('soft probe walks the required route to the goal', () => {
  const state = tieAll(weaveAll(), baseTies());
  const board = boardContext(state);
  let needle = startNeedle(board, 'soft');
  assert.deepEqual(needle.head, {col: 0, band: 2});
  for (const dir of ['right', 'right', 'right', 'up']) {
    const result = stepSoft(board, needle, dir);
    assert.equal(result.ok, true);
    needle = result.session;
  }
  assert.equal(needle.arrived, true);
  assert.deepEqual(needle.head, {...goal});
});
test('soft probe is blocked by a knot and records the failure cell', () => {
  const state = tieAll(weaveAll(), baseTies());
  const board = boardContext(state);
  const needle = startNeedle(board, 'soft');
  // (2,1) is a required knot; moving up from (2,2) hits it.
  let moved = stepSoft(board, needle, 'right').session;
  moved = stepSoft(board, moved, 'right').session;
  const blocked = stepSoft(board, moved, 'up');
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.session.blocks.at(-1).at, {col: 2, band: 1});
  assert.equal(blocked.session.blocks.at(-1).reason, 'tie');
});

// Rigid two-hole gauge and the swept 2×2 turn rule.
test('rigid gauge enters with holes at (0,2) and (1,2)', () => {
  const board = boardContext(weaveAll());
  const needle = startNeedle(board, 'rigid');
  assert.deepEqual(needle.holes, [{col: 0, band: 2}, {col: 1, band: 2}]);
  assert.equal(needle.direction, 'right');
});
test('the rigid gauge can be hand-walked along the BFS route to the goal', () => {
  const state = tieAll(weaveAll(), baseTies());
  const board = boardContext(state);
  const route = findRoute(board, 'rigid');
  assert.equal(route.reachable, true);
  let needle = startNeedle(board, 'rigid');
  for (const step of route.path.slice(1)) {
    const reverse = step.direction === ({left: 'right', right: 'left', up: 'down', down: 'up'})[needle.direction];
    const result = (step.direction === needle.direction || reverse)
      ? shiftRigid(board, needle, step.direction)
      : turnRigid(board, needle, step.direction);
    assert.equal(result.ok, true);
    assert.deepEqual(result.session.holes, step.holes);
    needle = result.session;
  }
  assert.equal(needle.arrived, true);
  assert.ok(needle.holes.some(cell => cell.col === goal.col && cell.band === goal.band));
});
test('the turn at first hole (2,2) sweeps the lower-right 2×2 box', () => {
  const state = tieAll(weaveAll(), baseTies());
  const board = boardContext(state);
  let needle = startNeedle(board, 'rigid');
  needle = shiftRigid(board, needle, 'right').session;
  needle = shiftRigid(board, needle, 'right').session;
  assert.deepEqual(needle.holes[0], {col: 2, band: 2});
  const turn = turnRigid(board, needle, 'down');
  assert.equal(turn.ok, true);
  assert.deepEqual(turn.session.holes, [{col: 2, band: 2}, {col: 2, band: 3}]);
});
test('the turn sweeps the lower-right 2×2 including the corner cell', () => {
  const map = rigidTurnMap({col: 2, band: 2}, 'right', 'down');
  assert.deepEqual(map.swept, [{col: 2, band: 2}, {col: 3, band: 2}, {col: 2, band: 3}, {col: 3, band: 3}]);
});
test('reinforcement knot at (3,3) blocks the turn even though both end poses fit', () => {
  const state = tieAll(weaveAll(), [...baseTies(), {...reinforcementTie}]);
  const board = boardContext(state);
  let needle = startNeedle(board, 'rigid');
  needle = shiftRigid(board, needle, 'right').session;
  needle = shiftRigid(board, needle, 'right').session;
  const turn = turnRigid(board, needle, 'down');
  assert.equal(turn.ok, false);
  assert.deepEqual(turn.session.blocks.at(-1).at, {col: 3, band: 3});
  assert.deepEqual(turn.session.blocks.at(-1).swept.map(cell => `${cell.col},${cell.band}`).sort(),
    ['2,2', '2,3', '3,2', '3,3']);
});
test('soft probe still passes under the reinforcement knot', () => {
  const state = tieAll(weaveAll(), [...baseTies(), {...reinforcementTie}]);
  const result = findRoute(boardContext(state), 'soft');
  assert.equal(result.reachable, true);
  assert.deepEqual(result.path.at(-1), {...goal});
});
test('rigid search finds no route once the reinforcement knot is tied', () => {
  const state = tieAll(weaveAll(), [...baseTies(), {...reinforcementTie}]);
  const result = findRoute(boardContext(state), 'rigid');
  assert.equal(result.reachable, false);
  assert.ok(result.blockers.some(block => block.col === 3 && block.band === 3 && block.reason === 'tie'));
});
test('rigid and soft search both pass the base cloth', () => {
  const state = tieAll(weaveAll(), baseTies());
  const board = boardContext(state);
  assert.equal(findRoute(board, 'soft').reachable, true);
  assert.equal(findRoute(board, 'rigid').reachable, true);
});
test('backstep restores the previous needle pose', () => {
  const board = boardContext(tieAll(weaveAll(), baseTies()));
  let needle = startNeedle(board, 'rigid');
  needle = shiftRigid(board, needle, 'right').session;
  needle = backstep(needle);
  assert.deepEqual(needle.holes, [{col: 0, band: 2}, {col: 1, band: 2}]);
});
test('a straight bar cannot sidestep without turning on its first hole', () => {
  const board = boardContext(tieAll(weaveAll(), baseTies()));
  const needle = startNeedle(board, 'rigid');
  const result = shiftRigid(board, needle, 'up');
  assert.equal(result.ok, false);
  assert.equal(result.session.blocks.at(-1).reason, 'needs-turn');
});

// Work orders are independent checks on the same physical weaving.
test('standard ticket accepts either needle and needs both required knots', () => {
  const missing = weaveAll();
  assert.equal(evaluate(missing, 'standard').pass, false);
  const state = tieAll(missing, baseTies());
  assert.equal(evaluate(state, 'standard').pass, true);
});
test('rigid ticket fails when only the soft probe can pass', () => {
  const state = setOrder(tieAll(weaveAll(), [...baseTies(), {...reinforcementTie}]), 'rigid');
  const verdict = evaluate(state, 'rigid');
  assert.equal(verdict.soft.reachable, true);
  assert.equal(verdict.rigid.reachable, false);
  assert.equal(verdict.pass, false);
  assert.equal(verdict.needle, 'none');
});
test('reinforced ticket requires the third knot and a soft passage', () => {
  const base = tieAll(weaveAll(), baseTies());
  assert.equal(evaluate(base, 'reinforced').pass, false);
  const reinforced = tieAll(base, [{...reinforcementTie}]);
  const verdict = evaluate(reinforced, 'reinforced');
  assert.equal(verdict.pass, true);
  assert.equal(verdict.needle, 'soft');
});
test('switching tickets never changes the knots or weaving', () => {
  const state = tieAll(weaveAll(), baseTies());
  const switched = setOrder(state, 'rigid');
  assert.deepEqual(switched.ties, state.ties);
  assert.equal(switched.picks.length, state.picks.length);
});

// Persistence and download.
test('double-layer state roundtrips through save and restore', () => {
  const state = setOrder(tieAll(weaveAll(), baseTies()), 'rigid');
  const restored = restore(serialize(state));
  assert.equal(restored.picks.length, 8);
  assert.deepEqual(restored.ties, state.ties);
  assert.equal(restored.order, 'rigid');
  assert.equal(restored.bench.A.side, 'left');
});
test('restoring a knot on an unweaved band refuses the record', () => {
  const record = JSON.parse(serialize(tieAll(weaveAll(), baseTies())));
  record.moves = record.moves.slice(0, 1);
  assert.throws(() => restore(JSON.stringify(record)), /Finish both wefts/);
});
test('the downloaded report contains real wefts, knots, routes and the verdict', () => {
  const state = setOrder(tieAll(weaveAll(), baseTies()), 'standard');
  const report = buildReport(state);
  assert.equal(report.weaving.length, 8);
  assert.equal(report.knots.length, 2);
  assert.equal(report.needle.softRoute.reachable, true);
  assert.equal(report.needle.rigidRoute.reachable, true);
  assert.equal(report.ticket.verdict.pass, true);
  assert.equal(report.interlayer.length, 4);
});
test('cellOpen honors woven bands before knots', () => {
  const fresh = boardContext(makeDoubleLoom());
  assert.equal(cellOpen(fresh, 0, 2), false);
  const board = boardContext(tieAll(weaveAll(), baseTies()));
  assert.equal(cellOpen(board, 2, 1), false);
  assert.equal(cellOpen(board, 0, 2), true);
});
