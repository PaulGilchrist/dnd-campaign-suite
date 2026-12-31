// Command palette service (P4-01) — the source-building and search law,
// pinned. The GATING is the owner's ruling 2027-01-01: monsters and GM-owned
// entity lanes are GM-only (a player must never read monster details
// mid-combat); maps ride for everyone (player-visible view + player-readable
// GET); characters and spells ride for everyone. View filtering mirrors the
// sidebar's own visibility law (localhostOnly + arenaHidden).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    buildViewSources,
    buildCharacterSources,
    buildEntitySources,
    buildRuleSources,
    buildPaletteSources,
    searchPalette,
    loadPaletteData,
    PALETTE_GROUP_CAP,
    PALETTE_TOTAL_CAP,
} from './commandPalette.js';
import { NAV_ITEMS } from './sidebarNav.js';

// Lane services + dataLoader are mocked at the module boundary — these tests
// own the SERVICE logic (gating, ranking, caps), not the fetch lanes.
const lanes = {
    quests: [], npcs: [], factions: [], settlements: [], dungeons: [],
    encounters: [], maps: [], sessions: [],
};
vi.mock('../campaign/questsService.js', () => ({ loadQuests: vi.fn(async () => ({ quests: lanes.quests })) }));
vi.mock('../npcs/npcsService.js', () => ({ loadNPCs: vi.fn(async () => ({ npcs: lanes.npcs })) }));
vi.mock('../campaign/factionsService.js', () => ({ loadFactions: vi.fn(async () => ({ factions: lanes.factions })) }));
vi.mock('../campaign/settlementsService.js', () => ({ loadSettlements: vi.fn(async () => ({ settlements: lanes.settlements })) }));
vi.mock('../campaign/dungeonsService.js', () => ({ loadDungeons: vi.fn(async () => ({ dungeons: lanes.dungeons })) }));
vi.mock('../encounters/encountersService.js', () => ({ loadEncounters: vi.fn(async () => ({ encounters: lanes.encounters })) }));
vi.mock('../maps/mapsService.js', () => ({ loadMaps: vi.fn(async () => ({ maps: lanes.maps })) }));
vi.mock('../campaign/sessionsService.js', () => ({ loadSessions: vi.fn(async () => ({ sessions: lanes.sessions })) }));

const monsterLoader = vi.fn(async () => [{ name: 'Goblin' }, { name: 'Archmage' }]);
const spellLoader = vi.fn(async () => [
    { index: 'fireball', name: 'Fireball' },
    { index: 'cure-wounds', name: 'Cure Wounds' },
]);
vi.mock('./dataLoader.js', () => ({
    loadMonsters: (...args) => monsterLoader(...args),
    loadSpells: (...args) => spellLoader(...args),
}));

import { loadQuests } from '../campaign/questsService.js';
import { loadMaps } from '../maps/mapsService.js';

const gm = { isLocalhost: true, campaignType: 'standard' };
const player = { isLocalhost: false, campaignType: 'standard' };

beforeEach(() => {
    vi.clearAllMocks();
    lanes.quests = []; lanes.npcs = []; lanes.factions = []; lanes.settlements = [];
    lanes.dungeons = []; lanes.encounters = []; lanes.maps = []; lanes.sessions = [];
});

describe('buildViewSources', () => {
    it('GM sees every NAV view; the help/external openers are not views', () => {
        const sources = buildViewSources(gm);
        const navViews = NAV_ITEMS.filter(item => item.view).map(item => item.view);
        expect(sources.map(s => s.payload.view).sort()).toEqual([...navViews].sort());
        expect(sources.every(s => s.kind === 'view' && s.group === 'Views')).toBe(true);
        // The Story Atlas is deliberately absent (behind the GM-hub door,
        // not in NAV_ITEMS — the P3-01 ruling).
        expect(sources.some(s => s.payload.view === 'atlas')).toBe(false);
    });

    it('a player client never sees a GM-only view', () => {
        const sources = buildViewSources(player);
        const gmOnly = NAV_ITEMS.filter(item => item.view && item.localhostOnly).map(item => item.view);
        for (const view of gmOnly) {
            expect(sources.some(s => s.payload.view === view)).toBe(false);
        }
        // Player-visible views still ride.
        expect(sources.some(s => s.payload.view === 'campaignLog')).toBe(true);
        expect(sources.some(s => s.payload.view === 'questBoard')).toBe(true);
    });

    it('an arena campaign drops the arenaHidden views (the sidebar law)', () => {
        const sources = buildViewSources({ isLocalhost: true, campaignType: 'arena' });
        const arenaHidden = NAV_ITEMS.filter(item => item.view && item.arenaHidden).map(item => item.view);
        for (const view of arenaHidden) {
            expect(sources.some(s => s.payload.view === view)).toBe(false);
        }
        // The in-combat lookup (gmScreen) survives — it is NOT arenaHidden.
        expect(sources.some(s => s.payload.view === 'gmScreen')).toBe(true);
    });
});

describe('buildCharacterSources', () => {
    it('every roster character is a hit; a non-array roster contributes nothing', () => {
        const sources = buildCharacterSources([{ name: 'FeyRanger' }, { name: 'Aarakocra' }]);
        expect(sources).toHaveLength(2);
        expect(sources[0]).toMatchObject({ kind: 'character', label: 'FeyRanger', group: 'Characters' });
        expect(buildCharacterSources(null)).toEqual([]);
    });
});

describe('buildEntitySources', () => {
    it('GM: every named lane row is a hit opening its view-level door', () => {
        lanes.quests = [{ name: 'The Lost Artifact' }];
        lanes.npcs = [{ name: 'Marta Copperkettle' }];
        lanes.maps = [{ name: 'POI Showcase' }];
        const sources = buildEntitySources(lanes, gm);
        const quest = sources.find(s => s.label === 'The Lost Artifact');
        expect(quest).toMatchObject({ kind: 'entity', group: 'Quests', payload: { view: 'quests', lane: 'quests' } });
        expect(sources.find(s => s.label === 'POI Showcase').payload.view).toBe('mapsManager');
    });

    it('player: ONLY the maps lane rides (the owner gating law)', () => {
        lanes.maps = [{ name: 'POI Showcase' }];
        lanes.quests = [{ name: 'The Lost Artifact' }];
        lanes.npcs = [{ name: 'Marta Copperkettle' }];
        const sources = buildEntitySources(lanes, player);
        expect(sources.map(s => s.lane || s.payload.lane)).toEqual(['maps']);
        expect(sources.some(s => s.label === 'The Lost Artifact')).toBe(false);
    });

    it('a dead lane leg (null rows) contributes no hits; nameless rows are skipped', () => {
        const sources = buildEntitySources({ ...lanes, quests: null, npcs: [{ name: '' }, { name: '  ' }, {}] }, gm);
        expect(sources).toEqual([]);
    });
});

describe('buildRuleSources', () => {
    it('monsters are GM-ONLY (owner law 2027-01-01); spells ride for everyone', () => {
        const args = { monsters: [{ name: 'Goblin' }], spells: [{ index: 'fireball', name: 'Fireball' }] };
        const gmSources = buildRuleSources({ ...args, isLocalhost: true });
        expect(gmSources.some(s => s.kind === 'monster' && s.label === 'Goblin')).toBe(true);
        expect(gmSources.some(s => s.kind === 'spell' && s.label === 'Fireball')).toBe(true);
        const playerSources = buildRuleSources({ ...args, isLocalhost: false });
        expect(playerSources.some(s => s.kind === 'monster')).toBe(false);
        expect(playerSources.some(s => s.kind === 'spell' && s.label === 'Fireball')).toBe(true);
    });

    it('a dead rule leg (non-array) contributes no hits', () => {
        expect(buildRuleSources({ monsters: null, spells: null, isLocalhost: true })).toEqual([]);
    });
});

describe('searchPalette', () => {
    const sources = [
        { id: 'a', group: 'Views', label: 'Sessions', sublabel: '', kind: 'view' },
        { id: 'b', group: 'Spells', label: 'Fireball', sublabel: 'Spell', kind: 'spell' },
        { id: 'c', group: 'NPCs', label: 'Burning Bob', sublabel: 'fire rod vendor', kind: 'entity' },
        { id: 'd', group: 'Monsters', label: 'Campfire Story', sublabel: 'Monster', kind: 'monster' },
    ];

    it('empty query = the go-to digest (views + characters), never a roster slice', () => {
        const { items, totalMatches } = searchPalette(sources, '   ');
        expect(items.map(s => s.id)).toEqual(['a']);
        expect(totalMatches).toBe(1);
        // The digest is uncapped (it is bounded by the nav + roster, and a
        // capped digest would hide most views).
        const manyViews = Array.from({ length: 20 }, (_, i) => ({ id: `v${i}`, group: 'Views', label: `View ${i}`, sublabel: '', kind: 'view' }));
        expect(searchPalette(manyViews, '').items).toHaveLength(20);
    });

    it('ranking: label prefix beats label substring beats sublabel substring', () => {
        // 'fire' — Fireball is a PREFIX (rank 0), 'Campfire Story' a label
        // SUBSTRING (rank 1), Burning Bob only a SUBLABEL match (rank 2).
        const { items } = searchPalette(sources, 'fire');
        expect(items.map(s => s.id)).toEqual(['b', 'd', 'c']);
    });

    it('same-rank ties sort alphabetically by label', () => {
        // 'lam' is a SUBSTRING (not prefix) of both labels — a pure rank-1
        // tie, so the alphabetical tiebreak is the only ordering force.
        const tied = [
            { id: 'y', group: 'Spells', label: 'Flaming Sphere', sublabel: '', kind: 'spell' },
            { id: 'x', group: 'Spells', label: 'Flame Blade', sublabel: '', kind: 'spell' },
        ];
        const { items } = searchPalette(tied, 'lam');
        expect(items.map(s => s.id)).toEqual(['x', 'y']);
    });

    it('case-insensitive substring search', () => {
        const { items } = searchPalette(sources, 'FIRE');
        expect(items.map(s => s.id)).toContain('b');
        expect(items.map(s => s.id)).toContain('d');
    });

    it('sublabel matches ride (rank last)', () => {
        const { items } = searchPalette(sources, 'monster');
        expect(items.map(s => s.id)).toEqual(['d']);
    });

    it('the group cap keeps every kind represented; the total cap bounds the list', () => {
        const many = [];
        for (let i = 0; i < PALETTE_GROUP_CAP + 5; i += 1) many.push({ id: `s${i}`, group: 'Spells', label: `Spell ${i}`, sublabel: '', kind: 'spell' });
        const { items, totalMatches } = searchPalette(many, 'spell');
        expect(totalMatches).toBe(PALETTE_GROUP_CAP + 5);
        expect(items).toHaveLength(PALETTE_GROUP_CAP);
        expect(totalMatches > items.length).toBe(true); // the component says "keep typing"

        const big = [];
        // Ten groups of ten — the GROUP cap (8/group = 80) must NOT be what
        // bites first; the TOTAL cap (64) is the bound under test.
        for (let g = 0; g < 10; g += 1) {
            for (let i = 0; i < 10; i += 1) big.push({ id: `b${g}-${i}`, group: `G${g}`, label: `Hit ${g}-${i}`, sublabel: '', kind: 'spell' });
        }
        const capped = searchPalette(big, 'hit');
        expect(capped.items).toHaveLength(PALETTE_TOTAL_CAP);
    });

    it('no matches = empty items, zero total', () => {
        const { items, totalMatches } = searchPalette(sources, 'zzz-nothing');
        expect(items).toEqual([]);
        expect(totalMatches).toBe(0);
    });
});

describe('loadPaletteData', () => {
    it('GM: every lane + monsters + the resolved ruleset spells', async () => {
        const { laneRows, monsters, spells } = await loadPaletteData({ campaignName: 'test-campaign', ...gm, ruleset: '5e' });
        expect(Object.keys(laneRows).sort()).toEqual(['dungeons', 'encounters', 'factions', 'maps', 'npcs', 'quests', 'sessions', 'settlements']);
        expect(loadQuests).toHaveBeenCalledWith('test-campaign');
        expect(monsters).toHaveLength(2);
        // The dataLoader mock is a deferred wrapper (vi.mock hoisting law), so
        // the spy — not the imported wrapper — is the assertion target.
        expect(monsterLoader).toHaveBeenCalled();
        expect(spellLoader).toHaveBeenCalledWith('5e');
        expect(spells).toHaveLength(2);
    });

    it('player: ONLY the maps lane fires — never a GM-only GET, never loadMonsters', async () => {
        await loadPaletteData({ campaignName: 'test-campaign', ...player, ruleset: '2024' });
        expect(loadMaps).toHaveBeenCalledWith('test-campaign');
        expect(loadQuests).not.toHaveBeenCalled();
        expect(monsterLoader).not.toHaveBeenCalled();
        expect(spellLoader).toHaveBeenCalledWith('2024');
    });

    it('a rejected lane leg arrives as null (fail-soft), the others still load', async () => {
        loadQuests.mockRejectedValueOnce(new Error('boom'));
        lanes.maps = [{ name: 'POI Showcase' }];
        const { laneRows } = await loadPaletteData({ campaignName: 'test-campaign', ...gm, ruleset: '5e' });
        expect(laneRows.quests).toBeNull();
        expect(laneRows.maps).toHaveLength(1);
    });
});

describe('buildPaletteSources', () => {
    it('assembles in display order: Views, Characters, entity lanes, Monsters, Spells', () => {
        lanes.quests = [{ name: 'The Lost Artifact' }];
        const sources = buildPaletteSources({
            characters: [{ name: 'FeyRanger' }],
            laneRows: lanes,
            monsters: [{ name: 'Goblin' }],
            spells: [{ index: 'fireball', name: 'Fireball' }],
            ...gm,
        });
        const groups = [];
        for (const s of sources) if (!groups.includes(s.group)) groups.push(s.group);
        expect(groups[0]).toBe('Views');
        expect(groups[1]).toBe('Characters');
        expect(groups).toContain('Quests');
        expect(groups.at(-2)).toBe('Monsters');
        expect(groups.at(-1)).toBe('Spells');
    });
});