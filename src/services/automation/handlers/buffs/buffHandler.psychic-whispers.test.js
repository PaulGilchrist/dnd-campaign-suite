// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-276 Psychic Whispers (Soulknife lv3, 2024): multi-target telepathic
// speech with psionic energy die cost + free first use after Long Rest.
// Pins the psychic-whispers lane of buffHandler: multiTarget routing to the
// psychicWhispersTarget picker (cap = proficiency, dieSize from psionic
// expression), confirm-time cost ledger (free first use / die expenditure /
// empty-pool refusal), the corrupt psionic die refusal on both legs (A3b
// die-guard wave — validate-first on the resolver's die face), the zero-target
// spend-free no-op (owner ruling
// 2026-12-17, #466 sibling), stale-target relink, the target-cap grant slice,
// and the psychicWhispersFreeUsed long-rest latch registration. Fully mocked;
// Math.random spied only where a die roll is asserted.
// Single-target telepathic siblings (no multiTarget) route to the
// telepathicSpeech modal — that lane's pin lives in
// buffHandler.modal-delegation.test.js (PICKER_LANES); the generic
// tracked-uses lane (Psychic Veil) lives in buffHandler.psychic-veil.test.js;
// the UI modal wiring lives in useCharActionsModalHandlers.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../common/buffToggle.js', () => ({
  toggleBuff: vi.fn(() => ({ wasActive: false, isActive: true })),
  isBuffActive: vi.fn(() => false),
}));

vi.mock('../class-warlock/tempTeleportHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../class-cleric-paladin/vowOfEnmityHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/shared/abilityLookup.js', () => ({
  getAbilityModifier: vi.fn(),
}));

vi.mock('../class-druid/wildShapeCreatureBuilder.js', () => ({
  cleanupWildShape: vi.fn(),
}));

import { handle, confirmPsychicWhispers } from './buffHandler.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../encounters/combatData.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as logService from '../../../ui/logService.js';
import { LONG_REST_RESOURCES } from '../../../rules/effects/restRules-constants.js';

const campaignName = 'test-campaign';

const WHISPERS_AUTO = {
  type: 'temp_buff',
  effect: 'telepathic_speech',
  action: 'action',
  casting_time: '1 action',
  range: '35 ft',
  multiTarget: true,
  targets: 'proficiency_bonus',
  duration: 'psychic_energy_die_hours',
  resourceCost: 'psionic_energy',
  freeFirstUseAfterLongRest: true,
};

function makeWhispersAction() {
  return { name: 'Psychic Whispers', automation: { ...WHISPERS_AUTO } };
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'AasimarTest',
    level: 14,
    proficiency: 6,
    _trackedResources: { psionicEnergy: { max: 10 } },
    ...overrides,
  };
}

function stageRuntime(values = {}) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => values[key]);
}

describe('CLA-276 Psychic Whispers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false, isActive: true });
    buffToggle.isBuffActive.mockReturnValue(false);
    automationService.evaluateAutoExpression.mockReturnValue(10);
    combatData.loadCombatSummary.mockResolvedValue({
      creatures: [
        { name: 'AasimarTest', type: 'player', currentHp: 90, maxHp: 90, size: 'Medium' },
        { name: 'Ally1', type: 'player', currentHp: 20, maxHp: 20, size: 'Medium' },
        { name: 'Ally2', type: 'player', currentHp: 15, maxHp: 15, size: 'Small' },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks(); // undo Math.random spies even if an assertion fails mid-test
  });

  describe('handle (row click → picker)', () => {
    it('opens the multi-target picker modal capped at proficiency bonus', async () => {
      const result = await handle(makeWhispersAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('psychicWhispersTarget');
      expect(result.payload.maxTargets).toBe(6);
      expect(result.payload.dieSize).toBe(10);
      expect(result.payload.creatureTargets.map(t => t.name)).toEqual(['Ally1', 'Ally2']);
    });

    // No-fallback law (B5-13 family / charter Class A — A3b die-guard wave,
    // the protectiveFieldHandler corrupt-die suite template): the resolver
    // refuses a corrupt/missing energy_die_type with a non-numeric face (the
    // token survives verbatim). Pre-fix the picker embedded a fabricated d6
    // (`|| 6`) in its modal copy. Validate-first: loud refusal INSTEAD of the
    // modal, zero writes, no log row (developer guard — no W13=A row). B5-13
    // test shape (it.each corrupt faces).
    // One row per DISTINCT guard clause: non-numeric string → NaN (the token
    // face; any other non-numeric string — e.g. a legacy 'd8' — hits the same
    // Number() → NaN → !isInteger branch), missing → NaN, non-positive integer
    // (the dieSize <= 0 clause), fractional (#1006).
    it.each([
      ['the surviving token face', 'psionic_energy_die'],
      ['an undefined die', undefined],
      ['a zero die', 0],
      // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
      // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
      // isFinite (the finite-and-positive contract admitted it before).
      ['a FRACTIONAL die (1.5)', 1.5],
    ])('corrupt psionic die (%s): refuses with a popup instead of the picker — zero writes, no log row', async (_label, dieFace) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        automationService.evaluateAutoExpression.mockReturnValue(dieFace);

        const result = await handle(makeWhispersAction(), makePlayerStats(), campaignName, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Psychic Whispers',
            automationType: 'temp_buff',
            description: 'Psychic Whispers could not be used — its Psionic Energy die is invalid. Nothing was spent.',
            automation: makeWhispersAction().automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[buffHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:',
          'AasimarTest', dieFace,
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('confirmPsychicWhispers', () => {
    it('first use after Long Rest is free: buffs granted, hours = die roll, no die spent', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.72); // d10 → 8
      stageRuntime({ activeBuffs: [], psychicWhispersFreeUsed: null, psychicWhispersTargets: [], psionicEnergy: null });

      const result = await confirmPsychicWhispers(makeWhispersAction(), makePlayerStats(), campaignName, ['Ally1', 'Ally2']);

      // Class A #1151 (S67): exact-shape falsifier for the retired
      // `auto?.casting_time || '1 action'` tail — the buffAuto carries EXACTLY
      // { effect, duration }; the buff row's castingTime maps to the honest ''
      // via buffToggle (zero-consumer census).
      const casterCall = buffToggle.toggleBuff.mock.calls.find(c => c[0] === 'AasimarTest');
      expect(casterCall[1]).toBe('Psychic Whispers');
      expect(casterCall[2]).toEqual({ effect: 'telepathic_speech', duration: '8 hours' });
      expect(casterCall[3]).toBe(campaignName);
      expect(buffToggle.toggleBuff).toHaveBeenCalledWith('Ally1', 'Psychic Whispers', expect.objectContaining({ duration: '8 hours' }), campaignName);
      expect(buffToggle.toggleBuff).toHaveBeenCalledWith('Ally2', 'Psychic Whispers', expect.objectContaining({ duration: '8 hours' }), campaignName);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'psychicWhispersFreeUsed', true, campaignName);
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('AasimarTest', 'psionicEnergy', expect.anything(), campaignName);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'psychicWhispersTargets', ['Ally1', 'Ally2'], campaignName);

      expect(result.payload.description).toContain('Rolled d10: 8');
      expect(result.payload.description).toContain('Free first use after Long Rest');

      const entry = logService.addEntry.mock.calls[0][1];
      expect(entry.type).toBe('ability_use');
      expect(entry.description).toContain('Rolled d10 for 8 hours');
      expect(entry.description).toContain('Ally1, Ally2');
      expect(entry.description).toContain('no Psionic Energy Die expended');
    });

    it('second use expends 1 psionic energy die and logs the expenditure', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.25); // d10 → 3
      stageRuntime({ activeBuffs: [{ name: 'Psychic Whispers' }], psychicWhispersFreeUsed: true, psychicWhispersTargets: ['Ally1'], psionicEnergy: 7 });
      buffToggle.isBuffActive.mockImplementation((name) => name === 'Ally1');

      const result = await confirmPsychicWhispers(makeWhispersAction(), makePlayerStats(), campaignName, ['Ally2']);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'psionicEnergy', 6, campaignName);

      // Stale target dropped with the refreshed buff shape, new target linked.
      expect(buffToggle.toggleBuff).toHaveBeenCalledWith('Ally1', 'Psychic Whispers', expect.objectContaining({ effect: 'telepathic_speech', duration: '3 hours' }), campaignName);
      expect(buffToggle.toggleBuff).toHaveBeenCalledWith('Ally2', 'Psychic Whispers', expect.objectContaining({ duration: '3 hours' }), campaignName);

      expect(result.payload.description).toContain('Rolled d10: 3');
      expect(result.payload.description).toContain('Expended 1 Psionic Energy Die');
      expect(result.payload.description).toContain('Psionic Energy: 6/10');

      const entry = logService.addEntry.mock.calls[0][1];
      expect(entry.description).toContain('Expended 1 Psionic Energy Die');
      expect(entry.description).toContain('Psionic Energy: 6/10');
    });

    it('refuses with popup when pool is empty and use is not free — zero spend, zero buffs', async () => {
      stageRuntime({ activeBuffs: [], psychicWhispersFreeUsed: true, psychicWhispersTargets: [], psionicEnergy: 0 });

      const result = await confirmPsychicWhispers(makeWhispersAction(), makePlayerStats(), campaignName, ['Ally1']);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No Psionic Energy remaining');
      expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      // W13=A: the economy-exhausted refusal now leaves exactly ONE fleet
      // refusal row (logFeatureRefusal) alongside the unchanged popup — the
      // exhausted resource is the Psionic Energy pool, so the reason is the
      // existing no_psionic_energy token guardedMindHandler's psionic gate
      // carries (not the per-feature no_uses_remaining token).
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'psychic_whispers_refused',
        reason: 'no_psionic_energy',
        characterName: 'AasimarTest',
        abilityName: 'Psychic Whispers',
        description: 'Psychic Whispers refused: no Psionic Energy remaining (recharges on a Short or Long Rest). Nothing spent.',
        timestamp: expect.any(Number),
      });
    });

    // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric psionicEnergy
    // bucket coerces to NaN through Number(), and `NaN <= 0` is FALSE —
    // pre-fix a corrupt bucket sailed past the gate and the paid leg wrote
    // NaN−1 into psionicEnergy. The guard refuses BEFORE any toggleBuff: loud
    // console.error, ZERO writes, ZERO buffs, and NO W13=A refusal row (a
    // corrupt store is NOT an exhaustion row). Finiteness, not typeof.
    // One row per DISTINCT guard input class: 'abc' exercises the Number()
    // coercion that produced the original #360 bug (NaN sails past `<= 0`),
    // Infinity pins FINITENESS (isNaN(Infinity) is false — an isNaN-based guard
    // would admit it). Any other non-finite shape ({}, literal NaN) coerces to
    // NaN and hits the 'abc' branch.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when psionicEnergy is %s and the use is not free — NaN would sail past `<= 0` into the spend', async (_label, pool) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        stageRuntime({ activeBuffs: [], psychicWhispersFreeUsed: true, psychicWhispersTargets: [], psionicEnergy: pool });
        const action = makeWhispersAction();

        const result = await confirmPsychicWhispers(action, makePlayerStats(), campaignName, ['Ally1']);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Psychic Whispers',
            automationType: 'temp_buff',
            description: 'Psychic Whispers: No Psionic Energy remaining. Recharges on a Short or Long Rest.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[buffHandler] Refusing Psionic Energy spend — stored psionicEnergy is not a finite number:',
          'AasimarTest',
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // No-fallback law (B5-13 family / charter Class A — A3b die-guard wave,
    // the protectiveFieldHandler corrupt-die suite template): the resolver
    // refuses a corrupt/missing energy_die_type with a non-numeric face (the
    // token survives verbatim). Pre-fix the confirm rolled the face as-is →
    // NaN duration hours (or, via the old `|| 6`, a fabricated d6) and the
    // paid leg spent on the NaN roll. Validate-first: loud refusal, no roll,
    // no spend (neither spend face), no buffs, no stored-link write, no log
    // row, zero writes (developer guard — no W13=A row). The guard is
    // FACE-AGNOSTIC — one die-resolution site serves the free AND paid legs
    // (the die rolls the duration either way), so the paid face pins it here.
    // B5-13 test shape (it.each corrupt faces) — one row per DISTINCT guard
    // clause: non-numeric string → NaN (the token face; any other non-numeric
    // string hits the same branch), missing → NaN, non-positive integer.
    it.each([
      ['the surviving token face', 'psionic_energy_die'],
      ['an undefined die', undefined],
      ['a zero die', 0],
    ])('corrupt psionic die (%s) on confirm refuses — no roll, no spend, no buffs, no log row', async (_label, dieFace) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const randomSpy = vi.spyOn(Math, 'random');
      try {
        stageRuntime({ activeBuffs: [], psychicWhispersFreeUsed: true, psychicWhispersTargets: [], psionicEnergy: 7 });
        automationService.evaluateAutoExpression.mockReturnValue(dieFace);

        const result = await confirmPsychicWhispers(makeWhispersAction(), makePlayerStats(), campaignName, ['Ally1']);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Psychic Whispers',
            automationType: 'temp_buff',
            description: 'Psychic Whispers could not be used — its Psionic Energy die is invalid. Nothing was spent.',
            automation: makeWhispersAction().automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[buffHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:',
          'AasimarTest', dieFace,
        );
        expect(randomSpy).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('free use is exempt from the corrupt-pool guard: a free first use still grants with a corrupt bucket (the free leg never consults the pool)', async () => {
      // conditionHandler's gatedBy-leg precedent: guard only where the corrupt
      // value can reach a write — the free leg writes only the free flag.
      stageRuntime({ activeBuffs: [], psychicWhispersFreeUsed: null, psychicWhispersTargets: [], psionicEnergy: 'abc' });
      vi.spyOn(Math, 'random').mockReturnValue(0.25); // d10 → 3

      const result = await confirmPsychicWhispers(makeWhispersAction(), makePlayerStats(), campaignName, ['Ally1']);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Free first use after Long Rest');
      // The exempted free leg still runs to completion: the latch IS stamped
      // and the target IS granted — only the pool is never consulted or written.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'psychicWhispersFreeUsed', true, campaignName);
      expect(buffToggle.toggleBuff).toHaveBeenCalledWith('Ally1', 'Psychic Whispers', expect.objectContaining({ effect: 'telepathic_speech' }), campaignName);
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('AasimarTest', 'psionicEnergy', expect.anything(), campaignName);
    });

    it('caps selected targets at proficiency bonus: excess targets get no buff, stored link holds only the cap', async () => {
      stageRuntime({ activeBuffs: [], psychicWhispersFreeUsed: null, psychicWhispersTargets: [], psionicEnergy: null });
      const many = ['Ally1', 'Ally2', 'Extra1', 'Extra2', 'Extra3', 'Extra4', 'Extra5'];

      await confirmPsychicWhispers(makeWhispersAction(), makePlayerStats(), campaignName, many);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('AasimarTest', 'psychicWhispersTargets', many.slice(0, 6), campaignName);
      // The cap gates WHO is granted, not just the stored link: the 6th
      // target is linked, the 7th never sees toggleBuff.
      expect(buffToggle.toggleBuff).toHaveBeenCalledWith('Extra4', 'Psychic Whispers', expect.objectContaining({ effect: 'telepathic_speech' }), campaignName);
      expect(buffToggle.toggleBuff).not.toHaveBeenCalledWith('Extra5', 'Psychic Whispers', expect.anything(), campaignName);
    });

    // Owner ruling 2026-12-17 (#466 sibling, FT-046 slice-then-latch idiom —
    // confirmEncouragingSong / confirmBolsteringPerformance): the mutation
    // commit gates on the NON-EMPTY target slice, so a zero-target confirm
    // spends NOTHING — neither spend face (the psionicEnergy decrement OR the
    // free-use latch stamp) — grants nothing (no relink, no self-buff) and
    // revokes nothing. The confirm still logs its honest ability_use row
    // (the sibling logs unconditionally with the zero-target tail).
    // One row per distinct naive-break shape: paid/empty catches a
    // decrement-before-gate regression, free/empty catches a
    // latch-before-gate regression (the first use after the Long Rest must
    // stay free), undefined pins the `(targetNames || [])` coercion (the
    // coercion is face-independent — one face suffices).
    it.each([
      ['paid face, empty array', [], true, 7],
      ['paid face, undefined targets', undefined, true, 7],
      ['free face, empty array', [], null, null],
    ])('a confirm with %s spends nothing and grants nothing', async (_label, selected, freeFlag, pool) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.25); // d10 → 3
      stageRuntime({ activeBuffs: [], psychicWhispersFreeUsed: freeFlag, psychicWhispersTargets: [], psionicEnergy: pool });

      const result = await confirmPsychicWhispers(makeWhispersAction(), makePlayerStats(), campaignName, selected);

      // Write census: the gated commit runs ZERO setRuntimeValue calls (no
      // psionicEnergy decrement, no free-flag stamp, no targets-key write) and
      // ZERO toggleBuff calls (no self-buff grant, no stale-link revoke).
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'AasimarTest',
        abilityName: 'Psychic Whispers',
        description: 'AasimarTest activated Psychic Whispers: Rolled d10 for 3 hours — no creatures were linked (within 35 feet). No targets selected — nothing expended.',
        timestamp: expect.any(Number),
      });
      expect(result.payload.description).toBe(
        'Psychic Whispers activated: no creatures were linked for 3 hours (Rolled d10: 3). No targets selected — nothing expended.',
      );
    });
  });

  describe('long rest reset', () => {
    it('psychicWhispersFreeUsed is nulled by LONG_REST_RESOURCES', () => {
      expect(LONG_REST_RESOURCES).toContain('psychicWhispersFreeUsed');
    });
  });
});
