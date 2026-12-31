import express from 'express';
import { publish, spellOverlayData, markDirty } from '../utils/changeData.js';
import asyncHandler from '../utils/asyncHandler.js';
import { getCampaignLock, activeCampaignLockAllows, blockRequest } from '../utils/campaignLock.js';
import { PARAM_BOUNDS, isParamInBounds, isValidMapName, isValidOverlayId } from '../../src/models/SpellOverlay.js';

const router = express.Router();

// The only actions the transport understands (client senders in
// src/components/map/hooks/useSpellOverlay.js emit exactly these four).
const VALID_ACTIONS = new Set(['add', 'update', 'remove', 'clear']);

// GET stays open even while locked — mirrors the campaign-lock doctrine
// (READ_METHODS pass through campaignLock.js), and overlay reads are
// harmless in-memory snapshots. WRITES are the danger: this transport sits
// outside /api/campaigns/* (campaign is a query param), so the path-based
// lock middleware never inspects it. Enforce the same rule in-route: while
// locked, any write whose campaign is not the locked one is refused with the
// canonical 403 BEFORE the spellOverlayData Map or publish() are touched —
// this also refuses garbage campaign names (they are off-target by
// definition), closing both the cross-campaign-mutation hole and the
// unbounded phantom-entry growth.

// WRITE AUTHORITY (owner-ratified 2026-11-08): visitor-writability is
// INTENTIONAL shared-table authoring — GM and LAN visitors may all four
// actions alike; CAMPAIGN_LOCK is the ONLY origin gate here by design. Do
// NOT add refuseUnlessGm. The per-map-lane write matrix (this route vs the
// GM-only lanes in maps.js, ruler/3D being client-local) lives in AGENTS.md
// §"Map Lane Write Authority".

router.get('/spell-overlay', asyncHandler((req, res) => {
    const campaign = req.query.campaign;
    if (!campaign) {
        return res.status(400).json({ error: 'campaign query param required' });
    }
    // Read-path hygiene (backlog 2026-11-02 BF): never echo a malformed disk
    // row to a viewer — see filterRenderableOverlays below.
    const overlays = filterRenderableOverlays(campaign, spellOverlayData.get(campaign));
    res.json({ overlays });
}));

// While locked, refuse any write whose campaign is not a permitted member of
// the active lock (single name = that one campaign; set form permits the
// throwaway campaigns too). Returns true when the request was answered with
// the block response.
function refuseLockedOffTargetWrite(req, res, campaign) {
    const campaignLock = getCampaignLock();
    if (!campaignLock || activeCampaignLockAllows(campaign)) {
        return false;
    }
    blockRequest(req, res, campaignLock);
    return true;
}

// Transport shape for renderable overlays (client producer: createOverlay in
// src/models/SpellOverlay.js). Each shape sizes itself from these ft keys —
// a row missing one renders cx/r = NaN (React/SVG error spam + a phantom
// "Active (N)" panel row while the board shows nothing) or crashes
// overlayStroke on a missing color. Same key set the client guard
// isValidOverlay uses; keep both sides in step.
const SHAPE_SIZE_KEYS = {
    sphere: ['radiusFt'],
    cylinder: ['radiusFt'],
    cube: ['sizeFt'],
    cone: ['distanceFt', 'coneAngle'],
    line: ['distanceFt', 'widthFt'],
};

const isPositiveNumber = (value) => Number.isFinite(value) && value > 0;

// Names a size-param bounds violation (shared PARAM_BOUNDS table), or null
// when every size key sits inside its declared [min,max]. The panel clamps
// typed input to these, and a crafted POST outside them is refused with the
// same named-400 family, never persisted (backlog 2026-12-06 BH: a coneAngle
// of 400 used to sail past the positive-only guard and persist on disk).
function paramBoundsProblem(overlay, sizeKeys) {
    const key = sizeKeys.find((k) => !isParamInBounds(k, overlay[k]));
    if (!key) return null;
    const { min, max } = PARAM_BOUNDS[key];
    const limit = max !== undefined && overlay[key] > max ? `at most ${max}` : `at least ${min}`;
    return `${key} must be ${limit} for a ${overlay.shape} (got ${overlay[key]})`;
}

// Tail presentation guards (color + per-active-map scope law, owner ruling
// 2026-12-06, run BH): every row names the map (slug) it was placed on — a
// mapless row belongs to no board, so it is invalid. Factored out to keep
// overlayShapeProblem inside the lint complexity budget; same named-400 copy,
// same order — the GET/boot screens drop pre-existing offenders through this
// same guard.
function presentationProblem(overlay) {
    if (typeof overlay.color !== 'string' || overlay.color.trim() === '') {
        return 'color must be a color string';
    }
    if (!isValidMapName(overlay.mapName)) {
        return 'mapName must be a non-empty string naming the map the overlay is placed on';
    }
    return null;
}

// The stored payload lane carries overlay OBJECTS — anything else (null,
// arrays, scalars) is named before the per-field clauses run.
function entryTypeProblem(overlay) {
    if (!overlay || typeof overlay !== 'object' || Array.isArray(overlay)) {
        return `entry was ${overlay === null ? 'null' : Array.isArray(overlay) ? 'an array' : typeof overlay}, expected an object`;
    }
    return null;
}

// Names the first thing a renderable overlay is missing, or null when the
// item matches the canonical transport shape.
function overlayShapeProblem(overlay) {
    const entryProblem = entryTypeProblem(overlay);
    if (entryProblem) {
        return entryProblem;
    }
    // Row-identity law (backlog 2026-12-06 BJ run): the add lane dedups BY id
    // and remove needs an overlayId, so an id-less crafted row used to answer
    // a silent {ok:true} no-op (the first ghost filled existingIds with
    // `undefined`, every later id-less add was discarded) or persist an
    // individually-unremovable resident. It now rides the named-400 family —
    // no silent 200 no-op, no unremovable row, same shared predicate the
    // client isValidOverlay applies (one canonical shape, both sides).
    if (!isValidOverlayId(overlay.id)) {
        return 'id must be a non-empty string uniquely identifying the overlay (the remove lane needs an id to lift a single row)';
    }
    // Object.hasOwn gate (owner ticket #265): a bare bracket lookup resolves
    // Object.prototype members ('constructor', '__proto__', 'toString' are all
    // truthy) — they passed the unknown-shape check and then THREW at
    // sizeKeys.find below (a 500 instead of this named-400 family; a
    // pre-guard persisted row could wedge the boot screen). Gated, a crafted
    // shape is rejected here exactly like any unknown one.
    if (!Object.hasOwn(SHAPE_SIZE_KEYS, overlay.shape)) {
        return `shape ${JSON.stringify(overlay.shape) ?? String(overlay.shape)} is not a known overlay shape (sphere, cylinder, cube, cone, line)`;
    }
    const sizeKeys = SHAPE_SIZE_KEYS[overlay.shape];
    if (!Number.isFinite(overlay.startGridX) || !Number.isFinite(overlay.startGridY)) {
        return 'startGridX/startGridY must be finite numbers';
    }
    const badSize = sizeKeys.find((key) => !isPositiveNumber(overlay[key]));
    if (badSize) {
        return `${badSize} must be a positive number for a ${overlay.shape}`;
    }
    // Elevation law (owner ruling 2026-12-31): every row carries a finite
    // heightFt within bounds (0 = the floor; airborne zones float in 3D).
    // isParamInBounds' finite gate rejects NaN/undefined/negative in one read
    // — the client isValidOverlay applies the same clause (one canonical
    // validation, both sides).
    if (!isParamInBounds('heightFt', overlay.heightFt)) {
        return `heightFt must be a number of at least 0 (0 = floor) for a ${overlay.shape} (got ${overlay.heightFt})`;
    }
    const boundsProblem = paramBoundsProblem(overlay, sizeKeys);
    if (boundsProblem) {
        return boundsProblem;
    }
    const presentation = presentationProblem(overlay);
    if (presentation) {
        return presentation;
    }
    return null;
}

// Read-path twin of the POST write guard (backlog 2026-11-02 BF): rows
// persisted to disk BEFORE the guards existed (null / bare strings /
// x-y-radius junk) still boot straight into the transport Map, and GET used
// to echo them verbatim to every viewer (defense-in-depth beside the viewer
// fail-soft filters). Screens the snapshot through the SAME overlayShapeProblem
// the add/update write lane rejects with, so no second divergent validator
// exists. Dropped rows are NEVER removed from the stored array or from disk —
// this filters the response copy only (read-path hygiene) — and each drop
// logs one line, mirroring the `[spell-overlay] BLOCKED …` convention.
// `source` names the lane in the census line (GET responses vs the boot
// disk-load in changeData.js, bug 2026-11-02 BG: unfiltered boot rows
// crash-wedged the whole POST write lane).
// Exported so tests can pin the helper and changeData's boot load can reuse
// it (one validator, every lane).
export function filterRenderableOverlays(campaign, stored, source = 'GET') {
    if (!Array.isArray(stored)) {
        return [];
    }
    const valid = stored.filter(overlay => overlayShapeProblem(overlay) === null);
    const dropped = stored.length - valid.length;
    if (dropped > 0) {
        console.log(`[spell-overlay] dropped ${dropped} malformed row(s) ${source} ${campaign} — disk left untouched`);
    }
    return valid;
}

// Stored rows are screened on every entry path (boot load filters through
// filterRenderableOverlays, POST payloads through overlayShapeProblem), so
// traversals below stay structurally safe even for a store seeded by an old
// in-process rollback. `?.id` never throws on a null/undefined legacy row.
const storedId = (overlay) => overlay?.id;

// add/update payload law (backlog 2026-12-05 BD): the field must be present,
// be an array, and be non-empty — a client typo that drops its payload gets a
// 400 naming `overlays`, never a silent 200 no-op that lets the sender believe
// it wrote the shared board. Rows themselves ride the shared shape guard.
function overlayPayloadError(action, overlays) {
    if (overlays !== undefined && overlays !== null && !Array.isArray(overlays)) {
        return `Spell overlay rejected: overlays must be an array of overlay objects — got ${typeof overlays}. Expected { id, shape, startGridX, startGridY, mapName, … } with finite coordinates, a positive size for the shape (e.g. radiusFt for a sphere), a non-negative elevation (heightFt, 0 = floor), and the map slug the zone is placed on.`;
    }
    if (!overlays || overlays.length === 0) {
        return `Spell overlay rejected: the ${action} action requires a non-empty overlays array — the payload carried no overlays. Expected { action: "${action}", overlays: [{ id, shape, startGridX, startGridY, … }] }.`;
    }
    for (const overlay of overlays) {
        const problem = overlayShapeProblem(overlay);
        if (problem) {
            return `Spell overlay rejected: every overlay needs an id, a known shape, finite startGridX/startGridY numbers, a positive size for its shape (e.g. radiusFt for a sphere), a non-negative elevation (heightFt, 0 = floor), a color string and a mapName — ${problem}.`;
        }
    }
    return null;
}

// Refuses unrecognized actions (missing/non-string included), add/update
// payloads with a missing, empty, non-array, or malformed-row overlays
// field (backlog 2026-11-02 BD: arbitrary coord keys like x/y/radius used to
// 200 and NaN-poison every tab's board; 2026-12-05 BD run: absent/empty
// payloads used to answer a silent 200 no-op; 2026-12-06 BJ run: id-less rows
// used to land a silent {ok:true} no-op or an unremovable ghost), removes
// without an overlayId,
// removes of ids absent from the campaign's list, and clears without a
// mapName (per-active-map scope law, owner ruling 2026-12-06: Clear All is
// board-scoped, so it must name the board). Returns an error message, or
// null when accepted. Runs AFTER the campaign 400 and the lock 403 (ordering
// is pinned by tests); a rejected request must never touch spellOverlayData,
// markDirty, or publish(), so it mutates nothing in memory or on disk.
function overlayValidationError(campaign, action, overlayId, overlays, mapName) {
    if (typeof action !== 'string' || !VALID_ACTIONS.has(action)) {
        return `Unknown spell-overlay action: ${JSON.stringify(action) ?? String(action)}`;
    }
    if (action === 'add' || action === 'update') {
        return overlayPayloadError(action, overlays);
    }
    if (action === 'remove') {
        if (!overlayId) {
            return 'Spell overlay rejected: the remove action requires an overlayId naming the overlay to remove — the payload carried no overlayId.';
        }
        const existing = spellOverlayData.get(campaign) || [];
        if (!existing.some(o => storedId(o) === overlayId)) {
            return `No overlay with id ${overlayId}`;
        }
    }
    if (action === 'clear' && !isValidMapName(mapName)) {
        return 'Spell overlay rejected: the clear action requires a mapName naming the map whose overlays to clear — the payload carried no mapName.';
    }
    return null;
}

// Accepted mutations only — validation already guaranteed a non-empty
// overlays array for add/update, a live overlayId for remove, and a mapName
// for clear, so no defensive length/truthiness gates remain here. Persists
// overlay state in-memory so it survives view switches. CLEAR IS BOARD-SCOPED
// (owner ruling 2026-12-06): it drops only the named map's rows; every other
// map's rows survive untouched.
function applyOverlayAction(campaign, action, overlays, overlayId, mapName) {
    if (!spellOverlayData.has(campaign)) {
        spellOverlayData.set(campaign, []);
    }
    switch (action) {
        case 'add': {
            const existing = spellOverlayData.get(campaign);
            const existingIds = new Set(existing.map(o => storedId(o)));
            for (const overlay of overlays) {
                if (!existingIds.has(overlay.id)) {
                    existing.push(overlay);
                }
            }
            break;
        }
        case 'update': {
            const existing = spellOverlayData.get(campaign);
            const updatedIds = new Set(overlays.map(o => o.id));
            spellOverlayData.set(campaign, existing.map(o => updatedIds.has(storedId(o)) ? overlays.find(n => n.id === storedId(o)) : o));
            break;
        }
        case 'remove':
            spellOverlayData.set(campaign, spellOverlayData.get(campaign).filter(o => storedId(o) !== overlayId));
            break;
        case 'clear':
            // `?.` keeps the traversal safe against a legacy corrupt row in
            // the stored array (the storedId() law above); such a row names no
            // map and survives — read-path screens already hide it.
            spellOverlayData.set(campaign, spellOverlayData.get(campaign).filter(o => o?.mapName !== mapName));
            break;
    }
}

router.post('/spell-overlay', asyncHandler((req, res) => {
    const campaign = req.query.campaign;
    if (!campaign) {
        return res.status(400).json({ error: 'campaign query param required' });
    }
    if (refuseLockedOffTargetWrite(req, res, campaign)) {
        return;
    }
    const { action, overlays, overlayId, mapName } = req.body || {};

    const validationError = overlayValidationError(campaign, action, overlayId, overlays, mapName);
    if (validationError) {
        return res.status(400).json({ error: validationError });
    }

    applyOverlayAction(campaign, action, overlays, overlayId, mapName);

    // Ride the shared debounced cache→disk lane (same as change-data) so
    // placed zones survive an API restart. Locked off-target writes and
    // invalid requests already returned and never reach this.
    markDirty(campaign);

    // mapName rides the frame so client filters scope add/update/remove/clear
    // merges per board (rows carry their map; the transport stays
    // campaign-wide by design).
    publish(`spell-overlay-${campaign}`, { action, overlays, overlayId, mapName }, campaign);
    res.json({ ok: true });
}));

export default router;
