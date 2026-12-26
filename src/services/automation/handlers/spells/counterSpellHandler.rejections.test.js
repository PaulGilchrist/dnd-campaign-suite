// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── QUAD seam map — counterSpellHandler.js ─────────────────────────────
// Subject is LIVE: automation/index.js imports `handle` (l.201) and registers
// it as `reaction_counterspell` in the dispatch table (l.525); the dispatcher
// catches handler rejections (index.js l.745).
//
// THIS FILE (#1894) — REJECTION / ERROR lane:
//   • every addEntry rejection is swallowed via .catch(console.error) and
//     the flow continues (trigger log, failed-save success:false branch,
//     successful-save branch) — one it.each over both save outcomes
//   • service failures (getCombatContext / findLastAttack reject,
//     createSaveListener throws) REJECT handle by contract — only addEntry
//     is swallowed — and never arm the save-result listener — one it.each
//   • rollbackSpellEffects rejection propagates out of handleSaveResult and
//     leaves the listener armed (pinned current contract; logged to #1896)
//   • getRuntimeValue null/undefined/negative slot-count guards + the legal
//     0 boundary (guard is not vacuous) — one it.each
//   Save-result exact shapes, rollback args, broadcast payload and promptId
//   guard stay canonical in #1893 (handleResults). Spell Breaker refund
//   content lives in #1895. No game timers — captured-listener awaits only.
// ─────────────────────────────────────────────────────────────────────────

// ── Mocks BEFORE imports ───────────────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
  rollbackSpellEffects: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────────────

import { handle } from './counterSpellHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { findLastAttack, rollbackSpellEffects } from '../../common/damageRollback.js';

// ── Helpers ──────────────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const PROMPT_ID = 'rejections-prompt';
const SLOT_KEY = 'spell_slots_level_3';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeSpellBreakerStats() {
  return makePlayerStats({
    automation: {
      passives: [
        { type: 'spell_breaker', slotRetentionSpells: ['Counterspell'] },
      ],
    },
  });
}

function makeAction(automation = {}) {
  return {
    name: 'Counterspell',
    // B5-13 fixpass#1254: the refund lane (resolveCastSlotLevel) REQUIRES an
    // authored cast level — the fixture rides the LIVE producer shape
    // (handleGenericAutomation stamps `action.spell = spell`; the Counterspell
    // row authors level 3 in both rulesets). The refund-guard it.each keys the
    // refund to this authored level 3 (SLOT_KEY 'spell_slots_level_3').
    spell: { name: 'Counterspell', level: 3 },
    automation: {
      type: 'counterspell',
      saveType: 'CON',
      ...automation,
    },
  };
}

function makeCombatContext(overrides = {}) {
  return {
    round: 1,
    creatures: [
      { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
      { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ],
    players: [
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ],
    placedItems: [],
    ...overrides,
  };
}

function makeLastAttack(overrides = {}) {
  const { attackEvent: attackEventOverrides = {}, ...rest } = overrides;
  return {
    attackEvent: {
      attackerName: 'Goblin',
      targetName: 'TestCaster',
      // fixpass#401: spell-origin stamp fields (the production MA-0245
      // spell-attack shape) — the handler's spellOriginLastAttack probe
      // admits spell-origin events only.
      rollType: 'attack',
      damageSchool: 'Evocation',
      damageFormula: '3d6',
      damageName: 'Fire Bolt',
      attackName: 'Fire Bolt',
      saveType: null,
      primaryDamage: 9,
      secondaryDamage: 0,
      affectedTargets: ['TestCaster'],
      statusEffects: null,
      // attackEvent overrides MERGE (caller keeps untouched identity fields)
      ...attackEventOverrides,
    },
    attackerName: 'Goblin',
    targetName: 'TestCaster',
    primaryDamage: 9,
    secondaryDamage: 0,
    totalDamage: 9,
    damageTypes: ['Fire'],
    ...rest,
  };
}

// Run handle() and return spies + the captured window 'save-result'
// listener. Awaiting savedCallback awaits handleSaveResult end-to-end —
// no setTimeout flushes, no timer races.
async function armListener(action, playerStats) {
  const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
  const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
  await handle(action, playerStats, campaignName, null);
  const savedCallback = addEventListenerSpy.mock.calls.find(
    call => call[0] === 'save-result'
  )[1];
  return { savedCallback, addEventListenerSpy, removeEventListenerSpy };
}

function saveSlotCalls() {
  return setRuntimeValue.mock.calls.filter(
    call => String(call[1]).startsWith('spell_slots_level_')
  );
}

// ── Tests ────────────────────────────────────────────────────────────────

describe('counterSpellHandler.rejections', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    // mockReset (not clearAllMocks) also drains queued once-implementations
    // so a rejection queued by one test can never leak into the next.
    getCombatContext.mockReset().mockResolvedValue(makeCombatContext());
    findLastAttack.mockReset().mockResolvedValue(makeLastAttack());
    buildSaveDc.mockReset().mockReturnValue(15);
    createSaveListener.mockReset().mockReturnValue({ promptId: PROMPT_ID });
    rollbackSpellEffects.mockReset().mockResolvedValue({
      targetsHealed: 0,
      conditionsRemoved: [],
      effectsRemoved: 0,
      damageHealed: 0,
      logDescription: '',
    });
    addEntry.mockReset().mockResolvedValue(undefined);
    setRuntimeValue.mockReset();
    getRuntimeValue.mockReset();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe('addEntry rejection paths (swallowed + logged)', () => {
    // Every addEntry site rejects (trigger log + save_result log): handle()
    // still arms/finishes the branch, both rejections are console.error'd at
    // their own call sites, and the one-shot listener cleanup still runs.
    // (The trigger-site swallow is covered by these rows: if the trigger
    // rejection escaped its .catch, armListener's awaited handle() would
    // reject and the row would fail before the save branch.)
    it.each([
      ['failed save (counterspell succeeds)', false],
      ['successful save (counterspell fails)', true],
    ])('swallows every addEntry rejection on %s and still finishes the branch', async (_label, success) => {
      const err = new Error('db error');
      addEntry.mockImplementation(() => Promise.reject(err));

      const { savedCallback, addEventListenerSpy, removeEventListenerSpy } =
        await armListener(makeAction(), makePlayerStats());

      // handleSaveResult resolves despite every log rejecting
      await expect(savedCallback({
        detail: { promptId: PROMPT_ID, success },
      })).resolves.toBeUndefined();

      // Trigger log + save_result log both attempted, both console.error'd
      expect(addEntry).toHaveBeenCalledTimes(2);
      expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
      expect(consoleErrorSpy).toHaveBeenCalledWith('[counterSpell] Error:', err);

      // Log failures must not corrupt the combat side effects
      expect(rollbackSpellEffects).toHaveBeenCalledTimes(success ? 0 : 1);

      // One-shot listener cleanup runs even through the rejected logs
      expect(removeEventListenerSpy).toHaveBeenCalledWith('save-result', savedCallback);

      addEventListenerSpy.mockRestore();
      removeEventListenerSpy.mockRestore();
    });
  });

  describe('service failures (rejections propagate by contract)', () => {
    // Only addEntry is swallowed — a failing service REJECTS handle so the
    // dispatcher (index.js l.745) catches it. In every row: nothing is
    // logged and no save-result listener is armed.
    it.each([
      {
        label: 'getCombatContext rejects',
        stub: () => getCombatContext.mockRejectedValueOnce(new Error('context unavailable')),
        message: 'context unavailable',
        findLastAttackCalls: 0,
      },
      {
        label: 'findLastAttack rejects',
        stub: () => findLastAttack.mockRejectedValueOnce(new Error('log read failed')),
        message: 'log read failed',
        findLastAttackCalls: 1,
      },
      {
        label: 'createSaveListener throws synchronously — save prompt precedes every log',
        stub: () => createSaveListener.mockImplementationOnce(() => {
          throw new Error('prompt failed');
        }),
        message: 'prompt failed',
        findLastAttackCalls: 1,
      },
    ])('rejects when $label', async ({ stub, message, findLastAttackCalls }) => {
      stub();
      const addEventListenerSpy = vi.spyOn(window, 'addEventListener');

      await expect(handle(makeAction(), makePlayerStats(), campaignName, null))
        .rejects.toThrow(message);

      expect(addEntry).not.toHaveBeenCalled();
      expect(findLastAttack).toHaveBeenCalledTimes(findLastAttackCalls);
      if (findLastAttackCalls === 1) {
        expect(findLastAttack).toHaveBeenCalledWith(campaignName);
      }
      expect(addEventListenerSpy.mock.calls.filter(call => call[0] === 'save-result')).toHaveLength(0);
      addEventListenerSpy.mockRestore();
    });
  });

  it('propagates a rollbackSpellEffects rejection and leaves the listener armed (current contract)', async () => {
    rollbackSpellEffects.mockRejectedValueOnce(new Error('rollback failed'));

    const { savedCallback, addEventListenerSpy, removeEventListenerSpy } =
      await armListener(makeAction(), makePlayerStats());

    // Rollback runs BEFORE the failed-save logs — its rejection aborts
    // the branch (pinned current behavior; flagged for #1896 review)
    await expect(savedCallback({
      detail: { promptId: PROMPT_ID, success: false },
    })).rejects.toThrow('rollback failed');

    // Aborted before the save_result log; only the trigger log exists
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls.filter(call => call[1]?.type === 'save_result')).toHaveLength(0);

    // Abort skips the one-shot cleanup — listener stays armed
    expect(removeEventListenerSpy).not.toHaveBeenCalledWith('save-result', savedCallback);

    window.removeEventListener('save-result', savedCallback); // de-arm for hygiene
    addEventListenerSpy.mockRestore();
    removeEventListenerSpy.mockRestore();
  });

  describe('spell slot refund guards (getRuntimeValue stored count)', () => {
    // Keyed implementation: the slot read gets the hostile value, the
    // reaction-latch read stays clean so the guard under test is isolated.
    function stubSlotRead(value) {
      getRuntimeValue.mockImplementation((_name, key) =>
        key === SLOT_KEY ? value : undefined
      );
    }

    // The guard (`currentSlots != null && currentSlots >= 0`) must never let
    // a bad reading reach the ledger, and must still refund at the legal 0
    // boundary — the pin is not vacuous.
    it.each([
      ['null', null, null],
      ['undefined', undefined, null],
      ['a negative number', -1, null],
      ['the legal 0 boundary', 0, 1],
    ])('slot refund guard on a stored count of %s', async (_label, badValue, expectedWrite) => {
      stubSlotRead(badValue);

      const { savedCallback, addEventListenerSpy, removeEventListenerSpy } =
        await armListener(makeAction(), makeSpellBreakerStats());

      await savedCallback({ detail: { promptId: PROMPT_ID, success: true } });

      // Guard actually consulted the exact slot key
      expect(getRuntimeValue).toHaveBeenCalledWith('TestCaster', SLOT_KEY);
      if (expectedWrite == null) {
        // Bad reading must never reach the ledger
        expect(saveSlotCalls()).toHaveLength(0);
      } else {
        expect(setRuntimeValue).toHaveBeenCalledWith('TestCaster', SLOT_KEY, expectedWrite, campaignName);
      }

      // Success branch completed — one-shot listener disarmed itself
      expect(removeEventListenerSpy).toHaveBeenCalledWith('save-result', savedCallback);

      addEventListenerSpy.mockRestore();
      removeEventListenerSpy.mockRestore();
    });
  });
});