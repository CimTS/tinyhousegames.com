export function createSeededRng(seed) {
  let state = seed >>> 0;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGrid(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new TypeError('width and height must be positive integers');
  }
  const cells = new Uint8Array(width * height);
  const meta = new Uint8Array(width * height);
  function inBounds(x, y) {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < width && y >= 0 && y < height;
  }
  function index(x, y) {
    return y * width + x;
  }
  function get(x, y) {
    return inBounds(x, y) ? cells[index(x, y)] : 0;
  }
  function set(x, y, id, metaValue) {
    if (!inBounds(x, y)) return;
    cells[index(x, y)] = id;
    if (metaValue !== undefined) meta[index(x, y)] = metaValue;
  }
  function getMeta(x, y) {
    return inBounds(x, y) ? meta[index(x, y)] : 0;
  }
  function setMeta(x, y, value) {
    if (!inBounds(x, y)) return;
    meta[index(x, y)] = value;
  }
  function swap(x1, y1, x2, y2) {
    if (!inBounds(x1, y1) || !inBounds(x2, y2)) return;
    const i1 = index(x1, y1);
    const i2 = index(x2, y2);
    const cell = cells[i1];
    cells[i1] = cells[i2];
    cells[i2] = cell;
    const m = meta[i1];
    meta[i1] = meta[i2];
    meta[i2] = m;
  }
  function clear() {
    cells.fill(0);
    meta.fill(0);
  }
  return { width, height, cells, meta, inBounds, index, get, set, getMeta, setMeta, swap, clear };
}
