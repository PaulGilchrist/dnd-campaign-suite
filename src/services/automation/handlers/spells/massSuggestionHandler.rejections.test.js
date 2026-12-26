// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── PAIR seam map — massSuggestionHandler.js ─────────────────────────────
// Subject is LIVE: automation/index.js imports `handle` (l.237) and registers
// it as `mass_suggestion` in the dispatch table (l.551); the dispatcher
// catches handler rejections (index.js l.719-725) and surfaces them as
// 'Failed to execute' popups. Also reached via massSuggestionService.js →
// executeAutomation and automationRouter.js ('mass_suggestion' area list).
//
// THIS FILE — REJECTIONS lane of the massSuggestion pair;
// massSuggestionHandler.test.js owns happy orchestration (prompt counts,
// maxTargets, charmed dedupe, expiration canon, exact log payload shapes,
// rollback header, summary toContain pins, null-context refusal).
//
// THIS FILE pins:
//   • the WHOLE addEntry lane with EVERY log rejecting: all THREE call-site
//     catches (ability_use / save_result / condition) fire — 8 console logs
//     with the exact prefix '[massSuggestion] Error:' — flow completes,
//     combat state (charmed writes, expirations, ledger) lands intact, and
//     the summary full-string template (owned here; the sibling stays
//     toContain)
//   • thrown deps REJECT handle by contract — only addEntry is swallowed:
//     buildSaveDc / getCombatContext / storeSpellLastAttack /
//     createSaveListener throws propagate to the dispatcher, each with a
//     no-side-effect-past-abort-point guard (one parameterized table), and
//     a rejected save promise propagates mid-loop (later targets
//     never prompted)
//   • refusal popup variant (creatures: []) never arms store/log/save
//     (the sibling owns the null-context variant)
//   • addTargetResult rejection aborts AFTER the charmed runtime write on
//     the failure path (asymmetric pinned contract — the rollback ledger
//     failing does not roll back the applied condition)
//   • rollback ledger payload exact shapes incl. the roll/total ?? 0
//     defaults — both legs in one mixed-save run
// No savePrompt teardown pins: prompts are entirely behind the mocked
// createSaveListener seam. No game timers — resolved/rejected promise stubs
// awaited inline only.
// ─────────────────────────────────────────────────────────────────────────

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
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

// B2-4 charm-immunity-service-law: the oracle is mocked wholesale (false default)
// so the handler's per-target gate consult never reaches the real getMonsterData
// in this rejection-lane test env. The gate's immune/auto-success face is owned
// by massSuggestionHandler.test.js; charmImmunity.test.js owns the oracle faces.
// Ruling 5.7 adds the 2024 general condition-immunity face (isConditionImmune2024)
// to the same import surface — same false-default discipline.
vi.mock('../../../rules/features/charmImmunity.js', () => ({
  isCharmedImmune: vi.fn(() => Promise.resolve(false)),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './massSuggestionHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const LOG_PREFIX = '[massSuggestion] Error:';
const PROMPT_PREFIX = 'ms-';
const TARGETS = ['Goblin', 'Orc', 'Bugbear', 'Kobold'];

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 15,
    proficiency: 6,
    abilities: [{ name: 'Charisma', bonus: 5 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Mass Suggestion',
    automation: {
      type: 'mass_suggestion',
      saveType: 'WIS',
      saveDc: 'spell_save_dc',
      range: '60 feet',
      duration: '24 hours',
      maxTargets: 12,
      ...automation,
    },
  };
}

const baseCombatContext = {
  creatures: [
    ...TARGETS.map(name => ({ name, type: 'monster', currentHp: 5, maxHp: 7 })),
    { name: 'TestCaster', gridX: 5, gridY: 10 },
  ],
  players: [
    { name: 'TestCaster', gridX: 5, gridY: 10 },
  ],
  placedItems: [],
};

// Per-target promptIds let log pins be keyed by target identity.
// saveOutcomeByTarget maps targetName → boolean (default false = charmed).
function stubSaves(saveOutcomeByTarget = {}) {
  createSaveListener.mockImplementation((_campaign, config) => ({
    promptId: `${PROMPT_PREFIX}${config.targetName}`,
    promise: Promise.resolve({ success: saveOutcomeByTarget[config.targetName] === true }),
  }));
}

const logCallsOfType = type => addEntry.mock.calls.filter(call => call[1]?.type === type);

function charmedWrites() {
  return setRuntimeValue.mock.calls.filter(
    call => call[1] === 'activeConditions' && call[2].includes('charmed'),
  );
}

// Full-string own-composition pin of the handler's summary template.
function expectedSummary(affected, saved) {
  const results = affected.map(t => `${t} is Charmed by Mass Suggestion.`);
  return affected.length > 0
    ? `Mass Suggestion affects ${affected.length} creature(s). ${results.join(' ')} ${saved} creature(s) saved. Affected creatures are Charmed and pursue the suggested activity. The spell ends for a target if TestCaster or allies deal damage to it.`
    : `No creatures affected by Mass Suggestion. ${saved} creature(s) saved.`;
}

// ── Tests ──────────────────────────────────────────────────────

describe('massSuggestionHandler — rejection/error lane', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    // mockReset (not clearAllMocks) also drains queued once-implementations
    // so a rejection queued by one test can never leak into the next.
    getCombatContext.mockReset().mockResolvedValue(baseCombatContext);
    buildSaveDc.mockReset().mockReturnValue(16);
    getRuntimeValue.mockReset().mockReturnValue([]);
    setRuntimeValue.mockReset();
    addExpiration.mockReset();
    storeSpellLastAttack.mockReset();
    addTargetResult.mockReset().mockResolvedValue(undefined);
    addEntry.mockReset().mockResolvedValue(undefined);
    createSaveListener.mockReset();
    stubSaves();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('addEntry: every log rejecting across mixed saves — all three call-site catches fire, combat state lands intact', async () => {
    const err = new Error('log error');
    stubSaves({ Orc: true, Kobold: true }); // Goblin, Bugbear fail save
    addEntry.mockRejectedValue(err); // ALL logs reject

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    // All three call sites (4 ability_use + 2 save_result + 2 condition)
    // attempted their log and its rejection reached that site's catch —
    // a missing .catch anywhere would drop the console count below 8.
    expect(addEntry).toHaveBeenCalledTimes(8);
    expect(consoleErrorSpy).toHaveBeenCalledTimes(8);
    consoleErrorSpy.mock.calls.forEach(call => {
      expect(call).toEqual([LOG_PREFIX, err]);
    });

    // Flow completed past every failed log: exactly the two FAILED targets
    // charmed — saved targets never touched the condition store...
    expect(charmedWrites().map(call => call[0])).toEqual(['Goblin', 'Bugbear']);
    expect(addExpiration).toHaveBeenCalledTimes(2);
    // ...and the rollback ledger holds all four targets, legs split.
    expect(addTargetResult).toHaveBeenCalledTimes(4);
    const recorded = addTargetResult.mock.calls.map(call => call[1]);
    expect(recorded.filter(r => r.saveResult === 'success')).toHaveLength(2);
    expect(recorded.filter(r => r.saveResult === 'failure')).toHaveLength(2);

    // Loop fully completed — full-string summary pin (template owner)
    expect(result.payload.description).toBe(expectedSummary(['Goblin', 'Bugbear'], 2));
  });

  // Only addEntry is swallowed — everything else must reach the dispatcher
  // (index.js l.719-725) so it can surface "Failed to execute".
  it.each([
    {
      name: 'buildSaveDc throws',
      arm: () => buildSaveDc.mockImplementationOnce(() => { throw new Error('dc failed'); }),
      expected: 'dc failed',
      notCalled: [getCombatContext, storeSpellLastAttack, createSaveListener, addEntry],
    },
    {
      name: 'getCombatContext rejects',
      arm: () => getCombatContext.mockRejectedValueOnce(new Error('context unavailable')),
      expected: 'context unavailable',
      notCalled: [storeSpellLastAttack, createSaveListener, addEntry],
    },
    {
      name: 'storeSpellLastAttack throws',
      arm: () => storeSpellLastAttack.mockImplementationOnce(() => { throw new Error('rollback store failed'); }),
      expected: 'rollback store failed',
      notCalled: [createSaveListener, addEntry],
    },
    {
      name: 'createSaveListener throws',
      arm: () => createSaveListener.mockImplementationOnce(() => { throw new Error('prompt failed'); }),
      expected: 'prompt failed',
      notCalled: [addEntry, addTargetResult, setRuntimeValue],
    },
  ])('thrown dep: rejects when $name — nothing past the abort point executes', async ({ arm, expected, notCalled }) => {
    arm();

    await expect(handle(makeAction(), makePlayerStats(), campaignName, null))
      .rejects.toThrow(expected);

    notCalled.forEach(mock => expect(mock).not.toHaveBeenCalled());
  });

  it('rejects when a save promise rejects — leg skipped, later targets never prompted', async () => {
    const err = new Error('save prompt rejected');
    createSaveListener.mockImplementation((_campaign, config) => ({
      promptId: `${PROMPT_PREFIX}${config.targetName}`,
      promise: config.targetName === 'Goblin'
        ? Promise.reject(err)
        : Promise.resolve({ success: false }),
    }));

    await expect(handle(makeAction(), makePlayerStats(), campaignName, null))
      .rejects.toThrow('save prompt rejected');

    // ability_use DID post (fire-and-forget, resolved); the leg did not run
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      promptId: `${PROMPT_PREFIX}Goblin`,
    }));
    expect(addTargetResult).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // Loop aborted — Orc/Bugbear/Kobold never got a prompt
    expect(createSaveListener).toHaveBeenCalledTimes(1);
  });

  it('refusal popup for an empty creatures array has zero side effects (null-context shape lives in the sibling)', async () => {
    getCombatContext.mockResolvedValueOnce({ creatures: [], players: [], placedItems: [] });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Mass Suggestion',
        description: 'No creatures in combat. Mass Suggestion has no effect.',
      },
    });
    expect(storeSpellLastAttack).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('addTargetResult rejection on the FAILURE leg aborts AFTER the charmed write — pinned asymmetric contract', async () => {
    addTargetResult.mockRejectedValueOnce(new Error('rollback failed')); // Goblin's failure leg

    await expect(handle(makeAction(), makePlayerStats(), campaignName, null))
      .rejects.toThrow('rollback failed');

    // charmed was written BEFORE the ledger write (massSuggestionAffectedLeg:
    // setRuntimeValue precedes `await addTargetResult`): a ledger failure
    // does NOT roll back the applied
    // condition. Pinned current contract — flagged if reviewers want
    // atomic rollback.
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Goblin',
      'activeConditions',
      ['charmed'],
      campaignName,
    );
    // Aborted before the condition log and expiration for Goblin...
    expect(logCallsOfType('condition')).toHaveLength(0);
    expect(addExpiration).not.toHaveBeenCalled();
    // ...and the loop aborted — no further targets prompted
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    // Only the (resolved) ability_use log exists
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('rollback ledger: exact entry shapes for BOTH legs in one mixed run — roll/total default to 0', async () => {
    stubSaves({ Goblin: true }); // Goblin succeeds; Orc/Bugbear/Kobold fail

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    const entryFor = name => addTargetResult.mock.calls.find(call => call[1].targetName === name)[1];
    expect(entryFor('Goblin')).toEqual({
      targetName: 'Goblin',
      saveResult: 'success',
      roll: 0,
      total: 0,
      conditions: [],
      appliedDamage: 0,
    });
    expect(entryFor('Orc')).toEqual({
      targetName: 'Orc',
      saveResult: 'failure',
      roll: 0,
      total: 0,
      conditions: ['charmed'],
      appliedDamage: 0,
    });
  });
});