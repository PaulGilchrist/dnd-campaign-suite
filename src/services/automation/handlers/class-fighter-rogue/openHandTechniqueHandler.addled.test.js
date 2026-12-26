// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Open Hand Technique — addled lane only.
// Owns: instant addled option (no save listener, popup copy, store write, log
// roll) and the noOpportunityAttacks → Addled condition producer contract.
// Ledger #25 (owner DECIDED, wave B): the 5e Addle additionally grants the
// REGISTERED no_reactions te alongside the OA rider row — the 2014 book text
// ("It can't take reactions until the end of your next turn") was dormant
// behind the OA-only denial; the 2024 lane ("can't make Opportunity Attacks")
// stays byte-identical.
// Owned elsewhere: pendingRiderChoice clearing + null-target popup (sibling
// openHandTechniqueHandler.test.js), riderCannotOpportunityAttack consumption
// (conditionEffects tests), registry internals (targetEffectDefinitions.test.js),
// modal copy display (OpenHandTechniqueModal.test.jsx).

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
  addCondition: vi.fn(),
}));

vi.mock('../../../../services/ui/utils.js', () => ({
  default: {
    getName: (fullName) => fullName || 'Unknown',
  },
}));

// ── Imports ────────────────────────────────────────────────────

import { applyOpenHandTechnique } from './openHandTechniqueHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { createSaveListener } from '../../../automation/common/savePrompt.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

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

// Runtime router for the save-path: targetEffects store, character roster for
// findOpenHandTargetStats, per-creature condition reads.
function routeRuntimeValues(characters = [{ name: 'Goblin', computedStats: { saveModifiers: [] } }]) {
  getRuntimeValue.mockImplementation((scope, key, campaign) => {
    if (scope === 'campaign' && key === 'targetEffects') return [];
    if (scope === 'characters' && key === 'characters' && campaign === campaignName) return characters;
    return undefined;
  });
}

// ── Tests: addled option (instant, skip the save) ─────────────────────

describe('openHandTechniqueHandler.addled effect', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Ledger #25 flip: the old pin asserted the DORMANT 5e behavior (OA rider
  // row only + 2024 copy) for stats without a rules field — under the
  // canonical rulesFactory.js:27 default those stats resolve to the 5e face,
  // which now grants the registered no_reactions te alongside the rider row.
  // Both faces of that default ride here: an explicit '5e' and a falsy rules
  // field (the canonical default) must produce the identical 5e commit.
  it.each([
    ['explicit rules "5e"', '5e'],
    ['falsy rules field (canonical 5e default)', undefined],
  ])('commits the 5e addled face instantly (%s) — no save listener, OA rider row PLUS the registered no_reactions row, 2014 book copy, roll log row', async (_label, rules) => {
    const action = makeAction({
      options: [{ name: 'Disarm', effect: 'addled', saveType: 'STR' }],
    });
    getRuntimeValue.mockReturnValue([]);

    const result = await applyOpenHandTechnique({
        action, playerStats: makePlayerStats({ rules }), campaignName, targetName: 'Goblin', selectedOptionName: 'Disarm', saveDc: 13,
      });

    expect(createSaveListener).not.toHaveBeenCalled();
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe("Disarm — Goblin can't take reactions until the end of TestMonk's next turn.");
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
      {
        target: 'Goblin',
        source: 'Open Hand Technique',
        option: 'Disarm',
        effect: 'addled',
        value: null,
        duration: 'until_start_of_next_turn',
        noOpportunityAttacks: false,
        saveType: 'STR',
        condition: null,
      },
      {
        target: 'Goblin',
        source: 'Open Hand Technique',
        option: 'Disarm',
        effect: 'no_reactions',
        value: null,
        duration: 'until_end_of_next_turn',
        noOpportunityAttacks: false,
        saveType: null,
        condition: null,
      },
    ], campaignName);

    // Class-D log honesty: the addled commit face stamps the save-damage roll
    // row carrying the 2014 book copy (no saveResult/total — no save was rolled).
    const logEntry = addEntry.mock.calls.find(
      (c) => c[1]?.type === 'roll' && c[1]?.targetName === 'Goblin',
    );
    expect(logEntry).toBeDefined();
    expect(logEntry[1]).toMatchObject({
      type: 'roll',
      name: 'Open Hand Technique',
      characterName: 'TestMonk',
      rollType: 'save-damage',
      targetName: 'Goblin',
      saveDc: 13,
      description: "Open Hand Technique — Disarm: Goblin can't take reactions until the end of TestMonk's next turn.",
    });
  });

  // 2024 lane invariant (ledger #25: "the 2024 row is exact — do not change
  // it"): byte-identical single rider row + 2024 book copy, NO no_reactions row.
  it('keeps the 2024 addled lane byte-identical — OA rider row only, 2024 book copy', async () => {
    const action = makeAction({
      options: [{ name: 'Disarm', effect: 'addled', saveType: 'STR' }],
    });
    getRuntimeValue.mockReturnValue([]);

    const result = await applyOpenHandTechnique({
        action, playerStats: makePlayerStats({ rules: '2024' }), campaignName, targetName: 'Goblin', selectedOptionName: 'Disarm', saveDc: 13,
      });

    expect(createSaveListener).not.toHaveBeenCalled();
    expect(result.payload.description).toBe('Disarm — Goblin cannot make Opportunity Attacks until the start of its next turn.');
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
      {
        target: 'Goblin',
        source: 'Open Hand Technique',
        option: 'Disarm',
        effect: 'addled',
        value: null,
        duration: 'until_start_of_next_turn',
        noOpportunityAttacks: false,
        saveType: 'STR',
        condition: null,
      },
    ], campaignName);
  });

  // Strongest producer pin — the verbatim disk Addle option shape
  // (public/data/classes.json: noOpportunityAttacks:true, saveless per the
  // book) on the 5e ruleset: rider row carrying the flag + Addled condition +
  // the registered no_reactions row, all three.
  it('real-disk Addle option on 5e — rider row, Addled condition, AND no_reactions row', async () => {
    const action = makeAction({
      options: [{ name: 'Addle', effect: 'addled', noOpportunityAttacks: true }],
    });
    routeRuntimeValues();

    await applyOpenHandTechnique({
        action, playerStats: makePlayerStats({ rules: '5e' }), campaignName, targetName: 'Goblin', selectedOptionName: 'Addle', saveDc: 13,
      });

    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
      {
        target: 'Goblin',
        source: 'Open Hand Technique',
        option: 'Addle',
        effect: 'addled',
        value: null,
        duration: 'until_start_of_next_turn',
        noOpportunityAttacks: true,
        saveType: null,
        condition: null,
      },
      {
        target: 'Goblin',
        source: 'Open Hand Technique',
        option: 'Addle',
        effect: 'no_reactions',
        value: null,
        duration: 'until_end_of_next_turn',
        noOpportunityAttacks: false,
        saveType: null,
        condition: null,
      },
    ], campaignName);

    // fixpass#1216 S134: the Addled condition's meta ability is the explicit
    // app-mechanics constant ADDLED_META_SAVE_ABILITY ('STR') — pinned at the
    // consumer boundary on the healthy disk face (the retired `|| 'STR'`
    // laundering tail's output, now authored; the book carries no save for
    // Addle — see the constant's ruling-record comment in the handler).
    expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
      creatureName: 'Goblin',
      conditionDef: { key: 'addled', label: 'Addled' },
      ability: 'STR',
      campaignName,
    }));
  });
});

// ── Tests: noOpportunityAttacks flag → Addled condition (save path) ──

describe('openHandTechniqueHandler.noOpportunityAttacks effect', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('writes the noOpportunityAttacks targetEffect and applies the Addled condition when the save fails', async () => {
    const action = makeAction({
      options: [{ name: 'Disarm', effect: 'disarm', noOpportunityAttacks: true, saveType: 'STR' }],
    });
    createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 }) });
    routeRuntimeValues();

    await applyOpenHandTechnique({
        action, playerStats: makePlayerStats(), campaignName, targetName: 'Goblin', selectedOptionName: 'Disarm', saveDc: 13,
      });

    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
      {
        target: 'Goblin',
        source: 'Open Hand Technique',
        option: 'Disarm',
        effect: 'disarm',
        value: null,
        duration: 'until_start_of_next_turn',
        noOpportunityAttacks: true,
        saveType: 'STR',
        condition: null,
      },
    ], campaignName);

    // The save face delegates the Addled condition with the option's proven
    // save ability (S134: never a laundered fallback). Wiring fields are the
    // sibling suite's objectContaining idiom — this lane owns the producer
    // decision (which condition, which ability, which DC), not addCondition's
    // argument plumbing.
    expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
      creatureName: 'Goblin',
      conditionDef: { key: 'addled', label: 'Addled' },
      dc: 13,
      ability: 'STR',
      campaignName,
    }));
  });

  it('does not apply any condition when noOpportunityAttacks is false — the rider row is still written', async () => {
    const action = makeAction({
      options: [{ name: 'Disarm', effect: 'disarm', noOpportunityAttacks: false, saveType: 'DEX' }],
    });
    createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 8, roll: 5, saveBonus: 3 }) });
    routeRuntimeValues();

    await applyOpenHandTechnique({
        action, playerStats: makePlayerStats(), campaignName, targetName: 'Goblin', selectedOptionName: 'Disarm', saveDc: 13,
      });

    expect(addCondition).not.toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      expect.arrayContaining([
        expect.objectContaining({
          target: 'Goblin',
          effect: 'disarm',
          noOpportunityAttacks: false,
        }),
      ]),
      campaignName,
    );
  });
});
