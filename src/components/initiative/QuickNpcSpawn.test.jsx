// Quick-NPC-join picker (improve 2026-12-30). Component lane only: the NPC
// list comes through npcsService.loadNPCs (mocked — the service lane is owned
// by its own tests), and the combat-stat filter is the SHARED npcHasStatBlock
// predicate (its bytes are pinned by npcStatBlockUtils.test.js) — asserted
// here at the PICKER face to prove the component actually drives it. What the
// Add press dispatches (the npc row) is pinned here; the join bytes the
// handler produces are owned by createCreatureHandlers.test.jsx, the DOM
// open-legs ("+" keydown + button) by initiative-callbacks.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn() }));

import QuickNpcSpawn from './QuickNpcSpawn.jsx';
import { loadNPCs } from '../../services/npcs/npcsService.js';

// Combat-ready rows (numeric AC + positive HP — the tracker can run them).
const GANDALF = { name: 'Gandalf', armorClass: 15, hitPoints: '9 (2d8)', race: 'Human' };
const BOG = { name: 'Bog', armorClass: 12, hitPoints: 22 };
// Lore-only rows — no AC/HP: filtered out of the picker.
const LORE = { name: 'Mayor Thistle', armorClass: null, hitPoints: '' };

function mockNpcList(npcs) {
    loadNPCs.mockResolvedValue({ npcs });
}

function mount(onAddNpc = vi.fn(), ref = undefined) {
    render(<QuickNpcSpawn ref={ref} onAddNpc={onAddNpc} campaignName='test-campaign' />);
    return onAddNpc;
}

async function openPicker(onAddNpc = vi.fn()) {
    mount(onAddNpc);
    fireEvent.click(screen.getByRole('button', { name: '+ NPC' }));
    return onAddNpc;
}

// The list face lands after the open-fetch settles; waitFor both flushes the
// fetch AND the setState so row assertions are honest.
async function awaitRows() {
    await waitFor(() => expect(loadNPCs).toHaveBeenCalledWith('test-campaign'));
    await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.queryByText(/Loading NPCs/)).not.toBeInTheDocument();
    });
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('QuickNpcSpawn trigger + list face', () => {
    it('renders only the trigger until pressed, then a dialog listing ONLY combat-ready NPCs', async () => {
        mockNpcList([GANDALF, BOG, LORE]);
        await openPicker();
        await awaitRows();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Select Gandalf', exact: true })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Select Bog', exact: true })).toBeInTheDocument();
        // The lore-only row never renders — the list is the combat-stats gate.
        expect(screen.queryByText('Mayor Thistle')).not.toBeInTheDocument();
    });

    it('row meta names the resolved AC and HP (dice-formatted HP joins at its leading total)', async () => {
        mockNpcList([GANDALF, BOG]);
        await openPicker();
        await awaitRows();
        expect(screen.getByRole('button', { name: 'Select Gandalf', exact: true })).toHaveTextContent('AC 15 · 9 HP');
        expect(screen.getByRole('button', { name: 'Select Bog', exact: true })).toHaveTextContent('AC 12 · 22 HP');
    });

    it('shows a loading note and no rows while the NPC list is still arriving', async () => {
        let settle;
        loadNPCs.mockReturnValue(new Promise((resolve) => { settle = resolve; }));
        mount();
        fireEvent.click(screen.getByRole('button', { name: '+ NPC' }));
        expect(screen.getByText(/Loading NPCs/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Select / })).not.toBeInTheDocument();
        await act(async () => { settle({ npcs: [GANDALF] }); });
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Select Gandalf', exact: true })).toBeInTheDocument();
        });
    });

    it('a failed fetch is an honest refusal — alert note, no fake-empty list, Cancel closes', async () => {
        loadNPCs.mockRejectedValue(new Error('NPCs lane unavailable'));
        mount();
        fireEvent.click(screen.getByRole('button', { name: '+ NPC' }));
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent('NPCs lane unavailable');
        });
        expect(screen.queryByRole('button', { name: /^Select / })).not.toBeInTheDocument();
        expect(screen.queryByText(/No current NPCs have combat stats/)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('closes on Escape and on Cancel with zero add calls', async () => {
        mockNpcList([GANDALF]);
        const onAdd = await openPicker();
        await awaitRows();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '+ NPC' }));
        await awaitRows();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(onAdd).not.toHaveBeenCalled();
    });
});

describe('QuickNpcSpawn selection + add', () => {
    it('keeps Add validation-blocked until a row is picked, then names the exact NPC', async () => {
        mockNpcList([GANDALF, BOG]);
        const onAdd = await openPicker();
        await awaitRows();

        const cta = screen.getByRole('button', { name: /^Add$/ });
        expect(cta).toBeDisabled();
        // A press with nothing selected writes nothing and never closes the dialog.
        fireEvent.click(cta);
        expect(onAdd).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        // Selection rides aria-pressed exclusively (sibling-picker idiom).
        const gandalfRow = screen.getByRole('button', { name: 'Select Gandalf', exact: true });
        expect(gandalfRow).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(gandalfRow);
        expect(gandalfRow).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'Select Bog', exact: true })).toHaveAttribute('aria-pressed', 'false');

        const addCta = screen.getByRole('button', { name: 'Add Gandalf' });
        expect(addCta).toBeEnabled();
        fireEvent.click(addCta);
        // The join rides the NPC-page lane with the FULL npc row — the handler
        // (createCreatureHandlers.test.jsx) owns what the service does with it.
        expect(onAdd).toHaveBeenCalledTimes(1);
        expect(onAdd).toHaveBeenCalledWith(GANDALF);
    });

    it('an Add press closes the picker synchronously — one join call, no lingering scrim', async () => {
        mockNpcList([BOG]);
        const onAdd = await openPicker();
        await awaitRows();
        fireEvent.click(screen.getByRole('button', { name: 'Select Bog', exact: true }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Bog' }));
        expect(onAdd).toHaveBeenCalledTimes(1);
        expect(onAdd).toHaveBeenCalledWith(BOG);
        // Closed synchronously with the press (run BN law) — the overlay div
        // IS the dialog element, so the role query alone is the honest check.
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('QuickNpcSpawn zero-combat-ready-NPCs popup (owner ask 2026-12-30)', () => {
    it('with no combat-ready NPCs the dropdown NEVER renders — the popup explains instead', async () => {
        mockNpcList([LORE]); // one lore-only NPC ⇒ the filter empties the list
        await openPicker();
        await waitFor(() => {
            expect(screen.queryByText(/Loading NPCs/)).not.toBeInTheDocument();
        });
        // The picker dialog is gone; the shared Popup face carries the fact.
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Select / })).not.toBeInTheDocument();
        expect(screen.getByText(/No current NPCs have combat stats/)).toBeInTheDocument();
        // …and the remedy is named, not just the refusal.
        expect(screen.getByText(/AC and HP on their Stats tab/i)).toBeInTheDocument();
    });

    it('with an empty NPCs list the same popup face answers', async () => {
        mockNpcList([]);
        await openPicker();
        await waitFor(() => {
            expect(screen.getByText(/No current NPCs have combat stats/)).toBeInTheDocument();
        });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('the popup Done button dismisses it back to the tracker', async () => {
        mockNpcList([]);
        await openPicker();
        await waitFor(() => {
            expect(screen.getByText(/No current NPCs have combat stats/)).toBeInTheDocument();
        });
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(screen.queryByText(/No current NPCs have combat stats/)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '+ NPC' })).toBeInTheDocument();
    });
});

describe('QuickNpcSpawn imperative handle ("+" hotkey lane)', () => {
    it('ref.current.open() opens the picker — the Initiative.jsx "+" key routes through it', async () => {
        mockNpcList([GANDALF]);
        const ref = { current: null };
        render(<QuickNpcSpawn ref={ref} onAddNpc={vi.fn()} campaignName='test-campaign' />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(typeof ref.current?.open).toBe('function');
        act(() => { ref.current.open(); });
        await awaitRows();
        expect(screen.getByRole('button', { name: 'Select Gandalf', exact: true })).toBeInTheDocument();
    });
});
