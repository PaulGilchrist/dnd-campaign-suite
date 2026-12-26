// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Regression pin for bug-campaignbuilder-draft-links-chip-renders-object-
// object: a session draft whose `links.<key>` list holds NON-string entries
// (the shape the REST lane now refuses, and which pre-belt data can still
// carry) must never render an `[object Object]` story-ties chip. The sessions
// branch of `rowTies` drops unlabelable entries — the same rule the
// settlements branch applies to a name-less tie — while string entries keep
// chipping legibly: a key whose entries are ALL unlabelable contributes no
// chip, and a row left with no labelable tie renders no ties container at all
// while staying rejectable for the GM.
import React from 'react';
import { render, screen } from '@testing-library/react';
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
    factions: [],
    settlements: [],
    npcs: [],
    quests: [],
    encounters: [],
    maps: [],
};

beforeEach(() => {
    loadDrafts.mockReset();
});

it('chips only string session links; a row with no labelable tie gets no ties container but stays rejectable', async () => {
    loadDrafts.mockResolvedValue({
        ...GROUPS,
        sessions: [
            {
                name: 'Mixed Draft',
                draft: true,
                links: {
                    npcs: ['Oldhem the Ferryman', { deep: 'object' }, 42, null],
                    maps: [{ deep: 'object' }],
                },
            },
            { name: 'Garbage Draft', draft: true, links: { npcs: [{ deep: 'object' }] } },
        ],
    });
    render(<CampaignBuilder campaignName="test-campaign" />);

    // Mixed row: string entries chip legibly and ONLY those — an exact chip
    // set proves no object/number/null entry interpolates, and the
    // all-object `maps` key contributes no chip of its own.
    const mixedRow = (await screen.findByText('Mixed Draft')).closest('.campaign-builder-row');
    const mixedChips = [...mixedRow.querySelectorAll('.campaign-builder-tie')].map(el => el.textContent);
    expect(mixedChips).toEqual(['npc: Oldhem the Ferryman']);

    // All-unlabelable row: no ties container is rendered at all, and the row
    // is still rejectable for the GM to act on.
    const garbageRow = (await screen.findByText('Garbage Draft')).closest('.campaign-builder-row');
    expect(garbageRow.querySelector('.campaign-builder-row-ties')).toBeNull();
    expect(garbageRow.querySelector('button.ct-btn-danger')).toBeTruthy();
});
