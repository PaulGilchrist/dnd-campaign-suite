// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Lane: popup/summary text composition (exact popup object + summary log row
// for all-fail / mixed / all-save outcomes), buildSaveDc auto-object defaults
// (saveDc ?? 'ability' — an authored 0 rides through, never demoted — and
// saveAbility || 'WIS'), and the per-target announcement row (defaulted WIS
// saveType + capitalized custom condition label) for resolveMassFear.
// Sibling lanes: massFearHandler.test.js owns target selection, range parsing
// and the corrupt-range refusal (Class A #1115);
// massFearHandler.saveResults.test.js owns save-listener config (incl. the
// defaulted WIS/frightened config + custom passthrough) and saveResults
// processing (condition writes, expirations, immunity gate, per-target
// 'Frightened' announcements).
// Fully mocked, deterministic, turn-based.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { resolveMassFear } from './massFearHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as logService from '../../../ui/logService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const DC = 13;

function makePlayerStats() {
  return {
    name: 'TestCaster',
    level: 5,
    proficiency: 3,
    abilities: [
      { name: 'INT', modifier: 4 },
      { name: 'WIS', modifier: 2 },
    ],
  };
}

function makeCombatSummary(creatures) {
  return { creatures, players: [], placedItems: [] };
}

function resolve(option) {
  return resolveMassFear({
    campaignName,
    casterName: 'TestCaster',
    primaryTargetName: 'Goblin',
    option,
    playerStats: makePlayerStats(),
  });
}

function casterAnd(...creatures) {
  return makeCombatSummary([{ name: 'TestCaster', type: 'player' }, ...creatures]);
}

// ── Tests ──────────────────────────────────────────────────────

describe('massFearHandler.resolveMassFear - summary composition, option defaults & announcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(DC);
    savePrompt.createSaveListener.mockImplementation(() => ({
      promptId: 'mass-fear-prompt',
      promise: Promise.resolve({ success: true }),
    }));
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

  // The disk-authored 2024 Mass Fear option shape (2024/classes.json Gloom
  // Stalker → Stalker's Flurry): saveDc 'spell_save_dc', saveType 'WIS',
  // range '10_ft'. buildSaveDc is mocked, so the resolved DC is DC throughout.
  const authoredOption = { saveDc: 'spell_save_dc', saveType: 'WIS', range: '10_ft' };

  it.each([
    {
      label: 'all saves fail — every creature affected',
      creatures: [{ name: 'Goblin', type: 'monster' }],
      results: [false],
      summary: 'Mass Fear: 1 creature(s) affected — Goblin. 0 creature(s) saved.',
    },
    {
      label: 'mixed saves — affected and saved each counted',
      creatures: [{ name: 'Goblin', type: 'monster' }, { name: 'Orc', type: 'monster' }],
      results: [false, true],
      summary: 'Mass Fear: 1 creature(s) affected — Goblin. 1 creature(s) saved.',
    },
    {
      label: 'all saves succeed — no creatures affected',
      creatures: [{ name: 'Goblin', type: 'monster' }],
      results: [true],
      summary: 'Mass Fear: No creatures affected. 1 creature(s) saved.',
    },
  ])('summary: $label', async ({ creatures, results, summary }) => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd(...creatures));
    rangeCheck.isWithinRange.mockResolvedValue(true);
    let callIndex = 0;
    savePrompt.createSaveListener.mockImplementation(() => {
      const idx = callIndex++;
      return { promptId: `prompt-${idx}`, promise: Promise.resolve({ success: results[idx] }) };
    });

    const result = await resolve(authoredOption);

    expect(result).toEqual({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Mass Fear', description: summary },
    });
    // The summary row is the final log call: the per-target announcements
    // carry promptId, the summary row does not.
    expect(logService.addEntry).toHaveBeenLastCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Mass Fear',
      description: summary,
    });
  });

  // buildMassFearConfig's auto object: saveDc ?? 'ability' (an authored 0
  // rides through as 0 — the #495 idiom, never demoted to an ability DC) and
  // saveAbility || 'WIS'. Row 1 pins both passthrough legs with a falsy 0;
  // row 2 pins both defaults.
  it.each([
    {
      label: 'authored saveDc: 0 and saveAbility ride through (never demoted)',
      option: { saveDc: 0, saveAbility: 'CON', range: '10_ft' },
      expected: { saveDc: 0, saveAbility: 'CON' },
    },
    {
      label: 'both omitted — saveDc defaults to "ability", saveAbility to WIS',
      option: { range: '10_ft' },
      expected: { saveDc: 'ability', saveAbility: 'WIS' },
    },
  ])('buildSaveDc auto object: $label', async ({ option, expected }) => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd({ name: 'Goblin', type: 'monster' }));

    await resolve(option);

    expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(
      expect.objectContaining(expected),
      expect.any(Object),
    );
  });

  it('announcement row: defaulted WIS saveType + capitalized custom condition label', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd({ name: 'Goblin', type: 'monster' }));

    // saveType omitted → 'WIS' default; custom condition 'charmed' → 'Charmed'.
    await resolve({ condition: 'charmed', range: '10_ft' });

    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Mass Fear',
      description: `TestCaster uses Mass Fear! Goblin must make a WIS save (DC ${DC}) or become Charmed.`,
      promptId: 'mass-fear-prompt',
    });
  });
});