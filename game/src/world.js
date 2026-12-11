// world.js — the seeded mountain pass: nine connected regions, their terrain,
// gear, gates and beasts. Pure generation; no rendering, no input.

import { makeRng } from './rng.js';
import { makeQuest } from './quest.js';

export const W = 48;
export const H = 21;
export const GATE_ROW = 10;

export const REGION_NAMES = [
  'Trailhead', 'Pine Hollow', 'Frozen Tarn', 'Chasm Steps', 'Howling Shelf',
  'Sunless Cut', 'Bellweather Ridge', 'Cairn of Bells', 'The Summit',
];

// The gear each eastward gate demands (index = region you leave, 0-based).
export const GATE_NEEDS = [null, 'crampons', null, 'rope', null, 'lantern', null, 'bell'];

export const TILE = {
  '#': { name: 'rock wall', solid: true, cls: 'wall' },
  '^': { name: 'high scree (+1 strike)', cls: 'scree' },
  T: { name: 'pine cover (-1 damage taken)', cls: 'pine' },
  '~': { name: 'ice (slides without crampons)', cls: 'ice' },
  '*': { name: 'deep snow', cls: 'snow' },
  '.': { name: 'pass trail', cls: 'floor' },
  ',': { name: 'gravel', cls: 'floor' },
  '>': { name: 'gate east to the next region', cls: 'gate' },
  '<': { name: 'gate west, back down the pass', cls: 'gate' },
  X: { name: 'trailhead exit — end the run here', cls: 'exit' },
  '+': { name: 'clue shrine (true clue)', cls: 'shrine' },
  '!': { name: 'your quest objective', cls: 'quest' },
  $: { name: 'supply cache (ration)', cls: 'cache' },
  A: { name: 'avalanche debris — the pass has changed', solid: true, cls: 'avalanche' },
  w: { name: 'meltwater (1 damage, changed pass)', cls: 'water' },
  x: { name: 'fallen pine — the pass has changed', solid: true, cls: 'fallen' },
};

export const BEASTS = {
  w: { name: 'pass wolf', hp: 7, dmg: 3, spirit: false },
  r: { name: 'knife raven', hp: 5, dmg: 2, spirit: false },
  g: { name: 'ridge goat', hp: 9, dmg: 3, spirit: false },
  s: { name: 'hollow spirit', hp: 8, dmg: 4, spirit: true },
  B: { name: 'storm bear', hp: 14, dmg: 5, spirit: false },
};

const REGION_BEASTS = [
  [], ['w', 'w'], ['w', 'r'], ['g', 'r'], ['s', 'w'],
  ['s', 's'], ['g', 'B'], ['s', 'g'], ['B', 'r'],
];
// Gear lying in each region (1-based region -> gear key), always before its gate.
const REGION_GEAR = { 2: 'crampons', 3: 'rope', 4: 'salt', 5: 'lantern', 6: 'bell' };

function blankRegion(rng, idx) {
  const grid = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) row.push('#');
      else if (y === GATE_ROW) row.push('.');
      else {
        const roll = rng.next();
        const icy = idx === 2 || idx === 8;
        const wooded = idx === 1 || idx === 4;
        if (roll < 0.07) row.push('#');
        else if (roll < 0.14) row.push('^');
        else if (roll < (wooded ? 0.30 : 0.19)) row.push('T');
        else if (roll < (icy ? 0.42 : 0.23)) row.push('~');
        else if (roll < 0.32) row.push('*');
        else if (roll < 0.42) row.push(',');
        else row.push('.');
      }
    }
    grid.push(row);
  }
  // Carve a guaranteed walking line so no region can seal itself shut.
  for (let x = 1; x < W - 1; x++) { grid[GATE_ROW][x] = '.'; grid[GATE_ROW - 1][x] = grid[GATE_ROW - 1][x] === '#' ? '.' : grid[GATE_ROW - 1][x]; }
  if (idx > 0) grid[GATE_ROW][0] = '<';
  if (idx < 8) grid[GATE_ROW][W - 1] = '>';
  return grid;
}

function freeSpot(rng, grid, taken) {
  for (let tries = 0; tries < 200; tries++) {
    const x = rng.int(4, W - 5);
    const y = rng.int(2, H - 3);
    const key = `${x},${y}`;
    if (!taken.has(key) && !TILE[grid[y][x]]?.solid && grid[y][x] !== '~') {
      taken.add(key);
      return { x, y };
    }
  }
  return { x: 24, y: GATE_ROW };
}

/** Generate the whole pass for a seed: quest, nine regions, gear, beasts. */
export function generatePass(seed) {
  const rng = makeRng(seed);
  const quest = makeQuest(rng);
  const regions = REGION_NAMES.map((name, idx) => {
    const grid = blankRegion(rng, idx);
    const taken = new Set();
    const items = [];
    const gearKey = REGION_GEAR[idx + 1];
    if (gearKey) items.push({ kind: 'gear', gear: gearKey, ...freeSpot(rng, grid, taken) });
    if (idx % 2 === 1) {
      const spot = freeSpot(rng, grid, taken);
      grid[spot.y][spot.x] = '$';
    }
    const enemies = REGION_BEASTS[idx].map((kind) => ({
      kind, ...freeSpot(rng, grid, taken),
      hp: BEASTS[kind].hp, maxHp: BEASTS[kind].hp,
      intent: 'circle', exposed: false, stunned: 0, bonus: 0, alive: true,
    }));
    return { idx, name, grid, items, enemies, visited: idx === 0, changed: false };
  });
  // Region 1: exit west, clue shrine by the trail.
  regions[0].grid[GATE_ROW][1] = 'X';
  regions[0].grid[GATE_ROW - 2][6] = '+';
  // The quest objective sits in its region, east side, impossible to miss.
  const qRegion = regions[quest.region - 1];
  qRegion.grid[GATE_ROW - 3][W - 8] = '!';
  qRegion.questHere = true;
  if (quest.kind === 'beast') {
    qRegion.enemies.push({
      kind: 'B', x: W - 8, y: GATE_ROW - 2, hp: 18, maxHp: 18, boss: true,
      name: quest.target, intent: 'lunge', exposed: false, stunned: 0, bonus: 0, alive: true,
    });
  }
  return { seed: String(seed), quest, regions };
}

/**
 * The pass changes behind you once the quest is settled: avalanches bury the
 * old line, ice melts to water, pines fall, and storm beasts move in.
 * Deterministic per seed, so the way back is a new problem, not a reroll.
 */
export function changePass(state) {
  const rng = makeRng(`${state.seed}:changed`);
  for (const region of state.regions) {
    region.changed = true;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const t = region.grid[y][x];
        if (t === '~' && rng.chance(0.7)) region.grid[y][x] = 'w';
        else if (t === 'T' && rng.chance(0.35)) region.grid[y][x] = 'x';
        else if (t === '.' && y !== GATE_ROW && rng.chance(0.05)) region.grid[y][x] = 'A';
      }
    }
    // One avalanche shoulder narrows the gate row itself — go around it.
    const ax = rng.int(14, W - 15);
    if (region.grid[GATE_ROW][ax] === '.') region.grid[GATE_ROW][ax] = 'A';
    region.enemies.push({
      kind: region.idx >= 5 ? 's' : 'w', x: rng.int(8, W - 9), y: rng.int(3, H - 4),
      hp: 9, maxHp: 9, intent: 'lunge', exposed: false, stunned: 0, bonus: 0,
      alive: true, storm: true,
    });
  }
}

export function tileAt(region, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return '#';
  return region.grid[y][x];
}
