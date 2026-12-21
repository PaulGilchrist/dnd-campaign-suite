// @maintained-by-ai 2026-12-11
// # suggestionHandler — Suggestion (SP-113): single-target WIS save, dcSuccess 'none', Charmed
// on fail, damage-break ender. NOT a delegation shell — unlike the charmMonster/charmPerson pair
// (#1883 shells over charmSpellUtils), this module imports NO charmSpellUtils: it is its own
// canonical home, so full inline pins stay. massSuggestion is a DISTINCT module (multi-target
// orchestration) owned by its own pair of test files — nothing here is mirrored there, and this
// file is suggestionHandler's ONLY coverage (grep-verified 2026-12-11).
//
// Caller liveness: automation/index.js imports handle as handleSuggestion → HANDLER_MAP
// suggestion → executeHandler dynamic dispatch. Spell rows ship in BOTH rulesets
// (public/data/spells.json + public/data/2024/spells.json) — one shared handler, dual-ruleset
// by design.
//
// Rollback ledger: storeSpellLastAttack fires BEFORE the target guard, so the ledger is stamped
// even on a targetless attempt (pinned); addTargetResult pins exact success/failure ledger
// payloads with conditions [] vs ['charmed'] — the ledger/condition coherence seam.
//
// DC provenance decoy: automation.saveDc is 15 in every fixture but the handler takes its dc
// ONLY from buildSaveDc (mocked 17) — every downstream saveDc pin reads 17, proving provenance.
//
// Duration (G2 concentration backstop, owner ruling 2026-11-29): the handler parses its
// disk-authored 'Up to 8 hours' at cast time through the REAL clauseDurationClock (deliberately
// unmocked) ⇒ {rounds: 4800, until: 'rest'} — the hour-scale rung of the elapsed-time ladder
// (a short OR long rest sweeps it; an initiative roll never does). Concentration remains the
// primary ender downstream; the handler itself sets no timer and never reads auto.duration.
//
// Trim map (2026-12-11, 18 → 10): pre-save wiring (resolveTarget args + ledger stamp + exact
// save-prompt contract) folded into one test; the success path (popup + ledger + save_result +
// exact ability_use + no-write negative pins) folded into one; the failure side effects
// (backstop clock + condition log + ledger + save_result + popup) folded into one; the two
// addEntry-rejection path tests folded into one (success 2 caught errors, then failure +3);
// stale 'NO duration' expiration name corrected to the 4800-round 'rest' backstop pin. Kept
// one-test-per-unique-lane: targetless guard, custom-name parameterization, charmed condition
// legs (fresh + dedupe/preserve), missing-automation and non-array-condition crash guards,
// heightened disadvantage.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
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

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

// B2-4 charm-immunity-service-law: the oracle is mocked wholesale here — this
// file owns the handler's CONSULTATION of the gate (immune → auto-success), not
// the oracle's two faces (charmImmunity.test.js owns those). Default false keeps
// every pre-existing pin byte-identical (resetAllMocks restores this factory impl).
// Ruling 5.7 adds the 2024 general condition-immunity face (isConditionImmune2024)
// to the same import surface — same false-default discipline.
vi.mock('../../../rules/features/charmImmunity.js', () => ({
  isCharmedImmune: vi.fn(() => Promise.resolve(false)),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

import { handle } from './suggestionHandler.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { isCharmedImmune, isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const campaignName = 'test-campaign';

// buildSaveDc returns 17 while fixtures carry automation.saveDc 15 — the decoy that proves every
// downstream dc is buildSaveDc-derived.
function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

// Lane convention: merges top-level AND automation overrides.
function makeAction(overrides = {}) {
  return {
    name: 'Suggestion',
    ...overrides,
    automation: { type: 'suggestion', saveType: 'WIS', saveDc: 15, ...overrides.automation },
  };
}

function setupBaseMocks(saveResult = { success: true }) {
  resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
  buildSaveDc.mockReturnValue(17);
  createSaveListener.mockReturnValue({
    promptId: 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  });
}

function setupRejectingAddEntry() {
  addEntry.mockImplementation(() => Promise.reject(new Error('log error')));
}

function spyConsoleError() {
  return vi.spyOn(console, 'error').mockImplementation(() => {});
}

describe('suggestionHandler.handle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns honest popup without raising a save prompt when no target name resolves', async () => {
    // Both legs of the !targetName guard: null targetInfo and target-without-name.
    resolveTarget.mockResolvedValueOnce(null);
    const first = await handle(makeAction(), makePlayerStats(), campaignName, null);
    resolveTarget.mockResolvedValueOnce({ target: {} });
    const second = await handle(makeAction(), makePlayerStats(), campaignName, null);

    for (const result of [first, second]) {
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Suggestion',
          description: 'No target selected. Suggestion has no effect.',
        },
      });
    }
    expect(createSaveListener).not.toHaveBeenCalled();
    // Ledger honesty: the attempt is still stamped before the guard (rollback lane).
    expect(storeSpellLastAttack).toHaveBeenCalledTimes(2);
  });

  it('wires the pre-save lane: resolveTarget args, rollback ledger stamp, and the exact save-prompt contract', async () => {
    setupBaseMocks();

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(resolveTarget).toHaveBeenCalledWith(campaignName, 'TestCaster');
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
      casterName: 'TestCaster',
      spellName: 'Suggestion',
      saveType: 'WIS',
      saveDc: 17,
      attackScope: 'single',
    });
    // dcSuccess 'none' + condition 'charmed' are the spell's contract; disadvantage:false also
    // pins the falsy-metamagic leg (the heightened-true leg has its own test below).
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveType: 'WIS',
      saveDc: 17,
      dcSuccess: 'none',
      disadvantage: false,
      condition: 'charmed',
    });
  });

  // ── B2-4 charm-immunity-service-law (W12(a) precedent) ─────────────────────
  it('a charm-immune target AUTOMATICALLY SUCCEEDS — no save prompt, save_result success + null-roll ledger, immune popup, NO charmed/expiration write', async () => {
    setupBaseMocks();
    isCharmedImmune.mockResolvedValue(true);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

    // The oracle is consulted with the resolved target row + the transported roster (5th arg).
    expect(isCharmedImmune).toHaveBeenCalledWith({ name: 'Goblin' }, [{ name: 'Goblin' }]);
    // No save prompt is armed for an immune target.
    expect(createSaveListener).not.toHaveBeenCalled();
    // Auto-success ledger + save_result (roll/total null — no roll occurred).
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: null,
      total: null,
      conditions: [],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      rollType: 'save-suggestion',
      targetName: 'Goblin',
      success: true,
      description: 'Goblin automatically succeeds on the save against Suggestion (immune to being charmed).',
    }));
    // NO charmed condition write, NO expiration.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    // Honest immune popup.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Suggestion',
        description: 'Goblin is immune to being charmed — Suggestion has no effect.',
      },
    });
  });

  it('FALSIFIER: a NON-immune target takes the normal save (oracle false → prompt armed, charmed on fail)', async () => {
    setupBaseMocks({ success: false });
    isCharmedImmune.mockResolvedValue(false);
    getRuntimeValue.mockReturnValue([]);

    await handle(makeAction(), makePlayerStats(), campaignName, null, []);

    expect(isCharmedImmune).toHaveBeenCalled();
    expect(createSaveListener).toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
  });

  // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity rule ──
  it('a 2024 Charmed-immune target AUTOMATICALLY SUCCEEDS — no save prompt, save_result success + null-roll ledger, immune popup, NO charmed/expiration write', async () => {
    setupBaseMocks();
    // The 5e clause gate stays dark for a 2024 target (is5eCharmContext skips);
    // the ruling-5.7 general-rule oracle is the enforcing face.
    isCharmedImmune.mockResolvedValue(false);
    isConditionImmune2024.mockResolvedValue(true);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

    // The oracle is consulted with the resolved target row + roster + the condition
    // THIS effect imposes ('charmed') — the general oracle, not a charm reimplementation.
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [{ name: 'Goblin' }], 'charmed');
    // No save prompt is armed for an immune target.
    expect(createSaveListener).not.toHaveBeenCalled();
    // Auto-success ledger + save_result (roll/total null — no roll occurred), mirroring
    // the 5e gate's face exactly; the description names the GENERAL-RULE basis.
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: null,
      total: null,
      conditions: [],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      rollType: 'save-suggestion',
      targetName: 'Goblin',
      success: true,
      description: 'Goblin automatically succeeds on the save against Suggestion (immune to the Charmed condition).',
    }));
    // NO charmed condition write, NO expiration — the suppressed imposition leaves
    // the same honest trace the charm gate leaves (zero silent skips).
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    // Honest immune popup.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Suggestion',
        description: 'Goblin is immune to the Charmed condition — Suggestion has no effect.',
      },
    });
  });

  it('FALSIFIER (5e byte-identical): a 5e target with NEITHER gate firing takes the normal save — the 2024 oracle never suppresses a 5e roll', async () => {
    setupBaseMocks({ success: false });
    isCharmedImmune.mockResolvedValue(false);
    isConditionImmune2024.mockResolvedValue(false);
    getRuntimeValue.mockReturnValue([]);

    await handle(makeAction(), makePlayerStats(), campaignName, null, []);

    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'charmed');
    expect(createSaveListener).toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
  });

  it('tracks a custom action.name through abilityName, ledger spellName and popup name while the prose stays literal', async () => {
    setupBaseMocks({ success: false });
    getRuntimeValue.mockReturnValue([]);

    const ps = makePlayerStats({ name: 'WizardX' });
    const result = await handle(makeAction({ name: 'My Suggestion' }), ps, campaignName, null);

    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      spellName: 'My Suggestion',
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'WizardX',
      abilityName: 'My Suggestion',
      description: 'WizardX casts Suggestion on Goblin! Goblin must make a WIS save (DC 17) or become Charmed.',
    }));
    expect(result.payload.name).toBe('My Suggestion');
    expect(result.payload.description).toBe(
      'Goblin failed WIS save and is Charmed by Suggestion. The Charmed target pursues the suggested course of activity. The spell ends if WizardX or allies deal damage to the target.'
    );
  });

  it('on a successful save: exact ability_use + save_result entries and ledger, verbatim popup, and NO condition/expiration writes', async () => {
    setupBaseMocks({ success: true });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Suggestion',
      description: 'TestCaster casts Suggestion on Goblin! Goblin must make a WIS save (DC 17) or become Charmed.',
      promptId: 'test-prompt-id',
    });
    // Missing roll/total on the save result default to 0.
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: 0,
      total: 0,
      conditions: [],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-suggestion',
      targetName: 'Goblin',
      saveDc: 17,
      saveType: 'WIS',
      success: true,
      description: 'Goblin succeeded on WIS save against Suggestion.',
    });
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Suggestion',
        description: 'Goblin succeeded on WIS save against Suggestion.',
      },
    });
    // A success charms nobody: no state writes and no condition log entry at all.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    const types = addEntry.mock.calls.map(call => call[1].type);
    expect(types).toEqual(['ability_use', 'save_result']);
  });

  it('on a failed save: writes charmed onto the target through the runtime store (fresh and dedupe/preserve legs)', async () => {
    setupBaseMocks({ success: false });
    getRuntimeValue.mockReturnValue([]);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(getRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);

    // Uppercase 'CHARMED' filtered case-insensitively; 'frightened' preserved; append order held.
    getRuntimeValue.mockReturnValue(['CHARMED', 'frightened']);
    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(setRuntimeValue).toHaveBeenLastCalledWith('Goblin', 'activeConditions', ['frightened', 'charmed'], campaignName);
  });

  it('on a failed save: arms the 8-hour backstop clock (4800 rounds, rest-swept) and logs condition + save_result + ledger + popup exactly', async () => {
    setupBaseMocks({ success: false });
    getRuntimeValue.mockReturnValue([]);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestCaster',
      targetName: 'Goblin',
      effects: [{ type: 'charmed', condition: 'charmed' }],
      campaignName,
      rounds: 4800,
      until: 'rest',
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'condition',
      action: 'applied',
      characterName: 'Goblin',
      condition: 'Charmed',
      reason: 'Suggestion spell',
      note: 'Goblin is Charmed by Suggestion and pursues the suggested course of activity. The spell ends if TestCaster or allies deal damage to the target.',
      timestamp: expect.any(Number),
    });
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'failure',
      roll: 0,
      total: 0,
      conditions: ['charmed'],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-suggestion',
      targetName: 'Goblin',
      saveDc: 17,
      saveType: 'WIS',
      success: false,
      description: 'Goblin failed WIS save against Suggestion and is Charmed.',
    });
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Suggestion',
        description: 'Goblin failed WIS save and is Charmed by Suggestion. The Charmed target pursues the suggested course of activity. The spell ends if TestCaster or allies deal damage to the target.',
      },
    });
  });

  it('never breaks the flow when addEntry rejects (success 2 caught errors, failure +3; charmed write still lands)', async () => {
    const consoleSpy = spyConsoleError();
    setupRejectingAddEntry();
    setupBaseMocks({ success: true });

    const successResult = await handle(makeAction(), makePlayerStats(), campaignName, null);

    // ability_use + save_result both reject → exactly 2 caught errors.
    expect(consoleSpy).toHaveBeenCalledTimes(2);
    expect(consoleSpy).toHaveBeenCalledWith('[suggestion] Error:', expect.any(Error));
    expect(successResult.payload.description).toBe('Goblin succeeded on WIS save against Suggestion.');

    setupBaseMocks({ success: false });
    getRuntimeValue.mockReturnValue([]);
    const failureResult = await handle(makeAction(), makePlayerStats(), campaignName, null);

    // ability_use + condition + save_result all reject → 3 more, 5 total.
    expect(consoleSpy).toHaveBeenCalledTimes(5);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
    expect(addExpiration).toHaveBeenCalledTimes(1);
    expect(failureResult.payload.description).toContain('Charmed by Suggestion');
    consoleSpy.mockRestore();
  });

  it('defaults missing automation to {} into buildSaveDc', async () => {
    // The automation || {} guard is load-bearing: buildSaveDc reads auto.saveDc and would throw
    // on undefined.
    resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    buildSaveDc.mockReturnValue(10);
    createSaveListener.mockReturnValue({
      promptId: 'test-prompt-id',
      promise: Promise.resolve({ success: false }),
    });
    getRuntimeValue.mockReturnValue([]);

    const ps = makePlayerStats();
    const result = await handle({ name: 'Suggestion' }, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(buildSaveDc).toHaveBeenCalledWith({}, ps);
  });

  it('defaults non-array stored conditions to empty (undefined and junk legs)', async () => {
    setupBaseMocks({ success: false });

    getRuntimeValue.mockReturnValue(undefined);
    await handle(makeAction(), makePlayerStats(), campaignName, null);
    expect(setRuntimeValue).toHaveBeenLastCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);

    getRuntimeValue.mockReturnValue('not-an-array');
    await handle(makeAction(), makePlayerStats(), campaignName, null);
    expect(setRuntimeValue).toHaveBeenLastCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
  });

  it('heightened spell forces disadvantage on the save prompt', async () => {
    setupBaseMocks({ success: false });
    getRuntimeValue.mockReturnValue([]);

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      disadvantage: true,
    }));
  });
});