// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 12:11:07
// Deterministic contract test for useAppData: mocks the dataLoader boundary and
// asserts the hook's output shape (initial values, happy path, showButton guard,
// error path). Stable unless the hook's returned field list changes.
import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadAbilityScores: vi.fn(),
  loadClassData: vi.fn(),
  loadEquipment: vi.fn(),
  loadMagicItems: vi.fn(),
  loadMonsters: vi.fn(),
  loadRaceData: vi.fn(),
  loadSpells: vi.fn(),
}));

import useAppData from './useAppData.js';
import {
  loadAbilityScores,
  loadClassData,
  loadEquipment,
  loadMagicItems,
  loadMonsters,
  loadRaceData,
  loadSpells,
} from '../../services/ui/dataLoader.js';

const mockAbilityScores = [{ name: 'Strength' }];
const mockClasses = [{ name: 'Fighter' }];
const mockClasses2024 = [{ name: 'Fighter 2024' }];
const mockEquipment = [{ name: 'Sword' }];
const mockMagicItems = [{ name: 'Wand' }];
const mockMonsters = [{ name: 'Goblin' }];
const mockRaces = [{ name: 'Human' }];
const mockRaces2024 = [{ name: 'Human 2024' }];
const mockSpells = [{ name: 'Fireball' }];
const mockSpells2024 = [{ name: 'Fireball 2024' }];

function setupDefaults() {
  loadAbilityScores.mockResolvedValue(mockAbilityScores);
  loadClassData.mockImplementation((version) =>
    version === '2024'
      ? Promise.resolve(mockClasses2024)
      : Promise.resolve(mockClasses)
  );
  loadEquipment.mockResolvedValue(mockEquipment);
  loadMagicItems.mockResolvedValue(mockMagicItems);
  loadMonsters.mockResolvedValue(mockMonsters);
  loadRaceData.mockImplementation((version) =>
    version === '2024'
      ? Promise.resolve(mockRaces2024)
      : Promise.resolve(mockRaces)
  );
  loadSpells.mockImplementation((version) =>
    version === '2024'
      ? Promise.resolve(mockSpells2024)
      : Promise.resolve(mockSpells)
  );
}

describe('useAppData', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setupDefaults();
  });

  describe('initial state', () => {
    it('returns empty arrays, null abilityScores, showButton false, and isLoading true before data loads', () => {
      // Block all loaders with a never-resolving promise so the hook never reaches the success/finalize path
      const neverResolving = new Promise(() => {});
      loadAbilityScores.mockReturnValue(neverResolving);
      loadClassData.mockReturnValue(neverResolving);
      loadEquipment.mockReturnValue(neverResolving);
      loadMagicItems.mockReturnValue(neverResolving);
      loadMonsters.mockReturnValue(neverResolving);
      loadRaceData.mockReturnValue(neverResolving);
      loadSpells.mockReturnValue(neverResolving);

      const { result } = renderHook(() => useAppData());

      expect(result.current.abilityScores).toBeNull();
      expect(result.current.classes).toEqual([]);
      expect(result.current.classes2024).toEqual([]);
      expect(result.current.equipment).toEqual([]);
      expect(result.current.magicItems).toEqual([]);
      expect(result.current.monsters).toEqual([]);
      expect(result.current.races).toEqual([]);
      expect(result.current.races2024).toEqual([]);
      expect(result.current.spells).toEqual([]);
      expect(result.current.spells2024).toEqual([]);
      expect(result.current.showButton).toBe(false);
      expect(result.current.isLoading).toBe(true);
    });
  });

  describe('successful data loading', () => {
    it('populates all data arrays after successful fetch and sets isLoading to false', async () => {
      const { result } = renderHook(() => useAppData());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.abilityScores).toEqual(mockAbilityScores);
      expect(result.current.classes).toEqual(mockClasses);
      expect(result.current.classes2024).toEqual(mockClasses2024);
      expect(result.current.equipment).toEqual(mockEquipment);
      expect(result.current.magicItems).toEqual(mockMagicItems);
      // CLA-374: magicItems2024 aliases the shared /data/magic-items.json so
      // 2024 sheets see inventory.magicItems (was undefined -> getMagicItems []).
      expect(result.current.magicItems2024).toEqual(mockMagicItems);
      expect(result.current.monsters).toEqual(mockMonsters);
      expect(result.current.races).toEqual(mockRaces);
      expect(result.current.races2024).toEqual(mockRaces2024);
      expect(result.current.spells).toEqual(mockSpells);
      expect(result.current.spells2024).toEqual(mockSpells2024);
      expect(result.current.showButton).toBe(true);
    });
  });

  describe('showButton logic', () => {
    // showButton = classes && equipment && spells && spells2024 (all non-empty)
    it.each([
      ['classes', () => loadClassData.mockResolvedValue([])],
      ['equipment', () => loadEquipment.mockResolvedValue([])],
      ['5e spells', () => loadSpells.mockImplementation((version) =>
        version === '2024' ? Promise.resolve(mockSpells2024) : Promise.resolve([])
      )],
      ['2024 spells', () => loadSpells.mockImplementation((version) =>
        version === '2024' ? Promise.resolve([]) : Promise.resolve(mockSpells)
      )],
    ])('is false when %s is empty', async (_name, emptySource) => {
      emptySource();

      const { result } = renderHook(() => useAppData());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.showButton).toBe(false);
    });
  });

  describe('error handling', () => {
    it('logs an error, keeps data at initial values, and sets isLoading to false when a loader rejects', async () => {
      const fetchError = new Error('Network error');
      loadSpells.mockImplementation((version) => {
        if (version === '2024') return Promise.resolve(mockSpells2024);
        return Promise.reject(fetchError);
      });

      const consoleErrorSpy = vi.spyOn(console, 'error');

      const { result } = renderHook(() => useAppData());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Failed to fetch app data:',
        fetchError
      );
      expect(result.current.abilityScores).toBeNull();
      expect(result.current.classes).toEqual([]);
      expect(result.current.classes2024).toEqual([]);
      expect(result.current.equipment).toEqual([]);
      expect(result.current.magicItems).toEqual([]);
      expect(result.current.monsters).toEqual([]);
      expect(result.current.races).toEqual([]);
      expect(result.current.races2024).toEqual([]);
      expect(result.current.spells).toEqual([]);
      expect(result.current.spells2024).toEqual([]);
      expect(result.current.showButton).toBe(false);

      consoleErrorSpy.mockRestore();
    });
  });
});
