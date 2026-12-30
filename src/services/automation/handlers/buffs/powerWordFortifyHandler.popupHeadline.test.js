// Regression suite for bug-power-word-fortify-popup-headline-uses-pool-not-allocated:
// the commit popup's "distributed" headline must carry the ALLOCATED total (the
// sum the breakdown actually shows), never the rolled POOL — the picker allows
// partial allocation, and the old copy ("120 temp HP distributed — AasimarTest: 30,
// AberrantSorcerer: 20") self-contradicted its own breakdown. The pool rides as
// parenthetical context. Secondary facet: the no-stack max() face appends
// "(keeps higher N)" when the bucket keeps a value above the grant. The
// temp_hp log-row shape is owner-ratified W-LOGFAMILY territory and stays pinned
// unchanged here. Hermetic: all deps mocked, no timers/network/server state.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('./tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { confirmPowerWordFortify } from './powerWordFortifyHandler.js';
import * as tempHpService from './tempHpService.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makeAction(automation = {}) {
  return {
    name: 'Power Word Fortify',
    automation: { type: 'power_word_fortify', tempHpExpression: '120', ...automation },
  };
}

function makePlayerStats() {
  return { name: 'HeroesFeastBard', level: 20, proficiency: 6 };
}

// ── Tests ────────────────────────────────────────────────────────

describe('powerWordFortifyHandler popup headline (pool-vs-allocated regression)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    logService.addEntry.mockResolvedValue(undefined);
    tempHpService.setTempHp.mockReturnValue(undefined);
  });

  it('headline carries the ALLOCATED total with the pool as context — never the pool figure as the distributed claim', async () => {
    const result = await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { AasimarTest: 30, AberrantSorcerer: 20 },
      totalTempHp: 120,
      tempHpExpression: '120 + ((7 - 7) * 5)',
    });

    expect(result.type).toBe('popup');
    // The bug: "120 temp HP distributed" while the breakdown summed 50.
    expect(result.payload.description).not.toContain('120 temp HP distributed');
    expect(result.payload.description).toBe(
      'Power Word Fortify: 50 temp HP distributed (pool 120) — AasimarTest: 30, AberrantSorcerer: 20.',
    );
  });

  it('full-pool allocation still reads honestly: distributed equals the pool', async () => {
    const result = await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { Ally1: 70, Ally2: 50 },
      totalTempHp: 120,
      tempHpExpression: '120',
    });

    expect(result.payload.description).toBe(
      'Power Word Fortify: 120 temp HP distributed (pool 120) — Ally1: 70, Ally2: 50.',
    );
  });

  it('no-stack face: bucket keeps a higher existing value — breakdown notes it, headline still carries the distributed amount', async () => {
    // AasimarTest already holds 30; the cast distributes only 10 to her and
    // 50 to AberrantSorcerer. setTempHp returns the bucket's actual value
    // (max rule): 30 for the 10-grant, 50 for the 50-grant.
    tempHpService.setTempHp.mockImplementation((name, amount) => (name === 'AasimarTest' ? 30 : amount));

    const result = await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { AasimarTest: 10, AberrantSorcerer: 50 },
      totalTempHp: 120,
      tempHpExpression: '120',
    });

    expect(result.payload.description).toBe(
      'Power Word Fortify: 60 temp HP distributed (pool 120) — AasimarTest: 10 (keeps higher 30), AberrantSorcerer: 50.',
    );
  });

  it('temp_hp log-row shape is UNCHANGED by the popup copy fix (W-LOGFAMILY row family)', async () => {
    await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { AasimarTest: 30 },
      totalTempHp: 120,
      tempHpExpression: '120 + ((7 - 7) * 5)',
    });

    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'temp_hp',
        targetName: 'AasimarTest',
        amount: 30,
        sourceName: 'Power Word Fortify',
        description: 'HeroesFeastBard grants 30 temporary hit points to AasimarTest from Power Word Fortify (pool rolled 120 + ((7 - 7) * 5)).',
      }),
    );
  });

  it('over-allocation refusal copy still uses the allocated figure correctly (control contrast, unchanged)', async () => {
    const result = await confirmPowerWordFortify({
      action: makeAction(),
      playerStats: makePlayerStats(),
      campaignName,
      distribution: { Ally1: 100, Ally2: 100 },
      totalTempHp: 120,
      tempHpExpression: '120',
    });

    expect(result.payload.description).toBe('Power Word Fortify: allocated 200 temp HP exceeds the pool of 120.');
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
  });
});