// @maintained-by-ai 2026-12-12
// Campaign-authoring plan Phase 3 — Campaign Builder review hub: grouped
// draft rendering, story-tie chips, the shared draft badge, and the
// empty/error states. Approve/reject wiring deliberately lives in the
// siblings: reject-confirm (confirm gate + routing), shape-preview (single-
// row approve lane), approve-all-* (batch + reload disclosure).
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

vi.mock('../../services/campaign/draftActions.js', async () => {
    const actual = await vi.importActual('../../services/campaign/draftActions.js');
    return {
        ...actual,
        loadDrafts: vi.fn(),
        approveDraft: vi.fn(async () => {}),
        rejectDraft: vi.fn(async () => {}),
    };
});

// The embedded designer section probes AI status on mount — off here, so the
// panel tests stay about the review flow.
vi.mock('../../services/ai/aiClient.js', () => ({
    getAiStatus: vi.fn(async () => ({ configured: false })),
    loadDesignerConversation: vi.fn(async () => ({ messages: [] })),
    saveDesignerPendingPlan: vi.fn(async () => ({ ok: true })),
    designerChat: vi.fn(), designerPlan: vi.fn(), designerGenerate: vi.fn(),
}));

import { loadDrafts } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

const GROUPS = {
    factions: [{ id: 'f1', name: 'Cult of the Frostmaw', influence: 4, draft: true }],
    settlements: [{ name: 'Mudport', size: 'village', notableNPCs: [{ name: 'Oldhem the Ferryman', role: 'Ferryman', description: 'Fords the river for coin.' }], draft: true }],
    npcs: [{ name: 'Oldhem the Ferryman', description: '', personality: 'Gruff', status: 'active', draft: true }],
    quests: [{ id: 'q1', name: 'Silence the Bell', status: 'active', description: 'Ring nothing.', draft: true }],
    encounters: [{ name: 'Ferry Ambush', selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }], draft: true }],
    sessions: [{ name: 'Session 4', links: { npcs: ['Oldhem the Ferryman'] }, draft: true }],
    maps: [],
};

beforeEach(() => {
    loadDrafts.mockReset();
    loadDrafts.mockResolvedValue(JSON.parse(JSON.stringify(GROUPS)));
});

describe('CampaignBuilder', () => {
    it('renders one section per non-empty kind and skips empty kinds', async () => {
        render(<CampaignBuilder campaignName="test-campaign" />);
        expect(await screen.findByText('Factions')).toBeTruthy();
        expect(screen.getByText('Sessions')).toBeTruthy();
        expect(screen.queryByText('Maps')).toBeNull();
        expect(screen.getByText('Cult of the Frostmaw')).toBeTruthy();
    });

    it('encounter drafts chip their selected monsters as name ×qty story ties', async () => {
        render(<CampaignBuilder campaignName="test-campaign" />);
        const row = (await screen.findByText('Ferry Ambush')).closest('.campaign-builder-row');
        const chips = [...row.querySelectorAll('.campaign-builder-tie')].map(el => el.textContent);
        // Exact chip set: the bestiary tie renders once, named and counted.
        expect(chips).toEqual(['Goblin ×2']);
    });

    it('renders settlement tie chips as NAMES for every stored shape', async () => {
        // Chips are React children: the canonical {name, role, description}
        // object would otherwise throw "Objects are not valid as a React
        // child" (run R PT#5), and a pre-ruling plain-string tie must stay
        // legible rather than vanish. Both shapes surface the name only —
        // never the role/description prose.
        loadDrafts.mockResolvedValue({
            ...GROUPS,
            settlements: [
                { name: 'Mudport', notableNPCs: [{ name: 'Object Tie', role: 'Smith', description: 'Hot forge.' }], draft: true },
                { name: 'Old Draft', notableNPCs: ['Legacy String Tie'], draft: true },
            ],
        });
        render(<CampaignBuilder campaignName="test-campaign" />);
        await screen.findByText('Mudport');
        const chips = [...document.querySelectorAll('.campaign-builder-tie')].map(el => el.textContent);
        expect(chips).toContain('Object Tie');
        expect(chips).toContain('Legacy String Tie');
        expect(chips.some(t => t.includes('Hot forge') || t.includes('Smith'))).toBe(false);
    });

    it('drops a name-less malformed tie: no ties container, row stays reviewable', async () => {
        // The shape the approve seam refuses (`{role}` with no name): the
        // unlabelable tie adds NO chip of its own — with it the only tie,
        // the row renders no ties container at all (same drop rule the
        // sessions branch pins in CampaignBuilder.session-links-chip.test.jsx).
        loadDrafts.mockResolvedValue({
            ...GROUPS,
            settlements: [{ name: 'Broken Draft', notableNPCs: [{ role: 'Hall of Gates' }], draft: true }],
        });
        render(<CampaignBuilder campaignName="test-campaign" />);
        const row = (await screen.findByText('Broken Draft')).closest('.campaign-builder-row');
        expect(row.querySelector('.campaign-builder-row-ties')).toBeNull();
        // The row itself stays reviewable — Reject is still armed for the GM.
        expect(row.querySelector('button.ct-btn-danger')).toBeTruthy();
    });

    it('draft rows carry the shared draft badge, never a lifecycle status chip', async () => {
        render(<CampaignBuilder campaignName="test-campaign" />);
        const questName = await screen.findByText('Silence the Bell');
        const questRow = questName.closest('.campaign-builder-row');

        // The ACTIVE chip is gone from the status slot (backlog AP-visual).
        expect(questRow.querySelector('.campaign-builder-row-status')).toBeNull();
        expect(questRow.textContent).not.toContain('active');
        expect(questRow.textContent).not.toContain('ACTIVE');
        // Shipped treatment: shared DraftFlag badge (ct-draft-flag idiom).
        const flag = questRow.querySelector('.ct-draft-flag');
        expect(flag).toBeTruthy();
        expect(flag.textContent).toBe('draft');

        // Consistent treatment for every kind — NPC row (fixture also carries
        // a status) shows the same badge and suppresses the chip.
        const npcName = screen.getAllByText('Oldhem the Ferryman')
            .find(el => el.classList.contains('campaign-builder-row-name'));
        const npcRow = npcName.closest('.campaign-builder-row');
        expect(npcRow.querySelector('.campaign-builder-row-status')).toBeNull();
        expect(npcRow.textContent).not.toContain('active');
        expect(npcRow.querySelector('.ct-draft-flag')).toBeTruthy();

        // Every rendered draft row wears the badge.
        expect(document.querySelectorAll('.campaign-builder-row').length)
            .toBe(document.querySelectorAll('.campaign-builder-row .ct-draft-flag').length);
    });

    it('empty state tells the GM where drafts come from', async () => {
        loadDrafts.mockResolvedValue({ factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [] });
        render(<CampaignBuilder campaignName="test-campaign" />);
        expect(await screen.findByText(/Nothing is drafted right now/)).toBeTruthy();
        expect(screen.queryByText('Approve all (0)')).toBeNull();
        // F14 (Item 7): the face is the kit icon+guidance pattern; F13: the
        // header carries the sidebar label ("Drafts").
        const empty = document.querySelector('.campaign-builder-empty.ct-empty-state');
        expect(empty).not.toBeNull();
        expect(empty.querySelector('i')).not.toBeNull();
        expect(screen.getByRole('heading', { name: 'Drafts' })).toBeInTheDocument();
    });

    it('load failure shows the error banner, honest copy, and an enabled Refresh retry', async () => {
        loadDrafts.mockRejectedValue(new Error('campaign offline'));
        render(<CampaignBuilder campaignName="test-campaign" />);
        expect((await screen.findByRole('alert')).textContent).toContain('campaign offline');
        // Honest copy (dead-end fix 2026-12-18): the load ERRORED — the panel
        // must never claim "No AI drafts to review." (absence) when the truth
        // is failure; the banner above carries the reason.
        expect(screen.queryByText('No AI drafts to review.')).toBeNull();
        expect(screen.getByText('Drafts failed to load.')).toBeTruthy();
        // Retry affordance: Refresh is mounted and enabled ON ERROR (the old
        // `!busy && !error` gate hid it — the dead end) and dispatches a
        // reload that recovers the panel.
        const refresh = screen.getByRole('button', { name: /Refresh/ });
        expect(refresh).toBeEnabled();
        loadDrafts.mockResolvedValue(JSON.parse(JSON.stringify(GROUPS)));
        fireEvent.click(refresh);
        expect(await screen.findByText('Factions')).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(loadDrafts).toHaveBeenCalledTimes(2);
    });
});
