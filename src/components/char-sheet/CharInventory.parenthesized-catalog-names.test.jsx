// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:07:40
// CharInventory parenthesized catalog names — the two seams unique to this file
// (family seam map in CharInventory.edgeCases.test.jsx):
//   1. Full-stored-name-FIRST resolution: a stored name that legitimately contains
//      parentheses ("Ruby Dust (1,500 gp)" mirrors a verbatim equipment.json row)
//      wins over a stripped-prefix match that would resolve a DIFFERENT row — the
//      paren-strip is demoted to fallback in handleItemClick (CharInventory.jsx).
//   2. itemMeta keyed on the FULL stored name: a meta key containing parentheses
//      resolves for the popup description via the custom-item branch, matching how
//      renderItems keys the ×N chip on the full name.
//
// Removed as redundant: the single-row "Ruby Dust (1,500 gp) resolves with full
// cost/category details" test — strictly weaker than the ordering test below (a
// single-row fixture cannot distinguish full-name-first from strip-then-fallback),
// and property-line rendering is owned by popup.test.jsx. The quantity-suffix strip
// fallback ("Arrows (10)" → "Arrows") was removed too: the identical execution path
// (full-name miss → strip → exact match → found) is pinned by itemLookup.test.jsx's
// "Box (Large) (Heavy)" test, and the fallback arm's existence by popup.test.jsx's
// "Rations (10)" compound lane (extraction before plural narrowing).

import { describe, it, expect, beforeEach } from 'vitest';
import { createRenderComponent } from './charInventory.test-utils.jsx';

describe('CharInventory parenthesized catalog names', () => {
  let helpers;

  beforeEach(() => {
    helpers = createRenderComponent();
  });

  it('prefers the exact full-name row when a stripped-prefix match would resolve a different row', async () => {
    helpers.setup([
      { name: 'Ruby Dust', index: 'ruby-dust', desc: ['Plain dust.'], cost: { quantity: 1, unit: 'cp' } },
      {
        name: 'Ruby Dust (1,500 gp)',
        index: 'ruby-dust-(1,500-gp)',
        desc: ['The expensive component grade.'],
        cost: { quantity: 1500, unit: 'gp' },
      },
    ]);
    helpers.renderComponent({
      inventory: {
        magicItems: [],
        equipped: [],
        backpack: ['Ruby Dust (1,500 gp)'],
      },
    });
    await helpers.clickItemByText('Ruby Dust (1,500 gp)');
    const callArg = helpers.setPopupHtmlSpy.mock.calls[0][0];
    // Found branch with the EXPENSIVE row: the full-name lookup won before the
    // strip could resolve the different "Ruby Dust" row.
    expect(callArg).toContain('<b>Ruby Dust (1,500 gp)</b>');
    expect(callArg).toContain('The expensive component grade.');
    expect(callArg).not.toContain('Plain dust.');
    expect(callArg).not.toContain('not found in database');
  });

  it('resolves an itemMeta description keyed on the full stored name', async () => {
    helpers.setup([]);
    helpers.renderComponent({
      inventory: {
        magicItems: [],
        equipped: [],
        backpack: ['Diamond Dust (100 gp)'],
        itemMeta: {
          'Diamond Dust (100 gp)': { quantity: 3, description: 'Ground diamond for focus spells.' },
        },
      },
    });
    // The ×3 quantity chip rides the same span's text — match by regex.
    await helpers.clickItemByText(/^Diamond Dust \(100 gp\)/);
    const callArg = helpers.setPopupHtmlSpy.mock.calls[0][0];
    // No catalog row: the meta description still renders via the custom-item
    // branch, titled with the FULL stored name…
    expect(callArg).toContain('<b>Diamond Dust (100 gp)</b>');
    expect(callArg).toContain('Ground diamond for focus spells.');
    // …and a parenthesized meta key is not missed by a stripped-name lookup
    // (which would fall through to the not-found message).
    expect(callArg).not.toContain('Item details not found');
  });
});