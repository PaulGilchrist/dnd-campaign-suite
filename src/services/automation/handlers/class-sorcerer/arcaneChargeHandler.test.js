// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-010 regression: Arcane Charge is RAW-gated on "When you use Action
// Surge" — the surge latch (actionSurgeUsedThisRound canonical { round,
// activeCreature } record — W11(a)) read against a campaignName-threaded
// fresh combat-summary round (CLA-004 pattern) is the resource model.
// Ungated or stale-latch press refuses + logs arcane_charge_refused with
// zero teleport; surged press opens the teleport modal; confirm logs
// ability_use.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle, confirmArcaneCharge } from './arcaneChargeHandler.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';

function makeAction(automation) {
  return { name: 'Arcane Charge', automation };
}

function makePlayerStats() {
  return { name: 'TestHero' };
}

function seedLatch(latch) {
  getRuntimeValue.mockImplementation((_name, key) =>
    key === 'actionSurgeUsedThisRound' ? latch : undefined);
}

function loggedEntries() {
  return addEntry.mock.calls.map(([, entry]) => entry);
}

beforeEach(() => {
  getRuntimeValue.mockReset();
  loadCombatSummary.mockReset().mockResolvedValue({ round: 1, creatures: [] });
  addEntry.mockReset().mockResolvedValue(undefined);
});

describe('CLA-010 Arcane Charge Action-Surge gate', () => {
  it('refuses when the surge latch is absent or stale (round-wrap re-gates)', async () => {
    loadCombatSummary.mockResolvedValue({ round: 3, creatures: [] });

    seedLatch(null);
    const noLatch = await handle(makeAction({ type: 'arcane_charge', casting_time: '1 action' }), makePlayerStats(), campaignName);
    expect(noLatch.type).toBe('popup');
    expect(noLatch.payload.automationType).toBe('arcane_charge_refused');
    expect(noLatch.payload.description).toContain('requires Action Surge used this turn.');

    // Latch pinned to an earlier round — the round-wrap re-gates the feature.
    seedLatch({ round: 2, activeCreature: 'TestHero' });
    const stale = await handle(makeAction({ type: 'arcane_charge', casting_time: '1 action' }), makePlayerStats(), campaignName);
    expect(stale.payload.automationType).toBe('arcane_charge_refused');

    const refusals = loggedEntries().filter(e => e.automationType === 'arcane_charge_refused');
    expect(refusals).toHaveLength(2);
    expect(refusals[0].type).toBe('automation');
    expect(refusals[0].characterName).toBe('TestHero');
    expect(refusals[0].description).toContain('requires Action Surge used this turn.');
    expect(loggedEntries().filter(e => e.type === 'ability_use')).toHaveLength(0);
  });

  it('opens the teleport modal on a fresh surge latch, threading campaignName and the authored distance (RAW default 30 ft)', async () => {
    loadCombatSummary.mockResolvedValue({ round: 2, creatures: [] });
    seedLatch({ round: 2, activeCreature: 'TestHero' });

    const action = makeAction({ type: 'arcane_charge', distance: '60 ft', casting_time: '1 action' });
    const playerStats = makePlayerStats();
    const result = await handle(action, playerStats, campaignName);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('arcaneCharge');
    expect(result.payload.action).toBe(action);
    expect(result.payload.playerStats).toBe(playerStats);
    expect(result.payload.campaignName).toBe(campaignName);
    expect(result.payload.distance).toBe('60 ft');
    // CLA-004: the latch read and the fresh combat-summary round read both thread campaignName.
    expect(getRuntimeValue).toHaveBeenCalledWith('TestHero', 'actionSurgeUsedThisRound', campaignName);
    expect(loadCombatSummary).toHaveBeenCalledWith(campaignName);
    expect(loggedEntries()).toHaveLength(0);

    // Unauthored distance falls back to the RAW 30 ft.
    const defaultResult = await handle(makeAction({ type: 'arcane_charge', casting_time: '1 action' }), makePlayerStats(), campaignName);
    expect(defaultResult.type).toBe('modal');
    expect(defaultResult.payload.distance).toBe('30 ft');
  });
});

describe('CLA-010 Arcane Charge teleport resolution logging', () => {
  it('confirm logs ability_use with character, feature name and distance (authored + RAW default)', async () => {
    const result = await confirmArcaneCharge(makeAction({ type: 'arcane_charge', casting_time: '1 action' }), makePlayerStats(), campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Arcane Charge');
    expect(result.payload.automationType).toBe('arcane_charge');
    expect(result.payload.description).toBe('Arcane Charge: Teleported 30 ft to an unoccupied space you can see.');

    const custom = await confirmArcaneCharge({ name: 'Custom Charge', automation: { type: 'arcane_charge', distance: '45 ft' } }, makePlayerStats(), campaignName);
    expect(custom.payload.description).toBe('Custom Charge: Teleported 45 ft to an unoccupied space you can see.');

    const logged = loggedEntries().filter(e => e.type === 'ability_use');
    expect(logged).toHaveLength(2);
    expect(logged[0].characterName).toBe('TestHero');
    expect(logged[0].abilityName).toBe('Arcane Charge');
    expect(logged[0].description).toContain('Teleported 30 ft');
    expect(logged[1].characterName).toBe('TestHero');
    expect(logged[1].abilityName).toBe('Custom Charge');
    expect(logged[1].description).toContain('Teleported 45 ft');
  });
});
