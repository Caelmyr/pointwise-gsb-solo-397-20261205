export const warpWidth = 8;
export const harnessCount = 4;
export const allHarnesses = (1 << harnessCount) - 1;
export const palette = Object.freeze({chalk:'#e4d7b8', moss:'#859875', rust:'#b34e39', flax:'#d4b571', indigo:'#455676'});

export function validMask(mask) {
  return Number.isInteger(mask) && mask >= 0 && mask <= allHarnesses;
}

export function checkThreading(threading) {
  if (!Array.isArray(threading) || threading.length !== warpWidth || threading.some(harness => !Number.isInteger(harness) || harness < 0 || harness >= harnessCount)) {
    throw new RangeError('Assign all eight warp ends to harnesses 1–4.');
  }
  return threading.slice();
}

export function fitEnd(threading, column, harness) {
  if (!Number.isInteger(column) || column < 0 || column >= warpWidth) throw new RangeError('Pick an existing warp end.');
  const edited = threading.slice();
  edited[column] = harness;
  return checkThreading(edited);
}

export function shed(threading, mask) {
  const sites = checkThreading(threading);
  if (!validMask(mask)) throw new RangeError('Choose a valid set of harnesses.');
  return sites.map(harness => Boolean(mask & (1 << harness)));
}
