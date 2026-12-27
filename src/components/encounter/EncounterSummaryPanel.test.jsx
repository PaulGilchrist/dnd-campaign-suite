// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:59:24
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EncounterSummaryPanel from './EncounterSummaryPanel.jsx';

// Component contract lane only: the render behavior no other lane can observe —
// thousands-separator XP formatting, the difficulty value/background CLASS
// mapping with its Unknown fallback, and the exactly-once onClearMonsters
// dispatch (the builder's clear-all is an idempotent setSelectedMonsters([]),
// so it cannot catch a double-wired handler). Covered elsewhere — do NOT
// duplicate: label→value wiring and the × glyph (gameplay-flows, real panel
// end-to-end), Clear All visibility on empty selection (panel-interactions),
// the ct-btn-danger kit class (kit-classes), XP recomputation chains
// (gameplay-flows / helpers). Props are fed verbatim — no rules math is
// re-derived.

const LABELS = ['Easy', 'Medium', 'Hard', 'Deadly'];

const createProps = (overrides = {}) => ({
  totalMonsterXP: 10000,
  monsterCount: 7,
  difficultyMultiplier: 3,
  effectiveXP: 15000,
  difficultyIndex: 2,
  difficultyLabels: LABELS,
  selectedMonsters: [{ index: 'goblin', name: 'Goblin', xp: 50, qty: 2 }],
  onClearMonsters: vi.fn(),
  ...overrides,
});

describe('EncounterSummaryPanel', () => {
  it('formats the XP counters with thousands separators', () => {
    render(<EncounterSummaryPanel {...createProps()} />);
    expect(screen.getByText('10,000')).toBeInTheDocument();
    expect(screen.getByText('15,000')).toBeInTheDocument();
  });

  it.each([
    ['the upper-boundary index (Deadly)', 3, LABELS, 'Deadly', 'summary-value-deadly', 'deadly'],
    ['an out-of-range index (Unknown label, no difficulty class, easy background)', 5, LABELS, 'Unknown', '', 'easy'],
    // The value class is driven by difficultyIndex alone, so a valid index
    // still styles the Unknown fallback label.
    ['undefined labels with a valid index (Unknown keeps index styling)', 2, undefined, 'Unknown', 'summary-value-hard', 'hard'],
  ])('maps %s to matching value and background classes', (
    _description,
    difficultyIndex,
    difficultyLabels,
    expectedLabel,
    expectedValueClass,
    expectedBgName,
  ) => {
    render(<EncounterSummaryPanel {...createProps({ difficultyIndex, difficultyLabels })} />);
    const value = screen.getByText(expectedLabel);
    expect(value).toHaveClass('summary-value');
    if (expectedValueClass) {
      expect(value).toHaveClass(expectedValueClass);
    } else {
      // Invalid indexes carry no difficulty value class at all.
      expect(value.className).not.toMatch(/summary-value-(easy|medium|hard|deadly)/);
    }
    // Invalid indexes keep the panel on the default easy background; valid
    // indexes still drive it.
    expect(value.closest('.summary-item')).toHaveClass(`summary-item-difficulty-${expectedBgName}`);
  });

  it('dispatches onClearMonsters exactly once per Clear All click', () => {
    const props = createProps();
    render(<EncounterSummaryPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear All' }));
    expect(props.onClearMonsters).toHaveBeenCalledTimes(1);
  });

  it('omits Clear All when selectedMonsters is null', () => {
    render(<EncounterSummaryPanel {...createProps({ selectedMonsters: null })} />);
    expect(screen.queryByRole('button', { name: 'Clear All' })).not.toBeInTheDocument();
  });
});
