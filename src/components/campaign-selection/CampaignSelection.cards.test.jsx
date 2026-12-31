// P2-05 lane: the campaign cards' meta line — the last-played hook (relative
// time off the server-folded mtime) and the party summary (first three names +
// overflow), plus the honest absence: a null summary renders NO meta row and
// an empty roster reads "No characters yet".
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CampaignSelection from './CampaignSelection.jsx';

const mocks = vi.hoisted(() => ({ summaries: {} }));

vi.mock('../../services/campaign/campaignService.js', () => ({
    getCharacterFolders: vi.fn(async () => ['test-campaign', 'arena-x']),
    getCharacterFiles: vi.fn(async () => []),
    loadCharacters: vi.fn(async () => []),
    getCampaignSummaries: vi.fn(async () => mocks.summaries),
}));
vi.mock('../../services/campaign/campaignMetaService.js', () => ({
    getCampaignTypes: vi.fn(async () => ({})),
    CAMPAIGN_TYPE_BADGES: {},
}));
vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));

const DAY = 86400000;

beforeEach(() => {
    // The component's only real fetch is the inert server-config probe.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
});

describe('CampaignSelection cards (P2-05)', () => {
    it('renders the last-played hook + party level/size, and omits the meta row on a null summary', async () => {
        mocks.summaries = {
            'test-campaign': {
                lastPlayed: Date.now() - 2 * DAY,
                characterCount: 5,
                averageLevel: 7,
            },
            'arena-x': null,
        };
        render(<CampaignSelection onCampaignSelect={vi.fn()} />);
        expect(await screen.findByText('Last played 2 days ago')).toBeTruthy();
        expect(screen.getByText('Party level 7 · 5 players')).toBeTruthy();
        const cards = [...document.querySelectorAll('.campaign-button')];
        const arena = cards.find(c => c.textContent.includes('arena-x'));
        expect(arena).toBeTruthy();
        expect(arena.querySelector('.campaign-card-meta')).toBeNull();
    });

    it('reads "today" for a same-day save, "1 month ago" past the month edge, "No characters yet" for an empty roster, and a level-less party as size-only', async () => {
        mocks.summaries = {
            'test-campaign': { lastPlayed: Date.now(), characterCount: 0, averageLevel: null },
            'arena-x': { lastPlayed: Date.now() - 40 * DAY, characterCount: 1, averageLevel: null },
        };
        render(<CampaignSelection onCampaignSelect={vi.fn()} />);
        expect(await screen.findByText('Last played today')).toBeTruthy();
        expect(screen.getByText('No characters yet')).toBeTruthy();
        expect(screen.getByText('Last played 1 month ago')).toBeTruthy();
        // A single level-less player reads as size-only (no fabricated level).
        expect(screen.getByText('1 player')).toBeTruthy();
    });
});
