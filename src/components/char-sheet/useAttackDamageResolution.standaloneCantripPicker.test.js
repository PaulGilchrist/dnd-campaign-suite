// @maintained-by-ai 2026-12-20
// #819 follow-on (owner ruling 2026-12-19 BATCH 4 — standalone-lane cantrip
// picker stranding): the STANDALONE damage seam (resolveAttackDamageStandalone —
// the CharReactions Reactive-Spell lane's autoDamageRoll path) now HOSTS the
// cantrip temp-HP picker pause with the hook lane's #819 shape. Pre-fix the seam
// ran the pipeline against a throwaway `{ current: null }` resumeRef and an
// ignored setModalState dep: a cantripBonuses pause rendered NO picker and the
// cantrip damage never landed (silently stranded).
// Reachability (the trace behind this lane): the pause is reachable ONLY from
// the CharReactions Reactive-Spell lane — War Caster (reaction_spell) offers
// level-0 cantrips, and the ONLY shipped damage_bonus+options+tempHpExpression
// producer is 2024 Improved Blessed Strikes (Cleric lv14, Potent Spellcasting
// option chosen). CharSpells/CharSpecialActions are proven unreachable (no
// cantrip attack can reach their pipelines) and carry no pin here.
// Lane map (not restated here):
// - the picker config faces + commit economy producer-side →
//   steps/features/cantripBonuses.test.js (W4 wiring, frozen #819 shape)
// - the hook twin's resume mechanics → .cantripTempHpResume.test.js
// - the seam's ctx surface + setter forwarding → .standalone.test.js
// - the CharReactions DOM host (whole-config spread) →
//   CharReactions.cantripPickerHost.test.jsx
// The pausing step below runs the REAL cantripBonuses.handler against the seam's
// real ctx (setSecondaryTargetModal + resumeAttackPipeline wired by the fix), on
// the REAL actionPipeline engine — the pause/stash/resume chain is the subject,
// so only the module boundaries are mocked (the cantripTempHpResume shape).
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

  it('pause face: the picker config reaches the lane setModalState with EVERY wired face — and the damage has NOT landed yet', async () => {
    const config = await openPicker();

    // The producer config (cantripBonuses.js W4 shape) rides whole.
    expect(config.title).toBe('Improved Blessed Strikes — Potent Spellcasting');
    expect(config.confirmLabel).toBe('Grant Temp HP');
    expect(config.skipLabel).toBe('Grant to self');
    expect(config.targets.map((t) => t.name)).toEqual(['Thorin', 'Legolas']);
    // The pre-fix stranding face: no picker at all. Every face is a real function.
    expect(typeof config.onTargetSelected).toBe('function');
    expect(typeof config.onSkip).toBe('function');
    expect(typeof config.onDismiss).toBe('function');

    // A macrotask flush: the picker waits indefinitely — no fire-and-forget
    // auto-resolve leaks the stranded damage past the pause (no-game-timers 🔴).
    await tick();
    expect(rollDamage).not.toHaveBeenCalled();
  });

  it('commit face: onTargetSelected grants the temp HP to the chosen target, closes the picker, and RESUMES — the cantrip damage lands', async () => {
    const config = await openPicker();

    await config.onTargetSelected('Legolas');

    // Temp HP committed to the chosen target (setTempHp → the mocked store).
    expect(srv).toHaveBeenCalledWith('Legolas', 'tempHp', 7, CAMPAIGN);
    expect(addEntry).toHaveBeenCalledTimes(1);
    // #7 family conversion (owner ruling 2026-12-20 W-LOGFAMILY): the grant
    // rides the dedicated temp_hp row class — canonical stamps.
    expect(addEntry.mock.calls[0][1]).toEqual(expect.objectContaining({
      type: 'temp_hp', sourceName: 'Potent Spellcasting',
      targetName: 'Legolas', amount: 7,
      description: 'Legolas gains 7 temporary hit points from Potent Spellcasting.',
    }));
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

  it('cancel face: onDismiss is the zero-write Cancel — no temp HP, no audit row — but the picker closes and the pipeline RESUMES (the damage still applies)', async () => {
    const config = await openPicker();

    config.onDismiss();
    await tick();

    expect(srv).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setModalState).toHaveBeenLastCalledWith({ secondaryTargetModal: null });
    // Cancel forfeits ONLY the temp HP — the cantrip damage always applies
    // (the W4 ruling's honest-resume law): the strand is dead on every face.
    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage.mock.calls[0][0]).toMatchObject({
      name: 'Fire Bolt', formula: '1d8', total: 4, rolls: [4],
    });
  });

  it('skip face: onSkip self-commits under the producer latch, closes, and resumes', async () => {
    const config = await openPicker();

    config.onSkip();
    config.onSkip(); // #567 latch: the second same-tick skip is refused.
    await tick();

    expect(srv).toHaveBeenCalledTimes(1);
    expect(srv).toHaveBeenCalledWith('Thorin', 'tempHp', 7, CAMPAIGN);
    expect(setModalState).toHaveBeenLastCalledWith({ secondaryTargetModal: null });
    expect(rollDamage).toHaveBeenCalledTimes(1);
  });

  it('no-pause face unchanged: no allies → the direct self-write path — the WIS fold lands and NO picker opens', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });

    await runStandalone();

    expect(setModalState).not.toHaveBeenCalled();
    // The producer's no-picker leg: tempHp = max(existing, thp) on the caster.
    expect(srv).toHaveBeenCalledWith('Thorin', 'tempHp', 7, CAMPAIGN);
    // The loop completes — the WIS fold rides the formula (no short-circuit).
    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage.mock.calls[0][0].formula).toBe('1d8 + 3 [Cantrip]');
    expect(rollDamage.mock.calls[0][0].total).toBe(7);
  });
});
