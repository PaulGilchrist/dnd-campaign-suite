// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 22:27:15
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getSpellAbilities } from './spellCalc2024.js';
import races from '../../../../public/data/2024/races.json';
import classes from '../../../../public/data/2024/classes.json';
import spellsDb from '../../../../public/data/2024/spells.json';

// ── 2024 spellCalc lineage lane ──
// Racial spell grants (elfish_lineage / gnomish_lineage / fiendish_legacy) flow
// through applyLineageFeatureSpells in getSpellAbilities. Every granted spell and
// option name below is read programmatically from public/data/2024/races.json —
// never hand-transcribed (drift precedents #1239/#1267). The automation rows mirror
// the collector shape (automationInfoBuilder/core-handlers.js): {type, name, options}.

// ── Module-level mocks for runtime/class-data-backed collaborators only ──
vi.mock('../../character/classRules2024.js', () => ({
  default: {
    getHighestMajorLevel: vi.fn(() => undefined),
  },
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
}));

const { getRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');

// ── Fixtures ──

// Distinct bonus per ability so casting-ability overrides are falsifiable.
const ABILITY_BONUSES = { Strength: 1, Dexterity: 2, Constitution: 0, Intelligence: 3, Wisdom: 4, Charisma: 5 };
const SHORT_TO_LONG = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };

function makeAbilities() {
  return Object.entries(ABILITY_BONUSES).map(([name, bonus]) => ({
    name, baseScore: 12 + bonus * 2, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0, bonus,
  }));
}

// Wizard slot tables pulled straight from classes.json (indexed by level-1).
const wizardDisk = classes.find(c => c.name === 'Wizard');
const wizardClass = { name: 'Wizard', class_levels: wizardDisk.class_levels, spell_casting_ability: 'Intelligence' };

function wizardStats(level, automation) {
  return {
    name: 'TestCharacter',
    level,
    proficiency: 2,
    class: wizardClass,
    abilities: makeAbilities(),
    spells: ['Magic Missile'],
    automation,
  };
}

const LINEAGE_TYPES = ['elfish_lineage', 'gnomish_lineage', 'fiendish_legacy'];

function lineageTrait(raceName) {
  const race = races.find(r => r.name === raceName);
  const trait = race.traits.find(t => LINEAGE_TYPES.includes(t.automation?.type));
  return { race, trait };
}

// Collector-shaped automation row straight off the disk trait.
function lineageAutomation(raceName) {
  const { trait } = lineageTrait(raceName);
  return { specialActions: [{ type: trait.automation.type, name: trait.name, options: trait.automation.options }] };
}

// CLA-118/CLA-139 gate: levelNSpell keys unlock at the level encoded in the key.
// S293: 'level1Spell' joined the ladder with the Gnome data-fidelity fix — the
// 2024 PHB Gnomish Lineage has NO level-3/5 ladder; Forest Gnome's Speak with
// Animals is a LEVEL-1 grant (PHB 2024: "You also always have the Speak with
// Animals spell prepared"), so the gate-1 key unlocks at every level.
// S305 FACE 1: the cantrip face is the `cantrips` ARRAY (one canonical shape —
// the 2024 PHB Rock Gnome grants TWO cantrips); no `|| []` guard — a missing
// face must drift-THROW here (the file's drift-alarm idiom), never silently
// shrink the expected set.
function expectedLadder(option, level) {
  return [
    ...option.cantrips,
    level >= 1 ? option.level1Spell : null,
    level >= 3 ? option.level3Spell : null,
    level >= 5 ? option.level5Spell : null,
  ].filter(Boolean);
}

// Subrace-backed selectable lineages only (the wizard persists race.subrace, and
// resolveLineageName maps subrace → option by EXACT name — ruling 5.5(1): the
// Tiefling subrace name IS the legacy option name; no stripping).
const LINEAGE_ROWS = ['Elf', 'Gnome', 'Tiefling'].flatMap(raceName => {
  const { race, trait } = lineageTrait(raceName);
  return race.subraces.map(subrace => ({
    raceName,
    subrace: subrace.name,
    type: trait.automation.type,
    option: trait.automation.options.find(o => subrace.name === o.name),
  }));
});

describe('spellCalc2024-lineage', () => {
  // Shared console.error spy: fresh per test, restored after — a failed assertion
  // can never leak a silenced console into later tests.
  let errSpy;
  beforeEach(() => {
    vi.resetAllMocks();
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getRuntimeValue.mockReturnValue(null);
  });
  afterEach(() => {
    errSpy.mockRestore();
  });

  it.each(LINEAGE_ROWS)('$subrace ($type): disk ladder grants exactly, gated by levelNSpell keys', ({ raceName, subrace, option }) => {
    const automation = lineageAutomation(raceName);
    const raceArg = { name: raceName, subrace: { name: subrace } };

    for (const level of [1, 3, 5]) {
      const result = getSpellAbilities(spellsDb, wizardStats(level, automation), { campaignName: 'test-campaign', race: raceArg });

      // Grant set is exact — rival lineage options never leak in (falsifying pair).
      const granted = expectedLadder(option, level);
      expect(result.spells.map(s => s.name).sort()).toEqual([...granted, 'Magic Missile'].sort());

      // Lineage grants stamp always-prepared; the wizard's persisted row stays 'Prepared'.
      for (const name of granted) {
        expect(result.spells.find(s => s.name === name).prepared).toBe('Always');
      }
      expect(result.spells.find(s => s.name === 'Magic Missile').prepared).toBe('Prepared');

      // #1268 FIX PIN: the 2024 Wizard disk table (classes.json) carries cantrips_known
      // + prepared_spells but NO spells_known key — an UNTRACKED subject. The old
      // `spells_known += levelSpellCount` started from undefined and produced NaN
      // (masked in the sheet by CharSpells.jsx:79 prepared_spells || spells_known).
      // Post-fix the key stays absent (undefined — never NaN) and the absent-key arm
      // skips LOUD when a real ladder spell is gated in, silent at lv1 (no ladder yet).
      // cantrips_known (present on disk) still accumulates.
      const levelSpellCount = granted.filter(name => !option.cantrips.includes(name)).length;
      expect(result.spells_known, `lv${level} spells_known untracked on Wizard disk host`).toBeUndefined();
      // loud-skip arm: an absent-key host with a gated grant must log, never silently drop.
      const skipLogged = errSpy.mock.calls.some(c => String(c[0]).includes("lineage counter 'spells_known' absent"));
      expect(skipLogged, `lv${level} loud-skip fires iff levelSpellCount>0`).toBe(levelSpellCount > 0);

      // Counters: cantrips track the key grant(s) — the cantrips ARRAY face
      // (S305 FACE 1: Rock Gnome carries TWO).
      expect(result.cantrips_known).toBe(wizardClass.class_levels[level - 1].spellcasting.cantrips_known + option.cantrips.length);

      // Casting ability: lineage override (short name) when the disk option declares
      // one, else the class ability — with header math recomputed off it.
      if (option.spellcastingAbility) {
        const bonus = ABILITY_BONUSES[SHORT_TO_LONG[option.spellcastingAbility]];
        expect(result.spellCastingAbility).toBe(option.spellcastingAbility);
        expect(result.modifier).toBe(bonus);
        expect(result.toHit).toBe(bonus + 2);
        expect(result.saveDc).toBe(8 + bonus + 2);
      } else {
        expect(result.spellCastingAbility).toBe('Intelligence');
        expect(result.modifier).toBe(3);
        expect(result.toHit).toBe(5);
        expect(result.saveDc).toBe(13);
      }
    }
  });

  // #1268: TRACED host — the Barbarian disk table lawfully seeds spells_known:0
  // (public/data/2024/classes.json Barbarian, required_major:'Path of the Wild Heart'),
  // so a lineage grant on that host accumulates byte-intact onto the disk seed and
  // NEVER fires the loud-skip arm. This falsifies any "silent 0" or NaN interpretation:
  // the counter is a real disk-derived number, distinct from the untracked Wizard case.
  it('#1268: tracked disk host (Barbarian lv5) accumulates spells_known onto the disk seed, silent, finite', () => {
    const automation = lineageAutomation('Elf');
    const barbLevels = classes.find(c => c.name === 'Barbarian').class_levels;
    const diskSeed = barbLevels[4].spellcasting.spells_known; // ground truth: 0
    expect(diskSeed).toBe(0);
    const barbStats = {
      name: 'BarbLineage', level: 5, proficiency: 3,
      class: { name: 'Barbarian', spell_casting_ability: 'Intelligence', class_levels: barbLevels },
      abilities: makeAbilities(), spells: [], automation,
    };
    // required_major re-point so the Barbarian row resolves (disk gates to Wild Heart).
    barbStats.class.class_levels = barbLevels.map(cl => ({
      ...cl,
      spellcasting: cl.spellcasting ? { ...cl.spellcasting, required_major: undefined } : cl.spellcasting,
    }));
    const result = getSpellAbilities(spellsDb, barbStats, { campaignName: 'test-campaign', race: { name: 'Elf', subrace: { name: 'High Elf' } } });

    const highElf = lineageTrait('Elf').trait.automation.options.find(o => o.name === 'High Elf');
    const ladderCount = expectedLadder(highElf, 5).filter(n => !highElf.cantrips.includes(n)).length;
    // Tracked host: spells_known is a real finite number = disk seed + gated ladder grants.
    expect(result.spells_known).toBe(diskSeed + ladderCount);
    // A tracked host never shouts.
    expect(errSpy.mock.calls.some(c => String(c[0]).includes("lineage counter 'spells_known' absent"))).toBe(false);
  });

  it('CLA-139: subrace is the authoritative legacy channel; runtime refines only when absent', () => {
    const automation = lineageAutomation('Tiefling');
    const trait = lineageTrait('Tiefling').trait;
    const chthonic = trait.automation.options.find(o => o.name === 'Chthonic');
    const infernal = trait.automation.options.find(o => o.name === 'Infernal');

    // Stale runtime selection must never override a set subrace — the exact-set grant
    // assertion below is the falsifier: the Infernal ladder cannot leak in.
    getRuntimeValue.mockImplementation((_name, key) => (key === '_fiendishLegacySelection' ? 'Infernal' : null));
    const withSubrace = getSpellAbilities(spellsDb, wizardStats(5, automation), { campaignName: 'test-campaign', race: { name: 'Tiefling', subrace: { name: 'Chthonic' } } });
    expect(withSubrace.spells.map(s => s.name).sort()).toEqual([...expectedLadder(chthonic, 5), 'Magic Missile'].sort());
    expect(getRuntimeValue).not.toHaveBeenCalledWith('TestCharacter', '_fiendishLegacySelection', 'test-campaign');

    // No subrace: the sheet-chooser runtime selection resolves the legacy (CLA-118 shape).
    // playerSummary carries the gated resolver's character channel (name + race +
    // campaignName) — the production sheet shape (rulesFactory.js:64 reads
    // playerSummary.name as the runtime character key).
    const noSubrace = getSpellAbilities(spellsDb, wizardStats(5, automation), { name: 'TestCharacter', campaignName: 'test-campaign', race: { name: 'Tiefling', subrace: null } });
    expect(noSubrace.spells.map(s => s.name).sort()).toEqual([...expectedLadder(infernal, 5), 'Magic Missile'].sort());
    expect(getRuntimeValue).toHaveBeenCalledWith('TestCharacter', '_fiendishLegacySelection', 'test-campaign');
  });

  it('non-casting host: lineage creates a slotless container and re-stamps the ability math', () => {
    const automation = lineageAutomation('Elf');
    const raceArg = { name: 'Elf', subrace: { name: 'Wood Elf' } };
    const fighterStats = (level) => ({
      name: 'TestCharacter',
      level,
      proficiency: 2,
      class: { name: 'Fighter', class_levels: [{ level: 3 }], spell_casting_ability: 'Intelligence' },
      abilities: makeAbilities(),
      spells: [],
      automation,
    });

    const lv1 = getSpellAbilities(spellsDb, fighterStats(1), { campaignName: 'test-campaign', race: raceArg });
    // No class spellcasting table → SLOTLESS container: no slot keys at all.
    expect(Object.keys(lv1).filter(k => k.startsWith('spell_slots_'))).toEqual([]);
    expect(lv1.spells.map(s => s.name)).toEqual(['Druidcraft']);
    expect(lv1.spells[0].prepared).toBe('Always');
    expect(lv1.cantrips_known).toBe(1);
    // lv1 quirk: ladder gated by key, so spells_known stays 0 (#1262); tracked
    // slotless host, so the counter is a real number, never NaN (#1268).
    expect(lv1.spells_known).toBe(0);
    // Lineage ability WIS outranks the class Intelligence, math recomputed.
    expect(lv1.spellCastingAbility).toBe('WIS');
    expect(lv1.modifier).toBe(4);
    expect(lv1.toHit).toBe(6);
    expect(lv1.saveDc).toBe(14);

    const lv5 = getSpellAbilities(spellsDb, fighterStats(5), { campaignName: 'test-campaign', race: raceArg });
    expect(lv5.spells.map(s => s.name)).toEqual(['Druidcraft', 'Longstrider', 'Pass Without Trace']);
    expect(lv5.cantrips_known).toBe(1);
    expect(lv5.spells_known).toBe(2); // #1262 tracked slotless host
  });

  it('unresolvable lineage grants nothing', () => {
    const automation = lineageAutomation('Elf');

    // Elf with no subrace and no runtime fallback (only Tiefling refines via runtime):
    // silent — no grants, no counter bump, no error.
    const noSubrace = getSpellAbilities(spellsDb, wizardStats(5, automation), { campaignName: 'test-campaign', race: { name: 'Elf', subrace: null } });
    expect(noSubrace.spells.map(s => s.name)).toEqual(['Magic Missile']);
    expect(noSubrace.cantrips_known).toBe(wizardClass.class_levels[4].spellcasting.cantrips_known);
    expect(errSpy).not.toHaveBeenCalled();

    // Resolved lineage name with no matching option (an unknown legacy name —
    // ruling 5.5(1): exact match only, nothing is inferred): silent, nothing granted.
    const noOption = getSpellAbilities(spellsDb, wizardStats(5, automation), { campaignName: 'test-campaign', race: { name: 'Tiefling', subrace: { name: 'Nonexistent Tiefling' } } });
    expect(noOption.spells.map(s => s.name)).toEqual(['Magic Missile']);
    expect(noOption.cantrips_known).toBe(wizardClass.class_levels[4].spellcasting.cantrips_known);
    expect(errSpy).not.toHaveBeenCalled();

    // Missing character level: cantrip still lands, gated ladder never does — LOUD.
    const noLevel = getSpellAbilities(spellsDb, { ...wizardStats(5, automation), level: undefined }, { campaignName: 'test-campaign', race: { name: 'Elf', subrace: { name: 'Wood Elf' } } });
    expect(noLevel.spells.map(s => s.name).sort()).toEqual(['Druidcraft', 'Magic Missile']);
    expect(noLevel.spells_known).toBe(0);
    expect(errSpy.mock.calls.some(c => String(c[0]).includes('character level missing'))).toBe(true);
  });

  // Fiendish Legacy is TIEFLING-ONLY (2024 PHB): the fiendish_legacy feature
  // resolves ONLY through the gated resolver. SYNTHETIC falsifier — a legacy-named
  // subrace on a non-Tiefling carrying a fiendish_legacy entry is the exact shape
  // the pre-unification inline lane resolved through its unscoped subrace fallback
  // (book-deviant); the gate must refuse, silently, and never read the chooser key.
  it('non-Tiefling gate: a fiendish_legacy entry on another race grants nothing', () => {
    getRuntimeValue.mockImplementation((_name, key) => (key === '_fiendishLegacySelection' ? 'Infernal' : null));
    const result = getSpellAbilities(
      spellsDb,
      wizardStats(5, lineageAutomation('Tiefling')),
      { name: 'TestCharacter', campaignName: 'test-campaign', race: { name: 'Elf', subrace: { name: 'Infernal' } } }
    );
    // Only the wizard's own spell — no fiendish ladder, no legacy cantrip.
    expect(result.spells.map(s => s.name)).toEqual(['Magic Missile']);
    expect(result.cantrips_known).toBe(wizardClass.class_levels[4].spellcasting.cantrips_known);
    // The gate precedes the runtime read: the chooser key is never consulted.
    expect(getRuntimeValue).not.toHaveBeenCalledWith('TestCharacter', '_fiendishLegacySelection', 'test-campaign');
    expect(errSpy).not.toHaveBeenCalled();
  });

  // ── S293: race-grant free-cast stamp + slotless-container exemption ───────
  it('S293: the grant lane stamps _raceFreeCastGrant on every limited ladder row; cantrips stay unstamped', () => {
    const drow = getSpellAbilities(spellsDb, wizardStats(5, lineageAutomation('Elf')), { campaignName: 'test-campaign', race: { name: 'Elf', subrace: { name: 'Drow' } } });
    expect(drow.spells.find(s => s.name === 'Faerie Fire')._raceFreeCastGrant).toBe(true);
    expect(drow.spells.find(s => s.name === 'Darkness')._raceFreeCastGrant).toBe(true);
    // the cantrip grant carries no usage spec — no stamp (Beguiling precedent)
    expect(drow.spells.find(s => s.name === 'Dancing Lights')._raceFreeCastGrant).toBeUndefined();

    // Forest Gnome: the LEVEL-1 Speak with Animals face is stamped; the cantrip is not.
    const forest = getSpellAbilities(spellsDb, wizardStats(1, lineageAutomation('Gnome')), { campaignName: 'test-campaign', race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } });
    expect(forest.spells.find(s => s.name === 'Speak with Animals')._raceFreeCastGrant).toBe(true);
    expect(forest.spells.find(s => s.name === 'Minor Illusion')._raceFreeCastGrant).toBeUndefined();

    // Rock Gnome: cantrip-only (the fabricated ladder is retired) — no stamped rows.
    const rock = getSpellAbilities(spellsDb, wizardStats(5, lineageAutomation('Gnome')), { campaignName: 'test-campaign', race: { name: 'Gnome', subrace: { name: 'Rock Gnome' } } });
    expect(rock.spells.some(s => s._raceFreeCastGrant)).toBe(false);
  });

  it('S293: the stamp keeps the row alive on a slot-ceiling host — the lv5 Eldritch Knight Fighter (lv1 slots, no lv2)', () => {
    // Host: the #1268 required_major re-point over the Fighter disk rows — the
    // lv3+ spellcasting resolves to the EK ladder (1st×3, 2nd×0): a host that
    // HAS slots whose ceiling sits BELOW the lv2 grant.
    const fighterLevels = classes.find(c => c.name === 'Fighter').class_levels.slice(0, 5).map(cl => ({
      ...cl,
      spellcasting: cl.spellcasting ? { ...cl.spellcasting, required_major: undefined } : cl.spellcasting,
    }));
    const stats = {
      name: 'EKLineage', level: 5, proficiency: 3,
      class: { name: 'Fighter', spell_casting_ability: 'Intelligence', class_levels: fighterLevels },
      abilities: makeAbilities(), spells: [],
      automation: lineageAutomation('Elf'),
    };
    const result = getSpellAbilities(spellsDb, stats, { campaignName: 'test-campaign', race: { name: 'Elf', subrace: { name: 'Drow' } } });
    // Premise: the host has slots but its ceiling is below the lv2 grant.
    expect(result.spell_slots_level_1).toBeGreaterThan(0);
    expect(result.spell_slots_level_2 || 0).toBe(0);
    // The stamped lv2 Darkness row survives the filter…
    const darkness = result.spells.find(s => s.name === 'Darkness');
    expect(darkness, 'the _raceFreeCastGrant exemption must keep the lv2 row alive on a lv1-ceiling host').toBeDefined();
    expect(darkness._raceFreeCastGrant).toBe(true);
    // …and the control proves the stamp is what keeps it alive: the pre-S293
    // option shape (no FreeCast siblings) drops the row from this host.
    const preS293Options = lineageTrait('Elf').trait.automation.options.map(o =>
      Object.fromEntries(Object.entries(o).filter(([k]) => !k.endsWith('FreeCast'))));
    const control = getSpellAbilities(spellsDb, {
      ...stats,
      automation: { specialActions: [{ type: 'elfish_lineage', name: 'Elfish Lineage', options: preS293Options }] },
    }, { campaignName: 'test-campaign', race: { name: 'Elf', subrace: { name: 'Drow' } } });
    expect(control.spells.find(s => s.name === 'Darkness')).toBeUndefined();
  });
});

// ── B1 — 2024 Tiefling Fiendish-Legacy ability choice ─────────────────────
// 2024 PHB: "Intelligence, Wisdom, or Charisma is your spellcasting ability for
// the spells you cast with this trait (choose the ability when you select the
// legacy)." The chosen ability is RUNTIME state (_fiendishLegacyAbility — the
// sheet-chooser modal lane + the wizard stamp lanes write it); the disk options
// correctly carry NO per-legacy constant. Per-spell stamps (CLA-212 carry
// pattern — remapSpellRow carries them, cast resolution reads them ahead of the
// container at spellCastService/execution/index.js:1143) carry the choice to
// the legacy's grants AND to the host's Otherworldly Presence cantrip — the
// book: "the spell uses the same spellcasting ability you use for your Fiendish
// Legacy trait." The container ability stays the CLASS's (the book scopes the
// choice to the trait's spells — a Tiefling Cleric's Wisdom must survive).
const { LEGACY_SPELLCASTING_ABILITIES } = await import('../../../services/automation/handlers/class-other/fiendishLegacyHandler.js');

// The Tiefling's Otherworldly Presence trait, straight off the disk race row.
function otherworldlyPresenceTrait() {
  const { race } = lineageTrait('Tiefling');
  return race.traits.find(t => t.name === 'Otherworldly Presence');
}

// Collector-shaped passive row (info-builder normalization —
// automationInfoBuilder/core-handlers.js cantrip_spellcasting_ability:
// `spellcastingAbility || ''`). The disk face authors NO fixed ability for the
// DERIVED face (the retired 'Charisma' hardcode contradicted the book's
// derivation rule) — the row carries '' like every normalized face.
function otherworldlyPresencePassive() {
  const trait = otherworldlyPresenceTrait();
  const auto = trait.automation;
  return {
    type: 'cantrip_spellcasting_ability',
    name: trait.name,
    cantripName: auto.cantripName,
    spellcastingAbility: auto.spellcastingAbility || '',
  };
}

// Zero-caster host: the 2024 Fighter disk row — lv1-2 carry no spellcasting
// table and the lv3+ rows are Eldritch-Knight-gated, so a major-less Fighter
// host resolves to the lineage SLOTLESS container; the CLASS-level
// spell_casting_ability field still stamps the container headline (ALL 12 2024
// class rows author it — the 5e-caveat twin). Read from disk, never transcribed.
const FIGHTER_2024 = classes.find(c => c.name === 'Fighter');
function tieflingZeroCasterStats(level, automation) {
  return {
    name: 'TestCharacter',
    level,
    proficiency: 2,
    class: { name: 'Fighter', class_levels: FIGHTER_2024.class_levels, spell_casting_ability: FIGHTER_2024.spell_casting_ability },
    abilities: makeAbilities(),
    spells: [],
    automation,
  };
}

// The three legacies (subrace name IS the legacy option name — ruling 5.5(1)),
// read from the disk race row + its automation options.
const TIEFLING_LEGACY_ROWS = lineageTrait('Tiefling').race.subraces.map(subrace => ({
  subrace: subrace.name,
  option: lineageTrait('Tiefling').trait.automation.options.find(o => o.name === subrace.name),
}));

describe('B1 — 2024 Tiefling Fiendish-Legacy ability choice', () => {
  // Shared console.error spy: fresh per test, restored after — a failed assertion
  // can never leak a silenced console into later tests (same pattern as the
  // lineage describe above).
  let errSpy;
  beforeEach(() => {
    vi.resetAllMocks();
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getRuntimeValue.mockReturnValue(null);
  });
  afterEach(() => {
    errSpy.mockRestore();
  });

  it.each(TIEFLING_LEGACY_ROWS)('$subrace: every book choice stamps the legacy rows + Thaumaturgy on caster AND zero-caster hosts', ({ subrace, option }) => {
    for (const ability of LEGACY_SPELLCASTING_ABILITIES) {
      getRuntimeValue.mockImplementation((_name, key) => (key === '_fiendishLegacyAbility' ? ability : null));
      const automation = {
        ...lineageAutomation('Tiefling'),
        passives: [otherworldlyPresencePassive()],
      };
      const raceArg = { name: 'Tiefling', subrace: { name: subrace } };

      // Caster host: the CLASS container ability survives untouched (the book
      // scopes the choice to the trait's spells), every legacy grant + the
      // Otherworldly Presence cantrip carry the choice.
      const caster = getSpellAbilities(spellsDb, wizardStats(5, automation), { campaignName: 'test-campaign', race: raceArg });
      expect(caster.spellCastingAbility).toBe('Intelligence');
      for (const name of expectedLadder(option, 5)) {
        expect(caster.spells.find(s => s.name === name).spellCastingAbility, `${ability} on ${name}`).toBe(ability);
      }
      expect(caster.spells.find(s => s.name === 'Thaumaturgy').spellCastingAbility).toBe(ability);

      // Zero-caster host: identical row stamps; the container HEADLINE stays the
      // class field — the owner-pending precedence surface, pinned honestly
      // (cast resolution honours the ROW stamp; the headline math is the
      // 2024 twin of the 5e class-spell_casting_ability interaction).
      const zero = getSpellAbilities(spellsDb, tieflingZeroCasterStats(5, automation), { campaignName: 'test-campaign', race: raceArg });
      expect(zero.spellCastingAbility).toBe(FIGHTER_2024.spell_casting_ability);
      for (const name of expectedLadder(option, 5)) {
        expect(zero.spells.find(s => s.name === name).spellCastingAbility, `${ability} on ${name}`).toBe(ability);
      }
      expect(zero.spells.find(s => s.name === 'Thaumaturgy').spellCastingAbility).toBe(ability);
    }
  });

  it('no choice made → no stamp anywhere (honestly absent — the retired Charisma hardcode is NOT re-fabricated)', () => {
    const automation = {
      ...lineageAutomation('Tiefling'),
      passives: [otherworldlyPresencePassive()],
    };
    const raceArg = { name: 'Tiefling', subrace: { name: 'Infernal' } };
    const infernal = TIEFLING_LEGACY_ROWS.find(r => r.subrace === 'Infernal').option;

    // Zero-caster host: tracked counters (no loud-skip arm) — the cleanest
    // honest-absence subject. Rows land, carry NO ability stamp; the container
    // headline is the class field; silence is correct (absence is honest, not
    // a failure — the choice is enforced at the selection lanes).
    const zero = getSpellAbilities(spellsDb, tieflingZeroCasterStats(5, automation), { campaignName: 'test-campaign', race: raceArg });
    expect(zero.spells.map(s => s.name).sort()).toEqual([...expectedLadder(infernal, 5), 'Thaumaturgy'].sort());
    expect(zero.spellCastingAbility).toBe(FIGHTER_2024.spell_casting_ability);
    for (const name of [...expectedLadder(infernal, 5), 'Thaumaturgy']) {
      expect(zero.spells.find(s => s.name === name).spellCastingAbility, `${name} unstamped`).toBeUndefined();
    }
    expect(errSpy).not.toHaveBeenCalled();
  });

  it('Thaumaturgy follows the legacy even when the legacy resolves via the sheet-chooser runtime selection', () => {
    getRuntimeValue.mockImplementation((_name, key) => {
      if (key === '_fiendishLegacySelection') return 'Chthonic';
      if (key === '_fiendishLegacyAbility') return 'Wisdom';
      return null;
    });
    const automation = {
      ...lineageAutomation('Tiefling'),
      passives: [otherworldlyPresencePassive()],
    };
    const result = getSpellAbilities(spellsDb, wizardStats(5, automation), { campaignName: 'test-campaign', race: { name: 'Tiefling', subrace: null } });
    const chthonic = TIEFLING_LEGACY_ROWS.find(r => r.subrace === 'Chthonic').option;
    for (const name of expectedLadder(chthonic, 5)) {
      expect(result.spells.find(s => s.name === name).spellCastingAbility).toBe('Wisdom');
    }
    expect(result.spells.find(s => s.name === 'Thaumaturgy').spellCastingAbility).toBe('Wisdom');
  });

  it('disk anchors: the DERIVED face carries NO fixed ability; the FIXED Light Bearer face keeps its own (contrast — untouched)', () => {
    // B1 data edit evidence: the 2024 PHB Otherworldly Presence text DERIVES the
    // ability from the Fiendish Legacy choice — the disk face authors no
    // constant. The Aasimar Light Bearer ("Charisma is your spellcasting ability
    // for it") is a FIXED face — its disk ability is book-true and untouched.
    expect(otherworldlyPresenceTrait().automation.spellcastingAbility).toBeUndefined();
    const aasimar = races.find(r => r.name === 'Aasimar');
    const lightBearer = aasimar.traits.find(t => t.name === 'Light Bearer');
    expect(lightBearer.automation.spellcastingAbility).toBe('Charisma');
  });
});
