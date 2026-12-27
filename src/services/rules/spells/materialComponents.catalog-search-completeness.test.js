// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:47:37
// MATERIAL_REGISTRY ↔ inventory-catalog completeness law (owner ruling 2026-12-01):
// every costly-material component name that the strict `name === itemName` backpack
// gate (materialComponents.js hasMaterial) demands must be discoverable through the
// inventory wizard's Search Equipment modal (WizardStepInventory → useEquipmentSearch
// → loadEquipment → public/data/equipment.json), selecting which appends the EXACT
// registry name to the backpack. Partial-term search is acceptable; the selection
// must land byte-exact so a later cast passes the gate.
// Registry rows are ENUMERATED straight from materialComponents.js source (not a
// hand-copied spell list) so a newly added registry row is covered automatically;
// the census length pin fails loudly if the extraction ever stops matching instead
// of the completeness loop passing vacuously over an empty list. Byte-exact registry
// CONTENT pins (itemName/required per spell) live in materialComponents.test.js —
// this file owns ONLY the catalog-parity law.
// Kill matrix: removing/renaming any catalog row, diverging a registry itemName from
// the catalog, or bloating the catalog past the modal's 20-result cap for a
// component's first-word search reddens this file.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const equipment = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/equipment.json'), 'utf8')
);

// Extract the itemName of every MATERIAL_REGISTRY row from the source. Keys are
// single- OR double-quoted ("Heroes' Feast"); itemName values are single-quoted.
// The only object shape `... : { itemName: '...' }` in the file is the registry.
const registrySource = readFileSync(
  resolve(process.cwd(), 'src/services/rules/spells/materialComponents.js'),
  'utf8'
);
const registryItemNames = [...registrySource.matchAll(
  /(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*:\s*\{\s*itemName:\s*'([^']+)'/g
)].map(match => match[3]);

// Search predicate mirrored from useEquipmentSearch.js:23-28 (name/index substring,
// case-insensitive) plus the modal's result cap at useEquipmentSearch.js:44
// (results.slice(0, 20)) — the ONLY matcher the wizard modal applies.
const searchCatalog = (query) =>
  equipment.filter(item =>
    item.name.toLowerCase().includes(query) ||
    item.index.toLowerCase().includes(query)
  );

describe('MATERIAL_REGISTRY ↔ equipment catalog completeness', () => {
  it('census enumerates all 33 registry rows (extraction vacuity guard)', () => {
    // If the registry literal is reshaped so the extraction matches nothing (or a
    // row is added without a catalog check-in), this fails instead of the law test
    // below silently covering fewer rows than the registry holds.
    expect(registryItemNames).toHaveLength(33);
  });

  it('every registry itemName exists in the catalog under the EXACT name and is findable by partial-term search within the modal cap', () => {
    for (const itemName of [...new Set(registryItemNames)]) {
      // 1. Byte-exact existence — hasMaterial's `name === itemName` gate.
      const row = equipment.find(item => item.name === itemName);
      expect(row, `catalog row for ${itemName}`).toBeTruthy();
      // 2. Discoverability — the natural partial term a player types is the
      //    component name's first word, e.g. 'ruby' for 'Ruby Dust (1,500 gp)'.
      const partial = itemName.split(' ')[0].toLowerCase();
      const results = searchCatalog(partial);
      expect(
        results.some(item => item.name === itemName),
        `"${partial}" search finds ${itemName}`
      ).toBe(true);
      // 3. The exact row must survive the modal's slice(0, 20) cap.
      expect(results.length, `modal cap (slice 0,20) for "${partial}"`).toBeLessThanOrEqual(20);
    }
  });
});
