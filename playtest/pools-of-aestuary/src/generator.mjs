import { decodeBoard, FALLBACK_BOARDS } from './board-data.mjs';
import { simulate } from './rules.mjs';
import { solve } from './solver.mjs';

const DIRECTIONS = ['N', 'E', 'S', 'W'];
const TIERS = [
  { size: 3, sockets: 3, minimum: 1, maximum: 1, species: [] },
  { size: 3, sockets: 4, minimum: 1, maximum: 2, species: [] },
  { size: 3, sockets: 5, minimum: 2, maximum: 3, species: ['starfish'] },
  { size: 4, sockets: 6, minimum: 3, maximum: 4, species: ['starfish', 'snail'] },
  { size: 4, sockets: 7, minimum: 4, maximum: 5, species: ['starfish', 'snail', 'anemone'] },
  { size: 4, sockets: 8, minimum: 4, maximum: 5, species: ['starfish', 'snail', 'anemone'] },
  { size: 4, sockets: 8, minimum: 4, maximum: 6, species: ['starfish', 'snail', 'anemone', 'crab'] },
  { size: 5, sockets: 9, minimum: 5, maximum: 6, species: ['starfish', 'snail', 'anemone', 'crab'] },
  { size: 5, sockets: 9, minimum: 5, maximum: 6, species: ['starfish', 'snail', 'anemone', 'crab'] },
  { size: 5, sockets: 11, minimum: 6, maximum: 6, species: ['starfish', 'snail', 'anemone', 'crab'] },
];
export const TIER_COUNT = TIERS.length;

export function seedHash(text) {
  let hash = 2166136261;
  for (const character of text) {
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed) {
  let value = seedHash(seed);
  return limit => {
    value = (value + 0x6d2b79f5) | 0;
    let mixed = Math.imul(value ^ (value >>> 15), value | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return Math.floor(((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296 * limit);
  };
}

function neighbors(size, cell) {
  return [
    cell - size,
    cell % size < size - 1 ? cell + 1 : -1,
    cell + size,
    cell % size > 0 ? cell - 1 : -1,
  ].map((next, index) => ({ cell: next, direction: DIRECTIONS[index] }))
    .filter(next => next.cell >= 0 && next.cell < size * size);
}

function install(cells, witness, cell, piece, direction) {
  const pool = cells[cell];
  const socket = { stone: false, channel: null, ...pool.socket };
  if (piece === 'stone') socket.stone = true;
  if (piece === 'channel') socket.channel = direction;
  pool.socket = socket;
  witness[cell] = piece;
}

function applyLeadCrab(level, witness, open, edges, pick, mode, redirectAtStart) {
  const { cells } = level;
  const rockSources = open.filter(cell => edges[cell].some(next => !cells[next.cell]));
  const middle = pick(mode === 'rock' ? rockSources : open);
  if (middle === undefined) return false;
  const adjacent = edges[middle].filter(next => cells[next.cell]);
  if (adjacent.length < 2) return false;
  const start = pick(adjacent).cell;
  const first = edges[start].find(next => next.cell === middle);
  const second = pick(adjacent.filter(next => next.cell !== start));

  cells[start].current = first.direction;
  cells[middle].current = second.direction;
  let destination = middle;

  if (redirectAtStart || mode === 'rock') {
    const alternative = pick(edges[start].filter(next => next.cell !== middle && cells[next.cell]));
    if (!alternative) return false;
    cells[start].current = alternative.direction;
    install(cells, witness, start, 'channel', first.direction);
  }

  if (mode === 'hold') install(cells, witness, middle, 'stone');
  if (mode === 'hold-start') {
    install(cells, witness, start, 'stone');
    destination = start;
  }
  if (mode === 'bend') {
    const alternative = pick(adjacent.filter(next => next.cell !== second.cell));
    cells[middle].current = alternative.direction;
    install(cells, witness, middle, 'channel', second.direction);
    destination = second.cell;
  }
  if (mode === 'coast') destination = second.cell;
  if (mode === 'rock') {
    cells[middle].current = pick(edges[middle].filter(next => !cells[next.cell])).direction;
  }

  // Leave the goal current intact. Its usefulness can depend on reaching it at Ebb.
  cells[destination].habitat = 'crab';
  level.creatures.push({ kind: 'crab', cell: start });
  return true;
}

function addCreature(level, witness, open, edges, pick, random, kind, tier) {
  const { cells, creatures } = level;
  const avoidSharedStarts = tier < 5 || kind === 'crab';
  const occupied = new Set(creatures.filter(creature => avoidSharedStarts || creature.kind === kind)
    .map(creature => creature.cell));
  const sources = open.filter(cell => !occupied.has(cell));
  const oldDestinations = simulate(level, witness).frames.at(-1);
  const onlyChannels = kind === 'snail' || kind === 'anemone';
  const seekSharedKelp = kind === 'crab' && random(3) !== 0;

  for (let attempt = 0; attempt < 64; attempt++) {
    const cell = pick(sources);
    if (cell === undefined) break;
    const possibleEdits = [cell];
    if (kind === 'crab') possibleEdits.push(...edges[cell].filter(next => cells[next.cell]).map(next => next.cell));
    const choice = random(10);
    const editCell = pick(possibleEdits);
    const pool = cells[editCell];
    const oldSocket = pool.socket;
    const oldPiece = witness[editCell];
    const canEdit = !oldPiece && choice >= (onlyChannels ? 1 : 3);
    let piece = '';
    if (canEdit) piece = choice === 9 && !onlyChannels && tier >= 5 ? 'stone' : 'channel';

    if (piece) {
      const target = pick(edges[editCell].filter(next => cells[next.cell] &&
        (onlyChannels || next.direction !== pool.current)));
      if (piece === 'channel' && !target) continue;
      install(cells, witness, editCell, piece, target?.direction);
    }
    creatures.push({ kind, cell });
    const final = simulate(level, witness).frames.at(-1);
    const destination = final.at(-1);
    const habitat = cells[destination].habitat;
    const remainsCorrect = oldDestinations.every((dest, earlier) => final[earlier] === dest);

    if ((destination !== cell || (piece === 'stone' && tier >= 5)) &&
        (!habitat || habitat === kind) && remainsCorrect &&
        (!seekSharedKelp || habitat === 'crab' || attempt >= 45)) {
      cells[destination].habitat = kind;
      return true;
    }

    creatures.pop();
    pool.socket = oldSocket;
    witness[editCell] = oldPiece;
  }
  return false;
}

function populateSockets(level, witness, open, edges, pick, random, tier, socketTarget) {
  const { cells } = level;
  const visited = new Set([...simulate(level, witness).frames, ...simulate(level).frames].flat());
  let socketCount = cells.filter(pool => pool?.socket).length;
  const influenced = open.filter(cell => visited.has(cell));
  const shuffled = [...open];
  while (shuffled.length && socketCount < socketTarget) {
    const remainingInfluenced = influenced.filter(cell => !cells[cell].socket && shuffled.includes(cell));
    const cell = pick(remainingInfluenced.length && random(4) !== 0 ? remainingInfluenced : shuffled);
    shuffled.splice(shuffled.indexOf(cell), 1);
    const pool = cells[cell];
    if (pool.socket) continue;
    const alternate = pick(edges[cell].filter(next => cells[next.cell] && next.direction !== pool.current));
    pool.socket = tier > 0 && alternate && random(2) === 0
      ? { stone: false, channel: alternate.direction }
      : { stone: true, channel: null };
    socketCount++;
  }

  if (tier < 5) return;
  const singleToolSockets = influenced.filter(cell => cells[cell].socket);
  let extraChoices = tier === 5 ? 2 : (tier === 9 ? 5 : 3);
  while (singleToolSockets.length && extraChoices > 0) {
    const cell = pick(singleToolSockets);
    singleToolSockets.splice(singleToolSockets.indexOf(cell), 1);
    const pool = cells[cell];
    if (!pool.socket.stone) {
      pool.socket.stone = true;
      extraChoices--;
    } else {
      const alternate = pick(edges[cell].filter(next => cells[next.cell] && next.direction !== pool.current));
      if (alternate) {
        pool.socket.channel = alternate.direction;
        extraChoices--;
      }
    }
  }
}

function hasRelevantDualSocket(level, layout) {
  return level.cells.some((pool, cell) => {
    if (!pool?.socket?.stone || !pool.socket.channel || !layout[cell]) return false;
    const changed = layout.slice();
    changed[cell] = layout[cell] === 'stone' ? 'channel' : 'stone';
    return !simulate(level, changed).won;
  });
}

function hasSharedDependency(level, layout) {
  return layout.some((piece, cell) => {
    if (!piece) return false;
    const changed = layout.slice();
    changed[cell] = '';
    const final = simulate(level, changed).frames.at(-1);
    return final.filter((position, index) => level.cells[position].habitat !== level.creatures[index].kind)
      .length > 1;
  });
}

function dependsOnRock(level, layout) {
  const flooded = level.cells.map(pool => pool ?? { current: null, habitat: null, socket: null });
  return !simulate({ ...level, cells: flooded }, layout).won;
}

function candidate(tier, random) {
  const config = TIERS[tier];
  const { size } = config;
  const pick = options => options[random(options.length)];
  const indices = Array.from({ length: size * size }, (_, index) => index);
  const edges = indices.map(cell => neighbors(size, cell));
  const cells = indices.map(() => ({ current: null, habitat: null, socket: null }));
  if (tier >= 8) {
    const inland = indices.filter(cell => edges[cell].length === 4);
    const rocks = 1 + random(tier === 8 ? 2 : 4);
    for (let index = 0; index < rocks; index++) {
      const cell = pick(inland.filter(cell => cells[cell]));
      cells[cell] = null;
    }
  }
  const open = indices.filter(cell => cells[cell]);
  for (const cell of open) {
    if (random(4) !== 0) cells[cell].current = pick(edges[cell].filter(next => cells[next.cell]))?.direction ?? null;
  }

  const level = { size, cells, creatures: [] };
  const witness = indices.map(() => '');
  let mode = 'hold';
  let redirectAtStart = false;
  if (tier === 0 && random(5) === 0) mode = 'hold-start';
  if (tier === 1) mode = pick(['hold', 'bend', 'coast']);
  if (tier >= 2) mode = pick(['hold', 'hold', 'bend', 'coast']);
  if (tier === 8 || (tier === 9 && random(5) === 0)) mode = 'rock';
  if (tier > 0 && mode !== 'rock') redirectAtStart = mode !== 'bend' || (tier > 1 && random(3) === 0);

  if (!applyLeadCrab(level, witness, open, edges, pick, mode, redirectAtStart)) return null;

  for (const kind of config.species) {
    if (!addCreature(level, witness, open, edges, pick, random, kind, tier)) return null;
  }
  const pieces = witness.filter(Boolean).length;
  if (pieces < config.minimum || pieces > config.maximum) return null;
  if (tier >= 4 && tier !== 8 && !witness.includes('stone')) return null;

  populateSockets(level, witness, open, edges, pick, random, tier, config.sockets);
  if (!simulate(level, witness).won) return null;
  if (tier >= 5 && !hasRelevantDualSocket(level, witness)) return null;
  if (tier >= 6 && tier !== 8 && !hasSharedDependency(level, witness)) return null;
  if (tier === 8 && !dependsOnRock(level, witness)) return null;
  const proof = solve(level);
  if (proof.par !== pieces || proof.solutions !== 1) return null;
  return { ...level, par: proof.par, tier };
}

const SEARCH_BUDGET = 160;

function requireTier(tier) {
  if (!Number.isInteger(tier) || !TIERS[tier]) throw new RangeError('Unknown generation tier');
}

function findLevel(seed, tier) {
  const random = seededRandom(`aestuary-v1:${tier}:${seed}`);
  for (let index = 0; index < SEARCH_BUDGET; index++) {
    const level = candidate(tier, random);
    if (level) return { ...level, attempt: index + 1 };
  }
  return null;
}

export function fallbackLevel(tier) {
  requireTier(tier);
  const level = { ...decodeBoard(FALLBACK_BOARDS[tier]), tier };
  const proof = solve(level);
  if (proof.par !== level.par || proof.solutions !== 1) throw new Error(`Invalid fallback for tier ${tier}`);
  return level;
}

export function generateLevel(seed, tier) {
  requireTier(tier);
  const level = findLevel(String(seed), tier);
  return level ? { ...level, fallback: false }
    : { ...fallbackLevel(tier), attempt: SEARCH_BUDGET, fallback: true };
}
