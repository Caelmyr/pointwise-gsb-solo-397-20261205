import {buildRows, drafts, getDraft, orders} from './draft.mjs';
import {cards} from './cards.mjs';
import {inspectProof, judge, reportRows, toCsv} from './proof.mjs';
import {format, zero} from './rational.mjs';
import {lineAt, makeWindow, CLOTH_WIDTH} from './geometry.mjs';
import {palette} from './reed.mjs';

const SAVE_KEY = 'thread-harbor/proof/2';
const byId = id => document.getElementById(id);
const node = (tag,text) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
};
const svgNode = tag => document.createElementNS('http://www.w3.org/2000/svg',tag);

const archive = cards.map(card => Object.freeze({
  id:card.id,
  label:`原布样 · ${card.label}`,
  archive:true,
  description:'Original equal-spacing sample kept for reference; each side uses one per pick.',
  warpColors:card.loom.warpColors,
  threading:card.loom.threading,
  lifts:card.goal.lifts,
  carriers:Array.from(card.goal.carriers),
  weftColors:card.loom.weftColors,
  leftUses:card.goal.lifts.map(() => 1),
  rightUses:card.goal.lifts.map(() => 1),
}));

const allDrafts = [...drafts,...archive];
const draftById = id => allDrafts.find(draft => draft.id === id) ?? getDraft(id);
const emptyBuilt = () => ({rows:[],rejected:[],leftLength:zero,rightLength:zero});

let visiblePicks = null;
let face = 'front';
let selectedCrossing = null;
const localSaves = {};

const valueOf = input => input.value.trim() === '' ? undefined : input.value.trim();
const readUses = side => [...document.querySelectorAll(`[data-use="${side}"]`)].map(input => input.value.trim() || '0');
const readStarts = side => [...document.querySelectorAll(`[data-start="${side}"]`)].map(valueOf);
const windowValues = () => ({x0:byId('win-x0').value,x1:byId('win-x1').value,y0:byId('win-y0').value,y1:byId('win-y1').value});

const currentWindow = () => makeWindow(windowValues());

function buildCurrent() {
  const draft = draftById(byId('draft').value);
  const limit = visiblePicks === null ? draft.lifts.length : Math.min(visiblePicks,draft.lifts.length);
  const trimmed = limit < draft.lifts.length
    ? {...draft,lifts:draft.lifts.slice(0,limit),carriers:draft.carriers.slice(0,limit)}
    : draft;
  let built;
  let buildError = null;
  try {
    built = buildRows(trimmed,{
      leftUses:readUses('left').slice(0,limit),
      rightUses:readUses('right').slice(0,limit),
      leftStarts:readStarts('left').slice(0,limit),
      rightStarts:readStarts('right').slice(0,limit),
    });
  } catch (error) {
    buildError = error.message;
    built = emptyBuilt();
  }
  return {draft,built,limit,buildError};
}

function message(text,error=false) {
  const output = byId('notice');
  output.textContent = text;
  output.dataset.error = String(error);
}

function yarnLabel(draft,row,column,side) {
  const onTop = side === 'front' ? row.upper[column] : !row.upper[column];
  return onTop ? `warp end ${column+1} (${draft.warpColors[column]})` : `shuttle ${row.shuttle} (${row.color})`;
}

function populateDrafts() {
  byId('draft').replaceChildren(...allDrafts.map(draft => {
    const option = node('option',draft.label);
    option.value = draft.id;
    return option;
  }));
  byId('draft').value = drafts[0].id;
}

function buildUseEditors(draft) {
  for (const side of ['left','right']) {
    const host = byId(`${side}-uses`);
    host.replaceChildren();
    const table = node('table');
    table.className = 'uses';
    const head = node('tr');
    head.append(node('th','纬次'),node('th','抬综'),node('th','梭'),node('th',`${side === 'left' ? '左' : '右'}起边`),node('th','用量'));
    table.append(head);
    draft.lifts.forEach((mask,pick) => {
      const row = node('tr');
      const lifted = Array.from({length:4},(_,i)=>i+1).filter(group => mask & (1 << (group-1))).join('+');
      const start = node('input');
      start.type = 'number'; start.step = 'any'; start.dataset.start = side; start.dataset.pick = String(pick);
      start.placeholder = '自动';
      const use = node('input');
      use.type = 'number'; use.step = 'any'; use.min = '0'; use.dataset.use = side; use.dataset.pick = String(pick);
      use.value = String(draft[`${side}Uses`][pick] ?? 1);
      const startCell = node('td'); startCell.append(start);
      const useCell = node('td'); useCell.append(use);
      row.append(node('td',String(pick+1)),node('td',lifted),node('td',draft.carriers[pick]),startCell,useCell);
      table.append(row);
    });
    host.append(table);
  }
}

function drawStrip(draft,built) {
  const scaleX = 52, scaleY = 40, pad = 34;
  const values = built.rows.flatMap(row => [row.leftFrom,row.leftTo,row.rightFrom,row.rightTo]).map(v => Number(v.n)/Number(v.d));
  const top = (values.length ? Math.max(...values) : 8) + 0.7;
  const bottom = (values.length ? Math.min(...values) : 0) - 0.7;
  const span = top - bottom || 1;
  const plot = Math.max(150,span*scaleY);
  const height = plot + pad*2;
  const svg = svgNode('svg');
  svg.classList.add('strip-svg');
  svg.setAttribute('viewBox',`0 0 ${CLOTH_WIDTH*scaleX + pad*2} ${height}`);
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Real weft strip with eight warp columns and the ink window');
  const xOf = column => pad + column*scaleX;
  const yOf = value => {
    const numeric = typeof value === 'number' ? value : Number(value.n)/Number(value.d);
    return pad + (top - numeric)*(plot/span);
  };

  for (let column = 0; column <= CLOTH_WIDTH; column++) {
    const rule = svgNode('line');
    rule.setAttribute('x1',String(xOf(column))); rule.setAttribute('x2',String(xOf(column)));
    rule.setAttribute('y1',String(pad)); rule.setAttribute('y2',String(pad+plot));
    rule.setAttribute('stroke','#47564b'); rule.setAttribute('stroke-width','1');
    svg.append(rule);
    if (column < CLOTH_WIDTH) {
      const label = svgNode('text');
      label.setAttribute('x',String(xOf(column)+scaleX/2)); label.setAttribute('y',String(height-10));
      label.setAttribute('text-anchor','middle'); label.setAttribute('class','axis');
      label.textContent = String(column+1);
      svg.append(label);
    }
  }
  for (let step = 0; step <= 8; step++) {
    const at = bottom + span*step/8;
    const rule = svgNode('line');
    rule.setAttribute('x1',String(xOf(0))); rule.setAttribute('x2',String(xOf(CLOTH_WIDTH)));
    rule.setAttribute('y1',String(yOf(at))); rule.setAttribute('y2',String(yOf(at)));
    rule.setAttribute('stroke','#3d4b43'); rule.setAttribute('stroke-width','.7');
    svg.append(rule);
    const label = svgNode('text');
    label.setAttribute('x',String(pad-6)); label.setAttribute('y',String(yOf(at)+4));
    label.setAttribute('text-anchor','end'); label.setAttribute('class','axis');
    label.textContent = format(at);
    svg.append(label);
  }

  for (const row of built.rows) {
    for (let column = 0; column < CLOTH_WIDTH; column++) {
      const shape = svgNode('polygon');
      const left = Number(column), right = left + 1;
      const startLeft = lineAt(row.leftFrom,row.rightFrom,left);
      const startRight = lineAt(row.leftFrom,row.rightFrom,right);
      const endLeft = lineAt(row.leftTo,row.rightTo,left);
      const endRight = lineAt(row.leftTo,row.rightTo,right);
      shape.setAttribute('points',`${xOf(left)},${yOf(startLeft)} ${xOf(right)},${yOf(startRight)} ${xOf(right)},${yOf(endRight)} ${xOf(left)},${yOf(endLeft)}`);
      const onTop = face === 'front' ? row.upper[column] : !row.upper[column];
      shape.setAttribute('fill',palette[onTop ? draft.warpColors[column] : row.color] ?? '#b9ad91');
      shape.setAttribute('fill-opacity','.92');
      shape.setAttribute('stroke','#182620');
      shape.setAttribute('stroke-width','.7');
      shape.dataset.pick = String(row.number);
      shape.dataset.column = String(column+1);
      shape.classList.add('strip-cell');
      shape.setAttribute('role','button');
      shape.setAttribute('tabindex','0');
      shape.setAttribute('aria-label',`Pick ${row.number}, end ${column+1}, ${yarnLabel(draft,row,column,face)} on the ${face}`);
      const choose = () => {
        for (const cell of byId('strip').querySelectorAll('[aria-pressed="true"]')) cell.setAttribute('aria-pressed','false');
        shape.setAttribute('aria-pressed','true');
        selectedCrossing = {number:row.number,column:column+1};
        showCrossing(draft,row.number,column+1);
      };
      shape.addEventListener('click',choose);
      shape.addEventListener('keydown',event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); }
      });
      svg.append(shape);
    }
    const tag = svgNode('text');
    tag.setAttribute('x',String(pad-6)); tag.setAttribute('y',String(yOf(lineAt(row.leftFrom,row.rightFrom,0))+4));
    tag.setAttribute('text-anchor','end'); tag.setAttribute('class','row-tag');
    tag.textContent = `P${row.number}`;
    svg.append(tag);
  }

  try {
    const win = currentWindow();
    const rect = svgNode('rect');
    rect.setAttribute('x',String(xOf(Number(win.x0.n)/Number(win.x0.d))));
    rect.setAttribute('y',String(yOf(win.y1)));
    rect.setAttribute('width',String((Number(win.x1.n)/Number(win.x1.d) - Number(win.x0.n)/Number(win.x0.d))*scaleX));
    rect.setAttribute('height',String((Number(win.y1.n)/Number(win.y1.d) - Number(win.y0.n)/Number(win.y0.d))*scaleY));
    rect.setAttribute('class','ink-window');
    svg.append(rect);
  } catch {}
  const rightTag = svgNode('text');
  rightTag.setAttribute('x',String(xOf(CLOTH_WIDTH)+10));
  rightTag.setAttribute('y',String(pad+12));
  rightTag.setAttribute('class','row-tag');
  rightTag.textContent = face === 'front' ? 'FRONT' : 'BACK';
  svg.append(rightTag);
  byId('strip').replaceChildren(svg);
  stampSelection();
}

function stampSelection() {
  if (!selectedCrossing) return;
  const match = [...byId('strip').querySelectorAll('.strip-cell')].find(cell => Number(cell.dataset.pick) === selectedCrossing.number && Number(cell.dataset.column) === selectedCrossing.column);
  if (match) match.setAttribute('aria-pressed','true');
}

function inspectSafe(draft,built) {
  try { return inspectProof(draft,built.rows,windowValues()); } catch { return null; }
}

function showCrossing(draft,number,column) {
  const {built} = buildCurrent();
  const row = built.rows.find(candidate => candidate.number === number);
  if (!row) { byId('crossing').textContent = 'That pick is not written on the current strip.'; return; }
  const proof = inspectSafe(draft,built);
  const cell = proof?.picks.find(pick => pick.number === number)?.cells[column-1];
  const parts = [
    `Pick ${number}, column ${column}.`,
    `Front: ${yarnLabel(draft,row,column,'front')}.`,
    `Back: ${yarnLabel(draft,row,column,'back')} — the same original pick and the same area.`,
    `This pick used left ${format(row.leftUse)}, right ${format(row.rightUse)}.`,
    `Edges: left ${format(row.leftFrom)}→${format(row.leftTo)}, right ${format(row.rightFrom)}→${format(row.rightTo)}.`,
  ];
  if (cell) {
    const topCentre = (Number(cell.polygon[0].y.n)/Number(cell.polygon[0].y.d) + Number(cell.polygon[1].y.n)/Number(cell.polygon[1].y.d))/2;
    const bottomCentre = (Number(cell.polygon[3].y.n)/Number(cell.polygon[3].y.d) + Number(cell.polygon[2].y.n)/Number(cell.polygon[2].y.d))/2;
    const centreY = (topCentre + bottomCentre)/2;
    const win = proof.window;
    const insideX = 1 >= Number(win.x0.n)/Number(win.x0.d) && 1 <= Number(win.x1.n)/Number(win.x1.d);
    const insideY = centreY >= Number(win.y0.n)/Number(win.y0.d) && centreY <= Number(win.y1.n)/Number(win.y1.d);
    parts.push(`Actual crossing ${format(cell.area)}, ink-window overlap ${format(cell.wet)}. Its centre y ${format(centreY)} is ${insideX && insideY ? 'inside' : 'outside'} the window; the whole block is measured either way.`);
  }
  byId('crossing').textContent = parts.join(' ');
}

function renderLedger(proof) {
  const table = node('table');
  table.className = 'ledger';
  const head = node('tr');
  head.append(node('th','纬'),node('th','列'),node('th','墨窗面积'),node('th','正面纱'),node('th','背面纱'));
  table.append(head);
  for (const pick of proof.picks) {
    for (const cell of pick.cells) {
      if (cell.wet.n === 0n) continue;
      const row = node('tr');
      row.append(
        node('td',String(pick.number)),
        node('td',String(cell.columnNumber)),
        node('td',format(cell.wet)),
        node('td',`${cell.front.yarn} · ${cell.front.color}`),
        node('td',`${cell.back.yarn} · ${cell.back.color}`),
      );
      table.append(row);
    }
  }
  byId('ledger').replaceChildren(table);
}

function renderOrders(draft,built) {
  byId('orders').replaceChildren(...orders.map(order => {
    let outcome;
    try { outcome = judge(order,draft,built.rows,order.window); }
    catch (error) { return node('p',error.message); }
    const panel = node('article');
    panel.className = 'order-card';
    panel.dataset.accepted = String(outcome.accepted);
    panel.append(node('h3',order.label),node('p',order.summary));
    const list = node('ul');
    for (const check of outcome.checks) {
      const item = node('li',`${check.ok ? '✓' : '✗'} ${check.name} — ${check.detail}`);
      item.dataset.ok = String(check.ok);
      list.append(item);
    }
    const verdict = node('output',outcome.accepted ? '通过' : '拒收');
    verdict.className = 'order-verdict';
    panel.append(list,verdict);
    return panel;
  }));
}

function render() {
  const {draft,built,buildError} = buildCurrent();
  const limit = visiblePicks === null ? draft.lifts.length : visiblePicks;
  byId('draft-caption').textContent = draft.description;
  if (buildError) message(buildError,true);
  const proof = inspectSafe(draft,built);
  drawStrip(draft,built);
  if (proof) {
    const perPick = proof.picks.map(pick => `P${pick.number}: ${format(pick.wet)}`).join(' · ');
    byId('window-summary').textContent = `Window x ${format(proof.window.x0)}–${format(proof.window.x1)}, y ${format(proof.window.y0)}–${format(proof.window.y1)}; area ${format(proof.windowArea)}; real ink inside ${format(proof.inkTotal)}. ${perPick}`;
    renderLedger(proof);
  } else {
    byId('window-summary').textContent = 'The window needs positive width and height.';
    byId('ledger').replaceChildren();
  }
  renderOrders(draft,built);
  const rejected = built.rejected.map(item => `P${item.pick}: ${item.reason}`).join(' ');
  const limitText = limit === draft.lifts.length
    ? `All ${draft.lifts.length} picks written.`
    : `First ${limit} of ${draft.lifts.length} picks written; later picks not counted.`;
  byId('rewound').textContent = limitText;
  byId('strip-caption').textContent = `Left finished ${format(built.leftLength)}, right finished ${format(built.rightLength)}.${rejected ? ` ${rejected}` : ''}`;
  for (const button of document.querySelectorAll('[data-face]')) button.setAttribute('aria-pressed',String(button.dataset.face === face));
}

function changed(text) {
  message(text ?? 'Recalculated from the current window and picks.');
  render();
}

function restoreWindow(values) {
  byId('win-x0').value = values.x0;
  byId('win-x1').value = values.x1;
  byId('win-y0').value = values.y0;
  byId('win-y1').value = values.y1;
}

function setWindow(x0,x1,y0,y1) {
  restoreWindow({x0:String(x0),x1:String(x1),y0:String(y0),y1:String(y1)});
  changed('Window replaced; every area and order recomputed.');
}

const snapshot = () => ({
  draft:byId('draft').value,
  leftUses:readUses('left'),
  rightUses:readUses('right'),
  leftStarts:readStarts('left'),
  rightStarts:readStarts('right'),
  window:windowValues(),
  visiblePicks,
});

function selectDraft(id) {
  byId('draft').value = id;
  visiblePicks = null;
  selectedCrossing = null;
  buildUseEditors(draftById(id));
  render();
}

function applySnapshot(record) {
  selectDraft(record.draft);
  const draft = draftById(record.draft);
  visiblePicks = record.visiblePicks ?? null;
  for (let pick = 0; pick < draft.lifts.length; pick++) {
    const left = document.querySelector(`[data-use="left"][data-pick="${pick}"]`);
    const right = document.querySelector(`[data-use="right"][data-pick="${pick}"]`);
    const leftStart = document.querySelector(`[data-start="left"][data-pick="${pick}"]`);
    const rightStart = document.querySelector(`[data-start="right"][data-pick="${pick}"]`);
    if (left) left.value = String(record.leftUses?.[pick] ?? draft.leftUses[pick]);
    if (right) right.value = String(record.rightUses?.[pick] ?? draft.rightUses[pick]);
    if (leftStart) leftStart.value = record.leftStarts?.[pick] ?? '';
    if (rightStart) rightStart.value = record.rightStarts?.[pick] ?? '';
  }
  restoreWindow(record.window);
  render();
}

function readSaved() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch { return {}; }
}

function download() {
  const {draft,built,limit} = buildCurrent();
  let proof;
  try { proof = inspectProof(draft,built.rows,windowValues()); }
  catch (error) { message(error.message,true); return; }
  const win = proof.window;
  const crossingRows = reportRows(draft,built.rows,windowValues()).map(entry => ({
    kind:'crossing',
    pick:entry.pick, column:entry.column, face:entry.face,
    leftUse:format(entry.leftUse), rightUse:format(entry.rightUse),
    leftFrom:format(entry.leftFrom), leftTo:format(entry.leftTo),
    rightFrom:format(entry.rightFrom), rightTo:format(entry.rightTo),
    actualArea:format(entry.actualArea), wetArea:format(entry.wet),
    yarn:entry.yarn, color:entry.color, source:entry.source,
    windowX0:format(win.x0), windowX1:format(win.x1), windowY0:format(win.y0), windowY1:format(win.y1),
    pickContact:format(proof.picks.find(pick => pick.number === entry.pick)?.wet ?? zero),
    leftFinished:format(built.leftLength), rightFinished:format(built.rightLength),
    writtenPicks:limit,
  }));
  const orderRows = orders.map(order => {
    const outcome = judge(order,draft,built.rows,order.window);
    return {
      kind:'order', orderId:order.id, orderName:order.label, accepted:outcome.accepted ? 'PASS' : 'FAIL',
      windowX0:format(win.x0), windowX1:format(win.x1), windowY0:format(win.y0), windowY1:format(win.y1),
      checks:outcome.checks.map(check => `${check.ok ? 'PASS' : 'FAIL'} ${check.name} (${check.detail})`).join(' | '),
    };
  });
  const blob = new Blob([toCsv([...crossingRows,...orderRows])],{type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const anchor = node('a');
  anchor.href = url;
  anchor.download = `${draft.id}-proof.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  message('Downloaded real per-pick uses, face-by-face window areas and order judgments.');
}

function bind() {
  byId('draft').addEventListener('change',() => {
    const draft = draftById(byId('draft').value);
    visiblePicks = null;
    selectedCrossing = null;
    buildUseEditors(draft);
    changed('Draft selected.');
  });
  for (const id of ['win-x0','win-x1','win-y0','win-y1']) {
    byId(id).addEventListener('input',() => changed('Window changed; areas and orders recomputed.'));
  }
  for (const host of ['left-uses','right-uses']) {
    byId(host).addEventListener('input',event => {
      if (event.target.matches('input[data-use],input[data-start]')) changed('Selvedge use changed; rows and orders recomputed.');
    });
  }
  for (const button of document.querySelectorAll('[data-face]')) button.addEventListener('click',() => {
    face = button.dataset.face;
    render();
  });
  byId('rewind').addEventListener('click',() => {
    const limit = visiblePicks === null ? draftById(byId('draft').value).lifts.length : visiblePicks;
    visiblePicks = Math.max(0,limit-1);
    changed('One pick returned; every later pick and order recomputed.');
  });
  byId('restore-picks').addEventListener('click',() => {
    visiblePicks = null;
    changed('All draft picks restored.');
  });
  byId('preset-full').addEventListener('click',() => setWindow(0,8,3,4));
  byId('preset-left').addEventListener('click',() => setWindow(0,4,3,4));
  byId('preset-corner').addEventListener('click',() => setWindow(0,1,'3.125','4.125'));
  byId('save').addEventListener('click',() => {
    const record = snapshot();
    const store = readSaved();
    store[record.draft] = record;
    localStorage.setItem(SAVE_KEY,JSON.stringify(store));
    localSaves[record.draft] = record;
    changed(`Draft ${draftById(record.draft).label} saved; the other draft keeps its own record.`);
  });
  byId('open').addEventListener('click',() => {
    const store = readSaved();
    const id = byId('draft').value;
    if (!store[id]) { message('No saved record for this draft.',true); return; }
    applySnapshot(store[id]);
    message('Saved draft opened.');
  });
  byId('download').addEventListener('click',download);
}

populateDrafts();
buildUseEditors(draftById(byId('draft').value));
restoreWindow({x0:'0',x1:'8',y0:'3',y1:'4'});
bind();
render();
