// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
// Background-default lane for useWizardBackgroundAbility (the LIVE 2024
// wizard path): with a known class the default seeds the book-legal 3-point
// distribution ranked by abilityAdvice.js — +2 on the top-ranked background
// ability, +1 on the second, +0 on the third — matching the step's advice
// note. Unknown/absent class keeps the flat +1/+1/+1 alternative. Parsing,
// clamping, persistence and validation stay pinned in
// useWizardBackgroundAbility.test.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../../services/ui/dataLoader.js', () => ({
  fetchBackgroundData: vi.fn(),
  loadWildMagicSurgeTable: vi.fn(async () => []),
}));

import useWizardBackgroundAbility from './useWizardBackgroundAbility.js';
import { fetchBackgroundData } from '../../services/ui/dataLoader.js';

describe('useWizardBackgroundAbility ranked default seeding', () => {
  const mockSetFormData = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(fetchBackgroundData).mockResolvedValue({
      name: 'Acolyte',
      ability_scores: 'Intelligence, Wisdom, Charisma',
    });
  });

  function renderWith(formData) {
    return renderHook(() => useWizardBackgroundAbility(formData, mockSetFormData)).result;
  }

  it('Wizard + Acolyte: seeds Int +2, Wis +1, Cha +0 — total 3, valid on mount', async () => {
    const result = renderWith({ rules: '2024', background: 'Acolyte', class: { name: 'Wizard' } });

    await waitFor(() => {
      expect(result.current.backgroundAbilityAssignments).toEqual({
        Intelligence: 2,
        Wisdom: 1,
        Charisma: 0,
      });
    });
    expect(result.current.totalAssigned).toBe(3);
    expect(result.current.isValid).toBe(true);
    expect(result.current.hasMaxSingleBonus).toBe(false);
  });

  it('ranking follows the class: Fighter + Acolyte puts the +2 on Charisma', async () => {
    const result = renderWith({ rules: '2024', background: 'Acolyte', class: { name: 'Fighter' } });

    // Fighter priority Charisma > Wisdom > Intelligence among the Acolyte three.
    await waitFor(() => {
      expect(result.current.backgroundAbilityAssignments).toEqual({
        Charisma: 2,
        Wisdom: 1,
        Intelligence: 0,
      });
    });
    expect(result.current.totalAssigned).toBe(3);
  });

  it('no class chosen yet: seeds the flat +1/+1/+1 legal alternative', async () => {
    const result = renderWith({ rules: '2024', background: 'Acolyte' });

    await waitFor(() => {
      expect(result.current.backgroundAbilityAssignments).toEqual({
        Intelligence: 1,
        Wisdom: 1,
        Charisma: 1,
      });
    });
    expect(result.current.totalAssigned).toBe(3);
    expect(result.current.isValid).toBe(true);
  });
});
