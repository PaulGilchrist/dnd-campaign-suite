// @maintained-by-ai 2026-10-30
// Campaign-authoring plan Phase 3 — Campaign Builder review hub: grouped
// draft rendering, story-tie chips, approve/reject wiring through the
// shared draftActions service, and the clean empty state.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

import { loadDrafts, approveDraft, rejectDraft } from '../../services/campaign/draftActions.js';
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
    approveDraft.mockClear();
    rejectDraft.mockClear();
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

    it('surfaces story ties so the GM reviews how content connects', async () => {
        render(<CampaignBuilder campaignName="test-campaign" />);
        await screen.findByText('Ferry Ambush');
        expect(screen.getByText('Goblin ×2')).toBeTruthy();   // encounter → bestiary
        expect(screen.getAllByText('Oldhem the Ferryman').length).toBeGreaterThan(1); // settlement + session chips
        expect(screen.getByText('npc: Oldhem the Ferryman')).toBeTruthy();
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

    it('drops a name-less malformed tie instead of rendering an undefined chip (no React key warning)', async () => {
        // The shape the approve seam refuses (`{role}` with no name): the row
        // itself stays reviewable (and rejectable), it just has no legible tie.
        loadDrafts.mockResolvedValue({
            ...GROUPS,
            settlements: [{ name: 'Broken Draft', notableNPCs: [{ role: 'Hall of Gates' }], draft: true }],
        });
        render(<CampaignBuilder campaignName="test-campaign" />);
        await screen.findByText('Broken Draft');
        const chips = [...document.querySelectorAll('.campaign-builder-tie')].map(el => el.textContent);
        // The other GROUPS kinds still chip honestly; the name-less tie adds
        // NO empty/undefined chip of its own.
        expect(chips.length).toBeGreaterThan(0);
        expect(chips.every(t => t && t !== 'undefined')).toBe(true);
    });

    it('approve and reject route through draftActions with kind+row, then refresh', async () => {
        render(<CampaignBuilder campaignName="test-campaign" />);
        await screen.findByText('Silence the Bell');
        const npcName = screen.getAllByText('Oldhem the Ferryman')
            .find(el => el.classList.contains('campaign-builder-row-name'));
        const row = npcName.closest('.campaign-builder-row');

        fireEvent.click(row.querySelector('button.ct-btn-primary'));
        await waitFor(() => expect(approveDraft).toHaveBeenCalledWith(
            'test-campaign', 'npcs', expect.objectContaining({ name: 'Oldhem the Ferryman' })
        ));

        fireEvent.click(row.querySelector('button.ct-btn-danger'));
        // Reject rides the shared DeleteConfirmModal gate first — the action
        // only fires once the confirm button is clicked (delete-confirm tier).
        // G12a flake fix (G5e): await the dialog mount — the sync
        // document.querySelector could return null mid-commit under load.
        fireEvent.click(await screen.findByText('Yes, Delete Permanently'));
        await waitFor(() => expect(rejectDraft).toHaveBeenCalledWith(
            'test-campaign', 'npcs', expect.objectContaining({ name: 'Oldhem the Ferryman' })
        ));
        expect(loadDrafts.mock.calls.length).toBeGreaterThanOrEqual(3); // mount + both refreshes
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

    it('load failure shows the error banner instead of a dead panel', async () => {
        loadDrafts.mockRejectedValue(new Error('campaign offline'));
        render(<CampaignBuilder campaignName="test-campaign" />);
        expect((await screen.findByRole('alert')).textContent).toContain('campaign offline');
    });
});
