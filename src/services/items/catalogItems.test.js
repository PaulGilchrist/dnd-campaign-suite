// catalogItems — the shared catalog shape behind CatalogItemPickerModal.
// Fixtures mirror the REAL on-disk shapes: equipment.json rows carry
// equipment_category/cost/weight and string-array descriptions (or no
// description key at all — 144 such rows per the autofill backlog); magic-
// items.json rows carry an HTML `description`, `type`, `rarity`, numeric
// `price` (null = Priceless) and requiresAttunement.
import { describe, it, expect } from 'vitest';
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

describe('equipmentDescriptionText', () => {
    it('joins string arrays with blank lines (the PartyInventory autofill idiom)', () => {
        expect(equipmentDescriptionText(['a', 'b'])).toBe('a\n\nb');
    });
    it('passes strings through and maps missing keys to empty string', () => {
        expect(equipmentDescriptionText('plain')).toBe('plain');
        expect(equipmentDescriptionText(undefined)).toBe('');
        expect(equipmentDescriptionText(null)).toBe('');
    });
});

describe('magicItemDescriptionText', () => {
    it('flattens the catalog HTML to plain text with paragraph breaks', () => {
        expect(magicItemDescriptionText(MAGIC[0])).toBe('Contents never spill out.\n\nWeighs 15 lb. when loaded.');
    });
    it('returns empty string for a missing description', () => {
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

    it('tolerates empty or absent catalog inputs', () => {
        expect(buildCatalogEntries([], [])).toEqual([]);
        expect(buildCatalogEntries(undefined, undefined)).toEqual([]);
    });
});

describe('filterCatalogEntries', () => {
    const entries = buildCatalogEntries(EQUIPMENT, MAGIC);

    it('matches case-insensitive name substrings (the wizards\' predicate)', () => {
        expect(filterCatalogEntries(entries, { query: 'BAG' }).map(e => e.name)).toEqual(['Bag of Holding']);
        expect(filterCatalogEntries(entries, { query: 'g of' }).map(e => e.name)).toEqual(['Bag of Holding']);
        expect(filterCatalogEntries(entries, { query: 'STONE' }).map(e => e.name)).toEqual(['Ioun Stone']);
    });

    it('matches the index slug as well as the name', () => {
        expect(filterCatalogEntries(entries, { query: 'bag_of_holding' }).map(e => e.name)).toEqual(['Bag of Holding']);
    });

    it('scopes by source and by category, both pass through on \'all\'', () => {
        expect(filterCatalogEntries(entries, { source: CATALOG_SOURCE_MAGIC }).map(e => e.name))
            .toEqual(['Bag of Holding', 'Ioun Stone']);
        expect(filterCatalogEntries(entries, { source: CATALOG_SOURCE_EQUIPMENT }).map(e => e.name))
            .toEqual(['Abacus', 'Hempen Rope']);
        expect(filterCatalogEntries(entries, { category: 'Adventuring Gear' }).map(e => e.name))
            .toEqual(['Abacus', 'Hempen Rope']);
        expect(filterCatalogEntries(entries, { source: CATALOG_SOURCE_MAGIC, category: 'Wondrous Item' }))
            .toHaveLength(2);
    });

    it('combines query + source + category (a scoped miss is empty, not a fallback)', () => {
        expect(filterCatalogEntries(entries, { query: 'bag', source: CATALOG_SOURCE_EQUIPMENT })).toEqual([]);
        expect(filterCatalogEntries(entries, { query: '  bag  ', source: CATALOG_SOURCE_MAGIC }))
            .toHaveLength(1);
    });
});

describe('catalogCategoryOptions', () => {
    const entries = buildCatalogEntries(EQUIPMENT, MAGIC);

    it('merges equipment categories with magic types for the all-sources dropdown', () => {
        expect(catalogCategoryOptions(entries, 'all')).toEqual(['Adventuring Gear', 'Wondrous Item']);
    });

    it('scopes the options per source', () => {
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
    it('finds on trimmed case-insensitive whole-name match', () => {
        expect(findMagicItemByName(MAGIC, '  bag of HOLDING ')).toBe(MAGIC[0]);
    });
    it('never substring-matches (the equipment autofill no-substring law)', () => {
        expect(findMagicItemByName(MAGIC, 'Bag')).toBeNull();
        expect(findMagicItemByName(MAGIC, 'of Holding')).toBeNull();
    });
    it('returns null for empty names and absent data', () => {
        expect(findMagicItemByName(MAGIC, '')).toBeNull();
        expect(findMagicItemByName(MAGIC, undefined)).toBeNull();
        expect(findMagicItemByName(undefined, 'Bag of Holding')).toBeNull();
    });
});
