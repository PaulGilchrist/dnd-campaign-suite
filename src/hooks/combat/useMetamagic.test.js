// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Authoritative unit tests for useMetamagic.js — the shared sorcery-point
// state helpers (spend / read / max / log). Sibling lanes (useActionSpellMetamagic,
// useSpellMetamagicFlow, automation handlers) mock this module, so only here is
// the real implementation exercised. Max-SP data fidelity lives in classRules*.test.js.
// The default export (the useMetamagic hook) has ZERO production consumers — every
// importer uses the named helpers only — so it carries no tests here (dead-export
// candidate, reported to the orchestrator 2026-12-24).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  spendSorceryPoints,
  getCurrentSorceryPoints,
  getMaxSorceryPoints,
  logMetamagicUse,
} from './useMetamagic.js';

// ── Mocks ────────────────────────────────────────────────────────────────────

const stores = new Map();

function getStore(key) {
  if (!stores.has(key)) {
    stores.set(key, new Map());
  }
  return stores.get(key);
}

function setSorceryPoints(characterName, value) {
  getStore(characterName).set('sorceryPoints', value);
}

// The hook (only consumer of addStorageChangeListener) is dead code and untested;
// the named helpers never touch it, so a no-op keeps the module import resolvable.
vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (characterKey, propertyName) => {
    const store = getStore(characterKey);
    return store.has(propertyName) ? store.get(propertyName) : null;
  },
  setRuntimeValue: (characterKey, propertyName, value) => {
    getStore(characterKey).set(propertyName, value);
  },
  addStorageChangeListener: () => () => {},
}));

const mockGetClassFeatures = vi.fn();
vi.mock('../../services/character/classFeatures.js', () => ({
  getClassFeatures: (...args) => mockGetClassFeatures(...args),
}));

const mockGuid = vi.fn(() => 'test-guid-1234');
vi.mock('../../services/ui/utils.js', () => ({
  default: {
    guid: (...args) => mockGuid(...args),
  },
}));

const mockAddEntry = vi.fn();
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: (...args) => mockAddEntry(...args),
}));

const SORCERER = { name: 'TestSorcerer', class: { name: 'Sorcerer' } };
const CAMPAIGN = 'test-campaign';

function resetFixture() {
  stores.clear();
  setSorceryPoints('TestSorcerer', 5);
  vi.clearAllMocks();
  mockGetClassFeatures.mockImplementation((stats) =>
    stats?.class?.name === 'Sorcerer'
      ? { maxSorceryPoints: 10, metamagicKnown: 2, creatingSpellSlotCosts: [] }
      : null
  );
  mockAddEntry.mockResolvedValue({});
}

beforeEach(resetFixture);

// ── spendSorceryPoints ──────────────────────────────────────────────────────

describe('spendSorceryPoints', () => {
  it('deducts points, persists the new value, and dispatches sorcery-points-updated', () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    const remaining = spendSorceryPoints('TestSorcerer', 3, CAMPAIGN);

    expect(remaining).toBe(2);
    expect(getStore('TestSorcerer').get('sorceryPoints')).toBe(2);
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'sorcery-points-updated' })
    );
    dispatchSpy.mockRestore();
  });

  it.each([
    ['over-spending clamps at 0', 999, 0],
    ['spending 0 is a no-op', 0, 5],
    ['negative amount restores points', -2, 7],
  ])('%s', (_label, amount, expected) => {
    expect(spendSorceryPoints('TestSorcerer', amount, CAMPAIGN)).toBe(expected);
    expect(getStore('TestSorcerer').get('sorceryPoints')).toBe(expected);
  });

  it('falls back when nothing is stored — 0 by default, or the provided fallback', () => {
    // Distinct characters: each leg must read an ABSENT store (the first leg's
    // spend persists 0, which would shadow the second leg's fallback face).
    expect(spendSorceryPoints('UnknownCharacter', 5, CAMPAIGN)).toBe(0);
    expect(spendSorceryPoints('OtherUnknownCharacter', 2, CAMPAIGN, 10)).toBe(8);
  });

  // NaN-GATE family corrupt-face pins (fixpass#18 idiom, #361 pattern) — the
  // validate-first guard at the app-wide sorceryPoints WRITE chokepoint (9 callers):
  // a corrupt bucket refuses loudly with ZERO writes (the store keeps the corrupt
  // face), the NaN return fails every caller comparison closed (no false "spend
  // succeeded"), no event, no W13=A row. Two faces cover the guard's two
  // mutation paths: non-numeric coercion to NaN, and a finite-check that must
  // also reject Infinity (a Number.isNaN-only "simplification" would slip it).
  it.each([
    ['a non-numeric string', 'abc'],
    ['an infinite number', Infinity],
  ])('refuses loudly with zero writes when sorceryPoints is %s', (_label, corrupt) => {
    setSorceryPoints('TestSorcerer', corrupt);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    try {
      const remaining = spendSorceryPoints('TestSorcerer', 2, CAMPAIGN, 10);

      expect(remaining).toBeNaN();
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[useMetamagic] Refusing sorcery-point spend — stored sorceryPoints bucket is not a finite number:',
        'TestSorcerer', corrupt,
      );
      // Zero-write census: the store keeps the corrupt face verbatim.
      expect(getStore('TestSorcerer').get('sorceryPoints')).toBe(corrupt);
      // The refusal dispatches nothing — no sorcery-points-updated echo.
      expect(dispatchSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
      dispatchSpy.mockRestore();
    }
  });

  it('finite numeric-string face spends untouched (finiteness, not typeof)', () => {
    setSorceryPoints('TestSorcerer', '4');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(spendSorceryPoints('TestSorcerer', 1, CAMPAIGN)).toBe(3);
      expect(getStore('TestSorcerer').get('sorceryPoints')).toBe(3);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

// ── getCurrentSorceryPoints ─────────────────────────────────────────────────

describe('getCurrentSorceryPoints', () => {
  it('returns the stored value — including 0 — coercing numeric strings', () => {
    expect(getCurrentSorceryPoints('TestSorcerer')).toBe(5);
    setSorceryPoints('TestSorcerer', 0);
    expect(getCurrentSorceryPoints('TestSorcerer')).toBe(0);
    setSorceryPoints('TestSorcerer', '4');
    expect(getCurrentSorceryPoints('TestSorcerer')).toBe(4);
  });

  it('returns the fallback, or null, when nothing is stored', () => {
    expect(getCurrentSorceryPoints('Unknown', 10)).toBe(10);
    expect(getCurrentSorceryPoints('Unknown')).toBeNull();
  });
});

// ── getMaxSorceryPoints ─────────────────────────────────────────────────────

describe('getMaxSorceryPoints', () => {
  it('reads maxSorceryPoints from class features; 0 when features or max are missing', () => {
    expect(getMaxSorceryPoints(SORCERER)).toBe(10);

    mockGetClassFeatures.mockReturnValue(null);
    expect(getMaxSorceryPoints({ name: 'Wizard', class: { name: 'Wizard' } })).toBe(0);

    mockGetClassFeatures.mockReturnValue({ maxSorceryPoints: 0 });
    expect(getMaxSorceryPoints(SORCERER)).toBe(0);
  });
});

// ── logMetamagicUse ─────────────────────────────────────────────────────────

describe('logMetamagicUse', () => {
  it('posts a metamagic_use entry with full payload, guid, and store SP at call time', () => {
    const before = Date.now();
    logMetamagicUse(CAMPAIGN, 'TestSorcerer', 'Fireball', ['Empowered Spell'], 2);
    const after = Date.now();

    expect(mockAddEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'metamagic_use',
      characterName: 'TestSorcerer',
      spellName: 'Fireball',
      options: ['Empowered Spell'],
      sorceryPointsSpent: 2,
      remainingSorceryPoints: 5,
      id: 'test-guid-1234',
    }));
    const entry = mockAddEntry.mock.calls[0][1];
    expect(entry.timestamp).toBeGreaterThanOrEqual(before);
    expect(entry.timestamp).toBeLessThanOrEqual(after);
  });

  it('wraps non-array options in an array', () => {
    logMetamagicUse(CAMPAIGN, 'TestSorcerer', 'Fireball', 'Empowered Spell', 2);
    expect(mockAddEntry.mock.calls[0][1].options).toEqual(['Empowered Spell']);
  });

  it('logs error when addEntry rejects', async () => {
    const error = new Error('Network failure');
    mockAddEntry.mockRejectedValue(error);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockReturnValue();

    try {
      logMetamagicUse(CAMPAIGN, 'TestSorcerer', 'Fireball', [], 2);
      await vi.waitFor(() => {
        expect(consoleErrorSpy).toHaveBeenCalledWith('[useMetamagic] Error:', error);
      });
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});