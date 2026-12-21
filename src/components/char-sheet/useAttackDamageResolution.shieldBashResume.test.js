// @maintained-by-ai 2026-11-28
// Shield Bash RESUME lane at the useAttackDamageResolution seam. Since
// bug-sheet-attack-shield-bash-rider-drops-weapon-damage the chooser pauses
// the real pipeline at _pausedStep:'shieldBashRider' AFTER proceedToDamage —
// the triggering hit's weapon damage is already committed when the modal
// opens; this lane owns the rider bookkeeping: the approved shieldBash pause
// must resume through stash.pipeline.resume(stash.ctx, resumeRef) with the
// SAME instances and clear the latch WITHOUT re-pushing damage, the pre
// fix featureRiders+shieldBash pause shape is dead and denies, and other
// unapproved (step, modalType) combos must stay paused.
// Not restated here: pause-entry/applyPauseState matrix → pausedStates.test.js
// (#311); stalkersFlurry affirmative resume → stalkersFlurryResume.test.js;
// modal close→resume call → CharActionModals.shieldBash-resume.test.jsx;
// step-chain wiring + damage-before-rider ORDER → services/combat/steps/
// attackRollPostDamage.shieldBashRider.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Fake steps on the REAL actionPipeline engine: the pause/latch semantics
// (stash merge at modal, resume-from-emit chaining, null-on-completion) are
// the subject under test, so createPipeline stays real while the actual
// steps/index subtree never loads. The fake chain mirrors the shipped shape:
// proceedToDamage lands damage FIRST, then shieldBashRider opens the chooser.
// Mock surface = the hook's direct imports only, each with the exact names it
// imports (diceRoller is left real: pure, import-free, and never called on
// this path).
vi.mock('../../services/combat/steps/index.js', async () => {
  const { createPipeline } = await vi.importActual('../../services/combat/actionPipeline.js');
  return {
    buildPipelineForAction: vi.fn(() => {
      const pipeline = createPipeline();
      pipeline.step({
        name: 'rollBaseDamage',
        subscribe: 'housekeeping:do',
        emit: 'damage:ready',
        condition: () => true,
        handler: async () => ({ data: { formula: '1d6+1', total: 5, rolls: [4] } }),
      });
      pipeline.step({
        name: 'proceedToDamage',
        subscribe: 'damage:ready',
        emit: 'damage:applied',
        condition: () => true,
        handler: async (ctx) => {
          ctx.proceedWithDamage({ attack: ctx.attack, formula: ctx.formula, total: ctx.total, rolls: ctx.rolls, modifier: ctx.modifier, critLabels: {}, pipelineCtx: ctx });
          return { data: {} };
        },
      });
      pipeline.step({
        name: 'shieldBashRider',
        subscribe: 'damage:applied',
        emit: 'bash:resolved',
        condition: () => true,
        handler: async () => ({
          data: { formula: '1d6+1', total: 5, rolls: [4] },
          modal: { type: 'shieldBash', props: { name: 'Shield Bash', targetName: 'Zombie 1', saveDc: 15 } },
        }),
      });
      return pipeline;
    }),
  };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve({ round: 1, creatures: [] })),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(() => 0),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  executeAttackRiderManeuver: vi.fn(),
  applyManeuveringAllyGrant: vi.fn(),
}));

// B4-8 (2026-12-20) mock-completeness repair (cantripPicker template) — the seam's
// executeActionManeuvers import (B4-4b spend-on-confirm) transitively loads
// combatSuperiorityUtils → applyDamage → sleepService → automation/index, which
// reads `handle` off the combatSuperiorityHandler mock above (absent → vitest
// collection error). This test never confirms a Maneuvering Attack
// (spendSuperityDieOnConfirm), so the chain-root module is mocked at the boundary.
vi.mock('../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js', () => ({
  spendSuperityDieOnConfirm: vi.fn(),
}));

// #38 (2026-12-21) mock-completeness repair — the seam's applyMasteryEffect import
// (weaponMasteryHandler.js — the tacticalMaster confirm lane, #38 resume-wiring)
// transitively loads executeManeuver → applyDamage → sleepService → automation/index,
// which reads `handle` off the combatSuperiorityHandler mock above (absent → vitest
// collection error). These tests never apply a mastery effect, so the chain-root
// module is mocked at the boundary (the executeActionManeuvers repair's twin; the
// cunningStrikeResume weaponMasteryHandler mock is the committed template).
vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
  applyMasteryEffect: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

import useAttackDamageResolution from './useAttackDamageResolution.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const attack = {
  name: 'Shortsword',
  damage: '1d6+1',
  damageType: 'Piercing',
  weaponType: 'weapon',
  properties: ['Light'],
  type: 'Action',
};

const playerStats = {
  name: 'EvasiveFighter',
  level: 18,
  proficiency: 6,
  abilities: [{ name: 'Strength', bonus: 1 }],
  automation: { passives: [{ type: 'attack_rider', effect: 'push_or_prone', oncePerTurn: true, name: 'Shield Bash' }] },
};

// Fresh deps (and fresh mocks) per call — no state crosses tests.
function makeDeps(resumeRef) {
  return {
    playerStats,
    campaignName: 'test-campaign',
    mapName: null,
    popupHtml: { hit: true, targetName: 'Zombie 1' },
    setPopupHtml: vi.fn(),
    rollDamage: vi.fn(),
    buildCtx: null,
    buildCtxSync: null,
    setModalState: vi.fn(),
    setPendingDamage: vi.fn(),
    setTacticalMasterModal: vi.fn(),
    resumeRef,
  };
}

describe('useAttackDamageResolution — Shield Bash post-damage pause resume', () => {
  beforeEach(() => {
    // clearAllMocks, not resetAllMocks: the steps/index factory mock carries
    // the pipeline builder itself and would be stripped by reset. All test
    // fixtures are built fresh per test anyway.
    vi.clearAllMocks();
  });

  it('weapon damage commits BEFORE the chooser opens; the approved shieldBash pause resumes once through the stash instances, never re-pushes damage, and a stray second resume is inert (Apply and Skip both close through this resume)', async () => {
    const resumeRef = { current: null };
    const deps = makeDeps(resumeRef);
    const { resolveAttackDamage, resumeAttackPipeline } = useAttackDamageResolution(deps);

    await resolveAttackDamage(attack, { hit: true, targetName: 'Zombie 1' });

    // Paused at shieldBashRider with the modal open once — and unlike the
    // pre fix shape (which parked here with the hit's damage STRANDED), the
    // weapon damage already committed synchronously.
    expect(resumeRef.current?._pausedStep).toBe('shieldBashRider');
    expect(resumeRef.current?._modalType).toBe('shieldBash');
    expect(deps.setModalState).toHaveBeenCalledTimes(1);
    expect(deps.setModalState).toHaveBeenCalledWith({
      shieldBashModal: { name: 'Shield Bash', targetName: 'Zombie 1', saveDc: 15 },
    });

    // Regression pin (bug-sheet-attack-shield-bash-rider-drops-weapon-damage):
    // Done → damage lands with the chooser merely OPEN, byte-exact. total:5/
    // rolls:[4] come from the rollBaseDamage step — the pre-run ctx held
    // formula:null/total:0, so a stale/parked ctx would land different values
    // (drift guard) or none at all (the bug).
    expect(deps.rollDamage).toHaveBeenCalledTimes(1);
    expect(deps.rollDamage.mock.calls[0][0]).toEqual({
      name: 'Shortsword',
      formula: '1d6+1',
      total: 5,
      rolls: [4],
      modifier: 0,
      context: {
        damageType: 'Piercing',
        targetName: 'Zombie 1',
        attackerName: 'Shortsword',
        critLabels: {},
        autoDamageSecondaryFormula: null,
        autoDamageSecondaryName: null,
        autoDamageSecondaryDamageType: null,
        saveDc: null,
        saveType: null,
        dcSuccess: null,
        tavernBrawlerRerolls: null,
        // fix#OA-parity: else-branch minimalCtx now carries the FT-101 OA marker (false default here).
        isOpportunityAttack: false,
        // fixpass#300 (#22): dynamicHealToken joined the minimalCtx contract — null = byte-inert no-heal row.
        dynamicHealToken: null,
      },
    });

    const stash = resumeRef.current.pipelineStash;
    const resumeSpy = vi.spyOn(stash.pipeline, 'resume');

    await resumeAttackPipeline();

    // Consumer contract: exactly one resume(stash.ctx, resumeRef) with the
    // SAME instances — the rider bookkeeping continues downstream.
    expect(resumeSpy).toHaveBeenCalledTimes(1);
    expect(resumeSpy).toHaveBeenCalledWith(stash.ctx, resumeRef);

    // Damage stays at exactly ONE push — resuming the post-damage seam must
    // never re-commit the hit (the merged multi-hit flush shape is dead).
    expect(deps.rollDamage).toHaveBeenCalledTimes(1);

    // Latch cleared, modal not re-opened, and the resume seam itself writes
    // no runtime-store state (choice effects belong to the modal lane).
    expect(resumeRef.current).toBeNull();
    expect(deps.setModalState).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // Stray second resume (Skip then a duplicate modal close): the latch is
    // already cleared, so the whole call short-circuits on the allow-list —
    // not even a resume ATTEMPT on the completed stash.
    await resumeAttackPipeline();

    expect(resumeSpy).toHaveBeenCalledTimes(1);
    expect(deps.rollDamage).toHaveBeenCalledTimes(1);
    expect(deps.setModalState).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(resumeRef.current).toBeNull();
  });

  // Deny legs of the resume allow-list (source: approvedFeatureRidersPause /
  // approvedShieldBashPause / approvedCantripTempHpPause + step check).
  // Approvals are owned elsewhere; these guard the default-deny — including
  // the DEAD pre fix pause shape. The cantrip temp-HP lane was DENIED here
  // pre-W4 (the stranding itself); W4 (artifact-678 rank 86) approved its
  // featureRiders+secondaryTarget shape — the affirmative lane is pinned in
  // cantripTempHpResume.test.js.
  it.each([
    { scenario: 'a featureRiders pause at a NON-approved modalType denies (the approved cantrip shape is secondaryTarget)', _pausedStep: 'featureRiders', _modalType: 'notARealModalType' },
    { scenario: 'the pre fix featureRiders+shieldBash pause shape is dead — denies', _pausedStep: 'featureRiders', _modalType: 'shieldBash' },
    { scenario: 'approved shieldBash modalType at an unapproved _pausedStep still denies', _pausedStep: 'mysteryStep', _modalType: 'shieldBash' },
  ])('stays paused and consumes nothing — $scenario', async ({ _pausedStep, _modalType }) => {
    const stash = { pipeline: { resume: vi.fn() }, ctx: {} };
    const resumeRef = {
      current: { _pausedStep, _modalType, _modalProps: {}, pipelineStash: stash },
    };
    const deps = makeDeps(resumeRef);

    await useAttackDamageResolution(deps).resumeAttackPipeline();

    expect(stash.pipeline.resume).not.toHaveBeenCalled();
    expect(deps.rollDamage).not.toHaveBeenCalled();
    expect(deps.setModalState).not.toHaveBeenCalled();
    // Pause intact — the prompt keeps waiting indefinitely (no auto-resolve).
    expect(resumeRef.current.pipelineStash).toBe(stash);
    expect(resumeRef.current._pausedStep).toBe(_pausedStep);
  });
});
