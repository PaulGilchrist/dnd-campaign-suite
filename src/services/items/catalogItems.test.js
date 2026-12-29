// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 23:26:42
// catalogItems — the shared catalog shape behind CatalogItemPickerModal.
// Fixtures mirror the REAL on-disk shapes: equipment.json rows carry
// equipment_category/cost/weight and string-array descriptions (or no
// description key at all — 144 such rows per the autofill backlog); magic-
// items.json rows carry an HTML `description`, `type`, `rarity`, numeric
// `price` (null = Priceless) and requiresAttunement.
import { describe, it, expect, vi } from 'vitest';
import {
    CATALOG_SOURCE_EQUIPMENT,
    CATALOG_SOURCE_MAGIC,
    equipmentDescriptionText,
    magicItemDescriptionText,
    buildCatalogEntries,
    filterCatalogEntries,
    catalogCategoryOptions,
    findMagicItemByName,
} from './catalogItems.js';

const EQUIPMENT = [
    {
        index: 'hempen-rope',
        name: 'Hempen Rope',
        equipment_category: 'Adventuring Gear',
        cost: { quantity: 1, unit: 'gp' },
        weight: 0.5,
        description: ['Made of hempen or silk.', 'Holds up to 20 lb.'],
    },
    {
        index: 'abacus',
        name: 'Abacus',
        equipment_category: 'Adventuring Gear',
        cost: { quantity: 2, unit: 'gp' },
        weight: 2,
        // No description key at all — the found-textless arm (Longsword-shaped).
    },
];

const MAGIC = [
    {
        index: 'bag_of_holding',
        name: 'Bag of Holding',
        description: '<p>Contents never spill out.</p><p>Weighs 15 lb. when loaded.</p>',
        rarity: 'uncommon',
        price: 500,
        requiresAttunement: false,
        type: 'Wondrous Item',
    },
    {
        index: 'ioun-stone',
        name: 'Ioun Stone',
        description: '<p>A stone glows faintly.</p>',
        rarity: 'rare',
        price: null,
        requiresAttunement: true,
        type: 'Wondrous Item',
    },
];

describe('description text flattening', () => {
    it('equipment: joins string arrays with blank lines, passes strings, maps missing to empty', () => {
        expect(equipmentDescriptionText(['a', 'b'])).toBe('a\n\nb');
        expect(equipmentDescriptionText('plain')).toBe('plain');
        expect(equipmentDescriptionText(undefined)).toBe('');
        expect(equipmentDescriptionText(null)).toBe('');
    });

    it('magic: flattens the catalog HTML to plain text; missing description is empty', () => {
        expect(magicItemDescriptionText(MAGIC[0])).toBe('Contents never spill out.\n\nWeighs 15 lb. when loaded.');
        expect(magicItemDescriptionText({ name: 'No Desc' })).toBe('');
    });
});

describe('buildCatalogEntries', () => {
    it('unifies both sources into one name-sorted list with per-source chips', () => {
        const entries = buildCatalogEntries(EQUIPMENT, MAGIC);
        expect(entries.map(e => e.name)).toEqual([
            'Abacus', 'Bag of Holding', 'Hempen Rope', 'Ioun Stone',
        ]);
        const rope = entries.find(e => e.name === 'Hempen Rope');
        expect(rope).toMatchObject({
            key: 'equipment:hempen-rope',
            source: CATALOG_SOURCE_EQUIPMENT,
            index: 'hempen-rope',
            category: 'Adventuring Gear',
            description: 'Made of hempen or silk.\n\nHolds up to 20 lb.',
            chips: ['Adventuring Gear', '1 gp', '0.5 lb'],
        });
        const bag = entries.find(e => e.name === 'Bag of Holding');
        expect(bag).toMatchObject({
            key: 'magic:bag_of_holding',
            source: CATALOG_SOURCE_MAGIC,
            category: 'Wondrous Item',
            description: 'Contents never spill out.\n\nWeighs 15 lb. when loaded.',
            chips: ['Wondrous Item', 'uncommon', '500 gp'],
        });
    });

    it('applies the magic price law: null is Priceless, a missing key adds no chip', () => {
        const entries = buildCatalogEntries([], [
            ...MAGIC,
            { index: 'no-price', name: 'No Price Row', type: 'Ring', rarity: 'common' },
        ]);
        expect(entries.find(e => e.name === 'Ioun Stone').chips).toContain('Priceless');
        expect(entries.find(e => e.name === 'Ioun Stone').chips).toContain('requires attunement');
        expect(entries.find(e => e.name === 'No Price Row').chips).toEqual(['Ring', 'common']);
    });

    it('absent inputs render the empty list; a present-but-wrong shape refuses loudly', () => {
        expect(buildCatalogEntries([], [])).toEqual([]);
        expect(buildCatalogEntries(undefined, undefined)).toEqual([]);

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(buildCatalogEntries({ not: 'an array' }, undefined)).toEqual([]);
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy.mock.calls[0][0]).toContain('not an array');
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('the magic lane refuses a present-but-non-array catalog loudly — the twin of the equipment guard', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // Magic alone: the refusal renders the empty face — no `.map is not a function` crash.
            expect(buildCatalogEntries([], { not: 'an array' })).toEqual([]);
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy.mock.calls[0][0]).toContain('not an array');

            // Mixed: the valid equipment rows survive; only the magic lane empties.
            expect(buildCatalogEntries(EQUIPMENT, { not: 'an array' }).map(e => e.name))
                .toEqual(['Abacus', 'Hempen Rope']);
            expect(errorSpy).toHaveBeenCalledTimes(2);
        } finally {
            errorSpy.mockRestore();
        }
    });
});

describe('filterCatalogEntries', () => {
    const entries = buildCatalogEntries(EQUIPMENT, MAGIC);

    it('matches trimmed case-insensitive substrings of name AND index (the wizards\' predicate)', () => {
        expect(filterCatalogEntries(entries, { query: 'BAG' }).map(e => e.name)).toEqual(['Bag of Holding']);
        expect(filterCatalogEntries(entries, { query: '  g of  ' }).map(e => e.name)).toEqual(['Bag of Holding']);
        expect(filterCatalogEntries(entries, { query: 'bag_of_holding' }).map(e => e.name)).toEqual(['Bag of Holding']);
        expect(filterCatalogEntries(entries, { query: 'STONE' }).map(e => e.name)).toEqual(['Ioun Stone']);
        expect(filterCatalogEntries(entries, { query: 'nonexistent' })).toEqual([]);
    });

    it('scopes by source and by category, both pass through on \'all\'', () => {
        expect(filterCatalogEntries(entries, { source: CATALOG_SOURCE_MAGIC }).map(e => e.name))
            .toEqual(['Bag of Holding', 'Ioun Stone']);
        expect(filterCatalogEntries(entries, { source: CATALOG_SOURCE_EQUIPMENT }).map(e => e.name))
            .toEqual(['Abacus', 'Hempen Rope']);
        expect(filterCatalogEntries(entries, { category: 'Adventuring Gear' }).map(e => e.name))
            .toEqual(['Abacus', 'Hempen Rope']);
        expect(filterCatalogEntries(entries, { source: 'all', category: 'all' })).toHaveLength(4);
    });

    it('combines query + source + category (a scoped miss is empty, not a fallback)', () => {
        expect(filterCatalogEntries(entries, { query: 'bag', source: CATALOG_SOURCE_EQUIPMENT })).toEqual([]);
        expect(filterCatalogEntries(entries, { query: '  bag  ', source: CATALOG_SOURCE_MAGIC }))
            .toHaveLength(1);
    });
});

describe('catalogCategoryOptions', () => {
    const entries = buildCatalogEntries(EQUIPMENT, MAGIC);

    it('merges equipment categories with magic types for \'all\' and scopes per source', () => {
        expect(catalogCategoryOptions(entries, 'all')).toEqual(['Adventuring Gear', 'Wondrous Item']);
        expect(catalogCategoryOptions(entries, CATALOG_SOURCE_EQUIPMENT)).toEqual(['Adventuring Gear']);
        expect(catalogCategoryOptions(entries, CATALOG_SOURCE_MAGIC)).toEqual(['Wondrous Item']);
    });

    it('drops empty categories and sorts deterministically', () => {
        const mixed = buildCatalogEntries(
            [{ index: 'z', name: 'Zed', equipment_category: 'Tools' }, { index: 'a', name: 'Abe' }],
            [{ index: 'm', name: 'Mag', type: 'Ring' }],
        );
        expect(catalogCategoryOptions(mixed, 'all')).toEqual(['Ring', 'Tools']);
    });
});

describe('findMagicItemByName', () => {
    it('finds on trimmed case-insensitive whole-name match and never substring-matches', () => {
        expect(findMagicItemByName(MAGIC, '  bag of HOLDING ')).toBe(MAGIC[0]);
        expect(findMagicItemByName(MAGIC, 'Bag')).toBeNull();
        expect(findMagicItemByName(MAGIC, 'of Holding')).toBeNull();
    });

    it('returns null for empty names and absent data', () => {
        expect(findMagicItemByName(MAGIC, '')).toBeNull();
        expect(findMagicItemByName(MAGIC, undefined)).toBeNull();
        expect(findMagicItemByName(undefined, 'Bag of Holding')).toBeNull();
    });

    it('refuses a present-but-non-array catalog loudly — the sibling catalogArray guard, no crash', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // The old bare `(catalog || [])` let a truthy non-array through to `.find`
            // (`TypeError: .find is not a function`); now it refuses and returns null.
            expect(findMagicItemByName({ not: 'an array' }, 'Bag of Holding')).toBeNull();
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy.mock.calls[0][0]).toContain('not an array');
            // Absence stays silent — nothing-loaded-yet is not a fault (no error logged).
            errorSpy.mockClear();
            expect(findMagicItemByName(undefined, 'Bag of Holding')).toBeNull();
            expect(errorSpy).not.toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });
});