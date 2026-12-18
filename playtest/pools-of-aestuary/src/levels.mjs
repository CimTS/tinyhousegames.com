import { CAMPAIGN } from './campaign.mjs';
import { decodeBoard } from './board-data.mjs';
import { generateLevel, seedHash } from './generator.mjs';

export const LEVEL_SETS = [
  { name: 'Shelter', intro: 'Set a stone where you want the crab to stop. It can still arrive from another pool.' },
  { name: 'Channels', intro: 'A channel sends the current along its marked arrow. Look for channel sockets.' },
  { name: 'High Tide', intro: 'Starfish ride the current at High tide. They need a sand bed when the tide goes out.' },
  { name: 'The Snail Trail', intro: 'Snails wait for a channel at Ebb. Guide each one toward a shell bed.' },
  { name: 'Anchored', intro: 'Anemones ride a channel at Flood, then anchor in place. Their home is a reef.' },
  { name: 'Two Choices', intro: 'Some sockets accept either tool. Check where a stone holds against where a channel leads.' },
  { name: 'Crab Company', intro: 'Both crabs need kelp. They may share a pool if the currents bring them together.' },
  { name: 'Open Water', intro: 'Trace both crab moves across the wider grid. A current after the kelp can carry a crab away.' },
  { name: 'Rock Breaks', intro: 'A creature stays put if a current points into a dry rock. That can be a useful stopping place.' },
  { name: 'The Outer Shore', intro: 'Follow each current that matters. Some sockets serve more than one route.' },
];

export const LEVEL_COUNT = CAMPAIGN.length;

export function getLevel(number) {
  const row = CAMPAIGN[number - 1];
  if (!row || !Number.isInteger(number)) throw new RangeError('Unknown campaign level');
  const [title, clue, ...data] = row;
  const tier = Math.floor((number - 1) / 5);
  return { ...decodeBoard(data), id: number, title, tier, intro: clue || LEVEL_SETS[tier].intro };
}

export function utcDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function dailyLevel(date = utcDate()) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new RangeError('Use a UTC date in YYYY-MM-DD format');
  }
  const day = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(day.getTime()) || utcDate(day) !== date) {
    throw new RangeError('Use a valid UTC calendar date');
  }
  const tier = 7 + seedHash(`daily-tier-v1:${date}`) % 3;
  return {
    ...generateLevel(`daily-v1:${date}`, tier),
    id: date,
    title: 'Daily Tide',
    intro: 'Follow the three tide beats to bring every creature home.',
  };
}
