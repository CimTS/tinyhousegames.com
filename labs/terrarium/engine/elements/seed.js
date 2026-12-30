function canEnter(ctx, x, y) {
  if (!ctx.grid.inBounds(x, y)) return false;
  const target = ctx.registry.byId(ctx.grid.get(x, y));
  if (!target) return false;
  if (target.state === 'empty') return true;
  return target.state === 'liquid' && target.density < 35;
}

export const seed = {
  id: 5,
  name: 'seed',
  color: '#d8b25c',
  density: 35,
  state: 'solid',
  step(ctx, x, y) {
    if (ctx.grid.inBounds(x, y + 1) && ctx.grid.get(x, y + 1) === 4 && ctx.grid.getMeta(x, y + 1) === 1 && ctx.rng() < 0.1) {
      ctx.grid.set(x, y, 6, 0);
      return;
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

export default seed;
