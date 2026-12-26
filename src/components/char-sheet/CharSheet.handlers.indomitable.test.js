// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-195 regression + featureRiders #58 lane ownership: handleReroll must
// consume Indomitable uses against the level-tier cap (indomitableUses),
// spend exactly one focus point per Disciplined Survivor reroll (focusPoints,
// refusing at zero), log every reroll by feature name, and never write a
// sibling lane's resource. The raging lane's fanaticalFocusUsed store write
// is owned by CharSheet.featureRiders.test.jsx — only the Fanatical Focus
// log name and lane isolation are asserted here.
//
// Corrupt-bucket guard faces are the MINIMAL kill-set (2026-12-24 trim):
//   - 'abc'  — truthy non-number; Number() → NaN. Catches guard removal AND
//     a write-before-guard regression (bucket 'abc' → NaN is observable).
//   - NaN    — the ONLY falsy corrupt face: catches a `??` → `||` selector
//     regression (NaN || 0 launders to 0 and the spend proceeds silently).
//   - Infinity — catches an isNaN-instead-of-isFinite guard (Infinity passes
//     isNaN, fails isFinite).
// The object face ({}) was REMOVED as redundant: Number({}) === Number('abc')
// === NaN — identical coercion path, zero additional kill power.
//
// KNOWN GAP (reported 2026-12-24 — do NOT pin until the source is fixed):
// the Disciplined Survivor UNSEEDED-bucket face is deliberately untested.
// CharSheet.handlers.js:40 falls back to `playerStats.focusPoints`, a field
// engine-built characters never carry (focus lives in
// _trackedResources.focusPoints / the class-level focus_points ladder — the
// canonical resolver is autoRerollHandler.js consumeFocusPoints' `?? maxFocus`
// leg, the family canon). An unseeded bucket therefore resolves to NaN, slips
// past the two-operand guard (storedFocus == null), passes `NaN <= 0`, and
// writes NaN plus a false "1 Focus Point" log row. A test here would pin that
// broken behavior; the gap closes with the source fix, not before.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handleReroll } from './CharSheet.handlers';
import { addEntry } from '../../services/ui/logService.js';

import {
  createMockStore,
  createMockPlayerStats,
} from './CharSheet.test-utils';

// ---------------------------------------------------------------------------
// Mocks — services
// ---------------------------------------------------------------------------

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn().mockResolvedValue({ creatures: [] }),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue({ creatures: [] }),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn().mockReturnValue({ damageApplied: true }),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
  executeEmpoweredReroll: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getManeuversForRules: vi.fn().mockResolvedValue([]),
  getSuperiorityDice: vi.fn().mockReturnValue(0),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    getProperty: vi.fn().mockResolvedValue(null),
    setProperty: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((key, prop, _camp) => mockStore.get(`${key}:${prop}`) ?? null),
  setRuntimeValue: vi.fn((_key, _prop, _val, _camp) => mockStore.set(`${_key}:${_prop}`, _val)),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockStore = createMockStore();
const campaignName = 'test-campaign';

const createFighter = (level) => createMockPlayerStats({
  name: 'EvasiveFighter',
  level,
  class: { name: 'Fighter' },
});

// ---------------------------------------------------------------------------
// Tests — handleReroll reroll lanes
// ---------------------------------------------------------------------------

describe('handleReroll — reroll lane resource consumption (CLA-195)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  // One case per tier, each threshold crossed from below (12→13 steps the cap
  // 1→2, 17 steps it 2→3). A second sub-13 level was removed as redundant —
  // identical execution path (cap 1); 12 is the boundary-adjacent one.
  it.each([
    { level: 12, max: 1 },
    { level: 13, max: 2 },
    { level: 17, max: 3 },
  ])('Indomitable: lv$level consumes exactly $max use(s) per long rest and refuses the next silently', ({ level, max }) => {
    const stats = createFighter(level);
    const conditionEffects = { autoRerollCondition: '', autoRerollBonus: 18 };

    // max successful rerolls plus one attempt over the cap.
    for (let attempt = 0; attempt <= max; attempt++) {
      handleReroll(stats, campaignName, conditionEffects, { roll: 14, total: 37 });
    }

    // Accumulates 1..max, stops at the cap, and the over-cap attempt logs nothing.
    expect(mockStore.get('EvasiveFighter:indomitableUses')).toBe(max);
    expect(addEntry).toHaveBeenCalledTimes(max);
    addEntry.mock.calls.forEach(([, entry], i) => {
      expect(entry).toMatchObject({
        type: 'ability_use',
        characterName: 'EvasiveFighter',
        abilityName: 'Indomitable',
      });
      expect(entry.description).toContain('(+18)');
      expect(entry.description).toContain(`Uses used: ${i + 1}/${max}`);
      expect(entry.description).toContain('New d20 14, total 37');
    });

    // Lane isolation: the Indomitable lane never touches sibling resources.
    expect(mockStore.get('EvasiveFighter:focusPoints')).toBeUndefined();
    expect(mockStore.get('EvasiveFighter:fanaticalFocusUsed')).toBeUndefined();
  });

  it('raging reroll logs Fanatical Focus without touching focusPoints or indomitableUses', () => {
    const stats = createFighter(18);

    handleReroll(stats, campaignName, { autoRerollCondition: 'raging' }, { roll: 8, total: 11 });

    expect(addEntry).toHaveBeenCalledTimes(1);
    const entry = addEntry.mock.calls[0][1];
    expect(entry).toMatchObject({
      type: 'ability_use',
      characterName: 'EvasiveFighter',
      abilityName: 'Fanatical Focus',
    });
    expect(entry.description).toContain('Fanatical Focus');
    expect(entry.description).toContain('New d20 8, total 11');
    // Lane isolation only — the fanaticalFocusUsed write itself is owned by
    // CharSheet.featureRiders.test.jsx.
    expect(mockStore.get('EvasiveFighter:focusPoints')).toBeUndefined();
    expect(mockStore.get('EvasiveFighter:indomitableUses')).toBeUndefined();
  });

  it('disciplined_survivor spends exactly one focus point per reroll and refuses at zero focus', () => {
    const stats = createFighter(18);
    mockStore.set('EvasiveFighter:focusPoints', 1);

    handleReroll(stats, campaignName, { autoRerollCondition: 'disciplined_survivor' }, { roll: 5, total: 9 });

    expect(mockStore.get('EvasiveFighter:focusPoints')).toBe(0);
    expect(addEntry).toHaveBeenCalledTimes(1);
    const entry = addEntry.mock.calls[0][1];
    expect(entry).toMatchObject({
      type: 'ability_use',
      characterName: 'EvasiveFighter',
      abilityName: 'Disciplined Survivor',
    });
    expect(entry.description).toContain('1 Focus Point');
    expect(entry.description).toContain('New d20 5, total 9');

    // Zero-focus guard: no second spend, no second log.
    handleReroll(stats, campaignName, { autoRerollCondition: 'disciplined_survivor' });

    expect(mockStore.get('EvasiveFighter:focusPoints')).toBe(0);
    expect(addEntry).toHaveBeenCalledTimes(1);
    // Lane isolation: this lane never consumes Indomitable.
    expect(mockStore.get('EvasiveFighter:indomitableUses')).toBeUndefined();
  });

  // NaN-GATE family corrupt-face pins (fixpass#18 idiom, #361 pattern) — the
  // validate-first guards in handleReroll / applyIndomitableReroll: pre-fix, a
  // corrupt bucket coerced to NaN, the ordering gates (`NaN >= max` / `NaN <= 0`)
  // were FALSE, and the spend legs wrote NaN±1 into the bucket. Face set = the
  // minimal kill-set (see header): 'abc' / NaN / Infinity each kill a distinct
  // guard regression; the object face was removed (same NaN coercion as 'abc').
  it.each([
    ['a non-numeric string', 'abc'],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('Indomitable: refuses loudly with zero writes when indomitableUses is %s', (_label, corrupt) => {
    const stats = createFighter(18);
    mockStore.set('EvasiveFighter:indomitableUses', corrupt);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      handleReroll(stats, campaignName, { autoRerollCondition: '', autoRerollBonus: 0 }, { roll: 14, total: 37 });

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[CharSheet] Refusing reroll spend — stored indomitableUses bucket is not a finite number:',
        'EvasiveFighter', corrupt,
      );
      // Zero-write census: the corrupt bucket is untouched (GM territory, no repair).
      expect(mockStore.get('EvasiveFighter:indomitableUses')).toBe(corrupt);
      // A corrupt store is NOT a W13 refusal row — no log row.
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it.each([
    ['a non-numeric string', 'abc'],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('Disciplined Survivor: refuses loudly with zero writes when focusPoints is %s', (_label, corrupt) => {
    const stats = createFighter(18);
    mockStore.set('EvasiveFighter:focusPoints', corrupt);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      handleReroll(stats, campaignName, { autoRerollCondition: 'disciplined_survivor', autoRerollBonus: 0 }, { roll: 5, total: 9 });

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[CharSheet] Refusing reroll spend — stored focusPoints bucket is not a finite number:',
        'EvasiveFighter', corrupt,
      );
      expect(mockStore.get('EvasiveFighter:focusPoints')).toBe(corrupt);
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite numeric-string faces ride the historical spend path untouched', () => {
    const stats = createFighter(18);
    mockStore.set('EvasiveFighter:indomitableUses', '1');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      handleReroll(stats, campaignName, { autoRerollCondition: '', autoRerollBonus: 0 }, { roll: 14, total: 37 });

      expect(mockStore.get('EvasiveFighter:indomitableUses')).toBe(2);
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});