// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-27
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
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

// Lane split: the onRollResult PRODUCER payload is pinned in
// DeathSavingThrows.test.jsx and the chip host (callback + window-event roll
// faces, hpWritten skip, cross-character skip) in
// CharHitPoints.death-save-chip.test.jsx. This file owns the HP display /
// commit-control surface only.

import { setRuntimeValue, setRuntimeBatch, useRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { clearDeathSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../services/ui/logService.js';

const NAME = 'TestCharacter';
const CAMPAIGN = 'test-campaign';

function mockRuntimeValues(values = {}) {
  useRuntimeValue.mockImplementation((_, prop) => values[prop] ?? null);
}

function renderCharHitPoints(props = {}) {
  return render(
    <CharHitPoints playerStats={{ name: NAME, hitPoints: 10 }} campaignName={CAMPAIGN} {...props} />
  );
}

// Opens the HP editor (HiddenInput renders its own lane, so use it unmocked)
// and commits a new value via change + blur, the real user path.
function commitHp(newValue) {
  fireEvent.click(screen.getByText(/Hit Points:/).parentElement);
  const input = screen.getByRole('spinbutton');
  fireEvent.change(input, { target: { value: String(newValue) } });
  fireEvent.blur(input);
}

describe('CharHitPoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue({});
    mockRuntimeValues();
  });

  it.each([
    ['stored current HP plus Aid and Heroe\'s Feast max bonuses', { currentHitPoints: 5, aidHpMaxIncrease: 3, heroesFeastHpMaxIncrease: 5 }, '5/18'],
    ['no stored HP defaults current to base max', {}, '10/10'],
  ])('displays %s', (_label, values, expected) => {
    mockRuntimeValues(values);
    renderCharHitPoints();

    expect(screen.getByText(/Hit Points:/).parentElement).toHaveTextContent(expected);
  });

  it.each([
    [5, true],
    [0, false],
  ])('shows Temp HP only when tempHp is %i', (tempHp, visible) => {
    mockRuntimeValues({ tempHp });
    renderCharHitPoints();

    expect(!!screen.queryByText(/Temp HP:/)).toBe(visible);
  });

  it('toggles the HP input open and closed on click', () => {
    renderCharHitPoints();

    const clickable = screen.getByText(/Hit Points:/).parentElement;
    fireEvent.click(clickable);
    expect(screen.getByRole('spinbutton')).toBeInTheDocument();

    fireEvent.click(clickable);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it.each([
    // [label, storedHp, commitTo, delta, isHealing, isUnconscious, resetsDeathSaves]
    ['damage', 10, 7, -3, false, false, true],
    ['healing', 5, 10, 5, true, false, true],
    ['dropping to an explicit 0 (down state)', 10, 0, -10, false, true, false],
    ['an unchanged value', 10, 10, 0, false, false, true],
  ])('committing %s writes HP, logs hp_change only when HP changed, and %s death saves',
    (_label, storedHp, newValue, delta, isHealing, isUnconscious, resets) => {
      mockRuntimeValues({ currentHitPoints: storedHp });
      renderCharHitPoints();
      commitHp(newValue);

      // Merged full-store write (backlog 2026-11-14 MM): the commit is ONE
      // setRuntimeBatch; the >0 face carries the death-bucket reset inside
      // the same batch instead of three extra setRuntimeValue POSTs.
      expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
      expect(setRuntimeBatch).toHaveBeenCalledWith(
        NAME,
        expect.objectContaining({ currentHitPoints: newValue }),
        CAMPAIGN
      );

      if (delta !== 0) {
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
          type: 'hp_change',
          targetName: NAME,
          // Manual sheet-editor lane stamp (LCImprovement: mirrors the GM
          // card's 'GM HP override' so the row families are distinguishable).
          sourceName: 'sheet editor',
          delta,
          currentHp: newValue,
          maxHp: 10,
          isHealing,
          isUnconscious,
          // Canonical player stamp: this lane only ever edits a player sheet
          // and the log's downed copy discriminates off this byte.
          isPlayer: true,
        }));
        expect(addEntry).toHaveBeenCalledTimes(1);
      } else {
        expect(addEntry).not.toHaveBeenCalled();
      }

      if (resets) {
        const writes = vi.mocked(setRuntimeBatch).mock.calls[0][1];
        expect(writes.deathSaves).toEqual([false, false, false]);
        expect(writes.deathFailures).toEqual([false, false, false]);
        expect(writes.isDead).toBe(0);
        expect(clearDeathSavePrompt).toHaveBeenCalledWith(CAMPAIGN, NAME);
      } else {
        const writes = vi.mocked(setRuntimeBatch).mock.calls[0][1];
        expect(writes).not.toHaveProperty('deathSaves');
        expect(writes).not.toHaveProperty('deathFailures');
        expect(writes).not.toHaveProperty('isDead');
        expect(clearDeathSavePrompt).not.toHaveBeenCalled();
      }
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

  // Regression (bug-hidden-input-empty-commit): an abandoned edit (cleared
  // field blurred/Enter'd, or Escape) must CANCEL — never silently write 0
  // (a downed character) or log an hp_change row nobody intended.
  it.each([
    ['blur', 'blur'],
    ['Enter', 'enter'],
    ['Escape', 'escape'],
  ])('cancels without writing HP or logging when the editor is committed by %s while empty', (_label, mode) => {
    mockRuntimeValues({ currentHitPoints: 10 });
    renderCharHitPoints();

    fireEvent.click(screen.getByText(/Hit Points:/).parentElement);
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '' } });
    if (mode === 'blur') fireEvent.blur(input);
    else if (mode === 'enter') fireEvent.keyDown(input, { key: 'Enter' });
    else fireEvent.keyDown(input, { key: 'Escape' });

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  // The matched-event legs that also paint a chip (roll face, hpWritten
  // skip, bare-restore HP write, cross-character skip) are pinned in
  // CharHitPoints.death-save-chip.test.jsx. This is the remaining branch:
  // a matched target carrying neither a roll nor a restore must be a no-op.
  it('ignores a death-save-result event with no roll and no restore', () => {
    renderCharHitPoints();

    window.dispatchEvent(new CustomEvent('death-save-result', {
      detail: { targetName: NAME },
    }));

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeBatch).not.toHaveBeenCalled();
  });

  it.each([
    [0, true],
    [1, false],
  ])('renders DeathSavingThrows when current HP is %i only if unconscious', (hp, visible) => {
    mockRuntimeValues({ currentHitPoints: hp });
    renderCharHitPoints();

    expect(!!screen.queryByText(/Death Saving Throws/)).toBe(visible);
  });
});
