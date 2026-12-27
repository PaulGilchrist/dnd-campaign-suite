// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:15:40
// The approve-time editor-shape belt (backlog 2026-12-02 run R): whatever
// shape the AI authored must either converge to the editor shape through the
// SAME normalizeNotableNpc/normalizeService seams the settlements service
// uses (never a divergent shape — the witness bugs were the settlements
// string-`notableNPCs`/`services` rows), or be refused with a plain-English
// message naming field and row, so the split-shape family dies at the gate
// instead of corrupting the editor later. This file pins the BELT
// (approveDraft) contract only: the preview collector and the belt read ONE
// message producer AND refuse with zero writes/zero audit (drift guard);
// string convergence; the re-read lanes policing the FULL document; canonical
// rows passing through byte-identically. Every per-kind issue FACE is pinned
// pure in draftActions.shape-issues.test.js, the name-law belt in
// draftActions.name-law.test.js, the audit rows in draftActions.audit.test.js
// and the lane/delete wiring in draftActions.test.js — no face is duplicated
// here. Same service-mock convention as those siblings: the settlementsService
// mock keeps the REAL shape seams so the belt under test is exercised, not a
// vi.fn() stand-in.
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

import { loadFactions, saveFactions } from './factionsService.js';
import { saveNPC } from '../npcs/npcsService.js';
import { saveSettlement } from './settlementsService.js';
import { saveSession } from './sessionsService.js';
import { loadEncounter, updateEncounter } from '../encounters/encountersService.js';
import { loadMapData, saveMapData } from '../maps/mapsService.js';
import { addEntry } from '../ui/logService.js';
import { approveDraft, draftRowShapeIssues } from './draftActions.js';

// resetAllMocks (the audit sibling's convention): clearAllMocks keeps
// implementations, so a mockResolvedValue set by one test would leak into the
// next. Every test that needs an implementation sets it in-test.
beforeEach(() => vi.resetAllMocks());

// Drift guard (backlog 2026-12-02 run V): the preview tooltip and the belt
// refusal read ONE producer — for every refused face, the belt message must be
// exactly `Not approved — <collector's first issue>. Reject…`, and the refusal
// must write NOTHING: no lane save, no audit row (the audit sibling delegates
// zero-audit-on-refusal here). If either copy ever forks, or a refusal leaks a
// write, this fails. Names are the safe ones the lane tests use, so the
// name-law belt never pre-empts the shape belt here.
const DRIFT_FACES = [
    { kind: 'settlements', row: { name: 'Brindleton', draft: true, notableNPCs: [{ role: 'Guard' }] }, lane: saveSettlement },
    { kind: 'npcs', row: { name: 'Maren Tidal-Voss', draft: true, actions: [{ name: 'Slam' }] }, lane: saveNPC },
    { kind: 'sessions', row: { name: 'The Salt Line', draft: true, links: { npcs: [{ name: 'Marta' }] } }, lane: saveSession },
];
describe('preview collector vs approve belt — one message producer, zero writes on refusal', () => {
    it.each(DRIFT_FACES)(
        '$kind: belt refusal === "Not approved — " + draftRowShapeIssues[0], and nothing is written',
        async ({ kind, row, lane }) => {
            const [firstIssue] = draftRowShapeIssues(kind, row);
            expect(firstIssue).toBeTruthy();
            await expect(approveDraft('C', kind, row)).rejects.toThrow(
                `Not approved — ${firstIssue}. Reject this draft and regenerate it with the AI designer instead.`
            );
            expect(lane).not.toHaveBeenCalled(); // refused before any lane write
            expect(addEntry).not.toHaveBeenCalled(); // no audit trace of a decision never made
        }
    );
});

describe('approveDraft — string settlement rows converge to the editor shape', () => {
    it('notableNPCs/service strings normalize to the object shape the seams produce', async () => {
        await approveDraft('C', 'settlements', {
            name: 'Brindleton',
            draft: true,
            notableNPCs: ['Olfa Mintwhisper', { name: 'Dell Iceblade', role: 'Smith' }],
            services: ['blacksmith', { type: 'inn', name: 'The Copper Kettle' }],
        });
        // Mixed string/object lists converge per item through the REAL
        // normalizeNotableNpc/normalizeService (the mock keeps them), never a
        // divergent shape — the exact corruption the 2026-12-02 bug fix killed.
        expect(saveSettlement).toHaveBeenCalledWith('C', {
            name: 'Brindleton',
            notableNPCs: [
                { name: 'Olfa Mintwhisper', role: '', description: '' },
                { name: 'Dell Iceblade', role: 'Smith' },
            ],
            services: [
                { type: 'blacksmith', name: '', description: '' },
                { type: 'inn', name: 'The Copper Kettle' },
            ],
        }, 'Brindleton');
    });
});

describe('approveDraft — re-read lanes police the FULL document, not the list summary', () => {
    it('encounters: a bad document re-read at approve time is refused with nothing written', async () => {
        // The list lane carries only a {name, draft} summary; the belt must
        // police the FULL document the lane actually writes.
        loadEncounter.mockResolvedValue({ name: 'Goblin Ambush', draft: true, selectedMonsters: ['goblin'] });
        await expect(approveDraft('C', 'encounters', { name: 'Goblin Ambush', draft: true }))
            .rejects.toThrow(/selectedMonsters entry 1 of encounter draft “Goblin Ambush” is not an object/);
        expect(updateEncounter).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('maps: approve re-reads the full document and strips only draft', async () => {
        loadMapData.mockResolvedValue({ name: 'dungeon-x', gridSize: 30, pois: [{ name: 'Rift', gridX: 4, gridY: 9 }], draft: true });
        await approveDraft('C', 'maps', { slug: 'dungeon-x' });
        expect(saveMapData).toHaveBeenCalledWith('C', 'dungeon-x', {
            name: 'dungeon-x', gridSize: 30, pois: [{ name: 'Rift', gridX: 4, gridY: 9 }],
        });
    });
});

describe('approveDraft — well-shaped rows approve byte-identically', () => {
    it('a no-op kind (factions) passes through the belt untouched on the whole-array lane', async () => {
        // The wrapped-envelope whole-array twin of the quests lane pinned in
        // draftActions.test.js; factions/quests/maps have EMPTY shape tables,
        // so the belt must strip only `draft` here.
        loadFactions.mockResolvedValue({ factions: [{ id: 'f1', name: 'The Salt Pact', draft: true, influence: 4 }] });
        await approveDraft('C', 'factions', { id: 'f1', name: 'The Salt Pact', draft: true, influence: 4 });
        expect(saveFactions).toHaveBeenCalledWith('C', [{ id: 'f1', name: 'The Salt Pact', influence: 4 }]);
    });

    it('canonical settlement rows pass through with ONLY draft stripped', async () => {
        const row = {
            name: 'Brindleton',
            size: 'town',
            draft: true,
            notableNPCs: [{ name: 'Olfa Mintwhisper', role: 'Mintmaster', description: 'Rival of the guild.' }],
            services: [{ type: 'tavern', name: 'The Drowned Gull', description: '' }],
            rumors: ['The lighthouse went dark twice this week.'],
        };
        await approveDraft('C', 'settlements', row);
        const saved = saveSettlement.mock.calls[0][1];
        const expected = { ...row };
        delete expected.draft;
        expect(saved).toStrictEqual(expected); // no convergence rewrite, no residue
    });

    it('canonical encounter and session rows still re-read/write the same bytes', async () => {
        loadEncounter.mockResolvedValue({
            name: 'Goblin Ambush', draft: true,
            selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }],
        });
        await approveDraft('C', 'encounters', { name: 'Goblin Ambush', draft: true });
        expect(updateEncounter).toHaveBeenCalledWith('C', 'Goblin Ambush', {
            name: 'Goblin Ambush',
            selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }],
        });

        // draftRowShapeIssues exposes only ISSUES, never the converged row —
        // this is the belt-level proof a canonical links object (the linkLists
        // branch) survives the belt byte-identical.
        await approveDraft('C', 'sessions', {
            name: 'The Salt Line', draft: true,
            links: { npcs: ['Marta'], quests: [] },
            contingencies: ['If the party splits, send the hawk.'],
        });
        expect(saveSession).toHaveBeenCalledWith('C', {
            name: 'The Salt Line',
            links: { npcs: ['Marta'], quests: [] },
            contingencies: ['If the party splits, send the hawk.'],
        }, 'The Salt Line');
    });
});
