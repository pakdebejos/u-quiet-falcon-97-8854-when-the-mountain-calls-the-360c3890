// render.js — draws the whole screen as coloured ASCII text: the region map,
// the nine-region pass strip, and the panel (seed, quest, true clue, gear,
// encounter choices, log). Legibility first: everything the run asks of you
// is named on screen, in words, next to the glyphs.

import { TILE, GATE_NEEDS, tileAt } from './world.js';
import { GEAR } from './quest.js';
import { INTENTS, enemyName, strikePreview, gearAction } from './combat.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function nearestEnemy(state) {
  const region = state.regions[state.regionIdx];
  let best = null;
  let bestDist = 99;
  for (const e of region.enemies) {
    if (!e.alive) continue;
    const d = Math.abs(e.x - state.player.x) + Math.abs(e.y - state.player.y);
    if (d < bestDist) { bestDist = d; best = e; }
  }
  return best ? { enemy: best, dist: bestDist } : null;
}

function mapHtml(state) {
  const region = state.regions[state.regionIdx];
  const p = state.player;
  const dark = state.regionIdx === 5 && !p.gear.has('lantern');
  const lines = [];
  for (let y = 0; y < region.grid.length; y++) {
    let line = '';
    for (let x = 0; x < region.grid[y].length; x++) {
      const dist = Math.abs(x - p.x) + Math.abs(y - p.y);
      if (dark && dist > 4) { line += '<span class="dark"> </span>'; continue; }
      if (x === p.x && y === p.y) { line += '<span class="player">@</span>'; continue; }
      const enemy = region.enemies.find((e) => e.alive && e.x === x && e.y === y);
      if (enemy) {
        const cls = enemy.boss ? 'boss' : (enemy.kind === 's' ? 'spirit' : 'beast');
        line += `<span class="${cls}">${enemy.kind}</span>`;
        continue;
      }
      const item = region.items.find((i) => !i.taken && i.x === x && i.y === y);
      if (item) { line += `<span class="gear">${GEAR[item.gear].glyph}</span>`; continue; }
      const t = tileAt(region, x, y);
      line += `<span class="${TILE[t]?.cls || 'floor'}">${esc(t)}</span>`;
    }
    lines.push(line);
  }
  return lines.join('\n');
}

function passStrip(state) {
  return state.regions.map((r) => {
    const cls = [r.idx === state.regionIdx ? 'here' : r.visited ? 'seen' : '',
      r.idx + 1 === state.quest.region ? 'quest' : ''].join(' ');
    return `<span class="${cls}">${r.idx + 1} ${esc(r.name)}${r.idx + 1 === state.quest.region ? ' !' : ''}</span>`;
  }).join('');
}

function gearHtml(state) {
  return Object.entries(GEAR).map(([key, g]) => {
    const have = state.player.gear.has(key);
    const short = { crampons: 'icefall gate 2>3', rope: 'chasm bridge 4>5', salt: 'burns spirits (key 4)', lantern: 'dark gate 6>7', bell: 'storm gate 8>9' }[key];
    return `<li class="${have ? 'have' : 'lack'}">${have ? '[x]' : '[ ]'} ${g.glyph} ${g.name} — ${short}</li>`;
  }).join('');
}

function encounterHtml(state) {
  const near = nearestEnemy(state);
  if (!near || near.dist > 3) {
    const gateNeed = GATE_NEEDS[state.regionIdx];
    const gateLine = state.regionIdx < 8
      ? `East gate &gt; to Region ${state.regionIdx + 2}${gateNeed ? `: needs <b>${GEAR[gateNeed].name}</b> ${state.player.gear.has(gateNeed) ? '(carried ✓)' : '(NOT carried yet)'}` : ': open'}.`
      : 'The summit. The only way on is back down.';
    return `<div class="card"><h2>THE WAY</h2><div>${gateLine}</div>
      <div>Terrain: <b>^</b> high scree +1 strike · <b>T</b> pine cover −1 damage · <b>~</b> ice slides without crampons · <b>!</b> quest · <b>+</b> clue shrine · <b>X</b> trailhead exit.</div></div>`;
  }
  const e = near.enemy;
  const intent = INTENTS[e.intent];
  const ga = gearAction(state, e);
  return `<div class="card encounter"><h2>ENCOUNTER — YOUR MOVE</h2>
    <div><b>${esc(enemyName(e))}</b> (${e.kind}) HP ${Math.max(0, e.hp)}/${e.maxHp}${e.exposed ? ' · EXPOSED' : ''}${e.stunned ? ` · stunned ${e.stunned}` : ''}
    · intent: <span class="intent">${intent.label}</span></div>
    <div>${intent.hint}.</div>
    <ol>
      <li><b>1 Strike</b> — ${strikePreview(state, e)} damage${e.intent === 'guard' ? ' (guarded: halved)' : ''}${e.exposed ? ' (exposed: doubled)' : ''}</li>
      <li><b>2 Brace</b> — blunts a LUNGE and counters for 3</li>
      <li><b>3 Feint</b> — LUNGE/POUNCE miss, beast EXPOSED (2 stamina)</li>
      <li><b>4 Gear</b> — ${ga ? esc(ga.text) : 'no carried gear answers this beast'}</li>
      <li><b>Move / 5 ration / . wait</b> — reposition to ^ or T, heal, or let it circle</li>
    </ol></div>`;
}

function overlayHtml(state) {
  if (state.phase === 'play') return '';
  const won = state.phase === 'won';
  return `<div class="overlay"><div class="box">
    <h2>${won ? 'THE MOUNTAIN LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU'}</h2>
    <p>${esc(state.outcome)}</p>
    <p class="stats">Seed ${esc(state.seed)} · Quest: ${esc(state.quest.title)} · Turns ${state.turn} ·
    Regions reached ${state.regions.filter((r) => r.visited).length}/9 · Beasts driven off ${state.kills}</p>
    <p>Press <b>R</b> to climb again on this seed, or <b>N</b> for a new seed.</p>
  </div></div>`;
}

/** Render the full screen into the app element. */
export function render(state, app) {
  const region = state.regions[state.regionIdx];
  const p = state.player;
  const hpHearts = '♥'.repeat(Math.max(0, Math.ceil(p.hp / 2))) + '·'.repeat(Math.max(0, 8 - Math.ceil(p.hp / 2)));
  app.innerHTML = `
  <header>
    <h1>WHEN THE MOUNTAIN CALLS <span class="sub">— the ASCII roguelike</span></h1>
    <div class="seedline">Seed <b>${esc(state.seed)}</b> · Turn ${state.turn} · Region <b>${state.regionIdx + 1} of 9</b>: ${esc(region.name)}${region.changed ? ' <span class="changed-banner">(CHANGED)</span>' : ''}</div>
  </header>
  <div class="pass-strip">${passStrip(state)}</div>
  <div class="layout">
    <div class="map-wrap"><pre class="map${region.changed ? ' changed' : ''}">${mapHtml(state)}</pre>${overlayHtml(state)}</div>
    <div class="panel">
      <div class="card"><h2>QUEST — ONE PER SEED</h2>
        <div class="quest-title">${esc(state.quest.title)} (Region ${state.quest.region})${state.objectiveDone ? ' — DONE, get back to X' : ''}</div>
        <div class="clue">${esc(state.quest.clue)}</div>
        <div>${esc(state.quest.verb)}</div>
      </div>
      <div class="card"><h2>@ THE ADVENTURER</h2>
        <div>HP <span class="hpbar">${hpHearts}</span> ${Math.max(0, p.hp)}/${p.maxHp} · Stamina ${p.stamina}/5 · Rations ${p.rations} (key 5) · Stance ${p.stance}</div>
        <ul class="gear-list">${gearHtml(state)}</ul>
      </div>
      ${encounterHtml(state)}
      <div class="card log">${state.log.slice(0, 3).map((l) => `<div>${esc(l)}</div>`).join('')}</div>
    </div>
  </div>
  <footer>
    <div class="keys"><b>Arrows/WASD</b> move (bump = strike) · <b>1</b> strike · <b>2</b> brace · <b>3</b> feint · <b>4</b> gear · <b>5</b> ration · <b>.</b> wait · <b>Enter</b> quest · <b>R</b> restart seed</div>
    <div>Art: original ASCII drawn in code — no external assets. An original roguelike.</div>
  </footer>`;
}
