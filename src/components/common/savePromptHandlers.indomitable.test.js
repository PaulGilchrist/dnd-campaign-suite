// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-195 regression: createIndomitableHandler must consume exactly one use
// (indomitableUses derived from currentUses), treat a missing maxUses as one
// use per rest, refuse at/over the cap, thread the +fighter-level bonus
// through the reroll, submit the Indomitable payload (bonusDetail/note/
// healing fields), and log each use with the running total. The SHARED
// doReroll/submitReroll pipeline — bonus+aura argument threading, fail
// honesty, disadvantage keep-min, RAW flag offset, W15(a) census — is pinned
// in savePromptHandlers.disciplined-survivor.test.js and
// services/shared/saveRollAdvantage.test.js; not re-pinned here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { createIndomitableHandler } from './savePromptHandlers.js';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { getSaveDisadvantage } from './savePromptUtils.js';

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 15),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilitySaveBonus: vi.fn(() => 5),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./savePromptUtils.js', () => ({
  getSaveDisadvantage: vi.fn(() => false),
  // doReroll reads the FULL advantage census through the shared
  // computeSaveAdvantage (services/shared/saveRollAdvantage.js), which reads
  // the Holy Aura / Holy Nimbus faces through savePromptUtils — the mock must
  // carry every export the census lane touches.
  getHolyAuraSaveAdvantage: vi.fn(() => false),
  getHolyNimbusSaveAdvantage: vi.fn(() => false),
}));

const CAMPAIGN = 'test-campaign';
const FIGHTER = { name: 'EvasiveFighter', level: 18, computedStats: { level: 18 } };
const REROLL_BONUS = 18; // fighter level bonus for Indomitable

// WIS save DC 13. A natural 1 fails on the die alone (1 + 5 save = 6 < 13) —
// only the +18 Indomitable bonus can flip it, discriminating "bonus threaded"
// from "raw d20 + save bonus".
const basePrompt = {
  promptId: 'p1',
  targetName: 'EvasiveFighter',
  saveType: 'WIS',
  saveDc: 13,
  dcSuccess: 'half',
  rawDamage: 10,
  damageFormula: '2d6',
  damageType: 'Lightning',
  sourceName: 'Gust of Wind',
};

function makeIndomitable(overrides = {}) {
  const submitSaveResult = vi.fn();
  const setRerollUsedForSave = vi.fn();
  const handler = createIndomitableHandler({
    campaignName: CAMPAIGN,
    characters: [FIGHTER],
    activeMapName: null,
    current: basePrompt,
    indomitableAvailable: true,
    currentUses: 0,
    maxUses: 3,
    rerollBonus: REROLL_BONUS,
    submitSaveResult,
    setRerollUsedForSave,
    ...overrides,
  });
  return { handler, submitSaveResult, setRerollUsedForSave };
}

describe('createIndomitableHandler (CLA-195)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rollD20.mockReturnValue(15);
    computeAuraBonus.mockResolvedValue({ bonus: 0, sourceName: null });
    getAbilitySaveBonus.mockReturnValue(5);
    getSaveDisadvantage.mockReturnValue(false);
  });

  it('consumes exactly one use and submits the reroll with the +fighter-level bonus applied', async () => {
    rollD20.mockReturnValue(1); // 1 + 5 save + 0 aura + 18 Indomitable = 24 ≥ 13
    const { handler, submitSaveResult, setRerollUsedForSave } = makeIndomitable({ currentUses: 1 });
    await handler();

    expect(setRerollUsedForSave).toHaveBeenCalledWith(true);
    // 1 → 2: derived from currentUses, not a hardcoded constant
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'indomitableUses', 2, CAMPAIGN);
    expect(submitSaveResult).toHaveBeenCalledTimes(1);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      promptId: 'p1',
      targetName: 'EvasiveFighter',
      roll: 1,
      total: 24,
      saveBonus: 23, // 5 save + 0 aura + 18 Indomitable
      success: true,
      rawRolls: [1, 1],
      mode: 'normal',
      bonusDetail: '(+18 Indomitable)',
      note: 'indomitable_reroll',
      saveType: 'WIS',
      saveDc: 13,
      sourceName: 'Gust of Wind',
      healingName: 'Indomitable',
      healingNote: 'indomitable_hp_restore',
    }));
  });

  it('logs each use with the running total and bonus in the description', async () => {
    const { handler } = makeIndomitable({ currentUses: 1, maxUses: 3 });
    await handler();

    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);
    expect(entry).toMatchObject({
      type: 'ability_use',
      characterName: 'EvasiveFighter',
      abilityName: 'Indomitable',
    });
    expect(entry.description).toContain('EvasiveFighter');
    expect(entry.description).toContain('WIS');
    expect(entry.description).toContain('18');
    expect(entry.description).toContain('2/3'); // uses consumed after this one
    expect(typeof entry.timestamp).toBe('number');
  });

  it('treats a missing maxUses as one use per rest', async () => {
    const { handler, submitSaveResult } = makeIndomitable({ maxUses: 0 });
    await handler();

    expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'indomitableUses', 1, CAMPAIGN);
    expect(submitSaveResult).toHaveBeenCalledTimes(1);

    const atOne = makeIndomitable({ maxUses: 0, currentUses: 1 });
    await atOne.handler();

    expect(setRuntimeValue).toHaveBeenCalledTimes(1); // not consumed a second time
    expect(atOne.submitSaveResult).not.toHaveBeenCalled();
  });

  it('does nothing when at or over max uses — never consumes or submits', async () => {
    const atMax = makeIndomitable({ currentUses: 3, maxUses: 3 });
    await atMax.handler();

    expect(atMax.submitSaveResult).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();

    const overMax = makeIndomitable({ currentUses: 5, maxUses: 3 });
    await overMax.handler();

    expect(overMax.submitSaveResult).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('does nothing when the feature is unavailable or there is no active prompt', async () => {
    // Both legs of the handler's single entry guard (!available || !current).
    const unavailable = makeIndomitable({ indomitableAvailable: false, currentUses: 0 });
    await unavailable.handler();
    const noPrompt = makeIndomitable({ current: null });
    await noPrompt.handler();

    expect(unavailable.setRerollUsedForSave).not.toHaveBeenCalled();
    expect(unavailable.submitSaveResult).not.toHaveBeenCalled();
    expect(noPrompt.setRerollUsedForSave).not.toHaveBeenCalled();
    expect(noPrompt.submitSaveResult).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(rollD20).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});