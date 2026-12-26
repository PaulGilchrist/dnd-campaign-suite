// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// CLA-299 regression lane: spellPreparationService Ritual Adept (2024 Wizard lv1).
// Reported bug (git 5d4cbafc9): wizard ritual casts fell straight to slot payment —
// no slotless channel. Rules (public/data/2024/classes.json, Wizard lv1 feature):
// "You can cast any spell as a Ritual if that spell has the Ritual tag and the spell
// is in your spellbook. You needn't have the spell prepared..."
//
// Behavior owned HERE (sole owner — siblings delegate, cited):
//   - isFreeCastAuthorized check #5: UNPREPARED in-book Ritual-tagged spell at base
//     level -> authorized, unlimited, never reads a slot key. Prepared ('Prepared'/
//     'Always'), non-ritual, upcast, 5e, non-Wizard, or out-of-book -> denied.
//   - prepareSpellCast payment seam: auto face (freeCastAuthorized) pays NOTHING and
//     logs exactly one 'Ritual Casting' entry; popup-ticked PREPARED face
//     (spell.ritualCast === true, not upcast) pays nothing and stamps
//     metaCtx.ritualCastUsed; unticked or upcast casts fall through to byte-identical
//     slot payment with no ritual stamp or log.
//
// Boundaries — owned elsewhere, NOT duplicated: _ritualOnly Nature/Animal Speaker
// (ritualOnly sibling), quickRitual/_ritualMasterRitual ledger (quickRitual sibling),
// popup checkbox/banner UI + ritualCast payload producer (SpellDetailPopup.ritualAdept
// .test.jsx — this lane consumes only), slot-payment baseline (modifications sibling),
// dispatcher check ordering (isFreeCastAuthorized sibling — "[ritualAdept sibling owns
// CLA-299 face]").
//
// Fixtures are REAL public/data/2024/spells.json bytes (drift-throw at load); every
// call targets 'test-campaign' (campaign lockdown). Mocks: the 6 stateful/IO imports
// of the service; the pure castingTimeUtils import stays real. No module under test
// is mocked.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

// ---------------------------------------------------------------------------
// Static mocks — every stateful/IO import of the service.
// ---------------------------------------------------------------------------

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn(() => undefined);
  const clearRuntimeState = vi.fn();
  return { setRuntimeValue, getRuntimeValue, clearRuntimeState };
});

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  addConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

// ---------------------------------------------------------------------------
// Imports after mocks — the unit under test is NOT mocked
// ---------------------------------------------------------------------------

import { isFreeCastAuthorized, prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

// ---------------------------------------------------------------------------
// Disk fixtures — REAL bytes, drift-throw at load (never retyped by hand)
// ---------------------------------------------------------------------------

const WIZARD = 'DivinationWizard';
const CAMPAIGN = 'test-campaign';
// The ritual-log note literal, verbatim from the service's consumeRitualAdeptCast.
const SERVICE_NOTE = 'Ritual Adept: cast Identify as a Ritual — read from your spellbook, +10 minutes casting time, no spell slot consumed.';

function diskSpell(path, name) {
  const spells = JSON.parse(readFileSync(path, 'utf8'));
  const list = Array.isArray(spells) ? spells : spells.spells;
  const row = list.find(s => s && s.name === name);
  if (!row) throw new Error(`fixture drift: '${name}' absent from ${path}`);
  return row;
}

const DISK2024 = 'public/data/2024/spells.json';
const diskIdentify = diskSpell(DISK2024, 'Identify');
const diskDetectMagic = diskSpell(DISK2024, 'Detect Magic');
const diskSleep = diskSpell(DISK2024, 'Sleep');

// Spellbook entries = disk bytes + the builder's prepared byte (spellCalc2024 wizard
// branch stamps 'Prepared'; absence '' = known-not-prepared).
function bookEntry(diskRow, prepared) {
  return {
    name: diskRow.name,
    level: diskRow.level,
    casting_time: diskRow.casting_time,
    ritual: diskRow.ritual,
    concentration: diskRow.concentration,
    components: diskRow.components,
    prepared,
  };
}

const identifyUnprepared = bookEntry(diskIdentify, '');
const identifyPrepared = bookEntry(diskIdentify, 'Prepared');
const detectMagicPrepared = bookEntry(diskDetectMagic, 'Prepared');
const sleepEntry = bookEntry(diskSleep, '');
// Find Familiar: a REAL lv1 disk ritual kept OUT of the caster's book — the
// membership-negative (fails exactly the spellbook-membership byte).
const findFamiliarLv1OnDisk = diskSpell(DISK2024, 'Find Familiar');
if (findFamiliarLv1OnDisk.level !== 1 || findFamiliarLv1OnDisk.ritual !== true) {
  throw new Error('disk drift: Find Familiar is no longer a lv1 ritual');
}

function makeWizardStats({ rules = '2024', className = 'Wizard', spells = [identifyUnprepared, detectMagicPrepared, sleepEntry] } = {}) {
  return {
    name: WIZARD,
    level: 20,
    rules,
    proficiency: 6,
    class: { name: className, spell_casting_ability: 'Intelligence' },
    abilities: [{ name: 'Intelligence', bonus: 7 }],
    spellAbilities: {
      spellCastingAbility: 'Intelligence',
      toHit: 13,
      saveDc: 21,
      modifier: 7,
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spells,
    },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
  };
}

const slots = (key, value) => (_n, k) => (k === key ? value : undefined);
const ritualLogs = () => addEntry.mock.calls.map(c => c[1]).filter(e => e.abilityName === 'Ritual Casting');
const RITUAL_LOG = {
  type: 'ability_use',
  characterName: WIZARD,
  abilityName: 'Ritual Casting',
  spellName: 'Identify',
  note: SERVICE_NOTE,
  timestamp: expect.any(Number),
};

describe('spellPreparationService — Ritual Adept wizard spellbook rituals (CLA-299)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(undefined);
  });

  describe('isFreeCastAuthorized — the auto ritual channel', () => {
    it('auto-authorizes the UNPREPARED spellbook ritual at base level — unlimited, never consulting a spell-slot key', () => {
      // Zero banked slots in the store: authorization must not care (RAW unlimited).
      getRuntimeValue.mockImplementation(slots('spell_slots_level_1', 0));
      const stats = makeWizardStats();
      expect(isFreeCastAuthorized(WIZARD, 'Identify', 1, stats, CAMPAIGN)).toBe(true);
      // Unlimited: no uses counter exists on the feature — a second scan decides true.
      expect(isFreeCastAuthorized(WIZARD, 'Identify', 1, stats, CAMPAIGN)).toBe(true);
      // Ledger silence: no spell_slots_level_* key was ever READ.
      expect(getRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_level_'))).toHaveLength(0);
    });

    it.each([
      ['prepared "Prepared" byte (the tick lane owns it)', () => makeWizardStats({ spells: [identifyPrepared] }), 'Identify'],
      ['prepared "Always" byte', () => makeWizardStats({ spells: [bookEntry(diskIdentify, 'Always')] }), 'Identify'],
      ['in-book NON-ritual spell (Sleep, disk ritual:false)', () => makeWizardStats(), 'Sleep'],
      ['5e ruleset byte', () => makeWizardStats({ rules: '5e' }), 'Identify'],
      ['non-Wizard class byte', () => makeWizardStats({ className: 'Sorcerer' }), 'Identify'],
      ['ritual absent from the spellbook (Find Familiar)', () => makeWizardStats(), 'Find Familiar'],
      ['missing spellAbilities (guarded, must not throw)', () => ({ name: WIZARD, rules: '2024', class: { name: 'Wizard' }, automation: {} }), 'Identify'],
    ])('denies the auto channel: %s', (_label, makeStats, spellName) => {
      // Each row fails EXACTLY ONE gate byte (mutually distinguishable).
      expect(isFreeCastAuthorized(WIZARD, spellName, 1, makeStats(), CAMPAIGN)).toBe(false);
    });

    it('denies an UPCAST above the ritual base level; an omitted spellLevel falls back to base (authorized)', () => {
      const stats = makeWizardStats();
      expect(isFreeCastAuthorized(WIZARD, 'Identify', 2, stats, CAMPAIGN)).toBe(false);
      // Omitted level -> entry.level -> base equality holds.
      expect(isFreeCastAuthorized(WIZARD, 'Identify', undefined, stats, CAMPAIGN)).toBe(true);
    });
  });

  describe('prepareSpellCast — payment seam faces (auto / ticked / slot fall-through)', () => {
    it('auto face: slotless over banked slots, exact ritual log, ledger silence; the popup-ticked auto face logs exactly once (else-if exclusivity)', async () => {
      getRuntimeValue.mockImplementation(slots('spell_slots_level_1', 4));
      const stats = makeWizardStats();

      const result = await prepareSpellCast(identifyUnprepared, {}, {
        playerName: WIZARD, playerStats: stats, campaignName: CAMPAIGN,
        isUpcast: false, freeCastAuthorized: true,
      });

      expect(result).toStrictEqual({
        modifiedSpell: identifyUnprepared,
        metaCtx: {
          oldConcentrationSpell: null,
          shouldSetConcentration: false,
          freeCastUsed: true,
          slotConsumed: false,
        },
        slotConsumed: false,
        freeCastUsed: true,
      });
      expect(result.modifiedSpell).not.toBe(identifyUnprepared); // fresh copy
      expect(identifyUnprepared).toStrictEqual(bookEntry(diskIdentify, '')); // purity
      expect(setRuntimeValue).not.toHaveBeenCalled(); // nothing paid, no counter stamped
      expect(ritualLogs()).toHaveLength(1);
      expect(ritualLogs()[0]).toStrictEqual(RITUAL_LOG);

      // Popup-ticked auto face (unprepared + ritualCast:true): the ritualCast branch
      // catches it and the auto branch must NOT re-fire — ONE ritual log, and metaCtx
      // gains NO ritualCastUsed (that stamp belongs to the prepared tick).
      vi.clearAllMocks();
      getRuntimeValue.mockImplementation(slots('spell_slots_level_1', 4));
      const tickedAuto = await prepareSpellCast({ ...identifyUnprepared, ritualCast: true }, {}, {
        playerName: WIZARD, playerStats: stats, campaignName: CAMPAIGN,
        isUpcast: false, freeCastAuthorized: true,
      });
      expect(tickedAuto.freeCastUsed).toBe(true);
      expect(tickedAuto.metaCtx.ritualCastUsed).toBeUndefined();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(ritualLogs()).toHaveLength(1);
    });

    it('ticked face: PREPARED spellbook ritual + spell.ritualCast pays NO slot, stamps metaCtx.ritualCastUsed, logs the ritual', async () => {
      getRuntimeValue.mockImplementation(slots('spell_slots_level_1', 3));
      const stats = makeWizardStats();
      const spell = { ...identifyPrepared, ritualCast: true };

      const result = await prepareSpellCast(spell, {}, {
        playerName: WIZARD, playerStats: stats, campaignName: CAMPAIGN,
        isUpcast: false, freeCastAuthorized: false,
      });

      expect(result).toStrictEqual({
        modifiedSpell: spell,
        metaCtx: {
          oldConcentrationSpell: null,
          shouldSetConcentration: false,
          ritualCastUsed: true,
          freeCastUsed: true,
          slotConsumed: false,
        },
        slotConsumed: false,
        freeCastUsed: true,
      });
      expect(result.modifiedSpell).not.toBe(spell); // fresh copy
      expect(spell).toStrictEqual({ ...identifyPrepared, ritualCast: true }); // purity
      expect(setRuntimeValue).not.toHaveBeenCalled(); // nothing spent
      expect(ritualLogs()).toHaveLength(1);
      expect(ritualLogs()[0]).toStrictEqual(RITUAL_LOG);
    });

    it('unticked and upcast-ticked casts fall through to slot payment — no ritual stamp, no ritual log', async () => {
      getRuntimeValue.mockImplementation((_n, k) => (
        k === 'spell_slots_level_1' ? 3 : k === 'spell_slots_level_2' ? 1 : undefined
      ));
      const stats = makeWizardStats();

      // Unticked PREPARED ritual: ritual channel fully absent, base slot paid.
      const unticked = await prepareSpellCast(identifyPrepared, {}, {
        playerName: WIZARD, playerStats: stats, campaignName: CAMPAIGN,
        isUpcast: false, freeCastAuthorized: false,
      });
      expect(unticked.slotConsumed).toBe(true);
      expect(unticked.freeCastUsed).toBe(false);
      expect(unticked.metaCtx).toStrictEqual({
        oldConcentrationSpell: null,
        shouldSetConcentration: false,
        slotConsumed: true,
        freeCastUsed: false,
      });
      expect(setRuntimeValue).toHaveBeenCalledWith(WIZARD, 'spell_slots_level_1', 2, CAMPAIGN);

      // UPCAST + tick does NOT ride the ritual channel — the lv2 slot is paid instead.
      const upcastTicked = await prepareSpellCast({ ...identifyPrepared, ritualCast: true }, {}, {
        playerName: WIZARD, playerStats: stats, campaignName: CAMPAIGN,
        isUpcast: true, upcastLevel: 2, freeCastAuthorized: false,
      });
      expect(upcastTicked.slotConsumed).toBe(true);
      expect(upcastTicked.freeCastUsed).toBe(false);
      expect(upcastTicked.metaCtx.ritualCastUsed).toBeUndefined();
      expect(setRuntimeValue).toHaveBeenCalledWith(WIZARD, 'spell_slots_level_2', 0, CAMPAIGN);

      // Neither face logged or stamped a ritual.
      expect(setRuntimeValue).toHaveBeenCalledTimes(2); // exactly the two slot payments
      expect(ritualLogs()).toHaveLength(0);
      expect(addEntry).not.toHaveBeenCalled();
    });
  });
});
