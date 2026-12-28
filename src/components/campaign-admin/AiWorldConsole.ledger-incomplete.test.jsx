// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:26:36
// Backlog 2026-11-22 — quest_draft ledger-check INCOMPLETE face: a REJECTED
// ledger lane is UNREADABLE, not empty, so the card must never wear a verdict
// (advisory or all-clear) grounded against a partial ledger. Instead it shows
// a pill naming the failed lane(s), the reason rides the applied receipt, and
// the action row stays live. Owned elsewhere — happy resolve faces by
// name-scrutiny + ledger-pending; the reset law (a fresh ask re-arms pending)
// and sibling-kind silence by .ledger-pending; the pure pill copy by
// src/services/ai/incompleteLedgerCopy.test.js.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

// Boundary stubs at the transport seams only — card rendering and the
// pending/advisory/incomplete logic run for real (same seam set as siblings).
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

const groundedQuest = {
    kind: 'quest_draft',
    name: 'The Cellar Debt',
    description: 'Repay Marta Copperkettle before the fair in Bravor.',
    rewards: 'A warm meal',
};
const fabricatedQuest = {
    kind: 'quest_draft',
    name: 'The Drowned Ledger',
    description: 'Bring the seal to Nobody McFakeface beneath Nowhere-on-Sea.',
    rewards: '200 gp',
};

// Healthy payloads: the component maps each GET through ledgerNameList.
const HEALTHY = {
    npcs: { npcs: [{ name: 'Marta Copperkettle' }] },
    settlements: { settlements: [{ name: 'Bravor' }] },
    factions: { factions: [{ name: 'The Iron Consortium' }] },
    quests: [{ name: 'The Lost Artifact' }], // loadQuests unwraps to a bare array
};
const LEDGER_LOADERS = [[loadNPCs, 'npcs'], [loadSettlements, 'settlements'], [loadFactions, 'factions'], [loadQuests, 'quests']];

// Resolve every lane healthy except the named one(s), which reject — exactly
// the live face of list GETs 500ing while the rest land.
function rejectLanes(...laneKeys) {
    LEDGER_LOADERS.forEach(([loader, key]) => {
        loader.mockImplementation(() =>
            laneKeys.includes(key)
                ? Promise.reject(new Error(`${key} unavailable`))
                : Promise.resolve(HEALTHY[key])
        );
    });
}

const askFor = async (proposal) => {
    askWorldKeeper.mockResolvedValue({ ok: true, proposal });
    render(<AiWorldConsole campaignName={CN} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: proposal.kind } });
    fireEvent.click(generateBtn());
    await waitFor(() => expect(screen.getByText(proposal.kind.replace('_', ' '))).toBeInTheDocument());
};

beforeEach(() => {
    vi.clearAllMocks();
    applyWorldProposal.mockResolvedValue({ applied: true, detail: 'quest added.' });
    LEDGER_LOADERS.forEach(([loader, key]) => loader.mockResolvedValue(HEALTHY[key]));
});

describe('AiWorldConsole — quest_draft ledger-check incomplete face', () => {
    it.each([
        // Unknown names WOULD advise on a full ledger — the partial one must not.
        ['one rejected lane', ['npcs'], fabricatedQuest, 'Ledger check incomplete — npcs unreadable'],
        ['every lane rejected', ['npcs', 'settlements', 'factions', 'quests'], fabricatedQuest,
            'Ledger check incomplete — npcs, settlements, factions, quests unreadable'],
        // On full ledgers a grounded card settles silent — silence is never
        // an all-clear against a partial ledger either.
        ['a grounded quest with a rejected lane', ['factions'], groundedQuest,
            'Ledger check incomplete — factions unreadable'],
    ])('%s → incomplete pill names the failed lanes; no verdict, no stale pending', async (_label, laneKeys, quest, copy) => {
        rejectLanes(...laneKeys);
        await askFor(quest);
        await waitFor(() => expect(incomplete()).not.toBeNull());
        expect(incomplete().textContent).toBe(copy);
        expect(incomplete()).toHaveAttribute('role', 'status'); // announced, like every face
        expect(advisory()).toBeNull(); // verdict suppressed — the ledger was partial
        expect(pending()).toBeNull();  // exactly one face at a time
    });

    it('incomplete does not gate the apply lane: Add quest and Dismiss stay live', async () => {
        rejectLanes('npcs');
        await askFor(fabricatedQuest);
        await waitFor(() => expect(incomplete()).not.toBeNull());
        const add = screen.getByRole('button', { name: 'Add quest to ledger' });
        const dismiss = screen.getByRole('button', { name: 'Dismiss' });
        expect(add).toBeEnabled();
        expect(dismiss).toBeEnabled();
        fireEvent.click(add);
        await waitFor(() => expect(applyWorldProposal).toHaveBeenCalledWith({ campaignName: CN, proposal: fabricatedQuest }));
    });

    it('the incomplete reason rides the applied receipt — unlike the in-flight pending pill, it never retires', async () => {
        rejectLanes('settlements');
        await askFor(fabricatedQuest);
        await waitFor(() => expect(incomplete()).not.toBeNull());
        fireEvent.click(screen.getByRole('button', { name: 'Add quest to ledger' }));
        await waitFor(() => expect(screen.getByText('Applied: quest added.')).toBeInTheDocument());
        // The warning is part of the record: the receipt still shows WHICH
        // lanes were unreadable when the quest was written.
        expect(incomplete()).not.toBeNull();
        expect(incomplete().textContent).toBe('Ledger check incomplete — settlements unreadable');
    });
});