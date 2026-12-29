// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:24:51
// poiStory read helpers (map-campaign-weave §1-3) — the binding-level test
// (hasAnyBinding) and the story index every weave surface renders from
// (buildPoiStory → usePoiWeave → POIPopover/QuestPinLayer/trail): resolution
// against the board lanes (encounters joined in encounter-map-bindings
// Phase 2), dangling-binding honesty (never ghosts), and
// the quest-pin feed. Pure functions.
import { hasAnyBinding, buildPoiStory, rowWithBindings } from './poiStory.js';

const LANES = {
    settlements: [
        { name: 'Ironhaven', size: 'town', playerDescription: 'Forge-light on the cliff.' },
        { name: 'Riverwood', size: 'village' },
    ],
    dungeons: [
        { name: 'Undermountain', description: 'A vast dungeon complex', atmosphere: 'Damp stone' },
        { name: 'Webster\'s Cave', description: 'A simple cave' },
    ],
    encounters: [
        { name: 'Goblin Ambush', savedAt: '2026-12-27T00:00:00.000Z', effectiveXP: 300 },
        { name: 'Bridge Toll', savedAt: '2026-12-27T00:00:00.000Z', effectiveXP: 0 },
    ],
    npcs: [
        { name: 'Marta Copperkettle', attitude: 'positive', race: 'halfling', classRole: 'innkeeper' },
        { name: 'Oldhem', attitude: 'neutral' },
    ],
    quests: [
        { id: 'q-1', name: 'The Lost Artifact', status: 'active', description: 'Find it.', rewards: '500 gp' },
        { id: 'q-2', name: 'The Sunken Shrine', status: 'completed', description: 'Calm it.', rewards: '' },
    ],
    factions: [
        { id: 'f-1', name: 'The Iron Consortium', influence: 3 },
    ],
};

describe('poiStory — hasAnyBinding', () => {
    it('reads unbound for absence, empty lists, and malformed values (render safety — the server owns shape)', () => {
        // The canonical unbound shape is ABSENCE, but every degenerate shape reads unbound too.
        expect(hasAnyBinding(null)).toBe(false);
        expect(hasAnyBinding(undefined)).toBe(false);
        expect(hasAnyBinding({ id: 'poi-1', type: 'camp', label: 'X' })).toBe(false);
        expect(hasAnyBinding({ questIds: [], npcIds: [], factionTags: [] })).toBe(false);
        expect(hasAnyBinding({ questIds: 'not-an-array' })).toBe(false);
        expect(hasAnyBinding({ settlementId: '' })).toBe(false);
        expect(hasAnyBinding({ encounterId: '' })).toBe(false);
    });

    it('reads bound when any single binding field is present', () => {
        expect(hasAnyBinding({ settlementId: 'Ironhaven' })).toBe(true);
        expect(hasAnyBinding({ dungeonId: 'Undermountain' })).toBe(true);
        expect(hasAnyBinding({ encounterId: 'Goblin Ambush' })).toBe(true);
        expect(hasAnyBinding({ questIds: ['q-1'] })).toBe(true);
        expect(hasAnyBinding({ npcIds: ['Marta'] })).toBe(true);
        expect(hasAnyBinding({ factionTags: ['f-1'] })).toBe(true);
    });
});

describe('poiStory — buildPoiStory', () => {
    it('answers empty indices for missing POI input and for lanes-less campaigns', () => {
        const story = buildPoiStory(undefined, LANES);
        expect(story.boundPoiIds.size).toBe(0);
        expect(story.byPoi.size).toBe(0);
        expect(story.questPins).toEqual([]);
        const noLanes = buildPoiStory([{ id: 'p', settlementId: 'X' }], {});
        expect(noLanes.byPoi.get('p')).toEqual({ settlement: null, dungeon: null, encounter: null, quests: [], npcs: [], factions: [] });
    });

    it('skips unbound POIs entirely', () => {
        const story = buildPoiStory(
            [{ id: 'p-unbound', type: 'camp', label: 'Camp' }, { id: 'p-bound', settlementId: 'Ironhaven' }],
            LANES,
        );
        expect(story.boundPoiIds.has('p-unbound')).toBe(false);
        expect(story.boundPoiIds.has('p-bound')).toBe(true);
        expect(story.byPoi.has('p-unbound')).toBe(false);
    });

    it('resolves each binding field against its lane (settlements/dungeons/encounters/npcs by NAME, quests/factions by id) and drops dangling or malformed entries, order preserved', () => {
        const story = buildPoiStory([{
            id: 'p-1',
            settlementId: 'Ironhaven',
            dungeonId: 'Undermountain',
            encounterId: 'Goblin Ambush',
            questIds: [null, 'q-gone', '', 'q-2', 'q-1'],
            npcIds: ['Marta Copperkettle', 'Oldhem'],
            factionTags: ['f-1'],
        }], LANES);
        const resolved = story.byPoi.get('p-1');
        expect(resolved.settlement.name).toBe('Ironhaven');
        expect(resolved.dungeon.name).toBe('Undermountain');
        expect(resolved.encounter.name).toBe('Goblin Ambush');
        // Non-string/empty entries and dangling ids drop; binding order is kept (not sorted).
        expect(resolved.quests.map(q => q.id)).toEqual(['q-2', 'q-1']);
        expect(resolved.npcs.map(n => n.name)).toEqual(['Marta Copperkettle', 'Oldhem']);
        expect(resolved.factions.map(f => f.id)).toEqual(['f-1']);
    });

    it('dangling bindings resolve to nothing (a deleted entity never renders a ghost)', () => {
        const story = buildPoiStory([{
            id: 'p-1',
            settlementId: 'Deleted Town',
            dungeonId: 'Deleted Dungeon',
            encounterId: 'Deleted Ambush',
            questIds: ['q-gone'],
            npcIds: ['Nobody'],
            factionTags: ['f-gone'],
        }], LANES);
        // The ROW is bound (the GM authored a link) — the card opens honest…
        expect(story.boundPoiIds.has('p-1')).toBe(true);
        // …with every section empty (a dangling dungeonId/encounterId resolves to null too).
        expect(story.byPoi.get('p-1')).toEqual({ settlement: null, dungeon: null, encounter: null, quests: [], npcs: [], factions: [] });
        // …and no pins mint from dangling quest ids.
        expect(story.questPins).toEqual([]);
    });

    it('feeds quest pins for every RESOLVED quest bound to a POI — any status (the pin layer colors/fades)', () => {
        const story = buildPoiStory([
            { id: 'p-1', questIds: ['q-1'] },
            { id: 'p-2', questIds: ['q-2', 'q-1'] },
            { id: 'p-3' },
        ], LANES);
        const pins = story.questPins;
        expect(pins).toHaveLength(3);
        expect(pins.map(p => p.quest.id)).toEqual(['q-1', 'q-2', 'q-1']);
        expect(pins.map(p => p.poi.id)).toEqual(['p-1', 'p-2', 'p-2']);
        // QuestPinLayer colors active pins and fades settled ones by the quest's
        // status — the lane row (status included) rides through on every pin.
        expect(pins[0].quest.status).toBe('active');
        expect(pins[1].quest.status).toBe('completed');
    });
});

// The bind-editor apply merge (settlement-maps plan §4 item 5.4 generalizes
// it past POI rows): set-on-presence, DELETE-on-absence — the canonical
// unbound shape is key absence, so the stored row never carries a second
// "empty" shape. One merge, two boards (the POI menu + the building
// inspector) — these pins ARE the shared contract.
describe('poiStory — rowWithBindings', () => {
    const FULL_DRAFT = {
        settlementId: 'Ironhaven',
        dungeonId: 'Undermountain',
        encounterId: 'Goblin Ambush',
        questIds: ['q-1', 'q-2'],
        npcIds: ['Marta'],
        factionTags: ['f-1'],
    };

    it('writes every binding key the draft carries onto a COPY of the row', () => {
        const row = { id: 'b1', type: 'inn', name: 'Inn', linkedMap: null };
        const next = rowWithBindings(row, FULL_DRAFT);
        // The ONE exact-shape pin (these pins ARE the shared contract): every
        // draft key written onto the row, nothing else added or altered.
        expect(next).toStrictEqual({
            id: 'b1', type: 'inn', name: 'Inn', linkedMap: null,
            settlementId: 'Ironhaven', dungeonId: 'Undermountain', encounterId: 'Goblin Ambush',
            questIds: ['q-1', 'q-2'], npcIds: ['Marta'], factionTags: ['f-1'],
        });
        // The source row is untouched (the merge copies, never mutates)…
        expect(row).toStrictEqual({ id: 'b1', type: 'inn', name: 'Inn', linkedMap: null });
        // …and the list fields are fresh arrays (the draft's arrays are not
        // aliased into the document — deep-equality pins cannot catch aliasing).
        expect(next.questIds).not.toBe(FULL_DRAFT.questIds);
    });

    it('absence is the unbound shape — keys the draft leaves empty are DELETED even when the row carried them; a filled key overwrites', () => {
        const bound = {
            id: 'b1', name: 'Inn',
            settlementId: 'Old', dungeonId: 'Old Dungeon', encounterId: 'Old Ambush', questIds: ['q-9'], npcIds: ['Ghost'], factionTags: ['f-9'],
        };
        const next = rowWithBindings(bound, {
            settlementId: 'Phandalin', questIds: [], npcIds: [], factionTags: [],
        });
        // The ONE exact-shape pin: the filled draft key overwrites the row's old
        // value, and every key the draft leaves empty OR omits is DELETED (the
        // draft carries no dungeonId/encounterId, so the row's old links go
        // too) — the canonical unbound shape is absence, never a second "empty"
        // value. Non-binding fields ride through byte-identical. toStrictEqual
        // (not toEqual) so an undefined-valued residue would still fail the pin.
        expect(next).toStrictEqual({ id: 'b1', name: 'Inn', settlementId: 'Phandalin' });
    });
});
