// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:48:53
// CharInventory equipment-data guards in the popup builder (seams unique to this
// file; family seam map in CharInventory.edgeCases.test.jsx):
//   - desc as a non-array string is dropped by the Array.isArray guard in
//     buildItemPopupHtml — the popup still renders the found item cleanly, with
//     neither the raw string nor the catch-branch error.
//   - weight: 0 renders "Weight: 0" in buildPropertyLines: the `!= null` presence
//     guard mirrors the cost arm's zero-honesty (public/data/equipment.json ships
//     real weight:0 rows); absent weight stays hidden. The positive leg uses the
//     verbatim Alms box disk row as an anti-drift pin — if its weight ever changes
//     on disk this test fails loudly and the fixture must move to another genuine
//     weight:0 row.
// Siblings own: truthy cost/weight/category + desc-array join + not-found +
// load-error (popup.test.jsx); cost null vs zero-quantity (edgeCases.test.jsx);
// meta desc precedence (itemMeta.test.jsx).
import { describe, it, expect, beforeEach } from 'vitest';
import { createRenderComponent } from './charInventory.test-utils.jsx';
import realEquipment from '../../../public/data/equipment.json';

describe('CharInventory equipment data edge cases', () => {
  let helpers;

  beforeEach(() => {
    helpers = createRenderComponent();
    helpers.setup();
  });

  it('drops a non-array string desc via the Array.isArray guard and still opens the popup without an error', async () => {
    helpers.setup([
      { name: 'String Desc Item', index: 'string-desc-item', desc: 'A description string' },
    ]);
    const stats = { inventory: { magicItems: [], equipped: ['String Desc Item'], backpack: [] } };
    helpers.renderComponent(stats);
    await helpers.clickItemByText('String Desc Item');
    const callArg = helpers.setPopupHtmlSpy.mock.calls[0][0];
    expect(callArg).toContain('<b>String Desc Item</b>');
    expect(callArg).not.toContain('A description string');
    // Proves the guard branch handled it — without Array.isArray, .map on a
    // string would throw and the catch-branch error popup would appear instead.
    expect(callArg).not.toContain('Error loading item details');
    // The found branch, not a lookup regression: the not-found branch echoes the
    // same title and omits both desc and error text, so it would pass without this.
    expect(callArg).not.toContain('not found in database');
  });

  it('renders the Weight line for a present weight of 0 while an absent weight stays hidden', async () => {
    // Positive leg is the VERBATIM real disk row (anti-drift: if Alms box ever
    // gains a non-zero weight on disk, the weight === 0 pin below fails loudly
    // and this branch's fixture must move to another genuine weight:0 row).
    const almsBox = realEquipment.find(e => e.name === 'Alms box');
    expect(almsBox).toBeDefined();
    expect(almsBox.weight).toBe(0);
    helpers.setup([
      almsBox,
      {
        name: 'No Weight Field Item',
        index: 'no-weight-field-item',
        cost: { quantity: 2, unit: 'gp' },
        equipment_category: 'Adventuring Gear',
      },
    ]);
    const stats = { inventory: { magicItems: [], equipped: ['Alms box', 'No Weight Field Item'], backpack: [] } };
    helpers.renderComponent(stats);
    // Regex because the first item's span text includes the ', ' separator.
    await helpers.clickItemByText(/^Alms box/);
    const zeroArg = helpers.setPopupHtmlSpy.mock.calls[0][0];
    expect(zeroArg).toContain('<b>Alms box</b>');
    // Symmetric honor (owner ruling 2026-10-22): a genuine weight:0 renders
    // "Weight: 0" in the same house format as non-zero ("Weight: 3", pinned by
    // popup.test.jsx). Pre-fix the Alms box popup carried "Cost: 0 cp" yet no
    // Weight line — the asymmetry the field-presence guard now closes.
    expect(zeroArg).toContain('<b>Weight:</b> 0');
    expect(zeroArg).toContain('<b>Cost:</b> 2 gp');
    // Absence arm: no weight field means no Weight line — symmetric with the
    // cost arm omitting an absent/null cost object (edgeCases.test.jsx).
    await helpers.clickItemByText('No Weight Field Item');
    const absentArg = helpers.setPopupHtmlSpy.mock.calls[1][0];
    expect(absentArg).toContain('<b>No Weight Field Item</b>');
    expect(absentArg).not.toContain('Weight:');
    expect(absentArg).toContain('<b>Cost:</b> 2 gp');
  });
});
