// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// #819 follow-on (owner ruling 2026-12-19 BATCH 4 — standalone-lane cantrip
// picker stranding): the STANDALONE damage seam (resolveAttackDamageStandalone —
// the CharReactions Reactive-Spell lane's autoDamageRoll path) HOSTS the cantrip
// temp-HP picker pause with the hook lane's #819 shape. Pre-fix the seam ran the
// pipeline against a throwaway `{ current: null }` resumeRef and an ignored
// setModalState dep: a cantripBonuses pause rendered NO picker and the cantrip
// damage never landed (silently stranded). This file pins the seam's hosting of
// that pause — three behaviors:
//   1. routing: the picker config rides WHOLE to the lane's setModalState and
//      nothing auto-resolves past the pause;
//   2. every wired face (commit/skip/cancel) closes the picker through the
//      lane's REAL setter and resumes the paused chain so the cantrip damage
//      lands exactly once (the W4 honest-resume law — Cancel forfeits only the
//      temp HP, the damage always applies);
//   3. the no-allies path: no picker opens and the producer's direct leg
//      completes the loop (the folded damage lands).
// The per-face commit economy (who receives the temp HP, the #567 skip latch,
// the temp_hp audit row, the signed WIS fold) is producer-side and deliberately
// NOT restated here — lane map:
// - config faces + commit economy → steps/features/cantripBonuses.test.js
// - the hook twin's resume mechanics (allow-list, instance identity, latch) →
//   .cantripTempHpResume.test.js
// - the seam's ctx surface + setter forwarding + minimalCtx → .standalone.test.js
// - the CharReactions DOM host (whole-config spread) →
//   CharReactions.cantripPickerHost.test.jsx
// Reachability: the pause is reachable ONLY from the CharReactions Reactive-Spell
// lane — War Caster (reaction_spell) offers level-0 cantrips, and the ONLY
// shipped damage_bonus+options+tempHpExpression producer is 2024 Improved
// Blessed Strikes (Cleric lv14, Potent Spellcasting chosen). CharSpells/
// CharSpecialActions are proven unreachable (no cantrip attack can reach their
// pipelines).
// The pausing step below runs the REAL cantripBonuses.handler against the seam's
// real ctx (setSecondaryTargetModal + resumeAttackPipeline wired by the fix), on
// the REAL actionPipeline engine — the pause/stash/resume chain is the subject,
// so only the module boundaries are mocked (the cantripTempHpResume shape). The
// srv/addEntry mocks are side-effect suppressors; their assertions live
// producer-side.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const grv = vi.fn();
const srv = vi.fn();
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (...args) => grv(...args),
  setRuntimeValue: (...args) => srv(...args),
}));

const getCombatContext = vi.fn();
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: (...args) => getCombatContext(...args),
}));

const evaluateAutoExpression = vi.fn();
vi.mock('../../services/combat/automation/automationService.js', () => ({
  evaluateAutoExpression: (...args) => evaluateAutoExpression(...args),
}));

const addEntry = vi.fn(() => Promise.resolve({}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: (...args) => addEntry(...args),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  executeAttackRiderManeuver: vi.fn(),
  applyManeuveringAllyGrant: vi.fn(),
}));

// B4-8 (2026-12-20) mock-completeness repair — the seam's executeActionManeuvers
// import (B4-4b spend-on-confirm) transitively loads combatSuperiorityUtils →
// applyDamage → sleepService → automation/index, which reads `handle` off the
// combatSuperiorityHandler mock above (absent → vitest collection error). The
// cantrip-picker path never touches spendSuperityDieOnConfirm (the Maneuvering
// Attack ally picker), so the chain-root module is mocked at the boundary — the
// test's existing isolation strategy (it already mocks steps/index). Pre-existing
// committed regression at HEAD, surfaced while verifying the B4-8 seam routing.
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

vi.mock('../../services/combat/steps/index.js', async () => {
  const { createPipeline } = await vi.importActual('../../services/combat/actionPipeline.js');
  const { cantripBonuses } = await vi.importActual('../../services/combat/steps/features/cantripBonuses.js');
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
          // riders — the pause-bearing values proceedWithDamage reads on resume.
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
        // The REAL producer dispatch (attackRollPostDamage.js:49-62 shape),
        // single-module: a { modal } return pauses the pipeline exactly as the
        // shipped featureRiders loop does.
        handler: async (ctx) => {
          let data = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
          const result = await cantripBonuses.handler(ctx, data);
          if (!result) return { data };
          if (result.modal) return result;
          if (result.data) data = result.data;
          return { data };
        },
      });
      pipeline.step({
        name: 'proceedToDamage',
        subscribe: 'riders:applied',
        emit: 'damage:applied',
        condition: () => true,
        handler: async (ctx) => {
          ctx.proceedWithDamage({ attack: ctx.attack, formula: ctx.formula, total: ctx.total, rolls: ctx.rolls, modifier: ctx.modifier });
          return { data: { _done: true } };
        },
      });
      return pipeline;
    }),
  };
});

import { resolveAttackDamageStandalone } from './useAttackDamageResolution.js';

const CAMPAIGN = 'test-campaign';

// The lv14 Twilight Cleric producer row (2024/classes.json:2546-2563) — the
// ONLY shipped damage_bonus+options+tempHpExpression row.
const playerStats = {
  name: 'Thorin',
  abilities: [{ name: 'Wisdom', bonus: 3 }],
  automation: {
    actions: [{
      name: 'Improved Blessed Strikes',
      type: 'damage_bonus',
      tempHpExpression: '2 * WIS modifier',
      options: ['Divine Strike', 'Potent Spellcasting'],
    }],
    passives: [],
  },
};

const attack = { name: 'Fire Bolt', damageType: 'Fire' };
const ctxOverrides = { isCantrip: true, targetName: 'Goblin 1' };

const thorin = { name: 'Thorin', type: 'player', currentHp: 20, maxHp: 26, size: 'M' };
const legolas = { name: 'Legolas', type: 'player', currentHp: 10, maxHp: 20, size: 'M' };

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('resolveAttackDamageStandalone — cantrip temp-HP picker pause (the CharReactions Reactive-Spell lane)', () => {
  let rollDamage;
  let setPopupHtml;
  // The lane's real setter — a fresh spy per test (the CharReactions lane hands
  // its React setState here; the seam routes the pause config through it).
  let setModalState;

  beforeEach(() => {
    // clearAllMocks, not resetAllMocks: the steps/index factory mock carries
    // the pipeline builder itself and would be stripped by reset.
    vi.clearAllMocks();
    rollDamage = vi.fn();
    setPopupHtml = vi.fn();
    setModalState = vi.fn();
    // The player chose "Potent Spellcasting" for Blessed Strikes.
    grv.mockImplementation((_name, key) => {
      if (key === '_Improved_Blessed_Strikes_option') return 'Potent Spellcasting';
      if (key === 'tempHp') return 0;
      return null;
    });
    evaluateAutoExpression.mockReturnValue(7);
    getCombatContext.mockResolvedValue({ creatures: [thorin, legolas] });
  });

  async function runStandalone() {
    await resolveAttackDamageStandalone(attack, ctxOverrides, {
      playerStats, campaignName: CAMPAIGN, setPopupHtml, rollDamage, setModalState,
    });
  }

  // Runs the seam until the picker opens; returns the producer config the lane
  // received (the pre-fix face: this call rendered NOTHING).
  async function openPicker() {
    await runStandalone();
    expect(setModalState).toHaveBeenCalledTimes(1);
    return setModalState.mock.calls[0][0].secondaryTargetModal;
  }

  it('pause face: the picker config rides WHOLE to the lane setModalState with every wired face — and no damage has landed yet', async () => {
    const config = await openPicker();

    // The producer config (cantripBonuses.js W4 shape) rides whole through the
    // seam's routePauseState — no sibling sees this producer→seam→lane hop, so
    // a field-stripping route reddens here.
    expect(config.title).toBe('Improved Blessed Strikes — Potent Spellcasting');
    expect(config.confirmLabel).toBe('Grant Temp HP');
    expect(config.skipLabel).toBe('Grant to self');
    expect(config.targets.map((t) => t.name)).toEqual(['Thorin', 'Legolas']);
    // The pre-fix stranding face: no picker at all. Every face is a real function
    // — cantripBonuses closeAndResume optional-chains BOTH ctx channels, so a
    // missing setter/resume channel would stall the chain SILENTLY.
    expect(typeof config.onTargetSelected).toBe('function');
    expect(typeof config.onSkip).toBe('function');
    expect(typeof config.onDismiss).toBe('function');

    // A macrotask flush: the picker waits indefinitely — no fire-and-forget
    // auto-resolve leaks the stranded damage past the pause (no-game-timers 🔴).
    await tick();
    expect(rollDamage).not.toHaveBeenCalled();
  });

  // Every wired face, end to end through the seam: each closes the picker
  // through the lane's REAL setter and resumes the paused chain so the cantrip
  // damage lands exactly once (the W4 honest-resume law — Cancel forfeits ONLY
  // the temp HP, the damage always applies; the strand is dead on every face).
  it.each([
    { face: 'commit (onTargetSelected)', fire: (config) => config.onTargetSelected('Legolas') },
    { face: 'skip (onSkip)', fire: (config) => config.onSkip() },
    { face: 'cancel (onDismiss)', fire: (config) => config.onDismiss() },
  ])('$face face closes the picker and resumes — the paused cantrip damage lands exactly once', async ({ fire }) => {
    const config = await openPicker();

    // skip/cancel are fire-and-forget at the producer (closeAndResume unawaited)
    // — the macrotask flush settles the resume chain.
    await fire(config);
    await tick();

    // The picker closes through the lane's REAL setter (ctx.setSecondaryTargetModal).
    expect(setModalState).toHaveBeenLastCalledWith({ secondaryTargetModal: null });
    // The pipeline resumed — the pause-bearing cantrip dice land exactly once
    // (the pre-fix strand: proceedWithDamage never ran).
    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage.mock.calls[0][0]).toMatchObject({
      name: 'Fire Bolt', formula: '1d8', total: 4, rolls: [4], modifier: 0,
    });
    expect(rollDamage.mock.calls[0][0].context.targetName).toBe('Goblin 1');
  });

  it('no-pause face: no allies → NO picker opens, the loop completes, and the folded cantrip damage lands', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });

    await runStandalone();

    // routePauseState no-ops on the completed run — no stray modal, no picker.
    expect(setModalState).not.toHaveBeenCalled();
    // The loop completes — the producer's signed WIS fold rides the seam's
    // proceedWithDamage to rollDamage (no short-circuit).
    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage.mock.calls[0][0].formula).toBe('1d8 + 3 [Cantrip]');
    expect(rollDamage.mock.calls[0][0].total).toBe(7);
  });
});
