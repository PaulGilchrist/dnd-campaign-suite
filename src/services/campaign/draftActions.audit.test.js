// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Backlog 2026-11-13: approving/rejecting a draft used to ride the plain CRUD
// save/delete lane with NO campaign-log trace — another GM tab could not see
// that a live entity came from an approval. approveDraft/rejectDraft now each
// write exactly ONE thin audit row (type + description only, via the shared
// POST /log lane like the adventure_regenerated / ai_director_applied
// siblings) AFTER the normal lane succeeds; a log-write failure never masks
// the decision. Same service-mock convention as draftActions.test.js. The
// refusal faces live in the siblings — draftActions.name-law.test.js (name
// law) and draftActions.editor-shape.test.js (shape belt, zero-audit-on-
// refusal) — so this file pins only the audit contract itself.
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

import { saveNPC, deleteNPC } from '../npcs/npcsService.js';
import { addEntry } from '../ui/logService.js';
import { approveDraft, rejectDraft } from './draftActions.js';

// resetAllMocks (not the siblings' clearAllMocks): a mocked lane failure in
// one test must not leak its implementation into the next — clearAllMocks
// keeps implementations, which forced manual undo lines before.
beforeEach(() => vi.resetAllMocks());

describe('draft approve/reject audit rows — thin, action-specific, one per decision', () => {
    it.each([
        { action: 'approveDraft', decide: approveDraft, lane: saveNPC, type: 'ai_draft_approved', verb: 'Approved' },
        { action: 'rejectDraft', decide: rejectDraft, lane: deleteNPC, type: 'ai_draft_rejected', verb: 'Rejected' },
    ])('$action writes exactly one $type row naming kind + entity, on top of exactly one lane write', async ({ decide, lane, type, verb }) => {
        await decide('C', 'npcs', { name: 'Seren Vael', draft: true });
        expect(lane).toHaveBeenCalledTimes(1); // the audit is not a second entity write
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('C', {
            type,
            characterName: 'AI draft review',
            description: `${verb} AI draft: npc "Seren Vael"`,
        });
    });

    it('every kind names a human-facing singular (maps audit as "map", not the authoring kind word)', async () => {
        await rejectDraft('C', 'quests', { id: 'q-1', name: 'Tide-Born Whisper' });
        await rejectDraft('C', 'maps', { slug: 'dungeon-x', draft: true });
        expect(addEntry.mock.calls.map(([, e]) => e.description)).toEqual([
            'Rejected AI draft: quest "Tide-Born Whisper"',
            'Rejected AI draft: map "dungeon-x"',
        ]);
    });

    it('a failed lane writes NO audit row (nothing was approved/rejected)', async () => {
        saveNPC.mockRejectedValue(new Error('conflict'));
        await expect(approveDraft('C', 'npcs', { name: 'Seren Vael', draft: true })).rejects.toThrow('conflict');
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a log-write failure never masks the decision (the lane already succeeded)', async () => {
        addEntry.mockRejectedValueOnce(new Error('log lane down'));
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(approveDraft('C', 'npcs', { name: 'Seren Vael', draft: true })).resolves.toBeUndefined();
        expect(saveNPC).toHaveBeenCalledTimes(1);
        expect(err).toHaveBeenCalled();
        err.mockRestore();
    });
});