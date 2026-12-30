// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:56:15
// Contract tests for useWizardAbilities: step-5 point-buy validation, the three
// handler APIs (base-score / misc-bonus edits gated by the 8–15 range, the
// 27-point budget and the 20 total-score cap), and the 5e race-buff sync
// effect. The module seams (config utils, raceBuffService, dataLoader) are
// mocked for the unit describes; the final describe wires the REAL dataLoader +
// raceBuffService over the real races.json to pin the Data-Authority face —
// the wizard's SLIM formData.race ({ name, subrace }) must resolve to the FULL
// disk row and the merged race+subrace bonuses must land exactly once
// (regression face for the slim-race / doubled-ASI family, bug-list run2#3255).
import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useWizardAbilities from './useWizardAbilities.js';

// Mock the utils module
vi.mock('../../config/utils.js', () => ({
  getPointBuyCosts: vi.fn(),
  getPointBuyCostsSync: vi.fn(() => ({ 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 }))
}));

// Mock race buff service
vi.mock('../../services/character/raceBuffService.js', () => ({
  computeRaceBuffs: vi.fn(() => ({ abilityScoreIncreases: [] }))
}));

// Mock data loader (fetchRaceData is the hook's full-race-row resolver; unit
// tests stub it per-test, the e2e describe wires the real implementation)
vi.mock('../../services/ui/dataLoader.js', () => ({
  loadValidationRules: vi.fn(() => Promise.resolve({ point_buy: { total_points: 27 } })),
  fetchRaceData: vi.fn()
}));

import { getPointBuyCosts } from '../../config/utils.js';
import { computeRaceBuffs } from '../../services/character/raceBuffService.js';
import { loadValidationRules, fetchRaceData } from '../../services/ui/dataLoader.js';
import races5e from '../../../public/data/races.json';

const DEFAULT_COSTS = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9
};

function makeAbility(name, baseScore, featIncrease = 0, miscIncrease = 0, backgroundIncrease = 0, racialIncrease = 0) {
  return { name, baseScore, featIncrease, miscIncrease, backgroundIncrease, racialIncrease };
}

function makeFormData(abilities, rules = '5e', race = null) {
  return { abilities, rules, race };
}

function defaultAbilities() {
  return [
    makeAbility('Strength', 15),
    makeAbility('Dexterity', 14),
    makeAbility('Constitution', 12),
    makeAbility('Intelligence', 10),
    makeAbility('Wisdom', 8),
    makeAbility('Charisma', 8)
  ];
}

function renderWizardAbilities(formData, currentStep, setErrors, updateAbility) {
  return renderHook(() =>
    useWizardAbilities(formData ?? makeFormData(defaultAbilities()), currentStep, setErrors, updateAbility)
  );
}

describe('useWizardAbilities', () => {
  const mockSetErrors = vi.fn();
  const mockUpdateAbility = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getPointBuyCosts.mockResolvedValue(DEFAULT_COSTS);
    computeRaceBuffs.mockReturnValue({ abilityScoreIncreases: [] });
    loadValidationRules.mockResolvedValue({ point_buy: { total_points: 27 } });
    // Default full-race-row stub for the hook's resolver seam; tests that need
    // a specific resolved row pin their own.
    fetchRaceData.mockResolvedValue({ name: 'Stub Race' });
  });

  describe('validation (step 5)', () => {
    it('should skip validation when not on step 5', () => {
      renderWizardAbilities(makeFormData(defaultAbilities()), 4, mockSetErrors);

      expect(mockSetErrors).not.toHaveBeenCalled();
    });

    it('should error when base score is below 8', async () => {
      const formData = makeFormData([
        makeAbility('Strength', 7),
        ...defaultAbilities().slice(1)
      ]);

      renderWizardAbilities(formData, 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(errors.ability_0_baseScore).toBeDefined();
    });

    it('should error when base score exceeds 15', async () => {
      const formData = makeFormData([
        makeAbility('Strength', 16),
        ...defaultAbilities().slice(1)
      ]);

      renderWizardAbilities(formData, 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(errors.ability_0_baseScore).toBeDefined();
    });

    it('should error when total score (base + improvements) exceeds 20', async () => {
      const formData = makeFormData([
        makeAbility('Strength', 15, 6),
        ...defaultAbilities().slice(1)
      ]);

      renderWizardAbilities(formData, 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(errors.ability_0_totalScore).toBeDefined();
    });

    it('should error when point buy exceeds 27', async () => {
      const formData = makeFormData(defaultAbilities().map(() => makeAbility('Stat', 15)));

      renderWizardAbilities(formData, 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(errors.pointsExceeded).toBeDefined();
    });

    it('should error when miscIncrease is negative', async () => {
      const formData = makeFormData([
        makeAbility('Strength', 15, 0, -2),
        ...defaultAbilities().slice(1)
      ]);

      renderWizardAbilities(formData, 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(errors.ability_0_miscIncrease).toBeDefined();
    });

    it('should not error for negative featIncrease', async () => {
      // Deliberate asymmetry: miscIncrease is user-typed and validated for
      // negativity; featIncrease comes from structured feat choices and is not.
      const formData = makeFormData([
        makeAbility('Strength', 15, -1),
        ...defaultAbilities().slice(1)
      ]);

      renderWizardAbilities(formData, 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(errors.ability_0_featIncrease).toBeUndefined();
    });

    it('should clear stale ability errors from previous validation', async () => {
      renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      const prevErrors = {
        ability_0_baseScore: 'old error',
        ability_3_totalScore: 'old error',
        pointsExceeded: 'old points error',
        unrelatedField: 'should be preserved'
      };

      const errors = mockSetErrors.mock.calls[0][0](prevErrors);
      expect(errors.ability_0_baseScore).toBeUndefined();
      expect(errors.ability_3_totalScore).toBeUndefined();
      expect(errors.pointsExceeded).toBeUndefined();
      expect(errors.unrelatedField).toBe('should be preserved');
    });

    it('should not produce errors for all abilities at minimum (8)', async () => {
      const allEights = defaultAbilities().map(() => makeAbility('Stat', 8));
      renderWizardAbilities(makeFormData(allEights), 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(Object.keys(errors)).toHaveLength(0);
    });
  });

  describe('calculateTotalPointsSpent', () => {
    it('should calculate total points for default abilities (22)', async () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors);

      const total = await result.current.calculateTotalPointsSpent(defaultAbilities(), -1, null);

      // 9 + 7 + 4 + 2 + 0 + 0 = 22
      expect(total).toBe(22);
    });

    it.each([
      [0, 8],
      [54, 15]
    ])('should return %i for all abilities at score %i', async (expected, score) => {
      const allAtScore = defaultAbilities().map(() => makeAbility('Stat', score));
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors);

      const total = await result.current.calculateTotalPointsSpent(allAtScore, -1, null);

      expect(total).toBe(expected);
    });

    it('should replace cost for a specific ability by index', async () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors);

      // Constitution (index 2) changes from 12 (cost 4) to 15 (cost 9): 22 - 4 + 9 = 27
      const total = await result.current.calculateTotalPointsSpent(defaultAbilities(), 2, 15);

      expect(total).toBe(27);
    });

    it('should treat unknown baseScore as cost 0', async () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors);

      // Replace index 0 (cost 9) with 7 (not in table, cost 0): 22 - 9 + 0 = 13
      const total = await result.current.calculateTotalPointsSpent(defaultAbilities(), 0, 7);

      expect(total).toBe(13);
    });

    it('should use 2024 ruleset when configured', async () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities(), '2024'), 5, mockSetErrors);

      await result.current.calculateTotalPointsSpent(defaultAbilities(), -1, null);

      expect(getPointBuyCosts).toHaveBeenCalledWith('2024');
    });
  });

  describe('onAbilityBaseScoreChange', () => {
    it('should call updateAbility with parsed integer value', () => {
      const lowCostAbilities = [
        makeAbility('Strength', 8),
        makeAbility('Dexterity', 8),
        makeAbility('Constitution', 8),
        makeAbility('Intelligence', 8),
        makeAbility('Wisdom', 8),
        makeAbility('Charisma', 8)
      ];
      const { result } = renderWizardAbilities(makeFormData(lowCostAbilities), 5, mockSetErrors, mockUpdateAbility);

      result.current.onAbilityBaseScoreChange(2, '15');

      expect(mockUpdateAbility).toHaveBeenCalledWith(2, 'baseScore', 15);
    });

    it('should refuse with no commit when value is not a valid number', () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors, mockUpdateAbility);

      result.current.onAbilityBaseScoreChange(3, 'abc');

      expect(mockUpdateAbility).not.toHaveBeenCalled();
    });

    it('should refuse with no commit base score 0 — the falsy-8 fabrication is gone', () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors, mockUpdateAbility);

      // '0' parses to 0, which is FALSY: the old `|| 8` fallback fabricated 8,
      // which passed the 8–15 range gate + points gate and committed a durable
      // wrong base score — while the sibling '5' was honestly refused. This is
      // the REACHABLE face (wizard step-5 typing; the 'abc' face above is
      // UI-unreachable behind the component's NaN gate). The range gate now
      // refuses '0' exactly like '5' (no commit); valid 8–15 still commits.
      result.current.onAbilityBaseScoreChange(3, '0');

      expect(mockUpdateAbility).not.toHaveBeenCalled();
    });

    it('should reject base scores outside 8–15', () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors, mockUpdateAbility);

      result.current.onAbilityBaseScoreChange(0, '20'); // above the point-buy max
      result.current.onAbilityBaseScoreChange(0, '5'); // below the floor

      expect(mockUpdateAbility).not.toHaveBeenCalled();
    });

    it('should reject base score change when total points would exceed 27', () => {
      const highCostAbilities = [
        makeAbility('Strength', 15),
        makeAbility('Dexterity', 15),
        makeAbility('Constitution', 15),
        makeAbility('Intelligence', 15),
        makeAbility('Wisdom', 15),
        makeAbility('Charisma', 15)
      ];
      const { result } = renderWizardAbilities(makeFormData(highCostAbilities), 5, mockSetErrors, mockUpdateAbility);

      // All at 15 = 54 points total. Changing index 0 from 15 to 14 costs 7 instead of 9:
      // new total = 7 + 9 + 9 + 9 + 9 + 9 = 52, still exceeds 27
      result.current.onAbilityBaseScoreChange(0, '14');

      expect(mockUpdateAbility).not.toHaveBeenCalled();
    });

    it('should accept base score change when total points stay within 27', () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors, mockUpdateAbility);

      // Dexterity: 14 (cost 7) -> 15 (cost 9): 22 - 7 + 9 = 24, within limit
      result.current.onAbilityBaseScoreChange(1, '15');

      expect(mockUpdateAbility).toHaveBeenCalledWith(1, 'baseScore', 15);
    });
  });

  describe('onAbilityMiscIncreaseChange', () => {
    it('should call updateAbility with valid misc bonus', async () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors, mockUpdateAbility);

      await result.current.onAbilityMiscIncreaseChange(0, '2');

      expect(mockUpdateAbility).toHaveBeenCalledWith(0, 'miscIncrease', 2);
    });

    it('should reject negative misc bonus', async () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors, mockUpdateAbility);

      await result.current.onAbilityMiscIncreaseChange(2, '-3');

      expect(mockUpdateAbility).not.toHaveBeenCalled();
    });

    it('should reject misc bonus that would push total above 20', async () => {
      const { result } = renderWizardAbilities(makeFormData(defaultAbilities()), 5, mockSetErrors, mockUpdateAbility);

      // Strength: 15 + 0 + 0 + 6 = 21 > 20
      await result.current.onAbilityMiscIncreaseChange(0, '6');

      expect(mockUpdateAbility).not.toHaveBeenCalled();
    });

    it('should account for featIncrease when checking total cap', async () => {
      const formWithImprovements = makeFormData([
        makeAbility('Strength', 15, 3),
        ...defaultAbilities().slice(1)
      ]);

      const { result } = renderWizardAbilities(formWithImprovements, 5, mockSetErrors, mockUpdateAbility);

      // 15 + 3 + 0 + 2 = 20, valid
      await result.current.onAbilityMiscIncreaseChange(0, '2');
      expect(mockUpdateAbility).toHaveBeenCalledWith(0, 'miscIncrease', 2);

      // 15 + 3 + 0 + 3 = 21, blocked
      await result.current.onAbilityMiscIncreaseChange(0, '3');
      expect(mockUpdateAbility).toHaveBeenCalledTimes(1);
    });

    it('should count the race racial increase exactly once when checking the total cap', async () => {
      computeRaceBuffs.mockReturnValue({ abilityScoreIncreases: [{ name: 'Strength', amount: 2 }] });

      const formData = makeFormData(defaultAbilities(), '5e', { name: 'Mountain Dwarf', subrace: null });
      const { result } = renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      // Barrier: drain the mount-time effect pipeline (the sync effect writes
      // the racialIncrease it computes) before snapshotting the call count.
      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });
      const callsAfterMount = mockUpdateAbility.mock.calls.length;

      // Strength: 15 base + 2 racial = 17, so miscIncrease 3 reaches the 20 cap
      // exactly and is accepted.
      await result.current.onAbilityMiscIncreaseChange(0, '3');
      expect(mockUpdateAbility).toHaveBeenCalledWith(0, 'miscIncrease', 3);

      // 4 (21) and 5 (22) are blocked. The boundary pair pins the racial bonus
      // counted EXACTLY ONCE: skipped it, the cap would look like 20 and 4
      // would pass; double-counted it, the cap would look like 18 and 3 would
      // be blocked.
      await result.current.onAbilityMiscIncreaseChange(0, '4');
      await result.current.onAbilityMiscIncreaseChange(0, '5');
      expect(mockUpdateAbility).toHaveBeenCalledTimes(callsAfterMount + 1);
    });
  });

  describe('race buffs sync (first useEffect)', () => {
    it('should skip race buffs sync when ruleset is not 5e', async () => {
      const formData = makeFormData(
        defaultAbilities(),
        '2024',
        { name: 'Mountain Dwarf', subrace: null }
      );

      renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      // Barrier: the sync path is async — drain the mount-time effect pipeline
      // (step-5 validation always calls setErrors) before asserting the skip.
      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });
      expect(computeRaceBuffs).not.toHaveBeenCalled();
      // The gate fires before the resolver, so the race row is never even fetched.
      expect(fetchRaceData).not.toHaveBeenCalled();
    });

    it('should skip race buffs sync when no race is selected', async () => {
      const formData = makeFormData(defaultAbilities(), '5e');

      renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });
      expect(computeRaceBuffs).not.toHaveBeenCalled();
      expect(fetchRaceData).not.toHaveBeenCalled();
    });

    it('should update racialIncrease when race provides ability bonuses', async () => {
      computeRaceBuffs.mockReturnValue({
        abilityScoreIncreases: [
          { name: 'Strength', amount: 2 },
          { name: 'Constitution', amount: 2 }
        ]
      });
      fetchRaceData.mockResolvedValue({ name: 'Mountain Dwarf' });

      const formData = makeFormData(
        defaultAbilities(),
        '5e',
        { name: 'Mountain Dwarf', subrace: null }
      );

      renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      await waitFor(() => {
        expect(mockUpdateAbility).toHaveBeenCalledWith(0, 'racialIncrease', 2);
        expect(mockUpdateAbility).toHaveBeenCalledWith(2, 'racialIncrease', 2);
      });
    });

    it('should not update racialIncrease if it already matches', async () => {
      computeRaceBuffs.mockReturnValue({
        abilityScoreIncreases: [{ name: 'Strength', amount: 2 }]
      });

      const abilities = [
        makeAbility('Strength', 15, 0, 0, 0, 2),
        makeAbility('Dexterity', 14, 0, 0, 0, 0),
        makeAbility('Constitution', 12, 0, 0, 0, 0),
        makeAbility('Intelligence', 10, 0, 0, 0, 0),
        makeAbility('Wisdom', 8, 0, 0, 0, 0),
        makeAbility('Charisma', 8, 0, 0, 0, 0)
      ];

      const formData = makeFormData(abilities, '5e', { name: 'Mountain Dwarf', subrace: null });

      renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      // Barrier: the sync effect is async — wait for the mount-time effect
      // pipeline to drain before asserting the (correct) absence of a write;
      // a pre-drain assertion would be a false green.
      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });
      expect(mockUpdateAbility).not.toHaveBeenCalled();
    });

    it('should fail loud (no fabricated defaults) when the slim race name does not resolve to a disk row', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      fetchRaceData.mockResolvedValue(null);

      const formData = makeFormData(
        defaultAbilities(),
        '5e',
        { name: 'Not A Real Race', subrace: null }
      );

      renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });
      // Loud error path (constitution: no silent fallbacks) — the empty map is
      // the template's shape (quickBuildService.computeRacialIncreases), and
      // the service is never consulted without a row.
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('Not A Real Race')
      );
      expect(computeRaceBuffs).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });
  });

  describe('validation with race/subrace', () => {
    it('should error when race racial increase alone pushes total above 20', async () => {
      computeRaceBuffs.mockReturnValue({
        abilityScoreIncreases: [{ name: 'Strength', amount: 6 }]
      });

      const formData = makeFormData(
        [makeAbility('Strength', 15), ...defaultAbilities().slice(1)],
        '5e',
        { name: 'Mountain Dwarf', subrace: null }
      );

      renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      // 15 + 6 racial = 21 > 20; fails if validation ignores racial increases
      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(errors.ability_0_totalScore).toBeDefined();
    });

    it('should count backgroundIncrease toward the total score cap', async () => {
      const formData = makeFormData([
        makeAbility('Strength', 15, 0, 0, 6),
        ...defaultAbilities().slice(1)
      ]);

      renderWizardAbilities(formData, 5, mockSetErrors);

      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });

      // 15 + 6 background = 21 > 20
      const errors = mockSetErrors.mock.calls[0][0]({});
      expect(errors.ability_0_totalScore).toBeDefined();
    });
  });

  describe('5e subrace draft end-to-end (real race data + real raceBuffService)', () => {
    // Regression face for the filed slim-race defect (bug-list run2#3255):
    // the wizard's SLIM formData.race must resolve to the FULL row on disk
    // before computeRaceBuffs, and the ONE merged call must land the
    // Data-Authority face (public/data/races.json: Elf DEX+2 race-level; High
    // Elf subrace INT+1) — never [] → 0 (the sync effect would overwrite
    // service-computed values) and never the doubled {Dexterity: 4,
    // Intelligence: 2} a double-pass produced. Real chain: real dataLoader
    // (fetch boundary overridden per-test over the real races.json) + real
    // raceBuffService.
    let originalFetch;

    beforeEach(async () => {
      originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn((url) => {
        const key = String(url).replace(/^\.\//, '').replace(/^\//, '');
        if (key === 'data/races.json') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(races5e),
            headers: { get: () => 'application/json' },
          });
        }
        return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
      });
      const actualDataLoader = await vi.importActual('../../services/ui/dataLoader.js');
      const actualRaceBuffService = await vi.importActual('../../services/character/raceBuffService.js');
      actualDataLoader.clearDataCache();
      fetchRaceData.mockReset().mockImplementation(actualDataLoader.fetchRaceData);
      computeRaceBuffs.mockReset().mockImplementation(actualRaceBuffService.computeRaceBuffs);
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
    });

    it('Elf/High Elf: the slim race resolves to the full row and the sync writes DEX+2/INT+1 exactly once', async () => {
      const formData = makeFormData(
        defaultAbilities(),
        '5e',
        { name: 'Elf', subrace: { name: 'High Elf' } }
      );

      renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      await waitFor(() => {
        expect(mockUpdateAbility).toHaveBeenCalledWith(1, 'racialIncrease', 2); // Dexterity — Elf race-level
        expect(mockUpdateAbility).toHaveBeenCalledWith(3, 'racialIncrease', 1); // Intelligence — High Elf subrace
      });
      // Exactly the Data-Authority face, each written once — never [] → 0 and
      // never the doubled {Dexterity: 4, Intelligence: 2}.
      const racialCalls = mockUpdateAbility.mock.calls.filter(c => c[1] === 'racialIncrease');
      expect(racialCalls).toEqual([
        [1, 'racialIncrease', 2],
        [3, 'racialIncrease', 1],
      ]);
      // The slim name resolved through the loader seam.
      expect(fetchRaceData).toHaveBeenCalledWith('Elf', '5e');
    });

    it('Elf/High Elf: the sync effect PRESERVES an already-correct racialIncrease (no rewrite)', async () => {
      const preserved = [
        makeAbility('Strength', 15),
        makeAbility('Dexterity', 14, 0, 0, 0, 2),
        makeAbility('Constitution', 12),
        makeAbility('Intelligence', 10, 0, 0, 0, 1),
        makeAbility('Wisdom', 8),
        makeAbility('Charisma', 8),
      ];
      const formData = makeFormData(preserved, '5e', { name: 'Elf', subrace: { name: 'High Elf' } });

      renderWizardAbilities(formData, 5, mockSetErrors, mockUpdateAbility);

      // Barrier: drain the mount-time effect pipeline (step-5 validation always
      // calls setErrors); the sync effect's shorter chain settles within the
      // same drain. Catches resolution/merge failure overwriting correct
      // values with 0 (the [] → 0 face of the defect).
      await waitFor(() => {
        expect(mockSetErrors).toHaveBeenCalled();
      });
      const racialCalls = mockUpdateAbility.mock.calls.filter(c => c[1] === 'racialIncrease');
      expect(racialCalls).toEqual([]);
    });
  });
});