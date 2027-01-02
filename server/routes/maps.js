import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import lodash from 'lodash';
import { publish, activeMaps, characterChangeData, markDirty, warnIfNewTopLevelKey, spellOverlayData } from '../utils/changeData.js';
import asyncHandler from '../utils/asyncHandler.js';
import { campaignMapsDir, campaignImagesDir, normalizeMapFile } from '../utils/campaignPaths.js';
// Phase 6 flight: the token-altitude field law lives in ONE client module the
// server imports (the spell-overlay validator's src/models precedent) — the
// write seam refuses exactly what the client's getAltitudeFt reads.
import { isAltitudeLegal } from '../../src/services/maps/tokenAltitude.js';
import { addEntry as addLogEntry } from './log.js';
// Shared with the client hex editor (hex-map/hooks/useMapLoader.js seeds the
// same centre when a stored document carries no partyPosition) so the create
// stamp and the editor fallback can never drift (backlog JT 2026-11-11).
// DEFAULT_MI_PER_HEX is the shared create-lane scale stamp (2026-12-08
// miPerHex canonical-shape change) — the client's fresh-board default reads
// the same constant, so a created doc and its board can never disagree.
import { hexColsForSquare, DEFAULT_MI_PER_HEX } from '../../src/config/outdoorConfig.js';
// Directional map resize (plan .opencode/plans/map-resize.md): the pure module
// is the ONE authority for the grow/shrink transform — every validation
// (direction/mode enums, the hex even-amount lattice law, grid bounds, the
// atlas lock, the journey gate) plus the per-kind lane renumbering lives there.
// The route stays thin: load → resize → output guards → write → publish.
// resizeContentShift feeds the indoor spell-overlay shift (overlay rows are
// grid-addressed and must move with the board; the pure module cannot reach
// the overlay store, so the route recomputes the SAME delta through this seam).
import { resizeMapDocument, resizeContentShift } from '../../src/services/maps/mapResize.js';
// Settlement-map creation law (settlement-maps plan §2.2, owner rulings
// 2026-12-16): the server reads the SAME client config the create lane stamps
// from (the outdoorConfig import above is the precedent) — registry ids, the
// feetPerCell enum and the grid clamp can never drift between the two seams.
import {
  BUILDING_TYPE_IDS,
  FEET_PER_CELL_OPTIONS,
  DEFAULT_FEET_PER_CELL,
  SETTLEMENT_GRID_MIN,
  SETTLEMENT_GRID_MAX,
  DEFAULT_SETTLEMENT_GRID_SIZE,
  SETTLEMENT_MAX_BUILDING_CELLS,
  ROAD_WIDTHS,
  ROAD_SURFACES,
} from '../../src/config/settlementConfig.js';
// The overlap law's backstop reads the SAME client geometry the choke points
// enforce (the settlementConfig import above is the precedent) — occupancy
// rasterization can never drift between the write seam and the board.
import { occupiedCells } from '../../src/services/maps/settlementGeometry.js';
// Weather row law (improvement backlog 2027-01-01): the hex doc's `weather`
// field IS a row of this authoritative table — the write seam refuses exactly
// what the picker/roll write and every read face consumes (the tokenAltitude
// and settlementConfig imports above are the precedent: pure client modules
// the server may import — weatherService.js has no browser dependencies).
import { WEATHER_EFFECTS } from '../../src/services/campaign/weatherService.js';

const { isEqual } = lodash;

const router = express.Router();

// Helper to sanitize map names to filenames (mirrors src/services/maps/mapsService.js —
// identical bytes, pinned by maps-kebab-parity.test.js; strip trailing .json so
// 'Cave.json' saves as cave.json and stays reachable by the client's 'cave' key)
export const toKebabCase = (name) => name.toLowerCase().replace(/\.json$/i, '').replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
const sanitizeMapName = (name) => toKebabCase(name) + '.json';

// Clean automation/UX handle for a map file: fileName minus its .json extension
// (e.g. 'battle-arena.json' → 'battle-arena'). ALWAYS derived from fileName —
// never re-slugified from the display name — so slug and fileName can never
// drift, and every GET/PUT/DELETE/rename/activate lane resolves it via
// normalizeMapFile. Backs the `slug` field on list rows, create/rename
// responses and maps-list broadcasts.
const slugFromFileName = (fileName) => fileName.replace(/\.json$/i, '');

// Resolve a :mapname path segment to a fileName. Exact fileName/slug wins (the
// normalizeMapFile seam every lane already uses); a miss falls back to the
// sanitizeMapName of the segment so display names ('Battle Arena', with spaces
// or case) reach their kebab file. Collision-safe by construction: creation
// dedups on sanitizeMapName(name), so a display name can only kebab onto the
// very file it created.
function resolveMapFileName(mapsDir, mapname) {
  const exact = normalizeMapFile(mapname);
  if (fs.existsSync(path.join(mapsDir, exact))) return exact;
  const kebab = normalizeMapFile(sanitizeMapName(mapname));
  return fs.existsSync(path.join(mapsDir, kebab)) ? kebab : exact;
}

// Authority (mirrors quests.js / campaigns-admin.js and the npcs bestiary guard):
// map documents are GM-authored — network clients get a read-only view
// (AGENTS.md). Live-clobber, 2026-10-24: a LAN player tab auto-PUT its stale
// fully-revealed copy seconds after a GM fog reset, silently undoing it
// (bug-player-clients-clobber-fog-reset). The client gates the same rule
// (Map.jsx / useMapLoader isLocalhost) so honest read-only tabs never attempt
// these writes; this route guard is the server seam that makes it structural.
// Outdoor hex documents keep a NARROW all-tab write lane: their whole-document
// PUT is the party-travel persistence lane (hex useMapLoader writes the party
// marker / travel state / marching order / per-client view pan-zoom, and the
// travel lane rolls weather as it runs). Editor-scope deltas (terrain, rivers,
// roads, pois, placedEncounters, gridSize, draft) are GM-only even on outdoor
// docs — see outdoorEditorDelta below and bug-lan-player-terrain-paint-persists.
const isLocalhost = (req) => req.hostname === 'localhost' || req.hostname === '127.0.0.1';

// Audit seam for refused whole-doc map PUT writes (backlog 2026-12-05 run BA):
// mirrors the write_rejected pattern in campaigns-changedata.js — same addEntry
// log pipeline, same {origin, key, reason, description} shape — so a refused
// map save lands in the campaign log (visible via GET /log and the Log view's
// write-rejected Type filter) instead of leaving only a transient strip on the
// mounted tab. `audit` is the refusal's {campaign, mapName} target, `key`
// names the map lane, the description carries the map name beside the verbatim
// refusal copy. ONE canonical helper: every refusal branch stamps through
// here, once, at the refusal itself. Fire-safe by contract: an audit append
// must never change or delay the refusal response, so any failure is
// console.error'd, never thrown.
function auditWriteRejected({ campaign, mapName }, reason, origin = 'server-validator') {
  try {
    addLogEntry(campaign, {
      type: 'write_rejected',
      origin,
      key: `maps/${mapName}`,
      reason,
      description: `Server rejected map save to "${mapName}": ${reason}`,
    });
  } catch (e) {
    console.error(`[maps] write_rejected audit append failed for "${mapName}":`, e);
  }
}

function refuseUnlessGm(req, res) {
  if (isLocalhost(req)) return true;
  console.log(`[maps] BLOCKED non-localhost ${req.method} ${req.originalUrl} — GM-only`);
  res.status(403).json({ error: 'Access denied: GM-only feature' });
  return false;
}

// Editor-scope outdoor fields: content authored by the GM. A non-localhost
// PUT may change any OTHER field (partyPosition/travelState/marchingOrder/
// zoom/panX/panY/weather) but these must deep-match the stored document —
// an honest read-only tab always echoes them unchanged, so legitimate lanes
// pass untouched while a paint/POI/road/grid/scale edit gets the canonical
// GM-only 403. Missing stored doc = deny-safe: creation is a GM act (POST is
// gated). miPerHex rides this scope (2026-12-08 canonical-shape change): the
// board's scale is authored content, so a visitor echo carries it and a
// visitor MUTATION of it is refused exactly like a terrain paint.
// placedEncounters rides this scope the same way (hex-crawl-travel-rework
// R7): the ambush placements are GM-authored CONTENT — a visitor PUT that
// adds, mutates or removes any entry is refused exactly like a terrain
// paint, while the honest echo of the stored list carries through the
// party-travel lane untouched.
// POI story bindings (map-campaign-weave, owner ruling 2026-12-10) ride this
// scope DELIBERATELY with no guard change: the binding fields
// (settlementId/questIds/npcIds/factionTags) live INSIDE the `pois` rows, and
// the deep-match below compares whole rows — a visitor PUT carrying any
// binding delta (bind, unbind, or a crafted row) is refused exactly like a
// terrain paint. Bindings are GM-authored content; the player-facing
// popover/pins are read-only renders off the synced map doc + the open board
// lanes, never a write lane.
const outdoorEditorDelta = (storedData, body) => {
  if (!storedData) return true;
  const editorView = (doc) => ({
    terrain: doc.terrain ?? {},
    rivers: doc.rivers ?? [],
    roads: doc.roads ?? [],
    pois: doc.pois ?? [],
    placedEncounters: doc.placedEncounters ?? [],
    gridSize: doc.gridSize,
    miPerHex: doc.miPerHex,
    draft: doc.draft === true,
  });
  return !isEqual(editorView(storedData), editorView(body ?? {}));
};

function refuseOutdoorEditorWriteUnlessGm(req, res) {
  console.log(`[maps] BLOCKED non-localhost PUT ${req.originalUrl} — outdoor editor fields (terrain/rivers/roads/pois/placedEncounters/gridSize/miPerHex) are GM-only`);
  res.status(403).json({ error: 'Access denied: GM-only feature' });
}

// Settlement-map editor scope (settlement-maps plan §3.4, owner ruling 8
// 2026-12-16): the settlement whole-doc PUT mirrors the outdoor lane's shape —
// GM authors the CONTENT (roads, buildings, NPC tokens, board scale, grid,
// the settlement binding, draft) and every origin keeps a narrow players/view
// lane (players[] tokens, zoom/panX/panY). The server has no per-player
// identity (no auth anywhere in the app), so "each player moves only their own
// icon" is the client's convention; the trust model is the owner-ratified
// /spell-overlay shared-table precedent. A visitor PUT carrying ANY editor
// delta 403s exactly like an outdoor terrain paint.
const settlementEditorDelta = (storedData, body) => {
  if (!storedData) return true;
  const editorView = (doc) => ({
    roads: doc.roads ?? [],
    buildings: doc.buildings ?? [],
    placedItems: doc.placedItems ?? [],
    gridSize: doc.gridSize,
    feetPerCell: doc.feetPerCell,
    settlementId: doc.settlementId,
    draft: doc.draft === true,
  });
  return !isEqual(editorView(storedData), editorView(body ?? {}));
};

function refuseSettlementEditorWriteUnlessGm(req, res) {
  console.log(`[maps] BLOCKED non-localhost PUT ${req.originalUrl} — settlement editor fields (roads/buildings/placedItems/gridSize/feetPerCell/settlementId) are GM-only`);
  res.status(403).json({ error: 'Access denied: GM-only feature' });
}

// PUT authority decision in one seam (behavioral twin of the inline branch
// it was extracted from): indoor docs are wholly GM-only; outdoor docs keep
// the narrow all-tab party-travel lane and 403 only editor-scope deltas
// (see outdoorEditorDelta); settlement docs keep the narrow all-tab
// players[]/view lane and 403 only editor-scope deltas (see
// settlementEditorDelta). `kind` is the doc-kind enum from mapDocKind
// ('indoor' | 'outdoor' | 'settlement'). Returns true when the response was
// refused.
// Both 403 legs stamp one write_rejected audit row (gm-guard origin — an
// authority refusal) naming the map; the refusal only ever fires from the
// whole-doc PUT, so the row can never misattribute a read or a parse failure.
function refuseMapPutUnlessAuthorized(req, res, storedData, kind, audit) {
  if (kind === 'settlement') {
    if (isLocalhost(req) || !settlementEditorDelta(storedData, req.body)) return false;
    refuseSettlementEditorWriteUnlessGm(req, res);
    auditWriteRejected(
      audit,
      'Access denied: GM-only feature — settlement editor fields (roads/buildings/placedItems/gridSize/feetPerCell/settlementId) are GM-only',
      'gm-guard'
    );
    return true;
  }
  if (kind !== 'outdoor') {
    if (refuseUnlessGm(req, res)) return false;
    auditWriteRejected(audit, 'Access denied: GM-only feature', 'gm-guard');
    return true;
  }
  if (isLocalhost(req) || !outdoorEditorDelta(storedData, req.body)) return false;
  refuseOutdoorEditorWriteUnlessGm(req, res);
  auditWriteRejected(
    audit,
    'Access denied: GM-only feature — outdoor editor fields (terrain/rivers/roads/pois/placedEncounters/gridSize/miPerHex) are GM-only',
    'gm-guard'
  );
  return true;
}

// The doc-kind decision for the whole-doc PUT (the pre-settlement isOutdoor
// line, generalized): a readable stored type wins; a missing/unreadable file
// falls back to the claimed body type (deny-safe on unknown — an unknown or
// absent kind reads 'indoor', the wholly-GM lane).
const mapDocKind = (storedData, body) => {
  const claimed = storedData ? storedData.type : body?.type;
  if (claimed === 'outdoor') return 'outdoor';
  if (claimed === 'settlement') return 'settlement';
  return 'indoor';
};

// Kind-aware grid clamp (the one-shared-rule law per lane): settlement boards
// clamp 20..120, the legacy kinds keep 5..150.
const clampGridForKind = (kind) =>
  (kind === 'settlement' ? clampSettlementGridSize : clampGridSize);

// Shape refusal on the GM editor-scope outdoor PUT (mirrors the type-field 400
// and the gridSize clamp: validity, not authority). Indoor docs and non-GM
// tabs return early — the narrow visitor lane cannot change terrain at all
// (outdoorEditorDelta above answers any terrain delta with the GM-only 403),
// so its legitimate party-travel echo of an EXISTING stored doc must not gain
// a refusal the editor never asked for.
function refuseOutdoorTerrainBoundsUnlessGm(req, res, kind, doc, audit) {
  if (kind !== 'outdoor' || !isLocalhost(req)) return false;
  const error = outdoorTerrainBoundsError(doc);
  if (!error) return false;
  console.log(`[maps] BLOCKED PUT ${req.originalUrl} — ${error}`);
  auditWriteRejected(audit, error);
  res.status(400).json({ error });
  return true;
}

// Indoor walls gate for the whole-doc PUT — sibling of the terrain helper
// above, checked against the EFFECTIVE (post-clamp) grid. No origin condition
// is needed: the indoor whole-doc PUT is already GM-gated at the handler head
// (refuseUnlessGm), so there is no visitor echo lane here to protect. Outdoor
// docs skip the check — the hex builder never stores walls, and their
// party-travel echo lane must not gain a refusal the editor never asked for
// (the terrain doctrine). Settlement docs (settlement-maps plan §3.4) piggyback
// the SAME hygiene as a poison guard: they never carry walls, but a hand-
// crafted body could slip the key through the top-level union, and a malformed
// row must still 400 rather than persist.
function refuseIndoorWallsBounds(req, res, kind, doc, audit) {
  if (kind === 'outdoor') return false;
  const error = indoorWallsBoundsError(doc);
  if (!error) return false;
  console.log(`[maps] BLOCKED PUT ${req.originalUrl} — ${error}`);
  auditWriteRejected(audit, error);
  res.status(400).json({ error });
  return true;
}

// Settlement row gate against the POST-CLAMP document (settlement-maps plan
// §3.4 — the third leg of the bounds family): scale enums + cell-run roads +
// building rows, first offender wins, one 400, one audit row. The bounds arm
// sees the EFFECTIVE grid, so a shrink-clamped save can never persist rows
// outside the grid it stores. Outdoor/indoor docs skip it entirely (their rows
// rode the raw-body register at the handler head).
function refuseSettlementRowsBounds(req, res, kind, doc, audit) {
  if (kind !== 'settlement') return false;
  const error = settlementRowsShapeError(doc);
  if (!error) return false;
  console.log(`[maps] BLOCKED PUT ${req.originalUrl} — ${error}`);
  auditWriteRejected(audit, error);
  res.status(400).json({ error });
  return true;
}

// PUT-lane bounds gates in one seam — the indoor twin of the create lane's
// refuseCreateBoundsError fold (the handler's complexity-ceiling law): terrain
// (outdoor, GM-checked), walls (every non-outdoor kind) and settlement rows
// (settlement) refuse in sequence — same messages, same audit rows, same
// short-circuit (an earlier refusal never reaches the later gates).
function refusePutBoundsError(req, res, kind, doc, audit) {
  return refuseOutdoorTerrainBoundsUnlessGm(req, res, kind, doc, audit)
    || refuseIndoorWallsBounds(req, res, kind, doc, audit)
    || refuseSettlementRowsBounds(req, res, kind, doc, audit);
}

// Create-lane bounds gates in one seam — both builders take the authored
// field verbatim, so a malformed row was just as plantable through POST as
// through PUT: outdoor docs police terrain keys (QD backlog 2026-11-24),
// indoor docs police walls rows (bug-map-walls-unvalidated-nonstring-row-
// bricks-map-view). No origin condition — the whole POST lane is already
// GM-only (refuseUnlessGm at the head). A refusal writes no file.
function refuseCreateBoundsError(res, campaign, name, doc, isOutdoorCreate) {
  const error = isOutdoorCreate
    ? outdoorTerrainBoundsError(doc)
    : indoorWallsBoundsError(doc);
  if (!error) return false;
  console.log(`[maps] BLOCKED POST ${campaign} (create "${name}") — ${error}`);
  // Both callers (create + carve) validate the name before reaching here, so
  // the key is exactly the slug a success would have written.
  auditWriteRejected({ campaign, mapName: slugFromFileName(sanitizeMapName(name)) }, error);
  res.status(400).json({ error });
  return true;
}

// Audit target for a create/carve refusal raised BEFORE (or instead of) a
// usable map name: nothing was written, so the row names the REQUESTED map —
// the derived kebab handle when one exists (a dupe refusal lands beside the
// slug a success would write), the raw request text when kebabbing yields
// nothing ('!!!'), and an explicit '(unnamed)' marker for a missing name.
function refusalAuditTarget(campaign, name) {
  const text = typeof name === 'string' ? name.trim() : '';
  const kebab = toKebabCase(text);
  return { campaign, mapName: kebab !== '' ? kebab : (text !== '' ? text : '(unnamed)') };
}

// Walls hygiene at the PUT save seam (indoor lane only — outdoor docs keep
// their never-policed-for-walls doctrine), run BEFORE the bounds gate so a
// refusal names each offender once and never lists a row this pass already
// resolved: duplicate rows dedupe, and when THIS save shrinks (or clamps) the
// stored grid, rows the new grid cannot render prune the way revealed does.
// What still refuses afterwards is a row that was poison under the stored
// grid too (see dedupeWallsRows / pruneWallsToShrunkGrid).
function sanitizeIndoorWalls(isOutdoor, clampedDoc, storedData) {
  if (isOutdoor) return clampedDoc;
  return dedupeWallsRows(pruneWallsToShrunkGrid(clampedDoc, storedData?.gridSize));
}

// Mirror the authoritative active map into the '__map__' runtime key so range
// gates (rangeCheck.js) and every client see the same map the /maps list reports.
function stampActiveMapContext(campaign, mapKey) {
  if (!characterChangeData.has(campaign)) {
    characterChangeData.set(campaign, {});
  }
  const value = { activeMapName: mapKey };
  warnIfNewTopLevelKey(campaign, '__map__');
  characterChangeData.get(campaign).__map__ = value;
  markDirty(campaign);
  publish(`change-${campaign}-__map__`, value, campaign);
}

// Fold ONE map document into the LIST-ROW projection. Single source of truth:
// the GET list builder below AND the map-data PUT lane's delta-gated
// maps-list publish (the dungeonId link law) both ride it, so the row an
// adopting consumer merges from a frame can never drift from the row the list
// GET serves (the listFrameAdoption contract: the frame's row IS the kind's
// list-GET projection). mapContent null/unreadable → the honest defaults the
// list builder has always served for corrupt files (type indoor, display name
// = file stem) — every fold arm is presence-strict and runs only on a parsed
// object.
//
// Row content (the folds' rationale, moved here with the code):
//   • description rides the row so the manager list can surface read-only
//     descriptions (row hover tooltip) without a per-row document fetch
//     (backlog 2026-10-26).
//   • generationOpts (the ≤10-key stamp) rides the envelope so the row's
//     Regenerate face is known at list-render time — no per-row whole-doc GET
//     (the old lazy stamp-probe fetched 1800-cell terrain docs just for a
//     tooltip, once per row per mount — VX backlog 2026-11-12). Large doc
//     fields (walls/placedItems/terrain/rivers) stay in the per-slug GET
//     lane. Hand-authored maps (never generated) honestly omit the key.
//   • settlementId (the settlement 1:1 link, settlement-maps plan §3.4) and
//     dungeonId (the indoor→dungeon link, N maps → 1 dungeon, dungeons-lane
//     plan Phase 1) ride the row the same way: the Settlements/Dungeons
//     planners resolve their map lookups from the list alone, no per-row
//     whole-doc GET. Non-string/blank values and every wrong-kind doc omit
//     the keys (undefined drops from the JSON).
export function mapListRow(fileName, mapContent, isActive) {
  let mapType = 'indoor';
  let displayName = fileName.replace(/\.json$/, '');
  let description = '';
  let isDraftMap = false;
  let generationOpts;
  let settlementId;
  let dungeonId;
  if (mapContent && typeof mapContent === 'object') {
    mapType = mapContent.type || 'indoor';
    if (mapContent.displayName) displayName = mapContent.displayName;
    description = mapContent.description || '';
    isDraftMap = mapContent.draft === true;
    if (mapContent.generationOpts && typeof mapContent.generationOpts === 'object') {
      generationOpts = mapContent.generationOpts;
    }
    if (typeof mapContent.settlementId === 'string' && mapContent.settlementId !== '') {
      settlementId = mapContent.settlementId;
    }
    if (typeof mapContent.dungeonId === 'string' && mapContent.dungeonId !== '') {
      dungeonId = mapContent.dungeonId;
    }
  }
  return {
    name: displayName,
    fileName,
    slug: slugFromFileName(fileName),
    type: mapType,
    description,
    settlementId,
    dungeonId,
    draft: isDraftMap || undefined,
    generationOpts,
    isActive,
  };
}

// GET /api/campaigns/:campaign/maps - List all maps with active status
router.get('/api/campaigns/:campaign/maps', asyncHandler((req, res) => {
  const { campaign } = req.params;
  const mapsDir = campaignMapsDir(campaign);

  if (!fs.existsSync(mapsDir)) {
    return res.json({ maps: [] });
  }

  const items = fs.readdirSync(mapsDir, { withFileTypes: true });
  const mapFiles = items
    .filter(item => item.isFile() && item.name.endsWith('.json'))
    .map(item => item.name)
    .sort();

  const activeMap = activeMaps.get(campaign) || null;

  const maps = mapFiles.map(f => {
    let mapContent = null;
    try {
      mapContent = JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf-8'));
    } catch (_e) { /* ignore — an unreadable doc keeps the default row shape */ }
    // Draft invisibility (campaign-authoring plan Phase 3): an AI-drafted map
    // never appears in a non-GM listing.
    if (mapContent?.draft === true && !isLocalhost(req)) return null;

    return mapListRow(f, mapContent, slugFromFileName(f) === activeMap);
  }).filter(Boolean);

  res.json({ maps });
}));

const DEFAULT_GRID_SIZE = 20;
// Owner ruling 2026-12-08 (hex-offset-rectangular-map.md): the grid ceiling rose
// 5..100 → 5..150 — 140×140 was called "very safe", 150×150 "probably safe enough".
// On the square law the ceiling board is 150 rows × 130 cols = 19,500 hexes, inside
// the proven 20,000-hex client envelope.
const clampGridSize = (gridSize) => Math.max(5, Math.min(150, gridSize ?? DEFAULT_GRID_SIZE));

// Settlement grid clamp (settlement-maps plan §2.2, owner ruling 2026-12-16):
// square boards 20..120 cells — at the default 10 ft that is a 200 ft hamlet
// core up to a 1,200 ft city core. Same helper shape as clampGridSize (the
// one shared rule per lane, create AND PUT).
const clampSettlementGridSize = (gridSize) =>
  Math.max(SETTLEMENT_GRID_MIN, Math.min(SETTLEMENT_GRID_MAX, gridSize ?? DEFAULT_SETTLEMENT_GRID_SIZE));

// revealed[] entries are "gx,gy" strings (see useFogOfWar / mergeNewlyRevealed).
// Cells outside the current grid can never be rendered or matched by fog math
// (fog iterates 0..gridSize-1), but they balloon the document when gridSize is
// shrunk — every save/SSE payload
// then ships the stale tail (31,200-entry case, 2026-10-13). Prune at this
// single server seam so disk writes, broadcasts and every client load
// (mapsService.loadMapData → GET) only ever carry in-bounds cells.
// Returns the SAME object untouched when nothing needs pruning (clean maps
// churn nothing), or a new object with a compacted revealed array.
export function pruneRevealedToGrid(mapData) {
  if (!mapData || !Array.isArray(mapData.revealed) || mapData.revealed.length === 0) {
    return mapData;
  }
  const gridSize = mapData.gridSize;
  if (!Number.isInteger(gridSize) || gridSize <= 0) {
    // No trustworthy grid bounds — leave exploration memory untouched.
    return mapData;
  }
  const inBounds = (key) => {
    const parts = String(key).split(',');
    if (parts.length !== 2) return false;
    const gx = Number(parts[0]);
    const gy = Number(parts[1]);
    return Number.isInteger(gx) && Number.isInteger(gy) &&
      gx >= 0 && gx < gridSize && gy >= 0 && gy < gridSize;
  };
  const kept = mapData.revealed.filter(inBounds);
  if (kept.length === mapData.revealed.length) return mapData;
  console.log(`[maps] pruned ${mapData.revealed.length - kept.length} out-of-bounds revealed cells (gridSize=${gridSize})`);
  return { ...mapData, revealed: kept };
}

// Positional autosaves (useMapLoader / hex travel lane / teleportService) echo
// the whole document back through the general PUT — if their `name` copy
// drifted to the kebab slug or a hostile body re-labelled the map, the write
// silently renamed it in the Maps list (live-hit 2026-10-25 pm during harness
// restore). Renames legitimately belong to the /rename route; here, when the
// target file already exists, the stored document's authored `name` /
// `displayName` win over the body. Stored field missing/null/blank → the body
// value is kept (nothing authoritative on disk to protect — every stored doc
// carries both keys since the 2026-11-16 one-time name stamp, so this arm
// only fires on hand-edited docs). Unreadable stored bytes fail open to the
// body. New-file create-via-PUT (the
// auto-encounter spawn lane in useEncounterGeneration.js authors readable
// names in the body) is untouched — body verbatim, as today.
// Returns the SAME object when nothing is overridden.
export function preserveAuthoredNames(storedData, incomingData) {
  if (!storedData || typeof storedData !== 'object') return incomingData;
  const storedDisplayName = typeof storedData.displayName === 'string' && storedData.displayName.trim() !== ''
    ? storedData.displayName
    : null;
  const storedName = typeof storedData.name === 'string' && storedData.name.trim() !== ''
    ? storedData.name
    : null;
  if (!storedDisplayName && !storedName) return incomingData;
  const displayName = storedDisplayName || incomingData.displayName;
  const name = storedName || incomingData.name;
  if (displayName === incomingData.displayName && name === incomingData.name) return incomingData;
  console.log(`[maps] preserved authored map names on PUT (body had name=${JSON.stringify(incomingData.name)}, displayName=${JSON.stringify(incomingData.displayName)})`);
  return { ...incomingData, displayName, name };
}

// Read the stored map document for the name guard; null when absent/unreadable.
function readStoredMapDocument(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (_e) {
    return null;
  }
}

// players-clobber guard (backlog 2026-10-27-M): the general map PUT is a
// full-object replace, so a body that omits `players` (or carries a non-array)
// silently erased every PC token from an INDOOR map document — the exact
// self-destruct lane the run-M ErrorBoundary rig used (live-hit: GET full
// object → strip players → PUT → reopen crashes the editor). A stored outdoor
// document never carries a players array, so the Array.isArray(stored) test
// keeps the hex travelState lane byte-identical without a type check. Create-
// via-PUT (no stored doc) and stored docs that never carry players (outdoor
// hex maps) stay untouched — this rejects only an ERASE, never over-validates.
// Since the 2026-11-21 merge it feeds the `players` arm of
// wholeMapErasureError (one refusal listing every missing field) instead of
// its own short-circuiting route branch.
export function erasesStoredPlayers(storedData, incomingData) {
  return !!storedData
    && Array.isArray(storedData.players)
    && !Array.isArray(incomingData?.players);
}

// Generalized whole-map erasure guard (backlog 2026-11-12 WY): the players
// guard above pinned the pattern, but the same REPLACE flatten silently
// dropped EVERY other missing field — live-observed: an outdoor doc PUT
// without `type` lost it, and the LIST builder's `type || 'indoor'` fallback
// then re-routed the hex board into the WRONG editor. Per-type required-key
// sets extend the same seam with the same asymmetry: a key the stored doc HAS
// but the body OMITS 400s (zero write); a key present with an explicit null
// passes (intentional clear), and a stored doc lacking the key (or an absent
// doc — create-via-PUT) is never policed. The sets stay deliberately minimal
// — every listed key is carried by EVERY legitimate save envelope (hex
// buildHexEnvelope, indoor buildSavePayload's whole-doc spread, encounter/
// staging/seed bodies), while fields some builders legitimately omit (indoor
// items/paintCells/fog, outdoor roads/marchingOrder/weather/travelState,
// view-only zoom/pan) stay unguarded so the guard can never fire on an
// honest app save. `players` rides the indoor set with its OWN array-shape
// test (see the special arm in wholeMapErasureError) so one refusal names it
// alongside every other omitted field instead of short-circuiting the list.
// miPerHex joined the outdoor set with the PP4 follow-on (2026-12-15): the
// create builder stamps it on every ordinary outdoor create and EVERY legitimate
// save envelope carries it (hex buildHexEnvelope, whole-doc echoes of the stored
// doc, the seeded lane's body) — so an omission is always a flatten, and the
// guard must name it instead of letting the REPLACE silently drop the legend's
// scale stamp (the seeded lane's hand-built body was the one face that did).
const ERASURE_GUARD_FIELDS = {
  outdoor: ['type', 'gridSize', 'hexCols', 'miPerHex', 'terrain', 'pois'],
  indoor: ['type', 'gridSize', 'players', 'walls', 'placedItems'],
  // Settlement docs (settlement-maps plan §3.4): the board scale, the painted
  // roads, the building rows and BOTH token lanes are carried by EVERY
  // legitimate save envelope (the settlement loader's whole-doc spread), so an
  // omission is always a flatten. `players` keeps its own array-shape arm.
  settlement: ['type', 'gridSize', 'feetPerCell', 'players', 'roads', 'buildings', 'placedItems'],
};

// Plain-English consequence per guarded field (the "every player token would
// be erased" register — name the field, name what its loss destroys).
const ERASURE_HARM = {
  players: 'every player token would be erased from the map',
  type: 'the map would be reclassified and reopen in the wrong editor',
  gridSize: 'its grid dimensions would be lost',
  hexCols: 'the board column count would be lost and the rectangle could not render at its true width',
  miPerHex: 'the board scale would be lost and the legend could not state how many miles one hex spans',
  feetPerCell: 'the board scale would be lost and no distance could convert to feet',
  walls: 'every wall would be erased from the map',
  placedItems: 'every placed item would be erased from the map',
  terrain: 'the entire terrain layout would be erased from the map',
  pois: 'every point of interest would be erased from the map',
  roads: 'every road would be erased from the map',
  buildings: 'every building would be erased from the map',
};

const quoteFields = (fields) => {
  const quoted = fields.map((field) => `"${field}"`);
  return quoted.length === 1
    ? quoted[0]
    : `${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]}`;
};

// Returns the plain-English 400 message naming EVERY required field the body
// omits while the stored document has it, or null when the body is safe —
// the full list rides one refusal so a client fixing its body learns the
// whole required-key set in a single round-trip. Explicit null passes
// (clear), explicit undefined… cannot arrive over JSON, so key-presence is
// the whole test — same omission-vs-null asymmetry throughout, EXCEPT the
// `players` arm: it keeps the players-clobber guard's array-shape semantics
// verbatim (a stored players array demands an ARRAY back — omission or a
// non-array value like null both refuse, so an explicit null is NOT the
// sanctioned clear for tokens). `kind` selects the guard set ('outdoor' |
// 'settlement' | anything else → the indoor set — the pre-settlement boolean
// law, restated as the doc-kind enum; settlement-maps plan §3.4).
export function wholeMapErasureError(storedData, incomingData, kind) {
  if (!storedData) return null;
  const missing = (ERASURE_GUARD_FIELDS[kind] ?? ERASURE_GUARD_FIELDS.indoor)
    .filter((field) => (field === 'players'
      ? erasesStoredPlayers(storedData, incomingData)
      : storedData[field] !== undefined && incomingData?.[field] === undefined));
  if (missing.length === 0) return null;
  const harms = missing.map((field) => ERASURE_HARM[field]).join('; ');
  const single = missing.length === 1;
  return 'Map save rejected: a whole-map save must include the '
    + `${quoteFields(missing)} ${single ? 'field' : 'fields'} — `
    + `${single ? 'without it' : 'without them'} ${harms}.`;
}

// Canonical whole-doc shape (owner ruling 2026-11-30): the ONE top-level key
// set a map document may carry. The general PUT rejects any key outside it
// with a 400 naming every offender (wholeMapUnknownFieldError) — a tolerated
// second input form is exactly what the no-legacy doctrine forbids. The view
// law is FLAT: zoom/panX/panY live at the TOP LEVEL (the create builders
// stamp them; hex useMapLoader/hexViewMath persist them), so a nested
// `view:{zoom,panX,panY}` object — which the loader silently ignored while
// the 200 claimed success — is the foot-gun this guard exists to name.
// Key provenance (inventoried live 2026-11-30 against the create builders,
// every client PUT producer and the stored docs under public/campaigns/** —
// the indoor editor echoes the WHOLE GET doc back, so every key disk can
// hand out must be listed or honest saves would 400):
//   • shared identity/meta: displayName, name, type, gridSize, description,
//     seed, generationOpts, generationMode, draft, revealed (fog-of-war
//     cells the save seam prunes) + the flat view trio zoom/panX/panY;
//   • indoor (buildIndoorMapData + editor spread): walls, placedItems,
//     paintCells, items, players, fog, parentHex, parentTerrain, bgFill,
//     floorStyle (the GM-authored floor material, map-visual-polish Phase 3
//     item 15 — absent means the theme face, config/floorStyles.js guards the
//     set), wallStyle (the GM-authored wall RENDERING style, owner
//     2026-12-26 — absent/'built' means the straight masonry rects,
//     'cavern' the rocky face, config/wallStyles.js guards the set; walls
//     themselves stay cell keys either way), and rooms — the dungeon layout room list legacy stored docs carry and
//     the whole-doc spread echoes (no current consumer strips it, so a
//     GET→PUT round-trip must not 400 on it) + the two veil-toggle document
//     flags lighting / lastKnownMode (Map.jsx toolbar presses spread them
//     into mapData so they ride the autosave PUT by design — a GM-authored
//     boolean, absent-means-OFF);
//   • outdoor/hex (buildHexEnvelope + travel lane): terrain, pois, rivers,
//     roads, placedEncounters (the GM's authored ambush placements —
//     [{ id, encounterId, col, row, repeat, consumed? }], hex-crawl-travel-
//     rework R7; GM-only editor scope, placedEncountersShapeError on the
//     rows), marchingOrder, partyPosition, weather, travelState (which also
//     carries the PERSISTENT journey trail — visitedHexes/visitedPois,
//     map-campaign-weave: trip-scoped keys shed on arrival, the trail does
//     not), hexCols (the offset board's OWN column count — square-law docs
//     and the 2:1 Faerûn overview coexist, so it is stored, never derived
//     from gridSize), miPerHex (the board's OWN miles-per-hex scale — create/
//     carve stamp it, the overview master carries 24, so it is stored, never
//     derived) + the mount-fit stamp fitVersion (hexViewMath.js). POI story
//     bindings (settlementId/questIds/npcIds/factionTags) ride INSIDE the
//     pois rows — no top-level key of their own (map-campaign-weave).
//   • settlement (buildSettlementMapData, settlement-maps plan §2.1):
//     buildings (the GM-authored building rows — the settlement board's POI
//     lane; story bindings ride INSIDE the rows like the outdoor pois),
//     feetPerCell (the board's OWN feet-per-cell scale — the miPerHex
//     precedent, stored per-doc, GM-picked at creation) + settlementId (the
//     OPTIONAL 1:1 link to a settlements-lane row — key ABSENCE is the
//     canonical unbound shape). `roads` is shared with the outdoor key set
//     above but carries the settlement cell-run shape ({cells, width,
//     surface}), guarded by settlementRoadsShapeError on settlement docs.
//   • worldAtlas (plan map-resize.md): the atlas-derivation stamp — the carve
//     lane, the world-map refresh lane and the campaign seed hook all stamp
//     `worldAtlas: <atlas id>` on the documents they publish from the shared
//     Faerûn atlas. Its presence is the resize lane's lock: a carved section /
//     published overview sits edge-to-edge on atlas sections this campaign does
//     not hold, so growing or shrinking it would invent geography the atlas
//     does not contain. Ordinary maps never carry the key (key ABSENCE is the
//     canonical uncarved shape).
export const MAP_DOC_TOP_LEVEL_KEYS = Object.freeze(new Set([
  'displayName', 'name', 'type', 'gridSize', 'description', 'seed',
  'generationOpts', 'generationMode', 'draft', 'revealed',
  'zoom', 'panX', 'panY',
  'walls', 'placedItems', 'paintCells', 'items', 'players', 'fog',
  'parentHex', 'parentTerrain', 'sceneKind', 'sceneArt', 'bgFill', 'rooms', 'floorStyle', 'wallStyle',
  'lighting', 'lastKnownMode',
  'terrain', 'pois', 'rivers', 'roads', 'placedEncounters',
  'marchingOrder', 'partyPosition',
  'weather', 'travelState', 'fitVersion', 'hexCols', 'miPerHex',
  'buildings', 'feetPerCell', 'settlementId', 'dungeonId',
  'worldAtlas',
]));

// Returns a plain-English 400 naming EVERY top-level body key outside
// MAP_DOC_TOP_LEVEL_KEYS (one refusal, one round-trip — the erasure guard's
// whole-list register), or null when the body shape is legal. Non-object
// bodies (arrays/null) are not policed here — the existing guards keep their
// current answers for them.
export function wholeMapUnknownFieldError(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const unknown = Object.keys(body).filter((key) => !MAP_DOC_TOP_LEVEL_KEYS.has(key));
  if (unknown.length === 0) return null;
  const listed = unknown.map((key) => `"${key}"`).join(', ');
  return `Map save rejected: unknown map field(s): ${listed} — a map document `
    + 'carries only its known top-level fields, and the view is FLAT top-level '
    + '"zoom"/"panX"/"panY" (never a nested "view" object).';
}

// players[] token-id normalization (backlog 2026-11-04 CQ): the editor keys
// its token layer on `player.id` (Players.jsx) and the established token
// hygiene is "id = lowercased name" (ElderPaladin → 'elderpaladin'). The
// full-document save lanes used to persist id-less entries verbatim, and the
// next editor open mounted with React duplicate-key errors (live-hit via the
// API rig; GM import/clone paths can produce the same). One shared helper for
// PUT and POST create, run BEFORE any disk write: an entry with no usable
// string `id` is assigned its lowercased `name`, ids are made unique within
// the document (the second — and any later — collision gains a `-2`, `-3`
// suffix, so the duplicate-key error class is impossible after a successful
// save), and an entry that already carries a valid, unused string `id` passes
// through byte-unchanged. An entry from which no id can be derived (neither
// valid `id` nor non-empty string `name`) is refused with the same plain-
// English "Map save rejected: …" 400 tone as the players-clobber guard —
// nothing is written. Returns { mapData, error }: the SAME object comes back
// when nothing needed normalizing (echo lanes stay byte-identical).
const hasPlayerId = (entry) => typeof entry?.id === 'string' && entry.id.trim() !== '';
const playerName = (entry) => (typeof entry?.name === 'string' ? entry.name.trim() : '');

export function normalizePlayerIds(mapData) {
  const players = mapData?.players;
  if (!Array.isArray(players) || players.length === 0) return { mapData, error: null };

  const taken = new Set();
  const uniqueId = (base) => {
    let id = base;
    let n = 2;
    while (taken.has(id)) id = `${base}-${n++}`;
    taken.add(id);
    return id;
  };

  let changed = false;
  const normalized = [];
  for (let i = 0; i < players.length; i++) {
    const entry = players[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { mapData, error: `Map save rejected: every player token must carry an "id" or a "name" to derive one from — entry ${i} was ${rowKind(entry)}.` };
    }
    if (hasPlayerId(entry) && !taken.has(entry.id)) {
      taken.add(entry.id);
      normalized.push(entry);
      continue;
    }
    if (!hasPlayerId(entry) && playerName(entry) === '') {
      return { mapData, error: `Map save rejected: every player token must carry an "id" or a "name" to derive one from — entry ${i} has neither.` };
    }
    normalized.push({ ...entry, id: uniqueId(hasPlayerId(entry) ? entry.id : playerName(entry).toLowerCase()) });
    changed = true;
  }
  return changed
    ? { mapData: { ...mapData, players: normalized }, error: null }
    : { mapData, error: null };
}

// Row-shape guard for the outdoor editor lanes (backlog 2026-11-02 BD): the
// whole-document PUT happily accepted object rows in `rivers` before, and one
// malformed row hard-locked the hex editor on EVERY later open — RiverLayer's
// parseHexKey threw `key.split is not a function` and the ErrorBoundary
// "Reload the view" loop could only be healed by API surgery. Reject at the
// write seam with the canonical shape spelled out; nothing on disk is touched.
// Canonical shapes (see docs/app-exploration.md fixture recipes):
//   rivers: ["col,row", …]                 — plain hex-key STRINGS
//   roads:  [{id?, hexes: ["col,row", …]}, …] — objects carrying hex-key arrays
const HEX_KEY_ROW = /^\s*-?\d+\s*,\s*-?\d+\s*$/;
const isHexKeyRow = (row) => typeof row === 'string' && HEX_KEY_ROW.test(row);
const rowKind = (row) => (row === null ? 'null' : Array.isArray(row) ? 'an array' : typeof row);

function riversShapeError(rivers) {
  if (rivers === undefined || rivers === null) return null;
  if (!Array.isArray(rivers)) {
    return 'Map save rejected: "rivers" must be a list of hex keys, each a "col,row" string like "7,2" — got ' + rowKind(rivers) + '.';
  }
  for (let i = 0; i < rivers.length; i++) {
    if (!isHexKeyRow(rivers[i])) {
      return `Map save rejected: every river must be a "col,row" hex-key string like "7,2" — entry ${i} was ${rowKind(rivers[i])}.`;
    }
  }
  return null;
}

function roadsShapeError(roads) {
  if (roads === undefined || roads === null) return null;
  if (!Array.isArray(roads)) {
    return 'Map save rejected: "roads" must be a list of objects shaped { id, hexes: ["7,2", …] } — got ' + rowKind(roads) + '.';
  }
  for (let i = 0; i < roads.length; i++) {
    const road = roads[i];
    if (!road || typeof road !== 'object' || Array.isArray(road)) {
      return `Map save rejected: every road must be an object shaped { id, hexes: ["7,2", …] } — entry ${i} was ${rowKind(road)}.`;
    }
    if (!Array.isArray(road.hexes)) {
      return `Map save rejected: road entry ${i} must carry "hexes" — a list of "col,row" hex-key strings like "7,2".`;
    }
    for (let j = 0; j < road.hexes.length; j++) {
      if (!isHexKeyRow(road.hexes[j])) {
        return `Map save rejected: every road hex must be a "col,row" hex-key string like "7,2" — road entry ${i} hex ${j} was ${rowKind(road.hexes[j])}.`;
      }
    }
  }
  return null;
}

// Per-row verdict: null when the row is clean, else the plain-English reason
// (the poi-row guard's helper shape — the container walk stays thin).
function placedEncounterRowError(entry, i) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return `Map save rejected: every placed encounter must be an object shaped { id, encounterId, col, row, repeat, visible } — entry ${i} was ${rowKind(entry)}.`;
  }
  if (typeof entry.id !== 'string' || entry.id.trim() === '') {
    return `Map save rejected: placed encounter ${i} must carry a non-empty string "id".`;
  }
  if (typeof entry.encounterId !== 'string' || entry.encounterId.trim() === '') {
    return `Map save rejected: placed encounter ${i} must carry a non-empty string "encounterId" — the saved encounter row it fires.`;
  }
  if (!Number.isInteger(entry.col) || !Number.isInteger(entry.row)) {
    return `Map save rejected: placed encounter ${i} must carry integer "col" and "row" hex coordinates.`;
  }
  for (const flag of ['repeat', 'consumed', 'visible']) {
    if (entry[flag] !== undefined && typeof entry[flag] !== 'boolean') {
      return `Map save rejected: placed encounter ${i} "${flag}" must be a boolean when present.`;
    }
  }
  return null;
}

// Placed-encounter rows (hex-crawl-travel-rework R7): the GM's authored
// ambush placements — [{ id, encounterId, col, row, repeat, consumed?,
// visible? }]. `encounterId` names the saved encounter row the placement
// fires; `repeat` keeps a fired one-shot zone alive; `consumed` rides
// one-shot entries only (the fire lane's consume stamp — absent/false reads
// as unconsumed); `visible` is the POI-style reveal flag (encounter-map-
// bindings owner ruling 2026-12-28) — absent/false reads as HIDDEN (a
// GM-only marker, the ambush-safe default), true reveals it to every
// origin. The
// rows are GM-authored content on a GM-only editor scope (outdoorEditorDelta);
// this guard is the shape law that keeps the falloff math's integer col/row
// premise honest at the write seam — a malformed row would silently never
// guard a hex. Absent/null passes (key absence is the canonical no-placements
// shape); first offender wins, the register's plain-English tone.
function placedEncountersShapeError(placedEncounters) {
  if (placedEncounters === undefined || placedEncounters === null) return null;
  if (!Array.isArray(placedEncounters)) {
    return 'Map save rejected: "placedEncounters" must be a list of placement objects shaped { id, encounterId, col, row, repeat, visible } — got ' + rowKind(placedEncounters) + '.';
  }
  for (let i = 0; i < placedEncounters.length; i++) {
    const error = placedEncounterRowError(placedEncounters[i], i);
    if (error) return error;
  }
  return null;
}

// Returns a plain-English 400 message for the first malformed outdoor row, or
// null when the body's rivers/roads/placedEncounters (if present) match the
// canonical shapes. Absent/null fields pass — this never over-validates the
// indoor or party-lane echoes that carry neither key (or carry them unchanged,
// as the honest outdoor travel lane always does).
export function outdoorRowsShapeError(body) {
  return riversShapeError(body?.rivers) || roadsShapeError(body?.roads)
    || placedEncountersShapeError(body?.placedEncounters);
}

// ---------------------------------------------------------------------------
// POI story-binding guard (map-campaign-weave plan, no-legacy same-change
// validator update). POI rows gained OPTIONAL binding fields — the GM-authored
// story links a row carries into the entity lanes:
//   settlementId?  string   — the settlements lane row's name (idField 'name')
//   dungeonId?     string   — the dungeons lane row's name (idField 'name';
//                             dungeons-lane plan Phase 2 — GM-only in popovers)
//   encounterId?   string   — the encounters lane row's name (idField 'name';
//                             encounter-map-bindings owner ruling 2026-12-28 —
//                             GM-only in popovers: a bound roster is GM
//                             knowledge until the GM starts it)
//   questIds?      string[] — quests lane row ids (uuids)
//   npcIds?        string[] — npcs lane row names (idField 'name')
//   factionTags?   string[] — factions lane row ids
// The canonical UNBOUND shape is the key's ABSENCE (JSON drops undefined); an
// empty string or a non-string entry is a second "empty" shape the doctrine
// forbids, so the guard refuses it with the register's plain-English 400
// naming every offending row (capped, rest counted). Runs on EVERY lane that
// writes a document carrying `pois` (create, carve, world-map refresh,
// whole-doc PUT) — the same single-rule law as outdoorRowsShapeError.
// Absent/null `pois` passes (the erasure guard owns the omission protocol).
// ---------------------------------------------------------------------------
const POI_BINDING_FIELDS = ['settlementId', 'dungeonId', 'encounterId', 'questIds', 'npcIds', 'factionTags'];

const poiBindingLabel = (row, i) => {
  const label = typeof row?.label === 'string' && row.label.trim() !== '' ? row.label.trim() : '';
  const id = typeof row?.id === 'string' && row.id.trim() !== '' ? row.id.trim() : '';
  return label || id ? `POI "${label || id}" (entry ${i})` : `POI entry ${i}`;
};

// Per-row verdict: null when the row (or its binding fields) are clean, else
// the plain-English reason. A non-object row is named with the register's
// rowKind; a binding field is policed only on PRESENCE (absent = the canonical
// unbound shape and always passes).
// The FIELD loop is the shared poi-like-row law (settlement-maps plan §3.4):
// outdoor `pois` rows, indoor `pois` rows and settlement `buildings` rows carry
// the same binding fields under the same absence-is-unbound rule, so one
// function answers all of them — only the container verdict and the offender
// label differ.
function bindingFieldsError(row) {
  for (const field of POI_BINDING_FIELDS) {
    const value = row[field];
    if (value === undefined) continue;
    // Single-value string bindings (settlement / dungeon / encounter names).
    if (field === 'settlementId' || field === 'dungeonId' || field === 'encounterId') {
      const noun = { settlementId: 'settlement', dungeonId: 'dungeon', encounterId: 'encounter' }[field];
      if (typeof value !== 'string' || value.trim() === '') {
        return `"${field}" must be a non-empty ${noun} name`;
      }
      continue;
    }
    if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string' || entry.trim() === '')) {
      return `"${field}" must be a list of non-empty strings`;
    }
  }
  return null;
}

function poiRowBindingError(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    return `POIs are objects — entry was ${rowKind(row)}`;
  }
  return bindingFieldsError(row);
}

export function poiBindingShapeError(mapData) {
  const pois = mapData?.pois;
  if (pois === undefined || pois === null) return null;
  if (!Array.isArray(pois)) {
    return 'Map save rejected: "pois" must be a list of POI objects — got ' + rowKind(pois) + '.';
  }
  const offenders = pois
    .map((row, i) => ({ row, i }))
    .map(({ row, i }) => ({ row, i, error: poiRowBindingError(row) }))
    .filter(({ error }) => error)
    .map(({ row, i, error }) => `${poiBindingLabel(row, i)}: ${error}`);
  if (offenders.length === 0) return null;
  const listed = offenders.slice(0, 5).join('; ');
  const more = offenders.length > 5 ? ` (+${offenders.length - 5} more)` : '';
  return `Map save rejected: ${listed}${more}.`;
}

// ---------------------------------------------------------------------------
// Settlement-map row guards (settlement-maps plan §3.4, owner rulings
// 2026-12-16). A settlement doc's authored content is `buildings` (the GM's
// building rows) and `roads` (painted CELL runs — the settlement register,
// NOT the outdoor hex register: settlement roads carry `cells`, outdoor roads
// carry `hexes`, and each doc kind is policed by its own register). Same
// single-rule law as the outdoor rows/binding guards: runs on EVERY lane that
// writes a settlement document (create, whole-doc PUT), first offender wins,
// plain-English "Map save rejected: …" 400, one audit row, no file written.
// Absent/null fields pass — the erasure guard owns the omission protocol.
// Bounds follow the walls/terrain asymmetry: an untrusted gridSize (absent/
// null/non-integer) skips the bounds arm rather than inventing bounds.
// ---------------------------------------------------------------------------
const trustedGridSize = (mapData) => {
  const gridSize = mapData?.gridSize;
  return Number.isInteger(gridSize) && gridSize > 0 ? gridSize : null;
};

// The offender-list register shared by the settlement guards: cap at five
// named rows, count the rest (the poi-binding guard's law, verbatim).
const settlementOffenderMessage = (offenders) => {
  if (offenders.length === 0) return null;
  const listed = offenders.slice(0, 5).join('; ');
  const more = offenders.length > 5 ? ` (+${offenders.length - 5} more)` : '';
  return `Map save rejected: ${listed}${more}.`;
};

const buildingLabel = (row, i) => {
  const name = typeof row?.name === 'string' && row.name.trim() !== '' ? row.name.trim() : '';
  const id = typeof row?.id === 'string' && row.id.trim() !== '' ? row.id.trim() : '';
  return name || id ? `building "${name || id}" (entry ${i})` : `building entry ${i}`;
};

// Value describer for the register's "— got X" tails: a string is echoed
// JSON-quoted (so a numeric 5 never reads as the string "5" — the walls
// guard's law), anything else by rowKind.
const describeValue = (value) => (typeof value === 'string' ? JSON.stringify(value) : rowKind(value));

// Per-row building verdict: null when the row is canonical, else the
// plain-English reason. The core authoring fields (id, type, name, x, y, w,
// h, rotation) are REQUIRED — one canonical row shape, no half-row tolerance
// (the no-legacy doctrine); autoFacing/visible/linkedMap and the four story
// bindings are OPTIONAL but enum/shape-validated on presence. `gridSize`
// (nullable) arms the x/y bounds arm. Split into identity/geometry/options
// validators — the complexity ceiling makes one 13-if function a lint failure,
// and the fold order (identity → geometry → options) IS the refusal order.
function buildingIdentityError(row) {
  if (typeof row.id !== 'string' || row.id.trim() === '') {
    return '"id" must be a non-empty string';
  }
  if (typeof row.type !== 'string' || !BUILDING_TYPE_IDS.includes(row.type)) {
    return `"type" must be one of: ${BUILDING_TYPE_IDS.join(', ')} — got ${describeValue(row.type)}`;
  }
  if (typeof row.name !== 'string' || row.name.trim() === '') {
    return '"name" must be a non-empty string (the GM-visible building name)';
  }
  return null;
}

// One grid coordinate: integer, ≥ 0, and in-bounds only against a TRUSTED grid
// (the walls/terrain bounds asymmetry — an untrusted gridSize skips the bounds
// arm rather than inventing bounds).
function gridCoordError(value, gridSize, axis, kindWord) {
  if (!Number.isInteger(value) || value < 0) {
    return `"${axis}" must be a grid ${kindWord}`;
  }
  if (gridSize !== null && value >= gridSize) {
    return `"${axis}" must be a grid ${kindWord} (0..${gridSize - 1})`;
  }
  return null;
}

function buildingGeometryError(row, gridSize) {
  const coord = gridCoordError(row.x, gridSize, 'x', 'column')
    || gridCoordError(row.y, gridSize, 'y', 'row');
  if (coord) return coord;
  if (!Number.isInteger(row.w) || row.w < 1) {
    return '"w" must be an integer of at least 1 cell';
  }
  if (!Number.isInteger(row.h) || row.h < 1) {
    return '"h" must be an integer of at least 1 cell';
  }
  if (row.w * row.h > SETTLEMENT_MAX_BUILDING_CELLS) {
    return `a footprint above ${SETTLEMENT_MAX_BUILDING_CELLS} cells (w·h) is not a building`;
  }
  if (typeof row.rotation !== 'number' || !Number.isFinite(row.rotation)) {
    return '"rotation" must be a number between 0 and 360 degrees';
  }
  if (row.rotation < 0 || row.rotation > 360) {
    return '"rotation" must be a number between 0 and 360 degrees';
  }
  return null;
}

function buildingOptionsError(row) {
  if (row.autoFacing !== undefined && typeof row.autoFacing !== 'boolean') {
    return '"autoFacing" must be true or false';
  }
  if (row.visible !== undefined && typeof row.visible !== 'boolean') {
    return '"visible" must be true or false';
  }
  if (row.linkedMap !== undefined && row.linkedMap !== null && typeof row.linkedMap !== 'string') {
    return '"linkedMap" must be a map display name or null';
  }
  return bindingFieldsError(row);
}

function buildingRowError(row, gridSize) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    return `buildings are objects — entry was ${rowKind(row)}`;
  }
  return buildingIdentityError(row)
    || buildingGeometryError(row, gridSize)
    || buildingOptionsError(row);
}

export function settlementBuildingsShapeError(mapData) {
  const buildings = mapData?.buildings;
  if (buildings === undefined || buildings === null) return null;
  if (!Array.isArray(buildings)) {
    return 'Map save rejected: "buildings" must be a list of building objects — got ' + rowKind(buildings) + '.';
  }
  const gridSize = trustedGridSize(mapData);
  const offenders = buildings
    .map((row, i) => ({ row, i, error: buildingRowError(row, gridSize) }))
    .filter(({ error }) => error)
    .map(({ row, i, error }) => `${buildingLabel(row, i)}: ${error}`);
  return settlementOffenderMessage(offenders);
}

// The overlap law's server backstop (settlement-maps plan §9.14 — owner
// ruling 2026-12-16): occupied cells are DISJOINT across ALL building rows —
// buildings AND areas, one rule. The client choke points refuse overlaps at
// place/drag/resize/transform, but a hand-authored PUT or a stale tab could
// still land two rows on the same cells; the register rejects the whole doc
// and names the pair (the shape guards' plain-English law). Runs AFTER
// settlementBuildingsShapeError in the fold, so every row here is a validated
// numeric row (the geometry predicate trusts it).
export function settlementBuildingsOverlapError(mapData) {
  const buildings = mapData?.buildings;
  if (!Array.isArray(buildings) || buildings.length < 2) return null;
  const cells = buildings.map((row) => occupiedCells(row));
  const offenders = [];
  for (let i = 0; i < buildings.length; i++) {
    for (let j = i + 1; j < buildings.length; j++) {
      const shared = [...cells[i]].filter((key) => cells[j].has(key));
      if (shared.length > 0) {
        offenders.push(
          `${buildingLabel(buildings[i], i)} and ${buildingLabel(buildings[j], j)}`
          + ` occupy the same cells (${shared.length} shared) — buildings may not overlap`,
        );
      }
    }
  }
  return settlementOffenderMessage(offenders);
}

// Settlement road rows: { id?, cells: ["x,y", …], width?, surface? }. The
// cell-string test is the walls register's ("gx,gy", non-negative integers —
// isWallCellRow above); width/surface are enum-validated on presence (the
// client paint lane and the generator always stamp them; a hand-authored row
// may omit them and the render laws default — config ROAD_WIDTHS/ROAD_SURFACES).
function settlementRoadRowError(road, gridSize) {
  if (!road || typeof road !== 'object' || Array.isArray(road)) {
    return `roads are objects shaped { id, cells: ["7,2", …], width, surface } — entry was ${rowKind(road)}`;
  }
  if (!Array.isArray(road.cells)) {
    return 'every road must carry "cells" — a list of "x,y" cell strings like "7,2"';
  }
  for (let j = 0; j < road.cells.length; j++) {
    const cell = road.cells[j];
    if (!isWallCellRow(cell)) {
      return `every road cell must be an "x,y" cell string like "7,2" — road entry cell ${j} was ${rowKind(cell)}`;
    }
    if (gridSize !== null) {
      const [cx, cy] = cell.split(',').map(Number);
      if (cx >= gridSize || cy >= gridSize) {
        return `road cell "${cell}" is outside the map's ${gridSize}×${gridSize} grid`;
      }
    }
  }
  if (road.width !== undefined && !ROAD_WIDTHS.includes(road.width)) {
    return `"width" must be one of: ${ROAD_WIDTHS.join(', ')} cells — got ${JSON.stringify(road.width)}`;
  }
  if (road.surface !== undefined && !ROAD_SURFACES.includes(road.surface)) {
    return `"surface" must be one of: ${ROAD_SURFACES.join(', ')} — got ${JSON.stringify(road.surface)}`;
  }
  return null;
}

export function settlementRoadsShapeError(mapData) {
  const roads = mapData?.roads;
  if (roads === undefined || roads === null) return null;
  if (!Array.isArray(roads)) {
    return 'Map save rejected: "roads" must be a list of road objects shaped { id, cells: ["7,2", …], width, surface } — got ' + rowKind(roads) + '.';
  }
  const gridSize = trustedGridSize(mapData);
  const offenders = roads
    .map((road, i) => ({ road, i, error: settlementRoadRowError(road, gridSize) }))
    .filter(({ error }) => error)
    .map(({ i, error }) => `road entry ${i}: ${error}`);
  return settlementOffenderMessage(offenders);
}

// The settlement scale/binding scalars: `feetPerCell` (the per-doc board scale
// — the miPerHex precedent) and the OPTIONAL `settlementId` 1:1 link. Both
// are enum/shape-strict on PRESENCE; explicit null is NOT a sanctioned clear
// for feetPerCell (a board without a scale cannot convert any distance), and
// settlementId's canonical unbound shape is key ABSENCE (the poiStory law —
// unbinding happens by omitting the key, never by nulling it).
export function settlementScaleError(mapData) {
  const feetPerCell = mapData?.feetPerCell;
  if (feetPerCell !== undefined && !FEET_PER_CELL_OPTIONS.includes(feetPerCell)) {
    return `Map save rejected: "feetPerCell" must be one of: ${FEET_PER_CELL_OPTIONS.join(', ')} — got ${JSON.stringify(feetPerCell)}.`;
  }
  const settlementId = mapData?.settlementId;
  if (settlementId !== undefined && (typeof settlementId !== 'string' || settlementId.trim() === '')) {
    return 'Map save rejected: "settlementId" must be a non-empty settlement name — or omit the key entirely for an unbound map.';
  }
  return null;
}

// The OPTIONAL `dungeonId` link on an INDOOR map doc (dungeons-lane plan
// Phase 1): N maps → 1 dungeon (a multi-level dungeon names several boards;
// the settlement 1:1 ruling does NOT carry over). Shape-strict on PRESENCE
// exactly like the settlementId arm above — a non-string/blank value is
// refused, and the canonical unbound shape is key ABSENCE (the poiStory law:
// unbinding happens by omitting the key, never by nulling it). Runs on the
// indoor create + PUT lanes via refuseCreateRowsError / the PUT-lane block.
export function dungeonLinkError(mapData) {
  const dungeonId = mapData?.dungeonId;
  if (dungeonId !== undefined && (typeof dungeonId !== 'string' || dungeonId.trim() === '')) {
    return 'Map save rejected: "dungeonId" must be a non-empty dungeon name — or omit the key entirely for an unbound map.';
  }
  return null;
}

// ─── Weather row-shape guard (improvement backlog 2027-01-01, cycle 21) ────
// The hex doc's `weather` field is a ROW: {condition, label, icon,
// moveCostMod, budgetMod, encounterMod, description} — the exact shape
// weatherRowFor (src/components/hex-map/weatherConditions.js) writes on a GM
// pick and generateWeather (weatherService.js) rolls from WEATHER_EFFECTS,
// the ONE authoritative table. Every read face keys off `weather.condition`
// (the picker select, the 2D overlay, the 3D scene) and the travel lane reads
// the mods — a non-row value (a bare string like 'fog', an object with an
// unknown or missing condition, a half-row) stored 200 and then read as
// "unset" on EVERY face: silent doc poison the whole-doc PUT used to
// tolerate. Same register as the rows/binding guards: plain-English
// "Map save rejected: …" 400 naming the field, zero writes, one audit row,
// BOTH origins (the visitor party-travel lane may change weather — it is not
// editor scope) and EVERY kind (the top-level allowlist accepts the key on
// any doc). Absent/null passes untouched — weather is not an erasure-guarded
// field, the omission protocol stands. EXTRA fields ride a valid row: legacy
// stored rows carry the retired `visibility` field (docs predate its removal)
// and a GET→PUT round-trip of those must never 400.
const WEATHER_ROW_FIELDS = [
  { field: 'label', legal: (value) => typeof value === 'string', kind: 'a string' },
  { field: 'icon', legal: (value) => typeof value === 'string', kind: 'a string' },
  // moveCostMod is the ONE nullable field: the extreme row blocks travel
  // with null (weatherService.js ground truth).
  { field: 'moveCostMod', legal: (value) => value === null || (typeof value === 'number' && Number.isFinite(value)), kind: 'a number — or null when the condition blocks travel' },
  { field: 'budgetMod', legal: (value) => typeof value === 'number' && Number.isFinite(value), kind: 'a number' },
  { field: 'encounterMod', legal: (value) => typeof value === 'number' && Number.isFinite(value), kind: 'a number' },
  { field: 'description', legal: (value) => typeof value === 'string', kind: 'a string' },
];

// Article-aware join for the refusal copy (improvement backlog 2027-01-01,
// cycle 22): "a label" vs "an icon" — the kind strings keep their OWN articles
// ('a string', 'a number — or null …') and are never doubled here; only the
// article gluing the quoted field name is article-aware.
const aOrAn = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

export function weatherRowShapeError(mapData) {
  const weather = mapData?.weather;
  if (weather === undefined || weather === null) return null;
  if (!weather || typeof weather !== 'object' || Array.isArray(weather)) {
    return 'Map save rejected: "weather" must be a weather row object {condition, label, icon, moveCostMod, budgetMod, encounterMod, description} — got '
      + rowKind(weather) + '.';
  }
  // Object.hasOwn gate (owner ticket #265, the spell-overlay law): a bare
  // bracket lookup resolves inherited keys — "toString"/"constructor" would
  // pass a truthiness test and poison the row with a function.
  if (typeof weather.condition !== 'string' || !Object.hasOwn(WEATHER_EFFECTS, weather.condition)) {
    return 'Map save rejected: "weather" must carry a "condition" — one of: '
      + `${Object.keys(WEATHER_EFFECTS).join(', ')} — got ${describeValue(weather.condition)}.`;
  }
  for (const { field, legal, kind } of WEATHER_ROW_FIELDS) {
    if (!legal(weather[field])) {
      return `Map save rejected: "weather" must carry ${aOrAn(field)} "${field}" of ${kind} — got ${describeValue(weather[field])}.`;
    }
  }
  return null;
}

// The raw-body row-shape fold for the whole-doc PUT lane (the handler sits at
// its complexity ceiling — a fold helper is the file's own seam law, the
// refusePutBoundsError/refuseCreateRowsError precedent): the weather row
// rides EVERY kind FIRST (the top-level allowlist accepts `weather` on any
// doc, and both origins may write it — the visitor party-travel lane), then
// the hex rows register for outdoor/indoor (the pre-settlement law). First
// offender wins, the handler's existing 400 + audit block answers.
function rawBodyRowsShapeError(kind, body) {
  return weatherRowShapeError(body)
    || (kind === 'settlement' ? null : outdoorRowsShapeError(body));
}

// ONE fold for the settlement lanes (the refuseCreateRowsError precedent):
// scale + roads + buildings (shape, then the overlap law), first offender
// wins, one 400, one audit row.
export function settlementRowsShapeError(mapData) {
  return settlementScaleError(mapData)
    || settlementRoadsShapeError(mapData)
    || settlementBuildingsShapeError(mapData)
    || settlementBuildingsOverlapError(mapData);
}

// The create lane's row-shape refusal gate (ONE call → one 400 → one audit
// row): outdoor/indoor keeps rivers/roads + the POI story bindings, first
// offender wins. No file is written on refusal. Settlement creates pass this
// gate WITHOUT the hex register (its rows are mutually exclusive shapes) and
// are policed POST-BUILD by refuseCreateSettlementRows instead — the builder
// clamps gridSize first, so the bounds arm sees the effective grid (the
// refuseCreateBoundsError precedent — bounds need the effective grid).
// (The PUT lane keeps its guards as separate blocks — its handler carries the
// complexity headroom and each leg stamps its own console label.)
// `target` carries the refusal-audit identity {campaign, name, fileName} —
// one object keeps the signature inside the max-params law.
function refuseCreateRowsError(res, target, body, kind) {
  if (kind === 'settlement') return false;
  const error = outdoorRowsShapeError(body) || poiBindingShapeError(body) || dungeonLinkError(body);
  if (!error) return false;
  console.log(`[maps] BLOCKED POST ${target.campaign} (create "${target.name}") — ${error}`);
  auditWriteRejected({ campaign: target.campaign, mapName: slugFromFileName(target.fileName) }, error);
  res.status(400).json({ error });
  return true;
}

// The settlement create gate (the refuseCreateRowsError twin, POST-BUILD):
// scale enums + cell-run roads + building rows against the BUILT document,
// first offender wins, one 400, one audit row, nothing written.
function refuseCreateSettlementRows(res, target, kind, mapData) {
  if (kind !== 'settlement') return false;
  const error = settlementRowsShapeError(mapData);
  if (!error) return false;
  console.log(`[maps] BLOCKED POST ${target.campaign} (create "${target.name}") — ${error}`);
  auditWriteRejected({ campaign: target.campaign, mapName: slugFromFileName(target.fileName) }, error);
  res.status(400).json({ error });
  return true;
}

// players[] ENTRY-shape guard (backlog 2026-12-06 run BF): the top-level
// whitelist (MAP_DOC_TOP_LEVEL_KEYS) and the erasure guard police the
// `players` FIELD, but the shape of its entries was the whole-doc lanes'
// blind spot — a hand-authored token with `x`/`y` (or string/NaN coords)
// persisted verbatim, and the mounted board then flooded ~68 `Received NaN
// for the cx/cy attribute` console errors per render (Players.jsx feeds
// gridX/gridY straight into <circle>/<text> geometry). Mirrors the rivers/
// roads register: refuse BEFORE any write with the canonical "Map save
// rejected: …" 400 naming EVERY offending token (capped, rest counted) —
// named by `name`, else `id`, else the entry index — so one refusal teaches
// the whole fix. Runs on BOTH write lanes AFTER normalizePlayerIds, where
// route-fed entries are already objects carrying ids; the helper stays
// standalone-safe for null/array/primitive entries too. Only PRESENCE on the
// grid is policed, not bounds — an off-grid token renders outside the board
// but never as NaN (the walls/terrain bounds gates cover those fields).
// Absent/null `players` passes — the erasure guard owns the omission-vs-null
// protocol, this guard never over-validates documents that carry no tokens.
const isTokenCoord = (value) => typeof value === 'number' && Number.isFinite(value);
const tokenLabel = (entry, i) => {
  const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
  const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
  return name || id ? `player token "${name || id}" (entry ${i})` : `player token entry ${i}`;
};

export function playerTokenCoordsError(mapData) {
  const players = mapData?.players;
  if (players === undefined || players === null) return null;
  if (!Array.isArray(players)) {
    return 'Map save rejected: "players" must be a list of token objects carrying numeric gridX/gridY coordinates — got '
      + rowKind(players) + '.';
  }
  const offenders = players
    .map((entry, i) => ({ entry, i }))
    .filter(({ entry }) => !(isTokenCoord(entry?.gridX) && isTokenCoord(entry?.gridY)))
    .map(({ entry, i }) => `${tokenLabel(entry, i)}: numeric gridX/gridY required`);
  if (offenders.length === 0) return null;
  const listed = offenders.slice(0, 5).join('; ');
  const more = offenders.length > 5 ? ` (+${offenders.length - 5} more)` : '';
  return `Map save rejected: ${listed}${more}.`;
}

// players[] ALTITUDE-shape guard (Phase 6 flight, owner ruling 2026-12-31):
// `altitudeFt` is OPTIONAL on stored rows — the clean-start field law (absent
// reads as the ground band through the client's getAltitudeFt; no row on disk
// carries it yet) — but a row that CARRIES it must carry legal feet: a real
// number, finite, ground-or-above. Strings/null/NaN are refused, never
// coerced. The 5-ft STEP is an input-surface law (token menu + 3D stepper,
// src/services/maps/tokenAltitude.js); this guard polices the stored SHAPE
// only. Same register as the coords guard: named plain-English 400, zero
// writes, one audit row, BOTH write lanes (create + PUT).
export function playerTokenAltitudeError(mapData) {
  const players = mapData?.players;
  if (players === undefined || players === null) return null;
  if (!Array.isArray(players)) return null; // the coords guard owns the container shape
  const offenders = players
    .map((entry, i) => ({ entry, i }))
    .filter(({ entry }) => entry && typeof entry === 'object' && 'altitudeFt' in entry && !isAltitudeLegal(entry.altitudeFt))
    .map(({ entry, i }) => `${tokenLabel(entry, i)}: altitudeFt must be a finite number of feet ≥ 0 — got ${rowKind(entry.altitudeFt)}`);
  if (offenders.length === 0) return null;
  const listed = offenders.slice(0, 5).join('; ');
  const more = offenders.length > 5 ? ` (+${offenders.length - 5} more)` : '';
  return `Map save rejected: ${listed}${more}.`;
}

// The ONE entry-shape read for both write lanes: coords first, then altitude
// (the Phase 6 flight field law). Folding keeps the route handlers at their
// pre-Phase-6 statement/complexity budget — one guard call, one refusal block.
export function playerTokenEntryError(mapData) {
  return playerTokenCoordsError(mapData) ?? playerTokenAltitudeError(mapData);
}

// Create-leg players CONTAINER-shape gate (fixpass#49 Cat-1, 2026-12-15,
// bug-map-lane-players-shape-hardening): the erasure guard protects a STORED
// doc and skips create-via-PUT (no stored doc to protect), and BOTH
// normalizePlayerIds and playerTokenCoordsError pass players: null through —
// so a hand-crafted {players: null} body on a NONEXISTENT doc wrote
// players: null to disk (external-API-abuse face; the write seam is where
// every sibling guard in this file closes). A create body omits `players`
// (the outdoor lane never carries tokens — the erasure guard's create-leg
// openness stays pinned) or must carry an ARRAY; an explicit null is not a
// sanctioned clear on a fresh doc (there is nothing to clear). Same register
// as the rivers/roads and players-entry guards: plain-English 400, nothing
// written, one audit row. The PUT-to-existing leg is UNTOUCHED — the
// erasure guard's players arm (array-shape semantics) owns it there.
export function createPlayersShapeError(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (!('players' in body) || Array.isArray(body.players)) return null;
  return 'Map save rejected: "players" must be a list of player token objects — got '
    + rowKind(body.players) + '.';
}

// The create-leg gate folded into ONE refuse call for the PUT handler's
// complexity-ceiling law (the refuseCreateRowsError precedent): create leg
// only (a stored doc routes to the erasure guard's players arm), plain-English
// 400, zero writes, one write_rejected audit row.
function refuseCreatePlayersShape(req, res, storedData, body, audit) {
  if (storedData) return false;
  const error = createPlayersShapeError(body);
  if (!error) return false;
  console.log(`[maps] BLOCKED PUT ${req.originalUrl} — ${error}`);
  auditWriteRejected(audit, error);
  res.status(400).json({ error });
  return true;
}

// Terrain-bounds guard (QD backlog 2026-11-24): outdoor terrain is keyed
// "col,row" hex addresses (hexMapUtils.hexKey, OFFSET coordinates) over the
// hexCols×hexRows board the document STORES — hexCols is the doc's own column
// count (the offset-board law, plan hex-offset-rectangular-map.md §5=C:
// square-law docs derive it from gridSize at create; the 2:1 Faerûn overview
// stamps its own), hexRows = gridSize. A hand-added `terrain['39,79']` on a
// grid-40 doc round-tripped through the whole-document PUT with a 200 (only a
// later Regenerate pruned it), and cells outside the board can never render,
// paint-match, or be travelled to. Refuse with the canonical "Map save
// rejected: …" 400 naming EVERY offending key (capped, with the rest counted)
// and the expected bounds — one refusal, one round-trip, mirroring the
// erasure guard's whole-list register. A key that doesn't parse as two
// non-negative integers fails the same test: it is not an address on any grid.
// No trustworthy grid (absent/null/non-integer gridSize or hexCols — the
// sanctioned clear the create/PUT lanes honor) skips the check rather than
// invent bounds, the pruneRevealedToGrid asymmetry. Returns the 400 message
// or null.
export function outdoorTerrainBoundsError(mapData) {
  const terrain = mapData?.terrain;
  if (!terrain || typeof terrain !== 'object' || Array.isArray(terrain)) return null;
  const gridSize = mapData.gridSize;
  const hexCols = mapData.hexCols;
  if (!Number.isInteger(gridSize) || gridSize <= 0) return null;
  if (!Number.isInteger(hexCols) || hexCols <= 0) return null;
  const offending = Object.keys(terrain).filter((key) => {
    const parts = key.split(',');
    return !(parts.length === 2 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])
      && Number(parts[0]) < hexCols && Number(parts[1]) < gridSize);
  });
  if (offending.length === 0) return null;
  const listed = offending.slice(0, 5).map((key) => `"${key}"`).join(', ');
  const more = offending.length > 5 ? ` (+${offending.length - 5} more)` : '';
  return 'Map save rejected: every outdoor terrain key must be a "col,row" hex address inside '
    + `the map's ${hexCols}×${gridSize} hex grid (col 0..${hexCols - 1}, row 0..${gridSize - 1}) — `
    + `${listed}${more} ${offending.length === 1 ? 'is' : 'are'} outside the grid.`;
}

// Walls-bounds guard (bug-map-walls-unvalidated-nonstring-row-bricks-map-view):
// indoor `walls` are "gx,gy" grid-cell STRINGS — GridAndWalls.jsx and the 3D
// _buildWalls lane both `key.split(',')` them. The whole-doc PUT and the create
// builder stored any row verbatim, so one accepted numeric row crashed every
// later mount of that map (persisted poison, ErrorBoundary, no in-app
// recovery). Mirrors the outdoor terrain convention (outdoorTerrainBoundsError
// above) exactly: refuse BEFORE any write with the canonical "Map save
// rejected: …" 400 naming EVERY offending row (capped, with the rest counted)
// and the expected bounds — parse failures and out-of-range rows share the one
// list, and rows are echoed JSON-stringified so a numeric 5 never reads as the
// string "5". Unlike terrain (object keys, always strings), a walls row can be
// any JSON value, so a non-array `walls` refuses in the rivers/roads register
// (rowKind names the bad container), and the shape check still runs when the
// grid is untrusted; the BOUNDS arm follows the pruneRevealedToGrid asymmetry
// — absent/null/non-integer gridSize (the sanctioned clear) skips it rather
// than inventing bounds. Absent/null `walls` passes: the guard never
// over-validates documents that carry neither key. Duplicate rows are
// shape-legal but no longer stored forever — dedupeWallsRows below compacts
// them at the same save seam, and a grid SHRINK prunes rows the new grid
// cannot render (pruneWallsToShrunkGrid), so this refusal still answers only
// rows that were poison under the stored grid too.
const WALL_CELL_ROW = /^\d+,\d+$/;
const isWallCellRow = (row) => typeof row === 'string' && WALL_CELL_ROW.test(row);

export function indoorWallsBoundsError(mapData) {
  const walls = mapData?.walls;
  if (walls === undefined || walls === null) return null;
  if (!Array.isArray(walls)) {
    return 'Map save rejected: "walls" must be a list of "gx,gy" cell strings like "7,2" — got '
      + rowKind(walls) + '.';
  }
  const gridSize = mapData.gridSize;
  const hasGrid = Number.isInteger(gridSize) && gridSize > 0;
  const offending = walls.filter((row) => {
    if (!isWallCellRow(row)) return true;
    if (!hasGrid) return false;
    const [gx, gy] = row.split(',').map(Number);
    return gx >= gridSize || gy >= gridSize;
  });
  if (offending.length === 0) return null;
  const listed = offending.slice(0, 5).map((row) => JSON.stringify(row)).join(', ');
  const more = offending.length > 5 ? ` (+${offending.length - 5} more)` : '';
  const boundsCopy = hasGrid
    ? ` inside the map's ${gridSize}×${gridSize} grid (x 0..${gridSize - 1}, y 0..${gridSize - 1})`
    : '';
  const reason = hasGrid ? 'malformed or outside the grid' : 'malformed';
  return 'Map save rejected: every wall must be a "gx,gy" cell address like "7,2"'
    + `${boundsCopy} — ${listed}${more} ${offending.length === 1 ? 'is' : 'are'} ${reason}.`;
}

// Walls store-hygiene legs (QE backlog 2026-11-24, twin of pruneRevealedToGrid
// above) — both run BEFORE the bounds gate at the save seam so a refusal names
// each offender once and never lists a row this pass already resolved.
//
// dedupeWallsRows — the client keys its wall layer on a Set, so a stored
// duplicate row renders as ONE wall but doubles every save payload and SSE
// broadcast forever (the hygiene leg of bug-map-walls-unvalidated-nonstring-
// row-bricks-map-view). Dedupe deterministically — first occurrence wins, in
// Set order — on BOTH write lanes so disk, echo and broadcast carry unique
// rows. Rows compare by raw value (Set semantics), so numeric 5 and string
// "5" stay distinct offenders: the bounds gate still names each malformed row.
export function dedupeWallsRows(mapData) {
  if (!mapData || !Array.isArray(mapData.walls) || mapData.walls.length === 0) {
    return mapData;
  }
  const kept = [...new Set(mapData.walls)];
  if (kept.length === mapData.walls.length) return mapData;
  console.log(`[maps] deduped ${mapData.walls.length - kept.length} duplicate walls rows (first occurrence wins)`);
  return { ...mapData, walls: kept };
}

// pruneWallsToShrunkGrid — revealed[] sheds cells outside a shrunken grid at
// every save; walls now do the same WHEN THE SAVE SHRINKS THE GRID (effective
// grid < stored grid — including the 5..150 clamp, so an over-ceiling doc
// clamped to 150 sheds its tail instead of 400-locking the
// shrink). Rows outside the NEW grid can never render or survive the fog math,
// so a genuine shrink prunes them; this is the ONE case where an out-of-grid
// string is stored-adjacent instead of refused, because the refusal it would
// otherwise raise blocks a legitimate edit. An unshrunk save keeps the bounds
// refusal verbatim, and malformed rows are NEVER silently dropped: only valid
// "gx,gy" strings outside the new grid prune; anything else stays in the list
// for indoorWallsBoundsError to name.
export function pruneWallsToShrunkGrid(mapData, priorGridSize) {
  if (!mapData || !Array.isArray(mapData.walls) || mapData.walls.length === 0) {
    return mapData;
  }
  const gridSize = mapData.gridSize;
  if (!Number.isInteger(gridSize) || gridSize <= 0) return mapData;
  if (!Number.isInteger(priorGridSize) || priorGridSize <= 0 || gridSize >= priorGridSize) {
    return mapData;
  }
  const kept = mapData.walls.filter((row) => {
    if (!isWallCellRow(row)) return true;
    const [gx, gy] = row.split(',').map(Number);
    return gx < gridSize && gy < gridSize;
  });
  if (kept.length === mapData.walls.length) return mapData;
  console.log(`[maps] pruned ${mapData.walls.length - kept.length} walls rows outside the shrunk ${gridSize}×${gridSize} grid (stored grid was ${priorGridSize})`);
  return { ...mapData, walls: kept };
}

// Authored label for a freshly created map (FZ backlog 2026-11-09): the list
// route already prefers `mapContent.displayName` (:126) and the rename lane
// writes `newName.trim()`, but the create builders used to overwrite any
// submitted `displayName` with the raw name — harnesses had to guess. An
// authored non-blank string body.displayName now wins verbatim (trimmed,
// mirroring the rename lane); absent/blank/non-string falls back to name —
// exact previous behavior for every existing caller (no client create lane
// posts displayName today; encounter/staging/seed lanes PUT it afterwards).
const createDisplayName = (name, body) =>
  typeof body?.displayName === 'string' && body.displayName.trim() !== ''
    ? body.displayName.trim()
    : name.trim();

// Outdoor create-stamp (JT backlog 2026-11-11): an API-first create used to
// store NO partyPosition, so an API-only rig had to follow the POST with a
// whole-doc PUT just to place the party (the client only seeds this at
// editor-open). Stamp the documented centre of the hexCols×hexRows board
// (OFFSET {col,row} — e.g. gridSize 20 → hexCols 17 → 17×20 → {col:8,row:10}),
// so the party pin and the travel panel have a valid origin straight from the
// POST. An explicit body.partyPosition still wins verbatim (never
// overwritten); marchingOrder is trip data and stays client/trip-lane —
// deliberately not stamped.
const centrePartyPosition = (gridSize, hexCols) => ({
  col: Math.floor(hexCols / 2),
  row: Math.floor(gridSize / 2),
});

// Create-lane gridSize mirroring the PUT's sanctioned-null-clear asymmetry
// (LLL backlog 2026-11-21): an explicit null stays null in the stored document
// (the echo then honestly reports null), while an ABSENT key takes the
// documented default through clampGridSize and numbers clamp to 5..150 — the
// one shared helper for both write lanes.
const createGridSize = (requested) =>
  requested === null ? null : clampGridSize(requested);

// Settlement twin of createGridSize (settlement-maps plan §2.2): same
// omission-vs-null asymmetry, clamped through the settlement 20..120 law.
const createSettlementGridSize = (requested) =>
  requested === null ? null : clampSettlementGridSize(requested);

const buildOutdoorMapData = (name, body) => {
  const gridSize = createGridSize(body.gridSize);
  // The offset board's column count (plan hex-offset-rectangular-map.md
  // §5=C): an explicit body value wins (the create lanes that know their own
  // geometry — carve, AI authoring), otherwise the SQUARE law derives it from
  // gridSize so a generated board renders square.
  const hexCols = Number.isInteger(body.hexCols) && body.hexCols > 0
    ? body.hexCols
    : hexColsForSquare(gridSize ?? DEFAULT_GRID_SIZE);
  return {
    displayName: createDisplayName(name, body),
    name: toKebabCase(name.trim()),
    type: body.type ?? 'indoor',
    gridSize,
    hexCols,
    // Canonical scale stamp (2026-12-08 miPerHex change): an ordinary outdoor
    // create is always the default 6 mi/hex — the board scale is a stored doc
    // field the legend renders, NEVER a derived value. World-map docs carry
    // their published scale instead (carve reads the sections doc; the overview
    // master/seed/refresh carry 24), so nothing here passthrough-reads the body.
    miPerHex: DEFAULT_MI_PER_HEX,
    terrain: body.terrain ?? {},
    pois: body.pois ?? [],
    // Generate-terrain seed (SD backlog 2026-11-12): the create builder is a
    // whitelist and used to drop the body's seed, so a terrain map could never
    // be reproduced from its document on disk. Mirrors buildIndoorMapData.
    seed: body.seed,
    // Full effective generation options (UF backlog 2026-11-12): stamped by
    // the generate modals so the doc alone can re-derive its own map. Same
    // verbatim passthrough law as seed (undefined drops from the JSON).
    generationOpts: body.generationOpts,
    zoom: 1,
    panX: 0,
    panY: 0,
    // An explicit null gridSize (sanctioned clear) has no centre — stamp the
    // documented default grid's centre so the pin is always a valid origin.
    partyPosition: body.partyPosition ?? centrePartyPosition(gridSize ?? DEFAULT_GRID_SIZE, hexCols),
  };
};

const buildIndoorMapData = (name, body) => dedupeWallsRows({
  displayName: createDisplayName(name, body),
  name: toKebabCase(name.trim()),
  type: body.type ?? 'indoor',
  gridSize: createGridSize(body.gridSize),
  walls: body.walls ?? [],
  placedItems: body.placedItems ?? [],
  paintCells: body.paintCells ?? [],
  items: body.items ?? [],
  players: body.players ?? [],
  fog: body.fog ?? [],
  generationMode: body.generationMode,
  description: body.description,
  // The OPTIONAL indoor→dungeon link (dungeons-lane plan Phase 1): passes
  // through verbatim — undefined drops from the JSON (key ABSENCE is the
  // canonical unbound shape, the settlementId precedent).
  dungeonId: body.dungeonId,
  seed: body.seed,
  // Full effective generation options (UF backlog 2026-11-12): stamped by the
  // generate-dungeon modal so the doc alone can re-derive its own dungeon.
  // Same verbatim passthrough law as seed (undefined drops from the JSON).
  generationOpts: body.generationOpts,
  terrain: body.terrain ?? {},
  pois: body.pois ?? [],
  zoom: 1,
  panX: 0,
  panY: 0,
  parentHex: body.parentHex,
  parentTerrain: body.parentTerrain,
  sceneKind: body.sceneKind,
  sceneArt: body.sceneArt,
  bgFill: body.bgFill,
});

// Settlement create builder (settlement-maps plan §2.1/§3.4): the THIRD map
// kind's canonical empty document. `type` is stamped 'settlement' (the branch
// that selects this builder already read body.type), the board scale is the
// per-doc feetPerCell default (the create gate has already refused any
// non-enum value), settlementId passes through verbatim (undefined drops from
// the JSON — key ABSENCE is the canonical unbound shape), and the content
// lanes start empty. roads/buildings/players/placedItems echo the sibling
// builders' `?? []` law; seed/generationOpts ride the verbatim-passthrough
// law (the Phase-5 generator stamps them).
const buildSettlementMapData = (name, body) => ({
  displayName: createDisplayName(name, body),
  name: toKebabCase(name.trim()),
  type: 'settlement',
  gridSize: createSettlementGridSize(body.gridSize),
  feetPerCell: body.feetPerCell ?? DEFAULT_FEET_PER_CELL,
  settlementId: body.settlementId,
  roads: body.roads ?? [],
  buildings: body.buildings ?? [],
  players: body.players ?? [],
  placedItems: body.placedItems ?? [],
  description: body.description,
  seed: body.seed,
  generationOpts: body.generationOpts,
  zoom: 1,
  panX: 0,
  panY: 0,
});

// The create lane's builder selection in one seam (complexity-ceiling law):
// the POST handler reads the claimed kind ONCE and delegates — settlement
// docs get the settlement builder, outdoor the hex builder, everything else
// the indoor builder (the pre-settlement boolean, restated as the kind enum).
const buildCreateMapData = (kind, name, body) => {
  if (kind === 'settlement') return buildSettlementMapData(name, body);
  if (kind === 'outdoor') return buildOutdoorMapData(name, body);
  return buildIndoorMapData(name, body);
};

// POST /api/campaigns/:campaign/maps - Create a new map
// GM-only (Paul adjudicated 2026-10-28): travel/hex-event resolution is
// GM-driven — players may ENTER/LEAVE the active outdoor map (read lanes stay
// open) but never resolve its events. Live two-tab proof: on a combat-event
// Accept the spawn POST fires ONLY from the GM tab (the passive client
// auto-closes its dialog via the SSE clear, zero POSTs); and the spawn lane's
// authoritative content write is the indoor full-document PUT below, which
// already 403s non-localhost (:301) — an un-gated POST was therefore never a
// functional player lane, only an orphan-empty-file hole (a LAN client could
// litter any campaign with un-writable map files and win the auto-activate
// race). Mirror the DELETE/rename/activate/desc gate at the handler head.
router.post('/api/campaigns/:campaign/maps', asyncHandler((req, res) => {
  const { campaign } = req.params;
  // Body guard mirrors the carve sibling (:1116) and the whole-doc PUT lane:
  // a POST with no body (Express leaves req.body undefined) must fall through
  // to the named `Map name is required` 400 + write_rejected row, never crash
  // with a raw TypeError 500 (bug-maps-create-no-body-500).
  const body = req.body || {};
  // Refusal-audit law (bug-carve-create-refusals-unaudited): every refused
  // write on this lane stamps exactly ONE write_rejected row, mirroring the
  // whole-doc PUT lane (refuseMapPutUnlessAuthorized) — never a success.
  if (!refuseUnlessGm(req, res)) {
    auditWriteRejected(refusalAuditTarget(campaign, body?.name), 'Access denied: GM-only feature', 'gm-guard');
    return;
  }
  const name = body.name;

  if (!name || name.trim() === '') {
    auditWriteRejected(refusalAuditTarget(campaign, name), 'Map name is required');
    return res.status(400).json({ error: 'Map name is required' });
  }

  // Names whose kebab-case handle is empty (punctuation-only like '!!!', emoji,
  // full non-Latin scripts) would write an empty-slug `.json` DOTFILE whose URL
  // segment collapses to '' on every later lane (false-200 delete via the
  // change-data wildcard, phantom blank open, 404 renames) — an undeletable
  // one-way door. Refuse at the only seam that can (bug-map-name-empty-kebab).
  if (toKebabCase(name.trim()) === '') {
    auditWriteRejected(refusalAuditTarget(campaign, name), 'Map name must contain letters or numbers');
    return res.status(400).json({ error: 'Map name must contain letters or numbers' });
  }

  const mapsDir = campaignMapsDir(campaign);

  if (!fs.existsSync(mapsDir)) {
    fs.mkdirSync(mapsDir, { recursive: true });
  }

  const fileName = sanitizeMapName(name);
  const filePath = path.join(mapsDir, fileName);

  if (fs.existsSync(filePath)) {
    auditWriteRejected({ campaign, mapName: slugFromFileName(fileName) }, 'A map with that name already exists');
    return res.status(400).json({ error: 'A map with that name already exists' });
  }

  // Same row-shape guard as the PUT (backlog 2026-11-02 BD): the builder
  // drops rivers/roads from create bodies today, but "silently accepts
  // anything" hides authoring bugs — refuse malformed rows with the
  // canonical shape instead of shrugging. No file is written on refusal.
  // The create lane's TWO row-shape guards (rivers/roads + the POI story
  // bindings, map-campaign-weave) fold into ONE gate call — first offender
  // wins, one audit row, one 400 (the handler's complexity-ceiling law).
  // Settlement creates ride the POST-BUILD gate below instead (their bounds
  // need the clamped grid — the refuseCreateBoundsError precedent).
  const createKind = body.type ?? 'indoor';
  const createTarget = { campaign, name, fileName };
  if (refuseCreateRowsError(res, createTarget, body, createKind)) return;

  const defaultMapData = buildCreateMapData(createKind, name, body);

  // Same players[] token-id normalization as the PUT (shared helper, backlog
  // 2026-11-04 CQ): a create body carrying an id-less (or name-less) player
  // entry must never persist a document the editor mounts with duplicate
  // keys. Refusal writes no file.
  const normalizedCreate = normalizePlayerIds(defaultMapData);
  if (normalizedCreate.error) {
    console.log(`[maps] BLOCKED POST ${campaign} (create "${name}") — ${normalizedCreate.error}`);
    auditWriteRejected({ campaign, mapName: slugFromFileName(fileName) }, normalizedCreate.error);
    return res.status(400).json({ error: normalizedCreate.error });
  }

  // players[] ENTRY-shape guard (backlog 2026-12-06 run BF, twin of the PUT
  // leg): a token without numeric gridX/gridY would be stored verbatim and
  // flood the mounted board with NaN render errors. Refusal writes no file.
  // The refusal stamps its write_rejected audit row through the one shared
  // helper — the run BA seam was PUT-scoped, but the run BF criterion asks
  // every refused whole-doc write, create included, to be audit-visible.
  const createCoordsError = playerTokenEntryError(normalizedCreate.mapData);
  if (createCoordsError) {
    console.log(`[maps] BLOCKED POST ${campaign} (create "${name}") — ${createCoordsError}`);
    auditWriteRejected({ campaign, mapName: slugFromFileName(fileName) }, createCoordsError);
    return res.status(400).json({ error: createCoordsError });
  }

  // Settlement row guards against the BUILT document (settlement-maps plan
  // §3.4 — the refuseCreateSettlementRows gate: scale + cell-run roads +
  // building rows, bounds against the clamped grid). No file is written.
  if (refuseCreateSettlementRows(res, createTarget, createKind, defaultMapData)) return;

  // Bounds guard on the create lane (terrain keys for outdoor docs, walls
  // rows for indoor docs — see refuseCreateBoundsError). No file is written
  // on refusal.
  if (refuseCreateBoundsError(res, campaign, name, normalizedCreate.mapData, createKind === 'outdoor')) {
    return;
  }

  fs.writeFileSync(filePath, JSON.stringify(normalizedCreate.mapData, null, 2));

  // Broadcast maps list change (listFrameAdoption contract): the frame names
  // the row's list identity (slug) and carries the created row, so mounted
  // consumers merge instead of re-fetching the whole register.
  const createdMap = { name: name.trim(), fileName, slug: slugFromFileName(fileName) };
  publish(`maps-list-${campaign}`, {
    action: 'created',
    id: createdMap.slug,
    row: { ...createdMap, name: normalizedCreate.mapData.displayName },
  }, campaign);

  // Honest clamp echo on the create lane too (LLL backlog 2026-11-21, twin of
  // the PUT saveResponse): the builders clamp gridSize before the write, so
  // the body carries the STORED value + the replaced-number flag — a rig that
  // posts 160 learns 150 without a follow-up GET. The existing {message, map}
  // fields ride unchanged; gridSize/clamped are added.
  res.status(201).json({
    ...saveResponse(body, normalizedCreate.mapData, 'Map created successfully'),
    map: createdMap,
  });
}));

// ─── Faerûn world-atlas carving (plan .opencode/plans/faerun-world-map.md) ───
// The canonical world map lives server-side as an atlas document
// (public/data/world-maps/faerun-world.json): one exact-scale (6 mi/hex)
// terrain/pois/roads/rivers source spanning the civilized world, far too
// large for any browser to render as one board. A carve slices a named
// preset or a custom {col, row, rows} window (cols = the SQUARE law
// hexColsForSquare(rows), plan hex-offset-rectangular-map.md §5=C) out of the
// atlas and produces a NORMAL campaign outdoor map document, so every existing
// lane (render, travel, SSE, editor, 3D) handles sections without ever
// knowing the atlas exists. Sections overlap by preset design.

// ESM has no __dirname (vitest shims it, Node does not — the live boot
// crashed on it once); resolve from this module's file URL instead.
const WORLD_MAPS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/data/world-maps');

// Pure slice: re-key terrain/pois/roads/rivers from atlas OFFSET coordinates
// into a local 0-based window. Roads with fewer than two hexes inside the
// window are dropped — RoadLayer needs ≥2 hexes to draw a path, and a one-hex
// stub would render as nothing while still riding the doc.
export function carveAtlasWindow(atlas, window) {
  const { col: col0, row: row0, cols, rows } = window;
  const inWindow = (col, row) => col >= col0 && col < col0 + cols && row >= row0 && row < row0 + rows;
  const localKey = (col, row) => `${col - col0},${row - row0}`;
  const parseKey = (key) => {
    const parts = key.split(',').map(Number);
    return parts.length === 2 && Number.isInteger(parts[0]) && Number.isInteger(parts[1])
      ? { col: parts[0], row: parts[1] }
      : null;
  };

  const terrain = {};
  for (const [key, id] of Object.entries(atlas.terrain ?? {})) {
    const point = parseKey(key);
    if (point && inWindow(point.col, point.row)) terrain[localKey(point.col, point.row)] = id;
  }

  const pois = (atlas.pois ?? [])
    .filter((poi) => inWindow(poi.col, poi.row))
    .map((poi) => ({ ...poi, col: poi.col - col0, row: poi.row - row0 }));

  const roads = (atlas.roads ?? [])
    .map((road) => {
      const hexes = (road.hexes ?? []).flatMap((key) => {
        const point = parseKey(key);
        return point && inWindow(point.col, point.row) ? [localKey(point.col, point.row)] : [];
      });
      return hexes.length >= 2 ? { id: road.id, hexes } : null;
    })
    .filter(Boolean);

  const rivers = (atlas.rivers ?? []).flatMap((key) => {
    const point = parseKey(key);
    return point && inWindow(point.col, point.row) ? [localKey(point.col, point.row)] : [];
  });

  return { terrain, pois, roads, rivers };
}

// Read the published atlas + its preset table; { error } when either is absent.
function readWorldAtlasSource() {
  const sectionsFile = path.join(WORLD_MAPS_DIR, 'faerun-sections.json');
  if (!fs.existsSync(sectionsFile)) {
    return { error: 'No world-map atlas sections are published — public/data/world-maps/faerun-sections.json is missing' };
  }
  const sections = JSON.parse(fs.readFileSync(sectionsFile, 'utf-8'));
  const atlasFile = path.join(WORLD_MAPS_DIR, `${sections.atlas}.json`);
  if (!fs.existsSync(atlasFile)) {
    return { error: `World-map atlas "${sections.atlas}" is missing from public/data/world-maps` };
  }
  return { sections, atlas: JSON.parse(fs.readFileSync(atlasFile, 'utf-8')) };
}

// Resolve the carve window from a preset id or a custom {col, row, rows}.
function resolveCarveWindow(body, sections) {
  if (body.preset !== undefined) {
    const section = (sections.sections ?? []).find((s) => s.id === body.preset);
    if (!section) {
      return {
        error: `Unknown world-map section "${body.preset}" — available: ${(sections.sections ?? []).map((s) => s.id).join(', ')}`,
      };
    }
    return { presetSection: section, window: { col: section.col, row: section.row, rows: section.rows } };
  }
  const { col, row, rows } = body;
  if (!Number.isInteger(col) || !Number.isInteger(row) || !Number.isInteger(rows)) {
    return { error: 'Carving a custom window needs integer col, row and rows — or pass a preset id' };
  }
  // The offset (odd-r) rectangle tiling has a 2-ROW PERIOD: translating the
  // stored keys by an odd row shift flips every row's half-hex stagger, which
  // shears the local frame against the source projection and FRAGMENTS the
  // stored river/road chains (owner bug report 2026-12-08 — the Icewind Dale
  // carve at odd row 13 rendered one river as 59 disconnected stubs). Even
  // row shifts are exact lattice translations; odd ones are not expressible
  // in any integer offset labeling, so the seam refuses them by name.
  if (row % 2 !== 0) {
    return { error: `Carving needs an EVEN row — the offset lattice's rectangle tiling has a 2-row period, and an odd row shift shears the board and fragments stored river/road chains (got row ${row})` };
  }
  return { window: { col, row, rows } };
}

// Name gates shared with the create lane, in one plain-English refusal.
function carveNameError(name, mapsDir) {
  if (!name || name.trim() === '') return 'Map name is required';
  if (toKebabCase(name.trim()) === '') return 'Map name must contain letters or numbers';
  if (fs.existsSync(path.join(mapsDir, sanitizeMapName(name)))) return 'A map with that name already exists';
  return null;
}

// displayName precedence: authored body displayName, then the preset's, then
// the raw name (mirrors createDisplayName's authored-wins law).
function carveDisplayName(body, presetSection, name) {
  if (typeof body.displayName === 'string' && body.displayName.trim() !== '') return body.displayName.trim();
  if (presetSection?.displayName) return presetSection.displayName;
  return name.trim();
}

function carveWindowBoundsError(window, atlas) {
  if (window.col < 0 || window.row < 0
    || window.col + window.cols > atlas.hexCols || window.row + window.rows > atlas.hexRows) {
    return `Section window (${window.col},${window.row}) of ${window.cols}×${window.rows} hexes falls outside the atlas (${atlas.hexCols}×${atlas.hexRows})`;
  }
  return null;
}

// POST /api/campaigns/:campaign/maps/carve — GM-only, mirrors the create
// lane's gates (name/kebab/dupe/bounds/row-shape) and its publish. The carved
// doc is an ordinary outdoor map: gridSize rows, cols = the SQUARE law
// hexColsForSquare(rows) (owner ruling 2026-12-08), party centred, zoom/pan
// at the create defaults so the mount auto-fit stamps the view.
router.post('/api/campaigns/:campaign/maps/carve', asyncHandler((req, res) => {
  const { campaign } = req.params;
  const body = req.body || {};
  // Refusal-audit law (bug-carve-create-refusals-unaudited): every refused
  // carve stamps exactly ONE write_rejected row through the shared seam,
  // mirroring the whole-doc PUT lane — never a success. Nothing above or
  // below a refusal writes, so each branch can stamp at the refusal itself.
  if (!refuseUnlessGm(req, res)) {
    auditWriteRejected(refusalAuditTarget(campaign, body.name), 'Access denied: GM-only feature', 'gm-guard');
    return;
  }

  const source = readWorldAtlasSource();
  if (source.error) return res.status(404).json({ error: source.error });

  const resolved = resolveCarveWindow(body, source.sections);
  if (resolved.error) {
    auditWriteRejected(refusalAuditTarget(campaign, body.name), resolved.error);
    return res.status(400).json({ error: resolved.error });
  }

  const window = { ...resolved.window, cols: hexColsForSquare(resolved.window.rows) };
  if (window.rows < 5 || window.rows > 150) {
    const rowsRangeError = `Section rows must be 5-150 (got ${window.rows}) — a carved section is a normal outdoor map and keeps the engine's grid bounds`;
    auditWriteRejected(refusalAuditTarget(campaign, body.name), rowsRangeError);
    return res.status(400).json({ error: rowsRangeError });
  }
  const boundsError = carveWindowBoundsError(window, source.atlas);
  if (boundsError) {
    auditWriteRejected(refusalAuditTarget(campaign, body.name), boundsError);
    return res.status(400).json({ error: boundsError });
  }

  const name = body.name;
  const mapsDir = campaignMapsDir(campaign);
  if (!fs.existsSync(mapsDir)) {
    fs.mkdirSync(mapsDir, { recursive: true });
  }
  const nameError = carveNameError(name, mapsDir);
  if (nameError) {
    auditWriteRejected(refusalAuditTarget(campaign, name), nameError);
    return res.status(400).json({ error: nameError });
  }

  const fileName = sanitizeMapName(name);
  const filePath = path.join(mapsDir, fileName);

  const sliced = carveAtlasWindow(source.atlas, window);
  const mapData = {
    displayName: carveDisplayName(body, resolved.presetSection, name),
    name: toKebabCase(name.trim()),
    type: 'outdoor',
    // Atlas-derivation stamp (plan map-resize.md): a carved section sits
    // edge-to-edge on the shared atlas — the resize lane refuses stamped docs
    // (growing one would invent geography the atlas does not hold).
    worldAtlas: source.sections.atlas,
    gridSize: window.rows,
    hexCols: window.cols,
    // A carved section keeps the atlas's PUBLISHED scale — the sections doc's
    // top-level miPerHex (generated from the same master scale as the atlas
    // file), so a re-generated atlas at a new scale carves docs that follow
    // the data instead of a stale constant.
    miPerHex: source.sections.miPerHex,
    terrain: sliced.terrain,
    pois: sliced.pois,
    rivers: sliced.rivers,
    roads: sliced.roads,
    zoom: 1,
    panX: 0,
    panY: 0,
    partyPosition: centrePartyPosition(window.rows, window.cols),
  };

  const rowsError = outdoorRowsShapeError(mapData);
  if (rowsError) {
    console.log(`[maps] BLOCKED POST ${campaign} (carve "${name}") — ${rowsError}`);
    auditWriteRejected({ campaign, mapName: slugFromFileName(fileName) }, rowsError);
    return res.status(400).json({ error: rowsError });
  }
  // POI story-binding shape guard (map-campaign-weave): the carve slice
  // spreads the atlas POI rows verbatim (bindings included), so a poisoned
  // atlas row must not propagate into the carved doc either.
  const carvePoiBindingError = poiBindingShapeError(mapData);
  if (carvePoiBindingError) {
    console.log(`[maps] BLOCKED POST ${campaign} (carve "${name}") — ${carvePoiBindingError}`);
    auditWriteRejected({ campaign, mapName: slugFromFileName(fileName) }, carvePoiBindingError);
    return res.status(400).json({ error: carvePoiBindingError });
  }
  if (refuseCreateBoundsError(res, campaign, name, mapData, true)) return;

  fs.writeFileSync(filePath, JSON.stringify(mapData, null, 2));

  const createdMap = { name: name.trim(), fileName, slug: slugFromFileName(fileName) };
  publish(`maps-list-${campaign}`, { action: 'created', map: createdMap }, campaign);
  res.status(201).json({
    ...saveResponse(mapData, mapData, 'Map carved successfully'),
    map: createdMap,
  });
}));

// ─── World-map overview regeneration ─────────────────────────────────────────
// Section presets are CARVED from the atlas on demand, but the whole-plate
// overview is COPIED into campaigns (seed hook at creation, cold copies for
// existing ones). A copy goes stale the moment the master is re-generated, and
// there was no way to refresh it short of deleting the map by hand. This lane
// re-publishes the canonical overview document into the campaign, replacing the
// geography the atlas owns (terrain/pois/roads/rivers/grid size) and keeping
// everything the campaign authored on top of it — its name and description, the
// stored view and its fit stamp, where the party stands, marching order, weather
// and travel state.
//
// Exported because the campaign-creation seed hook (campaigns-admin.js) writes
// the SAME file: one definition of "where the published world map lives and what
// it is called in a campaign", so the two lanes can never drift.
export const WORLD_OVERVIEW_FILE = path.join(WORLD_MAPS_DIR, 'faerun-overview.json');
export const WORLD_OVERVIEW_MAP_FILE = 'faerun-overview.json';

// The atlas id for the derivation stamp (plan map-resize.md) — read from the
// published sections document (the atlas file itself is never loaded on these
// lanes). BOTH overview-copy lanes stamp it — the campaign seed hook and the
// world-map refresh below — so every atlas-derived document a campaign receives
// carries the resize lock (the refresh lane self-heals a legacy unstamped copy).
// null when the sections document is absent/unreadable: the lanes then log
// loudly and proceed WITHOUT the stamp — an unstamped overview is resizable, a
// best-effort lock for docs the lanes cannot identify, never a silent
// fabrication (the no-fallback law's honest-degradation arm).
export function readWorldAtlasId() {
  try {
    const sectionsFile = path.join(WORLD_MAPS_DIR, 'faerun-sections.json');
    if (!fs.existsSync(sectionsFile)) return null;
    const sections = JSON.parse(fs.readFileSync(sectionsFile, 'utf-8'));
    return typeof sections.atlas === 'string' && sections.atlas !== '' ? sections.atlas : null;
  } catch (e) {
    console.error('[maps] world-atlas id read failed — the resize lock cannot be stamped:', e);
    return null;
  }
}

// The keys the world atlas owns. Every OTHER top-level key of the campaign's
// existing document is campaign-authored state and carries through untouched.
// miPerHex rides the geography set (2026-12-08 canonical-shape change): the
// overview's 24 mi/hex scale is published atlas metadata (the master doc
// carries it), so a refresh re-states it exactly like the terrain it scales.
const WORLD_OVERVIEW_GEOGRAPHY_KEYS = ['gridSize', 'hexCols', 'miPerHex', 'terrain', 'pois', 'rivers', 'roads'];

router.post('/api/campaigns/:campaign/maps/world-map', asyncHandler((req, res) => {
  const { campaign } = req.params;
  if (!refuseUnlessGm(req, res)) return;

  if (!fs.existsSync(WORLD_OVERVIEW_FILE)) {
    return res.status(404).json({
      error: 'No world-map overview is published — public/data/world-maps/faerun-overview.json is missing. Re-run scripts/generate-faerun-world-map.mjs.',
    });
  }
  const canonical = JSON.parse(fs.readFileSync(WORLD_OVERVIEW_FILE, 'utf-8'));

  const mapsDir = campaignMapsDir(campaign);
  if (!fs.existsSync(mapsDir)) fs.mkdirSync(mapsDir, { recursive: true });
  const filePath = path.join(mapsDir, WORLD_OVERVIEW_MAP_FILE);
  const existing = fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf-8')) : null;

  // Published geography wins; campaign state survives. A brand-new copy takes
  // the canonical document verbatim (fit stamp included, so the mount settles
  // on the fitted view instead of re-fitting and re-dirtying the envelope).
  const mapData = existing
    ? { ...existing, ...Object.fromEntries(WORLD_OVERVIEW_GEOGRAPHY_KEYS.map((key) => [key, canonical[key]])) }
    : { ...canonical };
  // Atlas-derivation stamp (plan map-resize.md): the overview is a COPY of the
  // published atlas plate — the resize lane refuses stamped docs (its grid
  // edges already sit on atlas sections this campaign does not hold). A legacy
  // unstamped copy self-heals here on the first refresh.
  const atlasId = readWorldAtlasId();
  if (atlasId) mapData.worldAtlas = atlasId;

  const rowsError = outdoorRowsShapeError(mapData);
  if (rowsError) {
    console.log(`[maps] BLOCKED POST ${campaign} (world-map) — ${rowsError}`);
    return res.status(400).json({ error: rowsError });
  }
  // POI story-binding shape guard (map-campaign-weave) — the refresh lane's
  // twin: the published atlas POIs ride verbatim, police them like every
  // other pois-carrying write.
  const worldPoiBindingError = poiBindingShapeError(mapData);
  if (worldPoiBindingError) {
    console.log(`[maps] BLOCKED POST ${campaign} (world-map) — ${worldPoiBindingError}`);
    return res.status(400).json({ error: worldPoiBindingError });
  }

  fs.writeFileSync(filePath, JSON.stringify(mapData, null, 2));

  const map = {
    name: mapData.displayName,
    fileName: WORLD_OVERVIEW_MAP_FILE,
    slug: slugFromFileName(WORLD_OVERVIEW_MAP_FILE),
  };
  // A campaign that never got the seed hook gains the map; one that had it keeps
  // its row and just sees new geography. Both publish so the list is honest.
  if (!existing) publish(`maps-list-${campaign}`, { action: 'created', map }, campaign);
  // A board already open on the world map adopts the new geography live.
  publish(`map-data-${campaign}-${map.slug}`, mapData, campaign);
  res.status(existing ? 200 : 201).json({
    ...saveResponse(mapData, mapData, existing ? 'World map refreshed from the atlas' : 'World map added from the atlas'),
    map,
  });
}));

// ─── Directional map resize (plan .opencode/plans/map-resize.md) ────────────
// Indoor resize overlay shift — overlay rows are grid-addressed
// (startGridX/startGridY) and board-scoped by their `mapName` slug, so a
// resized board must carry them along or zones strand at pre-resize
// coordinates. Mutates the campaign overlay store through the SAME seam the
// spell-overlay route uses (direct Map mutation + markDirty, which rides the
// debounced cache→disk write), then republishes through the existing action
// vocabulary: a board-scoped `clear` followed by an `add` of the shifted
// survivors (only when the map actually carries rows), so every mounted board
// converges. Fail-safe doctrine (the token-art prune's): an overlay-store
// failure never fails the resize — the document write already succeeded and a
// stranded zone is recoverable cosmetic debt (Clear-All / re-place), so every
// error is console.error'd, never silent.
// Shift ONE overlay row by the resize delta. Returns { row, changed, pruned }:
// a malformed row rides through untouched (changed:false), a row shifted out of
// a SHRUNK board is pruned, anything else carries the shifted coordinates.
function shiftOverlayRow(row, dCol, dRow, isShrink, gridSize) {
  if (!Number.isFinite(row.startGridX) || !Number.isFinite(row.startGridY)) {
    return { row, changed: false, pruned: false };
  }
  const gx = row.startGridX + dCol;
  const gy = row.startGridY + dRow;
  if (isShrink && (gx < 0 || gx >= gridSize || gy < 0 || gy >= gridSize)) {
    return { row, changed: true, pruned: true };
  }
  return {
    row: { ...row, startGridX: gx, startGridY: gy },
    changed: gx !== row.startGridX || gy !== row.startGridY,
    pruned: false,
  };
}

function shiftSpellOverlaysForResize({ campaign, mapSlug, direction, amount, mode, gridSize }) {
  try {
    const rows = spellOverlayData.get(campaign);
    if (!Array.isArray(rows) || rows.length === 0) return;
    const isMine = (row) => row && row.mapName === mapSlug;
    const mine = rows.filter(isMine);
    if (mine.length === 0) return;
    const { dCol, dRow } = resizeContentShift(direction, amount, mode);
    const isShrink = mode === 'shrink';
    const survivors = [];
    let changed = false;
    for (const row of mine) {
      const result = shiftOverlayRow(row, dCol, dRow, isShrink, gridSize);
      if (result.changed) changed = true;
      if (!result.pruned) survivors.push(result.row);
    }
    if (!changed) return;
    spellOverlayData.set(
      campaign,
      rows.filter((row) => !isMine(row)).concat(survivors),
    );
    markDirty(campaign);
    publish(`spell-overlay-${campaign}`, { action: 'clear', mapName: mapSlug }, campaign);
    if (survivors.length > 0) {
      publish(`spell-overlay-${campaign}`, { action: 'add', overlays: survivors, mapName: mapSlug }, campaign);
    }
  } catch (e) {
    console.error(`[maps] resize overlay shift failed for ${campaign}/${mapSlug}:`, e);
  }
}

// POST /api/campaigns/:campaign/maps/:mapname/resize — GM-only. Grow or shrink
// the map's board toward a diagonal corner (NE/SE/SW/NW), the way a GM extends
// a hallway northward: one direction, two axes, the board stays square and the
// data file's grid is renumbered to match. The PURE MODULE
// (src/services/maps/mapResize.js) is the one authority for the transform —
// every validation (direction/mode enums, the hex even-amount lattice law,
// grid bounds, the atlas lock, the journey gate) plus the per-kind lane
// renumbering lives there; this route stays thin: load → resize → output
// guards → write → publish.
//
// The output guards are the module-bug backstop: the resized document is a
// pure shift of a stored (already-guarded) document, so the canonical
// write-lane guards must never fire — if one does, the module has a bug and
// the route fails LOUD (500 + console.error), never writing silently.
router.post('/api/campaigns/:campaign/maps/:mapname/resize', asyncHandler((req, res) => {
  const { campaign, mapname } = req.params;
  const body = req.body || {};
  // Refusal-audit law (the carve/create precedent): every refused write on this
  // lane stamps exactly ONE write_rejected row — never a success. A 404 on a
  // missing document is a MISS (the read lanes' idiom), not a refused write —
  // no document was touched and there is nothing to name beyond the path.
  if (!refuseUnlessGm(req, res)) {
    auditWriteRejected(refusalAuditTarget(campaign, mapname), 'Access denied: GM-only feature', 'gm-guard');
    return;
  }

  const mapsDir = campaignMapsDir(campaign);
  const fileName = resolveMapFileName(mapsDir, mapname);
  const filePath = path.join(mapsDir, fileName);
  const storedData = readStoredMapDocument(filePath);
  if (!storedData) {
    return res.status(404).json({ error: 'Map not found' });
  }

  const audit = { campaign, mapName: slugFromFileName(fileName) };
  const { direction, amount, mode } = body;
  const result = resizeMapDocument(storedData, { direction, amount, mode });
  if (result.error) {
    console.log(`[maps] BLOCKED POST ${campaign} (resize "${fileName}") — ${result.error}`);
    auditWriteRejected(audit, result.error);
    return res.status(400).json({ error: result.error });
  }
  const mapData = result.mapData;

  // Kind-appropriate output guards (see the route header).
  const kind = mapDocKind(storedData, {});
  const guardError = kind === 'outdoor'
    ? (outdoorRowsShapeError(mapData) || poiBindingShapeError(mapData) || outdoorTerrainBoundsError(mapData))
    : kind === 'settlement'
      ? settlementRowsShapeError(mapData)
      : indoorWallsBoundsError(mapData);
  if (guardError) {
    console.error(`[maps] resize produced an invalid document for ${fileName} — refusing (server bug):`, guardError);
    return res.status(500).json({ error: 'Resize produced an invalid map document — refused (server bug).' });
  }

  fs.writeFileSync(filePath, JSON.stringify(mapData, null, 2));

  // Indoor spell-overlay shift (see the helper's comment). Hex and settlement
  // boards have no overlay placement lane — nothing to shift there.
  if (kind === 'indoor') {
    shiftSpellOverlaysForResize({
      campaign,
      mapSlug: slugFromFileName(fileName),
      direction,
      amount,
      mode,
      gridSize: mapData.gridSize,
    });
  }

  // Broadcast map-data so open boards adopt the new geography live (the
  // world-map refresh precedent). The open boards' autosave CONVERGES rather
  // than reverts: the hex lane adopts hexCols + the resize-travelState seam
  // (useHexMapSSESync), the indoor lane adopts the shifted lanes (useSSESync),
  // the settlement lane replaces the whole document (useSettlementMapLoader).
  const eventMapName = slugFromFileName(fileName);
  publish(`map-data-${campaign}-${eventMapName}`, mapData, campaign);

  // Hex travelState seam: the resize shifts travelState's hex lanes
  // (destination / journey trail) INSIDE the document, but an open hex board's
  // save ref still holds the pre-resize bytes — its 1s-autosave settle would
  // write them back over the resize. A SEPARATE event key (never a marker
  // inside the map-data frame — that would leak into the settlement loader's
  // baseline and its players-flush PUT body → unknown-field 400) carries the
  // shifted travelState to the hex loader's adopt-resized seam. Every other
  // SSE handler filters by its own key and ignores this one.
  if (kind === 'outdoor') {
    publish(`map-resized-${campaign}-${eventMapName}`, {
      travelState: mapData.travelState,
      direction,
      amount,
      mode,
    }, campaign);
  }

  res.status(200).json({
    message: mode === 'grow' ? 'Map grown successfully' : 'Map shrunk successfully',
    gridSize: mapData.gridSize,
    // hexCols is undefined on indoor/settlement docs — JSON.stringify drops the
    // key (the never-invent law).
    hexCols: mapData.hexCols,
    map: { name: mapData.displayName, fileName, slug: eventMapName },
  });
}));

// GET /api/world-maps — published world-map atlases and their carve presets.
// Read-only metadata (names, rects, scale): open to every origin like the
// other read lanes; the atlas terrain itself never ships to clients.
router.get('/api/world-maps', (req, res) => {
  const sectionsFile = path.join(WORLD_MAPS_DIR, 'faerun-sections.json');
  if (!fs.existsSync(sectionsFile)) {
    return res.json({ atlases: [] });
  }
  res.json({ atlases: [JSON.parse(fs.readFileSync(sectionsFile, 'utf-8'))] });
});

// GET /api/campaigns/:campaign/maps/:mapname - Get map data
// Resolves exact fileName/slug first, display names second (resolveMapFileName).
router.get('/api/campaigns/:campaign/maps/:mapname', asyncHandler((req, res) => {
  const { campaign, mapname } = req.params;
  const mapsDir = campaignMapsDir(campaign);
  const fileName = resolveMapFileName(mapsDir, mapname);
  const filePath = path.join(mapsDir, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Map not found' });
  }

  const mapData = pruneRevealedToGrid(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
  // Draft invisibility (campaign-authoring plan Phase 3): non-GM callers get
  // the same 404 an absent map gets — even a name probe confirms nothing.
  if (mapData?.draft === true && !isLocalhost(req)) {
    return res.status(404).json({ error: 'Map not found' });
  }
  res.json(mapData);
}));

// Honest success echo for the whole-doc save (backlog KKK 2026-11-21, twin of
// the PATCH-lane {applied, appliedFields, skipped} doctrine in
// campaigns-changedata.js): the PUT clamps gridSize before writing, so the 200
// body reports the STORED (post-clamp) document value — a client that PUTs 110
// learns 150 without a follow-up GET, and the body never claims a value disk
// does not hold. `clamped` merely flags that a REQUESTED number was replaced.
// A body that omitted the key echoes no gridSize at all (JSON.stringify drops
// undefined), mirroring the never-invent rule; an explicit null echoes null.
// The create lane (LLL backlog 2026-11-21) reuses the same flag law with its
// own message — a create builder always stores a gridSize (absent takes the
// documented default), so its echo always carries the stored value.
const saveResponse = (requestedDoc, storedDoc, message = 'Map saved successfully') => ({
  message,
  gridSize: storedDoc?.gridSize,
  clamped: typeof requestedDoc?.gridSize === 'number'
    && storedDoc?.gridSize !== requestedDoc.gridSize,
});

// Orphaned token-art prune (deferred D shipped 2026-11-22): the /token-image
// upload lane writes images/token-<ts>-<rand>.<ext> under the campaign's
// images/ dir and the placedItems row keeps only that RELATIVE path. Replace
// ("upload over existing art") and "Remove art" both ride this whole-doc PUT,
// which used to leave the superseded file on disk forever. The PUT's single
// save seam now diffs stored rows vs the incoming document and unlinks any
// token upload nothing references anymore.
//
// Naming gate: ONLY the /token-image upload shape `images/token-…<ext>` is a
// prune CANDIDATE — non-token assets (ElderPaladin.png character portraits,
// emoji fallbacks carrying no path at all) can never be named here, and the
// no-slash filename class makes `../../` traversal impossible BY CONSTRUCTION
// (the executor below still normalizes + verifies containment as defense in
// depth against anything unforeseen).
//
// Keep-set: a path still referenced by ANY row of the INCOMING document —
// placedItems (the shared-token case: two rows on one upload), players or
// items — is never pruned, so one row changing its art while another still
// points at the old file keeps that file. A row DELETED from placedItems also
// orphans its upload by the same diff (nothing references it after the save).
// Pure (no fs): returns the deduped relative paths to prune; [] for every
// no-op save, so echo lanes never touch the images dir at all.
const TOKEN_ART_PATTERN = /^images\/token-[^/\\]+?\.(?:png|jpe?g|gif|webp)$/i;
const TOKEN_ART_CANDIDATE_ROWS = ['placedItems'];
const TOKEN_ART_KEEP_ROWS = ['placedItems', 'players', 'items'];

const rowImagePaths = (doc, arrays) => {
  const paths = [];
  for (const key of arrays) {
    const rows = doc?.[key];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (typeof row?.imagePath === 'string') paths.push(row.imagePath);
    }
  }
  return paths;
};

export function orphanedTokenArt(storedData, incomingData) {
  const kept = new Set(rowImagePaths(incomingData, TOKEN_ART_KEEP_ROWS));
  const orphans = [];
  const seen = new Set();
  for (const path_ of rowImagePaths(storedData, TOKEN_ART_CANDIDATE_ROWS)) {
    if (!TOKEN_ART_PATTERN.test(path_) || kept.has(path_) || seen.has(path_)) continue;
    seen.add(path_);
    orphans.push(path_);
  }
  return orphans;
}

// Executes the diff at the save seam. Failures NEVER fail the save (criterion:
// the document write already succeeded — an orphaned file is a disk-hygiene
// miss, not data loss): every unlink error is console.error'd, never silent,
// and the route still answers its normal success shape. campaignImagesDir is
// resolved lazily so no-op saves (empty prune list) never build a path.
function pruneOrphanedTokenArt(campaign, storedData, mapData) {
  const orphans = orphanedTokenArt(storedData, mapData);
  if (orphans.length === 0) return;
  const imagesDir = path.resolve(campaignImagesDir(campaign));
  for (const rel of orphans) {
    const filePath = path.resolve(imagesDir, rel.replace(/^images\//, ''));
    if (!filePath.startsWith(imagesDir + path.sep)) {
      console.error(`[maps] token-art prune REFUSED (outside images dir): ${JSON.stringify(rel)}`);
      continue;
    }
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (e) {
      console.error(`[maps] token-art prune failed for ${rel}:`, e);
    }
  }
}

// DELETE-seam strand sweep (bug-map-delete-regenerate-strand-token-art-forever):
// the save-seam prune above diffs ONE document, so it can only ever name art
// that some still-stored row references. Deleting a map document (and the
// Admin Regenerate roll, whose retired-dungeon delete rides this same route
// through the client's deleteMap) removes the LAST row-set that could name its
// token uploads — after the unlink nothing on disk can ever hand those files
// to the save-seam prune, so they would live forever. Sweep the images dir
// disk-wide instead: candidates are the images/token-* upload files
// themselves (same naming gate, so nested paths, non-upload names and
// dot-directories can never qualify); a candidate survives when ANY remaining
// live document still names its relative path — every map JSON, every
// character file and every data/*.json entity doc (NPC rows carry imagePath
// strings). The keep test is raw-text ON PURPOSE: it covers the shared
// cross-map reference the per-document PUT diff cannot see and works for any
// row shape; log/change-data text living under data/ can only KEEP files,
// never force a deletion. Fail-closed: an unreadable live document aborts the
// whole sweep (an incomplete keep-set must never delete), and — same doctrine
// as the save-seam prune — no disk condition ever fails the delete; every
// error is console.error'd, never silent. Runs AFTER the map unlink so the
// deleted document drops out of the keep set.
function pruneStrandedTokenArt(campaign) {
  try {
    const imagesDir = path.resolve(campaignImagesDir(campaign));
    if (!fs.existsSync(imagesDir)) return;
    const candidates = fs
      .readdirSync(imagesDir)
      .filter((name) => TOKEN_ART_PATTERN.test(`images/${name}`))
      .map((name) => `images/${name}`);
    if (candidates.length === 0) return;
    const campaignRoot = path.dirname(imagesDir);
    const liveDocumentText = (dir) =>
      fs.existsSync(dir)
        ? fs
            .readdirSync(dir)
            .filter((name) => name.endsWith('.json'))
            .map((name) => fs.readFileSync(path.join(dir, name), 'utf-8'))
            .join('\n')
        : '';
    const liveText = [
      liveDocumentText(campaignMapsDir(campaign)),
      liveDocumentText(campaignRoot),
      liveDocumentText(path.join(campaignRoot, 'data')),
    ].join('\n');
    for (const rel of candidates) {
      if (liveText.includes(rel)) continue;
      const filePath = path.resolve(imagesDir, rel.replace(/^images\//, ''));
      if (!filePath.startsWith(imagesDir + path.sep)) {
        console.error(`[maps] token-art prune REFUSED (outside images dir): ${JSON.stringify(rel)}`);
        continue;
      }
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch (e) {
        console.error(`[maps] token-art prune failed for ${rel}:`, e);
      }
    }
  } catch (e) {
    console.error('[maps] token-art strand sweep skipped:', e);
  }
}

// Delta-gated maps-list publish (dungeons-lane follow-on, backlog 2026-12-30):
// the general map-data PUT can stamp, rebind or unbind the OPTIONAL indoor
// `dungeonId` link (dungeonLinkError's law: non-empty string or key ABSENCE —
// the canonical unbind), and the list row folds it — but until now NO
// maps-list frame rode the PUT, so a mounted Dungeons view (Linked Maps,
// anchor options and deep-link resolution all derive from the list rows)
// never learned of a remote stamp without a full page reload. Publish ONLY
// when the stored doc's dungeonId actually changes; wall paints, floor
// styles and every other doc delta stay silent (map-data already carries
// those lanes). Frame per the listFrameAdoption contract: id = the row's
// slug, row = the list-GET projection of the just-saved document
// (mapListRow — the GET builder's own fold, so an adopting consumer never
// merges a drifted row). Extracted as its own seam the way the bounds guards
// ride refusePutBoundsError — the handler's complexity-ceiling law.
function publishDungeonLinkDelta(campaign, fileName, storedData, mapData) {
  if (storedData?.dungeonId === mapData?.dungeonId) return;
  const slug = slugFromFileName(fileName);
  publish(`maps-list-${campaign}`, {
    action: 'updated',
    id: slug,
    row: mapListRow(fileName, mapData, activeMaps.get(campaign) === slug),
  }, campaign);
}

// PUT /api/campaigns/:campaign/maps/:mapname - Save map data
router.put('/api/campaigns/:campaign/maps/:mapname', asyncHandler((req, res) => {
  const { campaign, mapname } = req.params;
  const mapsDir = campaignMapsDir(campaign);
  const fileName = normalizeMapFile(mapname);
  const filePath = path.join(mapsDir, fileName);

  // ONE read of the stored document feeds the kind decision, the
  // players-clobber guard and the authored-name guard below. The kind law
  // (mapDocKind): readable stored type wins; missing/unreadable file falls
  // back to the claimed body type (deny-safe on unknown).
  const storedData = readStoredMapDocument(filePath);
  const kind = mapDocKind(storedData, req.body);
  const isOutdoor = kind === 'outdoor';
  // Audit target naming the map (fileName minus .json) every write_rejected
  // row this refusal lane stamps below carries.
  const audit = { campaign, mapName: slugFromFileName(fileName) };
  if (refuseMapPutUnlessAuthorized(req, res, storedData, kind, audit)) return;

  // Unknown-field guard (owner ruling 2026-11-30): AFTER the authority gates
  // (so the GM-only 403s above stay byte-identical) and BEFORE every write
  // side effect, GM and visitor alike. A body key outside the canonical doc
  // shape — e.g. a nested `view:{zoom,panX,panY}` the loader never reads —
  // refuses with the key names instead of silently 200-ing nothing.
  const unknownFieldError = wholeMapUnknownFieldError(req.body);
  if (unknownFieldError) {
    console.log(`[maps] BLOCKED PUT ${campaign}/${fileName} — ${unknownFieldError}`);
    auditWriteRejected(audit, unknownFieldError);
    return res.status(400).json({ error: unknownFieldError });
  }

  // Erasure guard (backlog 2026-11-12 WY, generalized 2026-11-21): ONE refusal
  // naming EVERY omitted required field — the players-clobber branch that used
  // to short-circuit ahead of it is folded into the indoor set, so a body
  // missing `players` AND `walls` learns both names in one 400 instead of
  // one-per-round-trip. Same omission-vs-null asymmetry per field; nothing on
  // disk is touched on refusal.
  const erasureError = wholeMapErasureError(storedData, req.body, kind);
  if (erasureError) {
    console.log(`[maps] BLOCKED PUT ${campaign}/${fileName} — body without required stored fields would flatten the map document`);
    auditWriteRejected(audit, erasureError);
    return res.status(400).json({ error: erasureError });
  }

  // Create-leg players container-shape gate (fixpass#49 Cat-1): the erasure
  // guard above skips create-via-PUT (no stored doc), and both
  // normalizePlayerIds and playerTokenCoordsError pass players: null through —
  // a hand-crafted {players: null} body on a nonexistent doc used to write
  // players: null to disk. A create body omits `players` (the outdoor lane)
  // or must carry an ARRAY. Runs ONLY on the create leg — the PUT-to-existing
  // lane keeps the erasure guard's players arm byte-identical.
  if (refuseCreatePlayersShape(req, res, storedData, req.body, audit)) return;

  // Kind-aware row-shape register (folded through rawBodyRowsShapeError — the
  // handler's complexity-ceiling law): the weather row rides EVERY kind FIRST
  // (improvement backlog 2027-01-01, cycle 21 — every read face keys off
  // `weather.condition`, so a non-row value stored 200 reads as "unset"
  // everywhere; the top-level allowlist accepts the key on ANY doc and BOTH
  // origins may write it — the visitor party-travel lane), then outdoor AND
  // indoor docs keep the hex register on the raw body (the pre-settlement law
  // — roads/rivers shape). Settlement docs run the settlement register AFTER
  // the grid clamp below, so the bounds arm sees the EFFECTIVE grid (the
  // walls/terrain post-clamp precedent — a body can never persist rows the
  // stored grid cannot render).
  const rowsError = rawBodyRowsShapeError(kind, req.body);
  if (rowsError) {
    console.log(`[maps] BLOCKED PUT ${campaign}/${fileName} — ${rowsError}`);
    auditWriteRejected(audit, rowsError);
    return res.status(400).json({ error: rowsError });
  }

  // POI story-binding shape guard (map-campaign-weave): the same single-rule
  // law as the rows guard above, on the optional binding fields a POI row
  // carries into the entity lanes. Runs on BOTH origins — shape validity, not
  // authority (the visitor lane cannot change `pois` at all: outdoorEditorDelta
  // deep-matches the rows, bindings included).
  const poiBindingError = poiBindingShapeError(req.body);
  if (poiBindingError) {
    console.log(`[maps] BLOCKED PUT ${campaign}/${fileName} — ${poiBindingError}`);
    auditWriteRejected(audit, poiBindingError);
    return res.status(400).json({ error: poiBindingError });
  }

  // The OPTIONAL indoor `dungeonId` link (dungeons-lane plan Phase 1): the
  // same single-rule shape law as the settlementId arm (non-empty string or
  // ABSENT). Runs on BOTH origins — shape validity, not authority (the visitor
  // lane cannot change an indoor doc at all: the indoor PUT is GM-gated).
  const dungeonLinkErr = dungeonLinkError(req.body);
  if (dungeonLinkErr) {
    console.log(`[maps] BLOCKED PUT ${campaign}/${fileName} — ${dungeonLinkErr}`);
    auditWriteRejected(audit, dungeonLinkErr);
    return res.status(400).json({ error: dungeonLinkErr });
  }

  // players[] token-id normalization (backlog 2026-11-04 CQ) — BEFORE the
  // write so the persisted document and the SSE echo below both carry the
  // unique, lowercased-name ids the editor keys on.
  const normalizedPlayers = normalizePlayerIds(req.body);
  if (normalizedPlayers.error) {
    console.log(`[maps] BLOCKED PUT ${campaign}/${fileName} — ${normalizedPlayers.error}`);
    auditWriteRejected(audit, normalizedPlayers.error);
    return res.status(400).json({ error: normalizedPlayers.error });
  }

  // players[] ENTRY-shape guard (backlog 2026-12-06 run BF) — runs on the
  // normalized doc, where every entry is an object carrying an id, so the
  // refusal always names the offending token. A coordinate-less token would
  // persist verbatim and flood the mounted board with NaN render errors.
  const coordsError = playerTokenEntryError(normalizedPlayers.mapData);
  if (coordsError) {
    console.log(`[maps] BLOCKED PUT ${campaign}/${fileName} — ${coordsError}`);
    auditWriteRejected(audit, coordsError);
    return res.status(400).json({ error: coordsError });
  }

  // One canonical gridSize rule for BOTH write lanes (backlog JII 2026-11-21):
  // create clamps 5..150 via clampGridSize, but the whole-doc save stored any
  // integer verbatim (110 lived), so the fog-iteration blow-up the create clamp
  // exists to prevent was reachable through PUT. Same helper, one rule; runs
  // BEFORE pruneRevealedToGrid so cells outside the clamped grid are pruned in
  // the same pass and the SSE echo below carries the stored (clamped) value.
  // Key-absent and explicit-null bodies keep the erasure guard's asymmetry
  // (omission never invents a field; explicit null is the sanctioned clear) —
  // the clamp polices VALUES, not the presence protocol.
  const bodyDoc = normalizedPlayers.mapData;
  const clampedDoc = bodyDoc?.gridSize == null
    ? bodyDoc
    : { ...bodyDoc, gridSize: clampGridForKind(kind)(bodyDoc.gridSize) };

  // Terrain bounds checked against the EFFECTIVE (post-clamp) grid the write
  // is about to store — same seam pruneRevealedToGrid validates against, so a
  // body can never persist terrain the stored grid cannot render. Walls ride
  // the sibling gate (refuseIndoorWallsBounds), the indoor twin — fed by the
  // walls hygiene pass first (dedupe + shrink-prune, see sanitizeIndoorWalls).
  // Settlement docs ride the family's THIRD gate (refuseSettlementRowsBounds):
  // scale + cell-run roads + building rows against the post-clamp document.
  // All gates ride ONE seam call (refusePutBoundsError — the handler's
  // complexity-ceiling law, the refuseCreateBoundsError precedent).
  const wallsDoc = sanitizeIndoorWalls(isOutdoor, clampedDoc, storedData);
  if (refusePutBoundsError(req, res, kind, wallsDoc, audit)) return;

  const mapData = preserveAuthoredNames(
    storedData,
    pruneRevealedToGrid(wallsDoc)
  );

  if (!fs.existsSync(mapsDir)) {
    fs.mkdirSync(mapsDir, { recursive: true });
  }

  fs.writeFileSync(filePath, JSON.stringify(mapData, null, 2));

  // Orphaned token-art prune (deferred D, shipped 2026-11-22): stored rows vs
  // the freshly-saved document — superseded/removed images/token-* uploads
  // nothing references anymore are unlinked here. Runs AFTER the write, never
  // fails the save (see pruneOrphanedTokenArt).
  pruneOrphanedTokenArt(campaign, storedData, mapData);

  // Broadcast map data change for real-time sync
  const eventMapName = fileName.replace(/\.json$/, '');
  publish(`map-data-${campaign}-${eventMapName}`, mapData, campaign);

  // Delta-gated maps-list publish: ONLY an actual dungeonId stamp/rebind/
  // unbind rides a maps-list frame (the helper's law above) — every other
  // doc delta stays on the map-data lane alone.
  publishDungeonLinkDelta(campaign, fileName, storedData, mapData);

  // Honest success echo (backlog KKK 2026-11-21, twin of the PATCH-lane
  // {applied, appliedFields, skipped} doctrine in campaigns-changedata.js):
  // the save lane clamps gridSize before writing, so the 200 body carries the
  // STORED (post-clamp) value — a client that PUTs 160 learns 150 without a
  // follow-up GET. A body that omitted the key echoes no gridSize at all
  // (JSON drops undefined), mirroring the never-invent rule.
  res.json(saveResponse(bodyDoc, mapData));
}));

// Dangling portal-link resolution (backlog 2026-12-05 run BB): mirrors the
// two-face routing resolveMapFileName above uses (and the client probe in
// HexMap.jsx, `m.slug === toKebabCase(linkedMap) || m.name === linkedMap`) —
// a POI link written as a slug ('bb-indoor-sbx') or a display name
// ('BB Indoor Sbx') both resolve to the same file, so both are dangling once
// that file is gone. Only non-empty strings can ever be links (baseline docs
// carry `linkedMap: null` — those rows stay byte-identical).
const poiLinkTargetsFile = (linkedMap, deletedFileName) =>
  typeof linkedMap === 'string' && linkedMap.trim() !== '' && (
    normalizeMapFile(linkedMap.trim()) === deletedFileName ||
    normalizeMapFile(sanitizeMapName(linkedMap.trim())) === deletedFileName
  );

// DELETE-seam dangling-link sweep (backlog 2026-12-05 run BB; extended for
// settlement buildings — settlement-maps plan §3.4): before this sweep
// existed, deleting a linked map only LIVE-HID the Enter badge (fresh
// validity probe) while every stored doc kept the stale `linkedMap` until a GM
// happened to click the hidden badge and the client's lazy clear fired — and
// a mounted tab could even RESURRECT the dangling link by autosaving its stale
// rows. Sweep every OTHER map document in the campaign at delete time: rewrite
// `linkedMap` to `null` — the canonical no-link shape the baseline/seeded rows
// already carry — on the poi-like rows that resolve to the just-deleted file
// (outdoor `pois` AND settlement `buildings`; both link lanes carry the same
// field and the same null-is-unbound law), leave every other field and every
// valid link untouched, and publish each swept document over its `map-data-`
// SSE lane so mounted tabs adopt the honest doc instead of replaying stale
// rows. Same fail-safe doctrine as pruneStrandedTokenArt: no disk condition
// ever fails the delete; every error is console.error'd, never silent.
function sweepDanglingPoiLinks(mapsDir, deletedFileName, campaign) {
  if (!fs.existsSync(mapsDir)) return;
  let names;
  try {
    // Same plain-readdir idiom as pruneStrandedTokenArt: a stray *.json
    // DIRECTORY simply fails the parse below and is skipped with a warning.
    names = fs.readdirSync(mapsDir);
  } catch (e) {
    console.error('[maps] dangling POI-link sweep could not read the maps directory:', e);
    return;
  }
  const sweepRows = (rows) => {
    const swept = rows.map(row => {
      if (!row || !poiLinkTargetsFile(row.linkedMap, deletedFileName)) return row;
      return { ...row, linkedMap: null };
    });
    return swept.every((row, i) => row === rows[i]) ? null : swept;
  };
  for (const name of names) {
    if (!name.endsWith('.json') || name === deletedFileName) continue;
    const filePath = path.join(mapsDir, name);
    let doc;
    try {
      doc = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch (e) {
      console.error(`[maps] dangling POI-link sweep skipped unreadable map document ${name}:`, e);
      continue;
    }
    let changed = false;
    for (const lane of ['pois', 'buildings']) {
      if (!Array.isArray(doc[lane])) continue;
      const swept = sweepRows(doc[lane]);
      if (swept) {
        doc[lane] = swept;
        changed = true;
      }
    }
    if (!changed) continue;
    try {
      fs.writeFileSync(filePath, JSON.stringify(doc, null, 2));
    } catch (e) {
      console.error(`[maps] dangling POI-link sweep failed to save ${name}:`, e);
      continue;
    }
    publish(`map-data-${campaign}-${slugFromFileName(name)}`, doc, campaign);
  }
}

// DELETE /api/campaigns/:campaign/maps/:mapname - Delete a map
router.delete('/api/campaigns/:campaign/maps/:mapname', asyncHandler((req, res) => {
  const { campaign, mapname } = req.params;
  if (!refuseUnlessGm(req, res)) return;
  const mapsDir = campaignMapsDir(campaign);
  const fileName = normalizeMapFile(mapname);
  const filePath = path.join(mapsDir, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Map not found' });
  }

  fs.unlinkSync(filePath);

  // The last row-set that could name this map's token uploads just went with
  // the document — sweep the images disk-wide so nothing is stranded forever
  // (Admin Regenerate inherits this through the same route). Never fails the
  // delete; see pruneStrandedTokenArt.
  pruneStrandedTokenArt(campaign);

  // Proactive dangling-link sweep (run BB backlog): null every surviving
  // document's POIs' `linkedMap` that still portals into the just-deleted file
  // before any tab can lazy-repair or resurrect them. Runs AFTER the unlink so
  // the deleted document is out of the keep set; never fails the delete.
  sweepDanglingPoiLinks(mapsDir, fileName, campaign);

  // If this was the active map, clear it. Reconcile BOTH sources of truth:
  // the in-memory activeMaps (written by /activate) AND the persisted '__map__'
  // change-data key, which the GM row-Open force-stamp in MapContextSync writes
  // WITHOUT ever touching activeMaps — otherwise deleting a merely-Opened map
  // ghosts '__map__' on disk forever (replayed to every tab on SSE connect).
  const mapKey = fileName.replace(/\.json$/, '');
  const wasActive = activeMaps.get(campaign) === mapKey;
  const wasStamped = characterChangeData.get(campaign)?.__map__?.activeMapName === mapKey;
  if (wasActive) {
    activeMaps.delete(campaign);
  }
  if (wasActive || wasStamped) {
    stampActiveMapContext(campaign, null);
    // map-activate null face (twin of the /deactivate publish): every open tab
    // disarms its activeMapName over SSE. Without it a GM tab that learned of a
    // prior activation stays armed on the deleted file and its MapContextSync
    // force-stamp can resurrect the ghost '__map__' on the next transition
    // (resurrection vector named in App.jsx handleMapActivateEvent).
    publish(`map-activate-${campaign}`, { activeMap: null }, campaign);
  }

  // Broadcast maps list change (retire-by-slug identity).
  publish(`maps-list-${campaign}`, { action: 'deleted', id: mapKey }, campaign);

  res.json({ message: 'Map deleted successfully' });
}));

// PUT /api/campaigns/:campaign/maps/:mapname/rename - Rename a map
router.put('/api/campaigns/:campaign/maps/:mapname/rename', asyncHandler((req, res) => {
  const { campaign, mapname } = req.params;
  // Body guard mirrors the create lane and the carve sibling: a PUT with no
  // body (Express leaves req.body undefined) must fall through to the existing
  // named `New map name is required` 400, never crash with a raw TypeError 500
  // (bug-maps-rename-description-nobody-500).
  const { newName } = req.body || {};
  if (!refuseUnlessGm(req, res)) return;

  if (!newName || newName.trim() === '') {
    return res.status(400).json({ error: 'New map name is required' });
  }

  // Same empty-kebab gate as POST create (:264) — renaming INTO an empty
  // handle would just move the file onto the undeletable `.json` dotfile slug
  // (bug-map-name-empty-kebab).
  if (toKebabCase(newName.trim()) === '') {
    return res.status(400).json({ error: 'Map name must contain letters or numbers' });
  }

  const mapsDir = campaignMapsDir(campaign);
  const oldFileName = normalizeMapFile(mapname);
  const oldFilePath = path.join(mapsDir, oldFileName);
  const newFileName = sanitizeMapName(newName.trim());
  const newFilePath = path.join(mapsDir, newFileName);

  if (!fs.existsSync(oldFilePath)) {
    return res.status(404).json({ error: 'Map not found' });
  }

  if (fs.existsSync(newFilePath) && oldFileName !== newFileName) {
    return res.status(400).json({ error: 'A map with that name already exists' });
  }

  // Read existing data and update name
  const mapData = JSON.parse(fs.readFileSync(oldFilePath, 'utf-8'));
  mapData.displayName = newName.trim();
  mapData.name = toKebabCase(newName.trim());

  // Write with new name, delete old file
  fs.writeFileSync(newFilePath, JSON.stringify(mapData, null, 2));

  if (oldFileName !== newFileName) {
    fs.unlinkSync(oldFilePath);
  }

  // Update active map in memory if this was the active map (same dual-source
  // reconcile as the DELETE route: the persisted '__map__' key may carry the
  // old slug from a MapContextSync Open force-stamp even when activeMaps
  // never learned about it — without this the rename ghosts the old slug).
  const oldKey = oldFileName.replace(/\.json$/, '');
  const newKey = newFileName.replace(/\.json$/, '');
  if (activeMaps.get(campaign) === oldKey) {
    activeMaps.set(campaign, newKey);
    stampActiveMapContext(campaign, newKey);
  } else if (characterChangeData.get(campaign)?.__map__?.activeMapName === oldKey) {
    stampActiveMapContext(campaign, newKey);
  }

  // Broadcast maps list change (renamed: id is the OLD slug, the row carries
  // the new one — listFrameAdoption contract).
  publish(`maps-list-${campaign}`, {
    action: 'renamed',
    id: oldKey,
    row: {
      name: mapData.displayName,
      fileName: newFileName,
      slug: newKey,
      draft: mapData.draft === true || undefined,
    }
  }, campaign);

  res.json({
    message: 'Map renamed successfully',
    map: { name: newName.trim(), fileName: newFileName, slug: slugFromFileName(newFileName) }
  });
}));

// PUT /api/campaigns/:campaign/maps/:mapname/activate - Activate a map
router.put('/api/campaigns/:campaign/maps/:mapname/activate', asyncHandler((req, res) => {
  const { campaign, mapname } = req.params;
  if (!refuseUnlessGm(req, res)) return;
  const mapsDir = campaignMapsDir(campaign);
  const fileName = normalizeMapFile(mapname);
  const filePath = path.join(mapsDir, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Map not found' });
  }

  // Draft maps are never table-visible: approve in the Campaign Builder first
  // (campaign-authoring plan Phase 3 — "players only ever see an activated,
  // approved map"). 409 so the GM UI can offer the approve-and-activate path.
  const stored = readStoredMapDocument(filePath);
  if (stored?.draft === true) {
    return res.status(409).json({ error: 'That map is still a draft — approve it before activating.' });
  }

  const mapKey = fileName.replace(/\.json$/, '');
  activeMaps.set(campaign, mapKey);
  stampActiveMapContext(campaign, mapKey);

  // Broadcast activation change
  publish(`map-activate-${campaign}`, { activeMap: mapKey }, campaign);
  publish(`maps-list-${campaign}`, { action: 'activated', activeMap: mapKey }, campaign);

  res.json({ message: 'Map activated successfully', activeMap: mapKey });
}));

// PUT /api/campaigns/:campaign/maps/:mapname/deactivate - Deactivate a map
// (backlog 2026-11-04 CQ: the list had ACTIVATE but no DEACTIVATE — a GM stuck
// with a wrong active map had to delete+recreate the file or restart the server,
// the only null-reset of the memory-only activeMaps). Mirrors /activate at
// every seam: GM-only gate, normalizeMapFile resolution, activeMaps + '__map__'
// (via stampActiveMapContext, same clear the delete lane performs at :481-483)
// and the twin map-activate / maps-list publishes so every open tab adopts
// activeMap: null over SSE without a reload.
router.put('/api/campaigns/:campaign/maps/:mapname/deactivate', asyncHandler((req, res) => {
  const { campaign, mapname } = req.params;
  if (!refuseUnlessGm(req, res)) return;
  const mapsDir = campaignMapsDir(campaign);
  const fileName = normalizeMapFile(mapname);
  const filePath = path.join(mapsDir, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Map not found' });
  }

  const mapKey = fileName.replace(/\.json$/, '');
  const currentActive = activeMaps.get(campaign) || null;
  // Honest refusal, zero writes: deactivating a non-active map must never
  // blank the real active map (the memory dict only ever holds one entry per
  // campaign, so a blind delete would silently corrupt the list's isActive).
  if (currentActive !== mapKey) {
    return res.status(409).json({
      error: currentActive
        ? `"${mapKey}" is not the active map — "${currentActive}" stays active.`
        : `"${mapKey}" is not the active map — no map is currently active.`,
      activeMap: currentActive,
    });
  }

  activeMaps.delete(campaign);
  stampActiveMapContext(campaign, null);

  // Broadcast deactivation change (same channels/shape as activation —
  // activeMap: null is the deactivate face both subscribers already parse)
  publish(`map-activate-${campaign}`, { activeMap: null }, campaign);
  publish(`maps-list-${campaign}`, { action: 'deactivated', activeMap: null, map: mapKey }, campaign);

  res.json({ message: 'Map deactivated successfully', activeMap: null });
}));

// GET /api/campaigns/:campaign/active-map - Get the active map name
router.get('/api/campaigns/:campaign/active-map', asyncHandler((req, res) => {
  const { campaign } = req.params;
  const activeMapName = activeMaps.get(campaign) || null;
  res.json({ activeMapName });
}));

// PUT /api/campaigns/:campaign/maps/:mapname/description - Update map description
router.put('/api/campaigns/:campaign/maps/:mapname/description', asyncHandler((req, res) => {
  const { campaign, mapname } = req.params;
  // Body guard mirrors the create lane and the carve sibling (a no-body PUT
  // leaves req.body undefined — an unguarded destructure crashes with a raw
  // TypeError 500, bug-maps-rename-description-nobody-500). The guard alone is
  // NOT enough here: an absent `description` would fall through to the
  // `description || ''` write below and silently CLEAR the stored description —
  // a state write from a malformed request. Field PRESENCE is the contract: an
  // explicit `{description: ''}` is the tested clear face; an absent field
  // (no-body, or `{}` behind the guard) is a named client error, refused
  // before any write.
  const { description } = req.body || {};
  if (!refuseUnlessGm(req, res)) return;

  if (description === undefined) {
    return res.status(400).json({ error: 'Map description is required' });
  }

  const mapsDir = campaignMapsDir(campaign);
  const fileName = normalizeMapFile(mapname);
  const filePath = path.join(mapsDir, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Map not found' });
  }

  const mapData = pruneRevealedToGrid(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  mapData.description = description || '';
  fs.writeFileSync(filePath, JSON.stringify(mapData, null, 2));

  // Broadcast updated map data
  publish(`map-data-${campaign}-${fileName.replace(/\.json$/, '')}`, mapData, campaign);

  res.json({ message: 'Map description updated successfully' });
}));

export default router;
