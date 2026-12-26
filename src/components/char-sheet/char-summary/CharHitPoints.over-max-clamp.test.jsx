// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
/**
 * Over-max clamp pins for the sheet HP editor (backlog 2026-12-06 BG,
 * owner ruling: clamp to max + named toast on the SHEET lane only — the GM
 * initiative-card override stays raw).
 *
 * Pre-fix face: committing 143120 against effectiveMaxHp 143 persisted
 * 143120 verbatim (full-bucket POST + honest hp_change row). Now the commit
 * clamps to effectiveMaxHp, writes the clamped number through the merged
 * setRuntimeBatch lane, logs the clamped row bytes, and surfaces a named
 * display-only toast. In-range commits (and the 0-down face) are unchanged:
 * verbatim write, no toast.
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

import { setRuntimeValue, setRuntimeBatch, useRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { clearDeathSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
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

  it('clamps an over-max commit to max: writes 143 (not 143120) and toasts by name', () => {
    mockRuntimeValues({ currentHitPoints: 100 });
    renderCharHitPoints();

    commitHp(143120);

    expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(setRuntimeBatch).toHaveBeenCalledWith(
      NAME,
      expect.objectContaining({ currentHitPoints: 143 }),
      CAMPAIGN
    );
    expect(toastNode()).not.toBeNull();
    expect(toastNode()).toHaveTextContent('HP clamped to max (143).');
    expect(toastNode()).toHaveAttribute('role', 'status');
  });

  it('logs the hp_change row with the CLAMPED bytes: currentHp 143, delta from clamped, isHealing honest', () => {
    mockRuntimeValues({ currentHitPoints: 100 });
    renderCharHitPoints();

    commitHp(143120);

    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'hp_change',
      targetName: NAME,
      sourceName: 'sheet editor',
      delta: 43,
      currentHp: 143,
      maxHp: 143,
      isHealing: true,
      isUnconscious: false,
      isPlayer: true,
    }));
  });

  it('clamps against the EFFECTIVE max (base + Aid + Heroe\'s Feast) and names it in the toast', () => {
    mockRuntimeValues({ currentHitPoints: 10, aidHpMaxIncrease: 3, heroesFeastHpMaxIncrease: 5 });
    renderCharHitPoints(10); // effectiveMaxHp = 18

    commitHp(143120);

    expect(setRuntimeBatch).toHaveBeenCalledWith(
      NAME,
      expect.objectContaining({ currentHitPoints: 18 }),
      CAMPAIGN
    );
    expect(toastNode()).toHaveTextContent('HP clamped to max (18).');
  });

  it('the clamp commit still rides the death-bucket reset + prompt evict face (>0)', () => {
    mockRuntimeValues({ currentHitPoints: 100 });
    renderCharHitPoints();

    commitHp(143120);

    const writes = vi.mocked(setRuntimeBatch).mock.calls[0][1];
    expect(writes.deathSaves).toEqual([false, false, false]);
    expect(writes.deathFailures).toEqual([false, false, false]);
    expect(writes.isDead).toBe(0);
    expect(clearDeathSavePrompt).toHaveBeenCalledWith(CAMPAIGN, NAME);
  });

  it.each([
    ['damage (143→100)', 143, 100],
    ['healing (100→120)', 100, 120],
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

  it('committing an explicit 0 still commits 0 (down face) with no clamp toast', () => {
    mockRuntimeValues({ currentHitPoints: 100 });
    renderCharHitPoints();

    commitHp(0);

    const writes = vi.mocked(setRuntimeBatch).mock.calls[0][1];
    expect(writes.currentHitPoints).toBe(0);
    expect(writes).not.toHaveProperty('deathSaves');
    expect(clearDeathSavePrompt).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      delta: -100,
      currentHp: 0,
      isUnconscious: true,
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

  it('never double-writes: the clamp lane keeps the single merged batch (no stray setRuntimeValue)', () => {
    mockRuntimeValues({ currentHitPoints: 100 });
    renderCharHitPoints();

    commitHp(143120);

    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});
