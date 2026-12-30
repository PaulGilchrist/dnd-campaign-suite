import { useState, useEffect, useRef, useCallback } from 'react';
import { isEqual } from 'lodash';
import * as mapsService from '../../../services/maps/mapsService.js';
import { buildMapLoadRejectedNotice } from '../../../services/maps/mapLoadNotice.js';
import { hexKey } from '../../../services/maps/hexMapUtils.js';
import { hexGridPixelBounds, clampHexPan, centerHexView, VIEW_RESET_ZOOM, HEX_FIT_VERSION } from '../../../services/maps/hexViewMath.js';
import {
  emptyJourneyTrail,
  trailFromTravelState,
  syncTrailIntoTravelState,
  appendVisitedHex,
  appendVisitedPois,
} from '../../../services/maps/journeyTrail.js';
import { getDailyHexBudget } from '../../../services/campaign/travelService.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { isDeterministicSaveRejection, mapSaveFailureCopy } from '../../../services/maps/mapSaveFailure.js';
import { DEFAULT_GRID_SIZE, DEFAULT_MI_PER_HEX, hexColsForSquare, MIN_ZOOM, DEFAULT_TERRAIN } from '../../../config/outdoorConfig.js';

// Coalescing window for the autosave chokepoint (mirrors the indoor lane's
// AUTOSAVE_DEBOUNCE_MS in src/components/map/hooks/useMapLoader.js).
const HEX_AUTOSAVE_DEBOUNCE_MS = 1000;

// Failed-write retry ladder — indoor twin of src/components/map/hooks/
// useMapLoader.js (bug-map-autosave-silent-write-loss, ported with
// bug-hex-map-unload-drops-pending-autosave): the whole-doc autosave PUT used
// to be popped off the queue and CLAIMED as saved before the network settled,
// so a rejected save was never re-attempted and the settled-compare mistook
// the unsaved document for a saved one while the board kept rendering the
// optimistic edit. A failure now keeps the document queued with a bounded
// backoff; past the cap the visible save-failure strip (and its Retry control)
// owns the recovery. Authored timers = permitted network/save-debounce
// category (AGENTS.md "No Game Timers") — they move no game state.
const SAVE_RETRY_BASE_MS = 2000;
const SAVE_RETRY_MAX_DELAY_MS = 30000;
const SAVE_RETRY_MAX_ATTEMPTS = 6;

const retryDelayMs = (attempt) =>
    Math.min(SAVE_RETRY_BASE_MS * 2 ** (attempt - 1), SAVE_RETRY_MAX_DELAY_MS);

// Queue/in-flight key for one document's authoring target.
const docKey = (campaignName, mapName) => `${campaignName}\u0000${mapName}`;

// The one envelope shape the persistence effect writes. The load path seeds the
// dirty baseline with the document's STORED bytes (buildStoredEnvelope, same
// key set) so the flip-commit envelope — the fully-normalized, defaults-adopted,
// view-settled snapshot — differs exactly when disk is not yet settled and
// flushes at most ONE write; a settled document compares byte-equal and writes
// nothing (backlog 2026-10-26 write-amplification twin of the indoor lane —
// outdoor emitted six no-op PUTs per open; 2026-11-12 VX follow-up: adoption +
// view-reset used to be seeded ADOPTED, leaving the post-flip view-normalize
// pass to re-dirty the just-seeded baseline — a separate write per mount leg).
// miPerHex is a stored doc field the board never authors (2026-12-08 canonical-
// shape change): it rides every envelope like hexCols — load adopts the stored
// bytes, fresh creates stamp the config default — so the whole-doc replace can
// never drop the scale the legend renders.
function buildHexEnvelope({ displayName, gridSize, hexCols, miPerHex, terrain, rivers, roads, pois, placedEncounters, zoom, panX, panY, marchingOrder, partyPosition, weather, travelState }, carriedStamp) {
    return {
        type: 'outdoor',
        displayName,
        gridSize,
        hexCols,
        miPerHex,
        terrain,
        rivers,
        roads,
        pois,
        // Placed-encounter rows (hex-crawl-travel-rework R7) ride every
        // envelope like the other authored collections (rivers/roads/pois):
        // load adopts the stored bytes, the whole-doc replace can never drop
        // the GM's placements, and an unrelated edit CARRIES them instead of
        // clobbering. The KEY's presence is the document's OWN (bug-hex-map-
        // view-ride-writes-doc): the canonical unbound shape is key ABSENT
        // (playbook §58), so a caller passes `undefined` for a keyless doc's
        // empty list and this serializer OMITS the key — it never invents a
        // `placedEncounters: []` the stored doc never had (the old "one
        // settling write stamps it" behavior dirtied every keyless doc on a
        // pure view ride). Any non-undefined value rides verbatim: a stored
        // `[]` echoes its stored state, a non-empty list always rides.
        ...(placedEncounters === undefined ? {} : { placedEncounters }),
        zoom,
        panX,
        panY,
        marchingOrder,
        partyPosition,
        weather,
        travelState,
        // Doc-stamp passthrough VERBATIM (see CARRIED_DOC_KEYS): `seed` and
        // `generationOpts` are not board-editable fields — an envelope that dropped
        // them silently killed the Maps-manager Regenerate lane for every generated
        // map the board merely OPENED (mount-flush wiped the stamp, live-proved
        // 2026-11-12). Same undefined-drops law as the server create builders:
        // legacy docs that never carried these keys stay byte-shape-unchanged.
        ...(carriedStamp || {}),
    };
}

// The placedEncounters envelope value for the persistence lane (bug-hex-map-
// view-ride-writes-doc): a keyed doc echoes its stored list verbatim (including
// a stored `[]`); a NON-EMPTY list always rides (a placement is the key's
// reason to exist); a keyless doc's empty list serializes to NO key at all —
// the canonical unbound shape (the builder omits undefined). Hoisted to module
// scope so the persistence effect stays under its complexity cap.
function placedEncountersEnvelopeValue(placedEncountersKeyed, placedEncounters) {
    return placedEncountersKeyed || placedEncounters.length > 0 ? placedEncounters : undefined;
}

// The document keys carried through every board save untouched. Undefined values are
// OMITTED (not stored as undefined) so baseline/save envelopes key-match the create/
// rejected lanes' stamp-free shapes and lodash dirty-compare stays honest.
//   • seed + generationOpts — generation stamp (VG backlog 2026-11-12).
//   • fitVersion — the mount-fit stamp (YG backlog 2026-11-16): deliberate pan/zoom
//     and party-travel writes must survive the whole-doc replace, so this envelope
//     re-emits it like the generation keys. The load path carries the RAW stored
//     value; the hex view pass overwrites it with HEX_FIT_VERSION exactly once, via
//     claimMountFitStamp, when a stamp-less/stale doc's one-shot auto-fit lands.
//   • worldAtlas — the atlas-derivation stamp (plan map-resize.md): carved Faerûn
//     sections and the published overview carry it so the resize lane refuses
//     them. It is not board-editable, so an envelope that dropped it would silently
//     UNLOCK a carved map on the next autosave — it rides every save like the
//     generation keys (absent on ordinary maps, so their bytes are unchanged).
const CARRIED_DOC_KEYS = ['seed', 'generationOpts', 'fitVersion', 'worldAtlas'];
function pickCarriedDocKeys(existing) {
    const carried = {};
    for (const key of CARRIED_DOC_KEYS) {
        if (existing && existing[key] !== undefined) carried[key] = existing[key];
    }
    return carried;
}

function normalizeExistingView(existing) {
    const loadedZoom = existing.zoom != null ? Math.max(MIN_ZOOM, existing.zoom) : MIN_ZOOM;
    const isOldDefault = existing.panX === 0 && existing.panY === 0;
    const loadedPanX = (!isOldDefault && existing.panX != null) ? existing.panX : 0;
    const loadedPanY = (!isOldDefault && existing.panY != null) ? existing.panY : 0;
    return { loadedZoom, loadedPanX, loadedPanY, isOldDefault };
}

// The view HexMap's post-mount layout pass (needsResetViewRef centering /
// clampPan normalization) will settle zoom/pan to — computed HERE with the
// shared hexViewMath so the values are bit-identical to the layout pass's own
// output. The loader applies these bytes to state AND seeds the envelope from
// them, so the view-reset leg converges to the dirty baseline instead of
// re-dirtying it one commit after the loading flip (backlog 2026-11-12 VX: the
// reset wrote a whole-document PUT of its own per open). When the layout pass
// still runs (needsResetViewRef stays armed on the old-default case), every
// setter it issues receives the identical value and React bails — zero drift.
function settleLoadedView(loadedGridSize, loadedHexCols, { loadedZoom, loadedPanX, loadedPanY, isOldDefault }) {
    if (isOldDefault) {
        const centered = centerHexView(loadedHexCols, loadedGridSize, VIEW_RESET_ZOOM);
        return { zoom: VIEW_RESET_ZOOM, panX: centered.x, panY: centered.y };
    }
    const clamped = clampHexPan(hexGridPixelBounds(loadedHexCols, loadedGridSize), loadedZoom, loadedPanX, loadedPanY);
    return { zoom: loadedZoom, panX: clamped.x, panY: clamped.y };
}

// The envelope EXACTLY as stored on disk (raw loaded bytes, undefined keys and
// all — deliberately NOT the resolver's normalized values). Seeding the dirty
// baseline with these bytes makes the flip-commit envelope differ precisely
// when the document still needs its default-adoption/view-settle write, and
// deep-equal — zero PUTs — once those settled bytes are on disk. The write that
// fires therefore carries adoption defaults (marchingOrder/roads/weather/
// travelState) AND the settled view together in one serialized document.
function buildStoredEnvelope(existing) {
    return buildHexEnvelope({
        // Raw stored bytes ONLY — every key (including displayName: today's
        // mount writes persist it when absent) so the baseline answers exactly
        // "what does disk hold?", never "what would we render".
        displayName: existing.displayName,
        gridSize: existing.gridSize,
        hexCols: existing.hexCols,
        miPerHex: existing.miPerHex,
        terrain: existing.terrain,
        rivers: existing.rivers,
        roads: existing.roads,
        pois: existing.pois,
        placedEncounters: existing.placedEncounters,
        zoom: existing.zoom,
        panX: existing.panX,
        panY: existing.panY,
        marchingOrder: existing.marchingOrder,
        partyPosition: existing.partyPosition,
        weather: existing.weather,
        travelState: existing.travelState,
    }, pickCarriedDocKeys(existing));
}

// Weather (improve 2026-10-26-E budget-at-mount): a legacy file travelState
// missing a numeric dailyBudget re-derives from pace AND the persisted
// weather's budgetMod, so an adopted trip never carries the un-modded base.
// An explicit numeric dailyBudget in the file still wins untouched.
function buildTravelInit(loadedTravel, weather) {
    const baseBudget = getDailyHexBudget(loadedTravel.travelPace || 'normal');
    return {
        forcedMarchHours: typeof loadedTravel.forcedMarchHours === 'number' ? loadedTravel.forcedMarchHours : 0,
        accruedCost: typeof loadedTravel.accruedCost === 'number' ? loadedTravel.accruedCost : 0,
        dailyBudget: typeof loadedTravel.dailyBudget === 'number'
            ? loadedTravel.dailyBudget
            : Math.floor(baseBudget * (weather?.budgetMod ?? 1)),
        travelMode: loadedTravel.travelMode || 'inactive',
        travelPace: loadedTravel.travelPace || 'normal',
        destination: loadedTravel.destination || null,
        // R5 (Phase 2): the believed position resumes with the trip (shape
        // coercion like destination — an absent/null face parks null and the
        // step seam's ring falls back to the actual position until the next
        // arm stamps one).
        believedPosition: loadedTravel.believedPosition || null,
        // Noon's exhausted flag is part of the resumable snapshot the write
        // back publishes (improve 2026-10-26-D); dropping it here desynced
        // the file lane from change-data and re-dirtied the document on the
        // first quiet reload after an over-budget reject.
        dayExhausted: !!loadedTravel.dayExhausted,
    };
}

function resolveLoadedCollections(existing) {
    return {
        loadedTerrain: existing.terrain || {},
        loadedRivers: existing.rivers || [],
        loadedRoads: existing.roads || [],
        loadedPois: existing.pois || [],
        // Placed-encounter rows (hex-crawl-travel-rework R7): the GM's authored
        // ambush placements. Key ABSENCE is the canonical no-placements shape —
        // the empty list is the loader's collection default (the rivers/roads/
        // pois idiom above), adopted into the slot the travel roll lane reads.
        loadedPlacedEncounters: existing.placedEncounters || [],
        // Canonical read — NO fallback (no-legacy law; fixpass#50 hex twin of
        // the indoor loader's deleted legacy-shape fallback). Census
        // 2026-12-14: EVERY outdoor doc carries a numeric gridSize — all disk
        // docs across all campaigns, and every producer stamps it (the
        // buildHexEnvelope fresh lanes, the server create builder — absent
        // takes ITS default — the AI authoring lane, the carve lane; the PUT
        // erasure guard 400s a body that drops it from a stored outdoor doc).
        // The deleted `|| DEFAULT_GRID_SIZE` was the #800 "missing optional
        // field" contract for hand-authored fixtures — no live face produces
        // such a doc — and it silently masked that this config default (30)
        // diverges from the server create default (20). The loader never
        // invents a doc's own geometry (same law as miPerHex in
        // applyExistingMap).
        loadedGridSize: existing.gridSize,
        // The document's OWN column count (plan hex-offset-rectangular-map.md
        // §5=C): square-law docs and the 2:1 Faerûn overview coexist, so the
        // board reads hexCols from the doc instead of deriving it from gridSize.
        // hexCols is COMPUTED data (derivable from gridSize), so a doc carrying
        // gridSize but lacking the key derives the square-law count from its
        // OWN grid — a legitimate computed default for an optional derived
        // field, not legacy compat. (Census: every disk doc carries both keys;
        // the derivation stays as hand-authored-doc insurance.)
        loadedHexCols: existing.hexCols ?? hexColsForSquare(existing.gridSize),
    };
}

// Quiet-adopt stale-bytes window (backlog 2026-10-27-M): the campaign
// store's live trip, read synchronously off the same getRuntimeValue
// ('campaign', …) channel useTravelToolSync's shared-trip authority uses.
// Field coercions mirror buildTravelInit so the snapshot deep-compares
// against file-derived bytes (quiet resume ⇒ equal ⇒ zero-PUT contract).
// null = the store declares NO live trip (silent key, confirmed inactive,
// or pre-hydration UNKNOWN) — every lane keeps the file-adoption contract,
// where the file is legitimately the resume source.
function readStoreTripSnapshot(weather) {
    const travelMode = getRuntimeValue('campaign', 'travel-mode');
    if (typeof travelMode !== 'string' || travelMode === 'inactive') return null;
    const travelPace = getRuntimeValue('campaign', 'travel-pace') || 'normal';
    const destination = getRuntimeValue('campaign', 'travel-destination');
    const believedPosition = getRuntimeValue('campaign', 'travel-believedPosition');
    const accruedCost = getRuntimeValue('campaign', 'travel-accruedCost');
    const dailyBudget = getRuntimeValue('campaign', 'travel-dailyBudget');
    const dayExhausted = getRuntimeValue('campaign', 'travel-dayExhausted');
    const forcedMarchHours = getRuntimeValue('campaign', 'travel-forcedMarchHours');
    return {
        travelMode,
        travelPace,
        destination: destination || null,
        believedPosition: believedPosition || null,
        accruedCost: typeof accruedCost === 'number' ? accruedCost : 0,
        dailyBudget: typeof dailyBudget === 'number'
            ? dailyBudget
            : Math.floor(getDailyHexBudget(travelPace) * (weather?.budgetMod ?? 1)),
        dayExhausted: !!dayExhausted,
        forcedMarchHours: typeof forcedMarchHours === 'number' ? forcedMarchHours : 0,
    };
}

// Load-time travel adoption (improve 2026-10-26-D + backlog 2026-10-27-M):
// decide the save-ref travelState bytes from the loaded document. Returns
// travelInitData (null when the file carries no live trip). The dirty baseline
// no longer reads this return value — it holds the STORED bytes — so the
// flip-commit envelope carries the adopted/reconciled ref bytes and the ONE
// post-settle write publishes exactly them.
//
// When the file carries a live trip: adopt it into the save ref so the bytes
// are exactly what the publisher re-emits on resume; a later unrelated edit
// (pan, terrain) then CARRIES the trip instead of clobbering it back to null
// (improve 2026-10-26-D).
//
// Reconcile-at-adopt (backlog 2026-10-27-M): when the campaign store ALSO
// declares a live trip and its bytes DIVERGE from the file's (a quiet-adopt
// reopen after a write-back lost to a mid-plan reload), the store owns the
// trip — seed the REF with the store bytes instead of the file's, while the
// baseline stays the disk bytes. Every document flush from this instant on
// (the loading-flip pass included) already carries the reconciled bytes: no
// PUT window can re-publish the stale trip before the 53066f5c9
// reconciliation publish lands. Equal bytes (quiet resume) deep-compare ⇒
// the zero-PUT contract holds; a store that speaks
// no live trip keeps the pure file-adoption lane untouched. Empty
// campaignName ⇒ no store lane wired ⇒ never consult it (mirrors
// readSharedTripAuthority's empty-lane contract).
function adoptLoadedTrip(existing, ctx) {
    const travelInitData = buildTravelInit(existing.travelState || {}, existing.weather || null);
    const hasActiveTravel = travelInitData.travelMode !== 'inactive' || travelInitData.destination !== null;
    ctx.resumedTripRef.current = hasActiveTravel;
    // The journey trail (map-campaign-weave §4) is PERSISTENT: applyExistingMap
    // seeds ctx.journeyTrailRef from the file's travelState before this runs,
    // and every branch below stamps it onto the save bytes — a trip-less doc
    // carrying only a trail keeps its trail-only bytes (the first save must
    // never drop it), and a resumed trip's snapshot carries the trail too.
    const trail = ctx.journeyTrailRef.current;
    if (!hasActiveTravel) {
        // The file declares NO trip — the held-bytes session starts clean,
        // EXCEPT for the trail: syncTrailIntoTravelState(null, trail) yields
        // the trail-only object when one exists, null when it does not (the
        // pristine no-trip shape, byte-identical to before the weave). Never
        // resurrect the previous map's ref bytes across an in-place switch:
        // they would ride the settled envelope into the new URL.
        ctx.travelStateRef.current = syncTrailIntoTravelState(null, trail);
        return null;
    }
    ctx.setTravelInit(travelInitData);
    const storeTrip = ctx.campaignName ? readStoreTripSnapshot(existing.weather || null) : null;
    ctx.travelStateRef.current = syncTrailIntoTravelState(
        storeTrip && !isEqual(storeTrip, travelInitData) ? storeTrip : travelInitData,
        trail,
    );
    ctx.resumedTripRef.current = true;
    return travelInitData;
}

function applyExistingMap(existing, mapName, characters, ctx) {
    const { loadedTerrain, loadedRivers, loadedRoads, loadedPois, loadedPlacedEncounters, loadedGridSize, loadedHexCols } = resolveLoadedCollections(existing);
    const normalizedView = normalizeExistingView(existing);
    const settledView = settleLoadedView(loadedGridSize, loadedHexCols, normalizedView);
    // Dirty baseline = the document's STORED bytes (built before any default
    // normalization touches them), so the flip-commit envelope differs exactly
    // when disk still needs its one settling write.
    ctx.lastSavedRef.current = buildStoredEnvelope(existing);

    if (!existing.type) existing.type = 'outdoor';
    ctx.heldMapTypeRef.current = existing.type;
    // Capture the doc's carried stamps for every save this session emits, and the
    // raw fitVersion for the board's mount-fit decision (YG backlog 2026-11-16):
    // HEX_FIT_VERSION → the view pass applies these bytes VERBATIM (no fit, no
    // write); absent/stale → the pass fits once and claimMountFitStamp restamps
    // this carried copy, so view + stamp land in the same single write.
    ctx.carriedStampRef.current = pickCarriedDocKeys(existing);
    ctx.setHeldFitVersion(existing.fitVersion ?? null);
    // Claim the placedEncounters KEY presence for every save this session
    // emits (canonical unbound shape = key ABSENT — a keyless doc's empty
    // list serializes to NO key, never an invented `[]`).
    ctx.heldPlacedEncountersKeyRef.current = existing.placedEncounters !== undefined;

    ctx.setMapData(existing);
    ctx.setGridSize(loadedGridSize);
    ctx.setHexCols(loadedHexCols);
    // Direct read — every stored outdoor doc carries miPerHex (the 2026-12-08
    // cold migration stamped all of them; every producer stamps new ones), so
    // there is deliberately NO fallback here: a doc missing the field renders
    // the legend's undefined rather than inventing a scale (no-legacy law).
    ctx.setMiPerHex(existing.miPerHex);
    ctx.setTerrain(loadedTerrain);
    ctx.setRivers(loadedRivers);
    ctx.setRoads(loadedRoads);
    ctx.setPois(loadedPois);
    ctx.setPlacedEncounters(loadedPlacedEncounters);
    ctx.setZoom(settledView.zoom);
    ctx.setPanX(settledView.panX);
    ctx.setPanY(settledView.panY);
    // The R/reset target for this session: the bytes the board mounted on
    // (stored view clamped — a byte-identity for a settled document).
    ctx.storedViewRef.current = settledView;
    ctx.hexMapDisplayNameRef.current = existing.displayName || mapName;
    // Weather adopts UNCONDITIONALLY — the resolveLoadedCollections twin on
    // this lane (#605 follow-on / triage #618 #8): a doc lacking the key
    // drops the slot to the fresh null, never the previous map's live
    // weather. The persistence effect reads the LIVE weather slot into every
    // envelope while the baseline holds the STORED bytes, so the old
    // conditional left an in-place A→B switch's A.weather riding B's
    // settling PUT under B's URL — the same stale-byte class the
    // renderFreshMap collection resets (fixpass#603 follow-on) kill on the
    // fresh lane. `|| null` is the in-file weather idiom (adoptLoadedTrip
    // below); null-vs-absent is no consumer distinction (every reader uses
    // weather?.…), and weather: null IS the adoption default the settling
    // write stamps on a keyless doc — the same one settling write a fresh
    // mount of the same doc emits (baseline undefined ≠ envelope null).
    ctx.setWeather(existing.weather || null);

    // Journey trail seed (map-campaign-weave §4): the file's travelState may
    // carry the persistent trail (visitedHexes/visitedPois) — normalize it
    // into the render state + ref BEFORE adoptLoadedTrip, whose every branch
    // stamps it onto the save bytes.
    const loadedTrail = trailFromTravelState(existing.travelState);
    ctx.journeyTrailRef.current = loadedTrail;
    ctx.setJourneyTrail(loadedTrail);

    adoptLoadedTrip(existing, ctx);

    if (normalizedView.isOldDefault) {
        // Keep the centering pass armed — it now rewrites EXACTLY the bytes the
        // loader already adopted (shared hexViewMath), so every setter bails and
        // the view-reset leg contributes no envelope drift of its own.
        ctx.needsResetViewRef.current = true;
    }

    const loadOrder = existing.marchingOrder ||
        (characters.length > 0 ? characters.map(c => c.name) : []);
    ctx.setMarchingOrder(loadOrder);

    const loadedPartyPos = existing.partyPosition || {
        col: Math.floor(loadedHexCols / 2),
        row: Math.floor(loadedGridSize / 2),
    };
    ctx.setPartyPosition(loadedPartyPos);

    // Claim the held-bytes name BEFORE setLoading(false): the persistence
    // guard (:201) compares live mapName against this ref, and the flush
    // that #800 made deterministic rides the loading-state flip — so the ref
    // must already read `mapName` by the time that commit's effects run.
    ctx.hexMapNameRef.current = mapName;

    // setLoading(false) rides the SAME update batch as every loaded-state
    // setter above, so the persistence effect (guarded on `loading`) runs
    // exactly once with this loaded snapshot in its closure.
    ctx.setLoading(false);
}

function buildInitialMapData(characters) {
    const initialTerrain = {};
    const newCols = hexColsForSquare(DEFAULT_GRID_SIZE);
    const newRows = DEFAULT_GRID_SIZE;
    for (let row = 0; row < newRows; row++) {
        for (let col = 0; col < newCols; col++) {
            initialTerrain[hexKey(col, row)] = DEFAULT_TERRAIN;
        }
    }

    const initialOrder = characters.length > 0 ? characters.map(c => c.name) : [];
    const initialPartyPos = initialOrder.length > 0
        ? { col: Math.floor(newCols / 2), row: Math.floor(newRows / 2) }
        : null;

    const newData = {
        type: 'outdoor',
        gridSize: DEFAULT_GRID_SIZE,
        hexCols: newCols,
        // Fresh boards are the create-lane default scale (the server's outdoor
        // create builder stamps the same shared constant, so the create-via-PUT
        // body and a POST-created doc can never disagree).
        miPerHex: DEFAULT_MI_PER_HEX,
        terrain: initialTerrain,
        pois: [],
        roads: [],
        // Fresh boards carry the empty placement list like pois/roads (R7):
        // the create-via-PUT body and the persistence envelope key-match, so
        // the settle compare stays honest from the first mount.
        placedEncounters: [],
        zoom: MIN_ZOOM,
        marchingOrder: initialOrder,
        partyPosition: initialPartyPos,
    };

    return { initialTerrain, initialOrder, initialPartyPos, newData };
}

// Shared fresh-document render for the create lane AND the rejected-load
// fallback: identical setters and ref claims, so the fallback *renders*
// exactly what a create renders (fresh editor visible) while the create lane
// keeps its save semantics byte-identically. Returns the fresh document plus
// a lazy envelope builder — the create lane reads travelStateRef AFTER its
// save resolves, matching the pre-refactor sequencing exactly.
function renderFreshMap(mapName, characters, ctx) {
    const { initialTerrain, initialOrder, initialPartyPos, newData } = buildInitialMapData(characters);

    ctx.setMapData(newData);
    ctx.setTerrain(initialTerrain);
    ctx.setGridSize(DEFAULT_GRID_SIZE);
    ctx.setHexCols(newData.hexCols);
    ctx.setMiPerHex(newData.miPerHex);
    // Fresh-map collection zero-state (fixpass#603 follow-on): the persistence
    // effect reads the LIVE rivers/roads/pois/weather state slots into every
    // envelope, while this function's buildEnvelope baseline hardcodes the
    // fresh empties (rivers:[]/roads:[]/pois:[]/weather:null). Without these
    // resets an in-place switch onto a miss/reject target renders the fresh
    // board while the PREVIOUS map's collections ride the next envelope under
    // the NEW map's URL — baseline ≠ envelope, so the settling PUT fires
    // immediately carrying stale bytes. The adopt path's
    // resolveLoadedCollections is the in-file canon (it sets all four from the
    // doc); a fresh document owns none of them, so every slot drops to its
    // fresh default and baseline == the persistence envelope (zero-edit B
    // stays quiet, exactly as the trip-slot reset below guarantees).
    ctx.setRivers([]);
    ctx.setRoads([]);
    ctx.setPois([]);
    ctx.setPlacedEncounters([]);
    ctx.setWeather(null);
    ctx.setMarchingOrder(initialOrder);
    ctx.setPartyPosition(initialPartyPos);
    ctx.setZoom(MIN_ZOOM);
    ctx.setPanX(0);
    ctx.setPanY(0);
    ctx.needsResetViewRef.current = true;
    // No stored view for a fresh document — R falls back to the legacy
    // centered VIEW_RESET_ZOOM geometry the needsResetViewRef pass settles to.
    ctx.storedViewRef.current = null;
    // A fresh map's display name is its own mapName — reclaim it so an
    // in-place switch cannot carry the previous map's displayName into the
    // new map's save envelope (#801).
    ctx.hexMapDisplayNameRef.current = mapName;
    ctx.heldMapTypeRef.current = 'outdoor';
    ctx.resumedTripRef.current = false;
    // Fresh-map trip zero-state (triage #21): an in-place switch onto a
    // miss/reject target renders through here, so EVERY trip-shaped slot must
    // drop the previous map's bytes — the adopt path's no-trip branch
    // (adoptLoadedTrip) is the in-file canon. Trail render state + ref reset
    // first (map-campaign-weave §4), then the save ref through the SAME
    // syncTrailIntoTravelState seam the adopt path stamps with — over this
    // empty trail it collapses to the pristine null shape — and travelInit
    // rebuilt by the adopt path's own buildTravelInit (empty source, null
    // weather: the zero shape). Skip the ref/init legs and the envelope
    // builder below rides the previous map's travelState into the new map's
    // first envelope.
    ctx.journeyTrailRef.current = emptyJourneyTrail();
    ctx.setJourneyTrail(ctx.journeyTrailRef.current);
    ctx.travelStateRef.current = syncTrailIntoTravelState(null, ctx.journeyTrailRef.current);
    ctx.setTravelInit(buildTravelInit({}, null));
    // A fresh/rejected document carries no generation stamp — never resurrect the
    // previous map's stamp into this session's saves. It is also UNSTAMPED for the
    // fit law (heldFitVersion null = stale-by-shape): a visible board mount fits it
    // and the create lane's follow-up write stamps it; the rejected render-only
    // lane stays zero-write because the fit+stamp lands inside the normalization
    // drift gate below (YG backlog 2026-11-16).
    ctx.carriedStampRef.current = {};
    ctx.setHeldFitVersion(null);
    // A fresh document stamps `placedEncounters: []` (buildInitialMapData) —
    // the key is PRESENT from birth, so every envelope echoes it like any
    // keyed doc (the create-via-PUT body key-matches the envelope).
    ctx.heldPlacedEncountersKeyRef.current = true;
    // Claim the held-bytes name before the loading flip so the #800 flush
    // commit passes the persistence name guard (see applyExistingMap). While
    // `loading` is still true the persistence effect skips every commit, so
    // claiming here (vs after the create-save await) is behaviour-neutral.
    ctx.hexMapNameRef.current = mapName;

    return {
        newData,
        buildEnvelope: () => buildHexEnvelope({
            displayName: mapName,
            gridSize: DEFAULT_GRID_SIZE,
            hexCols: hexColsForSquare(DEFAULT_GRID_SIZE),
            miPerHex: newData.miPerHex,
            terrain: initialTerrain,
            rivers: [],
            roads: [],
            pois: [],
            placedEncounters: [],
            zoom: MIN_ZOOM,
            panX: 0,
            panY: 0,
            marchingOrder: initialOrder,
            partyPosition: initialPartyPos,
            weather: null,
            travelState: ctx.travelStateRef.current,
        }),
    };
}

async function createAndSaveNewMap(campaignName, mapName, characters, ctx) {
    const { newData, buildEnvelope } = renderFreshMap(mapName, characters, ctx);

    try {
        await mapsService.saveMapData(campaignName, mapName, newData);
        // Create landed: seed the persistence effect's envelope shape as the
        // dirty baseline so the loading-flip commit does NOT schedule a
        // second, normalization-only re-PUT of the same document
        // (backlog 2026-10-26). Envelope extras (displayName/pan/weather/
        // travelState) ride along with the next real edit.
        ctx.lastSavedRef.current = buildEnvelope();
    } catch (err) {
        // Create failed — keep the baseline null so the loading-flip
        // persistence pass retries the full envelope (no silent data loss),
        // AND re-queue the document straight onto the retry ladder + visible
        // failure strip. The old second console line here ("Failed to save
        // initial hex map data:") is dead — mapsService owns the ONE service
        // line per failed leg (planner dedupe law 7e7e872ac / 0ed1f5bb8).
        ctx.lastSavedRef.current = null;
        ctx.requeueFailedSave({ campaignName, mapName, dataToSave: buildEnvelope() }, err);
    }

    // Flipping `loading` here is the ONLY post-load signal the persistence
    // effect needs: it is state, so the re-render it causes re-runs that
    // effect deterministically with the fresh snapshot in its closure —
    // no ref/await-seam split (#800).
    ctx.setLoading(false);
}

// Rejected-load fallback (backlog map-fresh-fallback-silent): a named map
// whose load THREW (404/abort/corrupt JSON) must render the fresh editor but
// touch the disk ZERO times — the create lane's immediate POST would
// resurrect the corrupt/dead file on a zero-edit open. Mirrors the proven
// indoor loadRejected gate (map/hooks/useMapLoader.js, d737fe875): seed the
// dirty baseline with the EXACT envelope the persistence effect rebuilds on
// the loading flip, so a zero-edit open compares clean and writes nothing;
// the first real user edit persists normally (intent re-creates the doc).
function applyRejectedFreshMap(mapName, characters, ctx) {
    const { buildEnvelope } = renderFreshMap(mapName, characters, ctx);
    ctx.lastSavedRef.current = buildEnvelope();
    // The fresh map's needsResetViewRef centering pass (HexMap view-normalize
    // layout effect) rewrites zoom/pan one commit after the flip. That drift
    // is normalization, not user intent — the persistence effect adopts it
    // while awaitingFirstEditRef is armed (see isViewOnlyDrift there).
    ctx.awaitingFirstEditRef.current = true;
    ctx.setLoading(false);
}

// True when `envelope` differs from `baseline` ONLY in the normalization slots:
// the view (zoom/panX/panY) and the mount-fit stamp. Used by the rejected-load
// fallback gate: the fresh document's centering/auto-fit pass rewrites exactly
// these bytes one commit after the loading flip (and claimMountFitStamp stamps
// them), and that normalization must not count as a user edit dirtying a
// render-only document (backlog map-fresh-fallback-silent, fitVersion leg added
// by YG backlog 2026-11-16). The slots are STRIPPED from both sides rather than
// copied: lodash reads `{}` ≠ `{fitVersion: undefined}`, so an absent stored
// stamp must still compare equal to a freshly claimed one here.
function withoutNormalizationSlots(doc) {
    const stripped = { ...doc };
    for (const slot of ['zoom', 'panX', 'panY', 'fitVersion']) delete stripped[slot];
    return stripped;
}

function isNormalizationDrift(envelope, baseline) {
    return isEqual(
        withoutNormalizationSlots(envelope),
        withoutNormalizationSlots(baseline),
    );
}

// Journey trail lane (map-campaign-weave §4) — the WHOLE persistent-trail
// subsystem: render state + the save-lane ref mirror + the three write lanes
// (the publisher stamp, the advance-seam append, the deliberate GM reset) +
// SSE adoption. Hoisted out of useMapLoader's body per its max-statements
// ceiling (the rejectedNoticeName precedent); travelStateRef and
// setTravelSaveVersion arrive as parameters because the loader owns the
// document save lane the trail plugs into.
//
// The two lifetimes this reconciles: the publisher's trip-scoped snapshots
// (null = no trip, retired on arrival) and the trail (persistent, cleared
// only by the GM reset or a document rewrite). syncTrailIntoTravelState is
// the ONE seam where they meet — setTravelStateRef stamps every snapshot, so
// a trip exit publishes the trail-only object instead of null whenever a
// trail exists, and the trail survives every reload.
function useJourneyTrailLane(travelStateRef, setTravelSaveVersion) {
    const [journeyTrail, setJourneyTrail] = useState(() => emptyJourneyTrail());
    // Save-lane mirror: read synchronously by every write lane so the trail
    // bytes are stamped without waiting on a render.
    const journeyTrailRef = useRef(emptyJourneyTrail());

    const setTravelStateRef = useCallback((ts) => {
        // Stamp the persistent trail onto every publisher snapshot: a
        // trip-scoped snapshot never drops the trail, and a null snapshot
        // over a non-empty trail becomes the trail-only object that keeps it
        // on disk after the trip retires. The publisher itself never learns
        // the trail exists.
        travelStateRef.current = syncTrailIntoTravelState(ts, journeyTrailRef.current);
        setTravelSaveVersion(prev => prev + 1);
    }, [travelStateRef, setTravelSaveVersion]);

    // The travel advance seam calls append with the hex just entered (+ any
    // POI ids standing on it). Render state updates immediately; the save
    // lane stamps the trail onto the travelStateRef bytes and bumps the
    // flush version — the ONE document PUT rides the existing 1s debounce
    // like every other mutation.
    const appendJourneyTrail = useCallback(({ hex, poiIds } = {}) => {
        let next = journeyTrailRef.current;
        if (hex) next = appendVisitedHex(next, hex);
        if (Array.isArray(poiIds) && poiIds.length > 0) next = appendVisitedPois(next, poiIds);
        if (next === journeyTrailRef.current) return;
        journeyTrailRef.current = next;
        setJourneyTrail(next);
        travelStateRef.current = syncTrailIntoTravelState(travelStateRef.current, next);
        setTravelSaveVersion(prev => prev + 1);
    }, [travelStateRef, setTravelSaveVersion]);

    // The deliberate GM "reset trail" action (plan §4: the trail is cleared
    // ONLY here or by a document rewrite — never by a trip exit, rest or
    // admin seam). Strips the trail from the save bytes: a trip-less doc
    // returns to the pristine null travelState; a live trip keeps its trip
    // fields minus the trail keys.
    const resetJourneyTrail = useCallback(() => {
        const cleared = emptyJourneyTrail();
        journeyTrailRef.current = cleared;
        setJourneyTrail(cleared);
        travelStateRef.current = syncTrailIntoTravelState(travelStateRef.current, cleared);
        setTravelSaveVersion(prev => prev + 1);
    }, [travelStateRef, setTravelSaveVersion]);

    // SSE adoption: a foreign append (or another tab's GM reset) lands
    // through the map-data frame's travelState — adopt the document's trail
    // bytes into the RENDER state so every tab shows the same journey. The
    // save lane (travelStateRef) is deliberately NOT rewritten: an adoption
    // alone must never flush (the quiet-board zero-PUT contract), and the
    // next local write stamps the adopted trail through sync. Concurrent
    // append races resolve last-write-wins — the documented whole-doc lane
    // contract (see requeueFailedSave), the same class every other map
    // field settles in.
    const adoptJourneyTrailFromDoc = useCallback((travelState) => {
        const trail = trailFromTravelState(travelState);
        if (isEqual(trail, journeyTrailRef.current)) return;
        journeyTrailRef.current = trail;
        setJourneyTrail(trail);
    }, []);

    return {
        journeyTrail, setJourneyTrail, journeyTrailRef,
        setTravelStateRef, appendJourneyTrail, resetJourneyTrail, adoptJourneyTrailFromDoc,
    };
}

function useMapLoader(campaignName, mapName, characters, onLoadRejected, mapDisplayName) {
    const [loading, setLoading] = useState(true);
    const [mapData, setMapData] = useState(null);
    const [gridSize, setGridSize] = useState(DEFAULT_GRID_SIZE);
    // The held document's OWN column count (offset-board law, plan
    // hex-offset-rectangular-map.md §5=C) — read from the doc, never derived
    // from gridSize, so square-law docs and the 2:1 Faerûn overview coexist.
    const [hexCols, setHexCols] = useState(() => hexColsForSquare(DEFAULT_GRID_SIZE));
    // The held document's OWN miles-per-hex scale (2026-12-08 canonical-shape
    // change) — same law as hexCols: stored, load-adopted, never derived. The
    // create-lane default seeds the fresh-board slot until a load claims the
    // doc's own value (the legend renders this state).
    const [miPerHex, setMiPerHex] = useState(DEFAULT_MI_PER_HEX);
    const [terrain, setTerrain] = useState({});
    const [rivers, setRivers] = useState([]);
    const [roads, setRoads] = useState([]);
    const [pois, setPois] = useState([]),
        // Placed-encounter rows (hex-crawl-travel-rework R7) — the document's
        // authored ambush placements. The travel roll lane reads this slot;
        // the GM write path (the hex map's encounter-panel drag door,
        // encounter-map-bindings 2026-12-28 + the fire lane's consume stamp)
        // updates it through the whole-doc envelope.
        [placedEncounters, setPlacedEncounters] = useState([]),
        // Whether the HELD document's stored bytes carry the `placedEncounters`
        // KEY (claimed by every load path alongside the held bytes — the
        // heldMapTypeRef idiom). Canonical unbound shape = key ABSENT (playbook
        // §58; bug-hex-map-view-ride-writes-doc): the persistence envelope
        // serializes a keyless doc's empty list to NO key (the serializer
        // omits undefined — the CARRIED_DOC_KEYS idiom), while a doc that
        // genuinely stores `[]` echoes its stored state. A NON-EMPTY list
        // always rides regardless, so the GM place lane never consults this
        // ref. Shares the declarator above for the hook's max-statements cap.
        heldPlacedEncountersKeyRef = useRef(false);
    const [marchingOrder, setMarchingOrder] = useState([]);
    const [partyPosition, setPartyPosition] = useState(null);
    const [weather, setWeather] = useState(null);
    const [travelInit, setTravelInit] = useState(null);
    const [travelSaveVersion, setTravelSaveVersion] = useState(0);
    const [zoom, setZoom] = useState(MIN_ZOOM);
    const [panX, setPanX] = useState(0);
    const [panY, setPanY] = useState(0);
    // Raw fitVersion of the document whose bytes this instance holds (null until a
    // load claims one). The hex view pass fits ONLY when this differs from
    // HEX_FIT_VERSION; a stamped board applies the stored view verbatim.
    const [heldFitVersion, setHeldFitVersion] = useState(null);
    // Envelope re-run signal for the claimed mount-fit stamp (travelSaveVersion
    // precedent): a stamp-less doc that is ALREADY view-settled (the same-window
    // re-open of one whose fitted bytes match) consumes its fit with byte-
    // identical setters — React bails out without a render, and without this
    // bump the claimed stamp would sit in the carried ref until some unrelated
    // dep moved, silently never stamping the document.
    const [fitSaveVersion, setFitSaveVersion] = useState(0);

    const isInitialized = useRef(false);
    const needsResetViewRef = useRef(false);
    // The view bytes this session ADOPTED at mount for the held document
    // (unified hex R law, owner 2026-11-26): settleLoadedView's output in
    // applyExistingMap, restated by HexMap's consumeMountFit the instant a
    // stale doc's one-shot mount auto-fit lands, and null on the fresh/
    // rejected render (no stored view yet — resolveHexResetView answers with
    // the legacy centered VIEW_RESET_ZOOM geometry the needsResetViewRef pass
    // settles to anyway). useZoomPan's resetView reads ONLY this ref, so R
    // restores the doc's own stored truth instead of re-centering it away —
    // the indoor R contract, mirrored.
    const storedViewRef = useRef(null);
    // Name of the map whose BYTES this instance currently holds in state —
    // null until a load resolves, re-claimed on every load of a NEW name
    // (#801: it used to be seeded from the mount prop and never written
    // again, so an in-place mapName change opened the persistence guard's
    // stale side forever and saves silently died).
    const hexMapNameRef = useRef(null);
    // Type of the held document, claimed by the load paths alongside
    // hexMapNameRef (bug 2026-10-30 hex→indoor POI enter): a keyed remount or
    // in-place switch can hand this component an INDOOR document — its
    // persistence lane must then write nothing, because buildHexEnvelope emits
    // an outdoor, players-less shape that the indoor URL can never accept.
    const heldMapTypeRef = useRef(null);
    const hexMapDisplayNameRef = useRef(mapName);
    const travelStateRef = useRef(null);
    // Journey trail lane (map-campaign-weave §4) — the whole persistent-trail
    // subsystem (render state + save-lane ref mirror + the publish/append/
    // reset write lanes + SSE adoption) lives in useJourneyTrailLane below;
    // the loader owns the document save lane it plugs into. Hoisted per the
    // useMapLoader max-statements ceiling.
    const {
        journeyTrail, setJourneyTrail, journeyTrailRef,
        setTravelStateRef, appendJourneyTrail, resetJourneyTrail, adoptJourneyTrailFromDoc,
    } = useJourneyTrailLane(travelStateRef, setTravelSaveVersion);
    // Resize travelState seam (plan map-resize.md): a hex resize shifts the
    // document's travelState hex lanes (destination / journey trail),
    // but this board's save ref still holds the PRE-resize bytes — the 1s
    // autosave settle would write them back over the resize. The route's
    // `map-resized-` frame (a SEPARATE event key — see useHexMapSSESync)
    // carries the authoritative post-resize travelState; this seam adopts it
    // into the save ref so the settle CONVERGES instead of reverting. It sets
    // the bytes verbatim (the server's post-resize doc is authoritative — no
    // trail re-stamp that could diverge) and bumps the save version so the
    // persistence effect rebuilds the envelope. Non-resize frames never call
    // this, so the quiet-board zero-PUT contract stays intact.
    const adoptResizedTravelState = useCallback((ts) => {
        if (ts === undefined) return;
        travelStateRef.current = ts;
        setTravelSaveVersion(prev => prev + 1);
    }, [travelStateRef, setTravelSaveVersion]);
    // True when a LOADED map file carried a live trip (improve 2026-10-26-D):
    // lets useTravelToolSync distinguish the reopen/adoption resume from an
    // external (other-tab) travel start. Set only by the load path, never by
    // SSE echoes.
    const resumedTripRef = useRef(false);
    // Dirty baseline: last envelope known to be on the server (seeded at load,
    // claimed on every write). The persistence effect PUTs only when its
    // envelope differs from this.
    const lastSavedRef = useRef(null);
    // Coalescing autosave (improve 2026-10-26-D): one travel mutation lands
    // across TWO commits (partyPosition state + the publisher's
    // travelSaveVersion bump), which PUT the full document twice. The indoor
    // map lane (src/components/map/hooks/useMapLoader.js) already collapses
    // that churn with a 1s debounce + pending queue — copied verbatim here so
    // each real mutation flushes at most ONE PUT. Benign network/save debounce
    // (no-timers-guard category), never game state.
    const pendingSaveRef = useRef(null);
    const saveTimerRef = useRef(null);
    // Documents currently on the wire, keyed by (campaign, map) — indoor twin
    // (map/hooks/useMapLoader.js). Held apart from pendingSaveRef so a
    // mid-flight re-render never double-sends the SAME document (that is what
    // absorbs the own-write SSE echo landing before the ack), while a
    // different map's document is never blocked behind it.
    const inFlightRef = useRef(new Map());
    // Live (campaign, map) target, read by the settle handlers so a flush that
    // lands after a map switch never rewrites the new map's baseline.
    const targetRef = useRef({ campaignName, mapName });
    targetRef.current = { campaignName, mapName };
    // Consecutive failed flushes for the queued document (retry ladder above);
    // reset by every success and by every genuinely new edit.
    const saveRetryRef = useRef(0);
    const unmountedRef = useRef(false);
    // Latest flushSave, read through a ref so armQueuedFlush keeps a stable
    // identity (the same idiom as onLoadRejectedRef below).
    const flushSaveRef = useRef(null);
    // Visible unsaved-changes state (bug-map-autosave-silent-write-loss twin):
    // the board's only honest signal that the disk does NOT hold what it
    // renders (HexMap mounts the shared MapSaveStatus strip from this).
    const [saveFailed, setSaveFailed] = useState(false);
    // Strip copy for the failed leg (4xx server refusal naming the rejected
    // fields vs the generic transient copy) — see mapSaveFailure.js.
    const [saveFailureCopy, setSaveFailureCopy] = useState(null);
    // Ladder exhausted (backlog 2026-12-05 run BE, indoor twin): true once the
    // final rung fails and NO further automatic attempts will fire — the strip
    // branches its copy on this so the author knows a manual Retry is the only
    // remaining recovery path. Real state (not ref-only) because the strip
    // must re-render on it; cleared by every seam that restarts the ladder
    // (Retry click, new edit) and by every success.
    const [saveRetryExhausted, setSaveRetryExhausted] = useState(false);
    // Rejected-load fallback gate (backlog map-fresh-fallback-silent): armed
    // only by applyRejectedFreshMap, disarmed by the first real (non-view)
    // edit or after one view-normalize adoption. The persistence effect
    // adopts view-only drift while armed so a zero-edit open PUTs nothing.
    const awaitingFirstEditRef = useRef(false);
    // Doc-carried generation stamp (seed/generationOpts) every save envelope re-emits
    // verbatim (VG backlog 2026-11-12) — claimed by the load paths with the held bytes.
    const carriedStampRef = useRef({});
    // Latest rejection-notice callback, read via ref so the load effect never
    // re-arms on callback identity (inline arrows from the caller would
    // re-trigger whole-document reloads).
    const onLoadRejectedRef = useRef(onLoadRejected);
    onLoadRejectedRef.current = onLoadRejected;
    // Display name for the rejected-load notice (backlog
    // map-load-notice-slug-naming): the manager row / document name the user
    // saw, read via ref so a name-identity change never re-arms the load
    // effect. Falls back to the slug for POI-entered/corrupt maps.
    const noticeDisplayNameRef = useRef(mapDisplayName);
    noticeDisplayNameRef.current = mapDisplayName;

    // One-shot mount auto-fit witness (YG backlog 2026-11-16): HexMap's view pass
    // calls this the instant a stamp-less/stale document's whole-board fit lands.
    // From this moment every envelope this session writes restamps the carried copy
    // with HEX_FIT_VERSION; the fit's own zoom/pan setters run in the same commit,
    // so the debounced flush persists fitted view + stamp together — ONE write —
    // and every subsequent mount compares byte-equal against the dirty baseline
    // (zero PUTs). A stamped mount never fits and never calls this.
    const claimMountFitStamp = useCallback(() => {
        carriedStampRef.current = { ...carriedStampRef.current, fitVersion: HEX_FIT_VERSION };
        setFitSaveVersion(prev => prev + 1);
    }, []);

    const clearSaveTimer = () => {
        if (saveTimerRef.current) {
            clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
        }
    };

    // Arms the save timer for whatever document is currently queued. Inert once
    // unmounted or with nothing pending, so the settle handlers below can hand
    // the lane back to the queue without a second branch each (indoor twin).
    const armQueuedFlush = useCallback((delay) => {
        clearSaveTimer();
        if (unmountedRef.current || !pendingSaveRef.current) return;
        saveTimerRef.current = setTimeout(() => flushSaveRef.current(), delay);
    }, []);

    // A rejected document stays queued (unless a newer edit already superseded
    // it — whole-doc PUTs are last-write-wins by design) and the lane shows the
    // shared plain-English failure strip until a flush succeeds. A deterministic
    // 4xx refusal (shape/whitelist 400, GM-guard 403) fails FAST (shared
    // decision, services/maps/mapSaveFailure.js): the same bytes can never
    // pass, so no ladder timer arms — the strip names the server's refusal
    // reason and the visible Retry control owns recovery.
    const requeueFailedSave = useCallback((pending, error) => {
        if (!pendingSaveRef.current) pendingSaveRef.current = pending;
        saveRetryRef.current += 1;
        setSaveFailed(true);
        setSaveFailureCopy(mapSaveFailureCopy(error));
        if (isDeterministicSaveRejection(error)) return;
        const exhausted = saveRetryRef.current > SAVE_RETRY_MAX_ATTEMPTS;
        setSaveRetryExhausted(exhausted);
        if (exhausted) return;
        armQueuedFlush(retryDelayMs(saveRetryRef.current));
    }, [armQueuedFlush]);

    // Sole save chokepoint (mirrors the indoor lane): the debounce flush, the
    // map-switch flush, the unmount flush and the pagehide keepalive flush all
    // route through here. Writes the name captured at QUEUE time under the
    // bytes held at FLUSH time — the cross-map guard lives in the queue step
    // below. options.keepalive routes the pending document through the
    // unload-twin PUT lane (pagehide only — see the flush effect below);
    // options.force skips the in-flight guard (unmount only). Every other
    // caller (debounce, map-switch, strip Retry) omits both.
    const flushSave = useCallback((options) => {
        clearSaveTimer();
        const pending = pendingSaveRef.current;
        const inFlight = !options?.force && pending
            && inFlightRef.current.get(docKey(pending.campaignName, pending.mapName));
        if (inFlight) {
            // This document is already on the wire for this (campaign, map).
            // A newer queued copy gets its own debounce; an identical one is
            // answered by the in-flight leg's settle handler.
            if (inFlight !== pending) armQueuedFlush(HEX_AUTOSAVE_DEBOUNCE_MS);
            return;
        }
        if (!pending) return;
        pendingSaveRef.current = null;
        if (options?.keepalive) {
            // The page is leaving: nothing on a dying tab awaits this PUT, so
            // there is no result to reconcile — claim the bytes and fire.
            lastSavedRef.current = pending.dataToSave;
            mapsService.saveMapDataKeepalive(pending.campaignName, pending.mapName, pending.dataToSave);
            return;
        }
        const key = docKey(pending.campaignName, pending.mapName);
        inFlightRef.current.set(key, pending);
        // The baseline moves ONLY once the server actually has the bytes:
        // claiming an unsaved document as saved is what let the settled-compare
        // read a lost write as a clean board (the pre-resolution pop/claim face
        // this replaces was the indoor bug, twin-filed for this lane).
        mapsService.saveMapData(pending.campaignName, pending.mapName, pending.dataToSave)
            .then(() => {
                // A flush that lands after a map switch must not move the newly
                // loaded document's baseline (the target's own load seeds it).
                const target = targetRef.current;
                if (target.campaignName === pending.campaignName && target.mapName === pending.mapName) {
                    lastSavedRef.current = pending.dataToSave;
                }
                saveRetryRef.current = 0;
                setSaveFailed(false);
                setSaveFailureCopy(null);
                setSaveRetryExhausted(false);
            })
            // Silent by design: mapsService owns the ONE console line per failed
            // leg ("Error saving map data:") — planner dedupe law (7e7e872ac /
            // 0ed1f5bb8). The old second line here made every lost save two red.
            .catch(error => requeueFailedSave(pending, error))
            .finally(() => {
                inFlightRef.current.delete(key);
                if (saveRetryRef.current === 0) armQueuedFlush(HEX_AUTOSAVE_DEBOUNCE_MS);
            });
    }, [armQueuedFlush, requeueFailedSave]);
    flushSaveRef.current = flushSave;

    // The failure strip's Retry control: clears the backoff cap and pushes the
    // queued document out immediately (no-ops on a clean board). The exhausted
    // flag clears with the cap so the strip drops the stopped-retries copy the
    // moment a fresh ladder starts (backlog 2026-12-05 run BE, indoor twin).
    const retrySave = useCallback(() => {
        saveRetryRef.current = 0;
        setSaveRetryExhausted(false);
        flushSave();
    }, [flushSave]);

    // bug-hex-map-field-lanes-two-tab-lost-update: hex twin of the indoor
    // mergeUnflushedPlayers (bdbdb850d). A foreign full-document snapshot
    // adopted on the map-data SSE echo wholesale-REPLACED `marchingOrder`, so
    // a flip still inside the 1s autosave debounce (or already flushed but
    // whose ack has not advanced the baseline yet) was stomped — the panel
    // snapped the name back and this tab's echo-chase flush replayed the
    // winner's bytes (acknowledged edit silently lost, zero feedback). The
    // whole-doc lane stays last-write-wins by design (see requeueFailedSave);
    // on ADOPTION this tab's unflushed delta is re-applied by NAME: names this
    // tab moved or added since the last-saved baseline win at their local
    // index, locally-removed names are never resurrected, and every other
    // name adopts the snapshot's position — disjoint two-tab flips then both
    // reach the next flush. The baseline lives here with the save lane, so the
    // merge is owned by this hook and useHexMapSSESync just routes present
    // `marchingOrder` snapshots through it.
    const mergeUnflushedMarchingOrder = useCallback((snapshotOrder, localOrder) => {
        const baselineOrder = lastSavedRef.current?.marchingOrder;
        if (!Array.isArray(snapshotOrder) || !Array.isArray(localOrder)
            || !Array.isArray(baselineOrder)) {
            return snapshotOrder;
        }
        // Clean board (no unflushed marching-order edits): pure snapshot
        // replace, the pre-fix bytes for the echo-suppression and adopt paths.
        if (isEqual(localOrder, baselineOrder)) return snapshotOrder;
        // Locally-removed names (in the baseline, gone locally) must never be
        // resurrected by the snapshot; foreign adds the baseline never saw land.
        const baselineNames = new Set(baselineOrder);
        const localNames = new Set(localOrder);
        const merged = snapshotOrder.filter(name => !baselineNames.has(name) || localNames.has(name));
        // Names this tab MOVED or ADDED since the baseline (local index
        // differs) win, re-inserted at their local index in ascending local
        // order; everything else keeps the snapshot's position.
        localOrder.forEach((name, localIdx) => {
            if (baselineOrder.indexOf(name) === localIdx) return;
            const current = merged.indexOf(name);
            if (current !== -1) merged.splice(current, 1);
            merged.splice(Math.min(localIdx, merged.length), 0, name);
        });
        return merged;
    }, []);

    useEffect(() => {
        // Reload whenever the live mapName differs from the name whose bytes
        // we hold (#801). isInitialized alone never re-armed, so an in-place
        // mapName change left the old map's bytes on screen AND dead-closed
        // the persistence guard (:201). A characters-identity change while a
        // load is still in flight re-fires the GET for the same name — the
        // loadMapData transport is idempotent, so this is benign.
        if (isInitialized.current && hexMapNameRef.current === mapName) return;
        isInitialized.current = true;
        setLoading(true);
        // Every fresh load owns its own fallback gate (a rejected-load
        // fallback arms it below; successful/create lanes leave it false).
        awaitingFirstEditRef.current = false;

        const ctx = {
            campaignName,
            setMapData, setGridSize, setHexCols, setMiPerHex, setTerrain, setRivers, setRoads, setPois, setPlacedEncounters,
            setZoom, setPanX, setPanY, setWeather, setTravelInit,
            setMarchingOrder, setPartyPosition, setLoading, setHeldFitVersion,
            setJourneyTrail,
            hexMapDisplayNameRef, needsResetViewRef, hexMapNameRef,
            heldMapTypeRef, heldPlacedEncountersKeyRef,
            travelStateRef, journeyTrailRef, lastSavedRef, resumedTripRef,
            awaitingFirstEditRef, carriedStampRef, storedViewRef,
            requeueFailedSave,
        };

        const loadMap = async () => {
            let loadRejected = false;
            try {
                const existing = await mapsService.loadMapData(campaignName, mapName);
                if (existing) {
                    applyExistingMap(existing, mapName, characters, ctx);
                    return;
                }
            } catch (err) {
                // No-silent-fallback law (fix#337S #798): fall through to empty-map
                // creation, but LOUD — swallowed load errors were invisible before.
                console.error('Failed to load hex map data (falling through to fresh map):', err);
                loadRejected = true;
            }

            if (loadRejected) {
                // A REJECTED load renders the fresh editor but never writes
                // disk (mirror of the indoor d737fe875 gate) — and the console
                // error alone is not enough: the user gets a named notice
                // (backlog map-fresh-fallback-silent). Only this lane fires;
                // the falsy-resolve create lane below is legitimate and
                // stays silent.
                applyRejectedFreshMap(mapName, characters, ctx);
                if (onLoadRejectedRef.current) {
                    onLoadRejectedRef.current(buildMapLoadRejectedNotice(noticeDisplayNameRef.current || mapName));
                }
                return;
            }

            await createAndSaveNewMap(campaignName, mapName, characters, ctx);
        };

        loadMap();
        // journeyTrailRef/setJourneyTrail join the deps for the
        // exhaustive-deps rule: both are STABLE identities (the sub-hook's
        // useRef + useState setter), so listing them changes nothing at
        // runtime — the rule simply cannot see through the sub-hook's
        // return-value destructuring.
    }, [campaignName, mapName, characters, requeueFailedSave, journeyTrailRef, setJourneyTrail]);

    // Persistence effect. The guards are: `loading` STATE (skip pre-load —
    // flushing there would clobber server data with empty defaults), the
    // mapName-vs-held-bytes check below, the held-document-shape check (only
    // outdoor documents may persist from this lane), and the DIRTY gate: the
    // envelope is deep-compared against the document bytes known to be on the
    // server (seeded at load from the STORED bytes via buildStoredEnvelope), so
    // a zero-edit open of a settled document — and
    // the echo of this tab's own write — never re-PUTs the whole document
    // (backlog 2026-10-26: this lane emitted six no-op PUTs per open+back).
    // The ref guard is CROSS-MAP prevention, not de-dup: the save addresses
    // the LIVE mapName, so it may only fire while that live name is the name
    // whose bytes are in state.
    // On an in-place A→B switch it therefore skips (A's bytes must never be
    // written to B's URL), the load effect reloads B with `loading` back
    // true, and the load-completion batch re-claims hexMapNameRef.current,
    // re-seeds the baseline, and re-runs this effect exactly once with B's
    // snapshot (#800 determinism, #801 stale-ref death). `loading` stays in
    // the deps so the flush cannot miss; a ref flipped after an await seam
    // (old hasLoaded.current) left flush-vs-passive-effect ordering to the
    // scheduler — mount snapshot flushed once-or-not-at-all (#800).
    useEffect(() => {
        if (loading) return;
        if (mapName !== hexMapNameRef.current) return;
        // Cross-shape guard (bug 2026-10-30 hex→indoor POI enter): a name match
        // is NOT enough — the held document must also be the OUTDOOR shape this
        // envelope builder emits. Entering an indoor-linked POI can hand this
        // component the indoor document (a keyed remount mounts fresh on the
        // indoor name; an in-place switch re-arms the load effect): the name
        // guard legitimately passes once the load claims it, and the
        // view-normalize layout effect in HexMap (needsResetViewRef → zoom/pan
        // rewrite) then dirties the just-seeded baseline — queuing a players-less
        // outdoor envelope under the INDOOR URL, 400'd only by the server
        // players guard. While the held document is not outdoor-shaped, nothing
        // here may persist; an outdoor document queued BEFORE the switch keeps
        // its queue and still flushes to its own URL (debounce or unmount
        // chokepoint). Keyed on the load-path ref, not mapData state: mapData is
        // a display slot (SSE merges into it), exactly like the held-name ref.
        if (heldMapTypeRef.current !== 'outdoor') return;

        const dataToSave = buildHexEnvelope({
            displayName: hexMapDisplayNameRef.current,
            gridSize,
            hexCols,
            miPerHex,
            terrain,
            rivers,
            roads,
            pois,
            // Canonical unbound shape = key ABSENT: a keyless doc's empty list
            // serializes to NO key (the builder omits undefined — the
            // CARRIED_DOC_KEYS idiom); a keyed doc echoes its stored `[]`, and
            // any non-empty list always rides (the GM place lane).
            placedEncounters: placedEncountersEnvelopeValue(heldPlacedEncountersKeyRef.current, placedEncounters),
            zoom,
            panX,
            panY,
            marchingOrder,
            partyPosition,
            weather,
            travelState: travelStateRef.current,
        }, carriedStampRef.current);
        // Rejected-load fallback gate (backlog map-fresh-fallback-silent):
        // while armed, the fresh document is RENDER-ONLY until real intent.
        // The needsResetViewRef centering pass (HexMap view-normalize layout
        // effect) rewrites zoom/pan one commit after the loading flip — that
        // view-only drift is normalization, so adopt those bytes into the
        // baseline instead of dirtying a document that must not exist on disk
        // yet. The mount-fit's claimed fitVersion rides the same normalization
        // gate (fitVersion leg, YG backlog 2026-11-16). Any other difference is
        // the first real edit: disarm and persist normally.
        if (awaitingFirstEditRef.current && lastSavedRef.current && !isEqual(dataToSave, lastSavedRef.current)) {
            if (isNormalizationDrift(dataToSave, lastSavedRef.current)) {
                lastSavedRef.current = dataToSave;
                awaitingFirstEditRef.current = false;
                pendingSaveRef.current = null;
                clearSaveTimer();
                return;
            }
            awaitingFirstEditRef.current = false;
        }
        // A document already queued OR already on the wire for this
        // (campaign, map) needs no second copy: the in-flight leg is what
        // absorbs the own-write SSE echo landing before the PUT's ack, which
        // would otherwise arm a byte-identical replay PUT.
        const scheduled = pendingSaveRef.current || inFlightRef.current.get(docKey(campaignName, mapName));
        if (scheduled && scheduled.mapName === mapName && scheduled.campaignName === campaignName
            && isEqual(scheduled.dataToSave, dataToSave)) {
            return; // identical document already scheduled (e.g. mid-debounce
                    // re-render) — let the single pending flush cover it
        }
        if (isEqual(dataToSave, lastSavedRef.current)) {
            // Zero-edit state churn (fresh load, echo, byte-identical publish):
            // nothing is dirtied against the server — drop any stale queue.
            pendingSaveRef.current = null;
            clearSaveTimer();
            return;
        }
        pendingSaveRef.current = { campaignName, mapName, dataToSave };
        // A genuinely new document restarts the retry ladder (the edit is also
        // the author's own retry intent).
        saveRetryRef.current = 0;
        setSaveRetryExhausted(false);
        armQueuedFlush(HEX_AUTOSAVE_DEBOUNCE_MS);
    }, [campaignName, mapName, loading, terrain, rivers, roads, pois, placedEncounters, gridSize, hexCols, miPerHex, zoom, panX, panY, marchingOrder, partyPosition, weather, travelSaveVersion, fitSaveVersion, flushSave, armQueuedFlush]);

    // Unmount: flush the last document once (SPA navigation) and stop the
    // retry ladder — a timer must never fire into a dead board. `force`
    // because there is no later seam: the newest bytes must reach the server
    // even if an earlier flush of the same document is still on the wire
    // (indoor chokepoint contract, copied). No timers advance GAME state; the
    // PUT data already lives in the loaded document's state.
    useEffect(() => () => {
        unmountedRef.current = true;
        flushSaveRef.current({ force: true });
        clearSaveTimer();
    }, []);

    // Hard-reload/tab-close safety net — indoor twin of the backlog 2026-11-24
    // QE law (bug-hex-map-unload-drops-pending-autosave): before this listener
    // the only hex flushes were the 1 s debounce and the SPA unmount, so a
    // reload or close inside the debounce window silently dropped the pending
    // document (witnessed: marching-order flip + reload at ~350 ms → disk kept
    // the old order, every connected tab adopted the rollback). `pagehide` is
    // the last event guaranteed before navigation; the keepalive PUT survives
    // the unload. Zero traffic when clean: the debounce/unmount flushes
    // consume pendingSaveRef, so a quiet mount + reload finds nothing pending
    // and PUTs nothing (and this flush's own consume/move-baseline keeps it
    // idempotent with the other lanes). bfcache resume is unreachable here
    // (live EventSource disqualifies the page — QA law), so no pageshow
    // re-announce twin is needed: a back-nav is always a fresh boot + load.
    useEffect(() => {
        const flushOnPageHide = () => flushSave({ keepalive: true });
        window.addEventListener('pagehide', flushOnPageHide);
        return () => window.removeEventListener('pagehide', flushOnPageHide);
    }, [flushSave]);

    return {
        loading, mapData, setMapData,
        gridSize, setGridSize,
        hexCols, setHexCols,
        miPerHex,
        terrain, setTerrain,
        rivers, setRivers,
        roads, setRoads,
        pois, setPois,
        placedEncounters, setPlacedEncounters,
        marchingOrder, setMarchingOrder,
        partyPosition, setPartyPosition,
        weather, setWeather,
        travelInit, setTravelInit,
        travelSaveVersion,
        travelStateRef, setTravelStateRef,
        resumedTripRef,
        journeyTrail, appendJourneyTrail, resetJourneyTrail, adoptJourneyTrailFromDoc,
        adoptResizedTravelState,
        zoom, setZoom,
        panX, setPanX,
        panY, setPanY,
        heldFitVersion, claimMountFitStamp,
        needsResetViewRef, storedViewRef,
        hexMapNameRef,
        hexMapDisplayNameRef,
        saveFailed, saveFailureCopy, saveRetryExhausted, retrySave,
        mergeUnflushedMarchingOrder,
    };
}

export default useMapLoader;
