import {cards,getCard,inspectSample,sample} from './cards.mjs';
import {crossing,inspectCloth} from './cloth.mjs';
import {harnessCount,palette,shed} from './reed.mjs';
import {configureEnd,makeLoom,restore,serialize,storageKey,undo,weave} from './store.mjs';
import {doubleCard,initDoubleWorkshop} from './double/view.mjs';

const allCards = [...cards, doubleCard];
let doubleReady = false;

const byId = id => document.getElementById(id);
let state = makeLoom(cards[0]);
let face = 'front';
let selected = null;

function node(tag,text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function yarnDescription(crossing) {
  return crossing.yarn === 'warp' ? `warp end ${crossing.column}` : `shuttle ${crossing.shuttle} weft`;
}

function feedback(message,error=false) {
  byId('notice').textContent = message;
  byId('notice').dataset.error = String(error);
}

function chooseCard(card) {
  if (card.kind === 'double') {
    byId('single-workshop').hidden = true;
    byId('double-workshop').hidden = false;
    if (!doubleReady) {
      initDoubleWorkshop();
      doubleReady = true;
    }
    return;
  }
  byId('single-workshop').hidden = false;
  byId('double-workshop').hidden = true;
  state = makeLoom(card);
  byId('shuttle').value = 'A';
  byId('edge').value = state.bench.A.side;
  face = 'front';
  selected = null;
}

function renderThreading() {
  byId('threading').replaceChildren(...state.threading.map((harness,column) => {
    const wrapper = node('label',`End ${column+1}`);
    wrapper.style.setProperty('--yarn',palette[state.card.loom.warpColors[column]]);
    const select = node('select');
    select.setAttribute('aria-label',`End ${column+1} harness`);
    select.disabled = state.picks.length > 0;
    for (let g = 0; g < harnessCount; g++) {
      const option = node('option',String(g+1));
      option.value = String(g);
      option.selected = g === harness;
      select.append(option);
    }
    select.addEventListener('change',() => {
      state = configureEnd(state,column,Number(select.value));
      renderFabric();
    });
    wrapper.append(select);
    return wrapper;
  }));
}

function describeCrossing() {
  const pick = state.picks[selected?.row];
  if (!pick) {
    byId('crossing').textContent = 'Select a finished crossing to identify its yarn.';
    return;
  }
  const yarn = crossing(pick,state.card.loom.warpColors,selected.column,face);
  const under = crossing(pick,state.card.loom.warpColors,selected.column,face === 'front' ? 'back' : 'front');
  byId('crossing').textContent = `Pick ${yarn.pick}, end ${yarn.column}. ${yarnDescription(yarn)} (${yarn.color}) above ${yarnDescription(under)} (${under.color}).`;
}

function renderFabric() {
  const raised = shed(state.threading,state.mask);
  const warpColors = state.card.loom.warpColors;
  const expectedPicks = state.card.goal.lifts.length;
  const oppositeFace = face === 'front' ? 'back' : 'front';
  const cloth = inspectCloth(state.picks,warpColors,face);
  const other = inspectCloth(state.picks,warpColors,oppositeFace);
  byId('loom-bar').replaceChildren(...raised.map((open,column) => {
    const item = node('span',String(column+1));
    item.style.setProperty('--yarn',palette[warpColors[column]]);
    item.dataset.open = String(open);
    return item;
  }));
  byId('cloth').replaceChildren(...Array.from({length:expectedPicks},(_,row) => {
    const line = node('li');
    for (let column = 0; column < warpColors.length; column++) {
      const visible = cloth.grid[row]?.[column];
      if (!visible) {
        const empty = node('span');
        empty.className = 'empty-cell';
        empty.setAttribute('aria-hidden','true');
        line.append(empty);
        continue;
      }
      const under = other.grid[row][column];
      const control = node('button');
      control.className = 'cloth-cell';
      control.type = 'button';
      control.dataset.yarn = visible.yarn;
      control.dataset.pick = String(row+1);
      control.dataset.end = String(column+1);
      control.style.setProperty('--top',palette[visible.color]);
      control.style.setProperty('--under',palette[under.color]);
      control.setAttribute('aria-label',`Pick ${row+1}, end ${column+1}, ${yarnDescription(visible)} on top`);
      control.setAttribute('aria-pressed',String(selected?.row === row && selected?.column === column));
      control.addEventListener('click',() => {
        selected = {row,column};
        byId('cloth').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
        control.setAttribute('aria-pressed','true');
        describeCrossing();
      });
      line.append(control);
    }
    return line;
  }));
  byId('progress').textContent = `${state.picks.length} of ${expectedPicks} picks woven`;
  const describeFloat = (label,span) => span ? `${label} ${span.length} · picks ${span.from.pick}–${span.to.pick}, ends ${span.from.column}–${span.to.column}` : `${label} —`;
  byId('warp-float').textContent = describeFloat('Warp float',cloth.warp);
  byId('weft-float').textContent = describeFloat('Weft float',cloth.weft);
  describeCrossing();
  for (const button of document.querySelectorAll('[data-face]')) button.setAttribute('aria-pressed',String(button.dataset.face === face));
}

function renderSample() {
  const goal = state.card.goal;
  byId('target-caption').textContent = `Front pattern · warp floats up to ${goal.warpMax}, weft floats up to ${goal.weftMax}`;
  byId('target').replaceChildren(...sample(state.card).map(row => {
    const line = node('li');
    for (const color of row) {
      const cell = node('span');
      cell.style.setProperty('--color',palette[color]);
      cell.title = color;
      line.append(cell);
    }
    return line;
  }));
  byId('instructions').replaceChildren(...goal.lifts.map((mask,row) => {
    const active = Array.from({length:harnessCount},(_,i) => i+1).filter(group => mask & (1 << (group-1)));
    const instruction = node('li',`Lift ${active.join(' + ')} · shuttle ${goal.carriers[row]}`);
    instruction.dataset.next = String(row === state.picks.length);
    return instruction;
  }));
  const {issues,accepted} = inspectSample(state.card,state.picks,state.bench);
  byId('verdict').dataset.accepted = String(accepted);
  byId('verdict').textContent = accepted ? 'Sample accepted' : state.picks.length < goal.lifts.length ? 'In progress' : 'Review sample';
  const describe = {
    color:item => `Pick ${item.pick}, end ${item.column} should be ${item.expected}; found ${item.actual}.`,
    float:item => `On the ${item.face}, ${item.direction} floats reach ${item.span.length}; the limit is ${item.limit}.`,
    edge:item => `Shuttle ${item.shuttle} should finish on the ${item.expected} edge.`,
  };
  byId('issues').replaceChildren(...issues.filter(issue => issue.kind !== 'count').slice(0,8).map(issue => node('li',describe[issue.kind](issue))));
}

function render() {
  if (state.card.kind === 'double') return;
  byId('card').value = state.card.id;
  for (const box of byId('lifts').querySelectorAll('input')) box.checked = Boolean(state.mask & Number(box.value));
  byId('shuttles').textContent = Object.values(state.bench).map(({id,side,color}) => `Shuttle ${id} · ${side} · ${color}`).join('  /  ');
  byId('undo').disabled = !state.moves.length;
  byId('insert').disabled = state.moves.length >= state.card.goal.lifts.length;
  renderThreading();
  renderFabric();
  renderSample();
}

for (const card of allCards) {
  const option = node('option',card.label);
  option.value = card.id;
  byId('card').append(option);
}
for (let g=0;g<harnessCount;g++) {
  const label = node('label');
  const checkbox = node('input');
  checkbox.type = 'checkbox';
  checkbox.value = String(1 << g);
  checkbox.addEventListener('input',() => {
    state = {...state,mask:state.mask ^ Number(checkbox.value)};
    renderFabric();
  });
  label.append(checkbox,`Harness ${g+1}`);
  byId('lifts').append(label);
}
for (const button of document.querySelectorAll('[data-face]')) button.addEventListener('click',() => {
  face = button.dataset.face;
  renderFabric();
});
byId('card').addEventListener('change',event => {
  const card = allCards.find(candidate => candidate.id === event.target.value);
  chooseCard(card);
  feedback(card.kind === 'double' ? 'Double-layer needle-check sample prepared.' : 'Loom prepared for this card.');
  render();
});
byId('pick-form').addEventListener('submit',event => {
  event.preventDefault();
  const shuttle = byId('shuttle').value;
  try {
    state = weave(state,{mask:state.mask,shuttle,from:byId('edge').value});
    selected = {row:state.picks.length-1,column:0};
    feedback(`Pick ${state.picks.length} woven. Shuttle ${shuttle} is now at the ${state.bench[shuttle].side} edge.`);
    render();
  } catch (error) {feedback(error.message,true);}
});
byId('undo').addEventListener('click',() => {
  state = undo(state);
  selected = null;
  feedback('Last pick removed.');
  render();
});
byId('reset').addEventListener('click',() => {
  chooseCard(state.card);
  feedback('A fresh warp is on the loom.');
  render();
});
const keyFor = card => `${storageKey}/${card.id}`;
byId('save').addEventListener('click',() => {
  localStorage.setItem(keyFor(state.card),serialize(state));
  feedback('Cloth and shuttle positions saved.');
});
byId('restore').addEventListener('click',() => {
  try {
    const saved = restore(localStorage.getItem(keyFor(state.card)));
    state = saved;
    selected = null;
    feedback('Saved loom opened.');
    render();
  } catch (error) {feedback(error.message,true);}
});
render();
