// quest.js — the one quest a seed sets, its true clue, and the gear that
// gates the pass. The clue is generated from the quest itself, so it never lies.

export const GEAR = {
  crampons: { glyph: 'c', name: 'Crampons', opens: 'the icefall gate (Region 2 to 3)', use: 'bite on ice: no sliding, wind cannot push you' },
  rope: { glyph: 'r', name: 'Climbing rope', opens: 'the chasm bridge (Region 4 to 5)', use: 'trip a beast with key 4; cross the chasm' },
  salt: { glyph: 's', name: 'Grave salt', opens: 'nothing — it is a weapon', use: 'key 4 burns a spirit for 5' },
  lantern: { glyph: 'l', name: 'Storm lantern', opens: 'the dark gate (Region 6 to 7)', use: 'light the Sunless Cut; key 4 blinds' },
  bell: { glyph: 'b', name: 'Pass bell', opens: 'the storm gate (Region 8 to 9)', use: 'key 4 stuns every beast that hears it' },
};

const RELICS = ['Sun Relic', 'First Bell of the Pass', 'Heart of the Glacier', 'Pilgrim Crown'];
const CURSES = ['Curse of the Ninth Cairn', 'Hollow Wind curse', 'curse on the old toll-house'];
const BEASTS = ['Pale Shepherd', 'Avalanche Bear', 'Mother of Ravens'];

/**
 * Build the seed's single quest. `region` is where it is settled (8 or 9),
 * `clue` is true by construction, `gateGear` names the gear the way demands.
 */
export function makeQuest(rng) {
  const kind = rng.pick(['relic', 'curse', 'beast']);
  const region = rng.pick([8, 9]);
  const gateGear = region === 9 ? 'bell' : 'lantern';
  if (kind === 'relic') {
    const name = rng.pick(RELICS);
    return {
      kind, region, gateGear, target: name,
      title: `Recover the ${name}`,
      verb: 'Take it (walk onto !), then carry it back to the trailhead X in Region 1.',
      clue: `True clue: the ${name} rests in Region ${region}. The way there is gated — carry the ${GEAR[gateGear].name.toLowerCase()} before you knock.`,
    };
  }
  if (kind === 'curse') {
    const name = rng.pick(CURSES);
    return {
      kind, region, gateGear, target: name,
      title: `Break the ${name}`,
      verb: 'Stand on the cursed cairn ! and press Enter to break it, then return to X in Region 1.',
      clue: `True clue: the ${name} is anchored in Region ${region}. Salt hurts its spirits; the ${GEAR[gateGear].name.toLowerCase()} opens the last gate.`,
    };
  }
  const name = rng.pick(BEASTS);
  return {
    kind, region, gateGear, target: name,
    title: `Drive out the ${name}`,
    verb: `Face the ${name} (!) in Region ${region}, drive it off in combat, then return to X in Region 1.`,
    clue: `True clue: the ${name} dens in Region ${region} and telegraphs every blow. The ${GEAR[gateGear].name.toLowerCase()} opens the last gate; a feint turns its lunge.`,
  };
}
