// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:19:01
// POI bind editor (map-campaign-weave §1) — the staged-draft contract: lanes
// load on open (a rejected lane degrades to an empty list — the services
// throw on fetch failure), the name-match assist one-clicks the
// starter-campaign case, settlement search + pick / unbind, quest/NPC/
// faction toggles, Apply hands the toggled draft to the caller (the ONE
// setPois merge lives in usePoiWeave and is pinned there), Cancel/Escape
// discard with zero writes. GM lanes (not board lanes) feed the pickers —
// drafts included, the GM's choice. Mock shapes match production: quests
// arrive as a bare array (loadQuests), the other five as {key: [...]}
// bodies — both unwrap branches ride the load test. The dungeon/encounter
// sections mirror the settlement section (single-select by name), so their
// pick/unbind flows ride ONE parameterized lane test, not four near-identical
// ones; the entity display name resolves label-first, then name (the
// settlement-building row shape SettlementMap feeds the modal).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import POIBindModal from './POIBindModal.jsx';
import { loadSettlements } from '../../services/campaign/settlementsService.js';

vi.mock('../../services/campaign/settlementsService.js', () => ({
    loadSettlements: vi.fn(() => Promise.resolve({
        settlements: [
            { name: 'Ironhaven', size: 'town' },
            { name: 'Riverwood', size: 'village' },
        ],
    })),
}));

vi.mock('../../services/campaign/questsService.js', () => ({
    loadQuests: vi.fn(() => Promise.resolve([
        { id: 'q-1', name: 'The Lost Artifact', status: 'active' },
        { id: 'q-2', name: 'The Sunken Shrine', status: 'completed' },
    ])),
}));

vi.mock('../../services/npcs/npcsService.js', () => ({
    loadNPCs: vi.fn(() => Promise.resolve({
        npcs: [{ name: 'Marta Copperkettle', attitude: 'positive' }],
    })),
}));

vi.mock('../../services/campaign/factionsService.js', () => ({
    loadFactions: vi.fn(() => Promise.resolve({
        factions: [{ id: 'f-1', name: 'The Iron Consortium' }],
    })),
}));

vi.mock('../../services/campaign/dungeonsService.js', () => ({
    loadDungeons: vi.fn(() => Promise.resolve({
        dungeons: [
            { name: 'Undermountain', tags: 'underdark' },
            { name: "Webster's Cave", tags: '' },
        ],
    })),
}));

vi.mock('../../services/encounters/encountersService.js', () => ({
    loadEncounters: vi.fn(() => Promise.resolve({
        encounters: [
            { name: 'Goblin Ambush', savedAt: '2026-12-27T00:00:00.000Z', effectiveXP: 300 },
            { name: 'Bridge Toll', savedAt: '2026-12-27T00:00:00.000Z', effectiveXP: 0 },
        ],
    })),
}));

const POI = { id: 'poi-1', type: 'settlement', label: 'Ironhaven', col: 4, row: 4, visible: true };

const renderModal = (props = {}) => {
    const onClose = vi.fn();
    const onApply = vi.fn();
    render(
        <POIBindModal campaignName="test-campaign" entity={POI} onClose={onClose} onApply={onApply} {...props} />,
    );
    return { onClose, onApply };
};

const waitLoaded = () => waitFor(() => expect(screen.getByTestId('poi-bind-settlement')).toBeInTheDocument());

// The single-select name-keyed lanes (dungeon + encounter) mirror the
// settlement section's Bound/Unbind/pick shape — one parameterized flow pins
// both lanes instead of four near-identical tests.
const SINGLE_SELECT_LANES = [
    {
        lane: 'dungeon',
        boundEntity: { ...POI, dungeonId: 'Undermountain' },
        pickTestId: 'poi-bind-dungeon-Undermountain',
        unbindTestId: 'poi-bind-dungeon-unbind',
        key: 'dungeonId',
        boundName: 'Undermountain',
        meta: /underdark/,
    },
    {
        lane: 'encounter',
        boundEntity: { ...POI, encounterId: 'Goblin Ambush' },
        pickTestId: 'poi-bind-encounter-Goblin Ambush',
        unbindTestId: 'poi-bind-encounter-unbind',
        key: 'encounterId',
        boundName: 'Goblin Ambush',
        meta: /300 XP/,
    },
];

describe('POIBindModal — lane load, sections, name-match assist', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('loads the six GM lanes, renders all six sections, and the name-match assist one-clicks the link (starter-campaign case)', async () => {
        const { onApply } = renderModal();
        expect(screen.getByTestId('poi-bind-modal')).toBeInTheDocument();
        await waitLoaded();

        // All six sections render from the lanes — quests arrive as a bare
        // array, the other five as {key: [...]} bodies (both unwrap branches).
        expect(screen.getByTestId('poi-bind-settlement')).toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-dungeon')).toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-encounter')).toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-quests')).toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-npcs')).toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-factions')).toBeInTheDocument();
        // The POI label AND the settlement pick both read "Ironhaven" here
        // (the name-match case) — the pick list carries the settlement row.
        expect(screen.getAllByText('Ironhaven').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText('The Lost Artifact')).toBeInTheDocument();
        expect(screen.getByText('Marta Copperkettle')).toBeInTheDocument();
        expect(screen.getByText('The Iron Consortium')).toBeInTheDocument();

        // Name-match assist: one click stages the settlement name, Apply
        // hands it to the caller as the binding key.
        const match = screen.getByTestId('poi-bind-name-match');
        expect(match.textContent).toContain('Link to Ironhaven');
        fireEvent.click(match);
        fireEvent.click(screen.getByTestId('poi-bind-apply'));
        expect(onApply).toHaveBeenCalledWith('poi-1', expect.objectContaining({ settlementId: 'Ironhaven' }));
    });

    it('a rejected lane degrades to an empty list — the other lanes still load', async () => {
        vi.mocked(loadSettlements).mockRejectedValueOnce(new Error('settlements lane down'));
        renderModal();
        await waitLoaded();

        // The settlement section resolves to its empty state (the load
        // completed at all — a Promise.all regression would strand the
        // modal on "Loading campaign lanes…"); the other lanes still render.
        expect(screen.getByText('No settlements yet.')).toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-quest-q-1')).toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-npc-Marta Copperkettle')).toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-faction-f-1')).toBeInTheDocument();
    });

    it('an already-bound settlement shows the Bound row + Unbind; the name-match hides while bound to it', async () => {
        const { onApply } = renderModal({ entity: { ...POI, settlementId: 'Ironhaven' } });
        await waitLoaded();

        expect(screen.getByText(/Bound:/)).toBeInTheDocument();
        expect(screen.queryByTestId('poi-bind-name-match')).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('poi-bind-settlement-unbind'));
        // Unbind clears the draft — the Bound row retires, the assist returns.
        expect(screen.queryByText(/Bound:/)).not.toBeInTheDocument();
        expect(screen.getByTestId('poi-bind-name-match')).toBeInTheDocument();

        // The cleared draft is what Apply carries (absence-is-unbound).
        fireEvent.click(screen.getByTestId('poi-bind-apply'));
        expect(onApply).toHaveBeenCalledWith('poi-1', expect.objectContaining({ settlementId: '' }));
    });

    it('resolves the display name label-first, then name — settlement building rows carry name', async () => {
        render(
            <POIBindModal campaignName="test-campaign" entity={{ id: 'b-1', name: 'Waterwheel Mill' }} onClose={vi.fn()} onApply={vi.fn()} />,
        );
        await waitLoaded();

        // The header title AND the dialog's accessible name fall back to
        // `name` when the row carries no `label` (the SettlementMap building
        // shape — the generalized entity law).
        expect(screen.getByText('Waterwheel Mill')).toBeInTheDocument();
        expect(screen.getByRole('dialog')).toHaveAttribute('aria-label', 'Bind story links to Waterwheel Mill');
    });
});

describe('POIBindModal — search, toggles, apply/cancel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('settlement search filters the pick list and clicking a pick binds it', async () => {
        // A non-matching POI label keeps the header out of the text collision
        // the Ironhaven-named fixture creates (header + pick row).
        const { onApply } = renderModal({ entity: { ...POI, label: 'The Hold' } });
        await waitLoaded();

        fireEvent.change(screen.getByTestId('poi-bind-settlement-search'), { target: { value: 'river' } });
        expect(screen.queryByText('Ironhaven')).not.toBeInTheDocument();
        expect(screen.getByText('Riverwood')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Riverwood'));
        fireEvent.click(screen.getByTestId('poi-bind-apply'));
        expect(onApply).toHaveBeenCalledWith('poi-1', expect.objectContaining({ settlementId: 'Riverwood' }));
    });

    it.each(SINGLE_SELECT_LANES)('the $lane section is single-select by name: Unbind clears the bound row to absence and a pick re-stages the draft for Apply', async ({ boundEntity, pickTestId, unbindTestId, key, boundName, meta }) => {
        const { onApply } = renderModal({ entity: boundEntity });
        await waitLoaded();

        // The bound row renders with the lane's meta readout (tags / XP) on
        // its pick row.
        expect(within(screen.getByText(/Bound:/)).getByText(boundName)).toBeInTheDocument();
        expect(screen.getByText(meta)).toBeInTheDocument();

        // Unbind clears the draft — the Bound row retires; Apply carries the
        // absence (absence-is-unbound).
        fireEvent.click(screen.getByTestId(unbindTestId));
        expect(screen.queryByText(/Bound:/)).not.toBeInTheDocument();
        fireEvent.click(screen.getByTestId('poi-bind-apply'));
        expect(onApply).toHaveBeenNthCalledWith(1, 'poi-1', expect.objectContaining({ [key]: '' }));

        // A pick re-stages the draft — the Bound row returns; Apply carries
        // the name.
        fireEvent.click(screen.getByTestId(pickTestId));
        expect(within(screen.getByText(/Bound:/)).getByText(boundName)).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('poi-bind-apply'));
        expect(onApply).toHaveBeenNthCalledWith(2, 'poi-1', expect.objectContaining({ [key]: boundName }));
    });

    it('checkboxes pre-check existing bindings, toggles edit the draft, and Apply carries the full toggled draft', async () => {
        const { onApply } = renderModal({ entity: { ...POI, questIds: ['q-1'], npcIds: ['Marta Copperkettle'], factionTags: [] } });
        await waitLoaded();

        const questOne = screen.getByTestId('poi-bind-quest-q-1');
        const questTwo = screen.getByTestId('poi-bind-quest-q-2');
        expect(questOne).toBeChecked();
        expect(questTwo).not.toBeChecked();
        fireEvent.click(questTwo);
        expect(questTwo).toBeChecked();

        fireEvent.click(screen.getByTestId('poi-bind-npc-Marta Copperkettle'));
        expect(screen.getByTestId('poi-bind-npc-Marta Copperkettle')).not.toBeChecked();

        fireEvent.click(screen.getByTestId('poi-bind-faction-f-1'));
        expect(screen.getByTestId('poi-bind-faction-f-1')).toBeChecked();

        // The apply draft is the full staged shape — existing bindings kept,
        // every toggle kind applied (the merge semantics live in usePoiWeave).
        fireEvent.click(screen.getByTestId('poi-bind-apply'));
        expect(onApply).toHaveBeenCalledWith('poi-1', {
            settlementId: '',
            dungeonId: '',
            encounterId: '',
            questIds: ['q-1', 'q-2'],
            npcIds: [],
            factionTags: ['f-1'],
        });
    });

    it('Cancel and Escape both close with zero writes', async () => {
        const { onClose, onApply } = renderModal();
        await waitLoaded();

        fireEvent.click(screen.getByTestId('poi-bind-cancel'));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onApply).not.toHaveBeenCalled();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(2);
        expect(onApply).not.toHaveBeenCalled();
    });
});