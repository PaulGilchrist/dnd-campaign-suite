// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * polymorphService.test.js — SECOND of the polymorph PAIR (sibling
 * polymorphHandler.test.js closes first: pure gating + payload building with
 * ZERO writes). THIS lane owns the real polymorphService — every other test
 * file in the repo mocks this module, so these are its only behavioral pins:
 * - applyPolymorph invocation shape (exact-key action object, arg identity,
 *   DC/slot resolution order, non-polymorph gate, handler-throw resilience)
 * - confirmPolymorphTransform application semantics (form-stat swap,
 *   polymorphOriginal snapshot, tempHp/polymorphTempHp, targetEffects
 *   rewrite, concentration, pendingExpirations, log)
 * - revertPolymorph (restore, tempHp subtraction, caster recovery)
 *
 * Production-caller liveness (verified 2026-10-16):
 * - applyPolymorph ← useSimpleSpellHandlers.js / useComplexSpellHandlers.js.
 *   Both pass metaCtx `{ polymorphTarget, characters }` — NEVER spellSaveDc /
 *   slotLevel — so the production DC path is playerStats.spellAbilities.saveDc
 *   and the production slot path is spell.level. Pinned as the primary shape.
 * - confirmPolymorphTransform ← CharSheet.jsx (polymorph_select popup confirm,
 *   after popup registered by handler lane).
 * - revertPolymorph ← applyDamage.js (0hp break), clearExpirationEffects.js,
 *   CreatureCard.jsx, truePolymorphService.js, useInitiativeEffects.js.
 *
 * Merge semantics (as-shipped): confirm mutates the combat-summary creature IN
 * PLACE — object-level MERGE. maxHp/ac/speed/beastName/polymorphSource/
 * polymorphBeast are replaced; polymorphOriginal is snapshotted ONLY on the
 * first transform (isFirstTransform guard — a recast preserves it); currentHp
 * and unrelated fields (conditions, equipment) carry through untouched, with
 * the beast HP landing as the tempHp/polymorphTempHp buffer.
 *
 * FIXED (recast-snapshot-clobber family, handoff #3, 2026-12-14):
 * confirmPolymorphTransform now guards the polymorphOriginal write with the
 * canonical animalShapesService isFirstTransform idiom — a recast updates the
 * current form values but PRESERVES the first-transform snapshot, so revert
 * restores the TRUE original, never the intermediate beast form. Regression:
 * 'recast preserves the FIRST snapshot' below — full flow through the REAL
 * revertPolymorph (this module), the same function the truePolymorph
 * creature-form revert lane delegates to (revertTruePolymorph).
 *
 * Expiry is the owner-law FINITE 600-round backstop (authored "Concentration,
 * up to 1 hour" at 1 round = 6 seconds) + until:'rest' sweep marker. The queue
 * mechanics themselves (maturity off-by-one, seam drains, sweepClassForRounds
 * ladder) are comprehensively covered in rules/effects/expirationQueue.test.js;
 * this file pins only the ENTRY the service writes.
 *
 * NOTE: the former getActivePolymorphs/getPolymorphCaster helper tests were
 * REMOVED — both exports were DEAD and have since been removed from the source.
 * The 2026-12-25 pass consolidated three redundant pairs: the confirm tempHp/
 * persist test folded into the merge-semantics test; the revert temp-HP
 * fallback + no-write tests merged into one branch-pair test; the revert
 * partial-snapshot + absent-snapshot guards merged into one test.
 */

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
  getCurrentCombatRound: vi.fn(() => 3),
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

vi.mock('./polymorphHandler.js', () => ({
  handle: vi.fn(),
}));

import { applyPolymorph, confirmPolymorphTransform, revertPolymorph } from './polymorphService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { handle as runPolymorphHandler } from './polymorphHandler.js';

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';
const targetName = 'Goblin';

const beast = {
  name: 'Wolf',
  index: 'wolf',
  size: 'Medium',
  hit_points: 22,
  armor_class: 13,
  speed: '40 ft.',
  challenge_rating: '1/4',
};

// Prod-fidelity stats: `abilities` is an ARRAY of full-name entries with the
// computed `bonus` field (verified against public/campaigns/test-campaign/*.json
// + abilityCalc.getAbilities), `spellAbilities` is an object with saveDc. Do not
// reshape — the array shape is what the concentration-DC lane reads via
// getAbilityModifier, and the CON bonus (2) must count toward the DC.
function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [
      { name: 'Constitution', baseScore: 14, featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0, bonus: 2 },
      { name: 'Charisma', baseScore: 20, featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0, bonus: 5 },
    ],
    spellAbilities: { saveDc: 15, spellCastingAbility: 'Charisma', modifier: 5, toHit: 9 },
    ...overrides,
  };
}

function makeTargetCreature(overrides = {}) {
  return { name: targetName, type: 'monster', currentHp: 5, maxHp: 7, ac: 15, speed: 30, ...overrides };
}

function makeRuntime({ targetEffects = [], pendingExpirations = [] } = {}) {
  getRuntimeValue.mockImplementation((key, subKey) => {
    if (key === 'campaign' && subKey === 'targetEffects') return targetEffects;
    if (key === casterName && subKey === 'pendingExpirations') return pendingExpirations;
    return undefined;
  });
}

const baseTransform = {
  targetName,
  beast,
  casterName,
  spell: { name: 'Polymorph', level: 4 },
  playerStats: makePlayerStats(),
  campaignName,
};

describe('polymorphService.applyPolymorph', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null for non-polymorph spells without dispatching', async () => {
    expect(await applyPolymorph({ name: 'Fireball' }, {}, makePlayerStats(), campaignName, null)).toBeNull();
    expect(await applyPolymorph({}, {}, makePlayerStats(), campaignName, null)).toBeNull();

    expect(runPolymorphHandler).not.toHaveBeenCalled();
  });

  it('dispatches the production caller shape and returns the popup verbatim', async () => {
    const popup = { type: 'popup', payload: { type: 'polymorph_select', targetName } };
    runPolymorphHandler.mockResolvedValue(popup);
    const spell = { name: 'Polymorph', level: 4 };
    const stats = makePlayerStats();
    // Exact metaCtx shape from useSimpleSpellHandlers / useComplexSpellHandlers:
    // no spellSaveDc, no slotLevel — DC resolves via spellAbilities.saveDc, slot via spell.level.
    const metaCtx = { polymorphTarget: targetName, characters: [] };

    const result = await applyPolymorph(spell, metaCtx, stats, campaignName, null);

    expect(runPolymorphHandler).toHaveBeenCalledWith(
      {
        name: 'Polymorph',
        automation: { type: 'polymorph', saveDc: 15, saveType: 'WIS' },
        spell,
        spellSlotLevel: 4,
        metaCtx,
      },
      stats,
      campaignName,
      null,
    );
    expect(result).toBe(popup);
  });

  it('honors the metaCtx DC rung and refuses a fabricated DC on a corrupt row (Class A, gated item 2)', async () => {
    runPolymorphHandler.mockResolvedValue(null);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await applyPolymorph({ name: 'Polymorph', level: 7 }, { spellSaveDc: 18, slotLevel: 7 }, makePlayerStats(), campaignName, null);
    // Corrupt row: no metaCtx.spellSaveDc, no spellAbilities.saveDc — the
    // builder caches saveDc for EVERY spellcaster, so absence is corrupt-only.
    // The retired `|| 8 + (proficiency || 2)` tail FABRICATED DC 10 onto it →
    // loud refusal, ZERO dispatch. (honest disk-true level 4 — Class A #1072 —
    // never reached: the DC guard fires first.)
    await expect(applyPolymorph({ name: 'Polymorph', level: 4 }, {}, { name: casterName }, campaignName, null))
      .rejects.toThrow('spell save DC is required for polymorph');

    expect(runPolymorphHandler).toHaveBeenCalledTimes(1);
    const [first] = runPolymorphHandler.mock.calls.map(c => c[0]);
    expect(first.automation).toEqual({ type: 'polymorph', saveDc: 18, saveType: 'WIS' });
    expect(first.spellSlotLevel).toBe(7);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('refuses when neither metaCtx.slotLevel nor spell.level carries a slot (Class A #1072 — the retired `|| 4` tail)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(applyPolymorph({ name: 'Polymorph' }, {}, makePlayerStats(), campaignName, null))
      .rejects.toThrow('slot level is required for polymorph');
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('polymorphService');
    expect(runPolymorphHandler).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('returns null when the handler throws', async () => {
    runPolymorphHandler.mockRejectedValueOnce(new Error('boom'));

    const result = await applyPolymorph({ name: 'Polymorph', level: 4 }, { polymorphTarget: targetName }, makePlayerStats(), campaignName, null);

    expect(result).toBeNull();
  });
});

describe('polymorphService.confirmPolymorphTransform', () => {
  let cs;

  beforeEach(() => {
    vi.clearAllMocks();
    cs = { creatures: [makeTargetCreature(), { name: casterName, type: 'player' }] };
    getCombatContext.mockResolvedValue(cs);
    makeRuntime();
  });

  it('returns no_target and writes nothing when creature is missing from combat', async () => {
    getCombatContext.mockResolvedValue({ creatures: [{ name: casterName, type: 'player' }] });

    const result = await confirmPolymorphTransform(baseTransform);

    expect(result).toEqual({ ok: false, reason: 'no_target' });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
  });

  it('swaps form stats in place, snapshots originals, buffers beast HP as tempHp, merges unrelated fields, and persists the mutated summary', async () => {
    cs.creatures[0].conditions = ['stunned'];
    cs.creatures[0].equipment = ['scimitar'];

    const result = await confirmPolymorphTransform(baseTransform);

    expect(result).toEqual({ ok: true });
    const creature = cs.creatures[0];
    expect(creature.maxHp).toBe(22);
    expect(creature.ac).toBe(13);
    expect(creature.speed).toBe('40 ft.');
    expect(creature.beastName).toBe('Wolf');
    expect(creature.polymorphSource).toBe(casterName);
    expect(creature.polymorphBeast).toEqual({
      name: 'Wolf', index: 'wolf', size: 'Medium', hitPoints: 22, armorClass: 13, speed: '40 ft.', challengeRating: '1/4',
    });
    expect(creature.polymorphOriginal).toEqual({ maxHp: 7, ac: 15, speed: 30 });
    // Merge semantics: untouched fields carry through (no wholesale replace).
    expect(creature.currentHp).toBe(5);
    expect(creature.conditions).toEqual(['stunned']);
    expect(creature.equipment).toEqual(['scimitar']);
    // The beast HP lands as the tempHp/polymorphTempHp buffer; the mutated
    // summary is persisted by identity (same object reference).
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 22, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'polymorphTempHp', 22, campaignName);
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, campaignName);
  });

  it('applies numOr fallbacks for thin beast data and replaces speed even when undefined', async () => {
    await confirmPolymorphTransform({ ...baseTransform, beast: { name: 'Rat', hit_points: undefined, armor_class: undefined } });

    const creature = cs.creatures[0];
    expect(creature.maxHp).toBe(0);
    expect(creature.ac).toBe(10);
    // No numOr guard on speed: undefined overwrites the original value on the form.
    expect(creature.speed).toBeUndefined();
    expect(creature.polymorphOriginal).toEqual({ maxHp: 7, ac: 15, speed: 30 });
  });

  it('recast preserves the FIRST snapshot (isFirstTransform guard) — current form updates and revertPolymorph restores the TRUE original', async () => {
    // FIXED (recast-snapshot-clobber family, handoff #3): the snapshot write is
    // now guarded by the canonical animalShapesService isFirstTransform idiom.
    // The pre-fix PIN ('recast clobbers polymorphOriginal') pinned the clobber:
    // the snapshot became the intermediate WOLF form { maxHp: 22, ac: 13,
    // speed: '40 ft.' } and revert restored the wrong form, never the true
    // original.
    cs.creatures[0] = makeTargetCreature({
      maxHp: 22, ac: 13, speed: '40 ft.', beastName: 'Wolf', polymorphSource: casterName,
      polymorphOriginal: { maxHp: 7, ac: 15, speed: 30 },
    });
    const bear = { name: 'Bear', index: 'bear', size: 'Large', hit_points: 34, armor_class: 12, speed: '50 ft.', challenge_rating: '1/2' };

    await confirmPolymorphTransform({ ...baseTransform, beast: bear });

    const creature = cs.creatures[0];
    // FIRST-transform snapshot PRESERVED (exact toEqual) — never the wolf form.
    expect(creature.polymorphOriginal).toEqual({ maxHp: 7, ac: 15, speed: 30 });
    // Current form values DO update to the new beast.
    expect(creature.maxHp).toBe(34);
    expect(creature.ac).toBe(12);
    expect(creature.speed).toBe('50 ft.');
    expect(creature.beastName).toBe('Bear');
    expect(creature.polymorphBeast).toEqual({
      name: 'Bear', index: 'bear', size: 'Large', hitPoints: 34, armorClass: 12, speed: '50 ft.', challengeRating: '1/2',
    });
    // Documented recast replacement semantics UNCHANGED: the new form's full
    // HP re-anchors tempHp/polymorphTempHp; currentHp carries through.
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 34, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'polymorphTempHp', 34, campaignName);
    expect(creature.currentHp).toBe(5);

    // Revert leg: the REAL revertPolymorph (this module — the same function the
    // truePolymorph creature-form revert lane delegates to via
    // revertTruePolymorph) restores from the preserved snapshot: the TRUE
    // original, not the wolf/bear forms.
    getCombatSummary.mockReturnValue(cs);
    const changed = revertPolymorph(targetName, campaignName);
    expect(changed).toBe(true);
    expect(creature.maxHp).toBe(7);
    expect(creature.ac).toBe(15);
    expect(creature.speed).toBe(30);
    expect(creature.polymorphSource).toBeUndefined();
    expect(creature.polymorphOriginal).toBeUndefined();
    expect(creature.polymorphBeast).toBeUndefined();
    expect(creature.beastName).toBeUndefined();
  });

  it('replaces a prior polymorph for this target and preserves all other effects in order', async () => {
    const orc = { target: 'Orc', source: 'SomeoneElse', effect: 'polymorph' };
    const held = { target: targetName, source: casterName, effect: 'hold_monster' };
    makeRuntime({ targetEffects: [orc, held, { target: targetName, effect: 'polymorph', source: 'OldCaster' }] });

    await confirmPolymorphTransform(baseTransform);

    const effectsCall = setRuntimeValue.mock.calls.find(call => call[0] === 'campaign' && call[1] === 'targetEffects');
    expect(effectsCall[2]).toEqual([
      orc,
      held,
      { target: targetName, source: casterName, effect: 'polymorph', duration: 'concentration', beastName: 'Wolf' },
    ]);
    expect(effectsCall[4]).toBe(true);
  });

  it('stamps the cached spell-save DC verbatim; refuses a fabricated DC on thin stats (Class A, gated item 2 — SP-103 canonical)', async () => {
    // SP-103 canonical (shapechangeService twin): the concentration DC IS the
    // caster's spell-save DC — the cached builder value (15) rides verbatim;
    // the retired invented 8+PB+CON formula (14 = 8+4+2 via the prod ARRAY
    // abilities shape) is struck. The abilities array is irrelevant to the
    // concentration face now (no CON math exists).
    await confirmPolymorphTransform(baseTransform);
    expect(addConcentration).toHaveBeenCalledWith(cs, casterName, 'Polymorph', 15);

    // Thin stats: no spellAbilities.saveDc — the builder caches saveDc for
    // EVERY spellcaster, so absence is corrupt-only → loud refusal, ZERO stamp
    // (the retired `|| 2` + CON-0 tail fabricated 10).
    addConcentration.mockClear();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await confirmPolymorphTransform({ ...baseTransform, playerStats: { name: casterName } });
      expect(addConcentration).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('skips concentration registration when the caster is absent from combat', async () => {
    getCombatContext.mockResolvedValue({ creatures: [makeTargetCreature()] });

    const result = await confirmPolymorphTransform(baseTransform);

    expect(result).toEqual({ ok: true });
    expect(addConcentration).not.toHaveBeenCalled();
    // Form swap + summary persist still happened (helper early-return is the only skip).
    expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.any(Object), campaignName);
  });

  it('writes the owner-law finite expiration (1 hour ⇒ 600 rounds + until:rest), replacing prior polymorph entries and building fresh when the caster has none', async () => {
    // OWNER DURATION LAW (2026-11-29): the authored "Concentration, up to 1
    // hour" backstop is a FINITE count at 1 round = 6 seconds — 1 hour → 600
    // rounds — with the sweep marker DERIVED via the canonical
    // sweepClassForRounds (600 ⇒ 'rest': drains at short/long rest seams,
    // NEVER at an initiative roll). The retired Infinity sentinel is never
    // emitted. Queue mechanics live in expirationQueue.test.js; this pins the
    // entry the service writes.
    const otherTarget = { target: 'Orc', effects: [{ type: 'hex' }], expiryRounds: Infinity };
    const otherType = { target: targetName, effects: [{ type: 'bless' }], expiryRounds: 5 };
    const priorPolymorph = { target: targetName, effects: [{ type: 'polymorph' }], expiryRounds: 1 };
    makeRuntime({ pendingExpirations: [otherTarget, otherType, priorPolymorph] });

    await confirmPolymorphTransform(baseTransform);

    expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [
      otherTarget,
      otherType,
      { target: targetName, effects: [{ type: 'polymorph' }], appliedRound: 3, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
    ], campaignName);

    // Non-array runtime (caster's first polymorph): fresh list, same entry shape.
    makeRuntime({ pendingExpirations: undefined });
    await confirmPolymorphTransform(baseTransform);

    expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [
      { target: targetName, effects: [{ type: 'polymorph' }], appliedRound: 3, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
    ], campaignName);
  });

  it('logs the transformation with its exact own composition', async () => {
    await confirmPolymorphTransform(baseTransform);

    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: casterName,
      rollType: 'save-polymorph',
      targetName,
      saveDc: 0,
      saveType: 'WIS',
      success: false,
      description: "Goblin is transformed into Wolf (CR 1/4) by TestCaster's Polymorph.",
    });
  });
});

describe('polymorphService.revertPolymorph', () => {
  let cs;
  const polymorphEffect = { target: targetName, source: casterName, effect: 'polymorph', beastName: 'Wolf' };

  beforeEach(() => {
    vi.clearAllMocks();
    cs = { creatures: [makeTargetCreature({
      maxHp: 22, ac: 13, speed: '40 ft.',
      polymorphSource: casterName,
      polymorphOriginal: { maxHp: 7, ac: 15, speed: 30 },
      polymorphBeast: { name: 'Wolf' },
      beastName: 'Wolf',
    })] };
    getCombatSummary.mockReturnValue(cs);
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [polymorphEffect];
      if (key === targetName && subKey === 'polymorphTempHp') return 22;
      if (key === targetName && subKey === 'tempHp') return 22;
      if (key === casterName && subKey === 'pendingExpirations') return [{ target: targetName, effects: [{ type: 'polymorph' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' }];
      return undefined;
    });
  });

  it('restores original stats, clears polymorph fields, and persists by identity', () => {
    const changed = revertPolymorph(targetName, campaignName);

    const creature = cs.creatures[0];
    expect(changed).toBe(true);
    expect(creature.maxHp).toBe(7);
    expect(creature.ac).toBe(15);
    expect(creature.speed).toBe(30);
    expect(creature.polymorphSource).toBeUndefined();
    expect(creature.polymorphOriginal).toBeUndefined();
    expect(creature.polymorphBeast).toBeUndefined();
    expect(creature.beastName).toBeUndefined();
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, campaignName);
  });

  it('removes only this target\'s polymorph effect from the campaign', () => {
    const orc = { target: 'Orc', source: 'SomeoneElse', effect: 'polymorph' };
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [orc, polymorphEffect];
      return undefined;
    });

    revertPolymorph(targetName, campaignName);

    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [orc], campaignName, true);
  });

  it('subtracts the polymorph buffer from stored temp HP, keeping the remainder and flooring at zero', () => {
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'polymorphTempHp') return 22;
      if (key === targetName && subKey === 'tempHp') return 30;
      return undefined;
    });

    revertPolymorph(targetName, campaignName);

    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 8, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'polymorphTempHp', 0, campaignName);

    // Buffer larger than the stored temp HP floors at 0 — never negative.
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'polymorphTempHp') return 22;
      if (key === targetName && subKey === 'tempHp') return 10;
      return undefined;
    });

    revertPolymorph(targetName, campaignName);

    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 0, campaignName);
  });

  it('falls back to tracked currentHp for temp HP when no buffer exists, and writes NOTHING to temp HP when neither is tracked', () => {
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'currentHitPoints') return 5;
      return undefined;
    });

    revertPolymorph(targetName, campaignName);

    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 5, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'polymorphTempHp', 0, campaignName);

    // No buffer AND no tracked current HP → the second revert adds no further
    // temp-HP writes at all (the pair above stays the only ones on record).
    getRuntimeValue.mockImplementation(() => undefined);

    revertPolymorph(targetName, campaignName);

    const tempWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'tempHp' || c[1] === 'polymorphTempHp');
    expect(tempWrites).toHaveLength(2);
  });

  it('removes the polymorph expiration from the caster, preserving other types', () => {
    const bless = { target: targetName, effects: [{ type: 'bless' }], expiryRounds: 5 };
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === casterName && subKey === 'pendingExpirations') return [{ target: targetName, effects: [{ type: 'polymorph' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' }, bless];
      return undefined;
    });

    revertPolymorph(targetName, campaignName);

    expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [bless], campaignName);
  });

  it('recovers the caster from targetEffects when the creature marker is gone', () => {
    cs.creatures[0] = makeTargetCreature();
    const otherEffect = { target: targetName, source: casterName, effect: 'polymorph', beastName: 'Wolf' };
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [otherEffect];
      if (key === casterName && subKey === 'pendingExpirations') return [{ target: targetName, effects: [{ type: 'polymorph' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' }];
      return undefined;
    });

    const changed = revertPolymorph(targetName, campaignName);

    expect(changed).toBe(false);
    // Emptied bucket is DELETED outright (drain-to-evict producer law), not
    // persisted as an [] ghost.
    expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
    // Caster recovered from the effect, so its expiration is still cleaned.
    expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [], campaignName);
  });

  it('missing or partial polymorphOriginal snapshot NEVER wipes current stats — every restore is undefined-guarded', () => {
    // Partial snapshot (no speed): maxHp/ac restore, the beast speed is KEPT.
    cs.creatures[0] = makeTargetCreature({
      maxHp: 22, ac: 13, speed: '40 ft.', polymorphSource: casterName, polymorphOriginal: { maxHp: 7, ac: 15 },
    });

    revertPolymorph(targetName, campaignName);

    expect(cs.creatures[0].maxHp).toBe(7);
    expect(cs.creatures[0].ac).toBe(15);
    expect(cs.creatures[0].speed).toBe('40 ft.');

    // No snapshot at all: current stats kept, never undefined.
    cs.creatures[0] = makeTargetCreature({ maxHp: 22, ac: 13, speed: '40 ft.', polymorphSource: casterName });

    const changed = revertPolymorph(targetName, campaignName);

    expect(changed).toBe(true);
    expect(cs.creatures[0].maxHp).toBe(22);
    expect(cs.creatures[0].ac).toBe(13);
    expect(cs.creatures[0].speed).toBe('40 ft.');
  });

  it('is an idempotent no-op for an unpolymorphed target — the reversion log stays SILENT (gated on changed)', () => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue({ creatures: [makeTargetCreature()] });
    getRuntimeValue.mockImplementation(() => undefined);

    const changed = revertPolymorph(targetName, campaignName);

    expect(changed).toBe(false);
    expect(storage.set).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // FLIPPED same-change (owner ruling Q14 2026-12-19): the former pin
    // ('log still fires') pinned the UNCONDITIONAL reversion log — a false
    // "Goblin reverts to their normal form." row for a creature that was
    // never transformed. The honest-copy law (shapechangeService twin) gates
    // the claim on `changed`; the no-op face emits no claim.
    expect(addEntry).not.toHaveBeenCalled();
  });
});
