function canEnter(ctx, x, y) {
  if (!ctx.grid.inBounds(x, y)) return false;
  const target = ctx.registry.byId(ctx.grid.get(x, y));
  if (!target) return false;
  if (target.state === 'empty') return true;
  return target.state === 'liquid' && target.density < 45;
}

const NEIGHBORS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

export const soil = {
  id: 4,
  name: 'soil',
  color: '#6b4c35',
  density: 45,
  state: 'solid',
  step(ctx, x, y) {
    const waterNeighbors = NEIGHBORS.filter(([dx, dy]) => ctx.grid.inBounds(x + dx, y + dy) && ctx.grid.get(x + dx, y + dy) === 3);
    const waterNeighbor = waterNeighbors.length ? waterNeighbors[Math.floor(ctx.rng() * waterNeighbors.length)] : undefined;
    if (waterNeighbor && ctx.grid.getMeta(x, y) !== 1) {
      ctx.grid.setMeta(x, y, 1);
      if (ctx.rng() < 0.125) {
        ctx.grid.set(x + waterNeighbor[0], y + waterNeighbor[1], 0, 0);
      }
    } else if (ctx.grid.getMeta(x, y) !== 1) {
      const dampNeighbor = NEIGHBORS.some(([dx, dy]) => ctx.grid.inBounds(x + dx, y + dy) && ctx.grid.get(x + dx, y + dy) === 4 && ctx.grid.getMeta(x + dx, y + dy) === 1);
      if (dampNeighbor && ctx.rng() < 0.2) ctx.grid.setMeta(x, y, 1);
    }
    if (canEnter(ctx, x, y + 1)) {
      ctx.move(x, y, x, y + 1);
      return;
    }
    const offsets = ctx.rng() < 0.5 ? [-1, 1] : [1, -1];
    for (const dx of offsets) {
      if (canEnter(ctx, x + dx, y) && canEnter(ctx, x + dx, y + 1)) {
        ctx.move(x, y, x + dx, y + 1);
        return;
      }
    }
  },
};

export default soil;
