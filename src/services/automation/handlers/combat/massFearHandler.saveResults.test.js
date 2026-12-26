// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
// Lane: save-prompt emission config + saveResults processing (condition writes
// incl. dedupe, expiration write shape, mixed results) for resolveMassFear,
// PLUS the fixpass#1100 (S8) ruling #34(i) per-target condition-immunity gate
// (immune target → no prompt, no condition write, save_result auto-success row;
// roster-miss degrades through the oracle, no fabricated immunity).
// Sibling lanes: massFearHandler.test.js owns target selection;
// massFearHandler.summary.test.js owns popup summary text + buildSaveDc/option
// defaults (its single-target test pins the defaulted listener config).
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

// ── Tests ──────────────────────────────────────────────────────

describe('massFearHandler.resolveMassFear - save prompts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-arm the immunity-oracle default (clearAllMocks keeps implementations —
    // the core-lane idiom) so a per-test true never leaks forward.
    vi.mocked(isConditionImmune2024).mockResolvedValue(false);
    savePrompt.buildSaveDc.mockReturnValue(14);
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: true }) };
    });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

  it('creates a save listener per in-range target with exact config', async () => {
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
  });

  // Option → save-listener config passthrough. Defaulted config (WIS/frightened)
  // is pinned above and by the summary lane's single-target exact config pin.
  it.each([
    ['saveType', { saveType: 'CON' }, 'CON', 'frightened'],
    ['condition', { condition: 'charmed' }, 'WIS', 'charmed'],
  ])('passes custom %s through to save listener config', async (_field, override, saveType, condition) => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());

    await resolve(override);

    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin', saveType, saveDc: 14, dcSuccess: 'none', condition,
    });
  });

  it('logs ability_use for each target with promptId', async () => {
    const cs = makeCombatSummary([
      { name: 'TestCaster', type: 'player' },
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
    ]);
    damageUtils.getCombatContext.mockResolvedValue(cs);
    rangeCheck.isWithinRange.mockResolvedValue(true);

    await resolve({ saveType: 'WIS' });

    // 2 target log entries + 1 summary log entry = 3 total
    expect(logService.addEntry).toHaveBeenCalledTimes(3);
    expect(logService.addEntry).toHaveBeenNthCalledWith(1, campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Mass Fear',
      description: 'TestCaster uses Mass Fear! Goblin must make a WIS save (DC 14) or become Frightened.',
      promptId: 'mass-fear-prompt',
    });
    expect(logService.addEntry).toHaveBeenNthCalledWith(2, campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Mass Fear',
      description: 'TestCaster uses Mass Fear! Orc must make a WIS save (DC 14) or become Frightened.',
      promptId: 'mass-fear-prompt',
    });
  });
});

describe('massFearHandler.resolveMassFear - save results (failed saves)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-arm the immunity-oracle default (clearAllMocks keeps implementations).
    vi.mocked(isConditionImmune2024).mockResolvedValue(false);
    savePrompt.buildSaveDc.mockReturnValue(14);
    // Default: all saves fail
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: false }) };
    });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

  it.each([
    ['no stored conditions', undefined, ['frightened']],
    ['unrelated stored conditions', ['prone', 'blinded'], ['prone', 'blinded', 'frightened']],
    ['frightened already stored (dedupe, re-append last)', ['frightened', 'blinded'], ['blinded', 'frightened']],
  ])('writes frightened to activeConditions with %s', async (_label, stored, expected) => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());
    runtimeState.getRuntimeValue.mockReturnValue(stored);

    await resolve({ saveType: 'WIS' });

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

    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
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

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isConditionImmune2024).mockResolvedValue(false);
    savePrompt.buildSaveDc.mockReturnValue(14);
    // Default: all saves fail (the immune face must never reach this)
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: false }) };
    });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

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

  it('roster miss degrades through the oracle — an empty roster is threaded as-is and the save lane proceeds (no fabricated immunity)', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());

    await resolve({ saveType: 'WIS' }, []);

    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'frightened');
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
  });

  it('undefined roster (the stalkersFlurry pipeline face — face (c) threading is owner-scale) consults the oracle as undefined and the save lane proceeds', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAndGoblin());

    await resolve({ saveType: 'WIS' });

    // The family-pinned undefined-roster consult shape (openHandTechnique
    // lane's twin): no roster → no immunity determination → no fabricated
    // immunity → the save lane is byte-unchanged.
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, undefined, 'frightened');
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
  });
});
