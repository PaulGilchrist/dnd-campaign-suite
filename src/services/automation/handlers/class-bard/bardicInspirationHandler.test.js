// @maintained-by-ai 2026-12-11
// Deterministic: every external dependency (runtime store, combat context, dice
// expression, expirations, log, executeHandler dispatch) is mocked, so this
// suite pins the bardicInspirationHandler contract — handle() use-gate refusals,
// target filtering and die-size resolution; applyBardicInspiration() pool
// decrement, grant-key writes, self-grant namespace guards, the G1 backstop
// clock, and agile_strike dispatch. Expiration drain-matrix and key-clear
// semantics are owned by the rules/effects suites (concentrationBackstopDrainMatrix,
// clearExpirationEffects, expirationQueue) — not re-proved here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../index.js', () => ({
  executeHandler: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────────

import { handle, applyBardicInspiration } from './bardicInspirationHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import * as executeHandlerModule from '../../index.js';
// W1(a) floor regression (B3-2 family): the floor lives in the DATA (the disk
// BI rows author "CHA modifier_min_1"), so the one lane that must exercise it
// wires the REAL evaluator — everything else in this file stays mocked.
import { evaluateAutoExpression as realEvaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ── Helpers ────────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const playerName = 'Bard';

function makePlayerStats(overrides = {}) {
  return {
    name: playerName,
    level: 3,
    class: {
      class_levels: [{ level: 3, bardic_die: 8 }],
    },
    automation: { passives: [] },
    ...overrides,
  };
}

function makeAction(overrides = {}) {
  return {
    name: 'Bardic Inspiration',
    automation: { range: '60_ft', uses_expression: '1d4+1', ...overrides.automation },
    ...overrides,
  };
}

function makeCombatSummary(creatures = []) {
  return { creatures };
}

function applyGrant(playerStats, overrides = {}) {
  return applyBardicInspiration({
    action: makeAction(),
    playerStats,
    campaignName,
    targetName: 'Fighter',
    dieSize: 8,
    hasCombatOptions: false,
    ...overrides,
  });
}

// ── handle() Tests ─────────────────────────────────────────────────

describe('bardicInspirationHandler.handle', () => {
  let action;
  let playerStats;

  beforeEach(() => {
    vi.clearAllMocks();

    action = makeAction();
    playerStats = makePlayerStats();

    automationService.evaluateAutoExpression.mockReturnValue(4);
    useRuntimeState.getRuntimeValue.mockReturnValue(3);
    getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));
  });

  describe('uses exhaustion', () => {
    it.each([0, -1])('refuses with info popup and logs a refused entry when uses are %d', async (uses) => {
      useRuntimeState.getRuntimeValue.mockReturnValue(uses);

      const result = await handle(action, playerStats, campaignName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: action.name,
          automationType: 'bardic_inspiration_refused',
          description: `${action.name} has no uses remaining. Recharges on a Long Rest.`,
          automation: action.automation,
        },
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        characterName: playerName,
        automationType: 'bardic_inspiration_refused',
      }));
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses when pool is an unparseable non-numeric value (NaN cannot bypass the gate)', async () => {
      useRuntimeState.getRuntimeValue.mockReturnValue('not-a-number');

      const result = await handle(action, playerStats, campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.automationType).toBe('bardic_inspiration_refused');
    });

    it('skips uses check when uses_expression is absent', async () => {
      delete action.automation.uses_expression;
      useRuntimeState.getRuntimeValue.mockReturnValue(0);

      const result = await handle(action, playerStats, campaignName);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('bardicInspirationTarget');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('no combat context', () => {
    it.each([
      { name: 'null', value: null },
      { name: 'no creatures array', value: {} },
      { name: 'empty creatures array', value: { creatures: [] } },
    ])('returns info popup when combatSummary is $name', async ({ value }) => {
      getCombatContext.mockResolvedValue(value);

      const result = await handle(action, playerStats, campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('requires a target');
      // W13=A (unlogged-refusal family, tail-B): the target-picker denial now
      // logs exactly one row via the fleet refusalLog canon (lane-idiom ruling:
      // the file's only log idiom is the bespoke uses-gate row above, which
      // stays byte-identical — fleet canon for new faces per the dispatch);
      // token 'no_armed_target' REUSED (the psionicStrikeHandler composite
      // twin: cs-null → target-null → no_armed_target). Unfrozen clock ⇒
      // count + objectContaining (this file's idiom — the uses-gate census).
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'bardic_inspiration_refused',
        reason: 'no_armed_target',
        characterName: playerName,
        description: 'Bardic Inspiration refused: requires a target. Select a creature in combat and try again. Nothing spent.',
      }));
    });
  });

  describe('target filtering', () => {
    it('returns info popup when only the caster is in combat', async () => {
      getCombatContext.mockResolvedValue(makeCombatSummary([
        { name: 'Bard', currentHp: 30, maxHp: 30, size: 'Medium', type: 'humanoid' },
      ]));

      const result = await handle(action, playerStats, campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No valid targets');
      // W13=A (tail-B): same press lane, seam, and token as the no-combat-
      // context gate — the roster exists but self-exclusion leaves zero valid
      // targets ("no target available" — the no_armed_target shape law).
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'bardic_inspiration_refused',
        reason: 'no_armed_target',
        characterName: playerName,
        description: 'Bardic Inspiration refused: no valid targets available. There must be another creature in combat. Nothing spent.',
      }));
    });

    it('allows self as target and flags hasCombatOptions when the passive is present', async () => {
      playerStats.automation.passives = [{ effect: 'bardic_inspiration_combat_options' }];

      getCombatContext.mockResolvedValue(makeCombatSummary([
        { name: 'Bard', currentHp: 30, maxHp: 30, size: 'Medium', type: 'humanoid' },
      ]));

      const result = await handle(action, playerStats, campaignName);

      expect(result.type).toBe('modal');
      expect(result.payload.hasCombatOptions).toBe(true);
      expect(result.payload.creatureTargets).toEqual([
        { name: 'Bard', currentHp: 30, maxHp: 30, size: 'Medium', type: 'humanoid' },
      ]);
    });

    it('returns a modal with creatureTargets filtered to exclude self and full payload', async () => {
      getCombatContext.mockResolvedValue(makeCombatSummary([
        { name: 'Bard', currentHp: 30, maxHp: 30, size: 'Medium', type: 'humanoid' },
        { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
        { name: 'Wizard', currentHp: 15, maxHp: 20, size: 'Small', type: 'humanoid' },
      ]));

      const result = await handle(action, playerStats, campaignName);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('bardicInspirationTarget');
      expect(result.payload.action).toBe(action);
      expect(result.payload.playerStats).toBe(playerStats);
      expect(result.payload.campaignName).toBe(campaignName);
      expect(result.payload.creatureTargets).toEqual([
        { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
        { name: 'Wizard', currentHp: 15, maxHp: 20, size: 'Small', type: 'humanoid' },
      ]);
      expect(result.payload.dieSize).toBe(8);
      expect(result.payload.hasCombatOptions).toBe(false);
    });

    it.each([
      { name: 'no matching passive', passives: [{ effect: 'some_other_passive' }] },
      { name: 'undefined passives', passives: undefined },
    ])('sets hasCombatOptions false when %s', async ({ passives }) => {
      playerStats.automation.passives = passives;

      const result = await handle(action, playerStats, campaignName);

      expect(result.payload.hasCombatOptions).toBe(false);
    });
  });

  // Owner ruling 1.5 (2026-12-21, Theme-1 die family — FLIPPED): the `|| 6`
  // tail is DELETED. An absent or corrupt Bardic Inspiration die is a data
  // defect: validate-first refusal — loud console.error + defect-naming popup,
  // ZERO writes (no uses spend, no die stamp, no expiration, no log row — a
  // missing/corrupt die is NOT a feature row), no modal. (Was: "falls back to
  // die size 6 when $name" — the bare behavioral pin of the deleted fallback,
  // migrated per the no-legacy policy.)
  describe('die size resolution', () => {
    it.each([
      { name: 'class data is missing', rawDie: undefined, mutate: (stats) => { stats.class = {}; } },
      { name: 'class_levels is empty', rawDie: undefined, mutate: (stats) => { stats.class.class_levels = []; } },
      { name: 'the flat bardic_die is a corrupt 0', rawDie: 0, mutate: (stats) => { stats.class.class_levels = [{ level: 3, bardic_die: 0 }]; } },
      { name: 'the 5e class_specific die is non-numeric', rawDie: 'abc', mutate: (stats) => { stats.class.class_levels = [{ level: 3, class_specific: { bardic_inspiration_die: 'abc' } }]; } },
      // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
      // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
      // isFinite (the finite-and-positive contract admitted it before).
      { name: 'the flat bardic_die is a FRACTIONAL 1.5', rawDie: 1.5, mutate: (stats) => { stats.class.class_levels = [{ level: 3, bardic_die: 1.5 }]; } },
    ])('refuses loudly with zero writes when $name', async ({ rawDie, mutate }) => {
      mutate(playerStats);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, playerStats, campaignName);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name}: the stored Bardic Inspiration die is missing or corrupt — the grant could not be prepared. Nothing changed.`,
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[bardicInspirationHandler] Refusing Bardic Inspiration grant — Bardic Inspiration die is missing or corrupt:',
          'Bard', 'level:', 3, rawDie,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('uses class_specific bardic_inspiration_die when class_levels bardic_die is missing', async () => {
      playerStats.class.class_levels = [{ level: 3, class_specific: { bardic_inspiration_die: 10 } }];

      const result = await handle(action, playerStats, campaignName);

      expect(result.payload.dieSize).toBe(10);
    });
  });
});

// ── applyBardicInspiration() Tests ─────────────────────────────────

describe('bardicInspirationHandler.applyBardicInspiration', () => {
  let action;
  let playerStats;

  beforeEach(() => {
    vi.clearAllMocks();

    action = makeAction();
    playerStats = makePlayerStats();

    automationService.evaluateAutoExpression.mockReturnValue(4);
    useRuntimeState.getRuntimeValue.mockReturnValue(3);
    addEntry.mockResolvedValue(undefined);
    executeHandlerModule.executeHandler.mockResolvedValue(null);
  });

  function apply(overrides = {}) {
    return applyGrant(playerStats, { action, ...overrides });
  }

  describe('uses pool decrement', () => {
    it.each([
      { name: 'decrements the numeric pool', raw: 3, expected: 2 },
      { name: 'falls back to usesMax when the pool is null', raw: null, expected: 3 },
      { name: 'reads .current from a stale object pool and rewrites numeric', raw: { current: 2, max: 5 }, expected: 1 },
    ])('%s', async ({ raw, expected }) => {
      useRuntimeState.getRuntimeValue.mockReturnValue(raw);

      await apply();

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'bardicInspirationUses',
        expected,
        campaignName,
      );
    });

    it.each([
      { name: 'uses_expression is absent', setup: () => { delete action.automation.uses_expression; } },
      { name: 'uses_expression evaluates to 0', setup: () => { automationService.evaluateAutoExpression.mockReturnValue(0); } },
    ])('does not decrement the pool when %s', async ({ setup }) => {
      setup();

      await apply();

      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        playerName,
        'bardicInspirationUses',
        expect.any(Number),
        campaignName,
      );
    });
  });

  describe('target grant state', () => {
    it('sets die, grantedBy, and granted-token uses on the target', async () => {
      await apply();

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Fighter',
        'bardicInspirationDie',
        '8',
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Fighter',
        'bardicInspirationGrantedBy',
        playerName,
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Fighter',
        'bardicInspirationUses',
        { current: 1, max: 1 },
        campaignName,
      );
    });

    it('self-grant writes the bard state exactly once — numeric pool, die, grantedBy, combat options — without a grant-token clobber', async () => {
      const calls = [];
      useRuntimeState.setRuntimeValue.mockImplementation((name, key, val) => {
        calls.push([name, key, val]);
        return Promise.resolve();
      });
      action.automation.options = ['custom'];

      await apply({ targetName: playerName, dieSize: 12, hasCombatOptions: true });

      // Pool: exactly one numeric write (the decrement) — the {current,max}
      // grant token must never land in the bard's own pool namespace.
      const poolWrites = calls.filter(([name, key]) => name === playerName && key === 'bardicInspirationUses');
      expect(poolWrites).toHaveLength(1);
      expect(poolWrites[0][2]).toBe(2);
      // Die: exactly one write — the bard-mirror branch must not double-write
      // on self-grant.
      const dieWrites = calls.filter(([name, key]) => name === playerName && key === 'bardicInspirationDie');
      expect(dieWrites).toEqual([[playerName, 'bardicInspirationDie', '12']]);
      expect(calls).toContainEqual([playerName, 'bardicInspirationGrantedBy', playerName]);
      expect(calls).toContainEqual([playerName, 'bardicInspirationCombatOptions', JSON.stringify(['custom'])]);
    });
  });

  describe('combat options', () => {
    it.each([
      { name: 'custom options are written when specified', options: ['custom_option'], expected: ['custom_option'] },
      { name: 'defaults are written when none specified', options: undefined, expected: ['defense_add_to_ac', 'offense_add_to_damage'] },
    ])('%s', async ({ options, expected }) => {
      if (options) action.automation.options = options;

      await apply({ hasCombatOptions: true });

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Fighter',
        'bardicInspirationCombatOptions',
        JSON.stringify(expected),
        campaignName,
      );
    });
  });

  describe('expiration', () => {
    it('arms the 100-round combat-class backstop clock on the target', async () => {
      await apply();

      // LANE G1 (owner ruling D4=A 2026-11-29): classes.json:660 authors
      // "Once within the next 10 minutes" ⇒ FINITE 100-round backstop at
      // 1 round = 6s; sweepClassForRounds(100) derives 'combat', so a new
      // initiative roll, short rest, or long rest drains the grant earlier.
      // Spend lanes are the PRIMARY enders. Drain-matrix and key-clear
      // semantics are owned by the rules/effects suites
      // (concentrationBackstopDrainMatrix, clearExpirationEffects,
      // expirationQueue) — not re-proved here.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: playerName,
        targetName: 'Fighter',
        effects: [{ type: 'remove_bardic_inspiration' }],
        campaignName,
        rounds: 100,
        until: 'combat',
      });
    });
  });

  describe('log entry', () => {
    it('posts a log entry with the die size and target name', async () => {
      await apply();

      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Bardic Inspiration',
        description: `${playerName} granted Bardic Inspiration (d8) to Fighter.`,
      });
    });

    it('returns success popup even when addEntry rejects', async () => {
      addEntry.mockImplementation(() => Promise.reject(new Error('log service failed')));

      const result = await apply();

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('d8');
    });
  });

  describe('agile strikes dispatch', () => {
    it('dispatches Agile Strikes and returns its popup when the passive_rule is present', async () => {
      playerStats.automation.passives = [
        { type: 'passive_rule', effect: 'agile_strike' },
      ];
      executeHandlerModule.executeHandler.mockResolvedValue({
        type: 'popup',
        payload: { type: 'automation_info', description: 'Agile strike applied' },
      });

      const result = await apply();

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('Agile strike applied');
      expect(executeHandlerModule.executeHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Agile Strikes',
          automation: { type: 'agile_strike', bardicDie: 8 },
        }),
        playerStats,
        campaignName,
        null,
      );
    });

    it('falls through to the grant popup when the agile dispatch returns non-popup', async () => {
      playerStats.automation.passives = [
        { type: 'passive_rule', effect: 'agile_strike' },
      ];
      executeHandlerModule.executeHandler.mockResolvedValue(null);

      const result = await apply();

      expect(executeHandlerModule.executeHandler).toHaveBeenCalledTimes(1);
      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('granted to Fighter');
    });

    it.each([
      { name: 'passives are empty', passives: [] },
      { name: 'agile_strike lacks the passive_rule type', passives: [{ effect: 'agile_strike' }] },
    ])('does not dispatch when %s', async ({ passives }) => {
      playerStats.automation.passives = passives;

      await apply();

      expect(executeHandlerModule.executeHandler).not.toHaveBeenCalled();
    });
  });

  describe('return value', () => {
    it('returns a popup with the correct die size and target in the description', async () => {
      const result = await apply();

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe(action.name);
      expect(result.payload.description).toContain('d8');
      expect(result.payload.description).toContain('granted to Fighter');
      expect(result.payload.description).toContain('one ability check');
      expect(result.payload.automation).toEqual(action.automation);
    });
  });
});

// ── W1(a) minimum-1 floor — CHA≤10 bard (data-side rows, B3-2 family) ──
// Owner ruling SESSION 20 (W1(a)): "uses = max(1, CHA modifier)"; RAW (both
// rulesets' Bardic Inspiration): "Charisma modifier (minimum of once)". The
// disk BI rows author uses_expression "CHA modifier_min_1" (census below) —
// the evaluator's EXISTING floor contract (automationExpressions.js _min_N →
// Math.max(N, …), the same marker the 2024 WIS/CHA sibling rows and Steps of
// the Fey carry). Pre-migration the rows carried the raw "CHA modifier",
// which evaluates ≤ 0 for CHA≤10 → the handler's `usesMax > 0` gate skipped
// BOTH the exhaustion check and the spend: UNLIMITED grants with no spend
// (the #690/B3-2 fail-open face verbatim). The fix is DATA-side (the row's
// own description already said "a minimum of once" — the expression
// contradicted it), so the handler code is unchanged and this lane wires the
// REAL evaluator to prove the floored budget end-to-end: gate arms at 1,
// the grant SPENDS (unset pool 1→0), and 0 refuses exhausted. B3-2's
// reactionDebuffHandler.uses.test.js owns the sibling reaction lane (floor
// at the tracked-seed read); this file owns the grant lane (floor at the
// row's expression).
describe('bardicInspirationHandler — W1(a) minimum-1 floor (CHA≤10, data-side)', () => {
  const FLOOR_EXPR = 'CHA modifier_min_1'; // verbatim disk-row expression

  const floorStats = (chaBonus) => ({
    ...makePlayerStats(),
    abilities: [{ name: 'Charisma', bonus: chaBonus }],
  });

  const floorAction = () => ({
    name: 'Bardic Inspiration',
    automation: { range: '60_ft', uses_expression: FLOOR_EXPR },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    automationService.evaluateAutoExpression.mockImplementation(realEvaluateAutoExpression);
    useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    addEntry.mockResolvedValue(undefined);
    executeHandlerModule.executeHandler.mockResolvedValue(null);
    getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));
  });

  it.each([
    ['CHA 10 (bonus 0)', 0],
    ['CHA 8 (bonus -1)', -1],
  ])('%s: the floored expression evaluates to a 1-use budget — the grant SPENDS (unset pool 1→0); the unlimited-grant face is gone', async (_label, chaBonus) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(undefined);

    const action = floorAction();
    const result = await handle(action, floorStats(chaBonus), campaignName);
    expect(result.type).toBe('modal');

    await applyBardicInspiration({
      action,
      playerStats: floorStats(chaBonus),
      campaignName,
      targetName: 'Fighter',
      dieSize: 8,
      hasCombatOptions: false,
    });

    // The discriminator vs the pre-fix raw expression: the spend FIRES
    // (raw "CHA modifier" → usesMax ≤ 0 → `usesMax > 0` gate skipped the
    // spend entirely — zero pool writes, unlimited grants).
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      playerName,
      'bardicInspirationUses',
      0,
      campaignName,
    );
  });

  it.each([
    ['CHA 10 (bonus 0)', 0],
    ['CHA 8 (bonus -1)', -1],
  ])('%s: at the floored budget the exhausted pool (0) refuses — the check fires where the raw expression skipped it', async (_label, chaBonus) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(0);

    const result = await handle(floorAction(), floorStats(chaBonus), campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.automationType).toBe('bardic_inspiration_refused');
    // Guard order: the uses gate precedes the combat-context fetch; refusal
    // writes nothing (the pre-fix raw expression fell THROUGH to the modal).
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('disk census: every bardic_inspiration row in both rulesets authors the floored expression — no raw "CHA modifier" survivor', () => {
    const rowsFor = (classes) => classes.flatMap(cls => [
      ...(cls.class_levels || []).flatMap(lv => lv.features || []),
      ...(cls.subclasses || []).flatMap(sub => sub.features || []),
      ...(cls.majors || []).flatMap(major => major.features || []),
    ]).filter(f => f?.automation?.type === 'bardic_inspiration');

    const classes5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/classes.json'), 'utf8'));
    const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));

    // 5e re-lists the feature at lv1/5/10/15 — one live row per level tier
    // (addFeatures reverse-order + uniqBy first-wins in rules-actions.js
    // keeps the HIGHEST-tier row for each band, so all four are dispatch-
    // live); 2024 lists it once (bardic_die rides the level entries).
    const rows5e = rowsFor(classes5e);
    const rows2024 = rowsFor(classes2024);
    expect(rows5e).toHaveLength(4);
    expect(rows2024).toHaveLength(1);
    for (const feature of [...rows5e, ...rows2024]) {
      expect(feature.automation.uses_expression).toBe(FLOOR_EXPR);
    }
  });
});
