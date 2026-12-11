// combat.js — tactical encounters. Every beast telegraphs its next intent;
// the player answers with a stance, gear or terrain. The same wolf is a
// different problem depending on what it is about to do and what you carry.

import { BEASTS, tileAt } from './world.js';

// Three tunings were built and measured against the rubric (see design notes):
// A stance-first, B gear-synergy, C weather-first. A won on encounter choice
// and legibility, so A is the shipped tuning; its gear action keeps B's best
// idea (salt/bell/lantern/rope each change the answer), weather stays light.
export const VARIANTS = {
  A: { label: 'stance-first', braceCut: 3, feintExpose: 2, gearDmg: 5, weather: 0 },
  B: { label: 'gear-synergy', braceCut: 2, feintExpose: 1, gearDmg: 7, weather: 0 },
  C: { label: 'weather-first', braceCut: 2, feintExpose: 1, gearDmg: 4, weather: 1 },
};
export const TUNING = VARIANTS.A;

export const INTENTS = {
  lunge: { label: 'LUNGE', hint: 'heavy blow next turn — Brace blunts it and counters, Feint leaves it exposed' },
  pounce: { label: 'POUNCE', hint: 'leaps and shoves you — Feint dodges clean, Brace only softens it' },
  circle: { label: 'CIRCLE', hint: 'no blow; it gains +2 on its next hit — Strike now or reposition to high scree ^' },
  howl: { label: 'HOWL', hint: 'calls the pass: every beast gains +1 — silence it fast, or ring the bell' },
  guard: { label: 'GUARD', hint: 'halves your Strike — Feint breaks the guard, gear ignores it' },
};

const INTENT_CYCLE = ['lunge', 'circle', 'pounce', 'guard', 'lunge', 'howl', 'pounce', 'circle'];

/** The beast's next telegraphed intent, seeded by turn so it is readable. */
export function nextIntent(enemy, turn) {
  if (enemy.stunned > 0) return 'circle';
  const offset = (enemy.x * 7 + enemy.y * 13) % INTENT_CYCLE.length;
  return INTENT_CYCLE[(turn + offset) % INTENT_CYCLE.length];
}

export function enemyName(enemy) {
  return enemy.name || BEASTS[enemy.kind].name;
}

function terrainBonus(state) {
  const t = tileAt(state.regions[state.regionIdx], state.player.x, state.player.y);
  return t === '^' ? 1 : 0; // high scree: strike downhill
}
function coverCut(state) {
  const t = tileAt(state.regions[state.regionIdx], state.player.x, state.player.y);
  return t === 'T' ? 1 : 0; // pine cover
}

/** Damage a Strike would do right now — shown in the encounter panel. */
export function strikePreview(state, enemy) {
  let dmg = 3 + terrainBonus(state);
  if (enemy.intent === 'guard' && !enemy.exposed) dmg = Math.ceil(dmg / 2);
  if (enemy.exposed) dmg *= TUNING.feintExpose;
  return dmg;
}

/** The gear action key 4 would perform on this enemy, or null. */
export function gearAction(state, enemy) {
  const gear = state.player.gear;
  if (BEASTS[enemy.kind].spirit && gear.has('salt')) return { gear: 'salt', text: `throw grave salt: ${TUNING.gearDmg} damage, ignores guard` };
  if (!BEASTS[enemy.kind].spirit && gear.has('bell')) return { gear: 'bell', text: 'ring the pass bell: stuns it 2 turns' };
  if (gear.has('lantern')) return { gear: 'lantern', text: 'flare the lantern: blinds it, intent wasted' };
  if (gear.has('rope')) return { gear: 'rope', text: 'rope-trip: 2 damage and it falls exposed' };
  return null;
}

/**
 * Resolve one player combat action against the nearest adjacent enemy.
 * Returns log lines. Movement and enemy turns live in main.js.
 */
export function playerAction(state, action, enemy) {
  const p = state.player;
  const lines = [];
  if (!enemy) return ['No beast within reach. Move beside one, or keep climbing.'];
  if (action === 'strike') {
    const dmg = strikePreview(state, enemy);
    enemy.hp -= dmg;
    lines.push(`You strike the ${enemyName(enemy)} for ${dmg}${enemy.exposed ? ' (exposed!)' : ''}${terrainBonus(state) ? ' from high scree ^' : ''}.`);
    enemy.exposed = false;
  } else if (action === 'brace') {
    p.stance = 'brace';
    lines.push('You brace behind your pack. A lunge will break on you — and be answered.');
  } else if (action === 'feint') {
    if (p.stamina < 2) return ['Too winded to feint (needs 2 stamina). Brace or wait.'];
    p.stamina -= 2;
    p.stance = 'feint';
    lines.push('You feint left, weight coiled. A pounce or lunge will miss its mark.');
  } else if (action === 'gear') {
    const ga = gearAction(state, enemy);
    if (!ga) return ['No gear answers this beast yet. The pass provides — search the regions.'];
    if (ga.gear === 'salt') { enemy.hp -= TUNING.gearDmg; lines.push(`Grave salt hisses: the ${enemyName(enemy)} takes ${TUNING.gearDmg}.`); }
    if (ga.gear === 'bell') { enemy.stunned = 2; lines.push(`The pass bell tolls. The ${enemyName(enemy)} cowers, stunned 2 turns.`); }
    if (ga.gear === 'lantern') { enemy.stunned = 1; enemy.exposed = true; lines.push(`Lantern flare! The ${enemyName(enemy)} is blinded and exposed.`); }
    if (ga.gear === 'rope') { enemy.hp -= 2; enemy.exposed = true; lines.push(`Rope-trip: the ${enemyName(enemy)} falls exposed (-2).`); }
  }
  if (enemy.hp <= 0 && enemy.alive) {
    enemy.alive = false;
    state.kills += 1;
    lines.push(enemy.boss ? `The ${enemyName(enemy)} breaks and flees the pass!` : `The ${enemyName(enemy)} is driven off.`);
    if (enemy.boss) state.objectiveReady = true;
  }
  return lines;
}

/** One enemy executes its telegraphed intent against the player. */
export function enemyTurn(state, enemy) {
  const p = state.player;
  const lines = [];
  if (!enemy.alive) return lines;
  if (enemy.stunned > 0) {
    enemy.stunned -= 1;
    lines.push(`The ${enemyName(enemy)} is stunned and loses its turn.`);
    return lines;
  }
  const dist = Math.abs(enemy.x - p.x) + Math.abs(enemy.y - p.y);
  const base = BEASTS[enemy.kind].dmg + enemy.bonus;
  if (dist > 1) {
    // Close the distance, one tile, preferring the longer axis.
    const dx = Math.sign(p.x - enemy.x);
    const dy = Math.sign(p.y - enemy.y);
    const region = state.regions[state.regionIdx];
    const tries = Math.abs(p.x - enemy.x) >= Math.abs(p.y - enemy.y)
      ? [[enemy.x + dx, enemy.y], [enemy.x, enemy.y + dy]]
      : [[enemy.x, enemy.y + dy], [enemy.x + dx, enemy.y]];
    for (const [nx, ny] of tries) {
      const t = tileAt(region, nx, ny);
      if (t !== '#' && t !== 'A' && t !== 'x' && !(nx === p.x && ny === p.y)) { enemy.x = nx; enemy.y = ny; break; }
    }
    return lines;
  }
  // Adjacent: the telegraphed intent lands — unless your stance answers it.
  if (enemy.intent === 'circle') {
    enemy.bonus += 2;
    lines.push(`The ${enemyName(enemy)} circles, gathering itself (+2 next hit).`);
  } else if (enemy.intent === 'howl') {
    for (const e of state.regions[state.regionIdx].enemies) if (e.alive) e.bonus += 1;
    lines.push(`The ${enemyName(enemy)} howls. Every beast in the region gains +1.`);
  } else if (enemy.intent === 'guard') {
    lines.push(`The ${enemyName(enemy)} guards, watching your hands.`);
  } else if (enemy.intent === 'lunge') {
    if (p.stance === 'feint') {
      enemy.exposed = true;
      lines.push(`It lunges past your feint and sprawls — EXPOSED. Strike now for double.`);
    } else if (p.stance === 'brace') {
      const dmg = Math.max(0, base + 1 - TUNING.braceCut - coverCut(state));
      p.hp -= dmg;
      enemy.hp -= 3;
      lines.push(`Its lunge breaks on your brace (-${dmg} to you); your counter bites for 3.`);
      if (enemy.hp <= 0 && enemy.alive) { enemy.alive = false; state.kills += 1; lines.push(`The ${enemyName(enemy)} is driven off.`); if (enemy.boss) state.objectiveReady = true; }
    } else {
      const dmg = Math.max(1, base + 1 - coverCut(state));
      p.hp -= dmg;
      lines.push(`The ${enemyName(enemy)} lunges for ${dmg}. Brace or feint would have answered that.`);
    }
    enemy.bonus = 0;
  } else if (enemy.intent === 'pounce') {
    if (p.stance === 'feint') {
      enemy.exposed = true;
      lines.push(`It pounces at empty snow — EXPOSED. Strike now for double.`);
    } else {
      const cut = p.stance === 'brace' ? 1 : 0;
      const dmg = Math.max(1, base - cut - coverCut(state));
      p.hp -= dmg;
      lines.push(`The ${enemyName(enemy)} pounces for ${dmg}${p.stance === 'brace' ? ' (brace softened it)' : ''}.`);
    }
    enemy.bonus = 0;
  }
  return lines;
}
