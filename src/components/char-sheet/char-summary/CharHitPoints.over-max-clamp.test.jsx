// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:08:45
/**
 * Over-max clamp pins for the sheet HP editor (backlog 2026-12-06 BG,
 * owner ruling: clamp to effective max + named toast on the SHEET lane only —
 * the GM initiative-card override stays raw).
 *
 * Pre-fix face: committing 143120 against effectiveMaxHp 143 persisted
 * 143120 verbatim. Now the commit clamps to effectiveMaxHp, writes AND logs
 * the clamped bytes, and surfaces a named display-only toast. In-range
 * commits are unchanged: verbatim write, no toast.
 *
 * Lane split: the in-range commit faces (verbatim writes, hp_change bytes,
 * death-bucket reset/prompt-evict for >0, the down-state 0, no stray
 * setRuntimeValue) are pinned in CharHitPoints.test.jsx; the one-PATCH
 * network shape in CharHitPoints.merged-revive-write.test.jsx. This file
 * owns the clamp itself and its toast.
 */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CharHitPoints from './CharHitPoints.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  useRuntimeValue: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
  clearDeathSavePrompt: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('./DeathSavingThrows.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div>Death Saving Throws for {playerStats.name}</div>
  )),
}));

import { setRuntimeBatch, useRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

const NAME = 'TestCharacter';
const CAMPAIGN = 'test-campaign';

function mockRuntimeValues(values = {}) {
  useRuntimeValue.mockImplementation((_, prop) => values[prop] ?? null);
}

function renderCharHitPoints(hitPoints = 143) {
  return render(
    <CharHitPoints playerStats={{ name: NAME, hitPoints }} campaignName={CAMPAIGN} />
  );
}

const toastNode = () => document.querySelector('.hp-clamp-toast');

// Opens the HP editor and commits a value via change + blur (real user path;
// HiddenInput is left unmocked so its lower-bound clamp rides the commit too).
function commitHp(newValue) {
  fireEvent.click(screen.getByText(/Hit Points:/).parentElement);
  const input = screen.getByRole('spinbutton');
  fireEvent.change(input, { target: { value: String(newValue) } });
  fireEvent.blur(input);
}

describe('CharHitPoints — over-max clamp + named toast (sheet lane only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue({});
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    // [label, stored runtime values, sheet base max, over-max commit, clamped write, logged delta]
    ['to the base max', { currentHitPoints: 100 }, 143, 143120, 143, 43],
    ['to the EFFECTIVE max (base + Aid + Heroe\'s Feast)', { currentHitPoints: 10, aidHpMaxIncrease: 3, heroesFeastHpMaxIncrease: 5 }, 10, 143120, 18, 8],
  ])('clamps an over-max commit %s: writes the clamped HP, logs the clamped bytes, and toasts by name',
    (_label, values, baseMax, commitValue, clamped, delta) => {
      mockRuntimeValues(values);
      renderCharHitPoints(baseMax);

      commitHp(commitValue);

      // ONE merged batch write carrying the CLAMPED value — never the raw
      // 143120 (the pre-fix face persisted it verbatim).
      expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
      expect(setRuntimeBatch).toHaveBeenCalledWith(
        NAME,
        expect.objectContaining({ currentHitPoints: clamped }),
        CAMPAIGN
      );
      // The ledger row carries the clamped bytes too: delta computed from
      // the clamped value, maxHp = effective max, healing.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'hp_change',
        targetName: NAME,
        sourceName: 'sheet editor',
        delta,
        currentHp: clamped,
        maxHp: clamped,
        isHealing: true,
      }));
      // Named display-only toast announces the clamp.
      expect(toastNode()).not.toBeNull();
      expect(toastNode()).toHaveTextContent(`HP clamped to max (${clamped}).`);
      expect(toastNode()).toHaveAttribute('role', 'status');
    });

  it.each([
    ['damage (143→100)', 143, 100],
    ['exactly max (100→143)', 100, 143],
  ])('in-range commit %s writes verbatim with NO clamp toast', (_label, storedHp, value) => {
    mockRuntimeValues({ currentHitPoints: storedHp });
    renderCharHitPoints();

    commitHp(value);

    expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(setRuntimeBatch).toHaveBeenCalledWith(
      NAME,
      expect.objectContaining({ currentHitPoints: value }),
      CAMPAIGN
    );
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      currentHp: value,
      delta: value - storedHp,
    }));
    expect(toastNode()).toBeNull();
  });

  it('the clamp toast auto-hides after its 2.5 s display-only dwell', () => {
    mockRuntimeValues({ currentHitPoints: 100 });
    renderCharHitPoints();

    commitHp(143120);
    expect(toastNode()).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(toastNode()).toBeNull();
  });
});
