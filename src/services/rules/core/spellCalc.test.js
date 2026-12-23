// @maintained-by-ai 2026-12-12
// Base spellCalc coverage: the spellcasting gate (class row, subclass-row fallback
// and required_major), DC math, race traits, subclass cantrip/school adjustments,
// Mystic Arcanum grants, class prepared rules, catalog population, sorting and the
// feat/race fallback. Subclass-prerequisite, passive-gate and spell-thief
// block/stolen list branches are owned by spellCalc-advanced.test.js (#1262).
// S242/#1274 disk law (file tail): the 2014 Wizard lv20 Signature Spell row's
// automation marker — the data half of the capstone grant; the 5e-lane
// always-prepared reader it arms is pinned in spellCalc-advanced.test.js.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getSpellAbilities } from './spellCalc.js';
import { getStore } from '../../../hooks/runtime/useRuntimeState.js';
import classes from '../../../../public/data/classes.json';
import spellsDisk from '../../../../public/data/spells.json';
import racesDisk from '../../../../public/data/races.json';

// Disk catalog rows by name (fix#120: load by name, never hand-transcribe).
const diskSpell = (name) => {
  const row = spellsDisk.find(s => s.name === name);
  if (!row) throw new Error(`test fixture names a spell absent from disk spells.json: ${name}`);
  return row;
};

// Disk subrace rows by name (fix#120 idiom). #1032: the race-trait lane is
// data-driven — fixtures feed the REAL disk subrace shape (racial_traits with
// the structured spell faces), never a name-only stub.
const diskSubrace = (raceName, subraceName) => {
  const race = racesDisk.find(r => r.name === raceName);
  const subrace = race?.subraces?.find(s => s.name === subraceName);
  if (!subrace) throw new Error(`test fixture names a subrace absent from disk races.json: ${subraceName}`);
  return subrace;
};

// Disk race rows by name (fix#120 idiom). #1121: the race-level trait lane is
// data-driven too — Tiefling fixtures feed the REAL disk race shape (traits
// with the structured Infernal Legacy spells face), never a name-only stub.
const diskRace = (name) => {
  const race = racesDisk.find(r => r.name === name);
  if (!race) throw new Error(`test fixture names a race absent from disk races.json: ${name}`);
  return race;
};

const ABILITIES = [
  { name: 'Intelligence', bonus: 4 },
  { name: 'Wisdom', bonus: 3 },
  { name: 'Charisma', bonus: 2 },
  { name: 'Strength', bonus: 1 },
  { name: 'Dexterity', bonus: 0 },
  { name: 'Constitution', bonus: -1 },
];

// Level-5 default with the standard proficiency formula. Class overrides merge onto
// the full Wizard scaffold so callers never rebuild class_levels by hand.
const makePlayerStats = (overrides = {}) => {
  const level = overrides.level ?? 5;
  return {
    name: 'TestWizard',
    level,
    proficiency: overrides.proficiency ?? Math.floor((level - 1) / 4) + 2,
    abilities: overrides.abilities ?? ABILITIES,
    class: {
      name: 'Wizard',
      spell_casting_ability: 'Intelligence',
      major: null,
      subclass: null,
      class_levels: Array.from({ length: level }, () => ({ spellcasting: null })),
      ...(overrides.class || {}),
    },
    race: { name: 'Human', subrace: null, ...(overrides.race || {}) },
    spells: overrides.spells ?? null,
  };
};

const setSpellcasting = (playerStats, spellcasting) => {
  playerStats.class.class_levels[playerStats.level - 1] = { spellcasting };
};

const spellcasting = (opts = {}) => ({
  cantrips_known: 3,
  spells_known: 0,
  spellCastingAbility: 'Intelligence',
  ...opts,
});

const names = (result) => result.spells.map(s => s.name);

const casterWith = (castingAbility, { class: classOverrides, spellcasting: scOverrides, ...rest } = {}) => {
  const stats = makePlayerStats({
    ...rest,
    class: { spell_casting_ability: castingAbility, ...classOverrides },
  });
  setSpellcasting(stats, spellcasting({ spellCastingAbility: castingAbility, ...scOverrides }));
  return stats;
};

describe('spellCalc', () => {
  beforeEach(() => {
    const store = getStore('TestWizard');
    Array.from(store.keys()).forEach(key => store.delete(key));
  });

  describe('getSpellAbilities', () => {
    it('gates spellcasting on container presence and required_major', () => {
      // No class spellcasting row and no fallback spells: nothing to build from.
      expect(getSpellAbilities([], makePlayerStats())).toBeNull();

      // required_major matching neither major nor subclass blocks the row.
      const blocked = casterWith('Intelligence', {
        spellcasting: { required_major: 'OtherSubclass' },
        class: { major: { name: 'Evocation' } },
      });
      expect(getSpellAbilities([], blocked)).toBeNull();

      // Matching the major name admits the row...
      const majorMatch = casterWith('Intelligence', {
        spellcasting: { required_major: 'Evocation' },
        class: { major: { name: 'Evocation' } },
      });
      const majorResult = getSpellAbilities([], majorMatch);
      expect(majorResult.spellCastingAbility).toBe('Intelligence');
      expect(majorResult.saveDc).toBe(15);

      // ...and so does matching the subclass name.
      const subclassMatch = casterWith('Intelligence', {
        spellcasting: { required_major: 'School of Necromancy' },
        class: { subclass: { name: 'School of Necromancy' } },
      });
      const subclassResult = getSpellAbilities([], subclassMatch);
      expect(subclassResult.spellCastingAbility).toBe('Intelligence');
      expect(subclassResult.saveDc).toBe(15);
    });

    it('resolves spellcasting from the subclass row when the class row carries none', () => {
      // Fighter disk rows never carry spellcasting — an Eldritch Knight's container
      // arrives through the getHighestSubclassLevel fallback (spellCalc.js:75-77).
      // The disk subclass row is loaded by name (fix#120: never hand-transcribe).
      const fighter = classes.find(c => c.name === 'Fighter');
      const ek = fighter.subclasses.find(s => s.name === 'Eldritch Knight');
      const stats = makePlayerStats({
        class: {
          name: 'Fighter',
          spell_casting_ability: 'Intelligence',
          subclass: { name: 'Eldritch Knight', class_levels: ek.class_levels },
        },
      });
      // makePlayerStats leaves every class_levels row spellcasting-less.
      const ekRow = ek.class_levels.find(r => r.level === 5).spellcasting;
      const result = getSpellAbilities([], stats);
      expect(result).toMatchObject({
        cantrips_known: ekRow.cantrips_known,
        spells_known: ekRow.spells_known,
        spell_slots_level_1: ekRow.spell_slots_level_1,
        spellCastingAbility: 'Intelligence',
        schoolLimits: ['abjuration', 'evocation'],
        saveDc: 15, // 8 + INT 4 + prof 3 at level 5
      });
    });

    it('computes modifier, toHit and saveDc from the resolved casting ability', () => {
      const castWith = (ability) => getSpellAbilities([], casterWith(ability));
      // Level 5: proficiency +3, save DC = 8 + mod + prof.
      expect(castWith('Intelligence')).toMatchObject({ modifier: 4, toHit: 7, saveDc: 15 });
      // Falsifying swap: INT -> CHA moves DC and toHit by the ability delta (-2).
      expect(castWith('Charisma')).toMatchObject({ modifier: 2, toHit: 5, saveDc: 13 });
      // Negative modifiers subtract from both.
      expect(castWith('Constitution')).toMatchObject({ modifier: -1, toHit: 2, saveDc: 10 });
    });

    it('#1121: Tiefling Infernal Legacy ladder goes live from the disk face — Thaumaturgy / Hellish Rebuke @3 / Darkness @5', () => {
      // The race-level data-driven lane reads the disk Infernal Legacy `spells`
      // face (the retired race-name carrier's successor): min_character_level
      // gates the ladder rows at the character level; the catalog level buckets
      // the counters (level 0 → cantrips_known, above → spells_known).
      // #1140 (S76 Shape A — pin [2], the class-caster variant): the bag carries
      // a CLASS spell (Magic Missile) beside the race grants — the Infernal
      // Legacy rows carry the race-book CHA stamp while the class row stays
      // unstamped and resolves against the INT container.
      const catalog = [diskSpell('Thaumaturgy'), diskSpell('Hellish Rebuke'), diskSpell('Darkness'), diskSpell('Magic Missile')];
      const tieflingAt = (level) => {
        const stats = makePlayerStats({ level, race: diskRace('Tiefling'), spells: ['Magic Missile'] });
        setSpellcasting(stats, spellcasting());
        return getSpellAbilities(catalog, stats);
      };
      // Level 2: only the cantrip (both ladder rows gated).
      const lvl2 = tieflingAt(2);
      expect(lvl2.cantrips_known).toBe(4); // 3 class + Thaumaturgy
      expect(lvl2.spells_known).toBe(0);
      expect(names(lvl2)).toEqual(['Thaumaturgy', 'Magic Missile']);

      // Level 3 boundary: + Hellish Rebuke (leveled → spells_known).
      const lvl3 = tieflingAt(3);
      expect(lvl3.cantrips_known).toBe(4);
      expect(lvl3.spells_known).toBe(1);
      expect(lvl3.spells.map(s => [s.name, s.prepared])).toEqual([
        ['Thaumaturgy', 'Always'],
        ['Hellish Rebuke', 'Always'],
        ['Magic Missile', ''],
      ]);
      // #1140: race-grant rows carry the CHA stamp; the class row stays unstamped
      // (container INT — the Wizard's own spellcasting).
      expect(lvl3.spells.find(s => s.name === 'Thaumaturgy').spellCastingAbility).toBe('Charisma');
      expect(lvl3.spells.find(s => s.name === 'Hellish Rebuke').spellCastingAbility).toBe('Charisma');
      expect(lvl3.spells.find(s => s.name === 'Magic Missile').spellCastingAbility).toBeUndefined();
      expect(lvl3.spellCastingAbility).toBe('Intelligence'); // the container — untouched

      // Level 5: + Darkness — the full book ladder (PHB 2014 Tiefling; the
      // retired carrier never granted this rung, the disk face does).
      const lvl5 = tieflingAt(5);
      expect(lvl5.spells_known).toBe(2);
      expect(names(lvl5)).toEqual(['Thaumaturgy', 'Hellish Rebuke', 'Magic Missile', 'Darkness']);
      expect(lvl5.spells.filter(s => s.name !== 'Magic Missile').every(s => s.spellCastingAbility === 'Charisma')).toBe(true);
    });

    it('grants High Elf cantrip count and Forest Gnome Minor Illusion while casting', () => {
      // #1032: fixtures feed the REAL disk subrace shape — the data-driven lane
      // reads the structured faces, and the pinned behavior is unchanged.
      const highElf = casterWith('Intelligence', { race: { name: 'Elf', subrace: diskSubrace('Elf', 'High Elf') } });
      const heResult = getSpellAbilities([], highElf);
      expect(heResult.cantrips_known).toBe(4);
      // S123 honest absence: the menu face pushes NO row — no pick yet → no
      // row, nothing stamped (the disk `choose: 1` menu count; a menu is never
      // a stamped grant). The pick stamps only once the wizard selection lane
      // persists it (the arm below).
      expect(heResult.spells).toEqual([]);

      // S123/#1277: once the pick is RECORDED (raceCantripPicks — the
      // provenance record; the bag alone cannot attribute a class-list name
      // like Fire Bolt on a Wizard host — #1277 face a: the class could have
      // granted it), the row carries the race-book INT stamp — the menu face
      // still pushes nothing (the stamp rides the recorded pick's row;
      // INT == the container here, the stamp still rides the row — the #1140
      // warlock-stacking shape). makePlayerStats is a whitelist builder — the
      // record rides alongside it (the magicInitiateInstances idiom, :764).
      const hePicked = {
        ...casterWith('Intelligence', {
          race: { name: 'Elf', subrace: diskSubrace('Elf', 'High Elf') },
          spells: ['Fire Bolt'],
        }),
        raceCantripPicks: ['Fire Bolt'],
      };
      const hePickResult = getSpellAbilities([diskSpell('Fire Bolt')], hePicked);
      expect(hePickResult.cantrips_known).toBe(4); // 3 class + the menu pick-count
      expect(hePickResult.spells.find(s => s.name === 'Fire Bolt').spellCastingAbility).toBe('Intelligence');

      const gnome = casterWith('Intelligence', { race: { name: 'Gnome', subrace: diskSubrace('Gnome', 'Forest Gnome') } });
      const fgResult = getSpellAbilities([diskSpell('Minor Illusion')], gnome);
      expect(fgResult.cantrips_known).toBe(4);
      expect(fgResult.spells.map(s => [s.name, s.prepared])).toEqual([['Minor Illusion', 'Always']]);
      // #1140: the granted row carries the race-book INT stamp (Forest Gnome).
      expect(fgResult.spells[0].spellCastingAbility).toBe('Intelligence');
    });

    it('S123: the High Elf choice-menu pick stamps the race-book INT below a non-INT container (the #1140-F1 live edge)', () => {
      // The #1140 F1 residual, now ruled (S123): the `choose: 1` menu's pick
      // persists via the wizard selection lane; the race lane stamps the
      // persisted row with the race-book ability (RACE_SPELLCASTING_ABILITIES
      // 'High Elf' → Intelligence — the disk trait: "Intelligence is your
      // spellcasting ability for it"), BELOW the container's class-field
      // ability. The F1 live edge: a High Elf Monk (the 5e disk row authors
      // spell_casting_ability 'Wisdom' with NO spellcasting table → the
      // fallback container) — the chosen cantrip resolves INT (book), not the
      // Monk's WIS class field.
      const result = getSpellAbilities([diskSpell('Fire Bolt')], makePlayerStats({
        class: { name: 'Monk', spell_casting_ability: 'Wisdom' },
        race: { name: 'Elf', subrace: diskSubrace('Elf', 'High Elf') },
        spells: ['Fire Bolt'],
      }));
      // The falsifier: the chosen cantrip carries the race-book INT stamp
      // (pre-fix the row was unstamped and resolved the container's WIS).
      expect(result.spells.find(s => s.name === 'Fire Bolt').spellCastingAbility).toBe('Intelligence');
      // The container keeps the class-field ability — never a container-level
      // overwrite (the B1 law; the display header stays the Monk's WIS and the
      // container math is byte-identical).
      expect(result.spellCastingAbility).toBe('Wisdom');
      // The row is catalog-expanded and Always (cantrip) — the stamp rides the
      // finalizeSpellList carry across the remap.
      expect(result.spells[0].level).toBe(0);
      expect(result.spells[0].prepared).toBe('Always');
    });

    it('S123/#1277 control: the choice stamp touches the RECORDED pick row only — a class row beside the pick stays unstamped', () => {
      // High Elf Wizard (INT class): the recorded pick (Fire Bolt —
      // raceCantripPicks) stamps INT; the class row (Magic Missile — NOT a menu
      // name) stays unstamped and resolves the INT container; the container is
      // untouched. #1277 face (a): Fire Bolt is ALSO class-list attributable
      // (Wizard list), so only the RECORD attributes it — the bag alone cannot
      // prove a menu-name row is the race pick rather than a class cantrip.
      const result = getSpellAbilities([diskSpell('Fire Bolt'), diskSpell('Magic Missile')], {
        ...casterWith('Intelligence', {
          race: { name: 'Elf', subrace: diskSubrace('Elf', 'High Elf') },
          spells: ['Fire Bolt', 'Magic Missile'],
        }),
        raceCantripPicks: ['Fire Bolt'],
      });
      expect(result.spells.find(s => s.name === 'Fire Bolt').spellCastingAbility).toBe('Intelligence');
      expect(result.spells.find(s => s.name === 'Magic Missile').spellCastingAbility).toBeUndefined();
      expect(result.spellCastingAbility).toBe('Intelligence');
    });

    // #1277 (S244 — the provenance-bearing race-cantrip pick). The flat bag
    // carried NO pick provenance, so the race lane stamped EVERY menu-name row
    // (face a: class-list cantrips, MI rows and the subclass Light row all
    // carried the race INT stamp) and the no-caster-host counter double-counted
    // the menu grant (face b: High Elf Monk read 2, book 1). resolveRaceCan-
    // TripPicks gives the pick its provenance (the persisted raceCantripPicks
    // record, or derived elimination) — these pins are the owner's 2026-12-23
    // re-adjudication falsifiers + the #1237 legal-build controls.
    describe('#1277 (S244) — the race-cantrip pick provenance resolves both faces', () => {
      const highElfRace = { name: 'Elf', subrace: diskSubrace('Elf', 'High Elf') };

      it('face (a) falsifier: a High Elf Sorcerer CLASS cantrip stays unstamped; the RECORDED race pick stamps INT', () => {
        // The (a)-2 live edge, both arms. All 14 menu names are Sorcerer-list
        // cantrips on disk, so a class-list name is NEVER provably the race
        // pick from the bag alone — only the record attributes it.
        const catalog = [diskSpell('Fire Bolt'), diskSpell('Shocking Grasp'), diskSpell('Prestidigitation')];
        const sorcerer = (overrides) => ({
          ...casterWith('Charisma', {
            class: { name: 'Sorcerer' },
            race: highElfRace,
            spells: ['Fire Bolt', 'Shocking Grasp', 'Prestidigitation'],
          }),
          ...overrides,
        });

        // Arm 1 — NO pick recorded: the class cantrips (menu names, but
        // class-list attributable) carry NO race stamp; they resolve the CHA
        // container. Pre-fix all three carried the race INT stamp.
        const noPick = getSpellAbilities(catalog, sorcerer());
        expect(noPick.spells.find(s => s.name === 'Fire Bolt').spellCastingAbility).toBeUndefined();
        expect(noPick.spells.find(s => s.name === 'Shocking Grasp').spellCastingAbility).toBeUndefined();
        expect(noPick.spells.find(s => s.name === 'Prestidigitation').spellCastingAbility).toBeUndefined();
        expect(noPick.spellCastingAbility).toBe('Charisma');

        // Arm 2 — the race pick RECORDED: it alone stamps the race-book INT;
        // the class cantrips beside it stay unstamped (book CHA).
        const withPick = getSpellAbilities(catalog, sorcerer({ raceCantripPicks: ['Prestidigitation'] }));
        expect(withPick.spells.find(s => s.name === 'Prestidigitation').spellCastingAbility).toBe('Intelligence');
        expect(withPick.spells.find(s => s.name === 'Fire Bolt').spellCastingAbility).toBeUndefined();
        expect(withPick.spells.find(s => s.name === 'Shocking Grasp').spellCastingAbility).toBeUndefined();
        expect(withPick.spellCastingAbility).toBe('Charisma');
      });

      it('face (b) falsifier: High Elf Monk cantrips_known == 1; Fighter + Magic Initiate + pick == 3', () => {
        // The no-caster-host double-count, both falsifier builds. The pick row
        // is attributed (derived elimination — a non-caster host's class list
        // grants it nothing), so the fallback lane yields its count to the race
        // lane's bump: the menu grant counts EXACTLY ONCE.
        const monk = getSpellAbilities([diskSpell('Fire Bolt')], makePlayerStats({
          class: { name: 'Monk', spell_casting_ability: 'Wisdom' },
          race: highElfRace,
          spells: ['Fire Bolt'],
        }));
        expect(monk.cantrips_known).toBe(1); // pre-fix: 2 (the row counted AND the bump)
        expect(monk.spells.find(s => s.name === 'Fire Bolt').spellCastingAbility).toBe('Intelligence');

        const fighter = {
          ...makePlayerStats({
            level: 1,
            class: { name: 'Fighter', spell_casting_ability: 'Intelligence' },
            race: highElfRace,
            spells: ['Light', 'Vicious Mockery', 'Prestidigitation'],
          }),
          magicInitiateInstances: [{ class: 'Bard', cantrips: ['Light', 'Vicious Mockery'], level1Spell: null }],
        };
        const fighterResult = getSpellAbilities(
          [diskSpell('Light'), diskSpell('Vicious Mockery'), diskSpell('Prestidigitation')],
          fighter
        );
        expect(fighterResult.cantrips_known).toBe(3); // 2 MI cantrips + 1 race pick; pre-fix: 4
        // The MI rows keep the feat-list CHA; the race pick carries INT.
        expect(fighterResult.spells.find(s => s.name === 'Light').spellCastingAbility).toBe('Charisma');
        expect(fighterResult.spells.find(s => s.name === 'Vicious Mockery').spellCastingAbility).toBe('Charisma');
        expect(fighterResult.spells.find(s => s.name === 'Prestidigitation').spellCastingAbility).toBe('Intelligence');
      });

      it('#1237 control (a)-1: Magic Initiate rows keep their feat-list stamp — the race lane no longer overwrites them', () => {
        // High Elf Fighter + MI (Bard) [Minor Illusion, Mending] + Charm Person
        // (#1140's own MI (Bard) pin pair). Minor Illusion/Mending are menu
        // names BUT feat-attributed — the derived arm never claims them, so the
        // feat-list CHA survives. Pre-fix the race lane overwrote them to INT.
        const catalog = [diskSpell('Minor Illusion'), diskSpell('Mending'), diskSpell('Charm Person')];
        const fighter = {
          ...makePlayerStats({
            level: 1,
            class: { name: 'Fighter', spell_casting_ability: 'Intelligence' },
            race: highElfRace,
            spells: ['Minor Illusion', 'Mending', 'Charm Person'],
          }),
          magicInitiateInstances: [{ class: 'Bard', cantrips: ['Minor Illusion', 'Mending'], level1Spell: 'Charm Person' }],
        };
        const result = getSpellAbilities(catalog, fighter);
        expect(result.spells.find(s => s.name === 'Minor Illusion').spellCastingAbility).toBe('Charisma');
        expect(result.spells.find(s => s.name === 'Mending').spellCastingAbility).toBe('Charisma');
        expect(result.spells.find(s => s.name === 'Charm Person').spellCastingAbility).toBe('Charisma');
      });

      it('#1237 control (a)-3: the Light-domain Cleric subclass Light row keeps the Cleric WIS ability', () => {
        // Light is a menu name, but the subclass-bonus row is not the bag's
        // race pick — it stays unstamped and resolves the Cleric's WIS
        // container. Pre-fix the race lane stamped it INT.
        const cleric = casterWith('Wisdom', {
          class: { name: 'Cleric', subclass: { name: 'Light' } },
          race: highElfRace,
          spells: [],
        });
        const result = getSpellAbilities([diskSpell('Light')], cleric);
        expect(result.spells.find(s => s.name === 'Light').spellCastingAbility).toBeUndefined();
        expect(result.spellCastingAbility).toBe('Wisdom');
      });

      it('#1237 control (b) pre-pick: the pending race grant still counts — the MI-only build reads 3', () => {
        // #1032's disk pick-count design survives: the grant exists from
        // creation (identity pending), so the bump still counts it. Light is
        // feat-attributed (never the race pick), so the fallback lane counts
        // both MI cantrips and the bump adds the pending grant.
        const fighter = {
          ...makePlayerStats({
            level: 1,
            class: { name: 'Fighter', spell_casting_ability: 'Intelligence' },
            race: highElfRace,
            spells: ['Light', 'Vicious Mockery'],
          }),
          magicInitiateInstances: [{ class: 'Bard', cantrips: ['Light', 'Vicious Mockery'], level1Spell: null }],
        };
        const result = getSpellAbilities([diskSpell('Light'), diskSpell('Vicious Mockery')], fighter);
        expect(result.cantrips_known).toBe(3);
      });

      it('#1277: a raceCantripPicks entry outside the menu universe is refused LOUD; a valid entry still attributes', () => {
        // B5-13 no-fallback law: the record never launders an out-of-universe
        // name back into state (the signatureSpellsHandler :127-139 idiom).
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const stats = {
          ...makePlayerStats({
            class: { name: 'Monk', spell_casting_ability: 'Wisdom' },
            race: highElfRace,
            spells: ['Fire Bolt', 'Vicious Mockery'],
          }),
          raceCantripPicks: ['Fire Bolt', 'Vicious Mockery'], // Vicious Mockery is NOT in the 14-name menu
        };
        const result = getSpellAbilities([diskSpell('Fire Bolt'), diskSpell('Vicious Mockery')], stats);
        expect(errSpy.mock.calls.some(c => String(c[0]).includes('outside the race-cantrip menu universe'))).toBe(true);
        expect(result.spells.find(s => s.name === 'Fire Bolt').spellCastingAbility).toBe('Intelligence'); // valid entry attributes
        expect(result.spells.find(s => s.name === 'Vicious Mockery').spellCastingAbility).toBeUndefined(); // refused entry does not
        errSpy.mockRestore();
      });
    });

    it('creates a race-only spellcasting container for non-caster classes', () => {
      // Tiefling Barbarian: Charisma container with its trait spells (disk
      // Infernal Legacy face; the level-5 default grants the full ladder —
      // the retired carrier stopped at Hellish Rebuke).
      const tiefling = getSpellAbilities(
        [diskSpell('Thaumaturgy'), diskSpell('Hellish Rebuke'), diskSpell('Darkness')],
        makePlayerStats({
          class: { name: 'Barbarian', spell_casting_ability: null },
          race: diskRace('Tiefling'),
        })
      );
      expect(tiefling.spellCastingAbility).toBe('Charisma');
      expect(tiefling.cantrips_known).toBe(1);
      expect(tiefling.spells_known).toBe(2);
      expect(tiefling.spells.map(s => [s.name, s.prepared])).toEqual([
        ['Thaumaturgy', 'Always'],
        ['Hellish Rebuke', 'Always'],
        ['Darkness', 'Always'],
      ]);
      // #1140: every granted row carries the race-book CHA stamp (here equal to
      // the container — the Barbarian fixture's null class field leaves the
      // race-seeded ability in place; the stamp still rides the row).
      expect(tiefling.spells.every(s => s.spellCastingAbility === 'Charisma')).toBe(true);
      // Container ability resolves through the ability rows: CHA +2, prof +3.
      expect(tiefling).toMatchObject({ modifier: 2, toHit: 5, saveDc: 13 });

      // High Elf Ranger: Intelligence container, cantrip count only.
      const highElf = getSpellAbilities([], makePlayerStats({
        class: { name: 'Ranger', spell_casting_ability: null },
        race: { name: 'Elf', subrace: diskSubrace('Elf', 'High Elf') },
      }));
      expect(highElf.spellCastingAbility).toBe('Intelligence');
      expect(highElf.cantrips_known).toBe(1);
      expect(highElf.spells).toEqual([]);

      // Forest Gnome Fighter: Intelligence container with stamped Minor Illusion.
      const gnome = getSpellAbilities([diskSpell('Minor Illusion')], makePlayerStats({
        class: { name: 'Fighter', spell_casting_ability: null },
        race: { name: 'Gnome', subrace: diskSubrace('Gnome', 'Forest Gnome') },
      }));
      expect(gnome.spellCastingAbility).toBe('Intelligence');
      expect(gnome.cantrips_known).toBe(1);
      expect(gnome.spells.map(s => [s.name, s.prepared])).toEqual([['Minor Illusion', 'Always']]);
      // #1140: the granted row carries the race-book INT stamp.
      expect(gnome.spells[0].spellCastingAbility).toBe('Intelligence');
    });

    it('#1032: Dark Elf Drow Magic grants go live — level-gated and catalog-bucketed on a class caster', () => {
      // The data-driven lane reads the disk Drow Magic face: Dancing Lights
      // (cantrip), Faerie Fire @3, Darkness @5 — min_character_level gates the
      // ladder rows at the character level; the catalog level picks the counter
      // bucket (level 0 → cantrips_known, above → spells_known).
      const catalog = [diskSpell('Dancing Lights'), diskSpell('Faerie Fire'), diskSpell('Darkness')];
      const darkElf = (level) => casterWith('Charisma', {
        level,
        race: { name: 'Elf', subrace: diskSubrace('Elf', 'Dark Elf') },
      });

      // Level 2: Dancing Lights only (both ladder rows gated).
      const lv2 = getSpellAbilities(catalog, darkElf(2));
      expect(lv2.cantrips_known).toBe(4); // 3 class + Dancing Lights
      expect(lv2.spells_known).toBe(0);
      expect(names(lv2)).toEqual(['Dancing Lights']);

      // Level 4: + Faerie Fire (leveled → spells_known); Darkness still gated.
      const lv4 = getSpellAbilities(catalog, darkElf(4));
      expect(lv4.cantrips_known).toBe(4);
      expect(lv4.spells_known).toBe(1);
      expect(lv4.spells.map(s => [s.name, s.prepared])).toEqual([
        ['Dancing Lights', 'Always'],
        ['Faerie Fire', 'Always'],
      ]);

      // Level 5: + Darkness — the full ladder.
      const lv5 = getSpellAbilities(catalog, darkElf(5));
      expect(lv5.spells_known).toBe(2);
      expect(names(lv5)).toEqual(['Dancing Lights', 'Faerie Fire', 'Darkness']);
    });

    it('#1032: Dark Elf non-caster container — Charisma, the full ladder stamps at level 5', () => {
      const catalog = [diskSpell('Dancing Lights'), diskSpell('Faerie Fire'), diskSpell('Darkness')];
      const result = getSpellAbilities(catalog, makePlayerStats({
        level: 5,
        class: { name: 'Barbarian', spell_casting_ability: null },
        race: { name: 'Elf', subrace: diskSubrace('Elf', 'Dark Elf') },
      }));
      expect(result.spellCastingAbility).toBe('Charisma');
      expect(result.cantrips_known).toBe(1);
      expect(result.spells_known).toBe(2);
      expect(result.spells.map(s => [s.name, s.prepared])).toEqual([
        ['Dancing Lights', 'Always'],
        ['Faerie Fire', 'Always'],
        ['Darkness', 'Always'],
      ]);
      // #1140 (pin [6]): every granted row carries the race-book CHA stamp
      // (Drow Magic: "Charisma is your spellcasting ability for these spells").
      expect(result.spells.every(s => s.spellCastingAbility === 'Charisma')).toBe(true);
      // Container ability resolves through the ability rows: CHA +2, prof +3.
      expect(result).toMatchObject({ modifier: 2, toHit: 5, saveDc: 13 });
    });

    it('#1032: Earth Genasi Merge With Stone goes live — Constitution container, Pass Without Trace', () => {
      const result = getSpellAbilities([diskSpell('Pass Without Trace')], makePlayerStats({
        level: 3,
        class: { name: 'Fighter', spell_casting_ability: null },
        race: { name: 'Genasi', subrace: diskSubrace('Genasi', 'Earth Genasi') },
      }));
      expect(result.spellCastingAbility).toBe('Constitution');
      expect(result.cantrips_known).toBe(0);
      expect(result.spells_known).toBe(1);
      expect(result.spells.map(s => [s.name, s.prepared, s.level])).toEqual([['Pass Without Trace', 'Always', 2]]);
      // #1140 (pin [6]): the granted row carries the race-book CON stamp
      // (Merge With Stone: "Constitution is your spellcasting ability for
      // this spell").
      expect(result.spells[0].spellCastingAbility).toBe('Constitution');
      // CON -1, prof +2 at level 3.
      expect(result).toMatchObject({ modifier: -1, toHit: 1, saveDc: 9 });
    });

    it('#1032: a name-only subrace shape grants nothing — the retired hardcode is data-driven now', () => {
      // The old lane keyed on subrace NAME; the data-driven lane reads the
      // structured faces (racial_traits). A name-only stub attributes nothing —
      // the mechanism-shift regression guard.
      const result = getSpellAbilities([diskSpell('Minor Illusion')], casterWith('Intelligence', {
        race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } },
      }));
      expect(result.cantrips_known).toBe(3);
      expect(result.spells).toEqual([]);
    });

    // #1268 5e twin (mirrors fix#91 spellCalc2024.js bumpCounterIfTracked): the 5e
    // disk census shows Wizard/Druid/Paladin rows carry NO spells_known and
    // Paladin/Ranger rows NO cantrips_known; the race-trait lane used to `+=`
    // straight onto those absent keys, seeding NaN. Post-fix the race-trait lane
    // bumps ONLY tracked keys: absent + count>0 skips LOUD, absent + 0 stays
    // silent, tracked keys accumulate byte-intact. The host tests below pin the
    // disk premise at their tested levels.
    describe('#1268 twin: race-trait counters never seed NaN on untracked disk hosts', () => {
      const diskLevels = (className) => classes.find(c => c.name === className).class_levels;
      const diskHost = (className, level, race, castingAbility) => makePlayerStats({
        level,
        race,
        spells: ['Magic Missile'],
        class: {
          name: className,
          spell_casting_ability: castingAbility,
          class_levels: diskLevels(className),
        },
      });

      it('Wizard host: Tiefling lv3 spells_known loud-skips absent key, lv2 silent, never NaN; cantrips track', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // #1121: disk race row (the data-driven lane resolves the grants through
        // the catalog — the bump only fires on a catalog-resolved row).
        const catalog = [diskSpell('Thaumaturgy'), diskSpell('Hellish Rebuke'), diskSpell('Darkness')];

        const lv3 = getSpellAbilities(catalog, diskHost('Wizard', 3, diskRace('Tiefling'), 'Intelligence'));
        expect(Number.isNaN(lv3.spells_known), 'lv3 spells_known must never be NaN').toBe(false);
        expect(lv3.spells_known, 'untracked host keeps the key absent').toBeUndefined();
        expect(errSpy.mock.calls.some(c => String(c[0]).includes("lineage counter 'spells_known' absent"))).toBe(true);
        // cantrips_known IS present on the Wizard disk row — tracked bump accumulates.
        expect(lv3.cantrips_known).toBe(diskLevels('Wizard')[2].spellcasting.cantrips_known + 1);
        // Always-prepared rows are the canonical record on the untracked counter.
        expect(lv3.spells.map(s => [s.name, s.prepared])).toContainEqual(['Hellish Rebuke', 'Always']);
        expect(lv3.spells.map(s => [s.name, s.prepared])).toContainEqual(['Thaumaturgy', 'Always']);

        // lv2: no leveled grant gated in — absent-key arm stays silent.
        errSpy.mockClear();
        const lv2 = getSpellAbilities(catalog, diskHost('Wizard', 2, diskRace('Tiefling'), 'Intelligence'));
        expect(Number.isNaN(lv2.spells_known)).toBe(false);
        expect(lv2.spells_known).toBeUndefined();
        expect(errSpy.mock.calls.some(c => String(c[0]).includes("lineage counter 'spells_known' absent"))).toBe(false);
        errSpy.mockRestore();
      });

      it('Paladin host: both counters absent — Tiefling bumps skip loud; class-list rule canonicalises spells_known to null', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const catalog = [diskSpell('Thaumaturgy'), diskSpell('Hellish Rebuke'), diskSpell('Darkness')];
        const result = getSpellAbilities(catalog, diskHost('Paladin', 3, diskRace('Tiefling'), 'Charisma'));
        expect(Number.isNaN(result.cantrips_known)).toBe(false);
        expect(result.cantrips_known).toBeUndefined();
        expect(Number.isNaN(result.spells_known)).toBe(false);
        // addAllClassListSpells stamps spells_known null (whole-list prepared) — the
        // loud race-lane skip still fired before that canonicalisation.
        expect(result.spells_known).toBeNull();
        expect(errSpy.mock.calls.some(c => String(c[0]).includes("lineage counter 'cantrips_known' absent"))).toBe(true);
        expect(errSpy.mock.calls.some(c => String(c[0]).includes("lineage counter 'spells_known' absent"))).toBe(true);
        errSpy.mockRestore();
      });

      it('Ranger host: High Elf cantrip loud-skips untracked cantrips_known; tracked spells_known untouched silent', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getSpellAbilities([], diskHost('Ranger', 5, { name: 'Elf', subrace: diskSubrace('Elf', 'High Elf') }, 'Wisdom'));
        expect(Number.isNaN(result.cantrips_known)).toBe(false);
        expect(result.cantrips_known).toBeUndefined();
        expect(errSpy.mock.calls.some(c => String(c[0]).includes("lineage counter 'cantrips_known' absent"))).toBe(true);
        // spells_known is tracked on Ranger disk rows and High Elf grants no leveled spell.
        expect(result.spells_known).toBe(diskLevels('Ranger')[4].spellcasting.spells_known);
        expect(errSpy.mock.calls.some(c => String(c[0]).includes("lineage counter 'spells_known' absent"))).toBe(false);
        errSpy.mockRestore();
      });
    });

    it('applies subclass bonus cantrips: Light pushes a row, Nature and Land bump the count', () => {
      const light = makePlayerStats({ class: { subclass: { name: 'Light' } }, spells: ['Fire Bolt'] });
      setSpellcasting(light, spellcasting());
      const lightResult = getSpellAbilities([], light);
      expect(lightResult.cantrips_known).toBe(4);
      expect(lightResult.spells).toEqual([
        { name: 'Fire Bolt', prepared: '' },
        { name: 'Light', prepared: '' },
      ]);

      // fix#348(b): spells:null NO LONGER skips the grants — the whole-list Druid still
      // canonicalises spells_known to null, and the Nature bump lands with a null bag.
      const nature = casterWith('Wisdom', {
        class: { name: 'Druid', subclass: { name: 'Nature' } },
        spells: [],
        spellcasting: { cantrips_known: 2 },
      });
      const natureResult = getSpellAbilities([], nature);
      expect(natureResult.cantrips_known).toBe(3);
      expect(natureResult.spells).toEqual([]);
      expect(natureResult.spells_known).toBeNull();

      // Land lives in the applySubclassAdjustments lane (not the subclass-bonus
      // lane above): count-only bump, no row pushed.
      const land = casterWith('Wisdom', {
        class: { name: 'Druid', subclass: { name: 'Land' } },
        spells: [],
        spellcasting: { cantrips_known: 2 },
      });
      const landResult = getSpellAbilities([], land);
      expect(landResult.cantrips_known).toBe(3);
      expect(landResult.spells).toEqual([]);
    });

    it('applies subclass cantrip grants and school limits: null-bag AT, push dedupe, Light, Eldritch Knight', () => {
      // fix#348(b) falsifiability arm: NULL spell bag still receives the AT bonus
      // cantrip grant — the grants belong to the subclass feature, not the bag.
      // Pre-fix the early-return on null spells skipped both the pushed row and the
      // +3 bump (cantrips_known stayed 3, spells stayed []). Rogue is an
      // all-prepared class, so the pushed Mage Hand is stamped Always.
      const nullBagTrickster = makePlayerStats({ class: { name: 'Rogue', subclass: { name: 'Arcane Trickster' } }, spells: null });
      setSpellcasting(nullBagTrickster, spellcasting());
      const nullBagResult = getSpellAbilities([], nullBagTrickster);
      expect(nullBagResult.schoolLimits).toEqual(['enchantment', 'illusion']);
      expect(nullBagResult.cantrips_known).toBe(6);
      expect(nullBagResult.spells).toEqual([{ name: 'Mage Hand', prepared: 'Always' }]);

      // Mage Hand already in the bag: the push guard keeps a single row.
      const trickster = makePlayerStats({ class: { name: 'Rogue', subclass: { name: 'Arcane Trickster' } }, spells: ['Mage Hand'] });
      setSpellcasting(trickster, spellcasting());
      const trickResult = getSpellAbilities([], trickster);
      expect(trickResult.cantrips_known).toBe(6);
      expect(trickResult.spells).toEqual([{ name: 'Mage Hand', prepared: 'Always' }]);

      // Null-bag Light caster: the pushed Light row lands even with no persisted bag.
      // Cleric is a prepared caster (maxPreparedSpells branch) — the pushed row keeps
      // prepared:'' until the sheet selects it (all-prepared stamping belongs to Rogue).
      const nullBagLight = makePlayerStats({ class: { name: 'Cleric', subclass: { name: 'Light' } }, spells: null });
      setSpellcasting(nullBagLight, spellcasting());
      const nullBagLightResult = getSpellAbilities([], nullBagLight);
      expect(nullBagLightResult.cantrips_known).toBe(4);
      expect(nullBagLightResult.spells).toEqual([{ name: 'Light', prepared: '' }]);

      // Eldritch Knight gets its own limit pair and no bonus cantrips.
      const knight = makePlayerStats({ class: { name: 'Fighter', subclass: { name: 'Eldritch Knight' } } });
      setSpellcasting(knight, spellcasting());
      const knightResult = getSpellAbilities([], knight);
      expect(knightResult.schoolLimits).toEqual(['abjuration', 'evocation']);
      expect(knightResult.cantrips_known).toBe(3);
      expect(knightResult.spells).toEqual([]);
    });

    it('caps prepared spells by class formula (full caster and half caster)', () => {
      // Wizard level 5 + INT +4 = 9.
      expect(getSpellAbilities([], casterWith('Intelligence')).maxPreparedSpells).toBe(9);
      // Paladin half-caster: CHA +2 + floor(5/2) = 4.
      expect(getSpellAbilities([], casterWith('Charisma', { class: { name: 'Paladin' } })).maxPreparedSpells).toBe(4);
    });

    it('marks every spell Always and sets no cap for all-prepared classes', () => {
      const allSpells = [
        { name: 'Charm Person', level: 1, classes: ['Sorcerer'] },
        { name: 'Fire Bolt', level: 0, classes: ['Sorcerer'] },
      ];
      const result = getSpellAbilities(allSpells, casterWith('Charisma', {
        class: { name: 'Sorcerer' },
        spells: ['Charm Person', 'Fire Bolt'],
        spellcasting: { spells_known: 3 },
      }));
      expect(result.maxPreparedSpells).toBeUndefined();
      expect(result.spells.map(s => [s.name, s.prepared])).toEqual([
        ['Fire Bolt', 'Always'],
        ['Charm Person', 'Always'],
      ]);
    });

    it('expands rows from the catalog, stamps cantrips Always, preserves unknown spells', () => {
      const allSpells = [
        { name: 'Fire Bolt', level: 0, classes: ['Wizard'] },
        { name: 'Magic Missile', level: 1, classes: ['Wizard'] },
      ];
      const wizard = makePlayerStats({ spells: ['Magic Missile', 'Fire Bolt', 'Unknown Spell'] });
      setSpellcasting(wizard, spellcasting());
      const result = getSpellAbilities(allSpells, wizard);

      const fireBolt = result.spells.find(s => s.name === 'Fire Bolt');
      expect(fireBolt.level).toBe(0); // expanded from the catalog
      expect(fireBolt.prepared).toBe('Always'); // cantrips are never "prepareable"

      // Leveled wizard spells keep their unprepared status; the prepared class is
      // NOT blanket-stamped (contrast with the all-prepared default branch above).
      const magicMissile = result.spells.find(s => s.name === 'Magic Missile');
      expect(magicMissile.level).toBe(1);
      expect(magicMissile.prepared).toBe('');

      // Spells missing from the catalog pass through as bare rows.
      expect(result.spells.find(s => s.name === 'Unknown Spell')).toEqual({ name: 'Unknown Spell', prepared: '' });
    });

    it('populates the full Druid class list filtered by class and slot level', () => {
      const allSpells = [
        { name: 'Acid Splash', level: 1, classes: ['Druid'] },
        { name: 'Sacred Flame', level: 1, classes: ['Druid'] },
        { name: 'Cure Wounds', level: 1, classes: ['Cleric'] },
        { name: 'Shapechange', level: 9, classes: ['Druid'] },
        { name: 'Druidcraft', level: 0, classes: ['Druid'] },
      ];
      const result = getSpellAbilities(allSpells, casterWith('Wisdom', {
        class: { name: 'Druid' },
        spellcasting: { spell_slots_level_1: 2 },
      }));
      expect(result.spells_known).toBeNull(); // whole class list is "known"
      // Class filter drops Cure Wounds, slot ceiling drops Shapechange,
      // cantrips are handled by cantrips_known, not the spell list.
      expect(names(result)).toEqual(['Acid Splash', 'Sacred Flame']);
    });

    it('grants Mystic Arcanum rows from class.arcanums, deduping against the spell bag', () => {
      // addArcanumSpells: a fresh arcanum is pushed catalog-expanded and counted;
      // an arcanum already in the bag is stamped Always without double-counting.
      const allSpells = [diskSpell('Finger of Death'), diskSpell('Power Word Kill')];
      const warlock = casterWith('Charisma', {
        class: { name: 'Warlock', arcanums: ['Power Word Kill', 'Finger of Death'] },
        spells: ['Finger of Death'],
        spellcasting: { spells_known: 2 },
      });
      const result = getSpellAbilities(allSpells, warlock);
      expect(result.spells_known).toBe(3); // 2 + the one fresh arcanum
      expect(result.spells.map(s => [s.name, s.prepared, s.level])).toEqual([
        ['Finger of Death', 'Always', 7],
        ['Power Word Kill', 'Always', 9],
      ]);
    });

    it('sorts spells by level ascending then name alphabetically', () => {
      const allSpells = [
        { name: 'Fireball', level: 3, classes: ['Wizard'] },
        { name: 'Magic Missile', level: 1, classes: ['Wizard'] },
        { name: 'Shield', level: 1, classes: ['Wizard'] },
        { name: 'Charm Person', level: 1, classes: ['Wizard'] },
        { name: 'Fire Bolt', level: 0, classes: ['Wizard'] },
      ];
      const wizard = makePlayerStats({ spells: ['Fireball', 'Magic Missile', 'Shield', 'Charm Person', 'Fire Bolt'] });
      setSpellcasting(wizard, spellcasting());
      expect(names(getSpellAbilities(allSpells, wizard))).toEqual([
        'Fire Bolt', 'Charm Person', 'Magic Missile', 'Shield', 'Fireball',
      ]);
    });

    it('feat/race fallback lands sheet-carrier rows beside half-caster slots capped to highest known spell level', () => {
      // #1348 FLIP of the honest #1263 drop-pin: the fallback used to honor
      // playerStats.spells for slot sizing but DROPP the spell rows (spells:[]).
      // Rows now land exactly like the class path (spellCalc.js:92) and the 2024
      // twin's post-container rebuild (spellCalc2024.js:853-857): names from the
      // sheet, expanded by name against the disk catalog, sorted, counters tracked.
      const allSpells = [diskSpell('Detect Magic'), diskSpell('Fire Bolt')];
      const fallbackFighter = (spells) => getSpellAbilities(allSpells, makePlayerStats({
        class: { name: 'Fighter', spell_casting_ability: null },
        spells,
      }));

      const leveled = fallbackFighter(['Detect Magic']);
      expect(names(leveled)).toEqual(['Detect Magic']);
      expect(leveled.spells[0].level).toBe(1);
      expect(leveled.spells[0].prepared).toBe('Always'); // Fighter default: all prepared (:291 branch)
      expect(leveled.spells_known).toBe(1);
      expect(leveled.spell_slots_level_1).toBe(3); // half-caster level 5, uncapped
      expect(leveled.cantrips_known).toBe(0);
      expect(leveled.spellCastingAbility).toBeUndefined();
      // No casting ability: DC comes from proficiency alone (8 + 3).
      expect(leveled).toMatchObject({ modifier: 0, toHit: 3, saveDc: 11 });

      // Cantrip-only input: highest spell level 0 caps every slot away, row still lands.
      const cantripOnly = fallbackFighter(['Fire Bolt']);
      expect(cantripOnly.spell_slots_level_1).toBeUndefined();
      expect(names(cantripOnly)).toEqual(['Fire Bolt']);
      expect(cantripOnly.cantrips_known).toBe(1);
      expect(cantripOnly.spells_known).toBe(0);

      // Slot sizing math is byte-preserved from the drop era: level 7 half-caster with
      // a persisted lv2 spell keeps lv1+lv2 slots; lv1-persisted caps lv2 away.
      const caster = (spells) => getSpellAbilities(
        [diskSpell('Magic Missile'), diskSpell('Misty Step')],
        makePlayerStats({ level: 7, class: { name: 'Fighter', spell_casting_ability: null }, spells })
      );
      expect(caster(['Magic Missile']).spell_slots_level_2).toBeUndefined();
      expect(caster(['Magic Missile']).spell_slots_level_1).toBe(4);
      const both = caster(['Magic Missile', 'Misty Step']);
      expect(both.spell_slots_level_1).toBe(4);
      expect(both.spell_slots_level_2).toBe(2);
    });

    it('#1348 feat-caster rows land: Magic Initiate cantrip + level-1 rows on a no-table Fighter', () => {
      // Sheet shape: spells persisted by the Magic Initiate modals (rules.js:269
      // addMagicInitiateFreeCasts consumes the same instances; the spell LIST lanes
      // consume these spellAbilities rows — previously empty for this character).
      const allSpells = [diskSpell('Fire Bolt'), diskSpell('Magic Missile'), diskSpell('Shield')];
      const result = getSpellAbilities(allSpells, makePlayerStats({
        level: 1,
        class: { name: 'Fighter', spell_casting_ability: 'Intelligence' },
        spells: ['Shield', 'Fire Bolt', 'Magic Missile'],
      }));
      expect(names(result)).toEqual(['Fire Bolt', 'Magic Missile', 'Shield']);
      expect(result.spells.map(s => s.level)).toEqual([0, 1, 1]);
      expect(result.spells.map(s => s.prepared)).toEqual(['Always', 'Always', 'Always']);
      expect(result.cantrips_known).toBe(1);
      expect(result.spells_known).toBe(2);
      expect(result.spell_slots_level_1).toBe(2); // HALF_CASTER_SLOTS[1]
      // Rows carry real disk detail through the finalize remap (loaded-by-name):
      expect(result.spells.find(s => s.name === 'Shield').casting_time).toBe('1 reaction');
    });

    it('#1348 multi-source caster: feat rows and race trait rows union without duplicates', () => {
      // Tiefling Fighter at level 5 with two feat-persisted spells: the disk
      // Infernal Legacy face stamps Thaumaturgy/Hellish Rebuke/Darkness on top
      // of the fallback rows (stampAlwaysPrepared dedupes by name); the union
      // sorts level-then-name with unique names.
      const allSpells = [diskSpell('Fire Bolt'), diskSpell('Magic Missile'), diskSpell('Thaumaturgy'), diskSpell('Hellish Rebuke'), diskSpell('Darkness')];
      const result = getSpellAbilities(allSpells, makePlayerStats({
        class: { name: 'Fighter', spell_casting_ability: null },
        race: diskRace('Tiefling'),
        spells: ['Magic Missile', 'Fire Bolt'],
      }));
      expect(names(result)).toEqual(['Fire Bolt', 'Thaumaturgy', 'Hellish Rebuke', 'Magic Missile', 'Darkness']);
      expect(new Set(names(result)).size).toBe(5);
      expect(result.cantrips_known).toBe(2); // 1 feat cantrip + 1 Tiefling grant
      expect(result.spells_known).toBe(3); // 1 feat spell + Tiefling lv3 + lv5 grants
      expect(result.spell_slots_level_1).toBe(3); // persisted highest is lv1

      // Overlapping name across sources: a single stamped row, never a second push.
      const overlap = getSpellAbilities([diskSpell('Thaumaturgy'), diskSpell('Hellish Rebuke'), diskSpell('Darkness')], makePlayerStats({
        class: { name: 'Fighter', spell_casting_ability: null },
        race: diskRace('Tiefling'),
        spells: ['Thaumaturgy'],
      }));
      expect(names(overlap)).toEqual(['Thaumaturgy', 'Hellish Rebuke', 'Darkness']);
      expect(new Set(names(overlap)).size).toBe(3);
      expect(overlap.spells[0].prepared).toBe('Always');
      // #1140: the overlapping row is race-granted — it carries the race-book
      // CHA stamp (the grant lane stamps by name, the twin's shape).
      expect(overlap.spells[0].spellCastingAbility).toBe('Charisma');
    });

    // #1140 (S76 Shape A — the owner-ruled per-spell ability stamps on the 5e
    // grant lane): the race lane's stamps are pinned beside (the Tiefling
    // ladder + the Dark Elf / Earth Genasi / Forest Gnome faces above); this
    // describe pins the FOLDED FEAT-GRANT SIBLING (#1136 §8 — the Magic
    // Initiate family: the feat-list book ability per the disk row's own prose)
    // and the honest no-ability paths on BOTH lanes (pin [7]).
    describe('#1140 (S76) — per-spell ability stamps: Magic Initiate feat lane + honest gaps', () => {
      // A no-table Fighter host (the fallback container's only host shape) with
      // persisted feat spells + the modal's instance provenance. makePlayerStats
      // is a whitelist builder — the instances ride alongside it.
      const miFighter = (spells, instances) => ({
        ...makePlayerStats({
          level: 1,
          class: { name: 'Fighter', spell_casting_ability: 'Intelligence' },
          spells,
        }),
        magicInitiateInstances: instances,
      });

      it('Magic Initiate (Cleric): granted rows carry the feat-list WIS stamp while the container stays the class INT', () => {
        const catalog = [diskSpell('Guidance'), diskSpell('Sacred Flame'), diskSpell('Bless')];
        const result = getSpellAbilities(catalog, miFighter(
          ['Guidance', 'Sacred Flame', 'Bless'],
          [{ class: 'Cleric', cantrips: ['Guidance', 'Sacred Flame'], level1Spell: 'Bless' }]
        ));
        expect(names(result)).toEqual(['Guidance', 'Sacred Flame', 'Bless']);
        // The container keeps the Fighter's class-field ability (the display
        // header — the accepted residual split, the 2024 twin's shape).
        expect(result.spellCastingAbility).toBe('Intelligence');
        // Every feat-granted row carries the book WIS stamp (2014 PHB Magic
        // Initiate: "Wisdom for cleric or druid") — cast resolution reads the
        // stamp first (execution/index.js:1143 + helpers.js:158), so the
        // spells resolve against WIS, not the Fighter's INT.
        expect(result.spells.every(s => s.spellCastingAbility === 'Wisdom')).toBe(true);
      });

      it('Magic Initiate (Wizard) / (Bard): the INT / CHA legs of the book mapping', () => {
        const catalog = [diskSpell('Fire Bolt'), diskSpell('Magic Missile'), diskSpell('Minor Illusion'), diskSpell('Mending'), diskSpell('Charm Person')];
        const wizard = getSpellAbilities(catalog, miFighter(
          ['Fire Bolt', 'Magic Missile'],
          [{ class: 'Wizard', cantrips: ['Fire Bolt', null], level1Spell: 'Magic Missile' }]
        ));
        expect(names(wizard)).toEqual(['Fire Bolt', 'Magic Missile']);
        expect(wizard.spells.every(s => s.spellCastingAbility === 'Intelligence')).toBe(true);
        const bard = getSpellAbilities(catalog, miFighter(
          ['Minor Illusion', 'Mending', 'Charm Person'],
          [{ class: 'Bard', cantrips: ['Minor Illusion', 'Mending'], level1Spell: 'Charm Person' }]
        ));
        expect(names(bard)).toEqual(['Mending', 'Minor Illusion', 'Charm Person']);
        expect(bard.spells.every(s => s.spellCastingAbility === 'Charisma')).toBe(true);
      });

      it('a persisted spell with NO instance provenance lands UNSTAMPED (honest container fall-through)', () => {
        const catalog = [diskSpell('Fire Bolt'), diskSpell('Shield')];
        const result = getSpellAbilities(catalog, miFighter(
          ['Fire Bolt', 'Shield'],
          [{ class: 'Wizard', cantrips: ['Fire Bolt', null], level1Spell: null }]
        ));
        expect(result.spells.find(s => s.name === 'Fire Bolt').spellCastingAbility).toBe('Intelligence'); // feat stamp (wizard leg)
        expect(result.spells.find(s => s.name === 'Shield').spellCastingAbility).toBeUndefined(); // no provenance — unstamped
      });

      it('a corrupt instance class lands its spells UNSTAMPED + LOUD (no-fallback law)', () => {
        // 'Monk' is NOT a Magic Initiate class choice (the modal's six) — a
        // corrupt persisted row: loud, and its spells never invent an ability.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const catalog = [diskSpell('Fire Bolt'), diskSpell('Magic Missile')];
        const result = getSpellAbilities(catalog, miFighter(
          ['Fire Bolt', 'Magic Missile'],
          [{ class: 'Monk', cantrips: ['Fire Bolt', null], level1Spell: 'Magic Missile' }]
        ));
        expect(errSpy.mock.calls.some(c => String(c[0]).includes('no book-true spellcasting ability'))).toBe(true);
        expect(result.spells.every(s => s.spellCastingAbility === undefined)).toBe(true);
        errSpy.mockRestore();
      });

      it('multi-source union: MI (Cleric) feat rows carry WIS while the Tiefling race rows carry CHA', () => {
        const catalog = [diskSpell('Bless'), diskSpell('Thaumaturgy'), diskSpell('Hellish Rebuke')];
        const result = getSpellAbilities(catalog, {
          ...makePlayerStats({
            level: 3,
            class: { name: 'Fighter', spell_casting_ability: 'Intelligence' },
            race: diskRace('Tiefling'),
            spells: ['Bless'],
          }),
          magicInitiateInstances: [{ class: 'Cleric', cantrips: [], level1Spell: 'Bless' }],
        });
        expect(names(result)).toEqual(['Thaumaturgy', 'Bless', 'Hellish Rebuke']);
        expect(result.spells.find(s => s.name === 'Bless').spellCastingAbility).toBe('Wisdom');
        expect(result.spells.find(s => s.name === 'Thaumaturgy').spellCastingAbility).toBe('Charisma');
        expect(result.spells.find(s => s.name === 'Hellish Rebuke').spellCastingAbility).toBe('Charisma');
      });

      it('an unmapped grant-bearing subrace lands ability-less + UNSTAMPED + LOUD (pin [7] honest path)', () => {
        // The resolver's documented gap face (a future grant-bearing subrace):
        // LOUD, container ability-less, rows unstamped — never an invented
        // ability; the DC resolves from proficiency alone (the twin's
        // no-choice-yet honest-absence shape, spellCalc2024.js:215-216).
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getSpellAbilities([diskSpell('Minor Illusion')], makePlayerStats({
          class: { name: 'Fighter', spell_casting_ability: null },
          race: { name: 'Gith', subrace: { name: 'Unmapped Subrace', racial_traits: [{ name: 'Granted Trick', spells: [{ name: 'Minor Illusion' }] }] } },
        }));
        expect(errSpy.mock.calls.some(c => String(c[0]).includes('no book-true spellcasting ability'))).toBe(true);
        expect(result.spells[0].spellCastingAbility).toBeUndefined();
        // Container ability-less: DC = 8 + prof (prof +3 at level 5).
        expect(result.saveDc).toBe(11);
        errSpy.mockRestore();
      });
    });

    it('catalog-less fallback spell lands name-only, LOUD, uncounted, and invents no slot tier', () => {
      // fix#209 nothing-invented law: an unresolvable name never becomes a counted
      // or leveled row — it lands name-only with a console.error (no-fallback law).
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const result = getSpellAbilities([], makePlayerStats({
        class: { name: 'Fighter', spell_casting_ability: null },
        spells: ['Not A Real Spell'],
      }));
      expect(names(result)).toEqual(['Not A Real Spell']);
      expect(result.spells[0].level).toBeUndefined();
      expect(result.cantrips_known).toBe(0);
      expect(result.spells_known).toBe(0);
      expect(result.spell_slots_level_1).toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Not A Real Spell'));
      errorSpy.mockRestore();
    });
  });
});

// S242/#1274 disk law — the 2014 Wizard lv20 capstone row carries the
// signature_spells automation marker: the DATA half of the Signature Spell grant.
// The marker routes the feature into specialActions (automationRouter's
// pushTo('specialActions') list), which arms the chooser button (CharSpecialActions)
// and the rest re-arm gate (restRules-shortRest/longRest); the free-cast + upcast
// faces are the shared spellPreparationService lane (masteryOrSavantFreeCast —
// level 3 + once-per-rest latch; higher levels pay a slot), already pinned by
// spellPreparationService.signatureUpcastPayment.test.js. The always-prepared face
// is the spellCalc.js reader pinned in spellCalc-advanced.test.js. Marker bytes
// mirror the 2024 row (public/data/2024/classes.json 'Signature Spells') and the
// 2014 Spell Mastery sibling's block shape.
describe('S242 disk law — 2014 Wizard Signature Spell capstone row', () => {
  const wizard = classes.find(c => c.name === 'Wizard');
  const lv20 = wizard.class_levels.find(l => l.level === 20);
  const sigFeature = lv20.features.find(f => f.name === 'Signature Spell');

  it('carries the signature_spells automation marker with the 2024 row bytes', () => {
    expect(sigFeature.automation).toEqual({
      type: 'signature_spells',
      casting_time: 'passive',
      action: 'action',
    });
  });

  it('is the only signature_spells carrier in the 2014 classes data', () => {
    const carriers = [];
    for (const cls of classes) {
      for (const levelRow of cls.class_levels || []) {
        for (const feature of levelRow.features || []) {
          if (feature.automation?.type === 'signature_spells') carriers.push(`${cls.name} lv${levelRow.level}`);
        }
      }
    }
    expect(carriers).toEqual(['Wizard lv20']);
  });

  it('description carries the book three benefit faces (2014 PHB p.115 / SRD 5.1)', () => {
    for (const clause of [
      'You always have these spells prepared',
      "they don't count against the number of spells you have prepared",
      'you can cast each of them once at 3rd level without expending a spell slot',
      "you can't do so again until you finish a short or long rest",
      'If you want to cast either spell at a higher level, you must expend a spell slot as normal',
    ]) {
      expect(sigFeature.description).toContain(clause);
    }
  });
});
