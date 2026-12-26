// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
// Pins for the wander-encounter prose builder (owner ruling 2026-12-06,
// bug-travel-wander-event-roster-ignores-description): generated title +
// description always name the ACTUAL roster species and counts, read
// singular/plural honestly, and never leak a species that isn't there.
import { describe, it, expect } from 'vitest';
import { buildCombatEventProse, pluralizeCreatureName } from './travelEventProse.js';

describe('pluralizeCreatureName', () => {
  it('pluralizes the last word of multiword bestiary names', () => {
    expect(pluralizeCreatureName('Bandit Captain')).toBe('Bandit Captains');
    expect(pluralizeCreatureName('Warrior Veteran')).toBe('Warrior Veterans');
    expect(pluralizeCreatureName('Giant Rat')).toBe('Giant Rats');
  });

  it('handles sibilant and -us/-ss endings with -es', () => {
    expect(pluralizeCreatureName('Androsphinx')).toBe('Androsphinxes');
    expect(pluralizeCreatureName('Hippopotamus')).toBe('Hippopotamuses');
    expect(pluralizeCreatureName('Sahuagin Priestess')).toBe('Sahuagin Priestesses');
  });

  it('uses irregular forms for wolf/elf/dwarf/ox tails', () => {
    expect(pluralizeCreatureName('Wolf')).toBe('Wolves');
    expect(pluralizeCreatureName('Winter Wolf')).toBe('Winter Wolves');
    expect(pluralizeCreatureName('Wood Elf')).toBe('Wood Elves');
  });

  it('leaves already-plural-looking and mass-noun tails unchanged', () => {
    expect(pluralizeCreatureName('Swarm of Bats')).toBe('Swarm of Bats');
    expect(pluralizeCreatureName('Triceratops')).toBe('Triceratops');
    expect(pluralizeCreatureName('Giant Deer')).toBe('Giant Deer');
  });

  it('converts consonant+y and defaults to +s', () => {
    expect(pluralizeCreatureName('Cavalry')).toBe('Cavalries');
    expect(pluralizeCreatureName('Cockatrice')).toBe('Cockatrices');
    expect(pluralizeCreatureName('Gelatinous Cube')).toBe('Gelatinous Cubes');
  });

  it('maps to -s not -es after an i-preceded -lich-style ch', () => {
    expect(pluralizeCreatureName('Dracolich')).toBe('Dracolichs');
    expect(pluralizeCreatureName('Peryton')).toBe('Perytons');
  });
});

describe('buildCombatEventProse', () => {
  it('names the roster species and count, never the seeded flavor species', () => {
    const prose = buildCombatEventProse('hills', [
      { name: 'Cockatrice', qty: 4, type: 'Monstrosity' },
    ]);
    expect(prose.title).toBe('Pack of Cockatrices');
    expect(prose.description).toBe(
      'Four cockatrices appear among the rocky slopes, cutting off the path ahead.');
    expect(prose.title + prose.description).not.toMatch(/hill giant|stirge/i);
  });

  it('reads singular when the roster is one creature', () => {
    const prose = buildCombatEventProse('hills', [
      { name: 'Hill Giant', qty: 1, type: 'Giant' },
    ]);
    expect(prose.title).toBe('Hill Giant');
    expect(prose.description).toBe(
      'A lone hill giant appears among the rocky slopes, cutting off the path ahead.');
  });

  it('selects a title collective by the bestiary type', () => {
    expect(buildCombatEventProse('plains', [{ name: 'Goblin', qty: 3, type: 'humanoid (any race)' }]).title)
      .toBe('Band of Goblins');
    expect(buildCombatEventProse('plains', [{ name: 'Skeleton', qty: 6, type: 'Undead' }]).title)
      .toBe('Horde of Skeletons');
    expect(buildCombatEventProse('plains', [{ name: 'Young Blue Dragon', qty: 2, type: 'Dragon' }]).title)
      .toBe('Flight of Young Blue Dragons');
    // Unknown/absent type falls back by herd size (never invents a species).
    expect(buildCombatEventProse('plains', [{ name: 'Aboleth', qty: 2 }]).title)
      .toBe('Pack of Aboleths');
    expect(buildCombatEventProse('plains', [{ name: 'Aboleth', qty: 5 }]).title)
      .toBe('Horde of Aboleths');
  });

  it('names every species of a two- and three-species roster', () => {
    const two = buildCombatEventProse('forest', [
      { name: 'Scout Captain', qty: 4, type: 'Humanoid' },
      { name: 'Warrior Veteran', qty: 4, type: 'Humanoid' },
    ]);
    expect(two.title).toBe('Scout Captains and Warrior Veterans');
    expect(two.description).toBe(
      'Four scout captains and four warrior veterans burst from the undergrowth, blocking the trail ahead.');

    const three = buildCombatEventProse('plains', [
      { name: 'Goblin', qty: 2, type: 'Humanoid' },
      { name: 'Wolf', qty: 1, type: 'Beast' },
      { name: 'Skeleton', qty: 1, type: 'Undead' },
    ]);
    expect(three.title).toBe('Goblins, Wolf and Skeleton');
    // A qty-1 species inside a bigger roster reads "a wolf", never "a lone wolf".
    expect(three.description).toBe(
      'Two goblins, a wolf and a skeleton emerge from the tall grass, cutting off the party\'s path.');
  });

  it('uses a faithful collective beyond three species instead of a long list', () => {
    const prose = buildCombatEventProse('swamp', [
      { name: 'Goblin', qty: 2, type: 'Humanoid' },
      { name: 'Wolf', qty: 1, type: 'Beast' },
      { name: 'Skeleton', qty: 1, type: 'Undead' },
      { name: 'Zombie', qty: 2, type: 'Undead' },
    ]);
    expect(prose.title).toBe('Goblins and Other Creatures');
    expect(prose.description).toMatch(/^Two goblins, a wolf, a skeleton and two zombies rise out of the murk/);
  });

  it('agrees the verb with the roster size on every terrain', () => {
    const SINGULAR = {
      plains: 'A lone ogre emerges from the tall grass, cutting off the party\'s path.',
      forest: 'A lone ogre bursts from the undergrowth, blocking the trail ahead.',
      hills: 'A lone ogre appears among the rocky slopes, cutting off the path ahead.',
      mountains: 'A lone ogre blocks the trail through the pass.',
      desert: 'A lone ogre cuts across the dunes, converging on the party.',
      swamp: 'A lone ogre rises out of the murk, surrounding the party.',
      tundra: 'A lone ogre looms through the blowing snow, bearing down on the party.',
      beach: 'A lone ogre comes out of the surf, cutting off the coastal path.',
    };
    for (const terrain of Object.keys(SINGULAR)) {
      const lone = buildCombatEventProse(terrain, [{ name: 'Ogre', qty: 1, type: 'Giant' }]);
      expect(lone.description).toBe(SINGULAR[terrain]);
      const pack = buildCombatEventProse(terrain, [{ name: 'Ogre', qty: 2, type: 'Giant' }]);
      expect(pack.description).toMatch(/^Two ogres (emerge|burst|appear|block|cut|rise|loom|come|stand)\b/);
    }
    // Unknown terrain still produces honest creature-honouring prose.
    const fallback = buildCombatEventProse('underdark', [{ name: 'Ogre', qty: 1, type: 'Giant' }]);
    expect(fallback.description).toBe('A lone ogre stands between the party and the road ahead.');
  });

  it('is deterministic — same roster bytes, same sentences', () => {
    const roster = [{ name: 'Cockatrice', qty: 4, type: 'Monstrosity' }];
    expect(buildCombatEventProse('hills', roster)).toEqual(buildCombatEventProse('hills', roster));
  });

  it('returns null for an empty or countless roster so callers keep the seeded prose', () => {
    expect(buildCombatEventProse('hills', [])).toBeNull();
    expect(buildCombatEventProse('hills', null)).toBeNull();
    expect(buildCombatEventProse('hills', [{ name: 'Ghost', qty: 0 }])).toBeNull();
    expect(buildCombatEventProse('hills', [{ name: '', qty: 2 }])).toBeNull();
  });
});
