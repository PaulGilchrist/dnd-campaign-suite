// Catalog items — the shared shape behind the CatalogItemPickerModal (the
// search-and-pick door the chest-loot editor and the party-inventory item
// editor both open). The two catalogs already exist as cached loaders in
// dataLoader.js (loadEquipment -> /data/equipment.json, loadMagicItems ->
// /data/magic-items.json — both shared across rulesets, no 2024 variants);
// this module shapes them into ONE searchable list so consumers never
// re-merge or re-normalize:
//
//   • buildCatalogEntries  — equipment + magic rows unified, sorted by name,
//     each with pre-formatted display chips and a plain-text description
//     (equipment description arrays join with blank lines — the existing
//     PartyInventory autofill idiom; magic-item HTML is flattened through
//     sanitize.js's htmlToPlainText so free-text fields stay honest).
//   • filterCatalogEntries — the wizards' search predicate verbatim:
//     case-insensitive name/index substring (useEquipmentSearch.js), plus
//     source and category scoping.
//   • catalogCategoryOptions — the category dropdown's option list, derived
//     from the current source scope (equipment categories and magic types
//     share ONE dropdown; 'Armor' legitimately filters both catalogs).
//   • findMagicItemByName — conservative exact-match lookup (trim +
//     case-insensitive, NO substring/inversion tolerance — the same
//     no-substring law the equipment autofill matcher pins).
import { htmlToPlainText } from '../ui/sanitize.js';

export const CATALOG_SOURCE_EQUIPMENT = 'equipment';
export const CATALOG_SOURCE_MAGIC = 'magic';
export const CATALOG_SOURCE_CUSTOM = 'custom';

// Equipment descriptions ship as string arrays in equipment.json; the
// established autofill idiom (PartyInventory handleNameChange) joins them
// with blank lines. Strings pass through; missing keys are ''.
export function equipmentDescriptionText(description) {
    if (Array.isArray(description)) return description.join('\n\n');
    return typeof description === 'string' ? description : '';
}

// Magic-item descriptions ship as HTML in magic-items.json; free-text fields
// (chest rows, party items) get the flattened plain text instead.
export function magicItemDescriptionText(item) {
    return htmlToPlainText(item && item.description);
}

function equipmentChips(item) {
    const chips = [];
    if (item.equipment_category) chips.push(item.equipment_category);
    if (item.cost && item.cost.quantity != null && item.cost.unit) {
        chips.push(`${item.cost.quantity} ${item.cost.unit}`);
    }
    if (item.weight != null) chips.push(`${item.weight} lb`);
    return chips;
}

function magicChips(item) {
    const chips = [];
    if (item.type) chips.push(item.type);
    if (item.rarity) chips.push(item.rarity);
    if (item.requiresAttunement) chips.push('requires attunement');
    // Price law mirrors WizardStepMagicItems: null means Priceless,
    // undefined (no key) means no chip.
    if (item.price === null) chips.push('Priceless');
    else if (typeof item.price === 'number') chips.push(`${item.price.toLocaleString('en-US')} gp`);
    return chips;
}

// One entry shape for BOTH sources so the picker renders a single list:
// `category` is equipment_category for equipment rows and `type` for magic
// rows — the unified category dropdown filters on this one field.
//
// Malformed-catalog guard: the loaders' contract is "array, or [] after a
// logged failure", but a non-array (bad JSON shape served to the client)
// must not crash the picker — validate first, log loudly, render the empty
// face. The picker writes nothing, so the refusal is total. Absence
// (null/undefined — nothing loaded yet) is the empty list WITHOUT the error:
// only a present-but-wrong shape is a fault.
function catalogArray(value, label) {
    if (value == null) return [];
    if (Array.isArray(value)) return value;
    console.error(`[catalog] ${label} catalog is not an array — showing an empty list instead:`, value);
    return [];
}

export function buildCatalogEntries(equipmentData, magicItemData) {
    const equipment = catalogArray(equipmentData, 'equipment').map(item => ({
        key: `${CATALOG_SOURCE_EQUIPMENT}:${item.index || item.name}`,
        source: CATALOG_SOURCE_EQUIPMENT,
        name: item.name,
        index: item.index || '',
        category: item.equipment_category || '',
        description: equipmentDescriptionText(item.description),
        chips: equipmentChips(item),
    }));
    const magic = catalogArray(magicItemData, 'magic-item').map(item => ({
        key: `${CATALOG_SOURCE_MAGIC}:${item.index || item.name}`,
        source: CATALOG_SOURCE_MAGIC,
        name: item.name,
        index: item.index || '',
        category: item.type || '',
        description: magicItemDescriptionText(item),
        chips: magicChips(item),
    }));
    return [...equipment, ...magic].sort((a, b) => a.name.localeCompare(b.name));
}

// The wizards' predicate, verbatim: case-insensitive substring over name and
// index (useEquipmentSearch.js / SelectableList.jsx agree on exactly this).
// Source and category scope with 'all' as the pass-through value.
export function filterCatalogEntries(entries, { query = '', source = 'all', category = 'all' } = {}) {
    const q = query.trim().toLowerCase();
    return entries.filter(entry => {
        if (source !== 'all' && entry.source !== source) return false;
        if (category !== 'all' && entry.category !== category) return false;
        if (!q) return true;
        return entry.name.toLowerCase().includes(q) || entry.index.toLowerCase().includes(q);
    });
}

// Category dropdown options for the current source scope: unique category
// values sorted alphabetically. 'all' source merges equipment categories
// with magic types (overlapping values like 'Armor' collapse to one option).
export function catalogCategoryOptions(entries, source = 'all') {
    const scoped = source === 'all' ? entries : entries.filter(entry => entry.source === source);
    const values = new Set();
    for (const entry of scoped) {
        if (entry.category) values.add(entry.category);
    }
    return [...values].sort((a, b) => a.localeCompare(b));
}

// Exact-match magic lookup for the party-inventory name autofill: trimmed,
// case-insensitive, WHOLE-name only. The equipment matcher's comma-inversion
// tolerance ("Rope, Hempen") is deliberately NOT extended — magic-item names
// do not carry PHB sort-order inversions, and substring matching is barred
// by the equipment autofill's pinned no-substring law.
export function findMagicItemByName(magicItemData, name) {
    const target = String(name || '').trim().toLowerCase();
    if (!target) return null;
    return catalogArray(magicItemData, 'magic-item').find(item => String(item.name || '').trim().toLowerCase() === target) || null;
}
