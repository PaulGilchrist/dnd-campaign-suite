// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic unit tests for the pure useEquipmentSearch hook. All data loading
// is mocked; assertions cover the stable filter/select contract and should not
// churn as the app UI evolves.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEquipmentSearch } from './useEquipmentSearch.js';

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadEquipment: vi.fn(),
}));

const { loadEquipment } = await import('../../services/ui/dataLoader.js');

const MOCK_EQUIPMENT = [
  { name: 'Longsword', index: 'longsword', equipment_category: 'Weapon' },
  { name: 'Shield', index: 'shield', equipment_category: 'Shield' },
  { name: 'Shortbow', index: 'shortbow', equipment_category: 'Weapon' },
  { name: 'Leather Armor', index: 'leather-armor', equipment_category: 'Armor' },
  { name: 'Dagger', index: 'dagger', equipment_category: 'Weapon' },
  { name: 'Rapier', index: 'rapier', equipment_category: 'Weapon' },
  { name: 'Handaxe', index: 'handaxe', equipment_category: 'Weapon' },
  { name: 'Light Crossbow', index: 'light-crossbow', equipment_category: 'Weapon' },
  { name: 'Net', index: 'net', equipment_category: 'Weapon' },
  { name: 'Spear', index: 'spear', equipment_category: 'Weapon' },
  { name: 'Mace', index: 'mace', equipment_category: 'Weapon' },
  { name: 'Quarterstaff', index: 'quarterstaff', equipment_category: 'Weapon' },
  { name: 'Javelin', index: 'javelin', equipment_category: 'Weapon' },
  { name: 'Pike', index: 'pike', equipment_category: 'Weapon' },
  { name: 'Greatclub', index: 'greatclub', equipment_category: 'Weapon' },
  { name: 'Scimitar', index: 'scimitar', equipment_category: 'Weapon' },
  { name: 'Whip', index: 'whip', equipment_category: 'Weapon' },
  { name: 'Battleaxe', index: 'battleaxe', equipment_category: 'Weapon' },
  { name: 'Glaive', index: 'glaive', equipment_category: 'Weapon' },
  { name: 'Hoe', index: 'hoe', equipment_category: 'Simple Melee' },
  { name: 'Potion of Healing', index: 'potion-of-healing', equipment_category: 'Potion' },
];

// Flush pending effects/microtasks so hook state settles.
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

describe('useEquipmentSearch', () => {
  let onTempInventoryChange;
  let onInventoryChange;

  beforeEach(() => {
    vi.clearAllMocks();
    loadEquipment.mockResolvedValue([]);
    onTempInventoryChange = vi.fn();
    onInventoryChange = vi.fn();
  });

  function renderSearchHook(inventory = { backpack: [], equipped: [] }) {
    return renderHook(() =>
      useEquipmentSearch(inventory, onTempInventoryChange, onInventoryChange)
    );
  }

  describe('equipment data loading', () => {
    it('populates equipmentData from loadEquipment', async () => {
      loadEquipment.mockResolvedValue([MOCK_EQUIPMENT[0]]);
      const { result } = renderSearchHook();

      await flush();

      expect(result.current.equipmentData).toEqual([MOCK_EQUIPMENT[0]]);
    });
  });

  describe('search filtering', () => {
    it('filters by name and index case-insensitively', async () => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const { result } = renderSearchHook();
      await flush();

      act(() => {
        result.current.setSearchQuery('long');
      });
      expect(result.current.filteredEquipment).toEqual([MOCK_EQUIPMENT[0]]);

      act(() => {
        result.current.setSearchQuery('SHIELD');
      });
      expect(result.current.filteredEquipment).toEqual([MOCK_EQUIPMENT[1]]);

      // 'Light Crossbow' (name) has no hyphen; only its index 'light-crossbow'
      // matches, proving the index leg of the matcher independently.
      act(() => {
        result.current.setSearchQuery('t-cross');
      });
      expect(result.current.filteredEquipment).toEqual([MOCK_EQUIPMENT[7]]);
    });

    it('returns no results for whitespace-only or non-matching queries', async () => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const { result } = renderSearchHook();
      await flush();

      act(() => {
        result.current.setSearchQuery('   ');
      });
      expect(result.current.filteredEquipment).toEqual([]);

      act(() => {
        result.current.setSearchQuery('nonexistent');
      });
      expect(result.current.filteredEquipment).toEqual([]);
    });

    it('limits filtered results to 20 items', async () => {
      const manyItems = Array.from({ length: 25 }, (_, i) => ({
        name: `Item ${i}`,
        index: `item-${i}`,
        equipment_category: 'Weapon',
      }));
      loadEquipment.mockResolvedValue(manyItems);
      const { result } = renderSearchHook();
      await flush();

      act(() => {
        result.current.setSearchQuery('item');
      });

      expect(result.current.filteredEquipment).toHaveLength(20);
      expect(result.current.filteredEquipment[0]).toEqual(manyItems[0]);
    });
  });

  describe('category filtering', () => {
    it('filters by category alone (no search query)', async () => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const { result } = renderSearchHook();
      await flush();

      act(() => {
        result.current.handleCategoryChange('Armor');
      });

      expect(result.current.filteredEquipment).toEqual([
        MOCK_EQUIPMENT[3], // Leather Armor
      ]);

      // Owner ruling 2026-12-18: the Shield row's equipment_category is corrected
      // 'Armor' → 'Shield' (a shield is not armor) — it gets its own bucket.
      act(() => {
        result.current.handleCategoryChange('Shield');
      });

      expect(result.current.filteredEquipment).toEqual([
        MOCK_EQUIPMENT[1], // Shield
      ]);
    });

    it('combines search query with category filter', async () => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const { result } = renderSearchHook();
      await flush();

      act(() => {
        result.current.setSearchQuery('sword');
        result.current.handleCategoryChange('Weapon');
      });

      expect(result.current.filteredEquipment).toEqual([MOCK_EQUIPMENT[0]]);

      act(() => {
        result.current.handleCategoryChange('Armor');
      });
      expect(result.current.filteredEquipment).toEqual([]);
    });

    it('returns unique categories including All', async () => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const { result } = renderSearchHook();
      await flush();

      expect(result.current.uniqueCategories).toEqual([
        'All', 'Weapon', 'Shield', 'Armor', 'Simple Melee', 'Potion',
      ]);
    });
  });

  describe('selected-inventory filtering', () => {
    it.each([
      ['backpack', 'setShowOnlySelectedBackpack', ['Longsword', 'Shield'], 'long', [MOCK_EQUIPMENT[0]]],
      ['equipped', 'setShowOnlySelectedEquipped', ['Dagger', 'Rapier'], 'a', [MOCK_EQUIPMENT[4], MOCK_EQUIPMENT[5]]],
    ])('filters to %s inventory items when the showOnlySelected toggle is on', async (field, setter, items, query, expected) => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const inventory = { backpack: [], equipped: [] };
      inventory[field] = items;
      const { result } = renderSearchHook(inventory);
      await flush();

      act(() => {
        result.current.handleSearchFieldFocus(field);
        result.current.setSearchQuery(query);
      });
      await flush();

      act(() => {
        result.current[setter](true);
      });
      await flush();

      expect(result.current.filteredEquipment).toEqual(expected);
    });
  });

  describe('handleSearchFieldFocus', () => {
    it('sets searchField and clears query and filtered results', async () => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const { result } = renderSearchHook();
      await flush();

      act(() => {
        result.current.setSearchQuery('long');
      });
      expect(result.current.filteredEquipment).toEqual([MOCK_EQUIPMENT[0]]);

      act(() => {
        result.current.handleSearchFieldFocus('backpack');
      });

      expect(result.current.searchField).toBe('backpack');
      expect(result.current.searchQuery).toBe('');
      expect(result.current.filteredEquipment).toEqual([]);
    });
  });

  describe('handleEquipmentSelect', () => {
    it.each([
      ['backpack', MOCK_EQUIPMENT[0], 'Longsword'],
      ['equipped', MOCK_EQUIPMENT[1], 'Shield'],
    ])('appends the selected item to %s and clears search state', async (field, item, name) => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const { result } = renderSearchHook();
      await flush();

      act(() => {
        result.current.handleSearchFieldFocus(field);
      });

      act(() => {
        result.current.handleEquipmentSelect(item);
      });

      expect(onTempInventoryChange).toHaveBeenCalledWith(field, [name]);
      expect(onInventoryChange).toHaveBeenCalledWith(field, [name]);
      expect(result.current.searchField).toBeNull();
      expect(result.current.searchQuery).toBe('');
      expect(result.current.filteredEquipment).toEqual([]);
    });
  });

  describe('handleAddCustomItem', () => {
    it.each([
      ['backpack', 'Magic Sword'],
      ['equipped', 'Magic Shield'],
    ])('appends the custom item to %s and clears search state', async (field, name) => {
      loadEquipment.mockResolvedValue(MOCK_EQUIPMENT);
      const { result } = renderSearchHook();
      await flush();

      act(() => {
        result.current.handleSearchFieldFocus(field);
      });

      act(() => {
        result.current.handleAddCustomItem(name);
      });

      expect(onTempInventoryChange).toHaveBeenCalledWith(field, [name]);
      expect(onInventoryChange).toHaveBeenCalledWith(field, [name]);
      expect(result.current.searchField).toBeNull();
      expect(result.current.searchQuery).toBe('');
    });
  });

  describe('handleKeyDown', () => {
    it('adds trimmed custom item on Enter', async () => {
      const { result } = renderSearchHook();

      act(() => {
        result.current.handleSearchFieldFocus('backpack');
        result.current.setSearchQuery('  Magic Sword  ');
      });

      act(() => {
        result.current.handleKeyDown({ key: 'Enter' });
      });

      expect(onTempInventoryChange).toHaveBeenCalledWith('backpack', ['Magic Sword']);
      expect(onInventoryChange).toHaveBeenCalledWith('backpack', ['Magic Sword']);
    });

    it('does not add custom item on Enter with whitespace-only query', async () => {
      const { result } = renderSearchHook();

      act(() => {
        result.current.handleSearchFieldFocus('backpack');
        result.current.setSearchQuery('   ');
      });

      act(() => {
        result.current.handleKeyDown({ key: 'Enter' });
      });

      expect(onTempInventoryChange).not.toHaveBeenCalled();
    });

    it('does not add custom item for non-Enter key', async () => {
      const { result } = renderSearchHook();

      act(() => {
        result.current.handleSearchFieldFocus('backpack');
        result.current.setSearchQuery('Magic Sword');
      });

      act(() => {
        result.current.handleKeyDown({ key: 'Escape' });
      });

      expect(onTempInventoryChange).not.toHaveBeenCalled();
    });
  });
});