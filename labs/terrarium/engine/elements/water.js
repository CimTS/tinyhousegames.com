function canEnter(ctx, x, y) {
  if (!ctx.grid.inBounds(x, y)) return false;
  const target = ctx.registry.byId(ctx.grid.get(x, y));
  return target !== null && target.state === 'empty';
}

function findSideEmpty(ctx, x, y, dir) {
  let tx = x + dir;
  while (ctx.grid.inBounds(tx, y) && ctx.grid.get(tx, y) === 6) {
    tx += dir;
  }
  return ctx.grid.inBounds(tx, y) && ctx.grid.get(tx, y) === 0 ? tx : -1;
}

function moveDown(ctx, x, y, dx, dy) {
  ctx.grid.setMeta(x, y, 0);
  ctx.move(x, y, x + dx, y + dy);
}

function moveSide(ctx, x, y, dir) {
  const tx = findSideEmpty(ctx, x, y, dir);
  if (tx === -1) {
    ctx.grid.setMeta(x, y, 0);
    return;
  }
  ctx.grid.setMeta(x, y, dir < 0 ? 1 : 2);
  ctx.move(x, y, tx, y);
}

export const water = {
  id: 3,
  name: 'water',
  color: '#4da6d6',
  density: 10,
  state: 'liquid',
  step(ctx, x, y) {
    if (canEnter(ctx, x, y + 1)) {
      moveDown(ctx, x, y, 0, 1);
      return;
    }
    const diag = ctx.rng() < 0.5 ? [[-1, 1], [1, 1]] : [[1, 1], [-1, 1]];
    for (const [dx, dy] of diag) {
      if (canEnter(ctx, x + dx, y + dy)) {
        moveDown(ctx, x, y, dx, dy);
        return;
      }
    }
    const dirs = ctx.rng() < 0.5 ? [-1, 1] : [1, -1];
    let bestDir = 0;
    let bestDist = Infinity;
    for (const dir of dirs) {
      for (let dist = 1; dist <= ctx.grid.width - 1; dist++) {
        const tx = x + dir * dist;
        if (!ctx.grid.inBounds(tx, y)) break;
        const cell = ctx.grid.get(tx, y);
        if (cell !== 0 && cell !== 6) break;
        if (cell === 0 && ctx.grid.inBounds(tx, y + 1) && ctx.grid.get(tx, y + 1) === 0) {
          if (dist < bestDist) {
            bestDir = dir;
            bestDist = dist;
          }
          break;
        }
      }
    }
    if (bestDir !== 0) {
      moveSide(ctx, x, y, bestDir);
      return;
    }
    const leftBlocked = findSideEmpty(ctx, x, y, -1) === -1;
    const rightBlocked = findSideEmpty(ctx, x, y, 1) === -1;
    if (leftBlocked || rightBlocked) {
      ctx.grid.setMeta(x, y, 0);
      return;
    }
    const meta = ctx.grid.getMeta(x, y);
    const dir = meta === 1 ? -1 : meta === 2 ? 1 : ctx.rng() < 0.5 ? -1 : 1;
    moveSide(ctx, x, y, dir);
  },
};

export default water;
