import {warpWidth} from './reed.mjs';

export function crossing(pick, warpColors, column, face='front') {
  if (!Number.isInteger(column) || column < 0 || column >= warpWidth) throw new RangeError('Choose a column on the cloth.');
  if (face !== 'front' && face !== 'back') throw new RangeError('Choose the front or back.');
  const isWarp = face === 'front' ? pick.upper[column] : !pick.upper[column];
  const yarn = isWarp ? 'warp' : 'weft';
  const shuttle = isWarp ? null : pick.shuttle;
  const color = isWarp ? warpColors[column] : pick.color;
  return {pick:pick.number,column:column + 1,yarn,shuttle,color};
}

function runs(lines, yarn) {
  const stretches = [];
  for (const line of lines) {
    let start = null;
    for (let i = 0; i <= line.length; i++) {
      if (line[i]?.yarn === yarn) start ??= i;
      else if (start !== null) {
        stretches.push({length:i-start,from:line[start],to:line[i-1]});
        start = null;
      }
    }
  }
  return stretches;
}

function longest(runs) {
  return runs.reduce((best, candidate) => !best || candidate.length > best.length ? candidate : best,null);
}

export function inspectCloth(picks, warpColors, face='front') {
  const grid = picks.map(pick => Array.from({length:warpWidth},(_,column) => crossing(pick,warpColors,column,face)));
  const columns = Array.from({length:warpWidth},(_,column) => grid.map(row => row[column]));
  const warpRuns = runs(columns,'warp');
  const weftRuns = runs(grid,'weft');
  return {grid,warpRuns,weftRuns,warp:longest(warpRuns),weft:longest(weftRuns)};
}
