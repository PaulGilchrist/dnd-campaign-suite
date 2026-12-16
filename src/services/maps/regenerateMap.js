// Regenerate-from-stamped-opts (VG backlog 2026-11-12): turns the `generationOpts`
// stamp (generator-opts-persistence improve) into a player-facing feature. The stamp
// carries every knob the create modal actually consumed, so the doc alone re-derives
// its own map: run the same CLIENT generator with the STAMPED opts verbatim and PUT
// the result back onto the same document. Under the render-only-when-stamped doctrine
// (owner-ratified 2026-11-23) the row's Regenerate control renders ONLY for docs that
// carry the stamp — docs without it (owner fixtures, hand-authored maps) never render
// the affordance and never reach this lane.
import { generateDungeon, generateAdjacentDungeon } from './dungeonGenerator.js';
import { generateHexTerrain } from './hexTerrainGenerator.js';
import {
    generateSettlementMapSync, primeSettlementShopNames, getCachedSettlementShopNames,
} from './settlementMapGenerator.js';
import * as mapsService from './mapsService.js';
import { addEntry } from '../ui/logService.js';

// One generator per stamped mode — the exact trio Generate{Dungeon,Terrain}Modal
// call, plus the settlement map generator (settlement-maps Phase 6). The
// stamped object is passed VERBATIM: each generator reads only the keys it knows
// and ignores the display-only stamp extras (mode, roomSize). The settlement
// entry reads the PRIMED shop-names cache — regenerateMapDocument primes it
// before the sync dispatch (the generator's own throw names the seam if a
// future lane forgets).
const GENERATORS = {
    adjacent: generateAdjacentDungeon,
    bsp: generateDungeon,
    terrain: generateHexTerrain,
    settlement: (opts) => generateSettlementMapSync({ ...opts, shopNames: getCachedSettlementShopNames() }),
};

// Layout fields each generator produces and a regenerate therefore REPLACES. Everything
// else in the document is identity (name, displayName, createdAt, description, players,
// generationOpts, seed — the slug stays because the PUT targets the same segment) or
// user/view state (zoom/pan/partyPosition/pois/revealed/…) and is never touched here.
// Note the dungeon twins RETURN `name`/`description`/`players:[]` too — deliberately
// absent from this list so a regenerated map keeps its authored label and blurb.
// `placedItems` is the ONE replaced field that carries authored data too (see
// mergeRegeneratedPlacedItems): it is merged by id, never swapped wholesale.
const LAYOUT_FIELDS_BY_MODE = {
    adjacent: ['gridSize', 'walls', 'placedItems', 'generationMode'],
    bsp: ['gridSize', 'walls', 'placedItems'],
    terrain: ['terrain', 'rivers'],
    // Settlement: roads + buildings ONLY — players[] and placedItems[] are the
    // GM's tokens riding the town (the generator authors no tokens), and
    // settlementId/feetPerCell/description are identity (the spread keeps them).
    settlement: ['roads', 'buildings'],
};

const MODE_LABELS = {
    adjacent: 'Room Adjacent',
    bsp: 'BSP Dungeon',
    terrain: 'Terrain',
    settlement: 'Settlement',
};

// Mode-specific display keys — exactly the knobs the create modal shows per mode
// (the Generate modal swaps its controls with the mode: BSP rides the density
// slider; adjacent swaps it for Rooms/Room size/Corridors/Layout; terrain offers
// none). The copy must name only knobs the stamped mode actually HAS: a stamp may
// still carry another mode's default (the 2026-11-24 QD fix stopped the adjacent
// assembly stamping the BSP density, but stamps written before it still do), and
// printing it would advertise a knob that never steered the map.
const MODE_DISPLAY_KEYS = {
    adjacent: ['roomSize', 'roomCount', 'roomBounds', 'corridorLength', 'layoutStyle'],
    bsp: ['density'],
    terrain: [],
    settlement: ['sizeClass'],
};

const titleCase = (value) => String(value).charAt(0).toUpperCase() + String(value).slice(1);

// One copy fragment per mode-specific key; returns null when the stamp omits the
// knob (undefined-vs-empty-string checks mirror the keys' own value domains).
const OPT_FRAGMENT_RENDERERS = {
    density: opts => opts.density !== undefined ? `Density: ${Math.round(opts.density * 100)}%` : null,
    roomSize: opts => opts.roomSize ? `Room size: ${titleCase(opts.roomSize)}` : null,
    roomCount: opts => opts.roomCount !== undefined ? `Rooms: ${opts.roomCount}` : null,
    roomBounds: opts => opts.minRoom !== undefined ? `Room bounds: ${opts.minRoom}-${opts.maxRoom}` : null,
    corridorLength: opts => opts.corridorLength ? `Corridors: ${titleCase(opts.corridorLength)}` : null,
    layoutStyle: opts => opts.layoutStyle ? `Layout: ${titleCase(opts.layoutStyle)}` : null,
    sizeClass: opts => opts.sizeClass ? `Size: ${titleCase(opts.sizeClass)}` : null,
};

// Read-only "Generated with: …" tooltip copy (criterion: mode, seed, gridSize plus the
// mode-specific keys of the stamp). Returns null for an absent stamp so the Regenerate
// confirm dialog can degrade its options line instead of showing an empty parenthesis.
export function describeGenerationOpts(generationOpts) {
    if (!generationOpts || !generationOpts.mode) return null;
    const opts = generationOpts;
    const parts = [
        `Mode: ${MODE_LABELS[opts.mode] || opts.mode}`,
        `Seed: ${opts.seed}`,
        `Grid size: ${opts.gridSize}`,
    ];
    for (const key of MODE_DISPLAY_KEYS[opts.mode] || []) {
        const fragment = OPT_FRAGMENT_RENDERERS[key](opts);
        if (fragment) parts.push(fragment);
    }
    return `Generated with: ${parts.join(' · ')}`;
}

// The Regenerate confirm copy promises "Names, description and tokens stay", and
// placedItems holds BOTH faces: generator-authored props (deterministic ids —
// torch-<room>-<x>-<y>, npc-<n>, door-<n>, …) AND GM tokens riding the same array
// (Quick-Spawn stamps quick-spawn-<slug>-<x>-<y>, hand-drops take utils.guid() ids —
// neither shape can collide with a generator id). So a regenerate replaces ONLY the
// generator-authored entries: each fresh item wins over a same-id current entry (a
// moved or deleted prop reverts — hand-edits to the generated layout are replaced)
// and every current entry whose id the generator never authored survives verbatim.
// Id-set preservation mirrors the token-art orphan-prune keep-set in
// server/routes/maps.js.
function mergeRegeneratedPlacedItems(currentItems, generatedItems) {
    const generatedIds = new Set((generatedItems || []).map(item => item.id));
    const preserved = (currentItems || []).filter(item => !generatedIds.has(item.id));
    return [...(generatedItems || []), ...preserved];
}

// Pure merge: fresh generator output over the CURRENT document, replacing only the
// stamped mode's layout fields. Throws on an unknown mode — a corrupt stamp must fail
// loudly rather than PUT a half-derived document.
export function buildRegeneratedDocument(doc, generationOpts) {
    const generator = GENERATORS[generationOpts?.mode];
    if (!generator) {
        throw new Error(`Cannot regenerate: unknown generation mode "${generationOpts?.mode}"`);
    }
    const generated = generator(generationOpts);
    const next = { ...doc };
    for (const field of LAYOUT_FIELDS_BY_MODE[generationOpts.mode]) {
        if (generated[field] === undefined) continue;
        next[field] = field === 'placedItems'
            ? mergeRegeneratedPlacedItems(doc.placedItems, generated.placedItems)
            : generated[field];
    }
    return next;
}

// Full lane: GET the doc → re-derive with its stamped opts → PUT back to the SAME doc
// (existing saveMapData whole-document lane) → exactly ONE campaign-log audit row naming
// the map (the ai_dress row precedent beside it; unregistered types render through the
// log's GenericEntry fallback via `description`). Any throw before the PUT writes
// nothing; a failed PUT logs nothing.
export async function regenerateMapDocument(campaignName, fileName, generationOpts) {
    const doc = await mapsService.loadMapData(campaignName, fileName);
    // The settlement generator's sync core reads the primed shop-names cache —
    // prime it before the dispatch (the async entry point of the generator
    // module owns the fetch + cache law).
    if (generationOpts?.mode === 'settlement') await primeSettlementShopNames();
    const updated = buildRegeneratedDocument(doc, generationOpts);
    await mapsService.saveMapData(campaignName, fileName, updated);
    const label = doc.displayName || doc.name || fileName.replace(/\.json$/, '');
    await addEntry(campaignName, {
        type: 'map_regenerated',
        description: `Map regenerated from recorded options: "${label}" (${MODE_LABELS[generationOpts.mode] || generationOpts.mode}, seed ${generationOpts.seed})`,
        map: label,
        mode: generationOpts.mode,
        seed: generationOpts.seed,
    });
    return updated;
}
