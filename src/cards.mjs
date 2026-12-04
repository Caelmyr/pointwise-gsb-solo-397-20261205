import {inspectCloth} from './cloth.mjs';

const board = (id,label,loom,goal) => Object.freeze({id,label,loom:Object.freeze(loom),goal:Object.freeze(goal)});
const standardEnds = Object.freeze(['chalk','moss','flax','rust','chalk','moss','flax','rust']);

export const cards = Object.freeze([
  board('even-reed','Even Reed',{
    threading:Object.freeze([0,1,2,3,0,1,2,3]), warpColors:standardEnds,
    weftColors:Object.freeze({A:'indigo',B:'rust'}), initialSides:Object.freeze({A:'left',B:'right'}),
  },{
    lifts:Object.freeze([5,10,5,10,5,10]), carriers:'AABABB', warpMax:1, weftMax:1,
    finalSides:Object.freeze({A:'right',B:'left'}),
  }),
  board('harbor-herring','Harbor Herring',{
    threading:Object.freeze([0,2,1,3,3,1,2,0]), warpColors:standardEnds,
    weftColors:Object.freeze({A:'indigo',B:'flax'}), initialSides:Object.freeze({A:'left',B:'right'}),
  },{
    lifts:Object.freeze([9,6,6,9,5,10,10,5]), carriers:'ABBABAAB', warpMax:2, weftMax:4,
    finalSides:Object.freeze({A:'left',B:'right'}),
  }),
]);

export function getCard(id) {
  const result = cards.find(card => card.id === id);
  if (!result) throw new RangeError('Choose an existing sample card.');
  return result;
}

export function sample(card) {
  const {loom,goal} = card;
  return goal.lifts.map((mask, row) => loom.threading.map((harness,column) => mask & (1 << harness) ? loom.warpColors[column] : loom.weftColors[goal.carriers[row]]));
}

export function inspectSample(card,picks,bench) {
  const expected = sample(card);
  const front = inspectCloth(picks,card.loom.warpColors);
  const back = inspectCloth(picks,card.loom.warpColors,'back');
  const issues = [];
  if (picks.length !== expected.length) issues.push({kind:'count',expected:expected.length,actual:picks.length});
  for (const [row,colors] of expected.entries()) {
    if (!front.grid[row]) break;
    for (const [column,color] of colors.entries()) {
      const actual = front.grid[row][column].color;
      if (actual !== color) issues.push({kind:'color',pick:row+1,column:column+1,expected:color,actual});
    }
  }
  for (const [face,cloth] of [['front',front],['back',back]]) {
    for (const [direction,limit] of [['warp',card.goal.warpMax],['weft',card.goal.weftMax]]) {
      const span = cloth[direction];
      if (span?.length > limit) issues.push({kind:'float',face,direction,limit,span});
    }
  }
  if (picks.length === expected.length) {
    for (const [id,side] of Object.entries(card.goal.finalSides)) {
      if (bench[id].side !== side) issues.push({kind:'edge',shuttle:id,expected:side,actual:bench[id].side});
    }
  }
  return {accepted:issues.length === 0, issues};
}
