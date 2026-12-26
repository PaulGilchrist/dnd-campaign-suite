// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CharInventory read-only purse row (improve sheet-purse-read-face, backlog 2026-11-17 AB):
// the sheet's inventory area surfaces the character's coin via the SHARED
// characterCurrency rule (services/campaign/characterCurrency.js). The resolution rule
// itself is unit-tested in services/campaign/characterCurrency.test.js; this file owns
// ONLY the row's rendered face: coin text format (display order pp→gp→sp→cp, zero coins
// omitted), NO row for an empty purse, strictly read-only, and placement above the item
// sections. Seam map: family lives in CharInventory.edgeCases.test.jsx.
import { describe, it, expect, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { createRenderComponent } from './charInventory.test-utils.jsx';

function purseRow() {
  const label = screen.queryByText('Purse:');
  return label ? label.parentElement : null;
}

const emptySections = { magicItems: [], equipped: [], backpack: [] };

describe('CharInventory purse row', () => {
  let helpers;

  beforeEach(() => {
    helpers = createRenderComponent();
    helpers.setup();
  });

  it('renders "Purse: 10 gp" read-only for a gold-only character (AasimarTest fixture shape)', () => {
    helpers.renderComponent({ inventory: { ...emptySections, gold: 10 } });
    expect(purseRow().textContent.replace(/\s+/g, ' ').trim()).toBe('Purse: 10 gp');
    expect(purseRow().querySelector('button, input, select, textarea, [role=button], .clickable')).toBeNull();
  });

  it('renders a currency block in display order pp→gp→sp→cp, omitting zero coins (block wins over gold)', () => {
    helpers.renderComponent({
      inventory: { ...emptySections, gold: 10, currency: { pp: 2, gp: 10, sp: 0, cp: 1 } },
    });
    expect(purseRow().textContent.replace(/\s+/g, ' ').trim()).toBe('Purse: 2 pp, 10 gp, 1 cp');
  });

  it('renders NO purse row for an empty purse (all-zero block even with gold present, or zero gold)', () => {
    helpers.renderComponent({ inventory: { ...emptySections, gold: 10, currency: { pp: 0, gp: 0, sp: 0, cp: 0 } } });
    expect(screen.queryByText('Purse:')).not.toBeInTheDocument();
    helpers.renderComponent({ inventory: { ...emptySections, gold: 0 } });
    expect(screen.queryByText('Purse:')).not.toBeInTheDocument();
  });

  it('rides inside the inventory area, above the Equipped section', () => {
    helpers.renderComponent({
      inventory: { magicItems: [], equipped: ['Longsword'], backpack: [], gold: 10 },
    });
    const row = purseRow();
    const section = screen.getByText('Inventory').parentElement;
    expect(section.contains(row)).toBe(true);
    expect(row.compareDocumentPosition(screen.getByText('Equipped:')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});