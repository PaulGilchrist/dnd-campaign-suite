// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * calmEmotions TRIO seam map — three hyphen-suffix lanes share calmEmotionsHandler.js:
 *
 *  - calmEmotionsHandler-eligibility.test.js — resolveCalmEmotionsEligibility /
 *        sphere math / lenient advisories + CALM_EMOTIONS_DURATION_ROUNDS pin.
 *        Zero overlap: eligibility never writes te/conditions.
 *  - calmEmotionsHandler-handle.test.js — handle() core: no-creatures popup, save
 *        prompts, concentration registration, rollback stores, popup summaries, the
 *        B5 expiration clock, and the default-leg routing that reaches
 *        applyCalmEmotionsImmunity (never registerTargetEffect). The duration CLOCK
 *        is theirs to keep — this lane deliberately does not duplicate it.
 *  - THIS LANE (effects) — the two exported appliers, reached directly by
 *        CalmEmotionsModal.jsx per-target choice routing (the modal lanes mock these
 *        appliers wholesale for routing, so their internals are honestly unit-tested
 *        here) and by handle()'s default-immunity leg:
 *
 *        applyCalmEmotionsImmunity — ONE merged per-target patch via setRuntimeObject
 *            (§39: un-awaited per-key writes to the same endpoint reorder
 *            network-side and can resurrect purged keys — per-key writes forbidden),
 *            exact 'Calm Emotions' buff shape matching the consumer removal matchers
 *            (clearExpirationEffects reads name + sourceCharacter;
 *            concentrationService.removeCalmEmotionsBuffs reads name alone),
 *            case-insensitive charmed/frightened suppression with the lowercase
 *            suppressedConditions restore latch, and the campaign te written through
 *            writeTargetEffectsBucket (real module, NOT mocked — its 4-arg spread vs
 *            registerTargetEffect's skipSync-appending 5-arg write is the deliberate
 *            lane asymmetry pinned here). te replace semantics: a rival caster's
 *            same-target calm_emotions te is OVERWRITTEN; unrelated rows survive.
 *            mode:'immunity' + duration:'concentration' are the load-bearing keys
 *            the concentrationService restore gate and break-sweep filter read.
 *        applyCalmEmotionsIndifferent — pure delegation to registerTargetEffect
 *            (effect 'indifferent', extraProps {dc}) + advisory log. The registry's
 *            write shape / dedup / skipSync internals are owned by
 *            targetEffectDefinitions.test.js describe('registerTargetEffect') — NOT
 *            re-pinned here; this lane pins only the handler's delegation arguments,
 *            the lane separation (no merged patch), and the ends-on-damage log copy.
 *
 * Consumer-owned elsewhere (do not re-test here): clearExpirationEffects.calm-emotions-end,
 * cleanupConcentrationEffects, targetEffectDefinitions, useInitiativeEffects lanes,
 * CalmEmotionsModal lanes.
 *
 * Turn-based: 'concentration' on te/buffs is a latch string cleared at
 * concentration-break/expiration seams — never a wall-clock; no timers in this
 * file (Date.now() inside the mocked logService is a benign timestamp).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

vi.mock('../../../rules/effects/expirationQueue.js', () => ({
  addExpiration: vi.fn(),
}));

// Real registry stays live (importOriginal) so the indifferent delegation runs
// end-to-end through the real registry + real writeTargetEffectsBucket into the
// mocked runtime store; only a spy is layered on to observe the handler's call.
vi.mock('../../../combat/conditions/targetEffectDefinitions.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, registerTargetEffect: vi.fn(actual.registerTargetEffect) };
});

// Full import surface of calmEmotionsHandler.js — inert for the appliers but
// mocked so the no-side-effect guards can assert they are never touched.
vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));
vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));
vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));
vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));
vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: { set: vi.fn() },
}));
vi.mock('../../../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
}));
vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(),
}));
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isDistanceInRange: vi.fn(),
}));

import {
  applyCalmEmotionsImmunity,
  applyCalmEmotionsIndifferent,
} from './calmEmotionsHandler.js';
import {
  getRuntimeValue,
  setRuntimeValue,
  setRuntimeObject,
} from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirationQueue.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import {
  storeSpellLastAttack,
  addTargetResult,
} from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';

const campaignName = 'TestCampaign';
const TARGET = 'EnemyGoblin';
const CASTER = 'TestWizard';

const CALM_BUFF = {
  name: 'Calm Emotions',
  effect: 'calm_emotions',
  conditionImmunity: ['Charmed', 'Frightened'],
  sourceCharacter: CASTER,
  duration: 'concentration',
};

function runtimeRouter(stored = {}) {
  getRuntimeValue.mockImplementation((entity, key) => {
    if (key in stored) return stored[key];
    return undefined;
  });
}

function immunityPatchCalls() {
  return setRuntimeObject.mock.calls.filter(call => call[0] === TARGET);
}

function campaignTeWrites() {
  return setRuntimeValue.mock.calls.filter(call => call[1] === 'targetEffects');
}

beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks keeps implementations: the importOriginal-wrapped
  // registerTargetEffect stays functional, addEntry stays resolved.
  getRuntimeValue.mockReturnValue(undefined);
});

describe('applyCalmEmotionsImmunity — merged per-target write (SP-020)', () => {
  it('emits ONE merged patch: exact calm_emotions buff plus survivor conditions', async () => {
    runtimeRouter({
      activeConditions: ['charmed', 'frightened', 'poisoned'],
      activeBuffs: [{ name: 'Blessing', effect: 'blessing' }],
      targetEffects: [],
    });

    await applyCalmEmotionsImmunity({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    });

    // The exact buff shape is load-bearing for the consumer removal matchers:
    // clearExpirationEffects removes by name 'Calm Emotions' + sourceCharacter,
    // concentrationService.removeCalmEmotionsBuffs matches by name alone —
    // the toEqual below pins every field both matchers read.
    const calls = immunityPatchCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toEqual({
      activeConditions: ['poisoned'],
      activeBuffs: [
        { name: 'Blessing', effect: 'blessing' },
        CALM_BUFF,
      ],
    });
  });

  it('omits activeConditions from the patch when nothing was suppressed (merge-not-replace)', async () => {
    runtimeRouter({
      activeConditions: ['poisoned', 'blinded'],
      activeBuffs: [],
      targetEffects: [],
    });

    await applyCalmEmotionsImmunity({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    });

    expect(immunityPatchCalls()[0][1]).not.toHaveProperty('activeConditions');
  });

  it('removes charmed/frightened case-insensitively; survivors keep casing, latch stores lowercase', async () => {
    runtimeRouter({
      activeConditions: ['CHARMED', 'Frightened', 'Poisoned'],
      activeBuffs: [],
      targetEffects: [],
    });

    await applyCalmEmotionsImmunity({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    });

    expect(immunityPatchCalls()[0][1].activeConditions).toEqual(['Poisoned']);
    // restoreSuppressedConditions re-adds the te's casing — lowercase by contract
    const te = campaignTeWrites()[0][2].find(
      e => e.target === TARGET && e.effect === 'calm_emotions',
    );
    expect(te.suppressedConditions).toEqual(['charmed', 'frightened']);
  });

  it('never per-key writes, delegates, arms clocks, or touches rollback', async () => {
    runtimeRouter({ activeConditions: ['charmed'], activeBuffs: [], targetEffects: [] });

    await applyCalmEmotionsImmunity({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    });

    // §39 law: the immunity state write is ONE merged patch — per-key writes to
    // the same endpoint reorder network-side and can resurrect purged keys.
    const perKey = setRuntimeValue.mock.calls.filter(
      call => call[1] === 'activeBuffs' || call[1] === 'activeConditions',
    );
    expect(perKey).toHaveLength(0);
    // Lane separation: the immunity te is a direct bucket write, never a
    // registerTargetEffect delegation (that is the indifferent applier's sink).
    expect(registerTargetEffect).not.toHaveBeenCalled();
    // Clocks/rollback/concentration are handle()-route responsibilities (pinned
    // in calmEmotionsHandler-handle.test.js) — the applier arms none of them.
    expect(addExpiration).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(storeSpellLastAttack).not.toHaveBeenCalled();
    expect(addTargetResult).not.toHaveBeenCalled();
  });
});

describe('applyCalmEmotionsImmunity — campaign targetEffects concentration latch', () => {
  it('writes the exact immunity te from an absent store as a direct 4-arg write (no skipSync)', async () => {
    // targetEffects absent = the production first-cast state (GET-absent and []
    // are the same truth for every reader).
    runtimeRouter({ activeConditions: ['charmed'], activeBuffs: [] });

    await applyCalmEmotionsImmunity({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    });

    const te = {
      target: TARGET,
      effect: 'calm_emotions',
      mode: 'immunity',
      source: CASTER,
      suppressedConditions: ['charmed'],
      dc: 13,
      duration: 'concentration',
    };
    // mode 'immunity' + duration 'concentration' are load-bearing: the
    // concentrationService restore gate and the break-sweep filter (source +
    // duration) read them. The exact 4-arg match also pins the arity:
    // registerTargetEffect's write appends skipSync=true (5-arg) — this lane
    // deliberately does not.
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [te], campaignName);
  });

  it('replaces same target+effect regardless of source; unrelated tes survive', async () => {
    const rivalCalm = {
      target: TARGET, effect: 'calm_emotions', mode: 'charmed', source: 'OldCaster',
    };
    const untouched = {
      target: 'OtherGuy', effect: 'indifferent', source: 'SomeoneElse', duration: 'concentration',
    };
    runtimeRouter({
      activeConditions: ['charmed', 'frightened'],
      activeBuffs: [],
      targetEffects: [rivalCalm, untouched],
    });

    await applyCalmEmotionsImmunity({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 15,
    });

    const effects = campaignTeWrites()[0][2];
    const calmEntries = effects.filter(e => e.target === TARGET && e.effect === 'calm_emotions');
    expect(calmEntries).toHaveLength(1);
    expect(calmEntries[0]).toEqual({
      target: TARGET,
      effect: 'calm_emotions',
      mode: 'immunity',
      source: CASTER,
      suppressedConditions: ['charmed', 'frightened'],
      dc: 15,
      duration: 'concentration',
    });
    // documented quirk: rival caster's same-target te is overwritten, not appended
    expect(effects).toHaveLength(2);
    expect(effects).toContainEqual(untouched);
  });
});

describe('applyCalmEmotionsImmunity — logging', () => {
  it.each([
    {
      name: 'logs the suppression branch with the full suppressed-condition string',
      stored: ['charmed', 'frightened'],
      condition: 'Calm Emotions (Suppressed: charmed, frightened)',
      note: "EnemyGoblin's charmed, frightened condition(s) are suppressed and immune to Charmed/Frightened.",
    },
    {
      name: 'logs the immunity-only branch when nothing was suppressed',
      stored: ['poisoned'],
      condition: 'Calm Emotions (Immune to Charmed/Frightened)',
      note: 'EnemyGoblin is immune to Charmed and Frightened.',
    },
  ])('$name', async ({ stored, condition, note }) => {
    runtimeRouter({ activeConditions: stored, activeBuffs: [], targetEffects: [] });

    await applyCalmEmotionsImmunity({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    });

    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'condition',
      action: 'applied',
      characterName: TARGET,
      condition,
      reason: 'Calm Emotions spell',
      note,
      timestamp: expect.any(Number),
    });
  });

  it('resolves even when addEntry rejects (state written before the log, .catch guard)', async () => {
    runtimeRouter({ activeConditions: ['charmed'], activeBuffs: [], targetEffects: [] });
    addEntry.mockRejectedValueOnce(new Error('log down'));

    await expect(applyCalmEmotionsImmunity({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    })).resolves.toBeUndefined();

    expect(immunityPatchCalls()).toHaveLength(1);
    expect(campaignTeWrites()).toHaveLength(1);
  });
});

describe('applyCalmEmotionsIndifferent — delegated advisory te (SP-020 B3)', () => {
  it('delegates to registerTargetEffect with the indifferent effect, caster source, and dc passthrough', async () => {
    runtimeRouter({ targetEffects: [] });

    await applyCalmEmotionsIndifferent({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    });

    expect(registerTargetEffect).toHaveBeenCalledWith(
      campaignName, TARGET, 'indifferent', CASTER, { dc: 13 },
    );
    // Lane separation: the advisory te is the ONLY write — indifferent never
    // touches the merged conditions/buffs patch (that is the immunity applier).
    // The registry's own write shape / dedup / skipSync is owned by
    // targetEffectDefinitions.test.js describe('registerTargetEffect').
    expect(setRuntimeObject).not.toHaveBeenCalled();
  });

  it('logs the advisory with the full ends-on-damage clause', async () => {
    runtimeRouter({ targetEffects: [] });

    await applyCalmEmotionsIndifferent({
      targetName: TARGET, casterName: CASTER, campaignName, dc: 13,
    });

    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'condition',
      action: 'applied',
      characterName: TARGET,
      condition: 'Indifferent (Calm Emotions)',
      reason: 'Calm Emotions spell',
      note: 'EnemyGoblin is Indifferent toward creatures it was hostile toward (GM-enforced advisory). Indifference ends if EnemyGoblin takes damage or witnesses an ally take damage; attitude returns to normal when the spell ends.',
      timestamp: expect.any(Number),
    });
  });
});
