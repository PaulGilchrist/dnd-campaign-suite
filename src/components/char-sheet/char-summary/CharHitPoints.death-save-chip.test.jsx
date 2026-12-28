// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:42:03
// Regression (bug-death-save-terminal-roll-chip-never-renders): the per-roll
// death-save result chip must mount on EVERY roll — including the life-ending
// ones. It used to live inside DeathSavingThrows, where the terminal isDead /
// currentHitPoints writes batched into the same React commit as the chip
// state: the fatal roll rendered the DEAD-badge branch (no chip) and the
// NAT 20's HP restore unmounted the whole block behind CharHitPoints'
// `currentHitPoints <= 0` gate, so the chip node was never created. The chip
// host now lives in CharHitPoints itself, outside both swaps.
// Lane split: the onRollResult PRODUCER payloads (and the DEAD-badge branch)
// are pinned in DeathSavingThrows.test.jsx; the no-roll/no-restore no-op
// branch in CharHitPoints.test.jsx. This file owns the chip HOST only.
import { render, screen, act } from '@testing-library/react';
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

// Stand-in capturing the onRollResult callback the host passes down (the real
// DeathSavingThrows reports every sheet roll through it — chip rendering is
// the host's job and is what these pins lock).
let capturedOnRollResult;
vi.mock('./DeathSavingThrows.jsx', () => ({
  default: vi.fn(({ onRollResult }) => {
    capturedOnRollResult = onRollResult;
    return <div>Death Saving Throws for dying state</div>;
  }),
}));

import { setRuntimeValue, useRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const NAME = 'TestCharacter';
const CAMPAIGN = 'test-campaign';

function mockRuntimeValues(values = {}) {
  useRuntimeValue.mockImplementation((_, prop) => values[prop] ?? null);
}

function renderCharHitPoints() {
  return render(
    <CharHitPoints playerStats={{ name: NAME, hitPoints: 112 }} campaignName={CAMPAIGN} />
  );
}

function chip() {
  return document.querySelector('.death-saves-result');
}

describe('CharHitPoints — death-save result chip host', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    capturedOnRollResult = undefined;
    mockRuntimeValues({ currentHitPoints: 0 });
  });

  // Sheet-roll lane: DeathSavingThrows reports the face via onRollResult,
  // then the post-roll runtime state re-renders the host. The chip must paint
  // OUTSIDE the dying block whichever way the block swaps — unmount on an HP
  // restore, or stay up on the death face.
  it.each([
    {
      label: 'the NAT 20 terminal restore keeps the chip through the block unmount',
      roll: { roll: 20, success: true, isNat20: true, isNat1: false },
      after: { currentHitPoints: 1 },
      blockVisible: false,
      faces: ['(20)', 'NAT 20', 'Success'],
      variant: 'death-saves-result--success',
    },
    {
      label: 'the fatal third failure paints the failure chip with the block still at 0 HP',
      roll: { roll: 7, success: false, isNat20: false, isNat1: false },
      after: { currentHitPoints: 0 },
      blockVisible: true,
      faces: ['(7)', 'Failure'],
      variant: 'death-saves-result--failure',
    },
  ])('$label', ({ roll, after, blockVisible, faces, variant }) => {
    const { rerender } = renderCharHitPoints();
    expect(screen.getByText(/Death Saving Throws/)).toBeInTheDocument();

    act(() => {
      capturedOnRollResult(roll);
    });
    mockRuntimeValues(after);
    act(() => {
      rerender(
        <CharHitPoints playerStats={{ name: NAME, hitPoints: 112 }} campaignName={CAMPAIGN} />
      );
    });

    expect(!!screen.queryByText(/Death Saving Throws/)).toBe(blockVisible);
    const el = chip();
    expect(el).not.toBeNull();
    expect(el.className).toContain(variant);
    faces.forEach((face) => expect(el).toHaveTextContent(face));
  });

  it('renders a non-terminal chip too and hides it after the 2 s dwell (benign UI timer only)', () => {
    vi.useFakeTimers();
    renderCharHitPoints();

    act(() => {
      capturedOnRollResult({ roll: 14, success: true, isNat20: false, isNat1: false });
    });
    expect(chip()).toHaveTextContent('(14)');
    expect(chip().className).toContain('death-saves-result--success');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(chip()).toBeNull();
  });

  // Window-event lane: rolls driven elsewhere (DeathSavePromptModal) report
  // through `death-save-result`. The hpWritten pair pins the single-writer
  // law (fix bug-death-save-prompt-modal-roll-lane-sequential-bucket-posts):
  // the modal carries currentHitPoints inside its ONE setRuntimeBatch and
  // flags the dispatch — a second whole-bucket HP POST here would re-open
  // the interleave window. The chip face must paint in BOTH cases.
  it.each([
    ['and writes the restored HP for flag-less producers', false, true],
    ['skips its own HP write when the event declares hpWritten', true, false],
  ])('a matching roll event paints the chip %s', (_label, hpWritten, writesHp) => {
    renderCharHitPoints();

    act(() => {
      window.dispatchEvent(new CustomEvent('death-save-result', {
        detail: {
          targetName: NAME, roll: 20, success: true, isNat20: true, isNat1: false,
          restoredToHp: 1,
          ...(hpWritten ? { hpWritten: true } : {}),
        },
      }));
    });

    expect(chip()).toHaveTextContent('(20)');
    expect(chip()).toHaveTextContent('NAT 20');
    if (writesHp) {
      expect(setRuntimeValue).toHaveBeenCalledWith(NAME, 'currentHitPoints', 1, CAMPAIGN);
    } else {
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
  });

  it('skips the chip for a bare restore event with no roll', () => {
    renderCharHitPoints();

    act(() => {
      window.dispatchEvent(new CustomEvent('death-save-result', {
        detail: { targetName: NAME, restoredToHp: 8 },
      }));
    });

    expect(chip()).toBeNull();
    expect(setRuntimeValue).toHaveBeenCalledWith(NAME, 'currentHitPoints', 8, CAMPAIGN);
  });

  it('ignores a death-save-result event for a different character', () => {
    renderCharHitPoints();

    act(() => {
      window.dispatchEvent(new CustomEvent('death-save-result', {
        // restoredToHp rides along so a broken target guard would ALSO leak
        // the HP write — the no-write assertion then proves the guard itself.
        detail: { targetName: 'OtherCharacter', roll: 20, success: true, isNat20: true, restoredToHp: 1 },
      }));
    });

    expect(chip()).toBeNull();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});
