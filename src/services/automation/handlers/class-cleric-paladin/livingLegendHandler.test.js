// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Contract tests for the living_legend activation handler: activation
// (runtime-store write + campaign log + info popup), already-active guard,
// and logging failure not breaking activation.
// Deterministic — boundaries fully mocked.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './livingLegendHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

// ── Constants ──────────────────────────────────────────────────

const campaignName = 'test-campaign';
const playerName = 'TestCleric';
const livingLegendKey = 'livingLegendActive';

// ── Helpers ────────────────────────────────────────────────────

function makePlayerStats() {
  return { name: playerName };
}

function makeAction() {
  return {
    name: 'Living Legend',
    automation: { type: 'living_legend' },
  };
}

// ── Tests ──────────────────────────────────────────────────────

describe('livingLegendHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('activates when not yet active: sets runtime state, logs ability_use, returns info popup', async () => {
    getRuntimeValue.mockReturnValue(undefined);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Living Legend');
    expect(result.payload.description).toContain('Charisma checks have advantage');
    expect(result.payload.description).toContain('reroll failed saving throws');
    expect(result.payload.description).toContain('missed weapon attacks hit once per turn');

    expect(setRuntimeValue).toHaveBeenCalledWith(
      playerName,
      livingLegendKey,
      true,
      campaignName,
    );
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: 'Living Legend',
      description: expect.stringContaining('activated Living Legend'),
      timestamp: expect.any(Number),
    });
  });

  it('still activates when campaign logging fails (fire-and-forget log)', async () => {
    getRuntimeValue.mockReturnValue(undefined);
    addEntry.mockRejectedValueOnce(new Error('Network failure'));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(setRuntimeValue).toHaveBeenCalledWith(
      playerName,
      livingLegendKey,
      true,
      campaignName,
    );
  });

  it('returns warning popup and does not write state or log when already active', async () => {
    getRuntimeValue.mockReturnValue(true);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('warning');
    expect(result.payload.description).toContain('already active');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});