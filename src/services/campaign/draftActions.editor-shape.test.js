// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Backlog 2026-12-02 run R: approveDraft used to strip ONLY `draft`, so whatever
// shape the AI authored went LIVE into the kind's editor — the settlements
// string-`notableNPCs`/`services` rows (resolved bug-settlements-editor-
// corrupts-string-{notableNPC,services}-rows twins) are the witness. The approve
// seam now converges editor-incompatible nested row shapes through the SAME
// normalizeNotableNpc/normalizeService functions the settlements service uses
// (never a divergent shape) and refuses anything unnormalizable with a plain-
// English error naming field and row, mirroring the nameLawRefusal belt.
// Same service-mock convention as draftActions.test.js — the settlementsService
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

import { loadQuests, saveQuests } from './questsService.js';
import { saveFactions, loadFactions } from './factionsService.js';
import { saveNPC } from '../npcs/npcsService.js';
import { saveSettlement } from './settlementsService.js';
import { saveSession } from './sessionsService.js';
import { loadEncounter, updateEncounter } from '../encounters/encountersService.js';
import { loadMapData, saveMapData } from '../maps/mapsService.js';
import { addEntry } from '../ui/logService.js';
import { approveDraft, draftRowShapeIssues } from './draftActions.js';

// Drift guard (backlog 2026-12-02 run V): the preview tooltip and the belt
// refusal read ONE producer — for every refused face, the belt message must
// be exactly `Not approved — <collector's first issue>. Reject…`. If either
// copy ever forks, this fails. Names are the safe ones the lane tests use,
// so the name-law belt never pre-empts the shape belt here.
const DRIFT_FACES = [
    ['settlements', { name: 'Brindleton', draft: true, notableNPCs: [{ role: 'Guard' }] }],
    ['npcs', { name: 'Maren Tidal-Voss', draft: true, actions: [{ name: 'Slam' }] }],
    ['sessions', { name: 'The Salt Line', draft: true, links: { npcs: [{ name: 'Marta' }] } }],
];
describe('preview collector vs approve belt — one message producer (drift guard)', () => {
    it.each(DRIFT_FACES)(
        'belt refusal message === "Not approved — " + draftRowShapeIssues[0] (one producer) (%s)',
        async (kind, row) => {
            const [firstIssue] = draftRowShapeIssues(kind, row);
            expect(firstIssue).toBeTruthy();
            await expect(approveDraft('C', kind, row)).rejects.toThrow(
                `Not approved — ${firstIssue}. Reject this draft and regenerate it with the AI designer instead.`
            );
        }
    );
});

beforeEach(() => vi.clearAllMocks());

describe('approveDraft — string settlement rows converge to the editor shape', () => {
    it('notableNPCs/service strings normalize to the object shape the seams produce', async () => {
        await approveDraft('C', 'settlements', {
            name: 'Brindleton',
            draft: true,
            notableNPCs: ['Olfa Mintwhisper', { name: 'Dell Iceblade', role: 'Smith' }],
            services: ['blacksmith', { type: 'inn', name: 'The Copper Kettle' }],
        });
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
        // The normalization ride the normal lane — the audit row still fires once.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('C', expect.objectContaining({
            type: 'ai_draft_approved',
        }));
    });

    it('the same convergence applies through the whole-array quest lane untouched (no-op kinds pass through)', async () => {
        loadFactions.mockResolvedValue({ factions: [{ id: 'f1', name: 'The Salt Pact', draft: true, influence: 4 }] });
        await approveDraft('C', 'factions', { id: 'f1', name: 'The Salt Pact', draft: true, influence: 4 });
        expect(saveFactions).toHaveBeenCalledWith('C', [{ id: 'f1', name: 'The Salt Pact', influence: 4 }]);
    });
});

describe('approveDraft — unnormalizable shapes are refused with nothing written', () => {
    const expectRefused = (promise, pattern) =>
        expect(promise).rejects.toThrow(pattern);

    it('settlement tie object missing its name: refusal names field + row, zero save, zero audit', async () => {
        await expectRefused(
            approveDraft('C', 'settlements', { name: 'Brindleton', draft: true, notableNPCs: [{ role: 'Guard' }] }),
            /Not approved — notableNPCs entry 1 of settlement draft “Brindleton” is missing "name"/
        );
        expect(saveSettlement).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('service object without a type and a wrong container type are refused too', async () => {
        await expectRefused(
            approveDraft('C', 'settlements', { name: 'Brindleton', draft: true, services: [{ name: 'Nameless' }] }),
            /services entry 1 of settlement draft “Brindleton” is missing "type"/
        );
        await expectRefused(
            approveDraft('C', 'settlements', { name: 'Brindleton', draft: true, services: 'blacksmith' }),
            /services of settlement draft “Brindleton” is not a list/
        );
        expect(saveSettlement).not.toHaveBeenCalled();
    });

    it('npc actions and string-list fields refuse item shapes the stat-block editor cannot bind', async () => {
        await expectRefused(
            approveDraft('C', 'npcs', { name: 'Maren Tidal-Voss', draft: true, actions: ['Sneaks about'] }),
            /actions entry 1 of npc draft “Maren Tidal-Voss” is not an object/
        );
        await expectRefused(
            approveDraft('C', 'npcs', { name: 'Maren Tidal-Voss', draft: true, actions: [{ name: 'Slam' }] }),
            /is missing "description"/
        );
        await expectRefused(
            approveDraft('C', 'npcs', { name: 'Maren Tidal-Voss', draft: true, conditionImmunities: [{ name: 'Frightened' }] }),
            /conditionImmunities entry 1 of npc draft “Maren Tidal-Voss” is not plain text/
        );
        expect(saveNPC).not.toHaveBeenCalled();
    });

    it('encounters check the FULL re-read document the lane writes', async () => {
        loadEncounter.mockResolvedValue({ name: 'Goblin Ambush', draft: true, selectedMonsters: ['goblin'] });
        await expectRefused(
            approveDraft('C', 'encounters', { name: 'Goblin Ambush', draft: true }),
            /selectedMonsters entry 1 of encounter draft “Goblin Ambush” is not an object/
        );
        expect(updateEncounter).not.toHaveBeenCalled();
    });

    it('session links objects of lists and contingencies refuse non-string entries', async () => {
        await expectRefused(
            approveDraft('C', 'sessions', { name: 'The Salt Line', draft: true, links: { npcs: [{ name: 'Marta' }] } }),
            /links\.npcs entry 1 of session draft “The Salt Line” is not plain text/
        );
        await expectRefused(
            approveDraft('C', 'sessions', { name: 'The Salt Line', draft: true, contingencies: [42] }),
            /contingencies entry 1 of session draft “The Salt Line” is not plain text/
        );
        expect(saveSession).not.toHaveBeenCalled();
    });
});

describe('approveDraft — well-shaped rows approve byte-identically', () => {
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
        expect(saved).toStrictEqual(expected);
        expect(Object.keys(saved)).toEqual(Object.keys(expected)); // same key order, no residue
        expect(addEntry).toHaveBeenCalledTimes(1); // audit lane unchanged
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

    it('absent and empty list fields are honest pass-throughs, and no-op kinds (quests, maps) stay untouched', async () => {
        loadQuests.mockResolvedValue([{ id: 'q1', name: 'The Salt Road Pact', draft: true, status: 'active' }]);
        await approveDraft('C', 'quests', { id: 'q1', name: 'The Salt Road Pact', draft: true, status: 'active' });
        expect(saveQuests).toHaveBeenCalledWith('C', [{ id: 'q1', name: 'The Salt Road Pact', status: 'active' }]);

        loadMapData.mockResolvedValue({ name: 'dungeon-x', gridSize: 30, pois: [{ name: 'Rift', gridX: 4, gridY: 9 }], draft: true });
        await approveDraft('C', 'maps', { slug: 'dungeon-x' });
        expect(saveMapData).toHaveBeenCalledWith('C', 'dungeon-x', {
            name: 'dungeon-x', gridSize: 30, pois: [{ name: 'Rift', gridX: 4, gridY: 9 }],
        });
    });
});
