// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-01
// MATERIAL_REGISTRY ↔ inventory-catalog completeness law (owner ruling 2026-12-01):
// every costly-material component name that the strict `name === itemName` backpack
// gate (materialComponents.js hasMaterial) demands must be discoverable through the
// inventory wizard's Search Equipment modal (WizardStepInventory → useEquipmentSearch
// → loadEquipment → public/data/equipment.json), selecting which appends the EXACT
// registry name to the backpack. Partial-term search is acceptable; the selection
// must land byte-exact so a later cast passes the gate.
// Kill matrix: removing/renaming any catalog row, or diverging a registry itemName
// from the catalog, reddens this file.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { getConsumedMaterial } from './materialComponents.js';

const equipment = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/equipment.json'), 'utf8')
);

// Spell names keyed in MATERIAL_REGISTRY (Stone Skin carries the 5e alias twin —
// getConsumedMaterial folds it onto the same row, so the census uses canonical keys).
const REGISTERED_SPELLS = [
  'Animate Dead', 'Create Undead', 'Arcane Lock', 'Astral Projection', 'Awaken',
  'Clone', 'Continual Flame', 'Divination', 'Find Familiar', 'Forcecage',
  'Gentle Repose', 'Glyph of Warding', 'Greater Restoration', 'Hallow',
  "Heroes' Feast", 'Illusory Script', 'Legend Lore', 'Magic Circle', 'Magic Mouth',
  'Nondetection', 'Planar Binding', 'Protection from Evil and Good', 'Raise Dead',
  'Reincarnate', 'Resurrection', 'Revivify', 'Sequester', 'Simulacrum', 'Stone Skin',
  'Symbol', 'Teleportation Circle', 'True Resurrection', 'True Seeing',
];

const itemNames = [...new Set(
  REGISTERED_SPELLS.map(name => getConsumedMaterial({ name }).itemName)
)];

// Search predicate mirrored from useEquipmentSearch.js:23-28 — the ONLY matcher the
// wizard modal applies (name/index substring, case-insensitive), capped at 20 results.
const searchCatalog = (query) =>
  equipment.filter(item =>
    item.name.toLowerCase().includes(query) ||
    item.index.toLowerCase().includes(query)
  );

describe('MATERIAL_REGISTRY ↔ equipment catalog completeness', () => {
  it('census covers every registry row', () => {
    for (const name of REGISTERED_SPELLS) {
      expect(getConsumedMaterial({ name }), `registry row for ${name}`).toBeTruthy();
    }
    // 33 registered spells, 31 unique components ('Diamond (1,000 gp)' is shared by
    // Clone and Resurrection, 'Diamond Dust (100 gp)' by Greater Restoration and Stone Skin).
    expect(itemNames).toHaveLength(31);
  });

  it('every registry itemName exists in the catalog under the EXACT name', () => {
    for (const itemName of itemNames) {
      const row = equipment.find(item => item.name === itemName);
      expect(row, `catalog row for ${itemName}`).toBeTruthy();
    }
  });

  it('every registry itemName is findable with a partial-term search whose results fit the modal cap', () => {
    for (const itemName of itemNames) {
      // First word of the component name, e.g. 'ruby' for 'Ruby Dust (1,500 gp)' —
      // the natural partial term a player types.
      const partial = itemName.split(' ')[0].toLowerCase();
      const results = searchCatalog(partial);
      expect(
        results.some(item => item.name === itemName),
        `"${partial}" search finds ${itemName}`
      ).toBe(true);
      expect(results.length, `modal cap (slice 0,20) for "${partial}"`).toBeLessThanOrEqual(20);
    }
  });
});
