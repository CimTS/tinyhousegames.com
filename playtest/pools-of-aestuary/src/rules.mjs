export const PHASES = Object.freeze(['Flood', 'High', 'Ebb']);

export const SPECIES = Object.freeze({
  crab: { name: 'Crab', habitat: 'Kelp' },
  starfish: { name: 'Starfish', habitat: 'Sand' },
  snail: { name: 'Snail', habitat: 'Shells' },
  anemone: { name: 'Anemone', habitat: 'Reef' },
});

const FLOOD = 0;
const HIGH = 1;
const EBB = 2;

function accepts(pool, piece) {
  if (piece === 'stone') return Boolean(pool?.socket?.stone);
  if (piece === 'channel') return Boolean(pool?.socket?.channel);
  return false;
}

export function legalPieces(level, cell) {
  return ['stone', 'channel'].filter(piece => accepts(level.cells[cell], piece));
}

function neighbor(level, cell, direction) {
  const { size } = level;
  let next = cell;

  switch (direction) {
    case 'N':
      next -= size;
      break;
    case 'E':
      if (cell % size === size - 1) return cell;
      next += 1;
      break;
    case 'S':
      next += size;
      break;
    case 'W':
      if (cell % size === 0) return cell;
      next -= 1;
      break;
  }

  return level.cells[next] ? next : cell;
}

function drift(level, kind, cell, beat, layout) {
  switch (kind) {
    case 'crab':
      if (beat !== FLOOD && beat !== EBB) return cell;
      break;
    case 'starfish':
      if (beat !== HIGH) return cell;
      break;
    case 'snail':
      if (beat !== EBB) return cell;
      break;
    case 'anemone':
      if (beat !== FLOOD) return cell;
      break;
    default:
      return cell;
  }

  const pool = level.cells[cell];
  const piece = layout[cell];
  const placed = accepts(pool, piece) ? piece : '';
  if (placed === 'stone') return cell;
  if (placed === 'channel') return neighbor(level, cell, pool.socket.channel);
  if (kind === 'snail' || kind === 'anemone') return cell;
  return neighbor(level, cell, pool.current);
}

function matchesHabitat(level, kind, cell) {
  return level.cells[cell].habitat === kind;
}

export function simulate(level, layout = []) {
  const { creatures } = level;
  const frames = [creatures.map(creature => creature.cell)];

  for (let beat = 0; beat < PHASES.length; beat++) {
    const before = frames[beat];
    frames.push(creatures.map(({ kind }, index) => drift(level, kind, before[index], beat, layout)));
  }

  const final = frames.at(-1);
  const won = creatures.every(({ kind }, index) => matchesHabitat(level, kind, final[index]));
  return { frames, won };
}

// Independent creatures allow the solver to reject a layout as soon as one misses its habitat.
export function isWinning(level, layout = []) {
  for (const { kind, cell } of level.creatures) {
    let position = cell;
    for (let beat = 0; beat < PHASES.length; beat++) {
      position = drift(level, kind, position, beat, layout);
    }
    if (!matchesHabitat(level, kind, position)) return false;
  }

  return true;
}

export function shellRating(moves, par) {
  if (moves <= par) return 3;
  if (moves === par + 1) return 2;
  return 1;
}
