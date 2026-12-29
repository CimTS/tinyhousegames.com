export const sprout = {
  id: 6,
  name: 'sprout',
  color: '#58b863',
  density: 20,
  state: 'solid',
  step(ctx, x, y) {
    const meta = ctx.grid.getMeta(x, y);
    if (meta < 6 && ctx.grid.inBounds(x, y - 1) && ctx.grid.get(x, y - 1) === 0 && ctx.rng() < 0.08) {
      ctx.grid.set(x, y - 1, 6, meta + 1);
      ctx.grid.setMeta(x, y, 6);
    }
  },
};

export default sprout;
