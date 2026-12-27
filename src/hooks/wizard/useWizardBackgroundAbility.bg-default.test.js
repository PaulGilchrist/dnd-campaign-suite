// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:54:25
// Background-default lane for useWizardBackgroundAbility (the LIVE 2024
// wizard path): with a chosen class the hook seeds the book-legal 3-point
// distribution ranked by abilityAdvice.js — +2 on the top-ranked background
// ability, +1 on the second, +0 on the third — matching the step's advice
// note, and the seed follows the CHOSEN class, never a fixed table.
// The pure ranking function is pinned in src/config/abilityAdvice.test.js;
// the flat +1/+1/+1 no-class alternative, parsing, clamping, persistence and
// validation stay pinned in useWizardBackgroundAbility.test.js.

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

  for (const { className, expected } of [
    // Wizard priority Int > Wis > Cha among the Acolyte three.
    { className: 'Wizard', expected: { Intelligence: 2, Wisdom: 1, Charisma: 0 } },
    // Fighter priority among the same three is Cha > Wis > Int.
    { className: 'Fighter', expected: { Charisma: 2, Wisdom: 1, Intelligence: 0 } },
  ]) {
    it(`${className} + Acolyte: seeds the book-legal +2/+1/+0 ranked by class priority`, async () => {
      const result = renderWith({ rules: '2024', background: 'Acolyte', class: { name: className } });

      await waitFor(() => {
        expect(result.current.backgroundAbilityAssignments).toEqual(expected);
      });
      expect(result.current.totalAssigned).toBe(3);
      expect(result.current.isValid).toBe(true);
    });
  }
});
