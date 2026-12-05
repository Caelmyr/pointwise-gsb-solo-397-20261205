import assert from 'node:assert/strict';
import test from 'node:test';
import {buildRows, drafts, getDraft, orders} from '../src/draft.mjs';
import {inspectProof, judge, locate, reportRows} from '../src/proof.mjs';
import {format, q} from '../src/rational.mjs';

const [straight, oblique] = drafts;
const full = {x0:0,x1:8,y0:3,y1:4};
const leftFour = {x0:0,x1:4,y0:3,y1:4};
const corner = {x0:0,x1:1,y0:'3.125',y1:'4.125'};
const rowsOf = draft => buildRows(draft).rows;
const proofOf = (draft,window=full) => inspectProof(draft,rowsOf(draft),window);
const wet = (proof,pick) => format(proof.picks[pick-1].wet);
const columnWet = (proof,pick,column) => format(proof.picks[pick-1].cells[column-1].wet);
const accepts = (id,draft,window=full) => judge(orders.find(order => order.id === id),draft,rowsOf(draft),window).accepted;

test('both drafts share the same standard threading, lifts and AABABB order', () => {
  assert.deepEqual(straight.threading,[0,1,2,3,0,1,2,3]);
  assert.deepEqual(straight.lifts,[5,10,5,10,5,10]);
  assert.deepEqual(straight.carriers,['A','A','B','A','B','B']);
  assert.deepEqual(oblique.threading,straight.threading);
});

test('every pick uses one on the left and the rows chain forward independently', () => {
  const built = buildRows(straight);
  assert.deepEqual(built.rows.map(row => [format(row.leftFrom),format(row.leftTo)]),[['0','1'],['1','2'],['2','3'],['3','4'],['4','5'],['5','6']]);
  assert.deepEqual(built.rows.map(row => [format(row.rightFrom),format(row.rightTo)]),[['0','1'],['1','2'],['2','3'],['3','4'],['4','5'],['5','6']]);
});

test('the straight draft finishes 6 on the left and 6 on the right', () => {
  const built = buildRows(straight);
  assert.equal(format(built.leftLength),'6');
  assert.equal(format(built.rightLength),'6');
});

test('the oblique draft finishes 6 on the left and 8 on the right', () => {
  const built = buildRows(oblique);
  assert.equal(format(built.leftLength),'6');
  assert.equal(format(built.rightLength),'8');
  assert.deepEqual(built.rows.map(row => [format(row.rightFrom),format(row.rightTo)]),[['0','1'],['1','2'],['2','5'],['5','6'],['6','7'],['7','8']]);
});

test('full window 3–4: straight puts all 8 on pick 4', () => {
  const proof = proofOf(straight);
  assert.equal(wet(proof,4),'8');
  assert.equal(format(proof.inkTotal),'8');
});

test('full window 3–4: oblique splits 6 on pick 3 and 2 on pick 4', () => {
  const proof = proofOf(oblique);
  assert.equal(wet(proof,3),'6');
  assert.equal(wet(proof,4),'2');
  assert.equal(format(proof.inkTotal),'8');
});

test('oblique pick 3 covers 0.125, 0.375, 0.625, 0.875 then a full 1 in the last four columns', () => {
  const proof = proofOf(oblique);
  assert.deepEqual(proof.picks[2].cells.map(cell => format(cell.wet)),['0.125','0.375','0.625','0.875','1','1','1','1']);
});

test('a window over the left four columns gives 2 to each of picks 3 and 4', () => {
  const proof = proofOf(oblique,leftFour);
  assert.equal(wet(proof,3),'2');
  assert.equal(wet(proof,4),'2');
  assert.equal(format(proof.inkTotal),'4');
});

test('the corner window catches 0.03125 in oblique pick 3 column 1 without the centre being inside', () => {
  const proof = proofOf(oblique,corner);
  assert.equal(columnWet(proof,3,1),'0.03125');
  const cells = proof.picks[2].cells;
  const centreY = (Number(cells[0].polygon[0].y.n)/Number(cells[0].polygon[0].y.d) + Number(cells[0].polygon[2].y.n)/Number(cells[0].polygon[2].y.d))/2;
  assert.ok(centreY < 3.125,`cell centre ${centreY} must sit below the window`);
});

test('the straight corner sampling also touches only its top row', () => {
  const proof = proofOf(straight,corner);
  assert.equal(wet(proof,4),'0.875');
  assert.equal(wet(proof,5),'0.125');
});

test('the identification order accepts only the straight draft', () => {
  assert.equal(accepts('label',straight),true);
  assert.equal(accepts('label',oblique),false);
});

test('the rework order accepts the oblique draft and rejects the straight one', () => {
  assert.equal(accepts('rework',oblique),true);
  assert.equal(accepts('rework',straight),false);
});

test('the rework order reads per-pick contact, never total window ink', () => {
  const outcome = judge(orders.find(order => order.id === 'rework'),oblique,rowsOf(oblique),full);
  const contact = outcome.checks.find(check => check.name === '第三纬接触 ≥ 6');
  assert.equal(contact.ok,true);
  const cap = outcome.checks.find(check => check.name === '第三纬第一列 ≤ 0.125');
  assert.equal(cap.ok,true);
});

test('the length-limited rework order rejects the oblique draft on its 8 right selvedge', () => {
  assert.equal(accepts('rework-length',straight),false);
  assert.equal(accepts('rework-length',oblique),false);
  assert.equal(accepts('rework-length',oblique),false);
  const outcome = judge(orders.find(order => order.id === 'rework-length'),oblique,rowsOf(oblique),full);
  assert.ok(outcome.checks.some(check => !check.ok && check.name.includes('7.5')));
});

test('a changed window recomputes every area', () => {
  const before = proofOf(oblique,full);
  const after = proofOf(oblique,leftFour);
  assert.equal(wet(before,3),'6');
  assert.equal(wet(after,3),'2');
  assert.equal(format(after.inkTotal),'4');
});

test('a zero use leaves the pick unwritten and stops the chain', () => {
  const built = buildRows(oblique,{leftUses:[1,1,1,1,1,1],rightUses:[1,1,0,1,1,1]});
  assert.equal(built.rows.length,2);
  assert.equal(built.rejected[0].pick,3);
  assert.equal(format(built.rightLength),'2');
});

test('a start edge that misses the previous end leaves the pick unwritten', () => {
  const built = buildRows(straight,{leftUses:[1,1,1,1,1,1],rightUses:[1,1,1,1,1,1],leftStarts:[undefined,undefined,'2.5']});
  assert.equal(built.rows.length,2);
  assert.equal(built.rejected[0].pick,3);
});

test('a returned pick drops every later row from the strip and the account', () => {
  const rows = rowsOf(oblique).slice(0,3);
  const proof = inspectProof(oblique,rows,full);
  assert.deepEqual(proof.picks.map(pick => pick.number),[1,2,3]);
  assert.equal(format(proof.inkTotal),'6');
  assert.equal(judge(orders.find(order => order.id === 'label'),oblique,rows,full).accepted,false);
});

test('matching start edges are accepted and written in order', () => {
  const built = buildRows(straight,{leftUses:[1,1,1,1,1,1],rightUses:[1,1,1,1,1,1],leftStarts:['0','1','2','3','4','5']});
  assert.equal(built.rows.length,6);
  assert.equal(built.rejected.length,0);
});

test('resolving a click on the strip finds the real crossing', () => {
  const found = locate(rowsOf(oblique),3.2,3.5);
  assert.ok(found);
  assert.equal(found.row.number,3);
  assert.equal(found.column,3);
});

test('the downloadable account keeps warp and weft yarns separate on both faces', () => {
  const rowsData = reportRows(oblique,rowsOf(oblique),full);
  const pick3 = rowsData.filter(entry => entry.pick === 3 && entry.column === 5);
  assert.equal(pick3.length,2);
  const front = pick3.find(entry => entry.face === 'front');
  const back = pick3.find(entry => entry.face === 'back');
  assert.notEqual(front.yarn,back.yarn);
  assert.equal(front.wet.n,back.wet.n);
  assert.equal(front.wet.d,back.wet.d);
});

test('back-face lookup uses the same original pick and the same area', () => {
  const proof = proofOf(oblique);
  const cell = proof.picks[2].cells[0];
  assert.equal(format(cell.wet),'0.125');
  assert.equal(cell.front.yarn,cell.back.yarn === 'warp' ? 'weft' : 'warp');
});

test('both drafts are independently addressable', () => {
  assert.deepEqual(drafts.map(draft => draft.id),['straight-run','oblique-row']);
  assert.equal(getDraft('straight-run').rightUses[2],1);
  assert.equal(getDraft('oblique-row').rightUses[2],3);
});
