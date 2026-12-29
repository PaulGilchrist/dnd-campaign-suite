// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:45:19
// handle() edge-case lane for quiveringPalmHandler: resource/cost RESOLUTION defaults —
// `auto.cost?.amount || 3`, `auto.cost?.resource || 'kiPoints'`, `?? maxResource` fallback,
// resourceLabel ternary, and monkFocusPointMax's optional-chain crash guard.
// Seam map for the cluster: happy path + lastAttack-precondition refusals + modal path →
// quiveringPalmHandler.test.js; null-combat-context route to the '!targetName' refusal →
// nullContext.test.js; addEntry rejection-injection catches → catchCoverage.test.js.
// This file owns the no-target refusal (live context, no selected target — the
// cs non-null ternary arm, with getTargetFromAttacker positively pinned as the
// resolution route; the cs=null arm lives in nullContext.test.js) and every
// insufficient-resource refusal variant (label + zero-max), each pinned full-string with
// no-side-effect guards so refusals are proven inert (no ki spent, no vibrations set).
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

  it('refuses with Focus Points label when focusPoints resource is short', async () => {
    const ps = makePlayerStats();
    const action = makeAction({ cost: { amount: 3, resource: 'focusPoints' } });

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getRuntimeValue.mockImplementation(okRuntime({ resource: 'focusPoints', value: 1 }));

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Not enough Focus Points. 1/3 required.');
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('refuses when class_levels is missing — monkFocusPointMax fallback is 0', async () => {
    const ps = makePlayerStats({ class: {} });
    const action = makeAction({ cost: { amount: 1 } });

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    // kiPoints undefined in runtime → currentResource = ?? maxResource = 0 (no class_levels).
    getRuntimeValue.mockImplementation(okRuntime());

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Not enough Ki Points. 0/1 required.');
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // fixpass⚠#480 twin-family census (Class C — healingHandler gateMonkHealCommit
  // spend-chokepoint twin): a corrupt focus face coerces to NaN through Number(),
  // and `NaN < cost` is FALSE — the insufficient gate FAILS OPEN and the spend
  // would write NaN−cost into the resource bucket. Validate-first: loud
  // console.error + defect-naming popup, ZERO writes — NOT via refusal() (PP143:
  // a corrupt store is NOT an exhaustion face, so no "Not enough" log row rides).
  // Two faces: the stored bucket and monkFocusPointMax's `|| 0` ladder tail.
  it('refuses loudly with zero writes and no refusal log when the stored bucket is corrupt', async () => {
    const ps = makePlayerStats();
    const action = makeAction({ cost: { amount: 3, resource: 'kiPoints' } });

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getRuntimeValue.mockImplementation(okRuntime({ resource: 'kiPoints', value: 'abc' }));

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

  it('refuses loudly with zero writes when monkFocusPointMax launders a corrupt class face', async () => {
    const ps = makePlayerStats({ class: { class_levels: [{ level: 17, focus_points: 'abc' }] } });
    const action = makeAction({ cost: { amount: 3, resource: 'kiPoints' } });

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    // kiPoints undefined in runtime → ?? maxResource = 'abc' → Number('abc') = NaN.
    getRuntimeValue.mockImplementation(okRuntime());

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
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

// ── Tests: handle() — cost/resource defaults on success path ──

describe('quiveringPalmHandler.handle — cost/resource defaults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('defaults cost to 3 kiPoints when auto.cost is undefined', async () => {
    const ps = makePlayerStats();
    const action = makeAction({ cost: undefined });

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getRuntimeValue.mockImplementation(okRuntime({ resource: 'kiPoints', value: 5 }));

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Quivering Palm set on Goblin');
    // Pins BOTH defaults in one exact write: cost||3 and resource||'kiPoints' (5-3=2).
    expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'kiPoints', 2, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'quivering_palm', 'Goblin', campaignName);
  });

  it('falls back to monkFocusPointMax when runtime resource is undefined', async () => {
    const ps = makePlayerStats();
    const action = makeAction({ cost: { amount: 3 } });

    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    // No kiPoints value in runtime → ?? maxResource = focus_points 4 → spends down to 1.
    getRuntimeValue.mockImplementation(okRuntime());

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Quivering Palm set on Goblin');
    expect(setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'kiPoints', 1, campaignName);
  });
});
