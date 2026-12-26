// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// CLA-308 regression (git 649b48918 "fix(CLA-308): Shadow Arts inert — no castable
// row"): Shadow Arts (2024 Warrior of Shadow lv3 Monk) free-cast authorization,
// per-spell once-per-Long-Rest consumption and rollback in spellPreparationService.
//
// DISK ROWS (readFileSync drift-throw; fixtures are disk bytes):
//   2024 classes.json shadow_arts automation: freeCastSpells ['Darkness','Darkvision',
//   'Pass Without Trace','Silence'], usesMax 1, recharge 'long_rest', saveAbility
//   'WIS'. Disk text "Each of these spells can be cast in this way once per Long
//   Rest" + usesMax 1 -> COUNTED one-per-spell channel; latch key bytes
//   '_Shadow_Arts_<Spell, spaces->underscores>_freeCastCount' — the T1 read census
//   is the spelling authority (Pass_Without_Trace included). Re-arm to null lives in
//   restRules-longRest.shadowArts.test.js (no clock here — the counter only moves at
//   cast/rollback seams).
//   2024-ONLY lane: the 5e 'Shadow' subclass text is ki-based (lowercase spell names,
//   NO shadow_arts automation row) -> a 5e sheet has no passive and is denied at the
//   guard (no-passive row). The freeCastSpells gate is case-EXACT includes() — the
//   5e lowercase names are pinned denied (case row).
//
// IDENTITY SPLIT (siblings own the rest — cited, never re-grown):
//   OWNED HERE: gate #7 decision rows (the oracle sibling isFreeCastAuthorized.
//     test.js folds #7 out — "[shadowArts sibling owns]"), the consume log-note
//     bytes, and the restorePerSpellFreeCastCounter rows cited by
//     incrementFreeCastResource.test.js ("0->1 + fresh-null no-refund").
//   NOT HERE: Shadow Touched feat (shadowTouched sibling), phantasmal twin consume
//     bytes (modifications.test.js T6-T8), CLA-312 level gate + refuted-flag
//     payment (featFreeCastBaseLevel/resource-flow siblings), re-arm
//     (restRules-longRest.shadowArts), producer stamps (spellCalc2024-shadow-arts),
//     route dispatch (automationShadowArts.route), spent/latch-key probes
//     (spentFreeCastDisclosure).
//   Quirk (report-only, intentional): PER_SPELL_CAST_GRANTS.Shadow_Arts.buildNote is
//     arity-1 — consume passes (spellName, count-1) and the second arg is ignored;
//     usesMax 1 means the note always says "spent", never "N remaining" (the
//     phantasmal twin uses the count).
//
// KILL MATRIX (named by function — source line numbers drift; T# = test order):
//   perSpellFreeCastAvailable: drop usesMax fallback -> fresh NaN-denies (T1);
//     drop campaignName -> read-tuple arity fails (T1 census); case-fold or drop the
//     includes gate -> lowercase/off-list rows flip (T2); drop the !passive guard ->
//     the no-passive row throws (T2).
//   resolveFreeCastPayment: drop the live re-query -> a spent-counter lie sails
//     freeCastUsed (T4).
//   consumePerSpellFreeCastCounter: wrong write/prefix -> T3 census; drop the
//     `count <= 0` guard -> spent re-cast writes -1 and logs (T4); swap the grants
//     map -> T3 note bytes die.
//   restorePerSpellFreeCastCounter: drop the spell-list gate -> a SEEDED off-list key
//     refunds (T5); flip `stored != null` -> fresh-null over-refunds (T5); drop the
//     `< usesMax` clamp -> at-cap refunds to 2 (T5).
//   Any spell-slot read/write in the lane -> T1-T4 slot censuses die.
//
// MOCKS (exact-of-7 imports): 6 boundaries mocked (useRuntimeState, combatData,
// concentrationService, storage, logService, metamagicRules); castingTimeUtils runs
// REAL (pure string util). The store mock answers NULL for absent keys (real-store
// semantics). Campaign 'test-campaign'; store + log fully mocked — no network.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn(() => null);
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

import { isFreeCastAuthorized, prepareSpellCast, incrementFreeCastResource } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'Disciplined_Monk';

// ---- disk bytes (drift-throw if the rows move) -------------------------------------
const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));

const shadowFeature = classes2024[5].majors[1].features.find(f => f.name === 'Shadow Arts');
if (!shadowFeature || shadowFeature.automation?.type !== 'shadow_arts') {
  throw new Error('disk drift: 2024 classes.json[5]/majors[1] Shadow Arts shadow_arts automation row absent');
}
if (shadowFeature.level !== 3 || shadowFeature.automation.usesMax !== 1 || shadowFeature.automation.recharge !== 'long_rest' || shadowFeature.automation.saveAbility !== 'WIS') {
  throw new Error('disk drift: Shadow Arts lv/usesMax/recharge/saveAbility bytes changed — re-read classes.json');
}
const SHADOW_ARTS_SPELLS = shadowFeature.automation.freeCastSpells;
if (JSON.stringify(SHADOW_ARTS_SPELLS) !== JSON.stringify(['Darkness', 'Darkvision', 'Pass Without Trace', 'Silence'])) {
  throw new Error(`disk drift: Shadow Arts freeCastSpells census changed: ${JSON.stringify(SHADOW_ARTS_SPELLS)}`);
}
const shadowPassive = { ...shadowFeature.automation, name: shadowFeature.name };

function diskSpell(name) {
  const row = spells2024.find(s => s.name === name);
  if (!row) throw new Error(`disk drift: 2024 spells.json '${name}' row absent`);
  return row;
}
// spellCalc2024 stampShadowArtsFreeCasts producer stamps (carry-only here — T3 pins
// the pass-through byte-for-byte, no re-derivation).
function stampedSpell(name) {
  return { ...diskSpell(name), spellCastingAbility: shadowFeature.automation.saveAbility, _shadowArtsFreeCast: true };
}

function makeShadowArtsStats({ withPassive = true } = {}) {
  return {
    name: CASTER,
    rules: '2024',
    level: 17,
    proficiency: 6,
    class: { name: 'Monk', major: { name: 'Warrior of Shadow' } },
    abilities: [{ name: 'Wisdom', bonus: 4 }],
    spellAbilities: {
      spellCastingAbility: 'Wisdom',
      modifier: 4,
      saveDc: 18, // 8 + proficiency 6 + WIS 4 — sheet-side bytes; this lane never computes it.
      spells: SHADOW_ARTS_SPELLS.map(name => ({ ...diskSpell(name), prepared: 'Always', spellCastingAbility: 'WIS', _shadowArtsFreeCast: true })),
    },
    automation: {
      actions: [],
      bonusActions: [],
      specialActions: [],
      passives: withPassive ? [shadowPassive] : [],
    },
  };
}

const shadowReads = () => getRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('_Shadow_Arts_'));
const slotReads = () => getRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_level_'));
const slotWrites = () => setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_level_'));

// Seed a spent counter; every absent key reads back null, never undefined
// (real store semantics — getRuntimeValue answers null for absent keys).
function seedRuntime(map) {
  getRuntimeValue.mockImplementation((_characterKey, key) => (key in map ? map[key] : null));
}

beforeEach(() => {
  vi.clearAllMocks();
  getRuntimeValue.mockReturnValue(null);
});

describe('isFreeCastAuthorized — gate #7 shadow_arts per-spell counters', () => {
  it('decision table: fresh null = usesMax for all four grants; a spent 0 refuses its own spell only', () => {
    const stats = makeShadowArtsStats();
    for (const spellName of SHADOW_ARTS_SPELLS) {
      expect(isFreeCastAuthorized(CASTER, spellName, 2, stats, CAMPAIGN), spellName).toBe(true);
    }
    // Read census: exactly one campaign-scoped, case-exact key read per spell,
    // in disk order, and never a spell-slot read.
    expect(shadowReads()).toEqual([
      [CASTER, '_Shadow_Arts_Darkness_freeCastCount', CAMPAIGN],
      [CASTER, '_Shadow_Arts_Darkvision_freeCastCount', CAMPAIGN],
      [CASTER, '_Shadow_Arts_Pass_Without_Trace_freeCastCount', CAMPAIGN],
      [CASTER, '_Shadow_Arts_Silence_freeCastCount', CAMPAIGN],
    ]);
    expect(slotReads()).toEqual([]);

    // CLA-308 bug identity: counters are PER SPELL. Darkness spent must not
    // shadow-block the fresh spells, and the spent row must halt at its own key.
    vi.clearAllMocks();
    seedRuntime({ '_Shadow_Arts_Darkness_freeCastCount': 0 });
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, stats, CAMPAIGN)).toBe(false);
    expect(shadowReads()).toEqual([[CASTER, '_Shadow_Arts_Darkness_freeCastCount', CAMPAIGN]]);
    expect(isFreeCastAuthorized(CASTER, 'Silence', 2, stats, CAMPAIGN)).toBe(true);
    expect(shadowReads()).toEqual([
      [CASTER, '_Shadow_Arts_Darkness_freeCastCount', CAMPAIGN],
      [CASTER, '_Shadow_Arts_Silence_freeCastCount', CAMPAIGN],
    ]);
  });

  it('denies everything off the Title-case disk grant: other spells, lowercase case-trail, and no shadow_arts passive', () => {
    const stats = makeShadowArtsStats();
    expect(isFreeCastAuthorized(CASTER, 'Fireball', 3, stats, CAMPAIGN)).toBe(false);
    // Case trail: gate is case-exact includes(); the 5e ki-text subclass lists
    // these names lowercase — a lowercase cast is NOT a grant and never even
    // reaches a counter read (full-set census below).
    seedRuntime({});
    expect(isFreeCastAuthorized(CASTER, 'darkness', 2, stats, CAMPAIGN)).toBe(false);
    // Producer-absence control (5e sheet reality): no passive -> guard denies
    // before any counter read.
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, makeShadowArtsStats({ withPassive: false }), CAMPAIGN)).toBe(false);
    expect(shadowReads()).toEqual([]);
    expect(slotReads()).toEqual([]);
  });
});

describe('prepareSpellCast — CLA-308 free-cast consumption ledger', () => {
  it('casts stamped Darkness slotlessly: writes its counter 1->0 exactly once, logs the exact grant row, touches no slot', async () => {
    const spell = stampedSpell('Darkness');
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: makeShadowArtsStats(),
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: true,
    });

    expect(result).toStrictEqual({
      modifiedSpell: spell, // full byte-for-byte carry (WIS stamp + _shadowArtsFreeCast survive)
      metaCtx: { oldConcentrationSpell: null, shouldSetConcentration: false, slotConsumed: false, freeCastUsed: true },
      slotConsumed: false,
      freeCastUsed: true,
    });
    expect(result.modifiedSpell).not.toBe(spell); // fresh object, input untouched

    // Write census: the ONLY ledger write in the whole cast is this counter to 0.
    expect(setRuntimeValue.mock.calls).toEqual([[CASTER, '_Shadow_Arts_Darkness_freeCastCount', 0, CAMPAIGN]]);
    expect(slotWrites()).toEqual([]);

    // Log census: exactly one ability_use row, payload exact (timestamp is the
    // permitted benign stamp).
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, payload] = addEntry.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);
    const { timestamp, ...rest } = payload;
    expect(typeof timestamp).toBe('number');
    expect(rest).toStrictEqual({
      type: 'ability_use',
      characterName: CASTER,
      abilityName: 'Shadow Arts',
      spellName: 'Darkness',
      note: 'Shadow Arts free cast of Darkness — no spell slot consumed. Darkness is spent until your next Long Rest.',
    });
  });

  it('per-spell consume independence; a spent-counter lie is REFUTED — freeCastUsed flips false, no -1 write, no log', async () => {
    seedRuntime({ '_Shadow_Arts_Darkness_freeCastCount': 0 });
    const ctx = {
      playerName: CASTER,
      playerStats: makeShadowArtsStats(),
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: true,
    };
    const silence = await prepareSpellCast(stampedSpell('Silence'), {}, ctx);
    expect(silence.freeCastUsed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([[CASTER, '_Shadow_Arts_Silence_freeCastCount', 0, CAMPAIGN]]);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls[0][1].spellName).toBe('Silence');

    // Already-spent Darkness cast (caller-lied authorization): fix#341(a) — the lie
    // is REFUTED LOUD at the intersection seam (perSpellFreeCastAvailable reads the
    // spent 0 and denies); the cast pays normally (dry lv2 bank -> honest unpaid),
    // consume never underflows to -1 and never logs.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const spentAgain = await prepareSpellCast(stampedSpell('Darkness'), {}, ctx);
    expect(spentAgain.freeCastUsed).toBe(false); // was true on the caller's word alone — FLIPPED
    expect(spentAgain.slotConsumed).toBe(false); // lv2 bank unseeded -> nothing to pay with
    expect(setRuntimeValue).toHaveBeenCalledTimes(1); // still only the Silence write
    expect(addEntry).toHaveBeenCalledTimes(1); // only the Silence row
    expect(slotWrites()).toEqual([]);
    const refuted = errSpy.mock.calls.filter(c => String(c[0]).includes('freeCastAuthorized flag REFUTED'));
    expect(refuted.length).toBe(1); // exact-of-1, never silent
    expect(refuted[0][1]).toEqual({ playerName: CASTER, spellName: 'Darkness', spellLevel: 2 });
    errSpy.mockRestore();
  });
});

describe('incrementFreeCastResource — CLA-308 rollback (cited by incrementFreeCastResource.test.js dedup map)', () => {
  it('ledger: a spent 0 refunds to usesMax 1 and never logs; fresh-null, at-cap and off-list keys stay write-silent', () => {
    const stats = makeShadowArtsStats();

    // Spent 0 -> exactly usesMax, one write, no log row (the restore lane never logs):
    seedRuntime({ '_Shadow_Arts_Darkness_freeCastCount': 0 });
    incrementFreeCastResource(CASTER, 'Darkness', 2, stats, CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([[CASTER, '_Shadow_Arts_Darkness_freeCastCount', 1, CAMPAIGN]]);
    expect(addEntry).not.toHaveBeenCalled();

    // Fresh null (Long-Rest re-arm byte / never-consumed): nothing to refund —
    // a rollback can never over-fill a key the batch already re-armed:
    vi.clearAllMocks();
    seedRuntime({ '_Shadow_Arts_Darkness_freeCastCount': null });
    incrementFreeCastResource(CASTER, 'Darkness', 2, stats, CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // At cap (usesMax): the clamp holds — a second refund cannot mint a use:
    vi.clearAllMocks();
    seedRuntime({ '_Shadow_Arts_Darkness_freeCastCount': 1 });
    incrementFreeCastResource(CASTER, 'Darkness', 2, stats, CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // Off-list spell: the spell-list gate returns before ANY read/write — the key
    // is PLANTED LIVE (a 0 a dropped gate would refund to 1) so this row is
    // falsifiable against the gate mutant, not just null-coalesced:
    vi.clearAllMocks();
    seedRuntime({ '_Shadow_Arts_Fireball_freeCastCount': 0 });
    incrementFreeCastResource(CASTER, 'Fireball', 3, stats, CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});