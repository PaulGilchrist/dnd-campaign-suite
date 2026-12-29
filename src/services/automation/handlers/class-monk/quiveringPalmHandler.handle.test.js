// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:44:48
// handle() edge-case lane for quiveringPalmHandler: resource/cost RESOLUTION —
// `auto.cost?.amount || 3`, `auto.cost?.resource || 'kiPoints'`, `?? maxResource`
// fallback, the resourceLabel ternary, and the finiteness validate-first guard
// (fixpass⚠#480 twin family). Seam map for the cluster: happy path +
// lastAttack-precondition refusals + modal path → quiveringPalmHandler.test.js;
// null-combat-context route to the '!targetName' refusal → nullContext.test.js;
// addEntry rejection-injection catches → catchCoverage.test.js.
// This file owns the no-target refusal (live context, no selected target — the
// cs non-null ternary arm, with getTargetFromAttacker positively pinned as the
// resolution route; the cs=null arm lives in nullContext.test.js), the
// insufficient-resource refusal family (Focus Points/Ki Points labels + zero-max),
// both faces of the finiteness guard (corrupt stored bucket / corrupt class face),
// and the cost/resource defaults on the success path — refusals are pinned
// full-string with no-side-effect guards so they are proven inert (no ki spent,
// no vibrations set).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  // deleteRuntimeKey: targetEffectsBucket.js (LIVE via the handler) imports it
  // for the drain-to-evict empty-bucket branch — mock surface must match the
  // module's imports even though no leg here empties the bucket.
  deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './quiveringPalmHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestMonk',
    level: 17,
    proficiencyBonus: 6,
    proficiency: 6,
    abilities: [
      { name: 'Strength', bonus: 2 },
      { name: 'Wisdom', bonus: 3 },
      { name: 'Dexterity', bonus: 2 },
    ],
    class: {
      class_levels: [{ level: 17, focus_points: 4 }],
    },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Quivering Palm',
    automation: {
      type: 'quivering_palm',
      casting_time: 'passive',
      cost: { amount: 3, resource: 'kiPoints' },
      trigger: 'action',
      damageExpression: '10d10',
      damageType: 'Necrotic',
      ...automation,
    },
  };
}

// Successful-preconditions router: no vibrations active, valid last Unarmed Strike hit.
// Any resource key not listed returns undefined so ?? maxResource fallbacks engage.
function okRuntime({ resource, value } = {}) {
  return (_a, b, _c) => {
    if (_a === 'campaign' && b === 'quivering_palm') return null;
    if (_a === 'campaign' && b === 'lastAttack') return {
      attackerName: 'TestMonk',
      attackName: 'Unarmed Strike',
      saveResult: 'success',
    };
    if (resource && b === resource) return value;
    return undefined;
  };
}

// ── Tests: handle() — refusals ─────────────────────────────────

describe('quiveringPalmHandler.handle — refusals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuses with no-side-effects popup when target is deselected (live combat context)', async () => {
    const ps = makePlayerStats();
    const action = makeAction();

    const cs = { creatures: [{ name: 'Goblin', type: 'monster' }] };
    getCombatContext.mockResolvedValue(cs);
    getTargetFromAttacker.mockReturnValue(null);
    getRuntimeValue.mockImplementation(okRuntime({ resource: 'kiPoints', value: 5 }));

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('Quivering Palm — No target selected.');
    // This test's ternary arm: cs non-null, so target resolution MUST go through
    // getTargetFromAttacker(cs, playerName) — the mirror of nullContext.test.js's
    // not-called guard on the cs-null route.
    expect(getTargetFromAttacker).toHaveBeenCalledWith(cs, 'TestMonk');
    // Refusal must be inert: no ki deducted, no vibrations set.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // Insufficient-resource family — one gate, two faces: the focusPoints resource
  // label pass-through, and the default Ki Points label with monkFocusPointMax's
  // `|| 0` ladder tail (missing class_levels). Refusals are inert by family law.
  it.each([
    ['the focusPoints resource is short', makePlayerStats(), { amount: 3, resource: 'focusPoints' }, { resource: 'focusPoints', value: 1 }, 'Not enough Focus Points. 1/3 required.'],
    ['class_levels is missing, so the max falls back to 0', makePlayerStats({ class: {} }), { amount: 1 }, undefined, 'Not enough Ki Points. 0/1 required.'],
  ])('refuses when %s — inert, nothing spent', async (_label, ps, cost, runtime, expected) => {
    const action = makeAction({ cost });

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getRuntimeValue.mockImplementation(okRuntime(runtime));

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe(expected);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // fixpass⚠#480 twin-family census (Class C — healingHandler gateMonkHealCommit
  // spend-chokepoint twin): a corrupt focus face coerces to NaN through Number(),
  // and `NaN < cost` is FALSE — the insufficient gate FAILS OPEN and the spend
  // would write NaN−cost into the resource bucket. Validate-first: loud
  // console.error + defect-naming popup, ZERO writes — NOT via refusal() (PP143:
  // a corrupt store is NOT an exhaustion face, so no "Not enough" log row rides).
  // Two faces: the stored bucket and monkFocusPointMax's `|| 0` ladder tail.
  it.each([
    ['the stored bucket is corrupt', makePlayerStats(), { resource: 'kiPoints', value: 'abc' }],
    ['monkFocusPointMax launders a corrupt class face', makePlayerStats({ class: { class_levels: [{ level: 17, focus_points: 'abc' }] } }), undefined],
  ])('refuses loudly with zero writes when %s', async (_label, ps, runtime) => {
    const action = makeAction();

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getRuntimeValue.mockImplementation(okRuntime(runtime));

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        'Quivering Palm could not be used — its ki points counter is invalid. Nothing was spent.',
      );
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[quiveringPalmHandler] Refusing Quivering Palm — resolved kiPoints is not a finite number:',
        'TestMonk', NaN,
      );
      // ZERO writes — no spend, no vibrations; and NO refusal-log row (PP143).
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

// ── Tests: handle() — cost/resource defaults on success path ──

// One resolution chain, two default faces: the `|| 3` / `|| 'kiPoints'` auto.cost
// defaults (stored pool as the base) and the `?? maxResource` fallback (focus_points
// 4 as the base). Each row's single exact spend write pins all three resolved
// values at once (5−3=2 / max 4−3=1), plus the vibration-target write.
describe('quiveringPalmHandler.handle — cost/resource defaults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['auto.cost is absent — amount defaults to 3, resource to kiPoints, stored pool 5 is the base', { cost: undefined }, { resource: 'kiPoints', value: 5 }, 2],
    ['the runtime pool is absent — ?? monkFocusPointMax (4) is the base', { cost: { amount: 3 } }, undefined, 1],
  ])('spends the resolved cost when %s', async (_label, cost, runtime, expectedSpend) => {
    const action = makeAction(cost);

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getRuntimeValue.mockImplementation(okRuntime(runtime));

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Quivering Palm set on Goblin');
    expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'kiPoints', expectedSpend, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'quivering_palm', 'Goblin', campaignName);
  });
});