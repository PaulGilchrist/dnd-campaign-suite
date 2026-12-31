// Story Atlas fold (visual-enhancement plan P3-01) — the ONE piece of the
// campaign bind graph that is not already client-loadable: the story-binding
// rows buried INSIDE map documents (hex `pois` rows and settlement `buildings`
// rows — the same six binding keys, the same absence-is-unbound law the write
// lane polices via maps.js bindingFieldsError). Everything else the Atlas
// renders (settlement/npc/quest/faction/dungeon/encounter lanes, encounter
// dungeonId/questIds/roomId links, session links) already has a board/list
// loader the client composes — this route deliberately returns ONLY the map
// bind rows so each lane keeps its ONE read path.
//
// GM-only (visual-enhancement plan P3-01: the Atlas is a GM planning view;
// the bind rows reference the GM-only dungeon/encounter lanes). The gate runs
// BEFORE any fs read — a visitor learns nothing about which maps carry binds.
// Mounted in server.js beside the other campaign-scoped routes, BEFORE the
// generic :campaign/:key change-data wildcard can capture /map-bindings.
import express from 'express';
import fs from 'fs';
import path from 'path';
import asyncHandler from '../utils/asyncHandler.js';
import { campaignMapsDir } from '../utils/campaignPaths.js';
import { isLocalHost } from '../utils/jsonEntityCrud.js';

const router = express.Router();

// The six story-binding keys — mirrored from maps.js POI_BINDING_FIELDS (the
// write-lane authority). This route only READS rows the write lane already
// validated, so the mirror is a projection list, never a second validator.
const BINDING_FIELDS = ['settlementId', 'dungeonId', 'encounterId', 'questIds', 'npcIds', 'factionTags'];

// Row-level bound test — an EXACT mirror of the client's poiStory.hasAnyBinding
// (the resolution authority: a row is bound only when a binding key carries a
// TRUTHY value — empty string / empty list is the canonical unbound shape, so
// such a row resolves to nothing and must not ride the fold; a fold row and a
// buildPoiStory-resolvable row are the same set by construction).
const rowHasBinding = (row) => !!row
    && typeof row === 'object'
    && !Array.isArray(row)
    && (!!row.settlementId
        || !!row.dungeonId
        || !!row.encounterId
        || (Array.isArray(row.questIds) && row.questIds.length > 0)
        || (Array.isArray(row.npcIds) && row.npcIds.length > 0)
        || (Array.isArray(row.factionTags) && row.factionTags.length > 0));

// Presence-strict projection: identity + the binding keys that are actually
// present (absence is the canonical unbound shape — never fabricate an empty
// list or an empty string). `label` rides POI rows, `name` rides settlement
// building rows; the client picks label → name → id for display.
function projectBoundRow(row, kind) {
    const projected = { id: row.id, kind };
    if (typeof row.label === 'string' && row.label !== '') projected.label = row.label;
    if (typeof row.name === 'string' && row.name !== '') projected.name = row.name;
    if (typeof row.type === 'string' && row.type !== '') projected.type = row.type;
    for (const field of BINDING_FIELDS) {
        if (row[field] !== undefined) projected[field] = row[field];
    }
    return projected;
}

// Fold ONE map document into its bind entry, or null when it contributes
// nothing (unreadable/non-object doc, or zero bound rows). The display name
// mirrors the maps-list fold law (displayName || file stem).
function foldMapBindings(fileName, mapContent) {
    if (!mapContent || typeof mapContent !== 'object') return null;
    const rows = [];
    for (const row of Array.isArray(mapContent.pois) ? mapContent.pois : []) {
        if (rowHasBinding(row)) rows.push(projectBoundRow(row, 'poi'));
    }
    for (const row of Array.isArray(mapContent.buildings) ? mapContent.buildings : []) {
        if (rowHasBinding(row)) rows.push(projectBoundRow(row, 'building'));
    }
    if (rows.length === 0) return null;
    const displayName = typeof mapContent.displayName === 'string' && mapContent.displayName !== ''
        ? mapContent.displayName
        : fileName.replace(/\.json$/, '');
    return { name: displayName, fileName, rows };
}

// GET /api/campaigns/:campaign/map-bindings — the Atlas map-bind fold.
// Returns only maps carrying ≥1 bound row, each with its bound rows. Draft maps
// ride along: this route is GM-only, and a GM's own drafts are theirs to see
// (the draft-invisibility law polices NON-GM readers, not this gate). An
// unreadable document is logged loudly and contributes no rows — one corrupt
// file never blanks the whole graph (the P2-05 fold precedent).
router.get('/api/campaigns/:campaign/map-bindings', asyncHandler((req, res) => {
    const { campaign } = req.params;
    if (!isLocalHost(req)) {
        console.log(`[atlas] BLOCKED non-localhost GET ${req.originalUrl} — GM-only`);
        return res.status(403).json({ error: 'Access denied: GM-only feature' });
    }
    const mapsDir = campaignMapsDir(campaign);
    if (!fs.existsSync(mapsDir)) {
        return res.json({ maps: [] });
    }
    const items = fs.readdirSync(mapsDir, { withFileTypes: true });
    const mapFiles = items
        .filter(item => item.isFile() && item.name.endsWith('.json'))
        .map(item => item.name)
        .sort();
    const maps = [];
    for (const fileName of mapFiles) {
        let mapContent = null;
        try {
            mapContent = JSON.parse(fs.readFileSync(path.join(mapsDir, fileName), 'utf-8'));
        } catch (e) {
            console.error(`[atlas] unreadable map document "${fileName}" for campaign "${campaign}" — contributing no bindings:`, e);
            continue;
        }
        const entry = foldMapBindings(fileName, mapContent);
        if (entry) maps.push(entry);
    }
    res.json({ maps });
}));

export default router;
