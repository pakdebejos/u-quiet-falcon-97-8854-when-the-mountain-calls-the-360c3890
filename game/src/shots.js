// shots.js — deterministic demo scenes (?shot=cover|gate|return|end&seed=N).
// Each scene is ordinary game state reached by playing: gear carried, beasts
// mid-encounter, the pass already changed, a run already ended. They exist so
// screenshots show the real game at its decision points, reproducibly.

import { changePass, GATE_ROW } from './world.js';

function clearArea(region, cx, cy) {
  for (let y = cy - 2; y <= cy + 2; y++) {
    for (let x = cx - 3; x <= cx + 3; x++) {
      if (region.grid[y] && region.grid[y][x] && region.grid[y][x] !== '>' && region.grid[y][x] !== '<') {
        region.grid[y][x] = '.';
      }
    }
  }
}

function stage(state, regionIdx, gear, hp, log) {
  state.regionIdx = regionIdx;
  state.regions.forEach((r, i) => { r.visited = i <= regionIdx; });
  state.player.gear = new Set(gear);
  for (const r of state.regions) for (const i of r.items) if (gear.includes(i.gear)) i.taken = true;
  state.player.hp = hp;
  state.log = log;
}

/** Apply a named demo scene to a fresh state. Unknown names leave it alone. */
export function applyShot(state, name) {
  const p = state.player;
  if (name === 'cover') {
    // Region 5, mid-encounter: a spirit about to lunge, salt in the pack.
    stage(state, 4, ['crampons', 'rope', 'salt'], 13, [
      'The hollow spirit telegraphs LUNGE. Brace, feint, or burn it with grave salt?',
      'You picked up the grave salt in Region 4. Spirits hate it.',
      'East gate open. The storm lantern waits somewhere on this shelf.',
    ]);
    const region = state.regions[4];
    clearArea(region, 22, GATE_ROW);
    region.grid[GATE_ROW][21] = '^';
    p.x = 21; p.y = GATE_ROW; p.stance = 'open'; state.turn = 87;
    const [spirit, wolf] = region.enemies;
    Object.assign(spirit, { x: 22, y: GATE_ROW, intent: 'lunge', hp: 8 });
    Object.assign(wolf, { x: 25, y: GATE_ROW - 2, intent: 'circle', hp: 5 });
  } else if (name === 'gate') {
    // Region 4 at the chasm: the rope you found in Region 3 is the only way east.
    stage(state, 3, ['crampons', 'rope'], 15, [
      'The chasm bridge east needs the climbing rope — carried ✓. Cross with >.',
      'A ridge goat guards the bridgehead, about to POUNCE.',
      'Without the rope this gate is a wall. Gear gates the pass.',
    ]);
    const region = state.regions[3];
    clearArea(region, 42, GATE_ROW);
    p.x = 42; p.y = GATE_ROW; state.turn = 54;
    const [goat, raven] = region.enemies;
    Object.assign(goat, { x: 43, y: GATE_ROW, intent: 'pounce', hp: 9 });
    Object.assign(raven, { x: 38, y: GATE_ROW - 3, intent: 'circle', hp: 5 });
  } else if (name === 'return') {
    // Quest settled: the pass has changed behind you, and home is west.
    stage(state, 3, ['crampons', 'rope', 'salt', 'lantern', 'bell'], 9, [
      'THE PASS HAS CHANGED: avalanche A buries the old line, ice is meltwater w, pines lie fallen x.',
      'Quest done. Every region home is a new problem — storm beasts have moved in.',
      'Get back to the trailhead X in Region 1. Death still ends the run.',
    ]);
    state.objectiveDone = true;
    state.turn = 196;
    changePass(state);
    const region = state.regions[3];
    clearArea(region, 24, GATE_ROW);
    region.grid[GATE_ROW][27] = 'A';
    region.grid[GATE_ROW - 1][27] = 'A';
    region.grid[GATE_ROW + 1][26] = 'w';
    region.grid[GATE_ROW + 1][25] = 'w';
    p.x = 24; p.y = GATE_ROW;
    const storm = region.enemies[region.enemies.length - 1];
    Object.assign(storm, { x: 21, y: GATE_ROW - 1, intent: 'lunge', hp: 9 });
    for (const e of region.enemies.slice(0, -1)) e.alive = false;
  } else if (name === 'end') {
    // Death ends the run, and the run reports its outcome.
    stage(state, 5, ['crampons', 'rope', 'salt', 'lantern'], 0, [
      'The hollow spirit lunges for 5. You fall in the Sunless Cut.',
    ]);
    state.phase = 'dead';
    state.turn = 141;
    state.kills = 6;
    state.outcome = `You died in Region 6, the Sunless Cut, carrying the lantern but not the bell. The quest — ${state.quest.title.toLowerCase()} in Region ${state.quest.region} — goes unsettled, and the pass keeps your gear for the next climber.`;
    const region = state.regions[5];
    clearArea(region, 24, GATE_ROW);
    p.x = 24; p.y = GATE_ROW;
    const [spirit] = region.enemies;
    Object.assign(spirit, { x: 25, y: GATE_ROW, intent: 'lunge', hp: 3 });
  }
  return state;
}
