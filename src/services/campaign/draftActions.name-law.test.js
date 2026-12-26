// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Regression (bug-designer-draft-accepts-kind-word-entity-name): Approve is the
// last gate before an AI draft becomes LIVE campaign data — the bug's live face
// was Approve persisting an NPC row literally named "npc". validateEntity blocks
// such rows before they draft (pinned in
// server/services/ai/authoring/entitySchemas.name-law.test.js) and the pure
// predicate in src/services/ai/entityNameLaw.test.js — this file pins the
// belt-and-braces refusal for LEGACY drafts already on disk: every kind's belt
// must be armed (a missing KIND_WORD_OF entry silently disables the belt), the
// maps belt polices displayName/slug beyond name, and a properly-named draft
// still approves through the normal save lane. No load-lane mocks: the belt
// refuses before any lane I/O, so a regressed belt fails loudly on the
// not-called save assertions. Same service-mock convention as
// draftActions.test.js.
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

import { saveQuests } from './questsService.js';
import { saveFactions } from './factionsService.js';
import { saveNPC } from '../npcs/npcsService.js';
import { saveSettlement } from './settlementsService.js';
import { saveSession } from './sessionsService.js';
import { updateEncounter } from '../encounters/encountersService.js';
import { loadMapData, saveMapData } from '../maps/mapsService.js';
import { addEntry } from '../ui/logService.js';
import { approveDraft } from './draftActions.js';

beforeEach(() => vi.clearAllMocks());

// One row per draft kind: the kind word the belt reasons about (the singular
// mapPlan for maps) and that kind's save lane. The npcs row IS the original
// bug witness (name "npc").
const KIND_LANES = [
    { kind: 'factions', kindWord: 'faction', lane: saveFactions },
    { kind: 'settlements', kindWord: 'settlement', lane: saveSettlement },
    { kind: 'npcs', kindWord: 'npc', lane: saveNPC },
    { kind: 'quests', kindWord: 'quest', lane: saveQuests },
    { kind: 'encounters', kindWord: 'encounter', lane: updateEncounter },
    { kind: 'sessions', kindWord: 'session', lane: saveSession },
    { kind: 'maps', kindWord: 'mapPlan', lane: saveMapData },
];

describe('approveDraft — the name law belt at the live gate', () => {
    it.each(KIND_LANES)(
        '$kind: a legacy draft named after its kind word is refused before any lane write',
        async ({ kind, kindWord, lane }) => {
            await expect(approveDraft('C', kind, { name: kindWord, draft: true }))
                .rejects.toThrow(new RegExp(
                    `^Not approved — name “${kindWord}” is a kind word.*Reject this draft`, 's'));
            expect(lane).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled(); // no audit trace of a decision never made
        }
    );

    it.each([
        {
            label: 'displayName',
            row: { slug: 'fungal-hollows', name: 'Fungal Hollows', displayName: 'Untitled', draft: true },
            pattern: /displayName “Untitled” is a placeholder/,
        },
        {
            label: 'slug',
            row: { slug: 'map_plan', name: 'Sunken Temple', displayName: 'Sunken Temple', draft: true },
            pattern: /slug “map_plan” is a kind word/,
        },
    ])(
        'maps: a law-breaking $label is refused even when the name is clean',
        async ({ row, pattern }) => {
            await expect(approveDraft('C', 'maps', row)).rejects.toThrow(pattern);
            expect(loadMapData).not.toHaveBeenCalled(); // refused before any disk read
            expect(saveMapData).not.toHaveBeenCalled();
        }
    );

    it('properly-named drafts approve exactly as before (the belt never false-positives)', async () => {
        await approveDraft('C', 'npcs', { name: 'Maren Tidal-Voss', draft: true, personality: 'Gruff' });
        expect(saveNPC).toHaveBeenCalledWith('C', { name: 'Maren Tidal-Voss', personality: 'Gruff' }, 'Maren Tidal-Voss');
    });
});
