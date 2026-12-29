// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:52:52
// Backlog 2026-11-01 (AV) — applied-state copy on world proposal cards: a
// SUCCESSFUL apply keeps the card mounted and swaps the Apply/Log row for an
// "Applied" badge naming the proposal, leaving no affordance to re-fire the
// same write; the terminal face also retires an in-flight ledger-check pill.
// Failed applies and needs_human keep their pre-existing lanes untouched —
// never a premature applied state. Owned elsewhere (not re-tested here): ask
// routing + the no-apply-exit faces — AiWorldConsole.test.jsx; the scrutiny
// faces riding the receipt — .name-scrutiny / .ledger-pending /
// .ledger-incomplete; apply internals (routing, refusal matrix, audit) —
// applyWorldProposal.test.js.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

// Boundary stubs at the transport seams only — card rendering and the
// applied-state routing are the units under test here. (factions/quests are
// the quest_draft ledger-check fetches: mocked like every sibling file so no
// real fetch escapes the jsdom lane.)
vi.mock('../../services/ai/aiClient.js', () => ({ askWorldKeeper: vi.fn() }));
vi.mock('../../services/ai/applyWorldProposal.js', () => ({ applyWorldProposal: vi.fn() }));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn() }));
vi.mock('../../services/campaign/settlementsService.js', () => ({ loadSettlements: vi.fn() }));
vi.mock('../../services/campaign/factionsService.js', () => ({ loadFactions: vi.fn() }));
vi.mock('../../services/campaign/questsService.js', () => ({ loadQuests: vi.fn() }));

import { askWorldKeeper } from '../../services/ai/aiClient.js';
import { applyWorldProposal } from '../../services/ai/applyWorldProposal.js';
import { loadNPCs } from '../../services/npcs/npcsService.js';
import { loadSettlements } from '../../services/campaign/settlementsService.js';
import { loadFactions } from '../../services/campaign/factionsService.js';
import { loadQuests } from '../../services/campaign/questsService.js';
import AiWorldConsole from './AiWorldConsole.jsx';

const CN = 'test-campaign';

const recap = { kind: 'recap', text: 'Ash and ember.', confidence: 0.9 };
const questDraft = { kind: 'quest_draft', name: 'The Sunken Vault', description: 'Recover it.', rewards: '200 gp' };
const needsHuman = { kind: 'needs_human', text: 'AI world keeper unavailable — the GM supplies this.' };

const generateBtn = () => screen.getByRole('button', { name: /Generate|Writing…/ });
const appliedBadge = () => screen.queryByText(/^Applied: (recap|quest 'The Sunken Vault')$/);
const pending = () => screen.queryByText(/Checking ledger names…/);
const cardButtons = () => document.querySelectorAll('.ai-world-card button');

beforeEach(() => {
    vi.clearAllMocks();
    applyWorldProposal.mockResolvedValue({ applied: true, detail: 'logged.' });
    loadNPCs.mockResolvedValue({ npcs: [] });
    loadSettlements.mockResolvedValue({ settlements: [] });
    loadFactions.mockResolvedValue({ factions: [] });
    loadQuests.mockResolvedValue([]);
});

// The kind select offers no 'needs_human' option — that verdict arrives from
// the AI client, so the combobox is only touched for selectable kinds.
const askFor = async (proposal) => {
    askWorldKeeper.mockResolvedValue(proposal.kind === 'needs_human'
        ? { ok: false, code: 'AI_NEEDS_HUMAN', proposal }
        : { ok: true, proposal });
    render(<AiWorldConsole campaignName={CN} />);
    if (proposal.kind !== 'recap' && proposal.kind !== 'needs_human') {
        fireEvent.change(screen.getByRole('combobox'), { target: { value: proposal.kind } });
    }
    fireEvent.click(generateBtn());
    await waitFor(() => expect(screen.getByRole('button', {
        name: proposal.kind === 'needs_human' ? 'Dismiss' : /Log it|Add quest/,
    })).toBeInTheDocument());
};

describe('AiWorldConsole — applied-state copy (card stays, action goes)', () => {
    it.each([
        // The quest badge names the ledger row; the narrative badge names the
        // kind (its body already carries the text). Routing itself is pinned
        // by AiWorldConsole.test.jsx — only the applied face is asserted here.
        ['recap', recap, 'Log it', 'Ash and ember.', 'Applied: recap'],
        ['quest_draft', questDraft, 'Add quest to ledger', 'The Sunken Vault — Recover it. (rewards: 200 gp)', "Applied: quest 'The Sunken Vault'"],
    ])('successful %s apply: card stays mounted as a terminal receipt — badge replaces the action row, clicking it is inert',
        async (_kind, proposal, action, body, badge) => {
            await askFor(proposal);
            fireEvent.click(screen.getByRole('button', { name: action }));

            await waitFor(() => expect(appliedBadge()).not.toBeNull());
            expect(appliedBadge().textContent.trim()).toBe(badge);
            expect(appliedBadge()).toHaveClass('ai-badge', 'ai-badge--on'); // reuses the referee pill + green
            expect(screen.getByText(body)).toBeInTheDocument(); // body still visible as the receipt
            expect(screen.getByText('Applied: logged.')).toBeInTheDocument(); // success notice rides along
            expect(cardButtons()).toHaveLength(0); // no Log it / Add quest / Dismiss left — terminal until the next ask

            fireEvent.click(appliedBadge()); // the receipt is a span, not an affordance
            expect(applyWorldProposal).toHaveBeenCalledTimes(1); // the same write can never be re-fired
        });

    it('the next ask resets the receipt — a fresh card is actionable again', async () => {
        await askFor(recap);
        fireEvent.click(screen.getByRole('button', { name: 'Log it' }));
        await waitFor(() => expect(appliedBadge()).not.toBeNull());

        fireEvent.click(generateBtn());
        await waitFor(() => expect(screen.getByRole('button', { name: 'Log it' })).toBeInTheDocument());
        expect(appliedBadge()).toBeNull();
        expect(applyWorldProposal).toHaveBeenCalledTimes(1); // reset is display-only, no extra write
    });

    it('a failed apply keeps the old lane: card clears, reason notice, no badge', async () => {
        applyWorldProposal.mockResolvedValue({ applied: false, detail: 'ledger write failed' });
        await askFor(recap);
        fireEvent.click(screen.getByRole('button', { name: 'Log it' }));

        await waitFor(() => expect(screen.getByText('Not applied: ledger write failed')).toBeInTheDocument());
        expect(appliedBadge()).toBeNull(); // never a premature applied state
        expect(screen.queryByText('Ash and ember.')).toBeNull(); // the card cleared
        expect(generateBtn()).toBeEnabled();
    });

    it('an applied card retires an in-flight ledger-check pill — the terminal face never claims "Checking…"', async () => {
        // Freeze the ledger lane so the quest card is still un-scrutinized
        // (ledgerNames === null) at the moment of the apply.
        let resolveLedgers;
        const gate = new Promise((r) => { resolveLedgers = r; });
        loadNPCs.mockReturnValue(gate.then(() => ({ npcs: [] })));
        loadSettlements.mockReturnValue(gate.then(() => ({ settlements: [] })));
        loadFactions.mockReturnValue(gate.then(() => ({ factions: [] })));
        loadQuests.mockReturnValue(gate.then(() => []));

        await askFor(questDraft);
        expect(pending()).not.toBeNull(); // in flight: the card says so, honestly
        fireEvent.click(screen.getByRole('button', { name: 'Add quest to ledger' }));

        await waitFor(() => expect(appliedBadge()).not.toBeNull());
        expect(pending()).toBeNull(); // the receipt never wears an un-checked pill

        resolveLedgers(undefined); // settle the gate so nothing dangles past the test
    });

    it('needs_human clears on dismiss with zero writes — never an applied state', async () => {
        await askFor(needsHuman);
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
        await waitFor(() => expect(screen.queryByText(/GM supplies this/)).toBeNull());
        expect(applyWorldProposal).not.toHaveBeenCalled();
        expect(appliedBadge()).toBeNull();
    });
});
