export function stepWorld(grid, registry, rng, options = {}) {
  const tick = options.tick ?? 0;
  const moved = new Uint8Array(grid.width * grid.height);
  moved.fill(0);

  function markMoved(tx, ty) {
    if (grid.inBounds(tx, ty)) moved[grid.index(tx, ty)] = 1;
  }
  function isMoved(tx, ty) {
    return grid.inBounds(tx, ty) ? moved[grid.index(tx, ty)] === 1 : false;
  }
  function move(x1, y1, x2, y2) {
    if (!grid.inBounds(x1, y1) || !grid.inBounds(x2, y2)) return false;
    const cell = grid.get(x1, y1);
    const other = grid.get(x2, y2);
    grid.set(x1, y1, other);
    grid.set(x2, y2, cell);
    const meta = grid.getMeta(x1, y1);
    const otherMeta = grid.getMeta(x2, y2);
    grid.setMeta(x1, y1, otherMeta);
    grid.setMeta(x2, y2, meta);
    markMoved(x1, y1);
    markMoved(x2, y2);
    return true;
  }
  const ctx = { grid, registry, rng, tick, markMoved, isMoved, move };

  for (let y = grid.height - 1; y >= 0; y--) {
    const leftToRight = rng() < 0.5;
    for (let i = 0; i < grid.width; i++) {
      const x = leftToRight ? i : grid.width - 1 - i;
      if (moved[grid.index(x, y)] === 1) continue;
      const element = registry.byId(grid.get(x, y));
      if (element && typeof element.step === 'function') {
        element.step(ctx, x, y);
      }
    }
  }
  return tick + 1;
}
