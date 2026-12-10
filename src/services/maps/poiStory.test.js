// @maintained-by-ai
// poiStory read helpers (map-campaign-weave §1-3) — the binding-level test
// (hasAnyBinding) and the story index every weave surface renders from
// (buildPoiStory): resolution against the four board lanes, dangling-binding
// honesty (never ghosts), and the quest-pin feed. Pure functions.
import { hasAnyBinding, buildPoiStory } from './poiStory.js';

const LANES = {
    settlements: [
        { name: 'Ironhaven', size: 'town', playerDescription: 'Forge-light on the cliff.' },
        { name: 'Riverwood', size: 'village' },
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
    it('is false for null/undefined rows and for rows without binding fields', () => {
        expect(hasAnyBinding(null)).toBe(false);
        expect(hasAnyBinding(undefined)).toBe(false);
        expect(hasAnyBinding({ id: 'poi-1', type: 'camp', label: 'X' })).toBe(false);
    });

    it('is false for empty list shapes (the canonical unbound shape is ABSENCE — but an empty list reads as unbound too)', () => {
        expect(hasAnyBinding({ questIds: [], npcIds: [], factionTags: [] })).toBe(false);
    });

    it('is true for each binding field on its own', () => {
        expect(hasAnyBinding({ settlementId: 'Ironhaven' })).toBe(true);
        expect(hasAnyBinding({ questIds: ['q-1'] })).toBe(true);
        expect(hasAnyBinding({ npcIds: ['Marta'] })).toBe(true);
        expect(hasAnyBinding({ factionTags: ['f-1'] })).toBe(true);
    });

    it('tolerates malformed field values without throwing (render safety, not validation — the server owns shape)', () => {
        expect(hasAnyBinding({ questIds: 'not-an-array' })).toBe(false);
        expect(hasAnyBinding({ settlementId: '' })).toBe(false);
    });
});

describe('poiStory — buildPoiStory', () => {
    it('answers empty indices for no POIs / no lanes', () => {
        const story = buildPoiStory([], LANES);
        expect(story.boundPoiIds.size).toBe(0);
        expect(story.byPoi.size).toBe(0);
        expect(story.questPins).toEqual([]);
        const noLanes = buildPoiStory([{ id: 'p', settlementId: 'X' }], {});
        expect(noLanes.byPoi.get('p')).toEqual({ settlement: null, quests: [], npcs: [], factions: [] });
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

    it('resolves every binding field against its lane (settlement by NAME, npcs by NAME, quests/factions by id)', () => {
        const story = buildPoiStory([{
            id: 'p-1',
            settlementId: 'Ironhaven',
            questIds: ['q-1', 'q-2'],
            npcIds: ['Marta Copperkettle', 'Oldhem'],
            factionTags: ['f-1'],
        }], LANES);
        const resolved = story.byPoi.get('p-1');
        expect(resolved.settlement.name).toBe('Ironhaven');
        expect(resolved.quests.map(q => q.id)).toEqual(['q-1', 'q-2']);
        expect(resolved.npcs.map(n => n.name)).toEqual(['Marta Copperkettle', 'Oldhem']);
        expect(resolved.factions.map(f => f.id)).toEqual(['f-1']);
    });

    it('dangling bindings resolve to nothing (a deleted entity never renders a ghost)', () => {
        const story = buildPoiStory([{
            id: 'p-1',
            settlementId: 'Deleted Town',
            questIds: ['q-gone'],
            npcIds: ['Nobody'],
            factionTags: ['f-gone'],
        }], LANES);
        // The ROW is bound (the GM authored a link) — the card opens honest…
        expect(story.boundPoiIds.has('p-1')).toBe(true);
        // …with every section empty.
        expect(story.byPoi.get('p-1')).toEqual({ settlement: null, quests: [], npcs: [], factions: [] });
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
        // The pin carries the lane row itself (status rides through) + the POI row.
        expect(pins[0].quest).toBe(LANES.quests[0]);
        expect(pins[0].poi.id).toBe('p-1');
    });

    it('mixes resolved and dangling ids inside one list field (order preserved, misses dropped)', () => {
        const story = buildPoiStory([{ id: 'p-1', questIds: ['q-gone', 'q-1', 'q-2'] }], LANES);
        expect(story.byPoi.get('p-1').quests.map(q => q.id)).toEqual(['q-1', 'q-2']);
    });
});