// Fixed mill specification for the double-layer needle-check sample card.
// Coordinates are zero-based: (column, band), both in 0..3.

export const pairCount = 4;
export const bandCount = 4;
export const warpWidth = 8;

// Ends 1-4 are the upper layer, ends 5-8 the lower layer. Corresponding ends
// share one harness: end c and end c+4 hang from the same harness number.
export const threading = Object.freeze([0, 1, 2, 3, 0, 1, 2, 3]);
export const warpColors = Object.freeze(['chalk', 'moss', 'flax', 'rust', 'chalk', 'moss', 'flax', 'rust']);

export const carriers = Object.freeze({
  A: {id: 'A', layer: 'upper', color: 'indigo', startSide: 'left'},
  B: {id: 'B', layer: 'lower', color: 'rust', startSide: 'right'},
});

// Upper picks lift harnesses 1, 2, 1, 2; lower picks lift 3, 4, 3, 4.
export const upperMasks = Object.freeze([1, 2, 1, 2]);
export const lowerMasks = Object.freeze([4, 8, 4, 8]);

// Every band is woven upper weft first, then lower weft.
export const plan = Object.freeze(Array.from({length: bandCount}, (_, band) => [
  Object.freeze({band, layer: 'upper', shuttle: 'A', mask: upperMasks[band]}),
  Object.freeze({band, layer: 'lower', shuttle: 'B', mask: lowerMasks[band]}),
]).flat());

export const requiredTies = Object.freeze([
  Object.freeze({col: 0, band: 0}),
  Object.freeze({col: 2, band: 1}),
]);
export const reinforcementTie = Object.freeze({col: 3, band: 3});

// Needle mouth is on the left edge of band 2; goal cell is (3,1).
export const entry = Object.freeze({col: 0, band: 2});
export const goal = Object.freeze({col: 3, band: 1});

export const doubleCard = Object.freeze({
  id: 'double-harbor',
  label: 'Double Harbor · needle-check',
  kind: 'double',
});
