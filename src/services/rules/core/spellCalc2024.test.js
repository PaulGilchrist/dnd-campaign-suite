// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:02:08
// spellCalc2024 BASE lane: getSpellAbilities dispatch orchestration + the container/
// slot-math faces siblings cite. PRESERVED-CITED faces (verbatim names): null-chain +
// required_major gate, header/first-table math, major-spellcasting fallback (disk
// Warrior of Mercy), outer lv>2 major-spell gate, non-Wizard Always, level-then-name
// sort (-advanced/-runtime cite them), Arcane Trickster grant-count (-automation
// CLA-218 cites it; the Legerdemain stamp lives there), order-cantrip class-gated +1.
// The half-caster fallback container is cited by -automation's ownership map as owned
// HERE; the slotless TRAIT container face is owned by spellCalc2024-automation.test.js
// (CLA-212 zero-caster host). Slot tables cited by -psionic-tiers. Wild Heart ritual
// stamps, lineage, psionic tiers, arcanum, rituals and runtime-store picks are owned by
// their sibling lanes and NOT re-pinned here.
// Fixture discipline: class ladders, required_major gates, PBs and spell rows are read
// from public/data/2024 disk (deep-cloned, full ladder, disk-accurate
// spell_slots_level_* keys — truncated/hand-shaped tables silently take the slotless
// path, #1270).
import { describe, it, expect, vi } from 'vitest';
import { cloneDeep } from 'lodash';
import { getSpellAbilities } from './spellCalc2024.js';
import classes2024 from '../../../../public/data/2024/classes.json';
import spells2024 from '../../../../public/data/2024/spells.json';

// ── Module-level mocks for ESM collaborators ──
// getRuntimeValue defaults to null; consumers override per-test and restore the
// default. No resetAllMocks — it clears these factory implementations (#1270).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((_key, _prop) => null),
}));

// ── Disk fixtures ──

function diskClass(name) {
  const cls = classes2024.find(c => c.name === name);
  if (!cls) throw new Error(`class '${name}' missing from disk classes.json`);
  return cloneDeep(cls);
}

function diskSpells(...names) {
  return names.map(name => {
    const row = spells2024.find(s => s.name === name);
    if (!row) throw new Error(`spell '${name}' missing from disk spells.json`);
    return cloneDeep(row);
  });
}

// Full disk class_levels ladder + disk proficiency bonus + the disk casting ability as
// the default prepared ability. classOverrides shallow-merge onto the disk class.
function makePlayerStats(overrides = {}) {
  const { class: classOverrides = {}, level = 1, abilities, ...rest } = overrides;
  const cls = diskClass(classOverrides.name || 'Wizard');
  const castingAbility = cls.spell_casting_ability || 'Intelligence';
  return {
    name: 'TestCharacter',
    level,
    proficiency: cls.class_levels[level - 1].proficiency_bonus,
    class: { name: cls.name, spell_casting_ability: cls.spell_casting_ability, class_levels: cls.class_levels, ...classOverrides },
    abilities: abilities || [{ name: castingAbility, baseScore: 16, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0, bonus: 3 }],
    spells: [],
    automation: {},
    ...rest,
  };
}

describe('spellCalc2024', () => {
  // ── Null-container chain (resolveCharacterSpellcasting → null) ──

  it('returns null when neither the class level nor the resolved major has a spellcasting table', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Row PRESENT at the character level, no table, no major: rule-true
    // fall-through — silent null (the keep-with-evidence face; the disk does not
    // author a table on every row, so absence here is never loud).
    const noTableAtLevel = makePlayerStats({ class: { class_levels: [{ level: 1 }] } });
    expect(getSpellAbilities([], noTableAtLevel)).toBeNull();
    expect(errSpy.mock.calls.some(c => String(c[0]).includes('the level-matching class_levels row is absent'))).toBe(false);
    // #18 find-hardening (adjudication 2026-12-27 item 11): an ABSENT row at the
    // character level (empty ladder — corrupt/absent class level) is a LOUD
    // refusal + honest null. The old index read defaulted this face silently.
    expect(getSpellAbilities([], makePlayerStats({ class: { class_levels: [] } }))).toBeNull();
    expect(errSpy.mock.calls.some(c => String(c[0]).includes('the level-matching class_levels row is absent'))).toBe(true);
    errSpy.mockRestore();
  });

  // #17/#18 family (adjudication 2026-12-27, short-list item 11 — index-read
  // core-calc find-hardening): resolveCharacterSpellcasting reads the class row BY
  // LEVEL (the fleet .find idiom), never by position — the twin of the 5e pin set
  // in spellCalc.test.js. Both pins falsify the old [level-1] index read.
  it('#18 find-hardening: a sparse ladder resolves the level-matching row (the [level-1] index read missed it)', () => {
    // lv5 Wizard whose ladder carries ONLY the lv1 and lv5 rows: the old index
    // read class_levels[4] found nothing — the healthy table silently fell
    // through to null. find reads the lv5 row by level.
    const stats = makePlayerStats({
      level: 5,
      class: {
        class_levels: [
          { level: 1 },
          { level: 5, spellcasting: { cantrips_known: 3, spell_type: 'prepared', spell_slots_level_1: 2 } },
        ],
      },
    });
    const result = getSpellAbilities([], stats);
    expect(result).not.toBeNull();
    expect(result.cantrips_known).toBe(3);
  });

  it('#18 find-hardening: a shifted ladder reads the level-matching row, never the positional row', () => {
    // lv5 character; the ladder skips lv4, so the lv5 row sits at INDEX 3 and
    // the lv6 row at INDEX 4. The old index read class_levels[4] silently
    // resolved the lv6 row (a DIFFERENT level's table); find reads lv5.
    const stats = makePlayerStats({
      level: 5,
      class: {
        class_levels: [
          { level: 1 },
          { level: 2 },
          { level: 3 },
          { level: 5, spellcasting: { cantrips_known: 5, spell_type: 'prepared', spell_slots_level_1: 2 } },
          { level: 6, spellcasting: { cantrips_known: 99, spell_type: 'prepared', spell_slots_level_1: 2 } },
        ],
      },
    });
    const result = getSpellAbilities([], stats);
    expect(result.cantrips_known).toBe(5); // the lv5 row, not the lv6 positional trap
  });

  // required_major gate on the disk Fighter table: a non-EK major (by major OR subclass
  // name) resolves to null, the matching major passes the gate and keeps its disk slots.
  it('gates the class table on required_major — mismatch resolves null, match keeps the disk table', () => {
    const ekTable = diskClass('Fighter').class_levels[4].spellcasting; // lv5, required_major 'Eldritch Knight'
    expect(ekTable.required_major).toBe('Eldritch Knight'); // disk premise

    const mismatch = getSpellAbilities([], makePlayerStats({ level: 5, class: { name: 'Fighter', major: { name: 'Champion' } } }));
    expect(mismatch).toBeNull();

    const matched = getSpellAbilities([], makePlayerStats({ level: 5, class: { name: 'Fighter', major: { name: 'Eldritch Knight' } } }));
    expect(matched).not.toBeNull();
    expect(matched.spell_slots_level_1).toBe(ekTable.spell_slots_level_1);
    expect(matched.cantrips_known).toBe(ekTable.cantrips_known);

    // the gate also accepts the subclass name when no major is set
    const matchedViaSubclass = getSpellAbilities([], makePlayerStats({ level: 5, class: { name: 'Fighter', subclass: { name: 'Eldritch Knight' } } }));
    expect(matchedViaSubclass.cantrips_known).toBe(ekTable.cantrips_known);
  });

  // ── Successful spellcasting resolution: class_levels table + header math ──

  it('returns spell abilities from the class level spellcasting table (full disk slot ladder forwarded, header math)', () => {
    const wizardLv1 = diskClass('Wizard').class_levels[0].spellcasting;
    const stats = makePlayerStats({ spells: ['Fire Bolt'] });

    const result = getSpellAbilities(diskSpells('Fire Bolt'), stats);

    expect(result).not.toBeNull();
    expect(result.cantrips_known).toBe(wizardLv1.cantrips_known);
    // the full disk spell_slots_level_* ladder is forwarded untouched — nothing
    // truncated, nothing fabricated
    const diskSlotKeys = Object.keys(wizardLv1).filter(k => k.startsWith('spell_slots_level_'));
    expect(Object.keys(result).filter(k => k.startsWith('spell_slots_level_'))).toEqual(diskSlotKeys);
    diskSlotKeys.forEach(k => expect(result[k]).toBe(wizardLv1[k]));
    expect(result.spellCastingAbility).toBe('Intelligence');
    expect(result.modifier).toBe(3);
    expect(result.toHit).toBe(5);
    expect(result.saveDc).toBe(13);
    expect(result.spells).toHaveLength(1);
    expect(result.spells[0].name).toBe('Fire Bolt');
  });

  // Chain level 2 (run2#1909 flip — the old lane mocked getHighestMajorLevel returning
  // an OBJECT, a shape the real producer never returns; its NUMBER contract made the
  // `?.spellcasting` read dead). Real disk shape: Monk L1-2 rows carry no spellcasting
  // and Warrior of Mercy is the only 2024 major with a spellcasting table.
  it('supplies the major spellcasting table when class_levels lack spellcasting (disk Warrior of Mercy)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const monk = diskClass('Monk');
    const warriorOfMercy = monk.majors.find(m => m.name === 'Warrior of Mercy');
    const stats = makePlayerStats({
      level: 2,
      class: { name: 'Monk', class_levels: monk.class_levels.slice(0, 2), major: warriorOfMercy },
    });

    const result = getSpellAbilities([], stats);

    // keep-with-evidence: the row IS present at the character level (disk lv2,
    // rule-true table-less — Fighter/Monk author rows 1-2 without one), so the
    // major-table fall-through is a rule-derived ladder face: SILENT, never the
    // #18 absent-row refusal (#18 find-hardening gates only an ABSENT row).
    expect(errSpy.mock.calls.some(c => String(c[0]).includes('the level-matching class_levels row is absent'))).toBe(false);
    errSpy.mockRestore();

    expect(result).not.toBeNull();
    expect(result.cantrips_known).toBe(warriorOfMercy.spellcasting.cantrips_known);
    expect(result.spell_type).toBe(warriorOfMercy.spellcasting.spell_type);
    // the full disk spell_slots_level_* ladder is forwarded untouched (run2#1909)
    const diskSlotKeys = Object.keys(warriorOfMercy.spellcasting).filter(k => k.startsWith('spell_slots_level_'));
    expect(Object.keys(result).filter(k => k.startsWith('spell_slots_level_'))).toEqual(diskSlotKeys);
    diskSlotKeys.forEach(k => expect(result[k]).toBe(warriorOfMercy.spellcasting[k]));
    expect(result.spellCastingAbility).toBe('Wisdom');
    expect(result.modifier).toBe(3);
    expect(result.toHit).toBe(5); // disk Monk lv2 PB 2 + WIS 3
    expect(result.saveDc).toBe(13); // 8 + 3 + 2
    expect(result.spells).toEqual([]);
  });

  // ── Order bonuses: cantrips_known math (disk base + 1), class-gated ──

  // Divine Order: Thaumaturge is Cleric-only; Primal Order: Magician is Druid-only —
  // the same field on the wrong class is inert.
  it('grants +1 cantrip only for the matching order-class pair (Thaumaturge→Cleric, Magician→Druid)', () => {
    const clericCantrips = diskClass('Cleric').class_levels[0].spellcasting.cantrips_known;
    const druidCantrips = diskClass('Druid').class_levels[0].spellcasting.cantrips_known;

    expect(getSpellAbilities([], makePlayerStats({ class: { name: 'Cleric', divineOrder: 'Thaumaturge' } })).cantrips_known).toBe(clericCantrips + 1);
    expect(getSpellAbilities([], makePlayerStats({ class: { name: 'Druid', primalOrder: 'Magician' } })).cantrips_known).toBe(druidCantrips + 1);

    // wrong-class controls: the same fields are inert elsewhere
    expect(getSpellAbilities([], makePlayerStats({ class: { divineOrder: 'Thaumaturge' } })).cantrips_known).toBe(diskClass('Wizard').class_levels[0].spellcasting.cantrips_known);
    expect(getSpellAbilities([], makePlayerStats({ class: { name: 'Cleric', primalOrder: 'Magician' } })).cantrips_known).toBe(clericCantrips);
  });

  // ── Arcane Trickster grant-count (CLA-218 lane in -automation owns the Legerdemain stamp) ──
  // Disk rogue lv3 table (required_major 'Arcane Trickster') is bumped by the +3 grant.
  // The Mage Hand row is pinned AS PERSISTED (exactly once, Always): the grant's own
  // Mage Hand injection (spellCalc2024.js applyArcaneTricksterGrant) is overwritten by
  // the persisted-list mapping a few lines later in getSpellAbilities — dead code,
  // reported to the orchestrator, not re-pinned as working behavior here.
  it('adds +3 cantrips for Arcane Trickster and keeps a persisted Mage Hand exactly once, Always', () => {
    const rogueLv3Cantrips = diskClass('Rogue').class_levels[2].spellcasting.cantrips_known;
    const stats = makePlayerStats({
      level: 3,
      class: { name: 'Rogue', major: { name: 'Arcane Trickster' } },
      spells: ['Mage Hand'],
    });

    const result = getSpellAbilities(diskSpells('Mage Hand'), stats);

    expect(result.cantrips_known).toBe(rogueLv3Cantrips + 3);
    const mageHands = result.spells.filter(s => s.name === 'Mage Hand');
    expect(mageHands).toHaveLength(1);
    expect(mageHands[0].prepared).toBe('Always');
  });

  // ── Spell mapping, prepared status and sort ──

  // Wizards track prepared vs known (spellbook); every other 2024 class has all spells
  // prepared. Cantrips land 'Always' via the detail remap even for a wizard.
  it('wizard: cantrips Always, level spells Prepared, maxPreparedSpells tracked — non-wizard: every spell Always, no maxPreparedSpells', () => {
    const wizard = getSpellAbilities(diskSpells('Fire Bolt', 'Magic Missile'), makePlayerStats({ spells: ['Fire Bolt', 'Magic Missile'] }));
    expect(wizard.spells).toHaveLength(2);
    const fireBolt = wizard.spells.find(s => s.name === 'Fire Bolt');
    expect(fireBolt.prepared).toBe('Always');
    expect(fireBolt.level).toBe(0);
    const magicMissile = wizard.spells.find(s => s.name === 'Magic Missile');
    expect(magicMissile.prepared).toBe('Prepared');
    expect(magicMissile.level).toBe(1);
    expect(wizard.maxPreparedSpells).toBe(diskClass('Wizard').class_levels[0].spellcasting.prepared_spells);

    const cleric = getSpellAbilities(diskSpells('Fire Bolt', 'Magic Missile'), makePlayerStats({ class: { name: 'Cleric' }, spells: ['Fire Bolt', 'Magic Missile'] }));
    expect(cleric.spells).toHaveLength(2);
    expect(cleric.spells.every(s => s.prepared === 'Always')).toBe(true);
    expect(cleric.maxPreparedSpells).toBeUndefined();
  });

  it('sorts spells by level ascending then name alphabetically', () => {
    const stats = makePlayerStats({ spells: ['Shield', 'Fire Bolt', 'Magic Missile', 'Acid Splash'] });

    const result = getSpellAbilities(diskSpells('Acid Splash', 'Fire Bolt', 'Magic Missile', 'Shield'), stats);

    expect(result.spells.map(s => s.name)).toEqual(['Acid Splash', 'Fire Bolt', 'Magic Missile', 'Shield']);
  });

  it('uses missing-ability fallback math (modifier 0, toHit = proficiency, saveDc = 8 + proficiency)', () => {
    const stats = makePlayerStats({
      abilities: [{ name: 'Strength', baseScore: 10, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0, bonus: 0 }],
    });

    const result = getSpellAbilities([], stats);

    expect(result.spellCastingAbility).toBe('Intelligence');
    expect(result.modifier).toBe(0);
    expect(result.toHit).toBe(2); // disk wizard lv1 proficiency_bonus
    expect(result.saveDc).toBe(10);
  });

  // ── Subclass (major) spells: the lv>2 outer gate (inner unlock-level gates are
    // pinned against disk in -advanced / -wildheart) ──

  it('adds major subclass spells from lv3 and never at lv2 (outer gate)', () => {
    const makeMajor = () => ({
      name: 'School of Evocation',
      spells: [{ name: 'Shield', level: 1 }, { name: 'Magic Missile', level: 1 }],
    });
    const allSpells = diskSpells('Shield', 'Magic Missile');

    const lv3 = getSpellAbilities(allSpells, makePlayerStats({ level: 3, class: { major: makeMajor() } }));
    expect(lv3.spells.map(s => s.name)).toEqual(['Magic Missile', 'Shield']);
    expect(lv3.spells.every(s => s.prepared === 'Always')).toBe(true);

    const lv2 = getSpellAbilities(cloneDeep(allSpells), makePlayerStats({ level: 2, class: { major: makeMajor() } }));
    expect(lv2.spells).toHaveLength(0);
  });

  it('uses major.spell_casting_ability when the class does not carry one', () => {
    const stats = makePlayerStats({
      class: { spell_casting_ability: undefined, major: { spell_casting_ability: 'Charisma' } },
      abilities: [{ name: 'Charisma', baseScore: 16, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0, bonus: 3 }],
    });

    const result = getSpellAbilities([], stats);

    expect(result.spellCastingAbility).toBe('Charisma');
    expect(result.modifier).toBe(3);
    expect(result.saveDc).toBe(13);
  });

  // ── Zero-caster half-caster fallback container (cited by -automation's ownership
    // map as owned HERE; the slotless TRAIT container face lives in -automation) ──

  it('zero-caster with persisted spells builds the half-caster fallback capped to the highest persisted level', () => {
    // disk fighter lv9, major Champion: the class table is required_major-gated to
    // Eldritch Knight so nothing resolves, but one persisted lv1 spell takes the
    // half-caster fallback — HALF_CASTER_SLOTS[9] is {1:4, 2:2} but capped to the
    // highest persisted level (lv1) → only lv1 slots, no fabricated lv2.
    const result = getSpellAbilities(diskSpells('Magic Missile'), makePlayerStats({
      level: 9,
      class: { name: 'Fighter', major: { name: 'Champion' } },
      spells: ['Magic Missile'],
    }));
    expect(result).not.toBeNull();
    expect(Object.keys(result).filter(k => k.startsWith('spell_slots_level_'))).toEqual(['spell_slots_level_1']);
    expect(result.spell_slots_level_1).toBe(4);
    expect(result.cantrips_known).toBe(0);
    expect(result.spellCastingAbility).toBe('Intelligence');
    expect(result.saveDc).toBe(15); // 8 + INT 3 + disk fighter lv9 PB 4
    expect(result.spells.map(s => s.name)).toEqual(['Magic Missile']);
  });

  // ── Automation robustness (grant lanes owned by -automation; this pins only the
    // container-tolerance faces: the automation guard + missing bucket arrays) ──

  it('tolerates automation that is missing, null, or carries no bucket arrays', () => {
    const allSpells = diskSpells('Fire Bolt');
    const variants = [undefined, null, {}]; // {} = no actions/bonusActions/passives/specialActions arrays
    for (const automation of variants) {
      const result = getSpellAbilities(allSpells, makePlayerStats({ automation, spells: ['Fire Bolt'] }));
      expect(result, `automation=${JSON.stringify(automation)}`).not.toBeNull();
      expect(result.spells.map(s => s.name), `automation=${JSON.stringify(automation)}`).toEqual(['Fire Bolt']);
    }
  });

  // ── Unknown spell handling (remapSpellRow clone-spell passthrough) ──

  it('handles a persisted spell not found in allSpells (clone passthrough, no detail to merge)', () => {
    const stats = makePlayerStats({ spells: ['Unknown Spell'] });

    const result = getSpellAbilities(diskSpells('Fire Bolt'), stats);

    expect(result.spells).toHaveLength(1);
    expect(result.spells[0].name).toBe('Unknown Spell');
  });
});
