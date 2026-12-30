function canEnter(ctx, x, y) {
  if (!ctx.grid.inBounds(x, y)) return false;
  const target = ctx.registry.byId(ctx.grid.get(x, y));
  if (!target) return false;
  if (target.state === 'empty') return true;
  return target.state === 'liquid' && target.density < 50;
}

export const sand = {
  id: 2,
  name: 'sand',
  color: '#e0c182',
  density: 50,
  state: 'solid',
  step(ctx, x, y) {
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

export default sand;
