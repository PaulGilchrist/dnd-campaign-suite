// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:09:17
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-20 B4-2) seam of
// concentrationPromptRoll.resolveConcentrationRoll: the player concentration
// PROMPT (ConcentrationPromptModal — a distinct lane from the generic extended
// SavePromptModal) rolls its own dice at the Roll Con Save seam, so an armed
// holder within 60 ft who can see the roller cancels the save's
// Advantage/Disadvantage to a single normal d20 — the same
// consumeArmedRestoreBalance 'save' idiom as the two #777 save lanes, and the
// SAME net-mode gate as SavePromptModal's cancelSaveForcedModeIfArmed: the
// RAW-offset doctrine means both flags (or neither) already offset to a plain
// d20, so an unaffected roll NEVER spends the reaction. All-or-nothing: both
// flags clear on consumption and ride EVERYTHING downstream — the dice, the
// mode, the single-die rawRolls, and the source attribution (a consumed save
// never logs advantage/disadvantage). These are the family's ONLY armed pins
// — the never-consult gate is untestable through the real service (its store
// stub never arms a holder). Owned ELSEWHERE: the consume-MISS face (the
// computed mode stands, the reaction stays armed — te-disadvantage's
// real-service pins ARE the miss bytes) + the te-disadvantage math + the
// Starry Form dragon floor (a minimum-roll mechanic, never consumed) + the
// RAW-offset attribution canon (all in concentrationPromptRoll.te-
// disadvantage.test.js); the modal queue/submission contract
// (ConcentrationPromptModal.test.jsx); the generic save-prompt twin
// (SavePromptModal.restore-balance.test.jsx). The consume owns the campaign-
// log row (restoreBalanceState.test.js) — this lane stamps NO second row.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Te data lives in the campaign runtime store — the single source of truth the
// real selectors read through (getActiveTargetEffect, getHolyAuraSaveAdvantage,
// getAbilitySaveBonus — the te-disadvantage test's boundary shape). The RB
// service is mocked at its seam below: its internals (arming, range, blinded,
// the campaign-log row) are restoreBalanceState.test.js's.
let targetEffects = [];
let diceQueue = [];

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (_key, propertyName) => (propertyName === 'targetEffects' ? targetEffects : null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => {
    if (diceQueue.length === 0) {
      throw new Error('rollD20 called with an empty dice queue — test staged too few dice');
    }
    return diceQueue.shift();
  }),
}));

// The live combat summary rides the modal's getCombatSummary read — the
// consume's second argument is that SAME reference (identity pin, #858
// convention; the SavePromptModal twin's mock shape).
const combatSummary = { creatures: [{ name: 'AberrantSorcerer' }] };
vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => combatSummary),
}));

vi.mock('../../services/combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
  isRestoreBalanceArmed: vi.fn(() => false),
  armRestoreBalance: vi.fn(async () => {}),
  RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
  RESTORE_BALANCE_RANGE_FT: 60,
}));

import { resolveConcentrationRoll } from './concentrationPromptRoll.js';
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';
import { rollD20 } from '../../services/dice/diceRoller.js';

const CAMPAIGN = 'test-campaign';
const TARGET = 'AberrantSorcerer';
const BREAKER = 'Adult Black Dragon 1';

// Prompt: Haste concentration save, DC 13.
const current = { targetName: TARGET, spellName: 'Haste', dc: 13, attackerName: BREAKER };

// Real getAbilitySaveBonus shape: CON save +3 (the te-disadvantage fixture).
const roller = {
  name: TARGET,
  computedStats: { abilities: [{ name: 'Constitution', bonus: 2, save: 3 }] },
};

const TE_DISADVANTAGE = { target: TARGET, effect: 'concentration_disadvantage', source: BREAKER, actionName: 'Cloud of Insects' };
const TE_HOLY_AURA = { target: TARGET, effect: 'holy_aura', source: 'Cleric 1' };

// The save-honest consult argument shape: campaign, live combat summary, the
// ROLLER, the check's identity ('Concentration' — the #858 concentration-lane
// vocabulary), rollType 'save'.
const EXPECTED_CONSUME_ARGS = [CAMPAIGN, combatSummary, TARGET, 'Concentration', 'save'];

async function runRoll(characters = [roller]) {
  return resolveConcentrationRoll({ current, characters, campaignName: CAMPAIGN, auraBonus: 0, auraSourceName: undefined });
}

beforeEach(() => {
  vi.clearAllMocks();
  targetEffects = [];
  diceQueue = [];
  // clearAllMocks does not reset implementations — re-pin the no-holder
  // default so one test's armed mock can never leak into the next.
  consumeArmedRestoreBalance.mockResolvedValue(null);
});

describe('Restore Balance seam in resolveConcentrationRoll (CLA-295, B4-2)', () => {
  it('disadvantaged check + armed holder ⇒ the WHOLE roll forces to normal — exact consult arguments, one die, attribution cleared', async () => {
    // Dice discriminate the fold: standing disadvantage keeps min(17, 4) = 4 →
    // total 7 FAILURE; the consumed face rolls ONE die (17) → total 20 ≥ DC 13.
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    targetEffects = [TE_DISADVANTAGE];
    diceQueue = [17, 4];

    const r = await runRoll();

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS);
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(r.roll).toBe(17);
    expect(r.total).toBe(20); // 17 + CON save +3
    expect(r.success).toBe(true);
    expect(r.mode).toBe('normal');
    expect(r.rawRolls).toEqual([17]);
    // A consumed save never logs advantage/disadvantage attribution.
    expect(r.advantageSources).toEqual([]);
    expect(r.disadvantageSource).toBeNull();
  });

  it('advantage-only check + armed holder ⇒ the consult fires; consumption clears the flag AND the source attribution', async () => {
    // Dice discriminate the fold: standing advantage keeps max(5, 16) = 16 →
    // total 19 SUCCESS; the consumed face rolls ONE die (5) → total 8 FAILURE.
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    targetEffects = [TE_HOLY_AURA];
    diceQueue = [5, 16];

    const r = await runRoll();

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS);
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(r.roll).toBe(5);
    expect(r.total).toBe(8);
    expect(r.success).toBe(false);
    expect(r.mode).toBe('normal');
    expect(r.rawRolls).toEqual([5]);
    expect(r.advantageSources).toEqual([]);
    expect(r.disadvantageSource).toBeNull();
  });

  // The gate doctrine (the SavePromptModal twin's offset pin, extended): both
  // flags already offset to a plain d20 — an unaffected roll never spends the
  // reaction, even with a holder armed.
  it('holy_aura advantage + te disadvantage ⇒ never consults — the RAW offset is already a plain d20', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    targetEffects = [TE_DISADVANTAGE, TE_HOLY_AURA];
    diceQueue = [16];

    const r = await runRoll();

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(r.roll).toBe(16);
    expect(r.total).toBe(19);
    expect(r.success).toBe(true);
    expect(r.mode).toBe('normal');
    // The RAW-offset attribution canon survives untouched (no consumption).
    expect(r.advantageSources).toEqual(['Holy Aura']);
    expect(r.disadvantageSource).toBe('Cloud of Insects');
  });

  it('plain check ⇒ never consults Restore Balance — the reaction stays armed', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    diceQueue = [11];

    const r = await runRoll();

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(r.roll).toBe(11);
    expect(r.total).toBe(14);
    expect(r.success).toBe(true);
    expect(r.mode).toBe('normal');
  });
});