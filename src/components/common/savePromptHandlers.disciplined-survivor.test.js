// @maintained-by-ai 2026-12-17 — fixpass#454 appended the doReroll RAW flag-offset pins
// @maintained-by-ai 2026-12-18 — W15(a) appended the doReroll passive-source census pins
// @improved-by-ai
// CLA-087 regression: Disciplined Survivor reroll must thread the real
// campaignName/characters into doReroll so the save bonus (+10 all-saves-prof
// monk) and aura stacking apply to the rerolled die — not raw d20 + 0.
// Also pins the shared reroll submit contract (payload fields, focus/rage
// resource spend, disadvantage path, unavailable/no-prompt guards) for both
// Disciplined Survivor and Fanatical Focus — PLUS the doReroll RAW flag
// offset (fixpass#454): both-flags cancel-to-plain + explicit-advantage
// two-dice-max, the reroll-lane twin of fixpass#453's primary-lane fix —
// PLUS the doReroll passive-source census (W15(a)): the reroll reads the
// FULL advantage census through the shared computeSaveAdvantage, not just
// the explicit prompt flag.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { createDisciplinedSurvivorHandler, createFanaticalFocusHandler } from './savePromptHandlers.js';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import { setRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { getSaveDisadvantage, getHolyAuraSaveAdvantage } from './savePromptUtils.js';

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 19),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilitySaveBonus: vi.fn(() => 10),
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
  // W15(a): doReroll now reads the FULL advantage census through the shared
  // computeSaveAdvantage (services/shared/saveRollAdvantage.js), which reads
  // the Holy Aura / Holy Nimbus faces through savePromptUtils — the mock must
  // carry every export the census lane touches, not just getSaveDisadvantage.
  getHolyAuraSaveAdvantage: vi.fn(() => false),
  getHolyNimbusSaveAdvantage: vi.fn(() => false),
}));

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

const monkCharacter = { name: 'Disciplined_Monk', level: 18, computedStats: { level: 18 } };

// Mind Spike: WIS save DC 19. With the monk's +10 all-saves-prof bonus,
// natural 9–18 pass with the bonus threaded but fail as a raw d20 —
// mid rolls discriminate "bonus applied" from "raw d20 + 0".
const basePrompt = {
  promptId: 'p1',
  targetName: 'Disciplined_Monk',
  saveType: 'WIS',
  saveDc: 19,
  dcSuccess: 'half',
  rawDamage: 14,
  damageFormula: '4d8',
  damageType: 'Psychic',
  sourceName: 'Mind Spike',
};

function makeDisciplined(overrides = {}) {
  const submitSaveResult = vi.fn();
  const setRerollUsedForSave = vi.fn();
  const handler = createDisciplinedSurvivorHandler({
    campaignName: CAMPAIGN,
    characters: [monkCharacter],
    activeMapName: MAP,
    current: basePrompt,
    currentFocusPoints: 1,
    disciplinedSurvivorAvailable: true,
    submitSaveResult,
    setRerollUsedForSave,
    ...overrides,
  });
  return { handler, submitSaveResult, setRerollUsedForSave };
}

function makeFanatical(overrides = {}) {
  const submitSaveResult = vi.fn();
  const setRerollUsedForSave = vi.fn();
  const handler = createFanaticalFocusHandler({
    campaignName: CAMPAIGN,
    characters: [monkCharacter],
    activeMapName: MAP,
    current: basePrompt,
    rageDamageBonus: 0,
    fanaticalFocusAvailable: true,
    submitSaveResult,
    setRerollUsedForSave,
    ...overrides,
  });
  return { handler, submitSaveResult, setRerollUsedForSave };
}

describe('createDisciplinedSurvivorHandler (CLA-087)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rollD20.mockReturnValue(19);
    computeAuraBonus.mockResolvedValue({ bonus: 0, sourceName: null });
    getAbilitySaveBonus.mockReturnValue(10);
    getSaveDisadvantage.mockReturnValue(false);
  });

  it('rerolls with the threaded save bonus and forwards the full prompt context', async () => {
    rollD20.mockReturnValue(12); // raw 12 fails DC 19 — only the +10 bonus can pass it
    const { handler, submitSaveResult, setRerollUsedForSave } = makeDisciplined();
    await handler();

    expect(setRerollUsedForSave).toHaveBeenCalledWith(true);
    expect(rollD20).toHaveBeenCalledTimes(1); // no disadvantage: one die, replayed as roll2
    expect(submitSaveResult).toHaveBeenCalledTimes(1);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      promptId: 'p1',
      targetName: 'Disciplined_Monk',
      roll: 12,
      total: 22,
      saveBonus: 10,
      success: true,
      rawRolls: [12, 12],
      mode: 'normal',
      bonusDetail: '(-1 Focus Point)',
      note: 'disciplined_survivor_reroll',
      saveType: 'WIS',
      saveDc: 19,
      damageFormula: '4d8',
      rawDamage: 14,
      dcSuccess: 'half',
      damageType: 'Psychic',
      sourceName: 'Mind Spike',
      healingName: 'Disciplined Survivor',
      healingNote: 'disciplined_survivor_hp_restore',
    }));
  });

  it('spends exactly one focus point from the current total', async () => {
    const { handler } = makeDisciplined({ currentFocusPoints: 3 });
    await handler();

    // 3 → 2 (not a hardcoded constant, not a 2-point spend)
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'focusPoints', 2, CAMPAIGN);
  });

  it('threads campaign/map/characters into the bonus lookups — right args pay out, wrong args score nothing', async () => {
    // Arg-aware mocks: the bonus is only earned when doReroll passes the
    // genuine character stats, campaign, and map. Any dropped thread drops
    // the total below the DC and flips success — verified by the outcome.
    getAbilitySaveBonus.mockImplementation((stats, saveType) => (
      stats === monkCharacter.computedStats && saveType === 'WIS' ? 10 : 0
    ));
    computeAuraBonus.mockImplementation(async ({ campaignName, activeMapName, targetName, characters }) => (
      campaignName === CAMPAIGN && activeMapName === MAP && targetName === 'Disciplined_Monk'
        && Array.isArray(characters) && characters.some(c => c.name === 'Disciplined_Monk')
        ? { bonus: 2, sourceName: 'Guardian Aura' }
        : { bonus: 0, sourceName: null }
    ));
    rollD20.mockReturnValue(7); // 7 + 10 save + 2 aura = 19 — passes at exactly the DC (>= boundary)
    const { handler, submitSaveResult } = makeDisciplined();
    await handler();

    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      roll: 7,
      saveBonus: 12,
      total: 19,
      success: true,
    }));
  });

  it('submits a failed reroll honestly when the new total is still below the DC', async () => {
    rollD20.mockReturnValue(1); // 1 + 10 + 0 = 11 < 19
    const { handler, submitSaveResult } = makeDisciplined();
    await handler();

    expect(submitSaveResult).toHaveBeenCalledTimes(1);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      roll: 1,
      total: 11,
      saveBonus: 10,
      note: 'disciplined_survivor_reroll',
    }));
  });

  it('rolls twice and keeps the lower die when the save has disadvantage', async () => {
    getSaveDisadvantage.mockReturnValue(true);
    rollD20.mockReturnValueOnce(15).mockReturnValueOnce(7);
    const { handler, submitSaveResult } = makeDisciplined();
    await handler();

    expect(rollD20).toHaveBeenCalledTimes(2);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      roll: 7,
      rawRolls: [15, 7],
      mode: 'disadvantage',
      total: 17,
      success: false,
    }));
  });

  it('does nothing when unavailable', async () => {
    const { handler, submitSaveResult, setRerollUsedForSave } =
      makeDisciplined({ disciplinedSurvivorAvailable: false });
    await handler();

    expect(setRerollUsedForSave).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(rollD20).not.toHaveBeenCalled();
    expect(submitSaveResult).not.toHaveBeenCalled();
  });

  it('does nothing when there is no active save prompt', async () => {
    const { handler, submitSaveResult, setRerollUsedForSave } =
      makeDisciplined({ current: null });
    await handler();

    expect(setRerollUsedForSave).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(submitSaveResult).not.toHaveBeenCalled();
  });
});

describe('createFanaticalFocusHandler (shared reroll contract)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rollD20.mockReturnValue(19);
    computeAuraBonus.mockResolvedValue({ bonus: 0, sourceName: null });
    getAbilitySaveBonus.mockReturnValue(10);
    getSaveDisadvantage.mockReturnValue(false);
  });

  it('marks its use, threads the rage bonus, and submits the same reroll shape', async () => {
    rollD20.mockReturnValue(12);
    const { handler, submitSaveResult, setRerollUsedForSave } = makeFanatical({ rageDamageBonus: 2 });
    await handler();

    expect(setRerollUsedForSave).toHaveBeenCalledWith(true);
    expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'fanaticalFocusUsed', true, CAMPAIGN);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      promptId: 'p1',
      targetName: 'Disciplined_Monk',
      roll: 12,
      total: 24, // 12 + 10 save bonus + 2 rage damage bonus threaded through doReroll
      saveBonus: 12,
      success: true,
      rawRolls: [12, 12],
      mode: 'normal',
      bonusDetail: '(+2 Fanatical Focus)',
      saveType: 'WIS',
      saveDc: 19,
      note: 'fanatical_focus_reroll',
      healingName: 'Fanatical Focus',
      healingNote: 'fanatical_focus_hp_restore',
    }));
    // Unlike Indomitable, this handler logs downstream via submitSaveResult, not directly.
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('does nothing when unavailable', async () => {
    const { handler, submitSaveResult, setRerollUsedForSave } =
      makeFanatical({ fanaticalFocusAvailable: false });
    await handler();

    expect(setRerollUsedForSave).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(rollD20).not.toHaveBeenCalled();
    expect(submitSaveResult).not.toHaveBeenCalled();
  });
});

// fixpass#454 — the reroll lane's RAW flag offset. doReroll honored ONLY
// getSaveDisadvantage (advantage-blind), so a reroll was strictly worse than
// the primary roll it replaced: a both-flags prompt re-rolled to min instead
// of the RAW offset-to-plain, and an explicit-advantage prompt re-rolled
// PLAIN instead of two dice max. The primary lane fixed the same divergence
// at fixpass#453 (SavePromptModal.jsx rollSaveDice/saveRollMode mirroring the
// concentration doctrine + the '(advantage & disadvantage cancel)' log
// wording); these pins carry the identical arithmetic to the reroll lane.
// Dice discriminate every collapse: the both-flags pair 15/3 (a min-regression
// consumes the 3 and keeps it — two dice, mode 'disadvantage'), the
// advantage pair 4/17 (a plain-regression keeps the 4 — one die, mode
// 'normal'). The pure-disadvantage keep-min face stays pinned above (this
// lane) and in savePromptHandlers.indomitable.test.js; the plain face is
// pinned by the CLA-087 threading tests.
describe('doReroll RAW flag offset (fixpass#454)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // mockReset (NOT just clearAllMocks) — the both-flags pin deliberately
    // queues a second die it never consumes (the min-regression mutant eats
    // it and fails loudly); clearAllMocks leaves the once-queue armed and the
    // stale entry would bleed into the next pin's dice.
    rollD20.mockReset();
    rollD20.mockReturnValue(19);
    computeAuraBonus.mockResolvedValue({ bonus: 0, sourceName: null });
    getAbilitySaveBonus.mockReturnValue(10);
    getSaveDisadvantage.mockReturnValue(false);
  });

  it('rerolls a both-flags save as ONE plain die — advantage and disadvantage CANCEL (RAW offset)', async () => {
    getSaveDisadvantage.mockReturnValue(true);
    rollD20.mockReturnValueOnce(15).mockReturnValueOnce(3);
    const { handler, submitSaveResult } = makeDisciplined({ current: { ...basePrompt, advantage: true } });
    await handler();

    // Equal flags: ONE physical die — never two, and never the min of two.
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      roll: 15,
      rawRolls: [15, 15],
      mode: 'normal',
      total: 25, // 15 + 10 save bonus
      success: true,
    }));
  });

  it('rerolls an explicit-advantage save with two dice keeping the HIGHER — the reroll honors the save\'s advantage', async () => {
    rollD20.mockReturnValueOnce(4).mockReturnValueOnce(17);
    const { handler, submitSaveResult } = makeDisciplined({ current: { ...basePrompt, advantage: true } });
    await handler();

    expect(rollD20).toHaveBeenCalledTimes(2);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      roll: 17,
      rawRolls: [4, 17],
      mode: 'advantage',
      total: 27, // 17 + 10 save bonus
      success: true,
    }));
  });
});

// W15(a) (owner ruling, test-maintain-gated.md SESSION 25 Wave 15): "REROLLS
// READ ALL ADVANTAGE SOURCES." fixpass#454 gave this lane the RAW flag offset
// but read ONLY the explicit current.advantage flag — the PASSIVE sources
// (Dodge / Holy Aura / Beacon of Hope / Circle of Power / Zealous Presence /
// Holy Nimbus / saveModifiers) were its known remainder, so a reroll of a
// passively-warded save rolled PLAIN where the primary roll rolled with
// advantage. doReroll now calls the shared computeSaveAdvantage
// (services/shared/saveRollAdvantage.js — the ONE canonical census + the
// consolidated RAW-offset arithmetic: the primary modal, the concentration
// twin and this lane's former rollRerollDice copies all live there now).
// Dice discriminate every face: pre-fix these saves re-rolled ONE plain die
// (the queued first value) and FAILED the DC; the census grants advantage —
// two dice, keep the higher, mode 'advantage'.
describe('doReroll passive-source advantage (W15(a))', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rollD20.mockReset();
    rollD20.mockReturnValue(19);
    computeAuraBonus.mockResolvedValue({ bonus: 0, sourceName: null });
    getAbilitySaveBonus.mockReturnValue(10);
    getSaveDisadvantage.mockReturnValue(false);
    getHolyAuraSaveAdvantage.mockReset();
    getHolyAuraSaveAdvantage.mockReturnValue(false);
    getRuntimeValue.mockReset();
    getRuntimeValue.mockReturnValue(null);
  });

  it('rerolls a Holy-Aura-warded save with two dice keeping the HIGHER — a passive source counts with NO explicit flag', async () => {
    getHolyAuraSaveAdvantage.mockReturnValue(true);
    rollD20.mockReturnValueOnce(6).mockReturnValueOnce(18);
    const { handler, submitSaveResult } = makeDisciplined();
    await handler();

    // Pre-W15(a): one plain die (6) — 6 + 10 < DC 19, the reroll FAILED the
    // save the primary roll would have rolled with advantage.
    expect(rollD20).toHaveBeenCalledTimes(2);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      roll: 18,
      rawRolls: [6, 18],
      mode: 'advantage',
      total: 28, // 18 + 10 save bonus
      success: true,
    }));
  });

  it('Dodge grants the reroll advantage on a 5e DEX save (passive activeBuffs source)', async () => {
    getRuntimeValue.mockImplementation((_name, key) => (key === 'activeBuffs' ? [{ effect: 'dodge' }] : null));
    rollD20.mockReturnValueOnce(5).mockReturnValueOnce(16);
    const { handler, submitSaveResult } = makeDisciplined({
      current: { ...basePrompt, saveType: 'dex' },
    });
    await handler();

    expect(rollD20).toHaveBeenCalledTimes(2);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      roll: 16,
      rawRolls: [5, 16],
      mode: 'advantage',
      total: 26, // 16 + 10 save bonus
      success: true,
    }));
  });

  it('saveModifiers against_spell advantage applies on a spell-origin reroll', async () => {
    const wardedMonk = {
      ...monkCharacter,
      saveModifiers: [{ target: 'saving_throw', effect: 'advantage', condition: 'against_spell' }],
    };
    rollD20.mockReturnValueOnce(9).mockReturnValueOnce(14);
    const { handler, submitSaveResult } = makeDisciplined({
      characters: [wardedMonk],
      current: { ...basePrompt, isSpellDamage: true },
    });
    await handler();

    expect(rollD20).toHaveBeenCalledTimes(2);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      roll: 14,
      rawRolls: [9, 14],
      mode: 'advantage',
      total: 24, // 14 + 10 save bonus
      success: true,
    }));
  });

  it('disadvantage still cancels a passive source — census order (only the explicit flag outranks disadvantage)', async () => {
    getHolyAuraSaveAdvantage.mockReturnValue(true);
    getSaveDisadvantage.mockReturnValue(true);
    rollD20.mockReturnValueOnce(15).mockReturnValueOnce(3);
    const { handler, submitSaveResult } = makeDisciplined();
    await handler();

    // The census returns false at the disadvantage leg BEFORE the passive
    // sources — the reroll keeps the LOWER die, exactly as the primary roll.
    expect(rollD20).toHaveBeenCalledTimes(2);
    expect(submitSaveResult).toHaveBeenCalledWith(expect.objectContaining({
      roll: 3,
      rawRolls: [15, 3],
      mode: 'disadvantage',
      total: 13, // 3 + 10 save bonus < DC 19
      success: false,
    }));
  });
});
