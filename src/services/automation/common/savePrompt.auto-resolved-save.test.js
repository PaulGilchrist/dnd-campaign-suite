// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-04
// Regression home for createAutoResolvedSave — the prompt-free NPC auto-resolve
// lane (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-after-auto-resolve).
// Before this lane, the cast-time auto-roll family (Animal Friendship, Charm
// Person/Monster, Compulsion, Crown of Madness, Dominate, Banishment,
// Imprisonment) armed the FULL shared prompt state (sendSavePrompt arrival key
// + pendingSavePrompts/pendingSaveListenerPrompts books + saveResult booking)
// and resolved the save via a page-local dispatch microseconds later — the SSE
// echo then mounted SavePromptModal ~300 ms after the chain was gone, leaving
// an adjudicated save standing interactive with Roll Save/Dismiss (a second,
// contradictory adjudication face) and racing the book's evict DELETE against
// its own POST echo (the per-cast 404 console line). Mirrors the shipped
// Blindness/Deafness handleApplyOverride isNpc law: resolve synchronously, arm
// NO prompt. Pins: nothing shared is armed, the returned lane resolves the
// rolled detail, the generic save_result row byte-matches the live chain's,
// outcome-row-vs-cast-row ordering holds (cast row first), and the
// suppressOutcomeLog opt-out stays honored.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
  sendSaveResult: vi.fn(),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));
vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../combat/steps/features/shieldBashBaseAttack.js', () => ({
  restoreBaseAttackAfterBash: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../combat/conditions/targetEffectsBucket.js', () => ({
  writeTargetEffectsBucket: vi.fn(),
}));

import { createAutoResolvedSave } from './savePrompt.js';
import { sendSavePrompt, sendSaveResult } from '../../combat/conditions/savePromptService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const CAMPAIGN = 'test-campaign';

const NPC_ROLL = { success: false, roll: 1, total: 2, bonus: 1, rawRolls: [1] };

const config = {
  targetName: 'Wolf',
  saveType: 'WIS',
  saveDc: 17,
  dcSuccess: 'none',
  condition: 'charmed',
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('createAutoResolvedSave (prompt-free NPC lane)', () => {
  beforeEach(() => {
    getRuntimeValue.mockReturnValue(null);
    addEntry.mockResolvedValue({});
  });

  it('arms NOTHING shared: no arrival key, no books, no result booking', async () => {
    const { promptId, promise } = createAutoResolvedSave(CAMPAIGN, config, NPC_ROLL);
    await promise;

    expect(promptId).toBe(null);
    // sendSavePrompt is the ONLY mount input for SavePromptModal — an
    // un-armed arrival key means no prompt can mount on ANY tab.
    expect(sendSavePrompt).not.toHaveBeenCalled();
    expect(sendSaveResult).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(deleteRuntimeKey).not.toHaveBeenCalled();
    expect(getRuntimeValue).not.toHaveBeenCalled();
  });

  it('resolves the consumer with the rolled detail (bonus→saveBonus mapping)', async () => {
    const { promise } = createAutoResolvedSave(CAMPAIGN, config, NPC_ROLL);

    await expect(promise).resolves.toEqual({
      promptId: null,
      targetName: 'Wolf',
      saveType: 'WIS',
      saveDc: 17,
      success: false,
      roll: 1,
      total: 2,
      saveBonus: 1,
      rawRolls: [1],
    });
  });

  it('writes the generic save_result row byte-identical to the live chain, after the synchronous cast row', async () => {
    const { promise } = createAutoResolvedSave(CAMPAIGN, config, NPC_ROLL);
    // The producer issues its ability_use cast row synchronously right after
    // the arm — the microtask-resolved outcome row must NOT precede it.
    addEntry(CAMPAIGN, { type: 'ability_use', description: 'cast row' });
    await promise;

    const rows = addEntry.mock.calls.map(c => c[1]);
    expect(rows.map(r => r.type)).toEqual(['ability_use', 'save_result']);
    expect(rows[1]).toMatchObject({
      type: 'save_result',
      // Attacker-less prompt config: the row owner is the save's OWNER (the
      // target) — same resolveSaveOutcome rule the live chain uses.
      characterName: 'Wolf',
      targetName: 'Wolf',
      saveDc: 17,
      saveType: 'WIS',
      success: false,
      roll: 1,
      total: 2,
      saveBonus: 1,
      condition: 'charmed',
      description: 'Wolf failed WIS save (DC 17, rolled 1 +1 = 2)',
    });
  });

  it('honor the suppressOutcomeLog opt-out: zero generic rows, promise still resolves', async () => {
    const { promise } = createAutoResolvedSave(CAMPAIGN, { ...config, suppressOutcomeLog: true }, NPC_ROLL);

    await expect(promise).resolves.toMatchObject({ success: false, total: 2 });
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('advantage/disadvantage config folds render in the row copy (live-chain parity)', async () => {
    const { promise } = createAutoResolvedSave(
      CAMPAIGN,
      { ...config, disadvantage: true },
      { success: true, roll: 20, total: 21, bonus: 1, rawRolls: [20, 4] },
    );
    await promise;

    const row = addEntry.mock.calls.at(-1)[1];
    expect(row.description).toBe('Wolf succeeded WIS save (DC 17, rolled 20 +1 = 21 (disadvantage) — full success)');
  });
});
