// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Improvement (backlog 2026-12-02 run V): Approve-all fired blindly across
// every kind — the belt's honest refusals only arrived AFTER the write-attempt
// sweep. The Drafts list now pre-flights every row with the exported pure
// collector draftRowShapeIssues (SAME EDITOR_SHAPE_FIELDS producer as the
// belt): rows the client can PROVE will be refused render dimmed with a
// tooltip naming the issue(s) BEFORE any click; converging shapes (bare-
// string ties), healthy rows, and list-summary rows that do not carry the
// policed field data (encounters) stay untouched. Pre-flight is advisory —
// Approve stays enabled. The mock factory spreads importActual, so the REAL
// collector drives the preview while approve/reject stay stubbed.
// a11y follow-up (backlog 2026-12-02 run W): the hover-only title is joined by
// a focusable role="note" chip carrying the SAME sentence as its accessible
// name, a visible short "Will not approve" marker, and an inline role="tooltip"
// notice revealed on keyboard focus (:focus-within).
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

beforeEach(() => {
    loadDrafts.mockReset();
    approveDraft.mockClear();
});

describe('CampaignBuilder approve pre-flight — provably-refused rows are flagged before any click', () => {
    it('npc action missing description: dimmed + tooltip names the issue BEFORE Approve is clicked', async () => {
        stage(withDraft({
            npcs: [{ name: 'Grix the Cunning', draft: true, actions: [{ name: 'Slam' }] }],
        }));
        const row = await rowFor('Grix the Cunning');
        expect(row.classList.contains('campaign-builder-row-shape-issue')).toBe(true);
        expect(row.title).toContain('Will not approve');
        expect(row.title).toContain('actions entry 1');
        expect(row.title).toContain('missing "description"');
        expect(row.querySelector('.campaign-builder-row-issue-icon')).toBeTruthy();
        // Advisory only: the Approve button stays enabled for the belt to enforce.
        expect(row.querySelector('button.ct-btn-primary').disabled).toBe(false);
    });

    it('flagged row carries a focusable note affordance with the full guidance as its accessible name (run W a11y)', async () => {
        const draftRow = { name: 'Grix the Cunning', draft: true, actions: [{ name: 'Slam' }] };
        stage(withDraft({ npcs: [draftRow] }));
        // Same shared producer the belt reads: one sentence, three surfaces.
        const expected = `Will not approve — ${draftRowShapeIssues('npcs', draftRow).join('; ')}. ` +
            'Reject this draft and regenerate it with the AI designer instead.';
        expect(draftRowShapeIssues('npcs', draftRow).length).toBeGreaterThan(0);
        // Reachable by role + accessible name — the screen-reader / AX-tree lane.
        const chip = await screen.findByRole('note', { name: expected });
        expect(chip.getAttribute('tabindex')).toBe('0');
        // A keyboard user tabbing in sees the same sentence rendered inline
        // (revealed via :focus-within in the CSS) — no mouse hover involved.
        const notice = chip.parentElement.querySelector('.campaign-builder-row-issue-notice');
        expect(notice.getAttribute('role')).toBe('tooltip');
        expect(notice.textContent).toBe(expected);
        // The native row title stays for mouse hover, verbatim identical.
        const row = await rowFor('Grix the Cunning');
        expect(row.title).toBe(expected);
    });

    it('flagged row shows a visible "won\'t approve" marker with no hover or focus (touch/low-vision lane)', async () => {
        stage(withDraft({
            npcs: [{ name: 'Grix the Cunning', draft: true, actions: [{ name: 'Slam' }] }],
        }));
        // Rendered without any hover/focus event — the marker is in the DOM.
        const chip = (await rowFor('Grix the Cunning'))
            .querySelector('.campaign-builder-row-issue-chip');
        expect(chip).toBeTruthy();
        expect(chip.textContent).toContain('Will not approve');
    });

    it('session links object item is flagged with its key path named', async () => {
        stage(withDraft({
            sessions: [{ name: 'Session 7', draft: true, links: { npcs: [{ name: 'Marta' }] } }],
        }));
        const row = await rowFor('Session 7');
        expect(row.classList.contains('campaign-builder-row-shape-issue')).toBe(true);
        expect(row.title).toContain('links.npcs entry 1');
    });

    it('multi-field row names every issue in the tooltip', async () => {
        stage(withDraft({
            npcs: [{
                name: 'Grix the Cunning', draft: true,
                actions: [{ name: 'Slam' }],
                conditionImmunities: [{ name: 'Frightened' }],
            }],
        }));
        const row = await rowFor('Grix the Cunning');
        expect(row.title).toContain('actions entry 1');
        expect(row.title).toContain('conditionImmunities entry 1');
    });
});

describe('CampaignBuilder approve pre-flight — converging, healthy and summary rows are NOT flagged', () => {
    it('bare-string settlement tie converges: no dim, no tooltip', async () => {
        stage(withDraft({
            settlements: [{ name: 'Brindleton', draft: true, notableNPCs: ['Marta'], services: ['blacksmith'] }],
        }));
        const row = await rowFor('Brindleton');
        expect(row.classList.contains('campaign-builder-row-shape-issue')).toBe(false);
        expect(row.hasAttribute('title')).toBe(false);
        expect(row.querySelector('.campaign-builder-row-issue-icon')).toBeNull();
        expect(row.querySelector('.campaign-builder-row-issue-chip')).toBeNull();
        expect(row.querySelector('.campaign-builder-row-issue-notice')).toBeNull();
    });

    it('healthy canonical row is untouched', async () => {
        stage(withDraft({
            npcs: [{ name: 'Maren Tidal-Voss', description: 'Harbor master', draft: true, actions: [{ name: 'Slam', description: 'Hits hard.' }] }],
        }));
        const row = await rowFor('Maren Tidal-Voss');
        expect(row.classList.contains('campaign-builder-row-shape-issue')).toBe(false);
        expect(row.hasAttribute('title')).toBe(false);
        expect(row.querySelector('.campaign-builder-row-issue-chip')).toBeNull();
    });

    it('encounter list-summary row (no selectedMonsters data) is never dimmed — absence is not evidence', async () => {
        stage(withDraft({
            encounters: [{ name: 'Ferry Ambush', savedAt: '2026-12-02', draft: true }],
        }));
        const row = await rowFor('Ferry Ambush');
        expect(row.classList.contains('campaign-builder-row-shape-issue')).toBe(false);
        expect(row.hasAttribute('title')).toBe(false);
    });

    it('clicking Approve on a flagged row still flows through the unchanged lane', async () => {
        stage(withDraft({
            npcs: [{ name: 'Grix the Cunning', draft: true, actions: [{ name: 'Slam' }] }],
        }));
        const row = await rowFor('Grix the Cunning');
        fireEvent.click(row.querySelector('button.ct-btn-primary'));
        expect(approveDraft).toHaveBeenCalledWith('test-campaign', 'npcs',
            expect.objectContaining({ name: 'Grix the Cunning' }));
    });
});

describe('CampaignBuilder shape notice — hover reveal is layout-neutral (CSS structural pin)', () => {
    // Bug 2026-12-02: the notice revealed IN-flow inside the wrapping flex
    // wrapper, so hovering re-wrapped the row, slid the chip ~150px out from
    // under the pointer, dropped :hover, and collapsed the notice — a flicker
    // loop that made the notice unreadable by mouse (live-verified: page.hover
    // never stabilized). jsdom cannot witness layout, so the contract is pinned
    // on the CSS: the notice is an out-of-flow tooltip anchored to the wrapper,
    // and the reveal rule toggles ONLY display.
    const readRule = (css, selector) => {
        const match = css.match(new RegExp(
            selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'
        ));
        expect(match, `rule for ${selector} must exist`).not.toBeNull();
        return match[1];
    };

    const readCss = async () => {
        const { readFileSync } = await import('node:fs');
        const { join, dirname } = await import('node:path');
        const { fileURLToPath } = await import('node:url');
        return readFileSync(
            join(dirname(fileURLToPath(import.meta.url)), 'CampaignBuilder.css'),
            'utf-8'
        ).replace(/\/\*[\s\S]*?\*\//g, '');
    };

    it('the notice is absolutely positioned (out of flow) under a relative wrapper', async () => {
        const css = await readCss();
        const notice = readRule(css, '.campaign-builder-row-issue-notice');
        expect(/position:\s*absolute/.test(notice)).toBe(true);
        const wrapper = readRule(css, '.campaign-builder-row-issue');
        expect(/position:\s*relative/.test(wrapper)).toBe(true);
        // The wrapper must no longer re-wrap: flex-wrap was what let the
        // in-flow notice relocate the chip on reveal.
        expect(wrapper).not.toMatch(/flex-wrap:\s*wrap/);
    });

    it('the focus-within/hover reveal rule toggles display only — nothing else can move the chip', async () => {
        const css = await readCss();
        const reveal = css.match(
            /\.campaign-builder-row-issue:focus-within \.campaign-builder-row-issue-notice,\s*\.campaign-builder-row-issue:hover \.campaign-builder-row-issue-notice\s*\{([^}]*)\}/
        );
        expect(reveal, 'keyboard + mouse reveal legs must both survive').not.toBeNull();
        const decls = reveal[1].split(';').map(d => d.trim()).filter(Boolean);
        expect(decls).toEqual(['display: block']);
    });
});
