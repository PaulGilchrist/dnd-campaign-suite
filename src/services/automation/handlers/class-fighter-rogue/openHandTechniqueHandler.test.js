// @maintained-by-ai 2026-10-15
// Open Hand Technique — core lane (modal/popup dispatch, save-path prone/push,
// option lookup + null-target guards, pendingRiderChoice clear, log-error swallow).
// Owned elsewhere: addled instant option + noOpportunityAttacks→Addled producer
// delegation (openHandTechniqueHandler.addled.test.js), addCondition internals
// (conditionSaveService tests), buildResultMessage copy internals.
// conditionSaveService.js is mocked here: unmocked, the prone tests ran the
// real addCondition as accidental pass-through (console.error noise on the
// empty combat context, unpinned side-effects). Pins below assert the producer
// delegation instead. ui/utils.js stays unmocked (pure getName, zero risk).

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockImplementation(() => Promise.resolve({ creatures: [{ name: 'Goblin' }] })),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/conditionSaveService.js', () => ({
  addCondition: vi.fn(() => ({ suppressed: false })),
}));

// fixpass#1073 — Ruling #34(i) condition-immunity oracle mocked wholesale
// (#1048/#1056/#1064 idiom): this lane owns the handler's CONSULTATION of the
// Topple→Prone immunity gate, not the oracle's faces (charmImmunity.test.js
// owns those). importOriginal-spread keeps every other export real; the false
// default keeps every pre-existing pin byte-identical (those pins thread no
// roster, and the real oracle's roster-miss law is false anyway).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyOpenHandTechnique } from './openHandTechniqueHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestMonk',
    level: 5,
    proficiencyBonus: 3,
    proficiency: 3,
    abilities: [
      { name: 'Strength', bonus: 2 },
      { name: 'Wisdom', bonus: 1 },
    ],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Open Hand Technique',
    automation: {
      type: 'open_hand',
      ...automation,
    },
  };
}

// ── Tests: handle() ───────────────────────────────────────────

describe('openHandTechniqueHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('modal flow (options present)', () => {
    it('returns a modal result with correct payload when automation has options', async () => {
      const ps = makePlayerStats();
      const action = makeAction({
        options: [
          { name: 'Knock Prone', effect: 'prone', saveType: 'DEX' },
          { name: 'Push Away', effect: 'push_15ft', saveType: 'STR' },
        ],
      });

      getCombatContext.mockResolvedValue({});
      getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
      buildSaveDc.mockReturnValue(13);

      const result = await handle(action, ps, campaignName, null);

      expect(result).toEqual({
        type: 'modal',
        modalName: 'openHandTechnique',
        payload: {
          action,
          playerStats: ps,
          campaignName,
          targetName: 'Goblin',
          saveDc: 13,
        },
      });
    });

    it('sets targetName to null when no combat context or no target is available', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });

      buildSaveDc.mockReturnValue(13);

      getCombatContext.mockResolvedValue(null);
      let result = await handle(action, ps, campaignName, null);
      expect(result.payload.targetName).toBeNull();

      getCombatContext.mockResolvedValue({});
      getTargetFromAttacker.mockReturnValue(null);
      result = await handle(action, ps, campaignName, null);
      expect(result.payload.targetName).toBeNull();
    });

    it('logs NO ability_use row on either face — handle() commits nothing (#925 canon, #1017)', async () => {
      // Class-D log honesty: handle()'s modal face is routing-only (the user
      // may cancel; the commit lives in applyOpenHandTechnique) and its
      // no-options popup face commits nothing — neither may claim a use. The
      // use row is stamped on the commit face inside applyOpenHandTechnique
      // (pinned below); the no-target face writes no row (pinned below too).
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });

      getCombatContext.mockResolvedValue({});
      getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
      buildSaveDc.mockReturnValue(13);

      await handle(action, ps, campaignName, null);

      expect(addEntry).not.toHaveBeenCalled();

      vi.clearAllMocks();
      getTargetFromAttacker.mockReturnValue(null);
      buildSaveDc.mockReturnValue(13);

      await handle(action, ps, campaignName, null);

      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('popup flow (no options)', () => {
    it('returns an automation_info popup when automation has no options', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ saveType: 'CON' });

      getCombatContext.mockResolvedValue({});
      getTargetFromAttacker.mockReturnValue({ name: 'Orc' });
      buildSaveDc.mockReturnValue(16);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Open Hand Technique');
      expect(result.payload.automationType).toBe('open_hand');
      expect(result.payload.description).toContain('saving throw');
      expect(result.payload.description).toContain('DC 16');
      expect(result.payload.automation).toBe(action.automation);
      // Informational face commits nothing — no use row (#925 canon, #1017).
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('returns an automation_info popup when automation.options is null, undefined, or empty', async () => {
      const ps = makePlayerStats();
      buildSaveDc.mockReturnValue(14);

      let action = makeAction({ options: [] });
      let result = await handle(action, ps, campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('DC 14');

      action = makeAction({ options: null });
      result = await handle(action, ps, campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');

      action = makeAction({ options: undefined });
      result = await handle(action, ps, campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
    });
  });
});

// ── Tests: applyOpenHandTechnique() ────────────────────────────

describe('openHandTechniqueHandler.applyOpenHandTechnique', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('with target', () => {
    it('clears pendingRiderChoice, creates a save listener, and returns a popup', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });
      const savePromise = Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 });
      createSaveListener.mockReturnValue({ promise: savePromise });

      const result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Knock Prone', saveDc: 13,
        });

      expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'pendingRiderChoice', null, campaignName);
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'DEX',
        saveDc: 13,
      });
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      // Class-D log honesty (#925 canon, #1017): the commit face stamps the
      // use row — exact row, before the save-prompt row.
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestMonk',
        abilityName: 'Open Hand Technique',
        description: 'Open Hand Technique used against Goblin',
      });
    });

    it('applies the effect and logs failure when save fails', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });
      const savePromise = Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 });
      createSaveListener.mockReturnValue({ promise: savePromise });
      getRuntimeValue.mockReturnValue([]);

      await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Knock Prone', saveDc: 13,
        });

      const logEntry = addEntry.mock.calls.find(
        (c) => c[1]?.saveResult === 'failure',
      );
      expect(logEntry).toBeDefined();
      expect(logEntry[1]).toMatchObject({
        type: 'roll',
        name: 'Open Hand Technique',
        characterName: 'TestMonk',
        rollType: 'save-damage',
        targetName: 'Goblin',
        saveDc: 13,
        saveType: 'DEX',
        saveResult: 'failure',
        total: 8,
        rolls: [5],
        bonus: 3,
      });

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        expect.arrayContaining([
          expect.objectContaining({
            target: 'Goblin',
            source: 'Open Hand Technique',
            option: 'Knock Prone',
            effect: 'prone',
          }),
        ]),
        campaignName,
      );

      // Prone producer delegation (internals pinned in conditionSaveService suites).
      expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
        creatureName: 'Goblin',
        conditionDef: { key: 'prone', label: 'Prone' },
        dc: 13,
        ability: 'DEX',
        campaignName,
      }));
    });

    it('logs success and skips effect application when save succeeds', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });
      const savePromise = Promise.resolve({ success: true, total: 15, roll: 10, saveBonus: 5 });
      createSaveListener.mockReturnValue({ promise: savePromise });

      await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Knock Prone', saveDc: 13,
        });

      const logEntry = addEntry.mock.calls.find(
        (c) => c[1]?.saveResult === 'success',
      );
      expect(logEntry).toBeDefined();
      expect(logEntry[1]).toMatchObject({
        type: 'roll',
        saveResult: 'success',
        total: 15,
        rolls: [10],
        bonus: 5,
      });

      expect(setRuntimeValue).not.toHaveBeenCalledWith(
        'campaign', 'targetEffects', expect.any(Array), campaignName,
      );
      expect(addCondition).not.toHaveBeenCalled();
    });

    it('appends new effect to existing targetEffects array', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });
      const savePromise = Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 });
      createSaveListener.mockReturnValue({ promise: savePromise });
      const existingEffect = {
        target: 'Goblin', source: 'Other Ability', option: 'Other',
        effect: 'other', value: null, duration: 'until_start_of_next_turn',
      };
      getRuntimeValue.mockReturnValue([existingEffect]);

      await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Knock Prone', saveDc: 13,
        });

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        expect.arrayContaining([existingEffect]),
        campaignName,
      );
    });

    it('does not apply push_15ft as targetEffect', async () => {
      const ps = makePlayerStats();
      // Disk shape (fixpass#1166 S100[e] no-legacy migration): the disk Push
      // option AUTHORS saveType 'STR' — the retired `|| 'STR'` tail is gone
      // (validate-first option guard), so the fixture carries the declared
      // face like every production row.
      const action = makeAction({ options: [{ name: 'Push Far', effect: 'push_15ft', value: 30, saveType: 'STR' }] });
      const savePromise = Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 });
      createSaveListener.mockReturnValue({ promise: savePromise });
      getRuntimeValue.mockReturnValue([]);

      await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Push Far', saveDc: 13,
        });

      expect(setRuntimeValue).not.toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        expect.anything(),
        campaignName,
      );
    });

    it('returns a result message indicating success when save succeeds, failure with effect when it fails', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });
      const savePromise = Promise.resolve({ success: true, total: 15, roll: 10, saveBonus: 5 });
      createSaveListener.mockReturnValue({ promise: savePromise });

      let result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Knock Prone', saveDc: 13,
        });
      expect(result.payload.description).toContain('Success');
      expect(result.payload.description).toContain('No effect applied');

      vi.clearAllMocks();
      action.automation.options = [{ name: 'Push Away', effect: 'push_15ft', saveType: 'STR' }];
      createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 }) });
      getRuntimeValue.mockReturnValue([]);

      result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Push Away', saveDc: 13,
        });
      expect(result.payload.description).toContain('Failure');
      expect(result.payload.description).toContain('target pushed 15 ft away');
    });

    it('builds an effect description for unknown effect types using the option name', async () => {
      const ps = makePlayerStats();
      // Disk shape (fixpass#1166 S100[e] no-legacy migration): every
      // save-bearing option (the handler's contract for any non-addled effect)
      // declares saveType — the retired `|| 'STR'` tail is gone, so this
      // synthetic unknown-effect fixture carries a declared face like every
      // production row (the test's purpose — the unknown-effect description —
      // is unaffected by which ability is declared).
      const action = makeAction({ options: [{ name: 'Unique Effect', effect: 'custom_effect', saveType: 'STR' }] });
      const savePromise = Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 });
      createSaveListener.mockReturnValue({ promise: savePromise });
      getRuntimeValue.mockReturnValue([]);

      const result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Unique Effect', saveDc: 13,
        });

      expect(result.payload.description).toContain('Unique Effect');
    });
  });

  describe('without target', () => {
    // Single pin of the unconditional pendingRiderChoice clear (which also runs
    // on the with-target path, pinned above): null and undefined take the same
    // branch, so one call site covers both.
    it('returns a no-target popup, clears pendingRiderChoice, and never opens a save listener', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });

      const result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: null, selectedOptionName: 'Knock Prone', saveDc: 13,
        });
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No target selected');
      expect(result.payload.description).toContain('effect noted for manual application');
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'pendingRiderChoice', null, campaignName);
      // Class-D log honesty (#925 canon, #1017): the no-target face commits
      // nothing — no use row (the relentlessAvengerHandler mirror).
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('mismatched or missing option', () => {
    it('returns null when the option name does not match, or options array is null/empty', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] });

      let result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Nonexistent Option', saveDc: 13,
        });
      expect(result).toBeNull();

      vi.clearAllMocks();
      action.automation.options = null;
      result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Any', saveDc: 13,
        });
      expect(result).toBeNull();

      vi.clearAllMocks();
      action.automation.options = [];
      result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Any', saveDc: 13,
        });
      expect(result).toBeNull();
    });
  });

  // No-fallback law (charter Class A — fixpass#1166 S100[e]): the retired
  // `chosenOption.saveType || 'STR'` tail fabricated STR for a save-bearing
  // option whose row lost its saveType. BOTH disk rows author saveType on the
  // save-bearing options (Push 'STR' / Topple 'DEX'); Addle authors NONE
  // (book-true — no save in either ruleset) and is exempt (the disk-Addle
  // exemption control rides the addled suite's real-disk pin). A corrupt
  // save-bearing option refuses loudly — console.error + refusal row + popup,
  // ZERO writes (the guard precedes the rider-choice clear, the immunity gate,
  // the use row, and the save prompt). Mutant: restore the tail → the corrupt
  // option proceeds with a fabricated STR save → every assertion reddens.
  describe('corrupt option row (S100[e])', () => {
    it.each([
      ['push_15ft', 'push_15ft'],
      ['prone', 'prone'],
    ])('a save-bearing %s option with no saveType refuses with zero writes', async (_label, effect) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const ps = makePlayerStats();
        const action = makeAction({ options: [{ name: 'Corrupt Option', effect }] });

        const result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Corrupt Option', saveDc: 13,
        });

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Open Hand Technique',
            automationType: 'open_hand',
            description: 'Corrupt Option refused: the option row defines no saving throw. Nothing spent.',
            automation: action.automation,
          },
        });
        expect(consoleError).toHaveBeenCalledTimes(1);
        // ZERO writes: no rider-choice clear, no use row, no save prompt, no
        // condition/effect writes — only the refusal row.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(addCondition).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'open_hand_technique_refused',
          reason: 'option_saveType_missing',
        }));
      } finally {
        consoleError.mockRestore();
      }
    });
  });

  describe('auto.options fallback', () => {
    // action.automation || {} cannot distinguish a missing key from undefined,
    // so one action shape pins the fallback.
    it('uses action.options when automation.options is missing', async () => {
      const ps = makePlayerStats();
      const action = {
        name: 'Open Hand Technique',
        options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }],
      };
      const savePromise = Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 });
      createSaveListener.mockReturnValue({ promise: savePromise });
      getRuntimeValue.mockReturnValue([]);

      const result = await applyOpenHandTechnique({
          action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Knock Prone', saveDc: 13,
        });
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin', saveType: 'DEX', saveDc: 13,
      });
    });
  });

  describe('error handling', () => {
    // Tables every addEntry call site with addEntry always rejecting: each site
    // routes through its own .catch(console.error), so a rejecting log must not
    // break the automation result on any path.
    it('returns a popup result when addEntry rejects on the save, addled, and push paths', async () => {
      const ps = makePlayerStats();
      const saveFail = { success: false, total: 8, roll: 5, saveBonus: 3 };

      const cases = [
        ['save listener path', makeAction({ options: [{ name: 'Knock Prone', effect: 'prone', saveType: 'DEX' }] }), 'Knock Prone'],
        ['addled path (error-swallow only; addled behaviour owned by addled suite)', makeAction({ options: [{ name: 'Disarm', effect: 'addled', saveType: 'STR' }] }), 'Disarm'],
        ['push_15ft path (S100[e] migration: the disk Push option authors saveType)', makeAction({ options: [{ name: 'Push Far', effect: 'push_15ft', value: 30, saveType: 'STR' }] }), 'Push Far'],
      ];

      for (const [, action, selectedOptionName] of cases) {
        vi.clearAllMocks();
        createSaveListener.mockReturnValue({ promise: Promise.resolve(saveFail) });
        getRuntimeValue.mockReturnValue([]);
        addEntry.mockRejectedValue(new Error('log failure'));

        const result = await applyOpenHandTechnique({
            action, playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName, saveDc: 13,
          });
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
      }
    });
  });
});

// ── Tests: condition-immunity gate — ruling #34(i) (2024 PHB p.28) ─────
// fixpass#1073 — the 2024 GENERAL condition-immunity rule applied to this lane:
// the Topple option imposes the Prone condition, so a 2024 target immune to
// Prone AUTOMATICALLY SUCCEEDS (all-or-nothing per #34(iv): no save prompt,
// zero effect/condition writes). The #1040/#1064 idiom verbatim (the
// auto-success face: immune save_result row + honest popup); the roster rides
// the threaded `characters` (OpenHandTechniqueModal prop / flurry host confirm
// argument).
describe('openHandTechniqueHandler condition-immunity gate — ruling #34(i)', () => {
  const makeToppleAction = () => makeAction({ options: [{ name: 'Topple', effect: 'prone', saveType: 'DEX' }] });

  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations — re-pin the factory false default
    // explicitly so a prior test's mockResolvedValue(true) can never leak.
    isConditionImmune2024.mockResolvedValue(false);
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
  });

  it('a 2024 Prone-immune target AUTOMATICALLY SUCCEEDS — no prompt, no effect/condition writes, immune save_result row names the DC', async () => {
    isConditionImmune2024.mockResolvedValue(true);
    const ps = makePlayerStats();
    const roster = [{ name: 'Goblin', rules: '2024', immunities: ['Prone'] }];

    const result = await applyOpenHandTechnique({
      action: makeToppleAction(), playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Topple', saveDc: 13, characters: roster,
    });

    // The oracle is consulted for the Prone condition with the threaded roster.
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, roster, 'prone');
    // No save prompt armed, ZERO effect/condition writes (all-or-nothing, #34(iv)).
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(addCondition).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.anything(), campaignName);
    // ONE log row: the immune save_result success row — never an ability_use
    // "applied" row (the use row is the pre-gate commit-face stamp below the
    // gate; the immune face commits no effect, so it claims no use).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      name: 'Open Hand Technique',
      characterName: 'TestMonk',
      targetName: 'Goblin',
      saveDc: 13,
      saveType: 'DEX',
      success: true,
      description: 'Goblin automatically succeeds on the save against Open Hand Technique (immune to the Prone condition).',
    }));
    // The honest popup.
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toContain('immune to the Prone condition');
  });

  it('FALSIFIER: a NON-immune target on a FAILED save IS Prone\'d — the strongest form is preserved', async () => {
    isConditionImmune2024.mockResolvedValue(false);
    const ps = makePlayerStats();
    createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 }) });
    getRuntimeValue.mockReturnValue([]);

    await applyOpenHandTechnique({
      action: makeToppleAction(), playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Topple', saveDc: 13, characters: [],
    });

    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'prone');
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    // The failed save applies the prone condition (the gate did NOT fire).
    expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
      creatureName: 'Goblin',
      conditionDef: { key: 'prone', label: 'Prone' },
      dc: 13,
      ability: 'DEX',
    }));
  });

  it('roster-miss (no characters threaded) degrades honestly through the oracle — the normal save path runs, nothing fabricated either way', async () => {
    // The factory default (false) IS the oracle's roster-miss law: no roster
    // hit is NOT immune — the handler fabricates neither immunity nor
    // non-immunity, it honors the oracle.
    const ps = makePlayerStats();
    createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: true, total: 15, roll: 10, saveBonus: 5 }) });

    const result = await applyOpenHandTechnique({
      action: makeToppleAction(), playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Topple', saveDc: 13,
    });

    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, undefined, 'prone');
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(result.payload.description).toContain('Success');
  });

  it('a NON-prone option never consults the oracle — the gate is Topple-scoped (Addle/Push lanes untouched)', async () => {
    const ps = makePlayerStats();
    const roster = [{ name: 'Goblin', rules: '2024', immunities: ['Prone'] }];
    createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 }) });
    getRuntimeValue.mockReturnValue([]);

    await applyOpenHandTechnique({
      action: makeAction({ options: [{ name: 'Push', effect: 'push_15ft', saveType: 'STR' }] }),
      playerStats: ps, campaignName, targetName: 'Goblin', selectedOptionName: 'Push', saveDc: 13, characters: roster,
    });

    expect(isConditionImmune2024).not.toHaveBeenCalled();
    expect(createSaveListener).toHaveBeenCalledTimes(1);
  });
});
