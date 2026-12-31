// P3-03 Chronicle name cross-links — entity names in the story become
// navigation. Pins the door contract: the encounter name opens the Encounter
// Builder, the session section header and the recap subject open the Sessions
// planner (VIEW-LEVEL doors — the editors have no entity-selection intent
// lanes, the Atlas v1 door law). Names WITHOUT a destination view (monsters,
// loot, travel) stay plain ink — a door there would be a false promise. With
// no onNavigate handler every name degrades to plain text, never a dead
// button. The compose model / export text is pinned in chronicleService.test
// and Chronicle.test.jsx — this file owns ONLY the cross-link faces.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import Chronicle from './Chronicle.jsx';

const mockState = vi.hoisted(() => ({ logEntries: [], initialized: true }));

vi.mock('../../hooks/runtime/useLog.js', () => ({
    default: vi.fn(() => mockState),
}));
vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

// P3-03 prose cross-links load the lane rows the name map is built from.
// Default: empty lanes ({} → [] rows → empty map → no prose links), so the
// structured-door pins above/below are unaffected; per-test overrides below.
vi.mock('../../services/campaign/questsService.js', () => ({
    loadQuests: vi.fn(async () => ({ quests: [] })),
}));
vi.mock('../../services/npcs/npcsService.js', () => ({
    loadNPCs: vi.fn(async () => ({ npcs: [] })),
}));
vi.mock('../../services/campaign/factionsService.js', () => ({
    loadFactions: vi.fn(async () => ({ factions: [] })),
}));
vi.mock('../../services/campaign/settlementsService.js', () => ({
    loadSettlements: vi.fn(async () => ({ settlements: [] })),
}));
vi.mock('../../services/campaign/dungeonsService.js', () => ({
    loadDungeons: vi.fn(async () => ({ dungeons: [] })),
}));
vi.mock('../../services/encounters/encountersService.js', () => ({
    loadEncounters: vi.fn(async () => ({ encounters: [] })),
}));
vi.mock('../../services/maps/mapsService.js', () => ({
    loadMaps: vi.fn(async () => ({ maps: [] })),
}));
vi.mock('../../services/campaign/sessionsService.js', () => ({
    loadSessions: vi.fn(async () => ({ sessions: [] })),
}));

import { loadQuests } from '../../services/campaign/questsService.js';
import { loadFactions } from '../../services/campaign/factionsService.js';
import { ENTITY_LINK_PREFIX } from '../../services/ui/chronicleEntityLinks.js';

const T = (day, minute = 0) => new Date(2026, 10, day, 10, minute).getTime();

const encounterStarted = (name, monsters = []) => ({
    id: `enc-${name}`, type: 'encounter', action: 'started',
    encounterName: name, monsters, timestamp: T(1), session: 'Session 1',
});

const narrative = (session) => ({
    id: 'n-1', type: 'narrative', characterName: 'GM', description: 'The gate groans open.',
    timestamp: T(1, 5), session,
});

const recap = (subject) => ({
    id: 'r-1', type: 'session_recap', description: 'The party held the bridge.',
    timestamp: T(2), session: null, recapSession: subject,
});

function renderChronicle(entries, onNavigate) {
    mockState.logEntries = entries;
    mockState.initialized = true;
    return render(<Chronicle campaignName="test-campaign" onNavigate={onNavigate} />);
}

beforeEach(() => {
    cleanup();
    mockState.logEntries = [];
    mockState.initialized = true;
    // Lane mocks keep their factory defaults except where a test overrides;
    // clearAllMocks preserves implementations, so re-pin the two lanes the
    // prose tests override.
    loadQuests.mockResolvedValue({ quests: [] });
    loadFactions.mockResolvedValue({ factions: [] });
});

describe('Chronicle name cross-links (P3-03)', () => {
    it('the encounter name is a door to the Encounter Builder; monsters stay plain', () => {
        const onNavigate = vi.fn();
        renderChronicle([encounterStarted('Goblin Camp', ['Goblin', 'Hobgoblin'])], onNavigate);
        const door = screen.getByRole('button', { name: 'Goblin Camp' });
        fireEvent.click(door);
        expect(onNavigate).toHaveBeenCalledTimes(1);
        expect(onNavigate).toHaveBeenCalledWith('encounter');
        // No destination view for monsters — plain ink, not a dead button.
        expect(screen.queryByRole('button', { name: 'Goblin' })).not.toBeInTheDocument();
        expect(screen.getByText(/Goblin, Hobgoblin/)).toBeInTheDocument();
    });

    it('the session section header is a door to the Sessions planner', () => {
        const onNavigate = vi.fn();
        renderChronicle([narrative('Session 1')], onNavigate);
        const header = screen.getByRole('heading', { name: /Session 1/ });
        const door = header.querySelector('button');
        expect(door).not.toBeNull();
        fireEvent.click(door);
        expect(onNavigate).toHaveBeenCalledWith('sessions');
    });

    it('the recap subject is a door to the Sessions planner', () => {
        const onNavigate = vi.fn();
        renderChronicle([recap('The First Ride')], onNavigate);
        const door = screen.getByRole('button', { name: 'The First Ride' });
        fireEvent.click(door);
        expect(onNavigate).toHaveBeenCalledWith('sessions');
    });

    it('without a handler every name degrades to plain text — never a dead button', () => {
        renderChronicle([encounterStarted('Goblin Camp'), narrative('Session 1')], undefined);
        expect(screen.queryByRole('button', { name: 'Goblin Camp' })).not.toBeInTheDocument();
        expect(screen.getByText('Goblin Camp')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /Session 1/ }).querySelector('button')).toBeNull();
    });
});

// P3-03 prose cross-links: the Chronicle's real scale is prose — lane names
// mentioned in narrative markdown become doors (exact, one-lane, word-boundary
// mentions; code spans protected). The player face loads NO lanes and renders
// NO links (every destination view and lane GET is GM-only).
describe('Chronicle prose name cross-links (P3-03)', () => {
    const prose = (description) => ({
        id: 'p-1', type: 'narrative', characterName: 'GM', description,
        timestamp: T(3), session: 'Session 1',
    });

    it('an exact quest-name mention in prose is a door to the quests view', async () => {
        loadQuests.mockResolvedValue({ quests: [{ name: 'The Lost Artifact' }] });
        const onNavigate = vi.fn();
        renderChronicle([prose('The party recovered The Lost Artifact at dawn.')], onNavigate);
        const anchor = await screen.findByRole('link', { name: 'The Lost Artifact' });
        expect(anchor.getAttribute('href')).toBe(`${ENTITY_LINK_PREFIX}quests`);
        fireEvent.click(anchor);
        expect(onNavigate).toHaveBeenCalledWith('quests');
    });

    it('a name owned by two lanes links nothing — plain ink beats a coin-flip door', async () => {
        loadQuests.mockResolvedValue({ quests: [{ name: 'The Lost Artifact' }] });
        loadFactions.mockResolvedValue({ factions: [{ name: 'The Lost Artifact' }] });
        renderChronicle([prose('The Lost Artifact changed hands.')], vi.fn());
        // Let the batch settle, then assert the absence of the door.
        await screen.findByRole('heading', { name: /Session 1/ });
        expect(document.querySelector(`a[href^="${ENTITY_LINK_PREFIX}"]`)).toBeNull();
        expect(screen.getByText(/The Lost Artifact changed hands/)).toBeInTheDocument();
    });

    it('the player face loads no lanes and renders no links', async () => {
        loadQuests.mockResolvedValue({ quests: [{ name: 'The Lost Artifact' }] });
        renderChronicle([prose('The party recovered The Lost Artifact at dawn.')], undefined);
        await screen.findByRole('heading', { name: /Session 1/ });
        expect(loadQuests).not.toHaveBeenCalled();
        expect(document.querySelector(`a[href^="${ENTITY_LINK_PREFIX}"]`)).toBeNull();
    });
});