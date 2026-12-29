// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:32:55
// Regression: the generator's environment selection must cover ALL 12
// environments the bestiary models (public/data/monsters.json), including
// 'planar' — previously the group chips and the All preset listed only 11,
// making planar-only monsters (e.g. Tiamat) permanently un-generatable while
// the EB table's Planar filter chip served them fine.
// Generic checkbox/census/payload wiring is owned by EncounterGeneratorModal.test.jsx;
// this file pins only the planar-specific faces of the regression.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { generateEncounterSuggestions } from '../../services/encounters/encounterGenerator.js';
import EncounterGeneratorModal from './EncounterGeneratorModal.jsx';

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(),
}));

const generateMock = vi.mocked(generateEncounterSuggestions);

// Tiamat-shaped planar-only monster + a forest control.
const MONSTERS = [
  { index: 'tiamat', name: 'Tiamat', challenge_rating: 30, xp: 155000, environments: ['planar'] },
  { index: 'goblin', name: 'Goblin', challenge_rating: 0.25, xp: 50, environments: ['forest', 'grassland'] },
];

function renderModal() {
  return render(
    <EncounterGeneratorModal
      monsters={MONSTERS}
      playerLevels={[20]}
      difficulty={1}
      onApply={vi.fn()}
      onClose={vi.fn()}
    />
  );
}

describe('EncounterGeneratorModal planar environment coverage', () => {
  beforeEach(() => {
    generateMock.mockReset();
    generateMock.mockReturnValue([]);
  });

  it('opens with the Planar chip checked and counts the planar-only monster in the census', () => {
    renderModal();
    expect(screen.getByLabelText('planar')).toBeChecked();
    expect(screen.getByText('2 monsters available')).toBeInTheDocument();
  });

  it('the All preset keeps planar and unchecking the chip drops it from the census and the generator payload', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByLabelText('planar')).toBeChecked();
    expect(screen.getByText('2 monsters available')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /generate/i }));
    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(generateMock.mock.calls[0][0].environments).toContain('planar');

    fireEvent.click(screen.getByLabelText('planar'));
    expect(screen.getByLabelText('planar')).not.toBeChecked();
    expect(screen.getByText('1 monster available')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /generate/i }));
    expect(generateMock).toHaveBeenCalledTimes(2);
    expect(generateMock.mock.calls[1][0].environments).not.toContain('planar');
  });
});