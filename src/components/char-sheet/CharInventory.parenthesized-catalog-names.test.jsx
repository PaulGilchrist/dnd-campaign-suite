// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Regression pin for the paren-strip bug: catalog rows whose stored name legitimately
// contains parentheses ("Ruby Dust (1,500 gp)" is a verbatim equipment.json name) must
// resolve via the FULL stored name FIRST. The parenthetical strip survives only as the
// fallback for quantity suffixes ("Arrows (10)" → "Arrows", pinned in popup.test.jsx's
// "Rations (10)" compound lane). itemMeta is keyed on the full stored name here, matching
// how renderItems keys the ×N quantity chip (seam map in CharInventory.edgeCases.test.jsx).

import { describe, it, expect, beforeEach } from 'vitest';
import { createRenderComponent } from './charInventory.test-utils.jsx';

describe('CharInventory parenthesized catalog names', () => {
  let helpers;

  beforeEach(() => {
    helpers = createRenderComponent();
    helpers.setup();
  });

  it('resolves a stored name that is itself a catalog row containing parentheses', async () => {
    helpers.setup([
      {
        name: 'Ruby Dust (1,500 gp)',
        index: 'ruby-dust-(1,500-gp)',
        desc: ['A ruby dust that can be used as a spell component.'],
        cost: { quantity: 1500, unit: 'gp' },
        weight: 0,
        equipment_category: 'Adventuring Gear',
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
    expect(callArg).toContain('<b>Ruby Dust (1,500 gp)</b>');
    expect(callArg).toContain('<b>Cost:</b> 1500 gp');
    expect(callArg).toContain('<b>Category:</b> Adventuring Gear');
    expect(callArg).not.toContain('not found in database');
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
    expect(callArg).toContain('<b>Ruby Dust (1,500 gp)</b>');
    expect(callArg).toContain('The expensive component grade.');
    expect(callArg).not.toContain('Plain dust.');
  });

  it('still falls back to the paren-stripped name for quantity-suffix items with no full-name row', async () => {
    helpers.setup([
      { name: 'Arrows', index: 'arrow', desc: ['Twenty pieces of ammunition.'], cost: { quantity: 5, unit: 'gp' } },
    ]);
    helpers.renderComponent({
      inventory: {
        magicItems: [],
        equipped: [],
        backpack: ['Arrows (10)'],
      },
    });
    await helpers.clickItemByText('Arrows (10)');
    const callArg = helpers.setPopupHtmlSpy.mock.calls[0][0];
    expect(callArg).toContain('<b>Arrows</b>');
    expect(callArg).toContain('Twenty pieces of ammunition.');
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
    // No catalog row: the meta description still renders (custom-item branch)…
    expect(callArg).toContain('Ground diamond for focus spells.');
    // …and it is no longer silently dropped by a stripped-name meta keying.
    expect(callArg).not.toContain('Item details not found');
  });
});
