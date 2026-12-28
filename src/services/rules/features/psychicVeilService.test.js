// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 19:48:10
// S316 — Psychic Veil's own ender contract (psychicVeilService.endPsychicVeil).
// Book authority: 2024 PHB Soulknife 13 — "This invisibility ends early
// immediately after you deal damage to a creature or you force a creature to
// make a saving throw." The service is the veil's keyed ender: gate = the
// veil's OWN buff row (never the `_activeInvisibility_` spell latch — the
// grant-side de-arm in buffHandler.applyInvisibilityToggle keeps the veil off
// the Invisibility spell's attack/cast/initiative ender family).
// Mirrored precedent: invisibilityService.endInvisibility (fix#349
// validate-first ordering, change-gated strips, honest end row).
//
// Seam callers (pinned in their own lanes): applyDamage.js damage-dealt seam,
// attackRiderHandler.js forced-save seams (handleRiderSave + mass_fear),
// restRules-shortRest/longRest endInvisibilityEffects rest-end compensation.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { endPsychicVeil } from './psychicVeilService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../ui/logService.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

const CAMPAIGN = 'test-campaign';
const VEIL = { name: 'Psychic Veil', effect: 'invisible' };
const OTHER_BUFF = { name: 'Expeditious Retreat' };

// Store stub: veil-bearing attacker unless overridden.
function stubStore({ buffs = [VEIL, OTHER_BUFF], conditions = ['invisible', 'poisoned'] } = {}) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'activeBuffs') return buffs;
    if (key === 'activeConditions') return conditions;
    return undefined;
  });
}

describe('endPsychicVeil — the veil\'s own keyed ender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('real end: strips the veil row + the invisible condition, logs the honest end row, touches NO latch', () => {
    stubStore();

    endPsychicVeil('Warlock', CAMPAIGN, 'target dealt damage to a creature');

    expect(setRuntimeValue).toHaveBeenCalledWith('Warlock', 'activeBuffs', [OTHER_BUFF], CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('Warlock', 'activeConditions', ['poisoned'], CAMPAIGN);
    expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'ability_use',
      characterName: 'Warlock',
      abilityName: 'Psychic Veil',
      description: 'Psychic Veil ends for Warlock: target dealt damage to a creature.',
    }));
    // The veil is NOT the Invisibility spell: the ender never writes the
    // campaign latch (it never arms it either — grant-side de-arm).
    const campaignWrites = setRuntimeValue.mock.calls.filter(call => call[0] === 'campaign');
    expect(campaignWrites).toEqual([]);
  });

  it('inert: no veil row → zero writes, zero logs (a second end call after the row is gone is the same face)', () => {
    stubStore({ buffs: [OTHER_BUFF], conditions: ['poisoned'] });

    endPsychicVeil('Fighter', CAMPAIGN, 'target dealt damage to a creature');

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('change-gated: veil row present but the invisible condition already gone → buff strip + honest row, NO condition write', () => {
    stubStore({ conditions: ['poisoned'] });

    endPsychicVeil('Warlock', CAMPAIGN, 'target forced a creature to make a saving throw');

    expect(setRuntimeValue).toHaveBeenCalledWith('Warlock', 'activeBuffs', [OTHER_BUFF], CAMPAIGN);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Warlock', 'activeConditions', expect.anything(), CAMPAIGN);
    expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      description: 'Psychic Veil ends for Warlock: target forced a creature to make a saving throw.',
    }));
  });

  // fix#349 validate-first (the no-fallback law, charter Class A): the former
  // `|| []` coercion silently read a corrupt/missing conditions store as "no
  // conditions". The throw must precede EVERY write — an abort mutates
  // nothing (buff row still standing for the retry).
  it('validate-first: veil row + null conditions → loud throw, ZERO writes (no half-stripped state)', () => {
    stubStore({ conditions: null });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => endPsychicVeil('Warlock', CAMPAIGN, 'target finished a rest')).toThrow('Expected array, got null');

    expect(consoleErrorSpy).toHaveBeenCalledWith('[psychicVeilService] Missing array:', null);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  // Mirrored precedent (invisibilityService.test.js): the strips are committed
  // BEFORE the log write, so a log-lane rejection must not fabricate a second
  // end or roll back the strip — it is swallowed with the exact console.error
  // identity, and the store writes stand.
  it('log-lane rejection: addEntry rejects → strips stand, loud console.error, no fabricated second end', async () => {
    stubStore();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logError = new Error('log write failed');
    logService.addEntry.mockRejectedValueOnce(logError);

    endPsychicVeil('Warlock', CAMPAIGN, 'target dealt damage to a creature');
    await Promise.resolve(); // flush the service's .catch microtask

    expect(consoleErrorSpy).toHaveBeenCalledWith('[psychicVeilService:log-error]', logError);
    expect(setRuntimeValue).toHaveBeenCalledWith('Warlock', 'activeBuffs', [OTHER_BUFF], CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('Warlock', 'activeConditions', ['poisoned'], CAMPAIGN);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
  });
});