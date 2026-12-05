import {entry, goal} from './spec.mjs';

export const directions = Object.freeze({
  right: {col: 1, band: 0},
  left: {col: -1, band: 0},
  down: {col: 0, band: 1},
  up: {col: 0, band: -1},
});

export const opposite = Object.freeze({right: 'left', left: 'right', up: 'down', down: 'up'});
const perpendicular = Object.freeze({right: ['up', 'down'], left: ['up', 'down'], up: ['left', 'right'], down: ['left', 'right']});

const inside = (board, col, band) => col >= 0 && col < board.size && band >= 0 && band < board.size;
const key = cell => `${cell.col},${cell.band}`;

// A cell is open only when its band has really been woven and no knot blocks it.
export function cellOpen(board, col, band) {
  return inside(board, col, band) && board.isWoven(band) && !board.isTied(col, band);
}

export function startNeedle(board, kind) {
  if (!['soft', 'rigid'].includes(kind)) throw new RangeError('Choose the soft probe or the rigid two-hole gauge.');
  if (!board.isWoven(entry.band)) throw new RangeError('The entry band (band 2) is not woven yet.');
  if (board.isTied(entry.col, entry.band)) throw new RangeError('A knot blocks the needle mouth.');
  const startedAt = Date.now();
  if (kind === 'soft') {
    return {kind, head: {...entry}, entryBand: entry.band, arrived: false, history: [{head: {...entry}}], blocks: [], startedAt};
  }
  const second = {col: entry.col + 1, band: entry.band};
  if (!cellOpen(board, second.col, second.band)) throw new RangeError('The rigid gauge cannot enter: its second hole has no room.');
  return {
    kind, direction: 'right',
    holes: [{...entry}, second],
    entryBand: entry.band, arrived: false,
    history: [{holes: [{...entry}, second], direction: 'right'}],
    blocks: [], startedAt,
  };
}

const reachedGoal = cell => cell.col === goal.col && cell.band === goal.band;

export function softHead(session) {
  return session.kind === 'soft' ? {...session.head} : {...session.holes[0]};
}

export function rigidCells(session) {
  return session.holes.map(cell => ({...cell}));
}

export function occupies(session, col, band) {
  const cells = session.kind === 'soft' ? [session.head] : session.holes;
  return cells.some(cell => cell.col === col && cell.band === band);
}

function commit(session, snapshot, arrived) {
  return {...session, ...snapshot, arrived, history: [...session.history, snapshot], blocks: []};
}

// One-cell probe: any orthogonal step into an open cell wins.
export function stepSoft(board, session, dir) {
  if (session.kind !== 'soft') throw new RangeError('That move is for the rigid gauge.');
  const vector = directions[dir];
  if (!vector) throw new RangeError('Choose a band or column direction.');
  const target = {col: session.head.col + vector.col, band: session.head.band + vector.band};
  if (!inside(board, target.col, target.band)) {
    return {session: block(session, target, 'edge', dir), ok: false};
  }
  if (!board.isWoven(target.band)) {
    return {session: block(session, target, 'unwoven', dir), ok: false};
  }
  if (board.isTied(target.col, target.band)) {
    return {session: block(session, target, 'tie', dir), ok: false};
  }
  const next = commit(session, {head: target}, reachedGoal(target));
  return {session: next, ok: true};
}

function rigidHoles(pivot, direction) {
  const vector = directions[direction];
  return [{...pivot}, {col: pivot.col + vector.col, band: pivot.band + vector.band}];
}

// A 90° turn pivots on the first hole. The swept lower-right 2×2 must be all
// empty: the pivot, the tail cell and the corner the tail sweeps through. Even
// if both end poses fit, a blocked swept corner refuses the turn.
export function rigidTurnMap(pivot, direction, nextDirection) {
  if (direction === nextDirection || !perpendicular[direction].includes(nextDirection)) return null;
  const tail = rigidHoles(pivot, direction)[1];
  const newTail = rigidHoles(pivot, nextDirection)[1];
  const minCol = Math.min(pivot.col, tail.col, newTail.col);
  const maxCol = Math.max(pivot.col, tail.col, newTail.col);
  const minBand = Math.min(pivot.band, tail.band, newTail.band);
  const maxBand = Math.max(pivot.band, tail.band, newTail.band);
  const swept = [];
  for (let band = minBand; band <= maxBand; band++) {
    for (let col = minCol; col <= maxCol; col++) swept.push({col, band});
  }
  return {pivot: {...pivot}, tail, newTail, swept};
}

export function turnRigid(board, session, nextDirection) {
  if (session.kind !== 'rigid') throw new RangeError('Only the rigid gauge turns on its first hole.');
  const pivot = session.holes[0];
  const map = rigidTurnMap(pivot, session.direction, nextDirection);
  if (!map) return {session: block(session, pivot, 'not-a-turn', nextDirection), ok: false};
  const blocker = map.swept.find(cell => !cellOpen(board, cell.col, cell.band));
  if (blocker) {
    const reason = !inside(board, blocker.col, blocker.band) ? 'edge'
      : !board.isWoven(blocker.band) ? 'unwoven' : 'tie';
    return {session: block(session, blocker, reason, nextDirection, map.swept), ok: false};
  }
  const snapshot = {holes: rigidHoles(pivot, nextDirection), direction: nextDirection};
  const arrived = snapshot.holes.some(reachedGoal);
  return {session: commit(session, snapshot, arrived), ok: true};
}

// Straight step: the whole two-hole gauge shifts one cell along its direction.
export function shiftRigid(board, session, dir) {
  if (session.kind !== 'rigid') throw new RangeError('Only the rigid gauge shifts as a bar.');
  const vector = directions[dir];
  if (!vector) throw new RangeError('Choose a band or column direction.');
  if (dir !== session.direction && dir !== opposite[session.direction]) {
    return {session: block(session, session.holes[0], 'needs-turn', dir), ok: false};
  }
  // Forward along the facing: the old second hole becomes the new first.
  const [first, second] = session.holes;
  if (dir === session.direction) {
    const newSecond = {col: second.col + vector.col, band: second.band + vector.band};
    if (!cellOpen(board, newSecond.col, newSecond.band)) {
      return {session: block(session, newSecond, failReason(board, newSecond), dir), ok: false};
    }
    const snapshot = {holes: [{...second}, newSecond], direction: dir};
    return {session: commit(session, snapshot, snapshot.holes.some(reachedGoal)), ok: true};
  }
  // Reverse: slide toward dir (which faces backward); the old first becomes
  // the new second and a new first appears behind it.
  const newFirst = {col: first.col + vector.col, band: first.band + vector.band};
  if (!cellOpen(board, newFirst.col, newFirst.band)) {
    return {session: block(session, newFirst, failReason(board, newFirst), dir), ok: false};
  }
  const snapshot = {holes: [newFirst, {...first}], direction: dir};
  return {session: commit(session, snapshot, snapshot.holes.some(reachedGoal)), ok: true};
}

function failReason(board, cell) {
  if (!inside(board, cell.col, cell.band)) return 'edge';
  if (!board.isWoven(cell.band)) return 'unwoven';
  return 'tie';
}

function block(session, cell, reason, direction, swept) {
  const entryBlock = {at: {...cell}, reason, direction, swept: swept?.map(c => ({...c})) ?? null, atTime: Date.now()};
  return {...session, blocks: [...session.blocks, entryBlock]};
}

export function backstep(session) {
  if (session.history.length <= 1) return session;
  const history = session.history.slice(0, -1);
  const snapshot = history.at(-1);
  const cells = session.kind === 'soft' ? [snapshot.head] : snapshot.holes;
  return {...session, ...snapshot, arrived: cells.some(reachedGoal), history, blocks: []};
}

// Search from the same mill record the manual needle uses.
function softSearch(board) {
  const start = {...entry};
  const queue = [{cell: start, path: [start]}];
  const seen = new Set([key(start)]);
  while (queue.length) {
    const {cell, path} = queue.shift();
    if (reachedGoal(cell)) return {reachable: true, path};
    for (const vector of Object.values(directions)) {
      const next = {col: cell.col + vector.col, band: cell.band + vector.band};
      if (!cellOpen(board, next.col, next.band) || seen.has(key(next))) continue;
      seen.add(key(next));
      queue.push({cell: next, path: [...path, next]});
    }
  }
  return {reachable: false, path: null, blockers: blockReport(board, seen)};
}

function rigidSearch(board) {
  const startHoles = [{...entry}, {col: entry.col + 1, band: entry.band}];
  if (!cellOpen(board, startHoles[1].col, startHoles[1].band)) {
    return {reachable: false, path: null, blockers: [{...startHoles[1], reason: failReason(board, startHoles[1])}]};
  }
  const encode = node => `${node.direction}|${node.holes.map((cell, index) => `${index}:${key(cell)}`).join(';')}`;
  const root = {direction: 'right', holes: startHoles, parent: null};
  const queue = [root];
  const seen = new Set([encode(root)]);
  const visitedCells = new Set(startHoles.map(key));
  while (queue.length) {
    const current = queue.shift();
    if (current.holes.some(reachedGoal)) {
      const path = [];
      let cursor = current;
      while (cursor) {
        path.unshift({direction: cursor.direction, holes: cursor.holes.map(cell => ({...cell}))});
        cursor = cursor.parent;
      }
      return {reachable: true, path};
    }
    const pivot = current.holes[0];
    for (const nextDirection of [current.direction, opposite[current.direction], ...perpendicular[current.direction]]) {
      let holes = null;
      if (nextDirection === current.direction || nextDirection === opposite[current.direction]) {
        const shifted = shiftRigid(board, asSession(current), nextDirection);
        if (shifted.ok) holes = shifted.session.holes.map(cell => ({...cell}));
      } else {
        const map = rigidTurnMap(pivot, current.direction, nextDirection);
        if (map.swept.every(cell => cellOpen(board, cell.col, cell.band))) {
          holes = rigidHoles(pivot, nextDirection);
        }
      }
      if (!holes) continue;
      const next = {direction: nextDirection, holes, parent: current};
      const nextKey = encode(next);
      if (seen.has(nextKey)) continue;
      seen.add(nextKey);
      holes.forEach(cell => visitedCells.add(key(cell)));
      queue.push(next);
    }
  }
  return {reachable: false, path: null, blockers: blockReport(board, visitedCells)};
}

function asSession(node) {
  return {kind: 'rigid', direction: node.direction, holes: node.holes, history: [], blocks: []};
}

function blockReport(board, seenKeys) {
  const report = [];
  for (let band = 0; band < board.size; band++) {
    for (let col = 0; col < board.size; col++) {
      if (seenKeys.has(key({col, band}))) continue;
      if (!inside(board, col, band)) continue;
      if (!board.isWoven(band)) report.push({col, band, reason: 'unwoven'});
      else if (board.isTied(col, band)) report.push({col, band, reason: 'tie'});
    }
  }
  return report;
}

export function findRoute(board, kind) {
  if (!board.isWoven(entry.band)) {
    return {kind, reachable: false, path: null, reason: 'entry-unwoven', blockers: []};
  }
  const result = kind === 'soft' ? softSearch(board) : rigidSearch(board);
  return {kind, ...result};
}

export function resetNeedle() {
  return null;
}

export const reasonText = Object.freeze({
  edge: 'the cloth edge',
  unwoven: 'a band that is not woven yet',
  tie: 'a tightened knot',
  'needs-turn': 'the rigid gauge must turn on its first hole first',
  'not-a-turn': 'that is not a 90° turn',
});
