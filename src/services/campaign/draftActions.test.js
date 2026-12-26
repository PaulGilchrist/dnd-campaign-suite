// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Campaign-authoring plan Phase 3 — approve/reject must ride the EXISTING
// per-kind services (approve = same-lane save minus the draft field; reject =
// normal delete). These tests pin the service contract the Campaign Builder
// depends on without touching fetch: the loadDrafts grouping envelope and the
// rejectDraft delete routing (all seven kinds). The approve-belt faces live in
// the siblings — name-law refusal in draftActions.name-law.test.js, editor-
// shape convergence + the canonical quests/factions/settlements/sessions/
// encounters/maps re-read-and-save lanes in draftActions.editor-shape.test.js,
// the pure collector in draftActions.shape-issues.test.js, audit rows in
// draftActions.audit.test.js — so this file pins only what is NOT covered there.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./questsService.js', () => ({
    loadQuests: vi.fn(), saveQuests: vi.fn(), deleteQuest: vi.fn(),
}));
vi.mock('./factionsService.js', () => ({
    loadFactions: vi.fn(), saveFactions: vi.fn(), deleteFaction: vi.fn(),
}));
vi.mock('../npcs/npcsService.js', () => ({
    loadNPCs: vi.fn(), saveNPC: vi.fn(), deleteNPC: vi.fn(),
}));
vi.mock('./settlementsService.js', async (importOriginal) => ({
    ...(await importOriginal()), // keeps the real normalizeNotableNpc/normalizeService shape seams
    loadSettlements: vi.fn(), saveSettlement: vi.fn(), deleteSettlement: vi.fn(),
}));
vi.mock('./sessionsService.js', () => ({
    loadSessions: vi.fn(), saveSession: vi.fn(), deleteSession: vi.fn(),
}));
vi.mock('../encounters/encountersService.js', () => ({
    loadEncounters: vi.fn(), loadEncounter: vi.fn(), updateEncounter: vi.fn(), deleteEncounter: vi.fn(),
}));
vi.mock('../maps/mapsService.js', () => ({
    loadMaps: vi.fn(), loadMapData: vi.fn(), saveMapData: vi.fn(), deleteMap: vi.fn(),
}));
vi.mock('../ui/logService.js', () => ({
    addEntry: vi.fn(), getLog: vi.fn(),
}));

import { loadQuests, saveQuests, deleteQuest } from './questsService.js';
import { loadFactions, deleteFaction } from './factionsService.js';
import { loadNPCs, deleteNPC } from '../npcs/npcsService.js';
import { loadSettlements, deleteSettlement } from './settlementsService.js';
import { loadSessions, deleteSession } from './sessionsService.js';
import { loadEncounters, deleteEncounter } from '../encounters/encountersService.js';
import { loadMaps, deleteMap } from '../maps/mapsService.js';
import { loadDrafts, approveDraft, rejectDraft } from './draftActions.js';

beforeEach(() => vi.clearAllMocks());

describe('loadDrafts — all seven kinds, only draft:true rows, tolerant envelopes', () => {
    it('returns exactly the seven kind keys, each filtered to draft rows (wrapped or bare-array envelopes)', async () => {
        loadFactions.mockResolvedValue({ factions: [{ id: 'f1', name: 'Cult', draft: true }, { id: 'f2', name: 'Guild' }] });
        loadSettlements.mockResolvedValue({ settlements: [{ name: 'Mudport', draft: true }, { name: 'Aldermoor' }] });
        loadNPCs.mockResolvedValue({ npcs: [{ name: 'Oldhem', draft: true }] });
        loadQuests.mockResolvedValue([{ name: 'Q1', draft: true }, { name: 'Q2' }]); // unwrapped array
        loadEncounters.mockResolvedValue({ encounters: [{ name: 'E1', draft: true }] });
        loadSessions.mockResolvedValue({ sessions: [{ name: 'S4' }] });
        loadMaps.mockResolvedValue({ maps: [{ fileName: 'dungeon-x.json', slug: 'dungeon-x', draft: true }] });

        const drafts = await loadDrafts('C');
        expect(Object.keys(drafts).sort()).toEqual(
            ['encounters', 'factions', 'maps', 'npcs', 'quests', 'sessions', 'settlements']
        );
        expect(drafts.factions.map(f => f.name)).toEqual(['Cult']);
        expect(drafts.settlements.map(s => s.name)).toEqual(['Mudport']); // was unasserted before
        expect(drafts.npcs).toHaveLength(1);
        expect(drafts.quests.map(q => q.name)).toEqual(['Q1']);
        expect(drafts.encounters).toHaveLength(1);
        expect(drafts.sessions).toEqual([]); // non-draft rows filtered out
        expect(drafts.maps[0].slug).toBe('dungeon-x');
    });
});

describe('approveDraft — the whole-array quest lane (unique here; other kinds\' lanes are pinned in the siblings)', () => {
    it('uuid-array kind: re-reads the fresh list and clears the flag on the target row only', async () => {
        loadQuests.mockResolvedValue([
            { id: 'q1', name: 'Draft Quest', draft: true, updatedAt: 5 },
            { id: 'q2', name: 'Other Draft', draft: true, updatedAt: 6 },
        ]);
        await approveDraft('C', 'quests', { id: 'q1' });
        const saved = saveQuests.mock.calls[0][1];
        expect(saved.find(q => q.id === 'q1')).toEqual({ id: 'q1', name: 'Draft Quest', updatedAt: 5 }); // no draft residue
        expect(saved.find(q => q.id === 'q2').draft).toBe(true); // other drafts untouched
    });

    it('unknown kind fails loudly (never a silent no-op)', async () => {
        await expect(approveDraft('C', 'dragons', {})).rejects.toThrow(/Unknown draft kind/);
    });
});

describe('rejectDraft — normal delete lanes', () => {
    it('routes every kind to its delete lane with the right identity (id for uuid kinds, name/slug otherwise)', async () => {
        await rejectDraft('C', 'quests', { id: 'q1' });
        expect(deleteQuest).toHaveBeenCalledWith('C', 'q1');
        await rejectDraft('C', 'factions', { id: 'f1' });
        expect(deleteFaction).toHaveBeenCalledWith('C', 'f1');
        await rejectDraft('C', 'npcs', { name: 'Oldhem' });
        expect(deleteNPC).toHaveBeenCalledWith('C', 'Oldhem');
        await rejectDraft('C', 'settlements', { name: 'Mudport' });
        expect(deleteSettlement).toHaveBeenCalledWith('C', 'Mudport');
        await rejectDraft('C', 'sessions', { name: 'S4' });
        expect(deleteSession).toHaveBeenCalledWith('C', 'S4');
        await rejectDraft('C', 'encounters', { name: 'E1' });
        expect(deleteEncounter).toHaveBeenCalledWith('C', 'E1');
        await rejectDraft('C', 'maps', { fileName: 'dungeon-x.json', slug: 'dungeon-x' });
        expect(deleteMap).toHaveBeenCalledWith('C', 'dungeon-x');
    });

    it('maps reject falls back to the fileName stem when no slug is present', async () => {
        await rejectDraft('C', 'maps', { fileName: 'ruined-keep.json' });
        expect(deleteMap).toHaveBeenCalledWith('C', 'ruined-keep');
    });
});