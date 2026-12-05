import {palette} from '../reed.mjs';
import {bandCount, carriers, doubleCard, entry, goal, pairCount, plan, reinforcementTie, requiredTies} from './spec.mjs';
import {
  addTie, bandComplete, hasTie, makeDoubleLoom, nextMove, removeTie, restore, serialize,
  setOrder, storageKey, undoPick, weave, wovenBands,
} from './loom.mjs';
import {bandRows, boardContext, describeTie, inspectTie, interlayerBoard} from './inspect.mjs';
import {
  backstep, findRoute, occupies, reasonText, resetNeedle, shiftRigid,
  startNeedle, stepSoft, turnRigid,
} from './needle.mjs';
import {evaluate, orders} from './orders.mjs';
import {downloadReport} from './report.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};

let state = makeDoubleLoom();
let view = 'interlayer';
let selected = null;
let autoRoute = null;

function notice(message, error = false) {
  $('double-notice').textContent = message;
  $('double-notice').dataset.error = String(error);
}

function maskHarnesses(mask) {
  return [1, 2, 3, 4].filter(h => mask & (1 << (h - 1))).join(', ');
}

function renderProgress() {
  const done = state.picks.length;
  $('double-progress').textContent = `${done} of ${plan.length} wefts · ${wovenBands(state).filter(Boolean).length} of ${bandCount} complete bands`;
  const move = nextMove(state);
  if (!move) {
    $('double-next').textContent = 'All eight wefts are woven.';
    $('double-weave').disabled = true;
  } else {
    const carrier = carriers[move.shuttle];
    $('double-next').textContent = `Band ${move.band + 1}, ${move.layer} weft: shuttle ${move.shuttle} (${carrier.color}) departs the ${state.bench[move.shuttle].side} edge and lifts harness ${maskHarnesses(move.mask)}.`;
    $('double-weave').disabled = false;
  }
  $('double-shed').replaceChildren(...[1, 2, 3, 4].map(h => {
    const chip = el('span', `H${h}`);
    chip.dataset.open = String(Boolean(move && move.mask & (1 << (h - 1))));
    chip.className = 'harness-chip';
    return chip;
  }));
}

function isRequired(col, band) {
  return requiredTies.some(t => t.col === col && t.band === band);
}

function cellClasses(col, band) {
  const classes = [];
  if (isRequired(col, band)) classes.push('required-tie');
  if (reinforcementTie.col === col && reinforcementTie.band === band) classes.push('reinforcement-tie');
  if (col === entry.col && band === entry.band) classes.push('entry-cell');
  if (col === goal.col && band === goal.band) classes.push('goal-cell');
  return classes;
}

function needleOnCell(col, band) {
  if (!state.needle) return null;
  if (state.needle.kind === 'soft') {
    return state.needle.head.col === col && state.needle.head.band === band ? 'soft-head' : null;
  }
  const [first, second] = state.needle.holes;
  if (first.col === col && first.band === band) return 'rigid-first';
  if (second.col === col && second.band === band) return 'rigid-second';
  return null;
}

function renderInterlayer() {
  const board = interlayerBoard(state);
  const grid = $('double-grid');
  grid.replaceChildren();
  for (let band = 0; band < bandCount; band++) {
    const row = el('li');
    for (let col = 0; col < pairCount; col++) {
      const cell = board[band][col];
      const button = el('button');
      button.type = 'button';
      button.className = ['d-cell', ...cellClasses(col, band)].join(' ');
      button.dataset.col = String(col);
      button.dataset.band = String(band);
      if (!cell) {
        button.classList.add('unwoven');
        button.append(el('span', '—'));
      } else {
        button.style.setProperty('--upper', palette[cell.upper.raised ? cell.upper.color : cell.upper.weftColor]);
        button.style.setProperty('--lower', palette[cell.lower.raised ? cell.lower.color : cell.lower.weftColor]);
        if (cell.tie) button.classList.add('knotted');
        const marks = [];
        if (cell.tie) marks.push('● knot');
        const needle = needleOnCell(col, band);
        if (needle) {
          button.classList.add(needle);
          marks.push(needle === 'soft-head' ? 'probe' : needle === 'rigid-first' ? 'hole 1' : 'hole 2');
        }
        if (marks.length) button.append(el('span', marks.join(' · ')));
      }
      if (autoRoute?.path) {
        const onPath = autoRoute.path.some(step => {
          const cells = step.head ? [step.head] : step.holes;
          return cells.some(c => c.col === col && c.band === band);
        });
        if (onPath) button.classList.add('route-cell');
      }
      const lastBlock = state.needle?.blocks?.at(-1);
      if (lastBlock && lastBlock.at.col === col && lastBlock.at.band === band) button.classList.add('blocked-cell');
      if (selected?.col === col && selected?.band === band) button.setAttribute('aria-pressed', 'true');
      button.setAttribute('aria-label', `Column ${col + 1}, band ${band + 1}`);
      button.addEventListener('click', () => {
        selected = {col, band};
        renderAll();
      });
      row.append(button);
    }
    grid.append(row);
  }
  $('double-legend').textContent = `● real knot · outlined cells: required ${requiredTies.map(t => `(${t.col + 1},${t.band + 1})`).join(' ')} and reinforcement (${reinforcementTie.col + 1},${reinforcementTie.band + 1}) · mouth (${entry.col + 1},${entry.band + 1}) · goal (${goal.col + 1},${goal.band + 1})`;
  return context;
}

function renderFaceGrid(elementId, layer) {
  const root = $(elementId);
  root.replaceChildren();
  const rows = bandRows(state, layer);
  for (let band = 0; band < bandCount; band++) {
    const row = el('li');
    const data = rows[band];
    for (let col = 0; col < pairCount; col++) {
      const cell = el('span');
      if (!data) {
        cell.className = 'face-empty';
      } else {
        const site = data.cells[col];
        cell.style.setProperty('--color', palette[site.outer]);
        cell.title = `${site.yarn} ${site.yarnColor}`;
      }
      row.append(cell);
    }
    root.append(row);
  }
}

function renderLayerView() {
  const grid = $('double-grid');
  grid.replaceChildren();
  const rows = bandRows(state, view === 'upper' ? 'upper' : 'lower');
  for (let band = 0; band < bandCount; band++) {
    const row = el('li');
    const data = rows[band];
    for (let col = 0; col < pairCount; col++) {
      const cell = el('span');
      cell.className = 'd-cell face-only';
      if (!data) {
        cell.classList.add('unwoven');
        cell.textContent = '—';
      } else {
        const site = data.cells[col];
        cell.style.setProperty('--upper', palette[site.outer]);
        cell.style.setProperty('--lower', palette[site.inner]);
        cell.textContent = site.yarn === 'warp' ? 'end' : 'weft';
      }
      row.append(cell);
    }
    grid.append(row);
  }
}

function renderCellInfo() {
  if (!selected) return;
  const {col, band} = selected;
  const board = interlayerBoard(state);
  const cell = board[band][col];
  const info = $('double-cell-info');
  const crossing = $('double-crossing');
  if (!cell) {
    info.textContent = `Column ${col + 1}, band ${band + 1}: band not woven yet — no needle passage.`;
    crossing.textContent = 'Unwoven bands can never be used as a passage.';
    return;
  }
  info.textContent = `Column ${col + 1}, band ${band + 1}: upper end ${cell.upper.end + 1} (${cell.upper.color}, ${cell.upper.raised ? 'up' : 'down'}) with ${cell.upper.weftColor} weft · lower end ${cell.lower.end + 1} (${cell.lower.color}, ${cell.lower.raised ? 'up' : 'down'}) with ${cell.lower.weftColor} weft.`;
  if (cell.tie) {
    crossing.textContent = describeTie(inspectTie(state, col, band));
  } else {
    crossing.textContent = `No knot here: even matching ${cell.upper.weftColor === cell.lower.weftColor ? 'same-color ' : ''}yarns stay loose until a knot is tied.`;
  }
}

function renderTieControls() {
  const tied = state.ties.map(t => `(${t.col + 1},${t.band + 1})`).join(' ') || 'none';
  const missing = requiredTies.filter(t => !hasTie(state, t.col, t.band)).map(t => `(${t.col + 1},${t.band + 1})`).join(' ');
  $('double-tie-state').textContent = `Knots: ${tied}. Required missing: ${missing || 'none'}. Reinforcement (${reinforcementTie.col + 1},${reinforcementTie.band + 1}): ${hasTie(state, reinforcementTie.col, reinforcementTie.band) ? 'tied' : 'loose'}.`;
  const canTie = selected && bandComplete(state, selected.band) && !hasTie(state, selected.col, selected.band)
    && !(state.needle && occupies(state.needle, selected.col, selected.band));
  const canUntie = selected && hasTie(state, selected.col, selected.band);
  $('double-tie').disabled = !canTie;
  $('double-untie').disabled = !canUntie;
  $('double-undo-pick').disabled = state.moves.length === 0;
}

function renderNeedle() {
  const kind = document.querySelector('input[name="needle-kind"]:checked').value;
  const session = state.needle;
  $('needle-enter').disabled = !bandComplete(state, entry.band) || Boolean(session);
  $('needle-back').disabled = !session || session.history.length <= 1;
  $('needle-reset').disabled = !session;
  $('needle-auto').disabled = !bandComplete(state, entry.band);
  const status = $('needle-status');
  if (!session) {
    status.textContent = `No needle in the cloth. Mouth at column ${entry.col + 1}, band ${entry.band + 1} (${bandComplete(state, entry.band) ? 'woven' : 'not woven yet'}).`;
    return;
  }
  const block = session.blocks.at(-1);
  if (session.arrived) {
    status.textContent = `${session.kind === 'soft' ? 'Soft probe' : 'Rigid gauge'} reached the goal cell (${goal.col + 1},${goal.band + 1}).`;
  } else if (block) {
    const where = `(${block.at.col + 1},${block.at.band + 1})`;
    const extra = block.reason === 'tie' && block.swept ? ` Turn swept ${block.swept.map(c => `(${c.col + 1},${c.band + 1})`).join(' ')}; the corner knot blocks it even though both end poses fit.` : '';
    status.textContent = `Blocked at ${where} by ${reasonText[block.reason] ?? block.reason}.${extra}`;
  } else if (session.kind === 'soft') {
    status.textContent = `Soft probe head at (${session.head.col + 1},${session.head.band + 1}).`;
  } else {
    const [a, b] = session.holes;
    status.textContent = `Rigid gauge holes at (${a.col + 1},${a.band + 1}) and (${b.col + 1},${b.band + 1}), pointing ${session.direction}.`;
  }
  document.querySelectorAll('input[name="needle-kind"]').forEach(radio => {radio.disabled = Boolean(session);});
}

function renderVerdict() {
  const verdict = evaluate(state);
  const out = $('double-verdict');
  out.dataset.accepted = String(verdict.pass);
  const lines = [];
  lines.push(verdict.clothDone ? 'All four bands woven.' : `Only ${verdict.bandsWoven} of 4 bands woven.`);
  lines.push(verdict.missingRequired.length
    ? `Missing required knots: ${verdict.missingRequired.map(t => `(${t.col + 1},${t.band + 1})`).join(' ')}.`
    : 'Both required knots are in place.');
  lines.push(`Soft probe ${verdict.soft.reachable ? 'can' : 'cannot'} reach the goal; rigid gauge ${verdict.rigid.reachable ? 'can' : 'cannot'}.`);
  if (state.order === 'reinforced') lines.push(verdict.reinforced ? 'Reinforcement knot present.' : 'Reinforcement knot missing.');
  if (state.order === 'rigid' && verdict.soft.reachable && !verdict.rigid.reachable) {
    lines.push('Rigid ticket fails: the soft probe passing does not count.');
  }
  lines.push(verdict.pass ? 'Ticket accepted.' : 'Ticket not accepted.');
  out.replaceChildren(...lines.map(line => {
    const p = el('p', line);
    return p;
  }));
}

function renderOrderSelect() {
  const select = $('double-order');
  if (!select.options.length) {
    for (const order of orders) {
      const option = el('option', order.label);
      option.value = order.id;
      select.append(option);
    }
    select.addEventListener('change', () => {
      state = setOrder(state, select.value);
      autoRoute = null;
      renderAll();
    });
  }
  select.value = state.order;
}

function renderTabs() {
  document.querySelectorAll('[data-dview]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.dview === view));
  });
}

function renderAll() {
  renderProgress();
  renderTabs();
  if (view === 'interlayer') renderInterlayer();
  else renderLayerView();
  renderFaceGrid('upper-face', 'upper');
  renderFaceGrid('lower-face', 'lower');
  renderCellInfo();
  renderTieControls();
  renderNeedle();
  renderVerdict();
  renderOrderSelect();
}

function guard(fn) {
  try {
    fn();
    renderAll();
  } catch (error) {
    notice(error.message, true);
  }
}

export function initDoubleWorkshop() {
  $('double-weave').addEventListener('click', () => guard(() => {
    const move = nextMove(state);
    state = weave(state, {shuttle: move.shuttle, from: state.bench[move.shuttle].side, mask: move.mask});
    autoRoute = null;
    notice(`Woven band ${move.band + 1} ${move.layer} weft with shuttle ${move.shuttle}; it rests at the ${state.bench[move.shuttle].side} edge.`);
  }));
  $('double-tie').addEventListener('click', () => guard(() => {
    state = addTie(state, selected.col, selected.band);
    autoRoute = null;
    notice('Knot tightened: the two layers are cinched only inside this cell.');
  }));
  $('double-untie').addEventListener('click', () => guard(() => {
    state = removeTie(state, selected.col, selected.band);
    autoRoute = null;
    notice('Knot undone.');
  }));
  $('double-undo-pick').addEventListener('click', () => guard(() => {
    state = undoPick(state);
    autoRoute = null;
    selected = null;
    notice('Last weft un-woven; the needle was withdrawn.');
  }));
  document.querySelectorAll('[data-dview]').forEach(button => button.addEventListener('click', () => {
    view = button.dataset.dview;
    renderAll();
  }));
  document.querySelectorAll('input[name="needle-kind"]').forEach(radio => radio.addEventListener('change', () => {
    autoRoute = null;
    renderNeedle();
  }));
  $('needle-enter').addEventListener('click', () => guard(() => {
    const kind = document.querySelector('input[name="needle-kind"]:checked').value;
    state = {...state, needle: startNeedle(boardContext(state), kind)};
    autoRoute = null;
    notice(kind === 'soft' ? 'Soft probe entered at the mouth.' : 'Rigid gauge entered with holes at (1,3) and (2,3).');
  }));
  $('needle-reset').addEventListener('click', () => guard(() => {
    state = {...state, needle: resetNeedle()};
    autoRoute = null;
    notice('Needle withdrawn.');
  }));
  $('needle-back').addEventListener('click', () => guard(() => {
    state = {...state, needle: backstep(state.needle)};
    notice('One needle step retracted.');
  }));
  $('needle-auto').addEventListener('click', () => guard(() => {
    const kind = document.querySelector('input[name="needle-kind"]:checked').value;
    autoRoute = findRoute(boardContext(state), kind);
    notice(autoRoute.reachable
      ? `A ${kind} route exists in ${autoRoute.path.length - 1} moves.`
      : `No ${kind} route exists on this weaving and knot layout.`);
    renderAll();
  }));
  document.querySelectorAll('#needle-pad [data-dir]').forEach(button => button.addEventListener('click', () => guard(() => {
    if (!state.needle) throw new RangeError('Enter a needle first.');
    const dir = button.dataset.dir;
    if (state.needle.kind === 'soft') {
      const result = stepSoft(boardContext(state), state.needle, dir);
      state = {...state, needle: result.session};
      if (!result.ok) notice('The probe cannot move there.');
    } else {
      // A perpendicular press turns on the first hole, then shifts one cell.
      // An aligned press simply shifts the whole bar.
      const aligned = dir === state.needle.direction || dir === {left: 'right', right: 'left', up: 'down', down: 'up'}[state.needle.direction];
      if (!aligned) {
        const turn = turnRigid(boardContext(state), state.needle, dir);
        state = {...state, needle: turn.session};
        if (!turn.ok) {
          notice('The rigid gauge cannot pivot there: the swept 2×2 is not all empty.');
        } else {
          const follow = shiftRigid(boardContext(state), state.needle, dir);
          state = {...state, needle: follow.session};
          if (!follow.ok) notice('The pivot worked, but the next cell is blocked.');
        }
      } else {
        const result = shiftRigid(boardContext(state), state.needle, dir);
        state = {...state, needle: result.session};
        if (!result.ok) notice('The rigid gauge cannot make that move.');
      }
    }
    if (state.needle.arrived) notice('Needle tip touched the goal — arrival counts.');
  })));
  $('double-save').addEventListener('click', () => guard(() => {
    localStorage.setItem(storageKey, serialize(state));
    notice('Double-layer sample saved in this browser.');
  }));
  $('double-open').addEventListener('click', () => guard(() => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) throw new RangeError('No saved double-layer sample is present.');
    state = restore(raw);
    selected = null;
    autoRoute = null;
    notice('Saved double-layer sample opened.');
  }));
  $('double-download').addEventListener('click', () => guard(() => {
    downloadReport(state);
    notice('Record downloaded: real wefts, knots, needle routes and the ticket verdict.');
  }));
  $('double-reset').addEventListener('click', () => guard(() => {
    state = makeDoubleLoom();
    selected = null;
    autoRoute = null;
    notice('A fresh double-layer warp is on the loom.');
  }));
  renderAll();
}

export {doubleCard};
