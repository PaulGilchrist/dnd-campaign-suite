// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:50:34
// #38 (owner-ordered W-BUILDS resume-wiring — the B4-8 FACET-1 DEFERRED resume
// family): the tacticalMaster / shieldBash pause subclasses now JOIN the
// pause/resume flow on the standalone damage seam (resolveAttackDamageStandalone)
// instead of stranding mid-flow. Both fire POST-proceedToDamage (the tacticalMaster
// step subscribes 'cleave:done', shieldBashRider subscribes 'damage:applied' —
// attackRollPostDamage.js), so the hit's damage has ALREADY landed at the pause;
// what the pre-fix no-op setter stranded was the DOWNSTREAM chain (the mastery
// rider / Topple confirm never opened; the post-bash steps never ran).
//
// Reachability (the B4-8 facet-1 census + the #38 re-trace):
// - tacticalMaster: the CharReactions weapon OA + the CharSpecialActions Riposte.
// - shieldBash: the CharSpells melee spell casts + the CharReactions Reactive-Spell
//   face (noSavePath stamps no OA marker).
//
// Strongest form: each face is pinned END-TO-END on the REAL pipeline engine —
// the pause routes to the wired payload (props verbatim + the lane's deps + the
// wired confirm/dismiss legs), the legs CLOSE the modal and RESUME the paused
// chain, and the downstream fixture step runs on the SAME ctx with the latch
// marker merged at the pause. A reverted routePauseState branch (the stranding
// mutant) fails the routing pins; a dropped resume leg fails the downstream pins;
// a post-resume re-route fails the close-once pins. The Topple lane pins BOTH
// save outcomes (Prone + outcome rows on failure only); the Riposte face pins
// the addition-mode claim row (the isReplaceMode branch).
// The seam mechanics mirror the hook lane's WM-003/FT-074 twins
// (useAttackDamageResolution.tacticalMaster.test.js / .shieldBashResume.test.js).
//
// Not restated here (lane map):
// - the byte-exact rollDamage tuple / minimalCtx contract → standalone.test.js
//   (the same proceedWithDamage closure — the pins here subset it per the hook
//   twins' precedent; this lane proves damage landed BEFORE the pause, once);
// - the hook-lane resume mechanics (allow-list gates, stash-instance identity,
//   latch clearing, double-resume inertness) → tacticalMaster.test.js /
//   shieldBashResume.test.js;
// - the hook-lane confirm internals (handleTacticalMasterConfirm /
//   applyToppleMastery) → useCharActionsCleave.test.js — the standalone lane
//   carries its OWN mirror (applyTacticalMasterChoice / applyToppleConfirmSave),
//   which this file pins;
// - the HOST rendering of the wired payloads (CharReactions / CharSpecialActions
//   / CharSpells resumeFamilyHost lanes) — those mock this seam.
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

// The seam's executeActionManeuvers import (B4-4b) transitively loads
// combatSuperiorityUtils → applyDamage → sleepService → automation/index, which
// reads `handle` off the combatSuperiorityHandler mock above (absent → collection
// error). The resume paths never touch spendSuperiorityDieOnConfirm, so the
// chain-root module is mocked at the boundary (the sibling repairs' twin).
vi.mock('../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js', () => ({
  spendSuperiorityDieOnConfirm: vi.fn(),
}));

// #38 — the seam's applyMasteryEffect import (weaponMasteryHandler.js) is the
// tacticalMaster confirm lane's applier: mocked as the assertion boundary AND the
// chain-root cut (the real module loads executeManeuver → applyDamage → sleepService
// → automation/index, which hits the combatSuperiorityHandler mock hole above).
const applyMasteryEffect = vi.fn(() => Promise.resolve());
vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
  applyMasteryEffect: (...args) => applyMasteryEffect(...args),
}));

// #38 — the Topple confirm lane's CON save listener (the useCharActionsCleave
// applyToppleMastery twin's boundary). Per-test outcome via mockReturnValue.
const createSaveListener = vi.fn();
vi.mock('../../services/automation/common/savePrompt.js', () => ({
  createSaveListener: (...args) => createSaveListener(...args),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 3),
  getCombatContext: (...args) => getCombatContext(...args),
}));

// The fixture pipeline on the REAL actionPipeline engine: proceedToDamage lands
// the hit's damage FIRST (the resume-family order), then the mode's pausing step
// returns the per-test pause result; the downstream consumer proves the resume
// continued the chain on the SAME ctx (the latch marker the engine merged at the
// pause reaches it). Mode-branched because the runner's first-match step lookup
// (actionPipeline.js:27) would let one family's chain shadow the other's.
vi.mock('../../services/combat/steps/index.js', async () => {
  const { createPipeline } = await vi.importActual('../../services/combat/actionPipeline.js');
  return {
    buildPipelineForAction: vi.fn(() => {
      const pipeline = createPipeline();
      const mode = globalThis.__RF_MODE__;
      pipeline.step({
        name: 'proceedToDamage',
        subscribe: 'housekeeping:do',
        emit: 'damage:applied',
        condition: () => true,
        handler: async (ctx) => {
          ctx.proceedWithDamage({ attack: ctx.attack, formula: '1d8 [slashing]', total: 5, rolls: [5], modifier: 0 });
          return { data: {} };
        },
      });
      if (mode === 'tactical') {
        pipeline.step({
          // mirrors attackRollPostDamage buildTacticalMasterStep (the real chain
          // relays damage:applied → cleave:check → cleave:done first — the relay
          // compaction is immaterial to the routing/resume subject).
          name: 'tacticalMaster',
          subscribe: 'damage:applied',
          emit: 'tactical:done',
          condition: () => true,
          handler: async () => globalThis.__RF_PAUSE__,
        });
        pipeline.step({
          name: 'masteryChain', // downstream consumer off tactical:done
          subscribe: 'tactical:done',
          emit: 'mastery:done',
          condition: () => true,
          handler: async (ctx) => {
            globalThis.__RF_DOWNSTREAM__ = ctx._tacticalMasterPending === true;
            return { data: {} };
          },
        });
      } else {
        pipeline.step({
          // mirrors buildShieldBashRiderStep (subscribe damage:applied — the
          // triggering hit's damage has already landed at this step).
          name: 'shieldBashRider',
          subscribe: 'damage:applied',
          emit: 'bash:resolved',
          condition: () => true,
          handler: async () => globalThis.__RF_PAUSE__,
        });
        pipeline.step({
          name: 'postBash', // downstream consumer off bash:resolved
          subscribe: 'bash:resolved',
          emit: 'bash:done',
          condition: () => true,
          handler: async (ctx) => {
            globalThis.__RF_DOWNSTREAM__ = ctx._bashPending === true;
            return { data: {} };
          },
        });
      }
      return pipeline;
    }),
  };
});

import { resolveAttackDamageStandalone } from './useAttackDamageResolution.js';

const CAMPAIGN = 'test-campaign';
const playerStats = {
  name: 'Thorin',
  level: 5,
  proficiency: 2,
  abilities: [
    { name: 'Strength', bonus: 3 },
  ],
  automation: { actions: [], passives: [] },
};
const attack = { name: 'Longsword', damageType: 'Slashing' };
const ctxOverrides = { targetName: 'Goblin 1' };

// The tacticalMaster step's modal props (attackRollPostDamage.js buildTactical-
// MasterStep — the byte shape the real step stamps).
const TACTICAL_PROPS = {
  attackName: 'Longsword',
  baseMastery: 'Nick',
  replaceOptions: ['Push', 'Sap', 'Slow'],
  targetName: 'Goblin 1',
  isChoiceMode: true,
  featureName: null,
};
// The shieldBash step's modal props (shieldBash.js:199-211).
const SHIELD_PROPS = {
  action: {
    name: 'Shield Bash',
    options: [
      { name: 'Push', effect: 'push', value: 5 },
      { name: 'Prone', effect: 'prone' },
    ],
  },
  playerStats,
  campaignName: CAMPAIGN,
  targetName: 'Goblin 1',
  saveDc: 15,
};

const run = async (setModalState, rollDamage) => {
  await resolveAttackDamageStandalone(attack, ctxOverrides, {
    playerStats, campaignName: CAMPAIGN, setPopupHtml: vi.fn(), rollDamage, setModalState,
  });
};

const routedPayload = (setModalState, key) =>
  setModalState.mock.calls.map(([s]) => s[key]).find(Boolean);

describe('#38 standalone seam — tacticalMaster resume pause (the weapon-OA / Riposte face)', () => {
  let setModalState;
  let rollDamage;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.__RF_MODE__ = 'tactical';
    globalThis.__RF_DOWNSTREAM__ = undefined;
    globalThis.__RF_PAUSE__ = {
      data: { _tacticalMasterPending: true },
      modal: { type: 'tacticalMaster', props: TACTICAL_PROPS },
    };
    grv.mockImplementation((creature, key) => {
      if (key === 'lastAttack') return { targetName: 'Goblin 1', attackName: 'Longsword' };
      if (key === 'activeConditions') return ['Grappled'];
      return null;
    });
    setModalState = vi.fn();
    rollDamage = vi.fn();
  });

  it('routes the post-damage pause to tacticalMasterPending with the wired faces (the hit\'s damage already landed), and onClose applies nothing + closes + resumes — the downstream consumer runs on the same ctx with the latch marker', async () => {
    await run(setModalState, rollDamage);

    // The resume-family trait: proceedToDamage is UPSTREAM — the damage landed
    // BEFORE the pause, once.
    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage.mock.calls[0][0]).toEqual(expect.objectContaining({
      name: 'Longsword', formula: '1d8 [slashing]', total: 5, rolls: [5], modifier: 0,
    }));

    const payload = routedPayload(setModalState, 'tacticalMasterPending');
    expect(payload).toBeTruthy();
    // The producer's props ride verbatim + the lane's playerStats/campaignName +
    // the wired confirm/dismiss legs (the hook twins' PendingActionModalsHost faces).
    expect(payload).toEqual(expect.objectContaining({
      ...TACTICAL_PROPS,
      playerStats,
      campaignName: CAMPAIGN,
    }));
    expect(typeof payload.onConfirm).toBe('function');
    expect(typeof payload.onClose).toBe('function');

    // The chain is PAUSED — the downstream mastery consumer has not run (the
    // stranding face the wiring closes).
    expect(globalThis.__RF_DOWNSTREAM__).toBeUndefined();

    await payload.onClose();

    // Dismiss applies NOTHING — the mastery lane is onConfirm's.
    expect(applyMasteryEffect).not.toHaveBeenCalled();
    // The modal closes once and never re-opens: route + close = exactly two
    // setModalState calls (the engine consumes the pause on completion, so the
    // post-resume routePauseState short-circuits).
    expect(setModalState).toHaveBeenCalledWith({ tacticalMasterPending: null });
    expect(setModalState).toHaveBeenCalledTimes(2);
    // The resume allow-list ('tacticalMaster') approved the pause and the chain
    // continued off tactical:done — the latch marker the engine merged at the
    // pause reached the consumer. A dropped resume leg leaves this undefined.
    expect(globalThis.__RF_DOWNSTREAM__).toBe(true);
  });

  it('onConfirm applies the chosen mastery (logs + closes + resumes) — the useCharActionsCleave confirm twin', async () => {
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'tacticalMasterPending');

    await payload.onConfirm('Push');

    // The ability_use row (the hook twin's log copy) + the mastery apply against
    // the lastAttack target.
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'ability_use',
      abilityName: 'Tactical Master',
      description: 'Thorin used Tactical Master on Longsword against Goblin 1 — changed mastery from Nick to Push',
      targetName: 'Goblin 1',
    }));
    expect(applyMasteryEffect).toHaveBeenCalledWith('Push', playerStats, CAMPAIGN, 'Goblin 1');
    expect(setModalState).toHaveBeenCalledWith({ tacticalMasterPending: null });
    expect(setModalState).toHaveBeenCalledTimes(2); // route + close, no re-open
    expect(globalThis.__RF_DOWNSTREAM__).toBe(true);
  });

  // The addition-mode face (the CharSpecialActions Riposte reachability): a
  // named featureName grant logs the ADDITION-mode claim ("applied ... in
  // addition to ..."), not the replace-mode "changed mastery from ..." row —
  // the isReplaceMode branch of applyTacticalMasterChoice's claim description.
  it('onConfirm with a named featureName (the Riposte face) logs the addition-mode claim — applied mastery in addition to the base', async () => {
    globalThis.__RF_PAUSE__ = {
      data: { _tacticalMasterPending: true },
      modal: { type: 'tacticalMaster', props: { ...TACTICAL_PROPS, featureName: 'Riposte' } },
    };
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'tacticalMasterPending');

    await payload.onConfirm('Push');

    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'ability_use',
      abilityName: 'Riposte',
      description: 'Thorin used Riposte on Longsword against Goblin 1 — applied Push mastery in addition to Nick',
      targetName: 'Goblin 1',
    }));
    expect(applyMasteryEffect).toHaveBeenCalledWith('Push', playerStats, CAMPAIGN, 'Goblin 1');
    expect(setModalState).toHaveBeenCalledWith({ tacticalMasterPending: null });
    expect(setModalState).toHaveBeenCalledTimes(2); // route + close, no re-open
    expect(globalThis.__RF_DOWNSTREAM__).toBe(true);
  });

  // Both save outcomes: the prompt row logs BEFORE the save resolves (shared),
  // Prone + the outcome rows land on FAILURE only — a success that still wrote
  // Prone is a rules-visible bug (the hook lane pins the same negative in
  // useCharActionsCleave.test.js). DC = 8 + STR 3 + prof 2 = 13; the weapon-row
  // lookup falls back to Strength (the applyToppleConfirmSave mirror).
  it.each([
    { outcome: 'failed', success: false },
    { outcome: 'succeeded', success: true },
  ])('Topple pick takes the CON save lane — $outcome save', async ({ success }) => {
    createSaveListener.mockReturnValue({ promptId: 'p1', promise: Promise.resolve({ success }) });
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'tacticalMasterPending');

    await payload.onConfirm('Topple');

    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      targetName: 'Goblin 1',
      saveType: 'CON',
      saveDc: 13,
    }));
    // The prompt row logs before the save resolves — both outcomes share it.
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'save_result',
      saveType: 'CON',
      saveDc: 13,
      success: null,
    }));
    if (!success) {
      // Failure → Prone appended to the target's conditions (the existing row
      // kept) + the outcome rows.
      expect(srv).toHaveBeenCalledWith('Goblin 1', 'activeConditions', ['Grappled', 'prone'], CAMPAIGN);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'save_result',
        rollType: 'save-topple',
        success: false,
      }));
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'ability_use',
        abilityName: 'Topple',
        description: 'Thorin used Topple on Goblin 1 — target failed CON save (DC 13, weapon Strength), fell Prone.',
      }));
    } else {
      // Success → zero condition writes + zero outcome rows (the prompt row only).
      expect(srv).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ rollType: 'save-topple' }));
      expect(addEntry).not.toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ abilityName: 'Topple' }));
    }
    // A Topple pick never flows through applyMasteryEffect (the save lane owns
    // it), the modal closes once, and the chain resumes.
    expect(applyMasteryEffect).not.toHaveBeenCalled();
    expect(setModalState).toHaveBeenCalledWith({ tacticalMasterPending: null });
    expect(setModalState).toHaveBeenCalledTimes(2);
    expect(globalThis.__RF_DOWNSTREAM__).toBe(true);
  });

  // The hoisted DC guard (PB-tail Topple-pair family, owner self-adjudication
  // 2026-12-29 — the mirror of useCharActionsCleave.test.js's corrupt-row pair):
  // a corrupt character row refuses BEFORE the mastery claim row — ZERO writes
  // (no ability_use row, no save prompt, no save_result row, no prone), the
  // WM-003 F3 refusal payload returns for the modal's refusal face, and the
  // close + resume legs stay intact (the chain never strands on a refusal).
  it('Topple pick on a corrupt character row refuses before the mastery row — zero writes, refusal payload, close + resume intact', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const corruptStats = { ...playerStats, proficiency: undefined };
      await resolveAttackDamageStandalone(attack, ctxOverrides, {
        playerStats: corruptStats, campaignName: CAMPAIGN, setPopupHtml: vi.fn(), rollDamage, setModalState,
      });
      const payload = routedPayload(setModalState, 'tacticalMasterPending');
      expect(payload).toBeTruthy();

      const result = await payload.onConfirm('Topple');

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Topple',
          refused: true,
          description: 'Topple could not be used — the weapon ability modifier or proficiency bonus is invalid. Nothing was spent.',
        },
      });
      expect(errorSpy).toHaveBeenCalled();
      // ZERO writes: no mastery claim row (the refusal precedes ANY addEntry),
      // no save prompt, no save_result row, no prone.
      expect(addEntry).not.toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(srv).not.toHaveBeenCalled();
      expect(applyMasteryEffect).not.toHaveBeenCalled();
      // The modal closes once and the chain resumes (close + resume are
      // unconditional around the confirm result).
      expect(setModalState).toHaveBeenCalledWith({ tacticalMasterPending: null });
      expect(setModalState).toHaveBeenCalledTimes(2);
      expect(globalThis.__RF_DOWNSTREAM__).toBe(true);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('onConfirm without a lastAttack target applies nothing — but still closes + resumes (the chain never strands)', async () => {
    grv.mockReturnValue(null);
    await run(setModalState, rollDamage);
    const payload = routedPayload(setModalState, 'tacticalMasterPending');

    await payload.onConfirm('Push');

    expect(applyMasteryEffect).not.toHaveBeenCalled();
    expect(setModalState).toHaveBeenCalledWith({ tacticalMasterPending: null });
    expect(setModalState).toHaveBeenCalledTimes(2);
    expect(globalThis.__RF_DOWNSTREAM__).toBe(true);
  });
});

describe('#38 standalone seam — shieldBash resume pause (the melee-cast / Reactive-Spell face)', () => {
  let setModalState;
  let rollDamage;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.__RF_MODE__ = 'shield';
    globalThis.__RF_DOWNSTREAM__ = undefined;
    globalThis.__RF_PAUSE__ = {
      data: { _bashPending: true },
      modal: { type: 'shieldBash', props: SHIELD_PROPS },
    };
    setModalState = vi.fn();
    rollDamage = vi.fn();
  });

  it('routes the post-damage pause to shieldBashModal with the wired onClose (the hit\'s damage already landed), and onClose clears + dispatches the refresh pair + resumes the paused chain', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    await run(setModalState, rollDamage);

    // The resume-family trait: proceedToDamage is UPSTREAM — the hit's damage
    // landed BEFORE the pause, once.
    expect(rollDamage).toHaveBeenCalledTimes(1);

    const payload = routedPayload(setModalState, 'shieldBashModal');
    expect(payload).toBeTruthy();
    // The step's props (action/playerStats/campaignName/targetName/saveDc — the
    // ShieldBashChoiceModal contract) ride verbatim + the wired onClose.
    expect(payload).toEqual(expect.objectContaining({
      ...SHIELD_PROPS,
      campaignName: CAMPAIGN,
    }));
    expect(typeof payload.onClose).toBe('function');

    // The chain is PAUSED — the post-bash consumer has not run.
    expect(globalThis.__RF_DOWNSTREAM__).toBeUndefined();

    await payload.onClose();

    expect(setModalState).toHaveBeenCalledWith({ shieldBashModal: null });
    // The CharActionModals hook-twin refresh pair (the modal's apply leg wrote
    // effect rows UPSTREAM — the board/summary surfaces must repaint).
    expect(dispatchSpy.mock.calls.some(([e]) => e?.type === 'target-effects-updated')).toBe(true);
    expect(dispatchSpy.mock.calls.some(([e]) => e?.type === 'combat-summary-updated')).toBe(true);
    dispatchSpy.mockRestore();
    // Route + close, and nothing after the resume — the modal never re-opens.
    expect(setModalState).toHaveBeenCalledTimes(2);
    // The resume allow-list ('shieldBashRider' + 'shieldBash') approved the pause
    // and the post-bash chain continued. A dropped resume leg leaves this undefined.
    expect(globalThis.__RF_DOWNSTREAM__).toBe(true);
  });
});