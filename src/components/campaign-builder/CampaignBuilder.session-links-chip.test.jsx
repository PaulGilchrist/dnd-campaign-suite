// Regression pin for bug-campaignbuilder-draft-links-chip-renders-object-
// object: a session draft whose `links.<key>` list holds a NON-string entry
// (the shape the REST lane now refuses, and which pre-belt data can still
// carry) must never render a `[object Object]` story-ties chip. The sessions
// branch of `rowTies` drops unlabelable entries — the same rule the
// settlements branch applies to a name-less tie — while string entries keep
// chipping legibly and the row itself stays reviewable.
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

describe('CampaignBuilder session story-ties chips', () => {
    it('drops non-string link entries instead of rendering an [object Object] chip', async () => {
        loadDrafts.mockResolvedValue({
            ...GROUPS,
            sessions: [{
                name: 'Amber Verdict III',
                draft: true,
                links: {
                    npcs: ['Oldhem the Ferryman', { deep: 'object' }, 42, null],
                    maps: [{ deep: 'object' }],
                },
            }],
        });
        render(<CampaignBuilder campaignName="test-campaign" />);
        // The row itself stays reviewable.
        await screen.findByText('Amber Verdict III');
        const chips = [...document.querySelectorAll('.campaign-builder-tie')].map(el => el.textContent);
        // String entries chip legibly, exactly as before.
        expect(chips).toContain('npc: Oldhem the Ferryman');
        // No chip ever interpolates a raw object/number/null.
        expect(chips.some(t => t.includes('[object Object]'))).toBe(false);
        expect(chips.some(t => t.includes('undefined') || t.includes('null'))).toBe(false);
    });

    it('renders no ties container at all when every link entry is unlabelable', async () => {
        loadDrafts.mockResolvedValue({
            ...GROUPS,
            sessions: [{ name: 'Garbage Draft', draft: true, links: { npcs: [{ deep: 'object' }] } }],
        });
        render(<CampaignBuilder campaignName="test-campaign" />);
        const name = await screen.findByText('Garbage Draft');
        const row = name.closest('.campaign-builder-row');
        expect(row.querySelector('.campaign-builder-row-ties')).toBeNull();
        // And the row is still rejectable/approveable for the GM to act on.
        expect(row.querySelector('button.ct-btn-danger')).toBeTruthy();
    });
});
