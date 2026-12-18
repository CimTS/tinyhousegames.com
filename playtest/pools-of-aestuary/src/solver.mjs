import { isWinning, legalPieces } from './rules.mjs';

export function solve(level, { from } = {}) {
  const layout = Array(level.cells.length).fill('');
  const sockets = [];

  for (let cell = 0; cell < layout.length; cell++) {
    const pieces = legalPieces(level, cell);
    if (!pieces.length) continue;
    const initial = pieces.includes(from?.[cell]) ? from[cell] : '';
    layout[cell] = initial;
    sockets.push({ cell, initial, changes: ['', ...pieces].filter(piece => piece !== initial) });
  }

  let par = null;
  let best = null;
  let solutions = 0;

  function search(position, remaining, pieces) {
    if (remaining === 0) {
      if (!isWinning(level, layout)) return;
      solutions++;
      if (par === null || pieces < par) {
        par = pieces;
        best = layout.slice();
      }
      return;
    }
    if (remaining > sockets.length - position) return;

    const { cell, initial, changes } = sockets[position];
    search(position + 1, remaining, pieces);
    for (const piece of changes) {
      layout[cell] = piece;
      search(position + 1, remaining - 1, pieces + Number(Boolean(piece)) - Number(Boolean(initial)));
    }
    layout[cell] = initial;
  }

  const initialCount = layout.filter(Boolean).length;
  for (let cost = 0; cost <= sockets.length; cost++) {
    search(0, cost, initialCount);
    if (solutions > 0) {
      return { par, solutions, layout: best, ...(from && { cost }) };
    }
  }
  return { par, solutions, layout: null, ...(from && { cost: null }) };
}
