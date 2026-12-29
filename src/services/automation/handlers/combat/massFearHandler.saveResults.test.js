// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:10:39
// Lane: save-prompt emission config + saveResults processing (condition writes
// incl. dedupe, expiration write shape, mixed results) for resolveMassFear,
// PLUS the fixpass#1100 (S8) ruling #34(i) per-target condition-immunity gate
// (immune target → no prompt, no condition write, save_result auto-success row;
// roster-miss degrades through the oracle, no fabricated immunity), PLUS the
// Class A #1115 corrupt-range refusal — the zero-write pre-prompt guard the
// sibling lanes' headers cross-reference but NEITHER pins (verified 2026-12-27;
// this lane owns it: the negative face of prompt emission, same shape as the
// immunity gate above).
// Sibling lanes: massFearHandler.test.js owns target selection;
// massFearHandler.summary.test.js owns popup summary text + buildSaveDc/option
// defaults + the per-target announcement row SHAPE (this lane pins only the
// announcement MULTIPLICITY: every prompted target gets its own row).
// The expiration DRAIN/maturity matrix is deliberately NOT re-tested here:
// the engine lanes own it (parkedSitesG3DrainMatrix.test.js sub-minute rung,
// expirationQueue.test.js 'class never affects count maturity'); this lane
// pins only the addExpiration write the handler emits.
// Fully mocked, deterministic, turn-based.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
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

// fixpass#1100 (S8) — Ruling #34(i) condition-immunity oracle mocked wholesale
// (#1048/#1056/#1064 idiom): this lane owns the handler's per-target
// CONSULTATION of the gate on Mass Fear's frightened application, not the
// oracle's faces (charmImmunity.test.js owns those). importOriginal-spread
// keeps every other export real; the false default keeps every pre-existing pin
// byte-identical (those pins thread no roster, and the real oracle's roster-miss
// degrade is charmImmunity's own pinned territory).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// ── Imports ────────────────────────────────────────────────────

import { resolveMassFear } from './massFearHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as logService from '../../../ui/logService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 5,
    proficiency: 3,
    abilities: [
      { name: 'INT', modifier: 4 },
      { name: 'WIS', modifier: 2 },
    ],
    ...overrides,
  };
}

function makeCombatSummary(creatures) {
  return { creatures, players: [], placedItems: [] };
}

function resolve(option, characters) {
  return resolveMassFear({
    campaignName,
    casterName: 'TestCaster',
    primaryTargetName: 'Goblin',
    option: { saveDc: 14, range: '20_ft', ...option },
    playerStats: makePlayerStats(),
    characters,
  });
}

function casterAndGoblin() {
  return makeCombatSummary([
    { name: 'TestCaster', type: 'player' },
    { name: 'Goblin', type: 'monster' },
  ]);
}

// Single arming routine for every describe — they previously shared
// byte-identical beforeEach bodies apart from the default save result.
// vi.clearAllMocks() keeps mock IMPLEMENTATIONS (the core-lane idiom), so
// every face is re-armed explicitly each time — a per-test
// isConditionImmune2024.mockResolvedValue(true) can never leak forward.
function armMocks(saveResult) {
  vi.clearAllMocks();
  vi.mocked(isConditionImmune2024).mockResolvedValue(false);
  savePrompt.buildSaveDc.mockReturnValue(14);
  savePrompt.createSaveListener.mockImplementation(() => ({
    promptId: 'mass-fear-prompt',
    promise: Promise.resolve({ success: saveResult }),
  }));
  runtimeState.getRuntimeValue.mockReturnValue(undefined);
  runtimeState.setRuntimeValue.mockResolvedValue(undefined);
  logService.addEntry.mockResolvedValue({});
  expirations.addExpiration.mockReturnValue(undefined);
}

// ── Tests ──────────────────────────────────────────────────────

describe('massFearHandler.resolveMassFear - save prompts', () => {
  beforeEach(() => armMocks(true));

  it('creates a save listener per in-range target with exact config, and announces each target once', async () => {
    const cs = makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
    ]);
    damageUtils.getCombatContext.mockResolvedValue(cs);
    rangeCheck.isWithinRange.mockResolvedValue(true);

    await resolve({ saveType: 'WIS' });

    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
    expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(1, campaignName, {
      targetName: 'Goblin', saveType: 'WIS', saveDc: 14, dcSuccess: 'none', condition: 'frightened',
    });
    expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(2, campaignName, {
      targetName: 'Orc', saveType: 'WIS', saveDc: 14, dcSuccess: 'none', condition: 'frightened',
    });
    // Every prompted target also gets its own 'uses Mass Fear!' announcement
    // row (exact row shape — promptId included — is pinned in the summary
    // lane): 2 per-target announcements + 1 summary row.
    expect(logService.addEntry).toHaveBeenCalledTimes(3);
    expect(logService.addEntry.mock.calls[0][1].description).toContain('Goblin must make a WIS save');
    expect(logService.addEntry.mock.calls[1][1].description).toContain('Orc must make a WIS save');
  });

  // Option → save-listener config passthrough. Defaulted config (WIS/frightened)
  // is pinned above. Both custom fields ride in ONE option: a single run pins
  // both passthrough legs (a hardcoded saveType or condition in the listener
  // config fails this).
  it('passes custom saveType and condition through to the save listener config', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());

    await resolve({ saveType: 'CON', condition: 'charmed' });

    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin', saveType: 'CON', saveDc: 14, dcSuccess: 'none', condition: 'charmed',
    });
  });
});

describe('massFearHandler.resolveMassFear - save results (failed saves)', () => {
  beforeEach(() => armMocks(false));

  // Two rows, one per distinct guard leg: the undefined row falsifies the
  // missing-stored `|| []` default (the common first-application path — a
  // bare stored.filter would crash); the dedupe row falsifies the
  // filter-remove/filter-keep/re-append logic (blinded survives the filter,
  // frightened is stripped and re-appended last). An "unrelated conditions
  // appended" row is the same filter-keep leg and is not re-pinned.
  it.each([
    ['no stored conditions', undefined, ['frightened']],
    ['frightened already stored (dedupe, re-append last)', ['frightened', 'blinded'], ['blinded', 'frightened']],
  ])('writes frightened to activeConditions with %s', async (_label, stored, expected) => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());
    runtimeState.getRuntimeValue.mockReturnValue(stored);

    await resolve({ saveType: 'WIS' });

    // Exactly one condition write for the single failed target (a
    // double-apply with the same value would slip past the value pin alone).
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Goblin', 'activeConditions', expected, campaignName,
    );
  });

  it('adds a frightened expiration with rounds: 2 (class-1, no sweep marker) on failed save', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());

    await resolve({ saveType: 'WIS' });

    // LANE G1 (owner ruling D4=A 2026-11-29): 2024/classes.json:8932 authors
    // "Frightened until start of next turn" — sub-minute class 1: plain
    // FINITE rounds: 2 (house next-turn idiom), NO sweep marker; the clock
    // itself is the clear identity (pre-fix this was a no-rounds ghost hold).
    // Drain/seam + maturity behavior of that shape is pinned engine-side
    // (parkedSitesG3DrainMatrix sub-minute rung; expirationQueue maturity law)
    // — this lane pins only the write the handler emits.
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestCaster',
      targetName: 'Goblin',
      effects: [{ type: 'condition', condition: 'frightened' }],
      campaignName,
      rounds: 2,
    });
  });

  it('handles mixed results using per-call mocks', async () => {
    const cs = makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
      { name: 'Skeleton', type: 'monster' },
    ]);
    damageUtils.getCombatContext.mockResolvedValue(cs);
    rangeCheck.isWithinRange.mockResolvedValue(true);

    let callIndex = 0;
    const results = [false, true, false]; // Goblin fails, Orc succeeds, Skeleton fails

    savePrompt.createSaveListener.mockImplementation(() => {
      const idx = callIndex++;
      return {
        promptId: `prompt-${idx}`,
        promise: Promise.resolve({ success: results[idx] }),
      };
    });

    await resolve({ saveType: 'WIS' });

    // Goblin and Skeleton fail: frightened applied + expiration, exactly once each
    const conditionWrites = runtimeState.setRuntimeValue.mock.calls.filter(
      call => call[1] === 'activeConditions',
    );
    expect(conditionWrites.map(call => call[0])).toEqual(['Goblin', 'Skeleton']);
    expect(conditionWrites.every(call => call[2].join() === 'frightened')).toBe(true);

    // Orc saved: no condition write, no expiration
    expect(expirations.addExpiration.mock.calls.map(call => call[0].targetName)).toEqual(['Goblin', 'Skeleton']);
  });
});

// fixpass#1100 (S8) — Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34):
// the 2024 GENERAL condition-immunity rule (2024 PHB p.28). Mass Fear's
// frightened application (the only authored row: 2024/classes.json Gloom
// Stalker → Stalker's Flurry → Mass Fear, condition: "frightened") is gated
// PER TARGET before any prompt or write; an immune target auto-succeeds
// (#1037/#1040/#1064/#1073 face). The roster rides the threaded `characters`
// — the attackRiderHandler mass_fear delegation forwards it (#1068 dispatcher
// 5th param + #1064 modal-face 6th arg). The auto-success counts as SAVED
// (the family's own claim), keeping the summary shape byte-identical.
describe('massFearHandler.resolveMassFear - condition immunity (ruling #34(i))', () => {
  const immuneRoster = [{ name: 'Goblin', rules: '2024', immunities: ['frightened'] }];

  beforeEach(() => armMocks(false)); // default: all saves fail (the immune face must never reach this)

  it('immune target: no prompt, no announcement, no condition write, no expiration — the save_result auto-success row is the record, counted as saved', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());
    vi.mocked(isConditionImmune2024).mockResolvedValue(true);

    const result = await resolve({ saveType: 'WIS' }, immuneRoster);

    // The oracle is consulted with the THREADED roster + the authored condition.
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, immuneRoster, 'frightened');
    // All-or-nothing per #34(iv): no save prompt, no condition write, no clock.
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditions', expect.anything(), campaignName);
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    // Exact log census: the save_result auto-success row (names condition +
    // immunity + the resolved DC) + the summary row — the "uses Mass Fear!"
    // announcement never fires for an immune target (it announces a prompt
    // that is never armed).
    expect(logService.addEntry.mock.calls).toEqual([
      [campaignName, {
        type: 'save_result',
        name: 'Mass Fear',
        characterName: 'TestCaster',
        targetName: 'Goblin',
        saveDc: 14,
        saveType: 'WIS',
        success: true,
        description: 'Goblin automatically succeeds on the save against Mass Fear (immune to the Frightened condition).',
        timestamp: expect.any(Number),
      }],
      [campaignName, {
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Mass Fear',
        description: 'Mass Fear: No creatures affected. 1 creature(s) saved.',
      }],
    ]);
    // Auto-success counts as saved — the family's own claim; the summary shape
    // stays byte-identical.
    expect(result.payload.description).toBe('Mass Fear: No creatures affected. 1 creature(s) saved.');
  });

  it('mixed roster: the immune target auto-succeeds; the non-immune target proceeds byte-unchanged (prompt + failed-save condition write)', async () => {
    const cs = makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
    ]);
    damageUtils.getCombatContext.mockResolvedValue(cs);
    rangeCheck.isWithinRange.mockResolvedValue(true);
    // Per-target oracle face: Goblin immune, Orc not.
    vi.mocked(isConditionImmune2024).mockImplementation(
      async (creature) => creature?.name === 'Goblin',
    );

    const result = await resolve({ saveType: 'WIS' }, immuneRoster);

    // Only the non-immune target arms a prompt.
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Orc', saveType: 'WIS', saveDc: 14, dcSuccess: 'none', condition: 'frightened',
    });
    // The condition write + expiration belong to the failed-save target only.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Orc', 'activeConditions', ['frightened'], campaignName);
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration.mock.calls[0][0].targetName).toBe('Orc');
    // Goblin auto-succeeded: affected=Orc, saved=Goblin(auto) — shape intact.
    expect(result.payload.description).toBe('Mass Fear: 1 creature(s) affected — Orc. 1 creature(s) saved.');
  });

  // A caller without a roster (the stalkersFlurry pipeline face — face (c)
  // threading is owner-scale) must degrade through the oracle's pinned
  // roster-miss face: the roster rides through AS-IS (no normalization, no
  // fabricated immunity) and the save lane proceeds. The undefined face is
  // the strictly stronger pin of the two roster-miss shapes — a `characters
  // ?? []` normalization would still pass an empty roster, but fails this.
  it('roster miss degrades through the oracle — an undefined roster is consulted as undefined, the save lane proceeds (no fabricated immunity)', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());

    await resolve({ saveType: 'WIS' }, undefined);

    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, undefined, 'frightened');
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
  });
});

// Class A #1115 (S43) — validate-first guard on the option range (the #1092
// range-guard fleet twin): the only authored row (2024/classes.json Mass Fear)
// authors range '10_ft'; a corrupt/missing option.range refuses LOUDLY with
// ZERO writes — never laundered into the fear-target collection as a
// fabricated '10_ft' radius (the retired `option.range || '10_ft'` tail).
// Gated item 16 (2026-12-27): the NaN face — a fully non-numeric range string
// parseInt'd to a NaN radius that flowed to the silent "No targets in range"
// popup — refuses at the same guard, one step further than #1115.
describe('massFearHandler.resolveMassFear - corrupt-range refusal (Class A #1115)', () => {
  beforeEach(() => armMocks(false));

  // Two rows, one per distinct guard return in resolveMassFearRange: the
  // undefined row falsifies the non-string leg; the 'abc' row falsifies the
  // NaN leg. The empty-string row is NOT a distinct falsifier — parseInt('')
  // is NaN, so it refuses through the SAME return even with the trim check
  // removed — and 'feet_ft' is an identical instance of the NaN leg. Neither
  // is re-pinned here.
  it.each([
    ['the option carries no range', { range: undefined }],
    // Gated item 16: a fully non-numeric range string is a valid string that
    // parseInt'd to NaN — the guard returns null for it too, so the NaN
    // radius never reaches isWithinRange ("No targets" fabrication).
    ['the option range is fully non-numeric', { range: 'abc' }],
  ])('%s: refuses with popup (console-only, NO row), zero prompts and zero writes', async (_label, optionOverride) => {
    // The guard is LOUD by contract (console.error + popup). Class C W13-A
    // alignment (owner ruling 2026-12-29): a corrupt option range is a
    // developer data-hole — refusalLog.js:7-8 keeps developer-only data-hole
    // guards console-only; the logFeatureRefusal row is retired with its
    // 'range_missing' machine token. The addEntry mock stays so the zero-row
    // pin is a real falsifier.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await resolve(optionOverride);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Mass Fear',
        description: "Mass Fear refused: the option's range could not be resolved. Nothing spent.",
      },
    });
    // W13-A: console-only — NO mass_fear_refused row (owner ruling
    // 2026-12-29; the 'range_missing' machine token retired with the row).
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalled();
    // All-or-nothing: no prompt, no condition write, no clock — and the
    // combat context is never even fetched (the refusal precedes it).
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});