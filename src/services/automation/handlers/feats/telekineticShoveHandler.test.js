// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// FT-094: Telekinetic Shove (2024 Telekinesis feat) — one full-chain test per
// save outcome (listener wiring, ability_use + save_result logs, the
// telekinetic_movement te mirror, popup, latch stamp), the once-per-turn latch
// refuse/re-arm pair, the corrupt-row no-fallback guards (B5-13, fixpass#1226
// distance + #1229 saveType — validate-first, loud console.error, honest popup,
// ZERO writes), and DC ability derivation from featAbilityChoices.
// NOTE: this is the only suite exercising the real resolveFeatChosenAbility
// (shared/abilityLookup.js) — all other suites mock it away. Keep the
// derivation tests here unless abilityLookup gains its own.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue({ round: 1, creatures: [] }),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
  getEffectDefinition: vi.fn(() => ({ effect: 'telekinetic_movement' })),
  registerTargetEffect: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './telekineticShoveHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as teDefs from '../../../combat/conditions/targetEffectDefinitions.js';

const LATCH_KEY = '_Telekinetic_Shove_usedRound';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestMonk',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Wisdom', bonus: 2 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Telekinetic Shove',
    automation: {
      type: 'telekinetic_shove',
      saveType: 'STR',
      pushDistance: 5,
      saveAbility: 'INT',
      ...automation,
    },
  };
}

function mockCreateSaveListener(promptId, saveResult) {
  savePrompt.createSaveListener.mockReturnValue({
    promptId,
    promise: Promise.resolve(saveResult || { success: false, promptId }),
  });
}

function refusalCalls() {
  return logService.addEntry.mock.calls
    .map(c => c[1])
    .filter(e => e && e.automationType === 'telekinetic_shove_refused');
}

// ── Tests ──────────────────────────────────────────────────────

describe('telekineticShoveHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue({ round: 1, creatures: [] });
    teDefs.getEffectDefinition.mockReturnValue({ effect: 'telekinetic_movement' });
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    savePrompt.buildSaveDc.mockReturnValue(13);
  });

  describe('failed save — the full shove chain', () => {
    // Custom pushDistance/saveType ride through EVERY surface in one run:
    // save prompt, ability_use + save_result logs, te mirror, popup.
    it('wires the save prompt, logs both rows, mirrors the te, stamps the latch, returns the failure popup', async () => {
      mockCreateSaveListener('chain-fail', { success: false, promptId: 'chain-fail' });
      const action = makeAction({ pushDistance: 10, saveType: 'CON' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      // Save prompt: resolved target + real attacker name + authored save type/DC.
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        attackerName: 'TestMonk',
        saveType: 'CON',
        saveDc: 13,
      });
      // ability_use log carries the promptId and the authored push distance.
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'TestMonk',
          abilityName: 'Telekinetic Shove',
          promptId: 'chain-fail',
          description: expect.stringContaining('10 feet'),
        }),
      );
      // save_result log records the failed save.
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'save_result',
          targetName: 'Goblin',
          success: false,
          saveType: 'CON',
        }),
      );
      // The shove's whole effect: telekinetic_movement te with the authored distance.
      expect(teDefs.registerTargetEffect).toHaveBeenCalledWith(
        campaignName, 'Goblin', 'telekinetic_movement', 'Telekinetic Shove',
        { value: 10, movedDistanceFt: 10, duration: 'instant' },
      );
      // Bonus action spent at trigger — latch stamped before the save resolves,
      // so it is spent whether the target saves or fails.
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'TestMonk', LATCH_KEY, { round: 1, activeCreature: 'TestMonk' }, campaignName);
      // Popup envelope + full failure description.
      expect(result).toEqual({
        type: 'popup',
        payload: expect.objectContaining({
          type: 'automation_info',
          name: 'Telekinetic Shove',
          targetName: 'Goblin',
          automation: action.automation,
        }),
      });
      expect(result.payload.description).toBe(
        'Goblin failed the CON saving throw (DC 13). Pushed 10 feet toward or away from you.');
    });
  });

  describe('successful save — no effect', () => {
    it('logs the successful save, writes NO te, returns the no-effect popup', async () => {
      savePrompt.buildSaveDc.mockReturnValue(17);
      mockCreateSaveListener('chain-ok', { success: true, promptId: 'chain-ok' });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'save_result',
          targetName: 'Goblin',
          success: true,
          saveType: 'STR',
        }),
      );
      expect(teDefs.registerTargetEffect).not.toHaveBeenCalled();
      expect(result.type).toBe('popup');
      expect(result.payload.targetName).toBe('Goblin');
      expect(result.payload.description).toBe(
        'Goblin succeeded on the STR saving throw (DC 17). No effect.');
    });
  });

  describe('corrupt-row guards (B5-13 no-fallback, fixpass#1226 distance + #1229 saveType)', () => {
    // The sole disk producer (2024/feats.json Telekinesis benefits[2].automation)
    // authors pushDistance: 5 and saveType: "STR", so a corrupt field is
    // corrupt-only. The shove's ENTIRE effect is the movement and the save
    // prompt cannot honestly exist without a save type — so either refusal is
    // validate-first: loud console.error + honest popup + ZERO writes (no save
    // prompt, no latch stamp, no log rows, no te mirror). The guards sit ABOVE
    // the latch, so a corrupt row never spends the bonus action.
    it.each([
      ['null push distance', { pushDistance: null }, 'push distance', null],
      ['zero push distance', { pushDistance: 0 }, 'push distance', 0],
      ['non-numeric push distance', { pushDistance: 'abc' }, 'push distance', 'abc'],
      ['missing save type', { saveType: undefined }, 'save type', undefined],
      ['empty save type', { saveType: '' }, 'save type', ''],
    ])('refuses a row authoring %s — loud, honest popup, zero writes', async (_label, corrupt, field, corruptValue) => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(makeAction(corrupt), makePlayerStats(), campaignName, null);

      expect(errorSpy).toHaveBeenCalledWith(
        `[telekineticShove] "Telekinetic Shove" automation row authors no valid ${field} — refusing to fabricate one:`,
        corruptValue);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Telekinetic Shove',
          automationType: 'telekinetic_shove',
          description: `Telekinetic Shove could not be used — its ${field} is missing or invalid. Nothing was spent.`,
          automation: expect.objectContaining({ type: 'telekinetic_shove' }),
        },
      });
      // ZERO writes: no save prompt, no latch stamp, no log rows, no te mirror.
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(teDefs.registerTargetEffect).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe('target resolution', () => {
    it('falls back to the player name when no target resolved', async () => {
      targetResolver.resolveTarget.mockResolvedValue(null);
      mockCreateSaveListener('no-target', { success: false, promptId: 'no-target' });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName,
        expect.objectContaining({ targetName: 'TestMonk', saveType: 'STR', saveDc: 13 }));
    });
  });

  describe('once-per-turn latch (FT-094 clause 1)', () => {
    it('refuses a same-round re-click with telekinetic_shove_refused log and no save prompt', async () => {
      useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
        key === LATCH_KEY ? { round: 1, activeCreature: 'TestMonk' } : null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(refusalCalls()).toHaveLength(1);
      expect(refusalCalls()[0]).toEqual({
        type: 'automation',
        characterName: 'TestMonk',
        automationType: 'telekinetic_shove_refused',
        name: 'Telekinetic Shove',
        description: 'Telekinetic Shove refused — You have already used your telekinetic shove this turn.',
        timestamp: expect.any(Number),
      });
      expect(result.payload.description).toBe(
        'Telekinetic Shove: You have already used your telekinetic shove this turn.');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('re-arms on a later round (latch.round < current round)', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ round: 2, creatures: [] });
      useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
        key === LATCH_KEY ? { round: 1, activeCreature: 'TestMonk' } : null);
      mockCreateSaveListener('latch-2', { success: false, promptId: 'latch-2' });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalled();
      expect(refusalCalls()).toHaveLength(0);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'TestMonk', LATCH_KEY, { round: 2, activeCreature: 'TestMonk' }, campaignName);
    });
  });

  describe('DC ability derivation (FT-094 clause 2)', () => {
    // The row's hardcoded saveAbility (INT) must lose to the ASI the player
    // actually chose for Telekinesis; featAbilityChoices keys are
    // "<Feat>-<featListIndex>" with an { assignment } object or a plain string.
    it.each([
      ['an ASI object assignment', { 'Telekinesis-3': { assignment: 'Wisdom' } }, 'Wisdom'],
      ['a plain-string ASI entry', { 'Telekinesis-0': 'Charisma' }, 'Charisma'],
      ['no ASI choices at all', undefined, 'INT'],
      ["only another feat's ASI entry", { 'Skill Expert-1': { assignment: 'Dexterity' } }, 'INT'],
    ])('derives the DC save ability from %s (row authors INT)', async (_label, featAbilityChoices, expectedAbility) => {
      mockCreateSaveListener('dc-prompt', { success: false, promptId: 'dc-prompt' });
      const ps = makePlayerStats({ featAbilityChoices });

      await handle(makeAction({ saveAbility: 'INT' }), ps, campaignName, null);

      expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(
        expect.objectContaining({ saveAbility: expectedAbility }), ps);
    });
  });

  describe('targetEffect mirror (FT-094 clause 3)', () => {
    it('still registers the te when the registry lacks the definition (logs error)', async () => {
      mockCreateSaveListener('te-missing', { success: false, promptId: 'te-missing' });
      teDefs.getEffectDefinition.mockReturnValue(null);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(errorSpy).toHaveBeenCalledWith(
        '[telekineticShove] Missing telekinetic_movement entry in targetEffectDefinitions registry');
      expect(teDefs.registerTargetEffect).toHaveBeenCalled();
      expect(result.type).toBe('popup');
      errorSpy.mockRestore();
    });
  });

  describe('error handling', () => {
    it('does not reject when both addEntry logs reject', async () => {
      // addEntry fires twice per shove (ability_use, then save_result) —
      // consume exactly those two with Once so the reject never leaks forward.
      mockCreateSaveListener('err-prompt', { success: false, promptId: 'err-prompt' });
      logService.addEntry.mockRejectedValueOnce(new Error('network')).mockRejectedValueOnce(new Error('network'));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(logService.addEntry).toHaveBeenCalledTimes(2);
      expect(result.type).toBe('popup');
    });

    it('proceeds with round 1 when combat context fetch yields null', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);
      mockCreateSaveListener('nocombat', { success: false, promptId: 'nocombat' });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'TestMonk', LATCH_KEY, { round: 1, activeCreature: 'TestMonk' }, campaignName);
    });
  });
});