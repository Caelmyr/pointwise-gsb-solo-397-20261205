import {bandCount, entry, goal, pairCount, requiredTies, reinforcementTie, warpColors} from './spec.mjs';
import {hasTie, layerShed, pairEnds, wovenBands} from './loom.mjs';

// One pick restricted to the four ends of its own layer. The two layers are
// recorded separately from the four ends that actually rise and fall.
export function layerGrid(state, layer) {
  const picks = state.picks.filter(pick => pick.layer === layer);
  return picks.map(pick => {
    const sites = layerShed(state.threading, pick.mask, layer);
    return {
      band: pick.band,
      pick,
      cells: sites.map(site => ({
        col: site.col,
        end: site.end,
        raised: site.raised,
        // Outer face: the raised end covers the weft. Inner face: the weft
        // shows wherever that layer's end drops.
        outer: site.raised ? warpColors[site.end] : pick.color,
        inner: site.raised ? pick.color : warpColors[site.end],
        yarn: site.raised ? 'warp' : 'weft',
        yarnColor: site.raised ? warpColors[site.end] : pick.color,
      })),
    };
  });
}

export function bandRows(state, layer) {
  const rows = new Map(layerGrid(state, layer).map(row => [row.band, row]));
  return Array.from({length: bandCount}, (_, band) => rows.get(band) ?? null);
}

// Interlayer cell: a pair of corresponding ends and the two original wefts
// for that band. Colors are kept separately; matching colors never auto-tie.
export function interlayerCell(state, col, band) {
  const {upper, lower} = pairEnds(col);
  const upperPick = state.picks.find(pick => pick.band === band && pick.layer === 'upper');
  const lowerPick = state.picks.find(pick => pick.band === band && pick.layer === 'lower');
  if (!upperPick || !lowerPick) return null;
  const upperRaised = Boolean(upperPick.mask & (1 << state.threading[upper]));
  const lowerRaised = Boolean(lowerPick.mask & (1 << state.threading[lower]));
  return {
    col, band,
    upper: {end: upper, color: warpColors[upper], raised: upperRaised, weftColor: upperPick.color, pick: upperPick.number},
    lower: {end: lower, color: warpColors[lower], raised: lowerRaised, weftColor: lowerPick.color, pick: lowerPick.number},
    tie: hasTie(state, col, band),
  };
}

export function interlayerBoard(state) {
  return Array.from({length: bandCount}, (_, band) =>
    Array.from({length: pairCount}, (_, col) => interlayerCell(state, col, band)));
}

// A knot looks up the warp pair and the two original wefts of that band.
export function inspectTie(state, col, band) {
  const cell = interlayerCell(state, col, band);
  if (!cell) throw new RangeError('That band has not been woven yet.');
  if (!cell.tie) throw new RangeError('There is no knot at this cell.');
  return {
    col, band,
    ends: {upper: cell.upper.end + 1, lower: cell.lower.end + 1},
    upperWeft: {pick: cell.upper.pick, color: cell.upper.weftColor},
    lowerWeft: {pick: cell.lower.pick, color: cell.lower.weftColor},
  };
}

export function describeTie(detail) {
  return `Knot at column ${detail.col + 1}, band ${detail.band + 1}: ends ${detail.ends.upper} and ${detail.ends.lower} cinched over pick ${detail.upperWeft.pick} (${detail.upperWeft.color}) and pick ${detail.lowerWeft.pick} (${detail.lowerWeft.color}).`;
}

export function boardContext(state) {
  const bands = wovenBands(state);
  const tied = new Set(state.ties.map(tie => `${tie.col},${tie.band}`));
  return {
    size: pairCount,
    bands,
    entryBand: entry.band,
    goal: {...goal},
    requiredTies: requiredTies.map(tie => ({...tie})),
    reinforcementTie: {...reinforcementTie},
    isTied: (col, band) => tied.has(`${col},${band}`),
    isWoven: band => bands[band] === true,
  };
}
