// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * truePolymorph HEXAD lane #1983 — .apply. Subject: truePolymorphService.js.
 * Seam map: truePolymorphHandleModes.test.js header (#1980–#1986); handler-main
 * #1981 (truePolymorphHandler.test.js) + #1982 (truePolymorphResolveMaxCR.test.js).
 *
 * Owns (application lane):
 * - applyTruePolymorph (:35) — spell-name gate, strict action payload-builder
 *   contract, DC precedence chain, slotLevel fallback, throw-catch. LIVE via
 *   useComplexSpellHandlers.js (arity 5 at both call sites).
 * - confirmTruePolymorphTransform (:146) APPLICATION SEMANTICS — form-stat
 *   MERGE-vs-replace (truePolymorph merges stat blocks RAW; this engine
 *   replaces maxHp/ac/speed + polymorph* bookkeeping in place — polymorphOriginal
 *   is snapshotted ONLY on the FIRST transform, recasts preserve it — carries
 *   currentHp/name/initiative/size/senses/equipment untouched), tempHp FULL-form
 *   anchor, concentration DC math (:85), targetEffects stamp (:129), owner-law
 *   finite-clock pendingExpirations (:193: 1 hour ⇒ 600 rounds + until:'rest').
 *   LIVE via CharSheet.jsx. #1986 (.transforms) sheds ALL of these here — see
 *   its SHED LEDGER; #1985 (.summon-revert) owns summon + revert lanes.
 *
 * The armed pendingExpirations entry's ENGINE behavior (maturity at exactly
 * appliedRound+600, rest-seam sweep, sweepClassForRounds ladder) is owned by
 * rules/effects/expirationQueue.test.js — this lane pins only the ARMED SHAPE
 * ('pendingExpirations: owner-law FINITE clock...').
 *
 * CARRIED FLAGS (verified against source + prod data):
 * 1. FIXED (2026-11-28) abilities-ARRAY (:85) — was `playerStats.abilities?.CON?.bonus ?? 0`,
 *    an object-property access on the PROD ABILITIES ARRAY (verified test-campaign/*.json:
 *    [{ name: 'Constitution', baseScore: ... }], same defect class as polymorphService
 *    .js:58 twin, holdMonster #1924). `.CON` was always undefined → CON modifier NEVER
 *    counted toward the concentration DC (manifest docs/automations-manifest.json:7026
 *    "conc-DC cosmetic divergence 14v19"). Now reads the array via
 *    getAbilityModifier(abilities, 'CON'); the it.each below pins the FIXED math
 *    (array shape + CON bonus 2 → 8+prof+2 = 14; missing CON entry → +0).
 * 2. FIXED (2026-12-14, recast-snapshot-clobber family, handoff #3) — applyCreatureForm
 *    now guards the polymorphOriginal write with the canonical animalShapesService
 *    isFirstTransform idiom (animalShapesService.js:124; the flag's old :66-73 cite had
 *    drifted). The handler's already-transformed gate (truePolymorphHandler.js:78-99)
 *    never protected this lane: CharSheet.jsx calls confirmTruePolymorphTransform
 *    directly. Post-fix a recast updates the current form values but PRESERVES the
 *    first-transform snapshot; revert restores the TRUE original. The regression below
 *    runs the REAL revertPolymorph via importActual (the file-level mock only proves
 *    the delegation seam — pinned in #1985).
 *
 * RAW gaps noted, not fixed (shipped-as-is): ability scores / size / senses are NOT
 * swapped onto the combat-summary creature (only recorded inside polymorphBeast); gear
 * is neither absorbed nor stripped — it simply carries through untouched. The log
 * entry's saveDc 0 / success:false are hardcoded cosmetic values, pinned honest.
 *
 * Turn-based only: no timers here or in the source lane; expiry is the owner-law
 * FINITE 600-round backstop (authored "Concentration, up to 1 hour" at 1 round =
 * 6 seconds) + the sweepClassForRounds-derived until:'rest' marker — no wall-clock,
 * per the 2026-11-29 duration policy. Arity note (#1980 map): getRuntimeValue is
 * really 2-arg; the prod 3rd campaignName arg is silently ignored — mock
 * implementations here depend on (key, subKey) only. te writes go through the REAL
 * writeTargetEffectsBucket (drain-to-evict producer law) onto the mocked
 * setRuntimeValue; the evict branch is unreachable in these lanes (the pushed row
 * always keeps the bucket ≥1).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
  // Additive-only key for the importActual'd REAL polymorphService in the recast
  // regression below (its confirm lane imports it at module scope; the revert lane
  // never calls it). truePolymorphService.js uses its own LOCAL getCurrentCombatRound
  // — no existing pin in this file consumes the mock.
  getCurrentCombatRound: vi.fn(() => 7),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { get: vi.fn(), set: vi.fn(() => Promise.resolve()) },
}));

vi.mock('./truePolymorphHandler.js', () => ({
  handle: vi.fn(),
}));

// Additive-only: keeps the importActual'd REAL polymorphService's module-scope
// handler import off the real transitive graph (savePrompt/damageRollback/
// useAllySelection/…). The revert lane never calls the handler.
// truePolymorphService.js imports truePolymorphHandler.js (mocked above), NOT
// this module — inert for every existing pin in this file.
vi.mock('./polymorphHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('./polymorphService.js', () => ({
  revertPolymorph: vi.fn(),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
  loadMonsters: vi.fn(),
}));

import {
  applyTruePolymorph,
  confirmTruePolymorphTransform,
} from './truePolymorphService.js';
import { handle as runTruePolymorphHandler } from './truePolymorphHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';
const targetName = 'Goblin';

const SPELL = { name: 'True Polymorph', level: 9 };

const BEAR = {
  name: 'Bear', index: 'bear', size: 'Large',
  hit_points: 34, armor_class: 11, speed: '40 ft.', challenge_rating: '1',
};
const WOLF = {
  name: 'Wolf', index: 'wolf', size: 'Medium',
  hit_points: 22, armor_class: 12, speed: '35 ft.', challenge_rating: '1/2',
};

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Constitution', bonus: 2 }, { name: 'Charisma', bonus: 5 }],
    spellAbilities: { saveDc: 15 },
    ...overrides,
  };
}

function makeTarget(overrides = {}) {
  return {
    name: targetName, type: 'monster',
    currentHp: 5, maxHp: 15, ac: 13, speed: '30 ft.',
    ...overrides,
  };
}

function lastCall(mock, key, subKey) {
  const calls = vi.mocked(mock).mock.calls;
  for (let i = calls.length - 1; i >= 0; i--) {
    if (calls[i][0] === key && calls[i][1] === subKey) return calls[i];
  }
  return undefined;
}

describe('truePolymorphService.applyTruePolymorph — gate + payload builder (#1983)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('spell-name gate: case-insensitive exact match only — undefined spell logs, siblings and other spells refuse with zero side effects', async () => {
    runTruePolymorphHandler.mockResolvedValue({ type: 'popup', payload: {} });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // undefined spell (confirm wiring broken): guarded + logged, never dispatched
    expect(await applyTruePolymorph(undefined, {}, makePlayerStats(), campaignName, null)).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    expect(runTruePolymorphHandler).not.toHaveBeenCalled();

    // case-insensitive exact match passes the gate (honest disk-true level 9 —
    // Class A #1072: the slot guard refuses a level-less row, so the gate
    // fixture carries the row's real level)
    expect(await applyTruePolymorph({ name: 'TRUE POLYMORPH', level: 9 }, {}, makePlayerStats(), campaignName, null)).not.toBeNull();
    expect(runTruePolymorphHandler).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    // sibling spell 'Polymorph' and an unrelated spell: zero-side-effect refusal —
    // the gate bails before any runtime/log/concentration/storage touch
    for (const spell of [{ name: 'Polymorph' }, { name: 'Fireball' }]) {
      expect(await applyTruePolymorph(spell, {}, makePlayerStats(), campaignName, null)).toBeNull();
    }
    expect(runTruePolymorphHandler).not.toHaveBeenCalled();
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('dispatches the exact payload-builder contract — mode + mapName passthrough — and returns the handler result', async () => {
    const popup = { type: 'popup', payload: { type: 'true_polymorph_select', targetName } };
    runTruePolymorphHandler.mockResolvedValueOnce(popup);
    runTruePolymorphHandler.mockResolvedValue({ type: 'popup', payload: {} });

    // bare metaCtx: mode undefined, mapName null passthrough
    const playerStats = makePlayerStats();
    const metaCtx = { truePolymorphTarget: targetName, spellSaveDc: 16, slotLevel: 9 };
    const result = await applyTruePolymorph(SPELL, metaCtx, playerStats, campaignName, null);

    expect(result).toBe(popup);
    const sent = vi.mocked(runTruePolymorphHandler).mock.calls[0][0];
    expect(sent.name).toBe('True Polymorph');
    expect(sent.automation).toEqual({
      type: 'true_polymorph',
      saveDc: 16,
      saveType: 'WIS',
      mode: undefined,
    });
    expect(sent.spell).toBe(SPELL);
    expect(sent.spellSlotLevel).toBe(9);
    expect(sent.metaCtx).toBe(metaCtx);
    // remaining handler args: playerStats identity, campaignName, mapName
    expect(runTruePolymorphHandler).toHaveBeenCalledWith(sent, playerStats, campaignName, null);

    // metaCtx.truePolymorphPath drives automation.mode; 5th arg lands as handler 4th arg
    await applyTruePolymorph({ name: 'True Polymorph', level: 9 }, { truePolymorphPath: 'object_into_creature' }, playerStats, campaignName, 'map-1');
    const sent2 = vi.mocked(runTruePolymorphHandler).mock.calls[1][0];
    expect(sent2.automation.mode).toBe('object_into_creature');
    expect(runTruePolymorphHandler).toHaveBeenCalledWith(sent2, playerStats, campaignName, 'map-1');
  });

  it('DC precedence strict table: metaCtx.spellSaveDc > spellAbilities.saveDc — refuses a fabricated DC on a corrupt row (Class A, gated item 2)', async () => {
    runTruePolymorphHandler.mockResolvedValue({ type: 'popup', payload: {} });

    const cases = [
      { label: 'metaCtx wins over everything', metaCtx: { spellSaveDc: 16 }, stats: makePlayerStats(), want: 16 },
      { label: 'spellAbilities.saveDc is the middle tier', metaCtx: {}, stats: makePlayerStats(), want: 15 },
      { label: 'falsy metaCtx.spellSaveDc=0 falls through (|| chain)', metaCtx: { spellSaveDc: 0 }, stats: makePlayerStats(), want: 15 },
    ];

    for (const c of cases) {
      await applyTruePolymorph(SPELL, c.metaCtx, c.stats, campaignName, null);
      const sent = vi.mocked(runTruePolymorphHandler).mock.calls.at(-1)[0];
      expect(sent.automation.saveDc, c.label).toBe(c.want);
    }
    expect(runTruePolymorphHandler).toHaveBeenCalledTimes(cases.length);

    // Corrupt rows (no cached saveDc): the builder caches spellAbilities.saveDc
    // for EVERY spellcaster — absence is corrupt-only. The retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED 12 (prof 4) / 10 (the `|| 2`
    // floor) → loud refusal, ZERO dispatch.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(applyTruePolymorph(SPELL, {}, makePlayerStats({ spellAbilities: null }), campaignName, null))
        .rejects.toThrow('spell save DC is required for true polymorph');
      await expect(applyTruePolymorph(SPELL, {}, makePlayerStats({ spellAbilities: null, proficiency: undefined }), campaignName, null))
        .rejects.toThrow('spell save DC is required for true polymorph');
      expect(runTruePolymorphHandler).toHaveBeenCalledTimes(cases.length);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('slotLevel: metaCtx.slotLevel wins, then spell.level — refuses when neither carries one (Class A #1072)', async () => {
    runTruePolymorphHandler.mockResolvedValue({ type: 'popup', payload: {} });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await applyTruePolymorph(SPELL, { slotLevel: 7 }, makePlayerStats(), campaignName, null);
    expect(vi.mocked(runTruePolymorphHandler).mock.calls[0][0].spellSlotLevel).toBe(7);

    // spell.level read on its own — 5, not a default (a level-9 spell could not prove it)
    await applyTruePolymorph({ name: 'True Polymorph', level: 5 }, {}, makePlayerStats(), campaignName, null);
    expect(vi.mocked(runTruePolymorphHandler).mock.calls[1][0].spellSlotLevel).toBe(5);

    // neither present → refuses LOUD; the handler is never dispatched (the
    // retired `|| 9` fabrication is gone — no default, no dispatch, zero writes)
    await expect(applyTruePolymorph({ name: 'True Polymorph' }, {}, makePlayerStats(), campaignName, null))
      .rejects.toThrow('slot level is required for true polymorph');
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('truePolymorphService');
    expect(runTruePolymorphHandler).toHaveBeenCalledTimes(2);
    errorSpy.mockRestore();
  });

  it('returns null when the handler throws, logging the composed prefix with the error', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = new Error('boom');
    runTruePolymorphHandler.mockRejectedValueOnce(boom);

    const result = await applyTruePolymorph(SPELL, {}, makePlayerStats(), campaignName, null);

    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith('[truePolymorphService] Failed to execute True Polymorph handler:', boom);
    errorSpy.mockRestore();
  });
});

describe('truePolymorphService.confirmTruePolymorphTransform — application semantics (#1983)', () => {
  let cs;

  function makeCombat() {
    return {
      round: 7,
      creatures: [
        makeTarget({ initiative: 12, size: 'Small', equipment: ['scimitar'], senses: 'darkvision 60 ft.' }),
        { name: casterName, type: 'player', initiative: 15, initiativeBonus: 2 },
      ],
    };
  }

  function confirm(args = {}) {
    return confirmTruePolymorphTransform({
      targetName,
      creature: BEAR,
      casterName,
      spell: SPELL,
      playerStats: makePlayerStats(),
      campaignName,
      ...args,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    cs = makeCombat();
    getCombatContext.mockResolvedValue(cs);
    getCombatSummary.mockReturnValue(cs);
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [];
      if (key === casterName && subKey === 'pendingExpirations') return [];
      return undefined;
    });
  });

  it('in-place MERGE, not replace: form overwrites maxHp/ac/speed + polymorph bookkeeping only; tempHp anchored to FULL form HP; currentHp/name/initiative/size/senses/equipment carry through', async () => {
    const result = await confirm();

    expect(result).toEqual({ ok: true });
    const creature = cs.creatures[0];
    // replaced by form
    expect(creature.maxHp).toBe(34);
    expect(creature.ac).toBe(11);
    expect(creature.speed).toBe('40 ft.');
    expect(creature.beastName).toBe('Bear');
    expect(creature.polymorphSource).toBe(casterName);
    expect(creature.polymorphOriginal).toEqual({ maxHp: 15, ac: 13, speed: '30 ft.' });
    expect(creature.polymorphBeast).toEqual({
      name: 'Bear', index: 'bear', size: 'Large',
      hitPoints: 34, armorClass: 11, speed: '40 ft.', challengeRating: '1',
    });
    // tempHp anchored to FULL form HP (34) — not the wounded currentHp (5) nor a delta
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 34, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'polymorphTempHp', 34, campaignName);
    // carried untouched (RAW full-stat-block replacement is NOT modeled on the
    // combat-summary creature: abilities/size/senses are only recorded in polymorphBeast)
    expect(creature.currentHp).toBe(5);
    expect(creature.name).toBe(targetName);
    expect(creature.initiative).toBe(12);
    expect(creature.size).toBe('Small');
    expect(creature.senses).toBe('darkvision 60 ft.');
    expect(creature.equipment).toEqual(['scimitar']);
    expect(creature.abilities).toBeUndefined();
  });

  it('recast preserves the FIRST snapshot (isFirstTransform guard) — current form updates and the REAL revertPolymorph restores the TRUE original', async () => {
    // FIXED recast-snapshot-clobber family (handoff #3): applyCreatureForm now
    // guards the polymorphOriginal write with the canonical animalShapesService
    // isFirstTransform idiom. The pre-fix PIN ('recast-overwrites-first-snapshot')
    // pinned the clobber: recast overwrote the snapshot with the BEAR form's
    // values, so revert after recast restored the intermediate form, never the
    // true original.
    await confirm(); // goblin 15/13/30 → bear 34/11/40
    expect(cs.creatures[0].polymorphOriginal).toEqual({ maxHp: 15, ac: 13, speed: '30 ft.' });

    await confirm({ creature: WOLF }); // recast bear → wolf 22/12/35

    const creature = cs.creatures[0];
    // FIRST snapshot PRESERVED (exact toEqual) — the pre-fix clobber wrote the
    // intermediate bear form { maxHp: 34, ac: 11, speed: '40 ft.' } here.
    expect(creature.polymorphOriginal).toEqual({ maxHp: 15, ac: 13, speed: '30 ft.' });
    // Current form values DO update to the new form.
    expect(creature.maxHp).toBe(22);
    expect(creature.ac).toBe(12);
    expect(creature.speed).toBe('35 ft.');
    expect(creature.beastName).toBe('Wolf');
    expect(creature.polymorphBeast).toEqual({
      name: 'Wolf', index: 'wolf', size: 'Medium',
      hitPoints: 22, armorClass: 12, speed: '35 ft.', challengeRating: '1/2',
    });
    // THP anchor recast semantics UNCHANGED (documented replacement): tempHp
    // re-set to the NEW form's full HP.
    expect(lastCall(setRuntimeValue, targetName, 'tempHp')[2]).toBe(22);
    expect(lastCall(setRuntimeValue, targetName, 'polymorphTempHp')[2]).toBe(22);

    // Revert leg: the creature-form revert lane DELEGATES to polymorphService's
    // revertPolymorph (revertTruePolymorph — the delegation seam itself is
    // pinned in #1985 against the file-level mock). Pull the REAL one via
    // importActual and prove the end-to-end restore: the preserved FIRST
    // snapshot is what revert consumes — the TRUE original, not the bear form.
    const { revertPolymorph: realRevertPolymorph } = await vi.importActual('./polymorphService.js');
    expect(realRevertPolymorph(targetName, campaignName)).toBe(true);
    expect(creature.maxHp).toBe(15);
    expect(creature.ac).toBe(13);
    expect(creature.speed).toBe('30 ft.');
    expect(creature.polymorphSource).toBeUndefined();
    expect(creature.polymorphOriginal).toBeUndefined();
    expect(creature.polymorphBeast).toBeUndefined();
    expect(creature.beastName).toBeUndefined();
    expect(creature.currentHp).toBe(5);
  });

  it('concentration DC = the cached spell-save DC verbatim (SP-103 canonical — the retired 8+PB+CON formula is struck, Class A gated item 2)', async () => {
    // The builder caches spellAbilities.saveDc (15 here) — the concentration
    // stamp rides it verbatim; the retired invented 8+PB+CON formula (14 = 8+4+2
    // via the prod ARRAY abilities shape) is struck. The abilities array is
    // irrelevant to the concentration face now (no CON math exists).
    await confirm({ playerStats: makePlayerStats({ abilities: [{ name: 'Constitution', bonus: 2 }, { name: 'Strength', bonus: 0 }] }) });

    expect(addConcentration).toHaveBeenCalledWith(cs, casterName, 'True Polymorph', 15);
  });

  it('caster absent from combat: transform still applies, concentration silently skipped, cs persist + cache land by identity', async () => {
    const csNoCaster = { round: 7, creatures: [makeTarget()] };
    getCombatContext.mockResolvedValue(csNoCaster);
    getCombatSummary.mockReturnValue(csNoCaster);

    const result = await confirm();

    expect(result).toEqual({ ok: true });
    expect(csNoCaster.creatures[0].maxHp).toBe(34);
    expect(addConcentration).not.toHaveBeenCalled();
    // main-flow cs persist (:164) + cache still land, by identity
    expect(storage.set).toHaveBeenCalledWith('combatSummary', csNoCaster, campaignName);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(csNoCaster, campaignName);
  });

  it('targetEffects stamp: exact strict table — array-target entries cleaned by first-element match, unrelated effects kept, new te last, skipSync=true', async () => {
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') {
        return [
          { target: [targetName], effect: 'polymorph', source: 'OldCaster' },
          { target: 'Other', effect: 'stunned', source: 'Other' },
          { target: targetName, effect: 'true_polymorph', source: 'OldCaster' },
        ];
      }
      if (key === casterName && subKey === 'pendingExpirations') return [];
      return undefined;
    });

    await confirm({ mode: 'creature_to_object' });

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [
        { target: 'Other', effect: 'stunned', source: 'Other' },
        {
          target: targetName,
          source: casterName,
          effect: 'true_polymorph',
          duration: 'concentration',
          beastName: 'Bear',
          mode: 'creature_to_object',
        },
      ],
      campaignName,
      true,
    );
  });

  it('pendingExpirations: owner-law FINITE clock (1 hour ⇒ 600 rounds + until:rest, never the retired Infinity sentinel), replace-not-duplicate, appliedRound from cs.round with 1 fallback', async () => {
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [];
      if (key === casterName && subKey === 'pendingExpirations') {
        return [
          { target: targetName, effects: [{ type: 'true_polymorph' }], appliedRound: 2, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
          { target: 'Other', effects: [{ type: 'hex' }] },
          { target: targetName, effects: [{ type: 'blessing' }] },
        ];
      }
      return undefined;
    });

    await confirm();

    const written = lastCall(setRuntimeValue, casterName, 'pendingExpirations')[2];
    expect(written).toEqual([
      { target: 'Other', effects: [{ type: 'hex' }] },
      { target: targetName, effects: [{ type: 'blessing' }] },
      { target: targetName, effects: [{ type: 'true_polymorph' }], appliedRound: 7, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
    ]);

    // recast: replaced again, never duplicated
    await confirm({ creature: WOLF });
    const recast = lastCall(setRuntimeValue, casterName, 'pendingExpirations')[2];
    expect(recast.filter(e => e.target === targetName && e.effects.some(ef => ef.type === 'true_polymorph'))).toHaveLength(1);

    // no-round combat summary falls back to round 1
    getCombatSummary.mockReturnValue({ creatures: cs.creatures });
    await confirm();
    expect(lastCall(setRuntimeValue, casterName, 'pendingExpirations')[2].at(-1).appliedRound).toBe(1);
  });

  it('logs the transformation with the exact composed save_result entry (saveDc 0 / success:false hardcoded — cosmetic, pinned honest)', async () => {
    await confirm();

    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: casterName,
      rollType: 'save-polymorph',
      targetName,
      saveDc: 0,
      saveType: 'WIS',
      success: false,
      description: "Goblin is transformed into Bear (CR 1) by TestCaster's True Polymorph.",
    });
  });
});
