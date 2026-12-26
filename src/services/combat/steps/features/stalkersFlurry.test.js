// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * Feature-decision lane: steps/features/stalkersFlurry.js — the ranger Gloom
 * Stalker lv11 (2024) attack_rider post-hit decision on an armed
 * weapon_attack_hit: rider-shape filter (every single-clause deviation bails
 * with zero reads), the target gates (null cs / null target / nameless target
 * → { data }, zero side effects, target gate ahead of the round gate), the
 * once-per-round gate (exact checkOncePerTurnWithSkip args; refusal passes
 * { data } through; oncePerTurn:false never consults it), the modal-pause
 * contract (result carries ONLY `modal`, no `data`, so the triggering hit's
 * damage waits at the resume seam — CLA-326), the resolved-option lanes (Mass
 * Fear exact resolveMassFear payload incl. the secondary-target effectTarget
 * byte-swap; Sudden Strike pendingSuddenStrike arm ± pendingSuddenStrikeTarget),
 * the bogus-choice honest latch, and the exact sideEffects tail (canonical
 * markOncePerTurn delegation + clearSkipFlag + five modal-state null clears;
 * the unarmed face skips the stamp only).
 *
 * Lane map (cited, not re-pinned here):
 *  - Pipeline wiring of stalkersFlurryPostDamage → attackRollDamageSteps.test.js
 *    #1039 (structural cite). The featureModules consumer
 *    (attackRollPostDamage.js buildFeatureRidersStep) reads condition/handler
 *    only — the module's `name` is never consumed, so no name pin lives here.
 *  - Rider-filter exclusion of this feature by eldritchStrikes →
 *    eldritchStrikes.test.js; THIS file owns the feature's OWN decision lane.
 *  - Rider dispatch → attackRiderHandler.test.js · Mass Fear internals →
 *    massFearHandler.test.js (here only the exact call bytes) · modal UI →
 *    modals/shared/AttackRiderModal.test.jsx · resume seam →
 *    useAttackDamageResolution.stalkersFlurryResume.test.js +
 *    CharActionModals.stalkersFlurry-resume.test.jsx · pendingSuddenStrike
 *    consumer → attackRollPostDamage lane · pending keys cleared →
 *    attackRollHousekeeping · oncePerTurn helper internals (object-stamp shape,
 *    same-round block, next-round re-arm, skip face, clear) →
 *    oncePerTurn.test.js.
 *
 * Trim pass 2026-12-24: dropped the step-name pin (name never consumed), the
 * null-playerStats TypeError pin (incidental crash on an input the pipeline
 * never produces; the sibling eldritchStrikes lane omits it), and the
 * real-helper object-stamp round-trip (fully redundant with oncePerTurn.test.js,
 * which owns every face the round-trip asserted); consolidated the condition /
 * rider-filter / target-gate it.each tables into single-pass tests per the
 * sibling house style; extracted the shared sideEffects tail into one helper.
 * All 4 mocked modules are imported by stalkersFlurry.js — no dead mocks.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks (exactly the 4 modules stalkersFlurry.js imports) ─────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../automation/common/oncePerTurn.js', () => ({
  checkOncePerTurnWithSkip: vi.fn(),
  clearSkipFlag: vi.fn(),
  markOncePerTurn: vi.fn(),
}));

vi.mock('../../../automation/handlers/combat/massFearHandler.js', () => ({
  resolveMassFear: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { stalkersFlurry } from './stalkersFlurry.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { checkOncePerTurnWithSkip, clearSkipFlag, markOncePerTurn } from '../../../automation/common/oncePerTurn.js';
import { resolveMassFear } from '../../../automation/handlers/combat/massFearHandler.js';

// ── Fixtures ─────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const PREV = { formula: '1d8+2', total: 5 };
const CS = { round: 2, activeCreatureName: 'StaleMirrorName' };
const TARGET = { name: 'Thug 1' };

const SF = {
  name: "Stalker's Flurry",
  type: 'attack_rider',
  trigger: 'weapon_attack_hit',
  oncePerTurn: true,
  chooseOne: true,
  options: [
    { name: 'Sudden Strike', effect: 'sudden_strike' },
    { name: 'Mass Fear', effect: 'mass_fear' },
  ],
};
const OPT_MF = SF.options[1];

const STATS = { name: 'FeyRanger', automation: { passives: [SF] } };

// Key bytes derived by the source from sf.name (space→underscore).
const KEY_USED = "_Stalker's_Flurry_usedRound";
const KEY_SKIP = "_Stalker's_Flurry_skippedRound";
const KEY_OPT = "_Stalker's_Flurry_option";

// The lane's sideEffects tail: the five modal-state null clears. The latch
// stamp is delegated to markOncePerTurn (the canonical object writer) and
// pinned separately as LATCH_STAMP_ARGS.
const ARMED_SIDE_BYTES = [
  ['FeyRanger', KEY_OPT, null, CAMPAIGN],
  ['FeyRanger', 'stalkersFlurryChosenTarget', null, CAMPAIGN],
  ['FeyRanger', 'stalkersFlurrySecondaryTargets', null, CAMPAIGN],
  ['FeyRanger', 'stalkersFlurryPrimaryTarget', null, CAMPAIGN],
  ['FeyRanger', 'stalkersFlurryOptions', null, CAMPAIGN],
];

// FT-082: the latch stamp is the canonical markOncePerTurn object write with
// the HOLDER's stats — never the cs.activeCreatureName mirror, never a
// bare-number write.
const LATCH_STAMP_ARGS = ["Stalker's Flurry", KEY_USED];

function makeCtx(passives = [SF]) {
  return {
    playerStats: { ...STATS, automation: { passives } },
    campaignName: CAMPAIGN,
    attack: { name: 'Longbow', damageType: 'Piercing' },
    setAttackRiderModal: vi.fn(),
  };
}

// Campaign/character-faithful store stub: reads on the wrong campaign lane
// return a loud decoy so a wrong-campaign read fails assertions (#1019/#1021).
function stubStore(map = {}) {
  getRuntimeValue.mockImplementation((character, key, campaign) => {
    if (campaign && campaign !== CAMPAIGN) return { name: 'DECOY-WRONG-CAMPAIGN' };
    return map[`${character}.${key}`] ?? null;
  });
}

// The shared sideEffects tail contract: canonical latch stamp (holder-scoped,
// FT-082) + skip-flag clear + the exact write sequence. `stamped: false` is
// the unarmed face (oncePerTurn:false never stamps the latch).
function expectSideEffectsTail(ctx, { stamped = true, writes = ARMED_SIDE_BYTES } = {}) {
  if (stamped) {
    expect(markOncePerTurn).toHaveBeenCalledWith(...LATCH_STAMP_ARGS, ctx.playerStats, CAMPAIGN);
  } else {
    expect(markOncePerTurn).not.toHaveBeenCalled();
  }
  expect(clearSkipFlag).toHaveBeenCalledWith(KEY_SKIP, ctx.playerStats, CAMPAIGN);
  expect(setRuntimeValue.mock.calls).toEqual(writes);
}

beforeEach(() => {
  vi.clearAllMocks();
  // Determinism re-arm: every stub re-armed even if only some tests tweak it.
  stubStore({});
  getCombatContext.mockResolvedValue(CS);
  getTargetFromAttacker.mockReturnValue(TARGET);
  checkOncePerTurnWithSkip.mockResolvedValue(null);
  resolveMassFear.mockResolvedValue(null);
});

// ── Tests ────────────────────────────────────────────────────────

describe('stalkersFlurry', () => {
  it('condition is true iff automation.passives exists — contents are not validated (the handler filter is the only content gate)', () => {
    expect(stalkersFlurry.condition({ campaignName: CAMPAIGN, playerStats: { automation: { passives: [SF] } } })).toBe(true);
    // Empty passives stays true by design: an existence check, not a content
    // check — the rider filter below rejects off-shape riders downstream.
    expect(stalkersFlurry.condition({ campaignName: CAMPAIGN, playerStats: { automation: { passives: [] } } })).toBe(true);
    expect(stalkersFlurry.condition({ campaignName: CAMPAIGN, playerStats: { automation: {} } })).toBe(false);
    expect(stalkersFlurry.condition({ campaignName: CAMPAIGN, playerStats: {} })).toBe(false);
  });

  it('off-shape passives bail with null and zero context/store/gate/modal reads — every single-clause deviation is rejected', async () => {
    // Each variant deviates from SF on exactly one predicate clause, so a
    // clause dropped from the source lets one variant match and fails here.
    const offShape = [
      { ...SF, name: 'Stalkers Flurry' }, // near-miss name
      { ...SF, type: 'passive' },         // wrong type
      { ...SF, trigger: 'melee_hit' },    // wrong trigger
      { ...SF, chooseOne: false },        // chooseOne false
      { ...SF, options: [] },             // empty options
    ];
    for (const passives of [[], offShape]) {
      const ctx = makeCtx(passives);

      expect(await stalkersFlurry.handler(ctx, PREV)).toBeNull();

      expect(getCombatContext).not.toHaveBeenCalled();
      expect(getRuntimeValue).not.toHaveBeenCalled();
      expect(checkOncePerTurnWithSkip).not.toHaveBeenCalled();
      expect(ctx.setAttackRiderModal).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(resolveMassFear).not.toHaveBeenCalled();
    }
  });

  it('target gates pass { data } through with zero side effects — null cs short-circuits before the target lookup; a nameless target still refuses (t?.name shape)', async () => {
    // Null combat context: no target lookup at all.
    getCombatContext.mockResolvedValue(null);
    const ctxNoCs = makeCtx();
    expect(await stalkersFlurry.handler(ctxNoCs, PREV)).toEqual({ data: PREV });
    expect(getTargetFromAttacker).not.toHaveBeenCalled();

    // Context present but target unresolvable, then nameless: consulted, refused.
    getCombatContext.mockResolvedValue(CS);
    getTargetFromAttacker.mockReturnValue(null);
    const ctxNoTarget = makeCtx();
    expect(await stalkersFlurry.handler(ctxNoTarget, PREV)).toEqual({ data: PREV });
    getTargetFromAttacker.mockReturnValue({});
    const ctxNameless = makeCtx();
    expect(await stalkersFlurry.handler(ctxNameless, PREV)).toEqual({ data: PREV });

    // Every gate pass: the target lookup is pinned, and nothing past the
    // target gate fired — gate-order reach: the round gate (#1035) sits behind.
    expect(getTargetFromAttacker).toHaveBeenCalledWith(CS, 'FeyRanger');
    expect(checkOncePerTurnWithSkip).not.toHaveBeenCalled();
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(ctxNoCs.setAttackRiderModal).not.toHaveBeenCalled();
    expect(ctxNoTarget.setAttackRiderModal).not.toHaveBeenCalled();
    expect(ctxNameless.setAttackRiderModal).not.toHaveBeenCalled();
  });

  it('once-per-turn gate refuses a second trigger in the same round — exact gate args, no modal, no store reads past the gate', async () => {
    checkOncePerTurnWithSkip.mockResolvedValue({ type: 'popup', payload: { name: "Stalker's Flurry", description: 'already used' } });
    const ctx = makeCtx();

    const result = await stalkersFlurry.handler(ctx, PREV);

    expect(checkOncePerTurnWithSkip).toHaveBeenCalledWith("Stalker's Flurry", KEY_USED, KEY_SKIP, ctx.playerStats, CAMPAIGN);
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(ctx.setAttackRiderModal).not.toHaveBeenCalled();
    expect(resolveMassFear).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(result).toEqual({ data: PREV });
  });

  it('oncePerTurn:false never consults the gate — modal offered even with a loud skip byte', async () => {
    checkOncePerTurnWithSkip.mockResolvedValue({ type: 'popup' });
    const ctx = makeCtx([{ ...SF, oncePerTurn: false }]);

    const result = await stalkersFlurry.handler(ctx, PREV);

    expect(checkOncePerTurnWithSkip).not.toHaveBeenCalled();
    expect(result.modal.props.action.oncePerTurn).toBe(false);
  });

  it('fresh armed hit, option unchosen → modal pause with exact bytes, holds data at the resume seam, writes nothing — stale option under the wrong character never resolves', async () => {
    // stale-mirror falsifier (FT-074 class): a resolved option planted under
    // the wrong character must NOT be consumed by the FeyRanger lane.
    stubStore({ [`StaleMirrorName.${KEY_OPT}`]: 'Mass Fear' });
    const ctx = makeCtx();

    const result = await stalkersFlurry.handler(ctx, PREV);

    expect(getRuntimeValue).toHaveBeenCalledWith('FeyRanger', KEY_OPT, CAMPAIGN);
    expect(checkOncePerTurnWithSkip).toHaveBeenCalledTimes(1);
    expect(ctx.setAttackRiderModal).toHaveBeenCalledWith({ action: SF, playerStats: ctx.playerStats, campaignName: CAMPAIGN, targetName: 'Thug 1' });
    // Pause contract: result carries ONLY modal — no data key until resume.
    expect(result).toEqual({
      modal: { type: 'stalkersFlurry', props: { action: SF, playerStats: ctx.playerStats, campaignName: CAMPAIGN, targetName: 'Thug 1' } },
    });
    expect(resolveMassFear).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('Mass Fear → exact resolveMassFear payload with secondary-target byte-swap, then exact latch/clear write sequence', async () => {
    // secondaryTarget ('Goblin 2') ≠ combat target ('Thug 1'): distinguishes
    // effectTarget = secondaryTarget || t.name bytes (#1022).
    stubStore({
      [`FeyRanger.${KEY_OPT}`]: 'Mass Fear',
      'FeyRanger.stalkersFlurryChosenTarget': 'Goblin 2',
    });
    const ctx = makeCtx();

    const result = await stalkersFlurry.handler(ctx, PREV);

    expect(result.data).toEqual(PREV);
    expect(result.modal).toBeUndefined();
    expect(resolveMassFear).toHaveBeenCalledTimes(1);
    expect(resolveMassFear).toHaveBeenCalledWith({
      campaignName: CAMPAIGN,
      casterName: 'FeyRanger',
      primaryTargetName: 'Goblin 2',
      option: OPT_MF,
      playerStats: ctx.playerStats,
    });
    expect(setRuntimeValue).not.toHaveBeenCalled(); // effect lives in resolveMassFear

    await result.sideEffects();

    // The lane's own context reads stop at the entry read — the sideEffects
    // round read moved inside markOncePerTurn (canonical writer, mocked here).
    expect(getCombatContext.mock.calls).toEqual([[CAMPAIGN]]);
    expectSideEffectsTail(ctx);
  });

  it.each([
    ['with chosen secondary target', 'Goblin 2', [
      ['FeyRanger', 'pendingSuddenStrike', true, CAMPAIGN],
      ['FeyRanger', 'pendingSuddenStrikeTarget', 'Goblin 2', CAMPAIGN],
    ]],
    ['without secondary target', null, [
      ['FeyRanger', 'pendingSuddenStrike', true, CAMPAIGN],
    ]],
  ])('Sudden Strike %s → arms pendingSuddenStrike for the post-damage consumer, pendingSuddenStrikeTarget written only when a secondary was chosen', async (_label, secondary, preBytes) => {
    stubStore({
      [`FeyRanger.${KEY_OPT}`]: 'Sudden Strike',
      ...(secondary ? { 'FeyRanger.stalkersFlurryChosenTarget': secondary } : {}),
    });
    const ctx = makeCtx();

    const result = await stalkersFlurry.handler(ctx, PREV);

    expect(result.data).toEqual(PREV);
    expect(result.modal).toBeUndefined();
    expect(resolveMassFear).not.toHaveBeenCalled();
    expect(setRuntimeValue.mock.calls).toEqual(preBytes);

    await result.sideEffects();

    expectSideEffectsTail(ctx, { writes: [...preBytes, ...ARMED_SIDE_BYTES] });
  });

  it('bogus chosen byte matches no option → no lane effect, but the once-per-turn latch is still consumed (honest latch)', async () => {
    stubStore({ [`FeyRanger.${KEY_OPT}`]: 'Force Cage' });
    const ctx = makeCtx();

    const result = await stalkersFlurry.handler(ctx, PREV);

    expect(resolveMassFear).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();

    await result.sideEffects();

    // honest latch: the bogus choice still consumes the once-per-turn slot —
    // via the canonical stamper, same as every resolved lane.
    expectSideEffectsTail(ctx);
  });

  it('oncePerTurn:false never stamps the latch — markOncePerTurn skipped, the clear + five null clears still run', async () => {
    stubStore({ [`FeyRanger.${KEY_OPT}`]: 'Mass Fear' });
    const ctx = makeCtx([{ ...SF, oncePerTurn: false }]);

    const result = await stalkersFlurry.handler(ctx, PREV);
    await result.sideEffects();

    expectSideEffectsTail(ctx, { stamped: false });
  });
});
