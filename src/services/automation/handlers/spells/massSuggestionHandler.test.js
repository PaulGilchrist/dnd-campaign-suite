// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── PAIR seam map — massSuggestionHandler.js ─────────────────────────────
// Subject is LIVE (verified this lane): automation/index.js imports `handle`
// (l.241) and registers it as `mass_suggestion` in the dispatch table
// (l.575); the dispatcher awaits it inside try/catch (l.742-748) so handler
// rejections surface as 'Failed to execute' popups. Also reached via
// automationRouter.js ('mass_suggestion' area list, l.190), modalSpells.js
// pay-at-confirm action builder (l.50), massSuggestionService.js
// → executeAutomation, and useSpellMetamagicGates.js (l.127) gate.
//
// THIS FILE — HAPPY-PATH orchestration lane of the massSuggestion pair;
// massSuggestionHandler.rejections.test.js owns the rejection/error lane.
//
// THIS FILE pins (canon):
//   • area enumeration: caster excluded by name, first-N slice, DEFAULT cap
//     of 12 exercised with 13 candidates (the real || 12 branch, not a
//     vacuous 4-under-cap re-run of the limit test)
//   • per-target WIS prompt configs as EXACT strict call-tables, incl. the
//     dead heightenTarget byte inert (B7-A #30/S268)
//   • charmed runtime writes canon: fresh ['charmed'], dedupe-by-move-to-end
//     (filter-then-append), case-insensitive replace, non-array stored-value
//     guard; addExpiration registration as a strict table (finite 14,400
//     rounds + derived until:'longRest' — the sweep-queue DRAIN/maturity
//     semantics of that row shape are owned by expirationQueue.test.js)
//   • own-composition full-string pins of the LOG lane (ability_use,
//     save_result incl. its characterName-caster quirk, condition note) —
//     the companion owns the SUMMARY full-string, so every summary pin here
//     stays toContain to avoid double-owning the template
//   • storeSpellLastAttack aoe header exact payload, called once and BEFORE
//     the first prompt arms
//   • popup envelope exact keys with a partial-description matcher
//   • null-context refusal shape (companion explicitly defers it here; it
//     owns the creatures:[] refusal instead)
//   • action.name verbatim propagation + no-automation-object default flow
//
// EXACT-SHAPE OWNERSHIP SPLIT (recorded decision): the charmed write and
// addExpiration exact shapes are CANON HERE on their happy path; the
// companion's identical shape pins are landing evidence on rejection paths
// ("the write still happened despite the failed log"), not shape ownership.
// The summary template is the mirror image: full-string there, toContain
// here.
// Concentration note: the subject never writes a concentration store — its
// duration lane is addExpiration; pinned here as the registration canon.
// No game timers: prompt stubs are inline-resolved promises, awaited only;
// Date.now() inside the condition log is pinned expect.any(Number).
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
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// B2-4 charm-immunity-service-law: the oracle is mocked wholesale here — this
// file owns the handler's CONSULTATION of the gate (immune → auto-succeed), not
// the oracle's two faces (charmImmunity.test.js owns those). The beforeEach
// re-stubs it to false so a gate test's true never leaks. Ruling 5.7 adds the
// 2024 general condition-immunity face (isConditionImmune2024) to the same
// import surface — same false-default discipline (re-stubbed below).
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
import { isCharmedImmune, isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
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

// Shallow-merges automation overrides onto the real spell defaults (top-level
// action fields are overridden via object spread at the call site) — the
// merge is intentional so each test varies exactly one knob.
function makeAction(automation = {}, name = 'Mass Suggestion') {
  return {
    name,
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

// The one canonical per-target prompt config (buildSaveDc stub returns 16).
// Every strict call-table in this file is composed from this helper so the
// shape lives in exactly one place. (B7-A #30/S268: the dead heightenTarget
// disadvantage key is gone — the handler no longer emits it.)
const promptConfig = (targetName) => ({
  targetName,
  saveType: 'WIS',
  saveDc: 16,
  dcSuccess: 'none',
  condition: 'charmed',
});

// Per-target promptIds keep ability_use pins keyed by target identity.
// saveOutcomeByTarget maps targetName → boolean (default false = fails).
function stubSaves(saveOutcomeByTarget = {}) {
  createSaveListener.mockImplementation((_campaign, config) => ({
    promptId: `${PROMPT_PREFIX}${config.targetName}`,
    promise: Promise.resolve({ success: saveOutcomeByTarget[config.targetName] === true }),
  }));
}

const allTargets = outcome => Object.fromEntries(TARGETS.map(t => [t, outcome]));

const logCallsOfType = type => addEntry.mock.calls.filter(call => call[1]?.type === type);

const promptTargets = () => createSaveListener.mock.calls.map(call => call[1].targetName);

const conditionTargets = () => logCallsOfType('condition').map(call => call[1].characterName);

function charmedWrites() {
  return setRuntimeValue.mock.calls.filter(
    call => call[1] === 'activeConditions' && call[2].includes('charmed'),
  );
}

// LANE G1 (owner ruling D4=A 2026-11-29): disk '24 hours' c:false ⇒ day-scale
// ladder class — the handler registers FINITE 14,400 rounds with the DERIVED
// until:'longRest' marker (durationLadder.js sweepClassForRounds, real module).
// Only the registration table is pinned here; drain/maturity semantics of the
// resulting queue row belong to expirationQueue.test.js.
const expirationTable = targetNames => targetNames.map(targetName => [{
  attackerName: 'TestCaster',
  targetName,
  effects: [{ type: 'charmed', condition: 'charmed' }],
  campaignName,
  rounds: 14400,
  until: 'longRest',
}]);

// ── Tests ──────────────────────────────────────────────────────

describe('massSuggestionHandler — happy-path orchestration lane', () => {
  beforeEach(() => {
    // mockReset (not clearAllMocks) drains queued implementations so a stub
    // from one test can never leak into the next; every dep is then
    // re-stubbed to the happy-path default (all saves FAIL, full context).
    getCombatContext.mockReset().mockResolvedValue(baseCombatContext);
    buildSaveDc.mockReset().mockReturnValue(16);
    getRuntimeValue.mockReset().mockReturnValue([]);
    setRuntimeValue.mockReset();
    addExpiration.mockReset();
    storeSpellLastAttack.mockReset();
    addTargetResult.mockReset().mockResolvedValue(undefined);
    addEntry.mockReset().mockResolvedValue(undefined);
    createSaveListener.mockReset();
    // B2-4: re-stub the charm-immunity oracle to the non-immune default so a
    // gate test's mockResolvedValue(true) never leaks into the next test.
    // Ruling 5.7: the 2024 general-rule oracle gets the same re-stub discipline.
    isCharmedImmune.mockReset().mockResolvedValue(false);
    isConditionImmune2024.mockReset().mockResolvedValue(false);
    stubSaves();
  });

  describe('area enumeration', () => {
    it('prompts every non-caster creature once, in combat order, with the exact WIS save config', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(createSaveListener.mock.calls).toEqual(TARGETS.map(targetName => [
        campaignName,
        promptConfig(targetName),
      ]));
    });

    it('caps at automation.maxTargets, keeping the first N in enumeration order', async () => {
      await handle(makeAction({ maxTargets: 2 }), makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenCalledTimes(2);
      expect(promptTargets()).toEqual(['Goblin', 'Orc']);
    });

    it('defaults the cap to 12 with 13 candidates — real || 12 branch, first 12 prompted', async () => {
      const thirteen = Array.from({ length: 13 }, (_, i) => ({
        name: `Mob${i + 1}`,
        type: 'monster',
        currentHp: 5,
        maxHp: 7,
      }));
      getCombatContext.mockResolvedValueOnce({
        creatures: [...thirteen, { name: 'TestCaster', gridX: 5, gridY: 10 }],
        players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
        placedItems: [],
      });

      await handle(makeAction({ maxTargets: undefined }), makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenCalledTimes(12);
      expect(promptTargets()).toEqual(thirteen.slice(0, 12).map(c => c.name));
    });

    it('a caster-only table prompts nothing, writes nothing, yet still arms the rollback header', async () => {
      getCombatContext.mockResolvedValueOnce({
        creatures: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
        players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
        placedItems: [],
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Passes the creatures.length guard but the caster filter empties the
      // target list: the header lands (it precedes enumeration), saves do not.
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(charmedWrites()).toHaveLength(0);
      expect(addExpiration).not.toHaveBeenCalled();
      expect(addTargetResult).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(storeSpellLastAttack).toHaveBeenCalledTimes(1);
      expect(result.payload.description).toContain('No creatures affected');
      expect(result.payload.description).toContain('0 creature(s) saved');
    });
  });

  describe('per-target save prompts', () => {
    it('dead heightenTarget byte never reaches the prompts — strict table, identical configs (B7-A #30/S268)', async () => {
      const action = makeAction();
      action.metaCtx = { heightenTarget: 'Goblin' };

      await handle(action, makePlayerStats(), campaignName, null);

      // The live lane is the modalSpells intercept (no metaCtx on the modal
      // descriptor; the heighten face is modal-local) — so even when a fixture
      // stamps the dead byte, EVERY row carries the identical exact config
      // with NO disadvantage key.
      expect(createSaveListener.mock.calls).toEqual(TARGETS.map(targetName => [
        campaignName,
        promptConfig(targetName),
      ]));
    });

    it('logs an exact ability_use entry per target wired to that target prompt promptId', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const abilityLogs = logCallsOfType('ability_use');
      expect(abilityLogs).toHaveLength(4);
      expect(abilityLogs.map(call => call[1].promptId))
        .toEqual(TARGETS.map(t => `${PROMPT_PREFIX}${t}`));
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Mass Suggestion',
        description: 'TestCaster casts Mass Suggestion! Goblin must make a WIS save (DC 16) or become Charmed.',
        promptId: `${PROMPT_PREFIX}Goblin`,
      });
    });
  });

  describe('failed-save leg — charmed canon', () => {
    it('writes fresh charmed, registers expiration per target, logs the exact condition note', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'activeConditions',
        ['charmed'],
        campaignName,
      );
      expect(charmedWrites()).toHaveLength(4);
      // Expiration is the subject duration lane (no concentration store write
      // exists on this handler) — registration strict table over all targets.
      expect(addExpiration.mock.calls).toEqual(expirationTable(TARGETS));

      const conditionLogs = logCallsOfType('condition');
      expect(conditionLogs).toHaveLength(4);
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: 'Goblin',
        condition: 'Charmed',
        reason: 'Mass Suggestion spell',
        note: 'Goblin is Charmed by Mass Suggestion and pursues the suggested course of activity. The spell ends if TestCaster or allies deal damage to the target.',
        timestamp: expect.any(Number),
      });
    });

    it.each([
      {
        name: 'dedupes a stored charmed by moving it to the end (filter-then-append)',
        stored: ['charmed', 'frightened'],
        expected: ['frightened', 'charmed'],
      },
      {
        name: 'replaces a capitalized stored Charmed case-insensitively',
        stored: ['Charmed', 'frightened'],
        expected: ['frightened', 'charmed'],
      },
      {
        name: 'degrades a non-array stored value to a clean single-charmed write',
        stored: 'charmed',
        expected: ['charmed'],
      },
    ])('stored activeConditions — $name, one canonical write per target', async ({ stored, expected }) => {
      getRuntimeValue.mockReturnValue(stored);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'activeConditions',
        expected,
        campaignName,
      );
      // every target took the same shape
      charmedWrites().forEach(([, , conditions]) => {
        expect(conditions).toEqual(expected);
      });
    });
  });

  describe('saved-save leg', () => {
    it('all saves: zero condition writes, zero expirations, all-success ledger, exact save_result log', async () => {
      stubSaves(allTargets(true));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();

      // Ledger payload shapes belong to the rejections lane; here only the
      // happy-path leg routing is pinned.
      expect(addTargetResult).toHaveBeenCalledTimes(4);
      expect(addTargetResult.mock.calls.map(call => call[1].saveResult))
        .toEqual(TARGETS.map(() => 'success'));

      const saveLogs = logCallsOfType('save_result');
      expect(saveLogs).toHaveLength(4);
      // pinned quirk: characterName is the CASTER, target lives in targetName
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'save_result',
        characterName: 'TestCaster',
        rollType: 'save-mass-suggestion',
        targetName: 'Goblin',
        saveDc: 16,
        saveType: 'WIS',
        success: true,
        description: 'Goblin succeeded on WIS save against Mass Suggestion.',
      });
    });
  });

  describe('mixed saves — legs split per outcome', () => {
    it('failed targets charm, saved targets log saves — counts and lanes stay honest', async () => {
      stubSaves({ Orc: true, Kobold: true }); // Goblin, Bugbear fail

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(charmedWrites().map(call => call[0])).toEqual(['Goblin', 'Bugbear']);
      expect(addExpiration.mock.calls).toEqual(expirationTable(['Goblin', 'Bugbear']));
      expect(conditionTargets()).toEqual(['Goblin', 'Bugbear']);
      expect(logCallsOfType('save_result').map(call => call[1].targetName))
        .toEqual(['Orc', 'Kobold']);
      expect(addEntry).toHaveBeenCalledTimes(8); // 4 ability_use + 2 + 2

      // summary aggregation, lighter pins — the full string is owned by the
      // rejections lane's expectedSummary
      expect(result.payload.description).toContain('Mass Suggestion affects 2');
      expect(result.payload.description).toContain('2 creature(s) saved');
    });
  });

  describe('rollback header', () => {
    it('stores the exact aoe last-attack header once, before the first prompt arms', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(storeSpellLastAttack).toHaveBeenCalledTimes(1);
      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName: 'TestCaster',
        spellName: 'Mass Suggestion',
        saveType: 'WIS',
        saveDc: 16,
        attackScope: 'aoe',
      });
      expect(storeSpellLastAttack.mock.invocationCallOrder[0])
        .toBeLessThan(createSaveListener.mock.invocationCallOrder[0]);
    });
  });

  describe('popup composition & caller contract', () => {
    it('returns the automation_info envelope as exact keys, description matched loosely', async () => {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      // popup composition canon: exact envelope keys; the summary TEMPLATE
      // full-string is the rejections lane's, so description stays partial.
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Mass Suggestion',
          description: expect.stringContaining('Mass Suggestion affects 4'),
        },
      });
      expect(result.payload.description).toContain('Charmed');
    });

    it('refuses a null combat context with the exact refusal popup and zero side effects', async () => {
      getCombatContext.mockResolvedValueOnce(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      // null-context shape lives here (the rejections lane owns the
      // creatures:[] refusal variant).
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
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
    });

    it('propagates action.name verbatim into popup, ability log and rollback header — prose stays literal', async () => {
      const action = { ...makeAction(), name: 'My Mass Suggestion' };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.name).toBe('My Mass Suggestion');
      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        spellName: 'My Mass Suggestion',
      }));
      // pinned quirk: abilityName tracks action.name, but the description
      // prose is a literal 'Mass Suggestion' template
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        abilityName: 'My Mass Suggestion',
        description: 'TestCaster casts Mass Suggestion! Goblin must make a WIS save (DC 16) or become Charmed.',
      }));
    });

    it('runs the WIS/16 default flow for an action with no automation object', async () => {
      const ps = makePlayerStats();

      await handle({ name: 'Mass Suggestion' }, ps, campaignName, null);

      expect(buildSaveDc).toHaveBeenCalledWith({}, ps);
      // hardcoded WIS survives an empty automation bag — identical config table
      expect(createSaveListener.mock.calls).toEqual(TARGETS.map(targetName => [
        campaignName,
        promptConfig(targetName),
      ]));
    });
  });

  // ── B2-4 charm-immunity-service-law (W12(a) precedent) ─────────────────────
  describe('charm-immunity gate', () => {
    it('a charm-immune target AUTOMATICALLY SUCCEEDS (no prompt, save_result success + null-roll ledger, counted saved, NO charmed) while non-immune targets take the normal save', async () => {
      // Only Goblin is charm-immune; the oracle is consulted per target with the
      // cs row + the transported roster (5th arg).
      isCharmedImmune.mockImplementation(async (csCreature) => csCreature?.name === 'Goblin');

      await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

      // The oracle ran for the immune target with the transported roster.
      expect(isCharmedImmune).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), [{ name: 'Goblin' }]);
      // Goblin (immune) is NOT prompted; the non-immune targets are (combat order).
      expect(promptTargets()).not.toContain('Goblin');
      expect(promptTargets()).toEqual(['Orc', 'Bugbear', 'Kobold']);
      // Goblin auto-succeeds: save_result success + null-roll ledger.
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        rollType: 'save-mass-suggestion',
        targetName: 'Goblin',
        success: true,
        description: 'Goblin automatically succeeds on the save against Mass Suggestion (immune to being charmed).',
      }));
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Goblin',
        saveResult: 'success',
        roll: null,
        total: null,
        conditions: [],
      }));
      // NO charmed write for Goblin; the non-immune targets still fail (stubSaves
      // default) → charmed.
      expect(charmedWrites().map(c => c[0])).not.toContain('Goblin');
      expect(charmedWrites().map(c => c[0])).toEqual(['Orc', 'Bugbear', 'Kobold']);
    });

    // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity rule ──
    it('a 2024 Charmed-immune target AUTOMATICALLY SUCCEEDS (no prompt, save_result success + null-roll ledger, counted saved, NO charmed) while non-immune targets take the normal save', async () => {
      // The 5e clause gate stays dark (re-stubbed false); the ruling-5.7
      // general-rule oracle is the enforcing face. Only Goblin is immune, and
      // only to the condition THIS effect imposes ('charmed') — the oracle is
      // consulted per target with the cs row + roster + condition.
      isConditionImmune2024.mockImplementation(async (csCreature, _characters, condition) =>
        csCreature?.name === 'Goblin' && condition === 'charmed');

      await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

      // The oracle ran for the immune target with the transported roster + 'charmed'.
      expect(isConditionImmune2024).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Goblin' }), [{ name: 'Goblin' }], 'charmed');
      // Goblin (immune) is NOT prompted; the non-immune targets are (combat order).
      expect(promptTargets()).not.toContain('Goblin');
      expect(promptTargets()).toEqual(['Orc', 'Bugbear', 'Kobold']);
      // Goblin auto-succeeds: save_result success + null-roll ledger — the honest
      // trace of the suppressed imposition, naming the GENERAL-RULE basis.
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        rollType: 'save-mass-suggestion',
        targetName: 'Goblin',
        success: true,
        description: 'Goblin automatically succeeds on the save against Mass Suggestion (immune to the Charmed condition).',
      }));
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Goblin',
        saveResult: 'success',
        roll: null,
        total: null,
        conditions: [],
      }));
      // NO charmed write for Goblin; the non-immune targets still fail (stubSaves
      // default) → charmed — the 2024 gate never suppresses a non-immune roll.
      expect(charmedWrites().map(c => c[0])).not.toContain('Goblin');
      expect(charmedWrites().map(c => c[0])).toEqual(['Orc', 'Bugbear', 'Kobold']);
    });
  });
});