// main.js — input and the turn loop. One keypress, one turn: the adventurer
// acts, then every beast in the region acts on the intent it telegraphed.
// Movement, gates, gear pickup, the quest and the changed return live here;
// generation is world.js, combat maths is combat.js, drawing is render.js.

import { generatePass, changePass, tileAt, TILE, GATE_NEEDS, GATE_ROW, W } from './world.js';
import { GEAR } from './quest.js';
import { playerAction, enemyTurn, nextIntent } from './combat.js';
import { render, nearestEnemy } from './render.js';
import { applyShot } from './shots.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const DEFAULT_SEED = '42'; // seed 42: recover the Sun Relic in Region 8

export function newGame(seed) {
  const pass = generatePass(seed);
  return {
    ...pass,
    regionIdx: 0,
    player: { x: 3, y: GATE_ROW, hp: 16, maxHp: 16, stamina: 5, rations: 2, gear: new Set(), stance: 'open' },
    log: [
      `Seed ${seed}: one quest, nine regions, one way back. Read the clue, then climb east >.`,
      'The clue shrine + repeats the true clue. Gear you find opens gates ahead.',
    ],
    turn: 0, kills: 0, phase: 'play', objectiveDone: false, objectiveReady: false, outcome: '',
  };
}

let state = newGame(params.get('seed') || DEFAULT_SEED);
if (params.get('shot')) applyShot(state, params.get('shot'));
render(state, app);

function say(lines) {
  state.log = [...lines.filter(Boolean), ...state.log].slice(0, 8);
}

function settleObjective() {
  if (state.objectiveDone) return;
  state.objectiveDone = true;
  changePass(state);
  say([
    'QUEST SETTLED. Behind you the mountain shrugs: THE PASS HAS CHANGED.',
    'Avalanches A, meltwater w, fallen pines x, storm beasts. Get back to X in Region 1.',
  ]);
}

function checkTile() {
  const region = state.regions[state.regionIdx];
  const p = state.player;
  const t = tileAt(region, p.x, p.y);
  const item = region.items.find((i) => !i.taken && i.x === p.x && i.y === p.y);
  if (item) {
    item.taken = true;
    p.gear.add(item.gear);
    say([`You take the ${GEAR[item.gear].name} (${GEAR[item.gear].glyph}). It opens ${GEAR[item.gear].opens}; ${GEAR[item.gear].use}.`]);
  }
  if (t === '$') { region.grid[p.y][p.x] = '.'; p.rations += 1; say(['Supply cache: +1 ration (key 5 heals 6).']); }
  if (t === '+') say([state.quest.clue]);
  if (t === 'w') { p.hp -= 1; say(['Meltwater soaks you to the bone (-1 HP). The changed pass bites.']); }
  if (t === '!' && state.quest.kind === 'relic' && !state.objectiveDone) {
    say([`You lift the ${state.quest.target}. It is heavier than it looks.`]);
    settleObjective();
  }
  if (t === 'X') {
    if (state.objectiveDone) {
      state.phase = 'won';
      state.outcome = `You came back down a changed pass and reached the trailhead alive. Quest settled: ${state.quest.title}. The mountain called; you answered, and it let you go.`;
    } else {
      say(['The trailhead. Leave now and the quest goes unsettled — climb east > first.']);
    }
  }
}

function crossGate(dir) {
  const p = state.player;
  if (dir > 0) {
    const need = GATE_NEEDS[state.regionIdx];
    if (need && !p.gear.has(need)) {
      say([`The gate east is barred by ${need === 'rope' ? 'a chasm' : need === 'lantern' ? 'absolute dark' : need === 'bell' ? 'a killing storm' : 'an icefall'}. You need the ${GEAR[need].name} — it lies in an earlier region. Gear gates the pass.`]);
      return false;
    }
    state.regionIdx += 1;
    p.x = 1; p.y = GATE_ROW;
  } else {
    if (state.regionIdx === 0) return false;
    state.regionIdx -= 1;
    p.x = W - 2; p.y = GATE_ROW;
  }
  const region = state.regions[state.regionIdx];
  region.visited = true;
  say([`Region ${state.regionIdx + 1} of 9: ${region.name}${region.changed ? ' — CHANGED since you passed' : ''}.`]);
  return true;
}

function move(dx, dy) {
  const region = state.regions[state.regionIdx];
  const p = state.player;
  const nx = p.x + dx;
  const ny = p.y + dy;
  const enemy = region.enemies.find((e) => e.alive && e.x === nx && e.y === ny);
  if (enemy) { say(playerAction(state, 'strike', enemy)); return true; }
  const t = tileAt(region, nx, ny);
  if (t === '>' && dx > 0) return crossGate(1);
  if (t === '<' && dx < 0) return crossGate(-1);
  if (TILE[t]?.solid) { say([`${TILE[t].name} blocks the way.`]); return false; }
  p.x = nx; p.y = ny;
  p.stance = 'open';
  // Ice slides you one tile further unless crampons bite.
  if (t === '~' && !p.gear.has('crampons')) {
    const sx = p.x + dx; const sy = p.y + dy;
    if (!TILE[tileAt(region, sx, sy)]?.solid) { p.x = sx; p.y = sy; say(['Ice! Without crampons you slide a tile further.']); }
  }
  checkTile();
  return true;
}

function endTurn() {
  const region = state.regions[state.regionIdx];
  for (const enemy of region.enemies) {
    if (!enemy.alive) continue;
    const dist = Math.abs(enemy.x - state.player.x) + Math.abs(enemy.y - state.player.y);
    if (dist <= 7) say(enemyTurn(state, enemy));
    enemy.intent = nextIntent(enemy, state.turn);
  }
  if (state.objectiveReady && !state.objectiveDone) settleObjective();
  state.player.stamina = Math.min(5, state.player.stamina + 1);
  if (state.player.hp <= 0 && state.phase === 'play') {
    state.phase = 'dead';
    state.outcome = `You died in Region ${state.regionIdx + 1}, ${region.name}, on turn ${state.turn}. The quest — ${state.quest.title.toLowerCase()} in Region ${state.quest.region} — goes unsettled${state.objectiveDone ? ', though you had settled it and were coming home' : ''}. Death ends the run.`;
  }
  render(state, app);
}

const MOVES = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0],
};

document.addEventListener('keydown', (event) => {
  const key = event.key;
  if (key === 'r' || key === 'R') { state = newGame(state.seed); render(state, app); return; }
  if (key === 'n' || key === 'N') { state = newGame(String(Math.floor(Math.random() * 90000) + 1000)); render(state, app); return; }
  if (state.phase !== 'play') return;
  let acted = false;
  if (MOVES[key]) { acted = move(...MOVES[key]); }
  else if (key === '1' || key === '2' || key === '3' || key === '4') {
    const action = { 1: 'strike', 2: 'brace', 3: 'feint', 4: 'gear' }[key];
    const near = nearestEnemy(state);
    const target = near && near.dist <= 1 ? near.enemy : null;
    if (action === 'brace' || action === 'feint') {
      say(playerAction(state, action, target || { hp: 1, alive: true, kind: 'w', intent: 'circle' }));
      acted = true;
    } else if (target) { say(playerAction(state, action, target)); acted = true; }
    else { say(['No beast within reach. Move beside one first.']); }
  } else if (key === '5') {
    if (state.player.rations > 0 && state.player.hp < state.player.maxHp) {
      state.player.rations -= 1;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 6);
      say(['You eat a ration (+6 HP). The mountain approves of lunch.']);
      acted = true;
    } else say(['No ration to eat, or no wound to feed.']);
  } else if (key === '.') { say(['You wait, listening to the pass.']); acted = true; }
  else if (key === 'Enter') {
    const t = tileAt(state.regions[state.regionIdx], state.player.x, state.player.y);
    if (t === '!' && state.quest.kind === 'curse' && !state.objectiveDone) {
      say([`You speak the old words backwards. The ${state.quest.target} breaks like ice.`]);
      settleObjective();
      acted = true;
    } else if (t === '+') { say([state.quest.clue]); acted = true; }
  }
  if (acted) {
    state.turn += 1;
    if (state.phase === 'play') endTurn(); else render(state, app);
  } else {
    render(state, app);
  }
  if (MOVES[key] || key === ' ') event.preventDefault();
});
