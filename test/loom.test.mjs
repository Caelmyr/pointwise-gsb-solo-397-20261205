import assert from 'node:assert/strict';
import test from 'node:test';
import {checkThreading,fitEnd,shed,validMask} from '../src/reed.mjs';
import {moveShuttle,shuttles} from '../src/shuttles.mjs';
import {insertPick} from '../src/picks.mjs';
import {crossing,inspectCloth} from '../src/cloth.mjs';
import {cards,getCard,inspectSample,sample} from '../src/cards.mjs';
import {configureEnd,makeLoom,replay,restore,serialize,undo,weave} from '../src/store.mjs';

const [even,herring] = cards;
const sides = {A:'left',B:'right'};
const bench = () => shuttles({A:'indigo',B:'indigo'},sides);
const first = {mask:5,shuttle:'A',from:'left'};
const insert = (moves=[],action=first) => insertPick(even.loom.threading,bench(),moves,action,6);
const woven = card => [...card.goal.carriers].reduce((state,shuttle,index) => weave(state,{mask:card.goal.lifts[index],shuttle,from:state.bench[shuttle].side}),makeLoom(card));

// Reed and corresponding harnesses.
test('multiple warp ends on one harness rise together',() => {
  assert.deepEqual(shed(even.loom.threading,1),[true,false,false,false,true,false,false,false]);
});
test('mirrored threading lifts the two edge pairs',() => {
  assert.deepEqual(shed(herring.loom.threading,9),[true,false,false,true,true,false,false,true]);
});
test('thread fitting edits only the requested end',() => {
  const updated = fitEnd(even.loom.threading,0,3);
  assert.deepEqual(updated,[3,1,2,3,0,1,2,3]);
  assert.equal(even.loom.threading[0],0);
});
test('invalid threading and invalid lift mask are rejected',() => {
  assert.throws(() => checkThreading([0,1,2]),/eight warp/);
  assert.throws(() => fitEnd(even.loom.threading,0,4),/harnesses/);
  assert.throws(() => shed(even.loom.threading,16),/valid set/);
});
test('fully closed and fully raised sheds are valid',() => {
  assert.equal(validMask(0),true);
  assert.equal(validMask(15),true);
  assert.deepEqual(shed(even.loom.threading,15),Array(8).fill(true));
});

// Independent carriers and physical ends.
test('the two carriers begin at independent edges',() => {
  const carriers = bench();
  assert.deepEqual([carriers.A.side,carriers.B.side],['left','right']);
});
test('a crossing changes only the shuttle that actually moved',() => {
  const initial = bench();
  const result = moveShuttle(initial,'A','left');
  assert.equal(result.bench.B,initial.B);
  assert.deepEqual([result.bench.A.side,result.bench.B.side,initial.A.side],['right','right','left']);
});
test('a second departure from the original edge is refused',() => {
  const moved = moveShuttle(bench(),'A','left');
  assert.throws(() => moveShuttle(moved.bench,'A','left'),/at the right/);
  assert.equal(moved.bench.A.side,'right');
});
test('color does not merge two carrier identities',() => {
  const initial = moveShuttle(bench(),'A','left');
  const next = moveShuttle(initial.bench,'B','right');
  assert.deepEqual([initial.passage.id,next.passage.id,initial.passage.color,next.passage.color],['A','B','indigo','indigo']);
});
test('wrong shuttle, edge or color is rejected',() => {
  assert.throws(() => moveShuttle(bench(),'C','left'),/Choose shuttle/);
  assert.throws(() => moveShuttle(bench(),'B','lower'),/departure edge/);
  assert.throws(() => shuttles({A:'invisible',B:'rust'},sides),/needs a color/);
});

// Pick history records yarn order before moving on.
test('a committed pick records actual order across all warp ends',() => {
  const {picks} = insert();
  assert.deepEqual(picks[0].upper,[true,false,true,false,true,false,true,false]);
  assert.deepEqual([picks[0].shuttle,picks[0].from,picks[0].to],['A','left','right']);
});
test('a fully lowered shed records the inserted weft above all ends',() => {
  const {picks} = insert([],{mask:0,shuttle:'B',from:'right'});
  assert.deepEqual(picks[0].upper,Array(8).fill(false));
});
test('later opening the opposite shed does not rewrite an earlier pick',() => {
  const {picks,bench:updated} = insert();
  const next = insertPick(even.loom.threading,updated,picks,{mask:10,shuttle:'A',from:'right'},6);
  assert.deepEqual(next.picks[0].upper,[true,false,true,false,true,false,true,false]);
  assert.equal(next.picks[1].upper[0],false);
});
test('over-capacity insertion leaves every pick unchanged',() => {
  const full = woven(even);
  assert.throws(() => insertPick(full.threading,full.bench,full.picks,first,6),/all its picks/);
  assert.equal(full.picks.length,6);
});
test('insert returns the parked edge and appends one independent record',() => {
  const source = [];
  const next = insert(source);
  assert.deepEqual([source.length,next.picks.length,next.picks[0].number,next.bench.A.side],[0,1,1,'right']);
});

// Front, back and contiguous floating yarn.
test('an equal-color crossing still exposes a different yarn on each face',() => {
  const {picks} = insert();
  const colors = Array(8).fill('indigo');
  const front = crossing(picks[0],colors,0,'front');
  const back = crossing(picks[0],colors,0,'back');
  assert.deepEqual([front.color,front.yarn,back.color,back.yarn,back.shuttle],['indigo','warp','indigo','weft','A']);
});
test('even weave shows complementary yarn at the same column',() => {
  const {picks} = insert();
  assert.equal(crossing(picks[0],even.loom.warpColors,1,'front').yarn,'weft');
  assert.equal(crossing(picks[0],even.loom.warpColors,1,'back').yarn,'warp');
});
test('warp float counts a trailing vertical segment touching the cloth edge',() => {
  let loom = makeLoom(even);
  for (const from of ['left','right','left']) loom = weave(loom,{mask:1,shuttle:'A',from});
  const float = inspectCloth(loom.picks,even.loom.warpColors).warp;
  assert.deepEqual([float.length,float.from.pick,float.to.pick,float.from.column],[3,1,3,1]);
});
test('weft float records the last actual end of a full-width run',() => {
  const {picks} = insert([],{mask:0,shuttle:'B',from:'right'});
  const float = inspectCloth(picks,even.loom.warpColors).weft;
  assert.deepEqual([float.length,float.from.column,float.to.column],[8,1,8]);
});
test('empty cloth has no artificial runs',() => {
  const cloth = inspectCloth([],even.loom.warpColors);
  assert.deepEqual([cloth.grid,cloth.warpRuns,cloth.weftRuns,cloth.warp,cloth.weft],[[],[],[],null,null]);
});

// Independent color, float and edge checks.
test('even card accepts the six woven picks',() => {
  const model = woven(even);
  assert.deepEqual(inspectSample(even,model.picks,model.bench),{accepted:true,issues:[]});
});
test('herring card accepts both faces and eight real picks',() => {
  const model = woven(herring);
  assert.equal(inspectSample(herring,model.picks,model.bench).accepted,true);
  assert.equal(inspectCloth(model.picks,herring.loom.warpColors).weft.length,4);
});
test('matching colors do not excuse a strict float limit',() => {
  const model = woven(herring);
  const stricter = {...herring,goal:{...herring.goal,weftMax:3}};
  const outcome = inspectSample(stricter,model.picks,model.bench);
  assert.equal(outcome.accepted,false);
  assert.ok(outcome.issues.every(issue => issue.kind === 'float' && issue.span.length === 4));
});
test('an unfinished target cannot pass the sample',() => {
  const model = makeLoom(even);
  assert.deepEqual(inspectSample(even,model.picks,model.bench).issues,[{kind:'count',expected:6,actual:0}]);
});
test('a wrong front color points to its original pick and end',() => {
  const {picks,bench:updated} = insert([],{mask:0,shuttle:'A',from:'left'});
  const outcome = inspectSample(even,picks,updated);
  assert.ok(outcome.issues.some(issue => issue.kind === 'color' && issue.pick === 1 && issue.column === 1 && issue.expected === sample(even)[0][0]));
});

// Whole-session replay and saved loom.
test('saved loom roundtrips its entire real state',() => {
  const model = woven(herring);
  assert.deepEqual(restore(serialize(model)),model);
});
test('undo returns the last carrier to its actual edge',() => {
  const firstDone = weave(makeLoom(even),first);
  const two = weave(firstDone,{mask:10,shuttle:'A',from:'right'});
  const previous = undo(two);
  assert.deepEqual([previous.picks.length,previous.bench.A.side,previous.bench.B.side],[1,'right','right']);
  assert.deepEqual(previous.picks,firstDone.picks);
});
test('invalid saved tail refuses the whole imported history',() => {
  const current = weave(makeLoom(even),first);
  const broken = JSON.parse(serialize(current));
  broken.moves.push({...first,mask:10});
  const original = serialize(current);
  assert.throws(() => restore(JSON.stringify(broken)),/at the right/);
  assert.equal(serialize(current),original);
});
test('a saved shed is independent of the woven rows',() => {
  const built = {...weave(makeLoom(even),first),mask:10};
  const restored = restore(serialize(built));
  assert.equal(restored.mask,10);
  assert.equal(restored.picks[0].mask,5);
  assert.equal(restored.bench.A.side,'right');
});
test('new threading cannot alter woven picks in the current loom',() => {
  const setup = configureEnd(makeLoom(getCard('even-reed')),0,3);
  const ready = weave(setup,first);
  assert.equal(ready.picks[0].upper[0],false);
  assert.throws(() => configureEnd(ready,0,0),/Unweave/);
  assert.equal(replay(ready.card,ready.threading,ready.moves).picks[0].upper[0],false);
});
