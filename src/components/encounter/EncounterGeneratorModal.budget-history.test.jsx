// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:38:51
// Budget indicators + last-roll persistence in the Generate suggestions modal.
// (Generic checkbox/census/payload wiring and first-roll rendering are owned by
// EncounterGeneratorModal.test.jsx; planar coverage by .planar.test.jsx.)
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { generateEncounterSuggestions } from '../../services/encounters/encounterGenerator.js';
import EncounterGeneratorModal from './EncounterGeneratorModal.jsx';

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(),
}));

const generateMock = vi.mocked(generateEncounterSuggestions);

const goblin = { index: 'goblin', name: 'Goblin', challenge_rating: 0.25, xp: 50, qty: 2 };
const kobold = { index: 'kobold', name: 'Kobold', challenge_rating: 0.25, xp: 25, qty: 1 };
const orc = { index: 'orc', name: 'Orc', challenge_rating: 0.75, xp: 100, qty: 9 };

const suggestion = (difficultyLabel, xp, count, monsters) => ({
  difficultyLabel,
  totalXP: xp,
  monsterCount: count,
  monsters,
});

const TARGET_XP = 1000;
const inBudget = [suggestion('Easy', 250, 2, [goblin, kobold])];
const overBudget = [suggestion('Hard', 1150, 3, [orc, kobold])];

function renderModal(overrides = {}) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  const utils = render(
    <EncounterGeneratorModal
      monsters={[
        { ...goblin, environments: ['forest'] },
        { ...kobold, environments: ['underdark'] },
        { ...orc, environments: ['hill'] },
      ]}
      playerLevels={[5, 5, 5]}
      difficulty={1}
      targetXP={TARGET_XP}
      {...overrides}
      onApply={onApply}
      onClose={onClose}
    />
  );
  return { onApply, onClose, unmount: utils.unmount, container: utils.container, ...utils };
}

const clickGenerate = () => fireEvent.click(screen.getByRole('button', { name: /generate/i }));
const previousToggle = () => screen.getByRole('button', { name: /previous roll/i });

beforeEach(() => {
  generateMock.mockReset();
  generateMock.mockReturnValue([]);
});

describe('EncounterGeneratorModal budget indicators', () => {
  it('distinguishes a within-budget row from an over-target row against the target XP', () => {
    generateMock.mockReturnValue([...inBudget, ...overBudget]);
    renderModal();
    clickGenerate();

    const within = screen.getByText('25% of target 1,000');
    expect(within).toHaveClass('gen-suggestion-budget', 'gen-budget-within');
    expect(within.closest('.gen-suggestion')).not.toHaveClass('gen-suggestion-over');

    const over = screen.getByText('115% of target 1,000 · +150 over');
    expect(over).toHaveClass('gen-suggestion-budget', 'gen-budget-over');
    expect(over.closest('.gen-suggestion')).toHaveClass('gen-suggestion-over');
  });

  it('no budget indicator renders when the target XP is missing', () => {
    generateMock.mockReturnValue(inBudget);
    const { container } = renderModal({ targetXP: undefined });
    clickGenerate();

    expect(screen.getByText('250 XP · 2 monsters')).toBeInTheDocument();
    expect(container.querySelector('.gen-suggestion-budget')).not.toBeInTheDocument();
  });
});

describe('EncounterGeneratorModal last-roll persistence', () => {
  it('re-rolls keep exactly one prior set, collapsed, while the newest stays the active Suggestions', () => {
    generateMock.mockReturnValue(inBudget);
    renderModal();
    clickGenerate();
    expect(screen.queryByText(/previous roll/i)).not.toBeInTheDocument();

    generateMock.mockReturnValue(overBudget);
    clickGenerate();

    // Newest roll is the active one, still labeled Suggestions; the first
    // roll is parked in a collapsed Previous roll block.
    expect(screen.getByText('Suggestions')).toBeInTheDocument();
    expect(screen.getByText('Hard')).toBeInTheDocument();
    const toggle = previousToggle();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Previous roll (1 suggestion)');
    expect(screen.queryByText('Easy')).not.toBeInTheDocument();

    // Expanding reveals the parked roll in full.
    fireEvent.click(toggle);
    expect(previousToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Easy')).toBeInTheDocument();
    expect(screen.getByText('25% of target 1,000')).toBeInTheDocument();

    // Third roll: history stacks exactly one deep (the first roll is gone)
    // and the block re-collapses.
    generateMock.mockReturnValue([suggestion('Medium', 500, 1, [goblin])]);
    clickGenerate();

    const toggleAfterThird = previousToggle();
    expect(toggleAfterThird).toHaveAttribute('aria-expanded', 'false');
    expect(toggleAfterThird).toHaveTextContent('Previous roll (1 suggestion)');
    fireEvent.click(toggleAfterThird);
    expect(screen.getByText('Hard')).toBeInTheDocument();
    expect(screen.queryByText('Easy')).not.toBeInTheDocument();
  });

  it('Apply from the Previous roll block applies that stored set and closes', () => {
    generateMock.mockReturnValue(inBudget);
    const { onApply, onClose, container } = renderModal();
    clickGenerate();
    generateMock.mockReturnValue(overBudget);
    clickGenerate();

    fireEvent.click(previousToggle());
    const prevApply = container.querySelector('.gen-previous-roll .gen-apply-btn');
    fireEvent.click(prevApply);

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith([goblin, kobold]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('an empty re-roll keeps the prior set available in Previous roll alongside the empty state', () => {
    generateMock.mockReturnValue(inBudget);
    renderModal();
    clickGenerate();
    generateMock.mockReturnValue([]);
    clickGenerate();

    expect(screen.getByText('Pick environments and click Generate')).toBeInTheDocument();
    fireEvent.click(previousToggle());
    expect(screen.getByText('Easy')).toBeInTheDocument();
    expect(screen.getByText('25% of target 1,000')).toBeInTheDocument();
  });

  it('fresh open starts clean: a remounted modal has no stale Previous roll block', () => {
    generateMock.mockReturnValue(inBudget);
    const first = renderModal();
    clickGenerate();
    generateMock.mockReturnValue(overBudget);
    clickGenerate();
    expect(previousToggle()).toBeInTheDocument();
    first.unmount();

    renderModal();
    expect(screen.queryByText(/previous roll/i)).not.toBeInTheDocument();
  });
});