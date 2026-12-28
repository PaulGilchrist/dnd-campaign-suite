// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:26:10
// Backlog 2026-11-22 (OOO) — incomplete-face pill copy pin: ONE all-lowercase
// label style (npcs/settlements/factions/quests), enumerated in canonical lane
// order regardless of input order, built by the exported pure function the
// component renders verbatim. Component rendering is pinned by
// AiWorldConsole.ledger-incomplete.test.jsx; this file owns the pure-function
// contract the component cannot exercise: input-order independence, unknown-key
// dropping, and the non-array no-render contract.
import { incompleteLedgerCopy } from './incompleteLedgerCopy.js';

describe('incompleteLedgerCopy — exact pill copy, all-lowercase labels', () => {
    it('single failed lane → names it verbatim, lowercase "npcs" (never "NPC roster")', () => {
        expect(incompleteLedgerCopy(['npcs'])).toBe('Ledger check incomplete — npcs unreadable');
    });

    it('all four lanes enumerate in canonical lane order, input order irrelevant, unknown keys dropped', () => {
        expect(incompleteLedgerCopy(['quests', 'dragons', 'factions', 'npcs', 'settlements']))
            .toBe('Ledger check incomplete — npcs, settlements, factions, quests unreadable');
    });

    it('empty / unknown-only / non-array input → empty string (component no-render contract)', () => {
        expect(incompleteLedgerCopy([])).toBe('');
        expect(incompleteLedgerCopy(['dragons'])).toBe('');
        expect(incompleteLedgerCopy(null)).toBe('');
        expect(incompleteLedgerCopy(undefined)).toBe('');
    });
});
