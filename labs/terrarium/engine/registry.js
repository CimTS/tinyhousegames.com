const STATES = new Set(['solid', 'liquid', 'gas', 'empty']);
const NAME_RE = /^[a-z][a-z0-9-]*$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;

export function createRegistry(elements) {
  if (!Array.isArray(elements)) throw new TypeError('elements must be an array');
  const byIdMap = new Map();
  const byNameMap = new Map();
  for (const element of elements) {
    if (!element || typeof element !== 'object') throw new TypeError('element must be an object');
    const { id, name, color, density, state, step } = element;
    if (!Number.isInteger(id) || id < 0 || id > 255) throw new TypeError('id must be an integer in 0..255');
    if (typeof name !== 'string' || !NAME_RE.test(name)) throw new TypeError('name must match ^[a-z][a-z0-9-]*$');
    if (typeof color !== 'string' || !COLOR_RE.test(color)) throw new TypeError('color must be a hex string like #rrggbb');
    if (typeof density !== 'number' || !Number.isFinite(density)) throw new TypeError('density must be a finite number');
    if (!STATES.has(state)) throw new TypeError('state must be solid, liquid, gas, or empty');
    if (step !== undefined && typeof step !== 'function') throw new TypeError('step must be a function');
    if (byIdMap.has(id)) throw new Error(`duplicate id: ${id}`);
    if (byNameMap.has(name)) throw new Error(`duplicate name: ${name}`);
    byIdMap.set(id, element);
    byNameMap.set(name, element);
  }
  const sorted = [...byIdMap.values()].sort((a, b) => a.id - b.id);
  return {
    byId(id) {
      return byIdMap.get(id) ?? null;
    },
    byName(name) {
      return byNameMap.get(name) ?? null;
    },
    list() {
      return Object.freeze([...sorted]);
    },
    get count() {
      return sorted.length;
    },
  };
}
