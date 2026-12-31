// P4-02 log name cross-links — the log rows get the P3-03 honest-match doors:
// prose mentions of lane names become fragment links the row wrapper
// intercepts, and structured fields (encounter name, session stamps/recap
// subjects) door straight to their views. GM gating by the handler: a player
// client fetches NO lanes and sees plain ink, never dead doors. The
// useLog hook boundary and the lane services are mocked; the REAL transform
// (chronicleEntityLinks) and the REAL sink (renderMarkdown) drive the
// assertions.
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Log from './Log.jsx';

const mockState = vi.hoisted(() => ({ logEntries: [], initialized: true }));
vi.mock('../../hooks/runtime/useLog.js', () => ({
    default: vi.fn(() => mockState),
}));
vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: () => () => {},
}));
vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(async () => null),
}));

const lanes = {
    quests: [], npcs: [], factions: [], settlements: [], dungeons: [],
    encounters: [], maps: [], sessions: [],
};
vi.mock('../../services/campaign/questsService.js', () => ({ loadQuests: vi.fn(async () => ({ quests: lanes.quests })) }));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn(async () => ({ npcs: lanes.npcs })) }));
vi.mock('../../services/campaign/factionsService.js', () => ({ loadFactions: vi.fn(async () => ({ factions: lanes.factions })) }));
vi.mock('../../services/campaign/settlementsService.js', () => ({ loadSettlements: vi.fn(async () => ({ settlements: lanes.settlements })) }));
vi.mock('../../services/campaign/dungeonsService.js', () => ({ loadDungeons: vi.fn(async () => ({ dungeons: lanes.dungeons })) }));
vi.mock('../../services/encounters/encountersService.js', () => ({ loadEncounters: vi.fn(async () => ({ encounters: lanes.encounters })) }));
vi.mock('../../services/maps/mapsService.js', () => ({ loadMaps: vi.fn(async () => ({ maps: lanes.maps })) }));
vi.mock('../../services/campaign/sessionsService.js', () => ({ loadSessions: vi.fn(async () => ({ sessions: lanes.sessions })) }));

import { loadQuests } from '../../services/campaign/questsService.js';

const T = (day, minute = 0) => new Date(2026, 11, day, 10, minute).getTime();

const narrative = (description, overrides = {}) => ({
    id: 'n-1', type: 'narrative', characterName: 'GM', description,
    timestamp: T(1), session: 'Session 1', ...overrides,
});

const encounterStarted = (name) => ({
    id: 'e-1', type: 'encounter', action: 'started', encounterName: name,
    monsters: [], timestamp: T(2), session: null,
});

const recap = (subject) => ({
    id: 'r-1', type: 'session_recap', description: 'The party held the bridge.',
    timestamp: T(3), session: 'Session 2', recapSession: subject, characterName: 'GM',
});

function renderLog(onNavigate) {
    return render(
        <Log campaignName="test-campaign" characters={[]} isLocalhost={Boolean(onNavigate)} onNavigate={onNavigate} />,
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    mockState.logEntries = [];
    mockState.initialized = true;
    lanes.quests = []; lanes.npcs = []; lanes.factions = []; lanes.settlements = [];
    lanes.dungeons = []; lanes.encounters = []; lanes.maps = []; lanes.sessions = [];
});

afterEach(cleanup);

describe('log name cross-links (P4-02)', () => {
    it('a prose mention of a quest name is a door to the quests view', async () => {
        lanes.quests = [{ name: 'The Lost Artifact' }];
        mockState.logEntries = [narrative('The party recovered The Lost Artifact at dawn.')];
        const onNavigate = vi.fn();
        renderLog(onNavigate);
        const anchor = await screen.findByRole('link', { name: 'The Lost Artifact' });
        expect(anchor.getAttribute('href')).toBe('#chronicle-entity/quests');
        fireEvent.click(anchor);
        expect(onNavigate).toHaveBeenCalledWith('quests');
    });

    it('the session stamp on a narrative row doors to the planner', async () => {
        mockState.logEntries = [narrative('Quiet night at camp.')];
        const onNavigate = vi.fn();
        renderLog(onNavigate);
        const door = await screen.findByRole('button', { name: 'Session 1' });
        fireEvent.click(door);
        expect(onNavigate).toHaveBeenCalledWith('sessions');
    });

    it('the encounter name doors straight to the Encounter Builder', async () => {
        mockState.logEntries = [encounterStarted('Goblin Camp')];
        const onNavigate = vi.fn();
        renderLog(onNavigate);
        const door = await screen.findByRole('button', { name: 'Goblin Camp' });
        fireEvent.click(door);
        expect(onNavigate).toHaveBeenCalledWith('encounter');
    });

    it('a recap row doors its subject and its stamp to the planner', async () => {
        mockState.logEntries = [recap('The First Ride')];
        const onNavigate = vi.fn();
        renderLog(onNavigate);
        const subject = await screen.findByRole('button', { name: 'The First Ride' });
        fireEvent.click(subject);
        expect(onNavigate).toHaveBeenCalledWith('sessions');
    });

    it('a PLAYER client fetches no lanes and sees plain ink, never dead doors', async () => {
        lanes.quests = [{ name: 'The Lost Artifact' }];
        mockState.logEntries = [narrative('The party recovered The Lost Artifact at dawn.', { session: 'Session 1' }), encounterStarted('Goblin Camp')];
        renderLog(null);
        await waitFor(() => expect(screen.getByText(/The Lost Artifact/)).toBeInTheDocument());
        expect(loadQuests).not.toHaveBeenCalled();
        expect(document.querySelector('a[href^="#chronicle-entity/"]')).toBeNull();
        expect(document.querySelector('.log-entity-door')).toBeNull();
        expect(screen.getByText('Session 1')).toBeInTheDocument();
    });

    it('an ambiguous name (two lanes) links nothing — plain ink beats a coin-flip door', async () => {
        lanes.quests = [{ name: 'The Lost Artifact' }];
        lanes.factions = [{ name: 'The Lost Artifact' }];
        mockState.logEntries = [narrative('The Lost Artifact changed hands.')];
        renderLog(vi.fn());
        await waitFor(() => expect(screen.getByText(/changed hands/)).toBeInTheDocument());
        expect(document.querySelector('a[href^="#chronicle-entity/"]')).toBeNull();
    });
});