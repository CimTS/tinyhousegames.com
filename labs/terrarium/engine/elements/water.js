function canEnter(ctx, x, y) {
  if (!ctx.grid.inBounds(x, y)) return false;
  const target = ctx.registry.byId(ctx.grid.get(x, y));
  return target !== null && target.state === 'empty';
}

function tryOffsets(ctx, x, y, offsets) {
  for (const [dx, dy] of offsets) {
    if (canEnter(ctx, x + dx, y + dy)) {
      ctx.move(x, y, x + dx, y + dy);
      return true;
    }
  }
  return false;
}

export const water = {
  id: 3,
  name: 'water',
  color: '#4da6d6',
  density: 10,
  state: 'liquid',
  step(ctx, x, y) {
    if (canEnter(ctx, x, y + 1)) {
      ctx.move(x, y, x, y + 1);
      return;
    }
    const diag = ctx.rng() < 0.5 ? [[-1, 1], [1, 1]] : [[1, 1], [-1, 1]];
    if (tryOffsets(ctx, x, y, diag)) return;
    if (!ctx.grid.inBounds(x - 1, y + 1) || !ctx.grid.inBounds(x + 1, y + 1)) return;
    const side = ctx.rng() < 0.5 ? [[-1, 0], [1, 0]] : [[1, 0], [-1, 0]];
    tryOffsets(ctx, x, y, side);
  },
};

export default water;
