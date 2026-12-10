// @maintained-by-ai
// journeyTrail helpers (map-campaign-weave §4) — the ONE shape authority for
// the persistent trail's two document keys (travelState.visitedHexes /
// visitedPois): normalize-on-read, ring-buffer caps on append, and the
// save-lane sync that reconciles the trip-scoped publisher snapshots with the
// persistent trail. Pure functions — no harness needed.
import {
    JOURNEY_TRAIL_HEX_CAP,
    JOURNEY_TRAIL_POI_CAP,
    emptyJourneyTrail,
    trailFromTravelState,
    trailIsEmpty,
    appendVisitedHex,
    appendVisitedPois,
    syncTrailIntoTravelState,
} from './journeyTrail.js';

describe('journeyTrail — emptyJourneyTrail / trailFromTravelState', () => {
    it('emptyJourneyTrail answers the canonical empty shape (fresh arrays every call)', () => {
        const a = emptyJourneyTrail();
        const b = emptyJourneyTrail();
        expect(a).toEqual({ visitedHexes: [], visitedPois: [] });
        expect(a).not.toBe(b);
    });

    it('trailFromTravelState normalizes any document read into the canonical shape', () => {
        expect(trailFromTravelState(null)).toEqual({ visitedHexes: [], visitedPois: [] });
        expect(trailFromTravelState(undefined)).toEqual({ visitedHexes: [], visitedPois: [] });
        expect(trailFromTravelState({ travelMode: 'traveling', path: [] }))
            .toEqual({ visitedHexes: [], visitedPois: [] });
    });

    it('trailFromTravelState drops malformed entries (a hand-edited doc cannot poison the renderer)', () => {
        const trail = trailFromTravelState({
            visitedHexes: [
                { col: 3, row: 4 },
                { col: 'x', row: 4 },
                { col: 3.5, row: 4 },
                null,
                'nope',
                { col: 5, row: 6 },
            ],
            visitedPois: ['poi-1', '', 42, 'poi-1', null, 'poi-2'],
        });
        expect(trail.visitedHexes).toEqual([{ col: 3, row: 4 }, { col: 5, row: 6 }]);
        // POI ids dedupe (set semantics — a revisited landmark is one beat).
        expect(trail.visitedPois).toEqual(['poi-1', 'poi-2']);
    });

    it('trailIsEmpty answers true for null/empty and false for any record', () => {
        expect(trailIsEmpty(null)).toBe(true);
        expect(trailIsEmpty(emptyJourneyTrail())).toBe(true);
        expect(trailIsEmpty({ visitedHexes: [{ col: 0, row: 0 }], visitedPois: [] })).toBe(false);
        expect(trailIsEmpty({ visitedHexes: [], visitedPois: ['poi-1'] })).toBe(false);
    });
});

describe('journeyTrail — append lanes', () => {
    it('appendVisitedHex preserves visit order and never mutates the input', () => {
        const start = emptyJourneyTrail();
        const one = appendVisitedHex(start, { col: 1, row: 2 });
        const two = appendVisitedHex(one, { col: 3, row: 4 });
        expect(two.visitedHexes).toEqual([{ col: 1, row: 2 }, { col: 3, row: 4 }]);
        expect(start.visitedHexes).toEqual([]);
        expect(one).not.toBe(two);
    });

    it('appendVisitedHex copies the hex (a caller-mutated object cannot corrupt the trail)', () => {
        const mutable = { col: 1, row: 2 };
        const trail = appendVisitedHex(emptyJourneyTrail(), mutable);
        mutable.col = 99;
        expect(trail.visitedHexes[0]).toEqual({ col: 1, row: 2 });
    });

    it('appendVisitedHex refuses malformed hexes (identity return — the append lane no-ops)', () => {
        const trail = emptyJourneyTrail();
        expect(appendVisitedHex(trail, null)).toBe(trail);
        expect(appendVisitedHex(trail, { col: 'x', row: 2 })).toBe(trail);
    });

    it(`appendVisitedHex ring-buffers at ${JOURNEY_TRAIL_HEX_CAP} — the OLDEST entries slide off`, () => {
        let trail = emptyJourneyTrail();
        for (let i = 0; i < JOURNEY_TRAIL_HEX_CAP + 50; i++) {
            trail = appendVisitedHex(trail, { col: i, row: 0 });
        }
        expect(trail.visitedHexes).toHaveLength(JOURNEY_TRAIL_HEX_CAP);
        // The newest hex is present; the oldest 50 slid off.
        expect(trail.visitedHexes[0]).toEqual({ col: 50, row: 0 });
        expect(trail.visitedHexes[JOURNEY_TRAIL_HEX_CAP - 1]).toEqual({ col: JOURNEY_TRAIL_HEX_CAP + 49, row: 0 });
    });

    it('appendVisitedPois dedupes (first-visit order kept) and returns the SAME reference on a no-op', () => {
        const start = { visitedHexes: [{ col: 1, row: 1 }], visitedPois: ['poi-1'] };
        const noop = appendVisitedPois(start, ['poi-1']);
        expect(noop).toBe(start);
        const appended = appendVisitedPois(start, ['poi-2', 'poi-1', 'poi-3']);
        expect(appended.visitedPois).toEqual(['poi-1', 'poi-2', 'poi-3']);
        expect(appended.visitedHexes).toEqual([{ col: 1, row: 1 }]);
        expect(start.visitedPois).toEqual(['poi-1']);
    });

    it('appendVisitedPois drops malformed ids and ring-buffers at the POI cap', () => {
        let trail = emptyJourneyTrail();
        const ids = Array.from({ length: JOURNEY_TRAIL_POI_CAP + 10 }, (_, i) => `poi-${i}`);
        trail = appendVisitedPois(trail, [...ids, '', 42, null]);
        expect(trail.visitedPois).toHaveLength(JOURNEY_TRAIL_POI_CAP);
        expect(trail.visitedPois[0]).toBe('poi-10');
        expect(trail.visitedPois[JOURNEY_TRAIL_POI_CAP - 1]).toBe(`poi-${JOURNEY_TRAIL_POI_CAP + 9}`);
    });
});

describe('journeyTrail — syncTrailIntoTravelState (the ONE seam where the lifetimes meet)', () => {
    const trail = { visitedHexes: [{ col: 1, row: 2 }], visitedPois: ['poi-1'] };

    it('null bytes + empty trail → null (the pristine no-trip shape)', () => {
        expect(syncTrailIntoTravelState(null, emptyJourneyTrail())).toBeNull();
        expect(syncTrailIntoTravelState(undefined, emptyJourneyTrail())).toBeNull();
    });

    it('null bytes + non-empty trail → the trail-only object that keeps it on disk', () => {
        expect(syncTrailIntoTravelState(null, trail)).toEqual(trail);
    });

    it('trip snapshot + empty trail → the SAME reference (byte-identical, zero dirty churn)', () => {
        const snapshot = { travelMode: 'traveling', path: [{ col: 0, row: 0 }] };
        expect(syncTrailIntoTravelState(snapshot, emptyJourneyTrail())).toBe(snapshot);
    });

    it('trip snapshot + non-empty trail → a stamped copy (the snapshot itself untouched)', () => {
        const snapshot = { travelMode: 'traveling', pathIndex: 3 };
        const synced = syncTrailIntoTravelState(snapshot, trail);
        expect(synced).toEqual({ travelMode: 'traveling', pathIndex: 3, ...trail });
        expect(snapshot).toEqual({ travelMode: 'traveling', pathIndex: 3 });
    });

    it('doc bytes carrying stale trail keys + empty trail → keys STRIPPED', () => {
        // A trip-less doc returns to the pristine null after a reset…
        expect(syncTrailIntoTravelState({ ...trail }, emptyJourneyTrail())).toBeNull();
        // …a live trip keeps its trip fields minus the trail keys.
        expect(syncTrailIntoTravelState({ travelMode: 'paused', ...trail }, emptyJourneyTrail()))
            .toEqual({ travelMode: 'paused' });
    });

    it('doc bytes carrying stale trail keys + non-empty trail → keys restamped (reset-then-append)', () => {
        const doc = { travelMode: 'traveling', visitedHexes: [{ col: 9, row: 9 }], visitedPois: ['old'] };
        expect(syncTrailIntoTravelState(doc, trail))
            .toEqual({ travelMode: 'traveling', ...trail });
    });

    it('the reset→publish cycle round-trips: arrival after a reset lands the pristine null', () => {
        // Publisher emits null on trip exit; the loader stamps the (empty)
        // trail → null; the document sheds the trail exactly like a reset.
        const stamped = syncTrailIntoTravelState(null, emptyJourneyTrail());
        expect(stamped).toBeNull();
    });
});