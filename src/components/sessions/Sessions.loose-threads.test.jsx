// Loose Threads digest in the Sessions planner (visual-enhancement plan
// P3-02). Pins the end-to-end contract the owner ruled on 2026-12-31:
//   - the planner's Loose Threads section shows open quests, unseen NPCs
//     (the `met` flag), faction drift vs the most recent played-session
//     snapshot, and leftovers from the previous session;
//   - a thread's "Checklist" button flows it into the session checklist
//     through the planner's EXISTING custom-item lane;
//   - Mark-as-Played stamps `factionSnapshot` (current influence, keyed by
//     name) onto the played row — the drift baseline for the next session;
//   - a failed lane leg renders the honest retry line, never an empty list;
//   - the Mark-as-Played prompt carries the compact "Still loose" summary.
// Lane mocks mirror Sessions.mark-played-stamp.test.jsx; the REAL planner
// modal and digest builder drive every assertion.
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Sessions from './Sessions.jsx';
import { emptyLinks } from '../../services/campaign/sessionPlannerUtils.js';

vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: () => () => {},
}));

const sessionMockStore = {
    items: [],
    loading: false,
    loadItems: vi.fn(),
    deleteItem: vi.fn(),
};
vi.mock('../../hooks/useEntityManagement.js', () => ({
    useEntityManagement: () => sessionMockStore,
}));

vi.mock('../../services/campaign/sessionsService.js', () => ({
    loadSessions: vi.fn(async () => ({ sessions: [] })),
    saveSession: vi.fn(async () => ({ success: true })),
    saveSessions: vi.fn(async () => ({ success: true })),
    deleteSession: vi.fn(async () => ({ success: true })),
    requestSessionRecap: vi.fn(async () => ({ success: true })),
}));

import { saveSession } from '../../services/campaign/sessionsService.js';

// Picker batch — the six link loaders plus FACTIONS as the digest's seventh
// input (P3-02). Mutable per-test state read at call time, never at factory
// time.
const lanes = {
    maps: [], encounters: [], npcs: [], quests: [], settlements: [], notes: [], factions: [],
};
vi.mock('../../services/maps/mapsService.js', () => ({
    loadMaps: vi.fn(async () => ({ maps: lanes.maps })),
    activateMap: vi.fn(async () => ({ success: true })),
}));
vi.mock('../../services/encounters/encountersService.js', () => ({
    loadEncounters: vi.fn(async () => ({ encounters: lanes.encounters })),
}));
vi.mock('../../services/npcs/npcsService.js', () => ({
    loadNPCs: vi.fn(async () => ({ npcs: lanes.npcs })),
}));
vi.mock('../../services/campaign/questsService.js', () => ({
    loadQuests: vi.fn(async () => ({ quests: lanes.quests })),
}));
vi.mock('../../services/campaign/settlementsService.js', () => ({
    loadSettlements: vi.fn(async () => ({ settlements: lanes.settlements })),
}));
vi.mock('../../services/campaign/notesService.js', () => ({
    loadNotes: vi.fn(async () => ({ notes: lanes.notes })),
}));
vi.mock('../../services/campaign/factionsService.js', () => ({
    loadFactions: vi.fn(async () => ({ factions: lanes.factions })),
}));
vi.mock('../../services/npcs/npcCombatService.js', () => ({
    addNPCToInitiative: vi.fn(async () => {}),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({ id: 'row-1' })),
}));
vi.mock('../../services/combat/sessionService.js', () => ({
    setActiveSession: vi.fn(async () => ({ set: true, name: null })),
}));

const runtime = { sessionState: null };
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => runtime.sessionState),
    getRuntimeValue: vi.fn(() => runtime.sessionState),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../services/ai/aiClient.js', () => ({
    getAiStatus: vi.fn(async () => ({ configured: true, mode: 'suggest' })),
    refineEntity: vi.fn(),
}));

const makeSession = (name, overrides = {}) => ({
    name,
    date: '',
    status: 'planned',
    summary: '',
    notes: '',
    links: emptyLinks(),
    contingencies: [],
    checklist: [],
    ...overrides,
});

function renderSessions() {
    return render(
        <Sessions
            campaignName="test-campaign"
            characters={[]}
            isLocalhost={true}
            onViewInitiative={vi.fn()}
        />
    );
}

async function openPlannerOn(sessionName) {
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`edit session: ${sessionName}`, 'i') }));
    await screen.findByRole('heading', { name: /plan session/i });
}

beforeEach(() => {
    vi.clearAllMocks();
    runtime.sessionState = null;
    lanes.maps = [];
    lanes.encounters = [];
    lanes.npcs = [];
    lanes.quests = [];
    lanes.settlements = [];
    lanes.notes = [];
    lanes.factions = [];
    sessionMockStore.items = [];
    sessionMockStore.loading = false;
});

describe('Sessions — Loose Threads digest (P3-02)', () => {
    it('the planner section shows open quests, unseen NPCs, faction drift, and leftovers', async () => {
        sessionMockStore.items = [
            makeSession('Session 7', {
                status: 'played',
                playedAt: '2026-12-20T12:00:00.000Z',
                notes: 'Keep the pact secret.',
                checklist: [
                    { id: 'auto-map-cave', label: 'Cave set as active map', auto: true, done: false },
                    { id: 'custom-1', label: 'Prep the smuggler ledger', auto: false, done: false },
                ],
                factionSnapshot: { 'The Iron Consortium': 3 },
            }),
            makeSession('Session 8'),
        ];
        lanes.quests = [
            { name: 'The Lost Artifact', status: 'active' },
            { name: 'Defeat the Giant Eagle', status: 'completed' },
        ];
        lanes.npcs = [
            { name: 'Marta Copperkettle', met: true },
            { name: 'Grixxa' }, // no met flag → unseen
        ];
        lanes.factions = [{ name: 'The Iron Consortium', influence: 4 }];
        renderSessions();
        await openPlannerOn('Session 8');

        const section = await screen.findByText('Loose Threads');
        const scope = within(section.closest('.sessions-threads-section'));
        // Open quests — the completed one is absent.
        expect(scope.getByText('The Lost Artifact')).toBeInTheDocument();
        expect(scope.queryByText('Defeat the Giant Eagle')).not.toBeInTheDocument();
        // Unseen NPCs — Marta is met, so only Grixxa shows.
        expect(scope.getByText('Grixxa')).toBeInTheDocument();
        expect(scope.queryByText('Marta Copperkettle')).not.toBeInTheDocument();
        // Faction drift — 3 → 4 vs the Session 7 snapshot. (The delta lives
        // inside the chip's text flow, so assert on the group's content.)
        const driftGroup = scope.getByText('Faction drift').closest('.sessions-threads-group');
        expect(driftGroup.textContent).toContain('The Iron Consortium');
        expect(driftGroup.textContent).toContain('3');
        expect(driftGroup.textContent).toContain('4');
        // Leftovers from the previous session — the unchecked CUSTOM item and
        // its notes (the auto item is link-derived prep, never a leftover).
        expect(scope.getByText(/Leftovers from Session 7/i)).toBeInTheDocument();
        expect(scope.getByText('Prep the smuggler ledger')).toBeInTheDocument();
        expect(scope.getByText('Keep the pact secret.')).toBeInTheDocument();
    });

    it('a thread\u2019s Checklist button flows it into the session checklist', async () => {
        sessionMockStore.items = [makeSession('Session 8')];
        lanes.quests = [{ name: 'The Lost Artifact', status: 'active' }];
        renderSessions();
        await openPlannerOn('Session 8');

        const section = await screen.findByText('Loose Threads');
        const scope = within(section.closest('.sessions-threads-section'));
        const addButton = within(scope.getByText('The Lost Artifact').closest('.sessions-threads-row'))
            .getByRole('button', { name: /checklist/i });
        fireEvent.click(addButton);

        // The custom item rides the planner's existing lane: it appears in the
        // checklist section with the thread's label.
        const checklist = await screen.findByText('Follow up on "The Lost Artifact"');
        expect(checklist).toBeInTheDocument();
    });

    it('Mark-as-Played stamps the faction snapshot onto the played row', async () => {
        sessionMockStore.items = [makeSession('Session 7')];
        lanes.factions = [
            { name: 'The Iron Consortium', influence: 4 },
            { name: 'Free Citizens', influence: 7 },
        ];
        renderSessions();
        await openPlannerOn('Session 7');
        // Barrier: the digest section only renders once the batch (and the
        // snapshot source it carries) has settled.
        await screen.findByText('Loose Threads');
        fireEvent.click(screen.getByRole('button', { name: /mark as played/i }));
        const dialog = screen.getByRole('dialog', { name: 'Mark Session as Played' });
        await act(async () => {
            fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm', exact: true }));
        });
        await waitFor(() => expect(saveSession).toHaveBeenCalled());
        const savedRow = saveSession.mock.calls.at(-1)[1];
        expect(savedRow.status).toBe('played');
        expect(savedRow.factionSnapshot).toEqual({ 'The Iron Consortium': 4, 'Free Citizens': 7 });
    });

    it('the recap prompt carries the compact "Still loose" summary', async () => {
        sessionMockStore.items = [makeSession('Session 7')];
        lanes.quests = [{ name: 'The Lost Artifact', status: 'active' }];
        lanes.npcs = [{ name: 'Grixxa' }];
        renderSessions();
        await openPlannerOn('Session 7');
        await screen.findByText('Loose Threads');
        fireEvent.click(screen.getByRole('button', { name: /mark as played/i }));
        const dialog = await screen.findByRole('dialog', { name: 'Mark Session as Played' });
        expect(within(dialog).getByText(/Still loose: 1 open quest · 1 unseen NPC/)).toBeInTheDocument();
    });

    it('a failed lane leg renders the honest retry line, never an empty list', async () => {
        const { loadQuests } = await import('../../services/campaign/questsService.js');
        loadQuests.mockRejectedValueOnce(new Error('boom'));
        sessionMockStore.items = [makeSession('Session 8')];
        renderSessions();
        await openPlannerOn('Session 8');

        const section = await screen.findByText('Loose Threads');
        const scope = within(section.closest('.sessions-threads-section'));
        expect(scope.getByText(/quests could not be loaded/i)).toBeInTheDocument();
        // The other legs still render — fail-soft per leg.
        expect(scope.getByText(/No drift baseline yet/i)).toBeInTheDocument();
    });

    it('an all-tied-up campaign reads the honest empty state', async () => {
        sessionMockStore.items = [makeSession('Session 8')];
        renderSessions();
        await openPlannerOn('Session 8');
        const section = await screen.findByText('Loose Threads');
        const scope = within(section.closest('.sessions-threads-section'));
        expect(scope.getByText(/No loose threads — everything is tied up/i)).toBeInTheDocument();
    });
});