// Already-in-initiative row cue (improve 2026-12-30). OWNED here: the picker
// face's pre-press cue — a joined NPC's row renders disabled + badged
// "Already in initiative", derived from the SAME board state (host
// combatSummary.creatures, threaded as `creatures`) and the SAME predicate as
// the service's 'already' short-circuit (type==='npc' + name). The join bytes
// behind onAddNpc are owned by createCreatureHandlers.test.jsx /
// npcCombatService.test.js; the generic picker face by QuickNpcSpawn.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn() }));

import QuickNpcSpawn from './QuickNpcSpawn.jsx';
import { loadNPCs } from '../../services/npcs/npcsService.js';

const GANDALF = { name: 'Gandalf', armorClass: 15, hitPoints: '9 (2d8)' };
const BOG = { name: 'Bog', armorClass: 12, hitPoints: 22 };

// Board rows in the host's combatSummary shape — the picker only ever reads
// `type` and `name` off them.
const BOARD_GANDALF = { name: 'Gandalf', type: 'npc' };

function mockNpcList(npcs) {
    loadNPCs.mockResolvedValue({ npcs });
}

async function openPicker(creatures = []) {
    const onAddNpc = vi.fn();
    render(<QuickNpcSpawn ref={undefined} onAddNpc={onAddNpc} campaignName='test-campaign' creatures={creatures} />);
    fireEvent.click(screen.getByRole('button', { name: '+ NPC' }));
    await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.queryByText(/Loading NPCs/)).not.toBeInTheDocument();
    });
    return onAddNpc;
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('QuickNpcSpawn already-in-initiative row cue', () => {
    it('a joined NPC row renders disabled with a visible "Already in initiative" flag — no press needed', async () => {
        mockNpcList([GANDALF, BOG]);
        await openPicker([BOARD_GANDALF]);
        const joinedRow = screen.getByRole('button', { name: /Gandalf/ });
        expect(joinedRow).toBeDisabled();
        expect(joinedRow).toHaveTextContent('Already in initiative');
        expect(joinedRow).toHaveClass('qms-row--joined');
        // The cue is pre-press: the flag is IN the rendered row, and the
        // accessible name carries the state too (screen-reader honest).
        expect(joinedRow).toHaveAttribute('aria-label', 'Gandalf — already in initiative');
    });

    it('a joinable row on the same board stays enabled, unbadged, and fully joinable', async () => {
        mockNpcList([GANDALF, BOG]);
        const onAddNpc = await openPicker([BOARD_GANDALF]);
        const bogRow = screen.getByRole('button', { name: 'Select Bog', exact: true });
        expect(bogRow).toBeEnabled();
        expect(bogRow).not.toHaveTextContent('Already in initiative');
        expect(bogRow).not.toHaveClass('qms-row--joined');
        // The join flow is untouched: select → Add → one onAddNpc call.
        fireEvent.click(bogRow);
        fireEvent.click(screen.getByRole('button', { name: 'Add Bog' }));
        expect(onAddNpc).toHaveBeenCalledTimes(1);
        expect(onAddNpc).toHaveBeenCalledWith(BOG);
    });

    it('pressing a cued (disabled) row cannot select it — the Add CTA stays validation-blocked', async () => {
        mockNpcList([GANDALF, BOG]);
        const onAddNpc = await openPicker([BOARD_GANDALF]);
        const cta = screen.getByRole('button', { name: /^Add$/ });
        expect(cta).toBeDisabled();
        // A disabled <button> fires no click in a real browser; jsdom honors
        // it too — the row simply cannot become the selection.
        fireEvent.click(screen.getByRole('button', { name: /Gandalf/ }));
        expect(cta).toBeDisabled();
        expect(onAddNpc).not.toHaveBeenCalled();
        // The joinable row still selects normally beside the dead face.
        fireEvent.click(screen.getByRole('button', { name: 'Select Bog', exact: true }));
        expect(screen.getByRole('button', { name: 'Add Bog' })).toBeEnabled();
    });

    it('the cue follows the SAME predicate as the service short-circuit — a same-named non-npc row does NOT cue', async () => {
        mockNpcList([GANDALF]);
        await openPicker([{ name: 'Gandalf', type: 'player' }]);
        const row = screen.getByRole('button', { name: 'Select Gandalf', exact: true });
        expect(row).toBeEnabled();
        expect(row).not.toHaveTextContent('Already in initiative');
    });

    it('an empty board (default/absent creatures) cues nothing — every row stays joinable', async () => {
        mockNpcList([GANDALF, BOG]);
        // Mount WITHOUT the creatures prop: the picker's honest default is an
        // empty board, i.e. the pre-cue behavior — never a fabricated join.
        render(<QuickNpcSpawn onAddNpc={vi.fn()} campaignName='test-campaign' />);
        fireEvent.click(screen.getByRole('button', { name: '+ NPC' }));
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Select Gandalf', exact: true })).toBeInTheDocument();
        });
        expect(screen.getByRole('button', { name: 'Select Gandalf', exact: true })).toBeEnabled();
        expect(screen.queryByText('Already in initiative')).not.toBeInTheDocument();
    });
});
