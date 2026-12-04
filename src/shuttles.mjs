import {palette} from './reed.mjs';

export const carriers = Object.freeze(['A','B']);
export const edges = Object.freeze(['left','right']);

export function shuttles(colors, sides) {
  return Object.fromEntries(carriers.map(id => {
    const color = colors?.[id];
    const side = sides?.[id];
    if (!Object.hasOwn(palette, color) || !edges.includes(side)) throw new RangeError(`Shuttle ${id} needs a color and an edge.`);
    return [id,{id,color,side}];
  }));
}

export function moveShuttle(bench, id, departure) {
  if (!carriers.includes(id)) throw new RangeError('Choose shuttle A or B.');
  if (!edges.includes(departure)) throw new RangeError('Choose a departure edge.');
  const carrier = bench[id];
  if (departure !== carrier.side) throw new RangeError(`Shuttle ${id} is at the ${carrier.side} edge.`);
  const arrival = departure === 'left' ? 'right' : 'left';
  return {bench:{...bench,[id]:{...carrier,side:arrival}}, passage:{id,color:carrier.color,departure,arrival}};
}
