// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Backlog 2026-11-01 (AV) — quest_draft accept-scrutiny CHIP on the world
// card, wiring face: unknown ledger names get a non-blocking advisory naming
// them, ledger-grounded names (npc/settlement prose, possessive factions,
// quest titles) stay out, an EMPTY ledger settles to quiet silence (never
// the incomplete face), and the "Add quest to ledger" apply path is
// unchanged — the advisory never blocks or mutates the write and keeps
// riding the applied receipt. The scrubbing heuristics themselves are pinned
// by proposalNameAudit.test.js; the pending/incomplete faces by
// .ledger-pending / .ledger-incomplete.test.jsx; a fully-grounded card's
// settle-to-silence by .ledger-pending (resolve test); recap cards never
// fetching by .ledger-pending / .ledger-incomplete (sibling-kind tests).
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

// Boundary stubs at the transport seams only — card rendering and the
// advisory computation (findUnknownLedgerNames) run for real.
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

const generateBtn = () => screen.getByRole('button', { name: /Generate|Writing…/ });
const pending = () => screen.queryByText(/Checking ledger names…/);
const advisory = () => screen.queryByText(/names not in the ledger/);
const incomplete = () => screen.queryByText(/ledger check incomplete/i);

// The prose mixes two ledger-grounded names (Marta Copperkettle, Bravor)
// with two fabrications, so the advisory's exclusions prove the npc AND
// settlement lanes are wired — not merely that unknowns surface.
const fabricatedQuest = {
    kind: 'quest_draft',
    name: 'The Drowned Ledger',
    description: 'Bring the seal to Nobody McFakeface beneath Nowhere-on-Sea, past Marta Copperkettle in Bravor.',
    rewards: '200 gp',
};

beforeEach(() => {
    vi.clearAllMocks();
    applyWorldProposal.mockResolvedValue({ applied: true, detail: 'quest added.' });
    loadNPCs.mockResolvedValue({ npcs: [{ name: 'Marta Copperkettle' }] });
    loadSettlements.mockResolvedValue({ settlements: [{ name: 'Bravor' }] });
    loadFactions.mockResolvedValue({ factions: [{ name: 'The Iron Consortium' }] });
    // loadQuests unwraps the payload — the real service resolves a bare array.
    loadQuests.mockResolvedValue([{ name: 'The Lost Artifact' }]);
});

const askQuest = async (proposal) => {
    askWorldKeeper.mockResolvedValue({ ok: true, proposal });
    render(<AiWorldConsole campaignName={CN} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'quest_draft' } });
    fireEvent.click(generateBtn());
    await waitFor(() => expect(screen.getByText('quest draft')).toBeInTheDocument());
};

describe('AiWorldConsole — quest_draft accept-scrutiny chip', () => {
    it('fabricated names → non-blocking advisory names each unknown; ledger-grounded names stay out', async () => {
        await askQuest(fabricatedQuest);
        // The advisory only exists once all four lanes have settled, so its
        // arrival is the settle signal for the negative assertions below.
        await waitFor(() => expect(advisory()).not.toBeNull());
        expect(advisory().textContent).toContain('Nobody McFakeface');
        expect(advisory().textContent).toContain('Nowhere-on-Sea');
        expect(advisory().textContent).not.toContain('Marta'); // npc lane grounds
        expect(advisory().textContent).not.toContain('Bravor'); // settlement lane grounds
        // non-blocking: the apply affordance is still there, enabled
        expect(screen.getByRole('button', { name: 'Add quest to ledger' })).toBeEnabled();
    });

    it('empty ledgers → quiet VERDICT: no advisory and no incomplete pill (empty ≠ unreadable)', async () => {
        loadNPCs.mockResolvedValue({ npcs: [] });
        loadSettlements.mockResolvedValue({ settlements: [] });
        loadFactions.mockResolvedValue({ factions: [] });
        loadQuests.mockResolvedValue([]);
        await askQuest(fabricatedQuest);
        // Pending retiring proves the verdict face rendered; an empty ledger
        // must settle to silence, never to the unreadable-lane face.
        await waitFor(() => expect(pending()).toBeNull());
        expect(advisory()).toBeNull();
        expect(incomplete()).toBeNull();
    });

    // Ledger-entity wiring: the factions and quests lanes feed the audit the
    // same way the npc/settlement lanes do — a possessive faction reference
    // and a quest-title cross-reference stay grounded while an invented name
    // still surfaces. (Scrubbing heuristics: proposalNameAudit.test.js.)
    it.each([
        ['a possessive faction reference', "The Iron Consortium's agent Marta Copperkettle meets Zarvok on the quay.", ['Iron Consortium', 'Marta']],
        ['a quest-title cross-reference', "A follow-up to The Lost Artifact: the temple's second vault calls to Zarvok.", ['Lost Artifact']],
    ])('%s grounds while an invented name is still named', async (_label, description, grounded) => {
        await askQuest({ kind: 'quest_draft', name: 'Parley at the Quay', description, rewards: '' });
        await waitFor(() => expect(advisory()).not.toBeNull());
        expect(advisory().textContent).toContain('Zarvok');
        grounded.forEach(name => expect(advisory().textContent).not.toContain(name));
    });

    it('apply path is unchanged: the chip notwithstanding, Add quest writes with the same proposal and the advisory rides the receipt', async () => {
        await askQuest(fabricatedQuest);
        await waitFor(() => expect(advisory()).not.toBeNull());

        fireEvent.click(screen.getByRole('button', { name: 'Add quest to ledger' }));
        await waitFor(() => expect(applyWorldProposal).toHaveBeenCalledWith({ campaignName: CN, proposal: fabricatedQuest }));
        // Success notice, anchored by text — the applied card (with its
        // advisory still riding along, role=status) means getByRole('status')
        // now finds two nodes (backlog AV applied-state copy).
        await waitFor(() => expect(screen.getByText('Applied: quest added.')).toBeInTheDocument());
        expect(advisory()).not.toBeNull(); // the receipt card (and its scrutiny note) stay mounted
    });
});