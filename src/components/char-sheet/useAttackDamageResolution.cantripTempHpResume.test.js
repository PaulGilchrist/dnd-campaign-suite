// @maintained-by-ai 2026-12-19
// W4 ruling (artifact-678 rank 86) — the cantrip temp-HP picker AFFIRMATIVE-
// RESUME lane at the useAttackDamageResolution seam: the picker pauses the
// REAL pipeline at _pausedStep:'featureRiders'/_modalType:'secondaryTarget'
// BEFORE proceedToDamage, stranding the cantrip's damage. Pre-W4 the picker
// ALSO rendered unwired (confirm/Escape threw on the undefined callbacks, Skip
// was dead) — the callback wiring + commit economy is pinned producer-side in
// steps/features/cantripBonuses.test.js; this lane owns the completion: the
// resume allow-list must approve the cantrip pause shape and push the
// pause-bearing (ctx-modified) dice exactly once through
// stash.pipeline.resume(stash.ctx, resumeRef) with the SAME instances, and the
// latch must clear.
// Not restated here (lane map):
// - the picker config faces + commit economy → cantripBonuses.test.js
// - applyPauseState stash-shape matrix (secondaryTarget opens the chooser
//   only) → pausedStates.test.js (#311)
// - resume allow-list deny legs + generic post-completion inert double-resume
//   → shieldBashResume.test.js (#312)
// - stalkersFlurry/shieldBash affirmative resumes → their own files (#314/#312)
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Fake steps on the REAL actionPipeline engine: pause/stash-merge/resume chaining
// and null-on-completion are the subject, so createPipeline stays real while the
// steps/index subtree never loads (the stalkersFlurryResume mock-audit shape).
vi.mock('../../services/combat/steps/index.js', async () => {
  const { createPipeline } = await vi.importActual('../../services/combat/actionPipeline.js');
  return {
    buildPipelineForAction: vi.fn(() => {
      const pipeline = createPipeline();
      pipeline.step({
        name: 'seedDamage',
        subscribe: 'housekeeping:do',
        emit: 'celestial:applied',
        condition: () => true,
        handler: async (ctx) => {
          // Mirrors rollBaseDamage: the cantrip dice land on ctx BEFORE the
          // riders — the pause-bearing values proceedToDamage reads on resume.
          ctx.formula = '1d8';
          ctx.total = 4;
          ctx.rolls = [4];
          ctx.modifier = 0;
          return { data: {} };
        },
      });
      pipeline.step({
        name: 'featureRiders',
        subscribe: 'celestial:applied',
        emit: 'riders:applied',
        condition: () => true,
        handler: async () => {
          // Mirrors the real cantripBonuses pause: the deferred THP rides the
          // envelope data; the props carry the W4-wired picker faces
          // (the wiring itself is pinned producer-side — cantripBonuses.test.js).
          return {            data: { _cantripTempHp: 7 },
            modal: {
              type: 'secondaryTarget',
              props: {
                title: 'Improved Blessed Strikes — Potent Spellcasting',
                confirmLabel: 'Grant Temp HP',
                onTargetSelected: vi.fn(),
                onSkip: vi.fn(),
                onDismiss: vi.fn(),
              },
            },
          };
        },
      });
      pipeline.step({
        name: 'proceedToDamage',
        subscribe: 'riders:applied',
        emit: 'damage:applied',
        condition: () => true,
        handler: async (ctx) => {
          ctx.proceedWithDamage({ attack: ctx.attack, formula: ctx.formula, total: ctx.total, rolls: ctx.rolls, modifier: ctx.modifier, critLabels: {}, pipelineCtx: ctx });
          return { data: { _done: true } };
        },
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
  getCombatContext: vi.fn(() => Promise.resolve({ round: 2, creatures: [] })),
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

// Only the fields this seam actually reads survive.
const attack = { name: 'Sacred Flame', damageType: 'Fire' };

const playerStats = { name: 'Thorin' };

// Fresh deps (and fresh mocks) per call — no state crosses tests.
function makeDeps(resumeRef) {
  return {
    playerStats,
    campaignName: 'test-campaign',
    mapName: null,
    popupHtml: { hit: true, targetName: 'Goblin 1' },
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

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('useAttackDamageResolution — cantrip temp-HP picker featureRiders pause resume (W4, artifact-678 rank 86)', () => {
  beforeEach(() => {
    // clearAllMocks, not resetAllMocks: the steps/index factory mock carries
    // the pipeline builder itself and would be stripped by reset.
    vi.clearAllMocks();
  });

  it('resumes the approved cantrip temp-HP pause once, through the stash instances, landing the pause-bearing cantrip damage byte-exact and clearing the latch', async () => {
    const resumeRef = { current: null };
    const deps = makeDeps(resumeRef);
    const { resolveAttackDamage, resumeAttackPipeline } = useAttackDamageResolution(deps);

    await resolveAttackDamage(attack, { hit: true, targetName: 'Goblin 1' });

    // Pause landed carrying the exact (pausedStep, _modalType) combo the
    // approval branch gates on, with the deferred THP riding the envelope.
    expect(resumeRef.current?._pausedStep).toBe('featureRiders');
    expect(resumeRef.current?._modalType).toBe('secondaryTarget');
    expect(resumeRef.current?._cantripTempHp).toBe(7);

    // A macrotask flush: the picker waits indefinitely — no fire-and-
    // forget auto-resolve leaks the stranded damage past the pause
    // (no-game-timers 🔴).
    await tick();
    expect(deps.rollDamage).not.toHaveBeenCalled();

    const stash = resumeRef.current.pipelineStash;
    // W4 plumbing: the picker channel rides the pipeline ctx — the wired
    // picker faces (cantripBonuses.js) resume the chain from inside.
    expect(typeof stash.ctx.resumeAttackPipeline).toBe('function');

    const resumeSpy = vi.spyOn(stash.pipeline, 'resume');

    await resumeAttackPipeline();

    // Consumer contract (canon #312): exactly one resume(stash.ctx, resumeRef)
    // with the SAME instances — a rebuilt ctx would lose the pause-bearing dice.
    expect(resumeSpy).toHaveBeenCalledTimes(1);
    expect(resumeSpy).toHaveBeenCalledWith(stash.ctx, resumeRef);

    // The cantrip damage pushed exactly once, byte-exact — the pre-W4
    // stranding face (damage never applies) is dead. total:4/rolls:[4] are
    // the seed-step values the pause carried; a stale-ctx resume would land
    // different values (drift guard).
    expect(deps.rollDamage).toHaveBeenCalledTimes(1);
    expect(deps.rollDamage.mock.calls[0][0]).toEqual({
      name: 'Sacred Flame',
      formula: '1d8',
      total: 4,
      rolls: [4],
      modifier: 0,
      context: {
        damageType: 'Fire',
        targetName: 'Goblin 1',
        attackerName: 'Sacred Flame',
        critLabels: {},
        autoDamageSecondaryFormula: null,
        autoDamageSecondaryName: null,
        autoDamageSecondaryDamageType: null,
        saveDc: null,
        saveType: null,
        dcSuccess: null,
        tavernBrawlerRerolls: null,
        isOpportunityAttack: false,
        dynamicHealToken: null,
      },
    });

    // Chain completed downstream of the resume.
    expect(stash.ctx._done).toBe(true);

    // Latch consumed: pause cleared.
    expect(resumeRef.current).toBeNull();

    // Stray second resume (a duplicate face press after the commit): the
    // latch is already cleared, so the whole call short-circuits on the
    // allow-list — not even a resume ATTEMPT on the completed stash.
    await resumeAttackPipeline();

    expect(resumeSpy).toHaveBeenCalledTimes(1);
    expect(deps.rollDamage).toHaveBeenCalledTimes(1);
    expect(resumeRef.current).toBeNull();
  });
});