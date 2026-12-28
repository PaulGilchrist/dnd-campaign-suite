// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:40:14
// Item 4: the NPC row earns a labeled Print Card button next to the
// initiative verb. It must (a) never be gated — lore-only NPCs print a
// clean roleplay card too, (b) stop the row click from ALSO opening the
// editor, and (c) hand the row object straight to the container's handout
// state (the container owns the preview). The container side (preview
// portal) is not pinned in NPCs.test.jsx, so this file is the only
// print-lane coverage — kept, not duplicated.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import NPCListItem from './NPCListItem.jsx';

describe('NPCListItem — Print Card button', () => {
  const npc = {
    name: 'Marta Copperkettle',
    race: '',
    classRole: '',
    attitude: 'neutral',
    armorClass: null,
    hitPoints: null,
    actions: [],
  };

  const renderRow = (overrides = {}) => {
    const onEdit = vi.fn();
    const onPrintNPC = vi.fn();
    render(
      <NPCListItem
        npc={npc}
        campaignName="test-campaign"
        onEdit={onEdit}
        onAddToInitiative={vi.fn()}
        onPrintNPC={onPrintNPC}
        {...overrides}
      />
    );
    return { onEdit, onPrintNPC };
  };

  it('a lore-only row earns an enabled Print Card verb that hands the exact row to the handout lane without opening the editor', () => {
    // npc has no AC/HP — a gate like disabled={!hasStats} would fail the
    // enabled check; the handout lane receives the row object itself.
    const { onEdit, onPrintNPC } = renderRow();
    const btn = screen.getByRole('button', { name: 'Print card for Marta Copperkettle' });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(onPrintNPC).toHaveBeenCalledTimes(1);
    expect(onPrintNPC).toHaveBeenCalledWith(npc);
    expect(onEdit).not.toHaveBeenCalled();
  });
});
