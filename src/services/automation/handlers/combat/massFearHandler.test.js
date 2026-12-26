// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Lane: target selection for resolveMassFear — the module's only export (the
// former handle() registry wrapper was deleted as dead: zero production
// importers; mass_fear routes via attackRiderHandler → resolveMassFear,
// pinned in attackRiderHandler.test.js; stalkersFlurry.js also calls
// resolveMassFear directly) — caster exclusion, primary-target inclusion that
// bypasses the range check, in-range/out-of-range membership against the
// parsed radius, the no-primary fallback, and the popups fired before any
// target exists (no creatures / caster-only / custom ability name).
// Sibling lanes: massFearHandler.summary.test.js owns popup summary text +
// buildSaveDc/saveAbility/condition defaults + default ability name "Mass
// Fear" + the Class A #1115 corrupt-range refusal (empty-string + missing
// faces — this lane no longer duplicates it);
// massFearHandler.saveResults.test.js owns save-listener config + saveResults
// processing (condition writes, expiration shape, mixed results) + the
// ruling #34(i) condition-immunity gate.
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

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 5,
    proficiency: 3,
    abilities: [
      { name: 'INT', modifier: 4 },
      { name: 'WIS', modifier: 2 },
    ],
    ...overrides,
  };
}

function makeCombatSummary(creatures) {
  return { creatures, players: [], placedItems: [] };
}

function resolve({ primaryTargetName = 'Goblin', option = {} } = {}) {
  return resolveMassFear({
    campaignName,
    casterName: 'TestCaster',
    primaryTargetName,
    // Class A #1115 (S43) fixture migration (disk shape): the 2024 Mass Fear
    // option authors range '10_ft' — the retired `|| '10_ft'` tail is gone.
    option: { saveDc: 13, range: '10_ft', ...option },
    playerStats: makePlayerStats(),
  });
}

function promptedTargetNames() {
  return savePrompt.createSaveListener.mock.calls.map(c => c[1].targetName);
}

// ── Tests ──────────────────────────────────────────────────────

describe('massFearHandler.resolveMassFear - popups before any target', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
  });

  it.each([
    ['the combat context is null', null],
    ['the creatures array is empty', makeCombatSummary([])],
  ])('returns the no-creatures popup when %s', async (_label, combatContext) => {
    damageUtils.getCombatContext.mockResolvedValue(combatContext);

    const result = await resolve();

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Mass Fear',
        description: 'No creatures in combat.',
      },
    });
  });

  it('uses the custom ability name from option.name in the popup', async () => {
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([]));

    const result = await resolve({ option: { name: "Tasha's Hideous Laughter" } });

    expect(result.payload.name).toBe("Tasha's Hideous Laughter");
  });

  it('returns the no-targets popup when only the caster exists', async () => {
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
    ]));

    const result = await resolve({ primaryTargetName: null });

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('No targets in range.');
  });
});

describe('massFearHandler.resolveMassFear - target selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
    // Every save succeeds so the target loop completes immediately.
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: true }) };
    });
  });

  it('prompts exactly the non-caster creatures in range of the primary, bypassing the range check for the primary itself', async () => {
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'TestCaster', type: 'player' },  // caster — never a target
      { name: 'Goblin', type: 'monster' },     // primary — always a target
      { name: 'Orc', type: 'monster' },        // in range of the primary
      { name: 'Skeleton', type: 'monster' },   // out of range
    ]));
    // Only Goblin→Orc is in range. The caster pair and the primary-against-
    // itself pair are "in range", so a broken caster exclusion or a missing
    // primary range-check bypass would surface them in the prompt list.
    rangeCheck.isWithinRange.mockImplementation(async (from, to) => {
      if (from === 'Goblin' && (to === 'Goblin' || to === 'Skeleton')) return false;
      return true;
    });

    await resolve({ option: { saveType: 'WIS', range: '20_ft' } });

    expect(promptedTargetNames()).toEqual(['Goblin', 'Orc']);
    // The range gate runs against the parsed numeric radius ('20_ft' → 20).
    expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('Goblin', 'Orc', 20);
  });

  it.each([
    ['no primary target is selected', null],
    ['the primary target is not found in combat', 'NonExistent'],
  ])('affects every non-caster creature when %s — no range gating', async (_label, primaryTargetName) => {
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
    ]));

    await resolve({ primaryTargetName });

    expect(promptedTargetNames()).toEqual(['Goblin', 'Orc']);
    // With no primary there is no origin for a range check — nobody is gated.
    expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
  });
});