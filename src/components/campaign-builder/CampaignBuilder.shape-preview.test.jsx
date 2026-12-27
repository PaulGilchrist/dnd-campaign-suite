// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:10:32
// Pre-flight preview contract: the Drafts list runs every row through the
// SAME pure collector the approve belt enforces with (draftRowShapeIssues,
// unit-proven in services/campaign/draftActions.shape-issues.test.js), so
// rows the client can PROVE will be refused are dimmed with a focusable
// "Will not approve" chip BEFORE any click. Pre-flight is advisory —
// Approve stays enabled and the click flow is unchanged. The collector's
// per-kind key paths and multi-issue output are NOT re-tested here; only the
// component's render/negative/click behavior is. The mock factory spreads
// importActual so the REAL collector drives the preview.
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: () => () => {},
}));

const emptyGroups = () => ({
    factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [],
});

vi.mock('../../services/campaign/draftActions.js', async () => {
    const actual = await vi.importActual('../../services/campaign/draftActions.js');
    return {
        ...actual,
        loadDrafts: vi.fn(async () => JSON.parse(JSON.stringify(emptyGroups()))),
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

import { loadDrafts, approveDraft, draftRowShapeIssues } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

const withDraft = (partial) => ({ ...emptyGroups(), ...partial });

const rowFor = async (name) => {
    const label = await screen.findByText(name, { selector: '.campaign-builder-row-name' });
    return label.closest('.campaign-builder-row');
};

const stage = (groups) => {
    loadDrafts.mockResolvedValue(JSON.parse(JSON.stringify(groups)));
    render(<CampaignBuilder campaignName="test-campaign" />);
};

// The full guidance sentence every surface (title, chip aria-label, notice) carries verbatim.
const noticeFor = (kind, row) => `Will not approve — ${draftRowShapeIssues(kind, row).join('; ')}. ` +
    'Reject this draft and regenerate it with the AI designer instead.';

const expectNotFlagged = (row) => {
    expect(row.classList.contains('campaign-builder-row-shape-issue')).toBe(false);
    expect(row.hasAttribute('title')).toBe(false);
    expect(row.querySelector('.campaign-builder-row-issue-icon')).toBeNull();
    expect(row.querySelector('.campaign-builder-row-issue-chip')).toBeNull();
    expect(row.querySelector('.campaign-builder-row-issue-notice')).toBeNull();
};

beforeEach(() => {
    loadDrafts.mockReset();
    approveDraft.mockClear();
});

describe('CampaignBuilder approve pre-flight — flagged rows', () => {
    const brokenNpc = { name: 'Grix the Cunning', draft: true, actions: [{ name: 'Slam' }] };

    it('missing-action-description row: dimmed, title names the issue, Approve stays enabled (advisory)', async () => {
        stage(withDraft({ npcs: [brokenNpc] }));
        const row = await rowFor('Grix the Cunning');
        expect(row.classList.contains('campaign-builder-row-shape-issue')).toBe(true);
        expect(row.title).toContain('actions entry 1');
        expect(row.title).toContain('missing "description"');
        expect(row.querySelector('.campaign-builder-row-issue-icon')).toBeTruthy();
        // Advisory only: the belt still enforces, so the button must not be disabled.
        expect(row.querySelector('button.ct-btn-primary').disabled).toBe(false);
    });

    it('flag carries a focusable note chip (full guidance as accessible name), visible marker and focus tooltip — no hover needed', async () => {
        stage(withDraft({ npcs: [brokenNpc] }));
        // Rendered without any hover/focus event — visible marker for touch/low-vision users.
        const chip = await screen.findByRole('note', { name: noticeFor('npcs', brokenNpc) });
        expect(chip.getAttribute('tabindex')).toBe('0');
        expect(chip.textContent).toContain('Will not approve');
        // Keyboard users get the same sentence inline (:focus-within in the CSS).
        const notice = chip.parentElement.querySelector('.campaign-builder-row-issue-notice');
        expect(notice.getAttribute('role')).toBe('tooltip');
        expect(notice.textContent).toBe(noticeFor('npcs', brokenNpc));
        // Mouse hover lane: the native row title stays, verbatim identical.
        const row = await rowFor('Grix the Cunning');
        expect(row.title).toBe(noticeFor('npcs', brokenNpc));
    });

    it('clicking Approve on a flagged row still flows through the unchanged lane', async () => {
        stage(withDraft({ npcs: [brokenNpc] }));
        const row = await rowFor('Grix the Cunning');
        fireEvent.click(row.querySelector('button.ct-btn-primary'));
        expect(approveDraft).toHaveBeenCalledWith('test-campaign', 'npcs',
            expect.objectContaining({ name: 'Grix the Cunning' }));
    });
});

describe('CampaignBuilder approve pre-flight — converging, healthy and summary rows are NOT flagged', () => {
    it('bare-string ties, canonical rows and data-less summary rows render untouched', async () => {
        stage(withDraft({
            // Converges to canonical shape (bare-string tie) — must NOT false-positive.
            settlements: [{ name: 'Brindleton', draft: true, notableNPCs: ['Marta'], services: ['blacksmith'] }],
            // Fully canonical row.
            npcs: [{ name: 'Maren Tidal-Voss', description: 'Harbor master', draft: true, actions: [{ name: 'Slam', description: 'Hits hard.' }] }],
            // List-summary row without the policed field data — absence is not evidence.
            encounters: [{ name: 'Ferry Ambush', savedAt: '2026-12-02', draft: true }],
        }));
        expectNotFlagged(await rowFor('Brindleton'));
        expectNotFlagged(await rowFor('Maren Tidal-Voss'));
        expectNotFlagged(await rowFor('Ferry Ambush'));
    });
});

describe('CampaignBuilder shape notice — hover reveal is layout-neutral (CSS structural pin)', () => {
    // Bug 2026-12-02: the notice revealed IN-flow inside the wrapping flex
    // wrapper, so hovering re-wrapped the row, slid the chip out from under
    // the pointer, dropped :hover and collapsed the notice — a flicker loop
    // (live-verified via page.hover). jsdom cannot witness layout, so the
    // contract is pinned on the CSS: out-of-flow tooltip anchored to a
    // relative wrapper, and the reveal rule toggles ONLY display.
    it('notice is absolutely positioned under a relative wrapper and the reveal toggles display only', async () => {
        const { readFileSync } = await import('node:fs');
        const { join, dirname } = await import('node:path');
        const { fileURLToPath } = await import('node:url');
        const css = readFileSync(
            join(dirname(fileURLToPath(import.meta.url)), 'CampaignBuilder.css'),
            'utf-8'
        ).replace(/\/\*[\s\S]*?\*\//g, '');

        const rule = (selector) => {
            const match = css.match(new RegExp(
                selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'
            ));
            expect(match, `rule for ${selector} must exist`).not.toBeNull();
            return match[1];
        };

        const notice = rule('.campaign-builder-row-issue-notice');
        expect(/position:\s*absolute/.test(notice)).toBe(true);
        const wrapper = rule('.campaign-builder-row-issue');
        expect(/position:\s*relative/.test(wrapper)).toBe(true);
        // The wrapper must not re-wrap: flex-wrap is what let the in-flow
        // notice relocate the chip on reveal.
        expect(wrapper).not.toMatch(/flex-wrap:\s*wrap/);

        const reveal = css.match(
            /\.campaign-builder-row-issue:focus-within \.campaign-builder-row-issue-notice,\s*\.campaign-builder-row-issue:hover \.campaign-builder-row-issue-notice\s*\{([^}]*)\}/
        );
        expect(reveal, 'keyboard + mouse reveal legs must both survive').not.toBeNull();
        expect(reveal[1].split(';').map(d => d.trim()).filter(Boolean)).toEqual(['display: block']);
    });
});
