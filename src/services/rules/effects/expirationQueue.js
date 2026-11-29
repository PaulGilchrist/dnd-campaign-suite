import { getRuntimeValue, setRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';
import utils from '../../ui/utils.js';
import { clearExpirationEffects } from './clearExpirationEffects.js';
import { KEY } from './turnStartEffects.js';

/**
 * Add an expiration entry to the runtime store.
 * OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — supersedes the 2026-10
 * Infinity-sentinel program): 1 round = 6 seconds; every authored duration
 * arrives as a FINITE round count converted at that rate (1 minute → 10,
 * 10 minutes → 100, 1 hour → 600, 24 hours → 14,400). The `until` MARKER is
 * the sweep class — one of 'combat' / 'rest' / 'longRest' (see
 * SWEEP_CLASS_SEAMS for the full ladder; unmarked = count-only / manual) —
 * read by sweepCombatScopedExpirations. Canonical shape: FINITE count +
 * class marker, whichever seam hits first wins. `rounds: Infinity`
 * is RETIRED as a duration sentinel. The `rounds ?? Infinity` default below
 * survives only as (a) the creature-anchored design-hold contract (no authored
 * duration; expireOnCreatureName owns the boundary) and (b) tolerance for
 * LEGACY DISK entries whose retired Infinity serialized to `null` through the
 * JSON store — such entries stay silently retained at round seams until a
 * sweep/manual seam drains them (no-clock law: never fabricate a clock).
 */
export function addExpiration({ attackerName, targetName, effects, campaignName, rounds, expireOnCreatureName, until = null }) {
    // BA-001 / §39: the former two un-awaited writes on the same
    // /changes/<Name> replace-route could reorder network-side — the seed
    // [] POST landing last wiped the entry, so pendingExpirations stayed []
    // and expireStaleEffects had nothing to consume (Dodge never cleared).
    // One merged write carrying the appended entry fixes it app-wide.
    const stored = getRuntimeValue(attackerName, KEY);
    const list = Array.isArray(stored) ? stored : [];
    const currentRound = getCurrentCombatRound(campaignName);
    const entry = { target: targetName, effects, appliedRound: currentRound, expiryRounds: rounds ?? Infinity, expireOnCreatureName: expireOnCreatureName ?? null };
    // The sweep-class marker rides ONLY when the caller passes one — plain
    // finite clocks (sub-minute rounds, concentration-adjacent anchors,
    // indeterminate holds) stay unmarked and drain at NO sweep seam.
    if (until) entry.until = until;
    setRuntimeValue(attackerName, KEY, [
        ...list,
        entry
    ], campaignName);
}

/**
 * fix#1298 per-entry clock resolution (no-clock law: corrupt entries get a
 * LOUD warning + retention, never a fabricated default clock). Returns
 * { ok: true, expirationRound } for evaluable entries, or { ok: false }
 * AFTER the required console.error for data holes. Non-clock immortals stay
 * SILENT here: the addExpiration `rounds ?? Infinity` creature-anchored
 * design-hold contract (no authored duration — expireOnCreatureName owns the
 * boundary), and RETIRED-shape legacy reads (a disk entry whose Infinity
 * serialized to `null`/absent expiryRounds). Marker-carrying legacies are
 * drained by sweepCombatScopedExpirations (fix#127/#174); this lane never
 * fabricates a clock.
 */
function resolveExpirationRound(item, { targetOwner, campaignName }) {
    const rounds = item.expiryRounds ?? Infinity;
    if (rounds === Infinity) {
        // Round seam immortal BY DESIGN (silent). The creature seam still
        // needs a finite appliedRound anchor; a missing one is a data hole.
        if (item.expireOnCreatureName && !Number.isFinite(item.appliedRound)) {
            console.error('[expirationQueue] expireOnCreatureName anchor unresolvable — missing/non-finite appliedRound; retained', {
                target: item.target, expireOnCreatureName: item.expireOnCreatureName, targetOwner, campaignName,
            });
            return { ok: false };
        }
        return { ok: true, expirationRound: Infinity };
    }
    if (!Number.isFinite(rounds) || !Number.isFinite(item.appliedRound)) {
        // fix#1298 :48 seam: expirationRound would be NaN (or a string
        // concat), so `currentRound >= expirationRound` could never mature
        // this entry — the silent-immortal hole. Loud-retained.
        console.error('[expirationQueue] entry cannot age — missing/non-finite appliedRound or expiryRounds; retained', {
            target: item.target, appliedRound: item.appliedRound, expiryRounds: item.expiryRounds, targetOwner, campaignName,
        });
        return { ok: false };
    }
    return { ok: true, expirationRound: item.appliedRound + rounds };
}

/**
 * Process a single expiration list: remove expired entries, keep the rest.
 * Expired = currentRound >= appliedRound + expiryRounds.
 * Also expires when expireOnCreatureName is set and the active creature matches.
 * Returns { processed, expiredCount, changed }.
 *
 * fix#1298 (#1298) corrupt-entry isolation — fix#86/#111 family: one poison
 * entry must never strand its siblings (#105/#111 starvation lesson applied
 * to the queue). Pre-fix seams, both repaired here:
 * - :47 a null entry TypeErrors on `item.expiryRounds`, aborting the whole
 *   loop; the caller's outer catch (expireStaleEffects.js:113) then logged
 *   once and swallowed the pass, so every LATER entry in that store — and
 *   every later phase — went unprocessed.
 * - :48 a missing appliedRound computed `NaN + rounds` = NaN expirationRound;
 *   `currentRound >= NaN` is never true, so the corrupt entry was retained
 *   FOREVER with no clock AND no warning — a silent state leak.
 * Posture (no-clock law: never fabricate a clock to paper over a hole):
 * - corrupt entries (null, non-finite expiryRounds, non-finite appliedRound
 *   on a finite round clock, or an expireOnCreatureName anchor with no
 *   finite appliedRound) → console.error LOUD + RETAIN in the store — never
 *   silently immortal, never silently dropped; nothing leaves the list
 *   except on a real expiry seam.
 * - designed-hold entries (expiryRounds Infinity — the addExpiration
 *   `rounds ?? Infinity` creature-anchored contract, and RETIRED legacy
 *   shapes: the old until:'combat' Infinity sentinel, or its JSON-disk
 *   `expiryRounds: null` residue) → MUST stay SILENT here (fix#127/#174
 *   pins); sweep seams own their boundaries (:123-138). Under the owner
 *   duration law (2026-11-29) the CANONICAL shape is a FINITE expiryRounds —
 *   finite+marker entries mature right here at `currentRound >= appliedRound +
 *   expiryRounds` exactly like plain finite clocks; the marker only adds the
 *   earlier drain option at the sweep seams (whichever hits first wins).
 * With the per-entry try/catch below, the caller's outer catch is now a
 * last resort for catastrophic-only failures (store read/write blowups):
 * entry-field errors can no longer reach it.
 *
 * NB-1 (lane B, 2026-11-29): `processed` keeps only references it took OUT
 * of the incoming `list` (retention/exception branches included), so the
 * FIRED entries are derivable by callers as the identity difference
 * `list.filter(e => !processed.includes(e))` — the reload-merge contract
 * (mergeAfterDispatch) without widening the return shape.
 */
export function processExpirationList(list, currentRound, targetOwner, campaignName, activeName) {
    if (!Array.isArray(list) || !list.length) return { processed: [], expiredCount: 0, changed: false };

    let newEntries = [];
    let expiredCount = 0;
    let changed = false;

    for (const item of list) {
        try {
            if (!item) {
                // fix#1298: loud-skip + retain — unprocessable, but never
                // silently erased (the warning is the audit record).
                console.error('[expirationQueue] null entry skipped', { targetOwner, campaignName });
                newEntries.push(item);
                continue;
            }
            const clock = resolveExpirationRound(item, { targetOwner, campaignName });
            if (!clock.ok) {
                newEntries.push(item);
                continue;
            }
            const isRoundExpired = currentRound >= clock.expirationRound;
            const isCreatureExpired = item.expireOnCreatureName && activeName &&
                utils.getName(item.expireOnCreatureName) === utils.getName(activeName) &&
                currentRound > item.appliedRound;
            const isExpired = isRoundExpired || isCreatureExpired;
            if (isExpired) {
                // The entry itself rides along so condition legs can log
                // round-anchor vs rounds-clock provenance in the removed row.
                clearExpirationEffects(item.effects, item.target, targetOwner, campaignName, item);
                expiredCount++;
                changed = true;
            } else {
                newEntries.push(item);
            }
        } catch (_e) {
            // Per-entry last resort (e.g. clearExpirationEffects throwing
            // mid-clear): log loud, retain the entry for the next seam, and
            // keep processing siblings — this is what used to escape to the
            // caller's outer catch and starve the whole pass.
            console.error('[expirationQueue] entry processing failed — retained for next seam', { targetOwner, campaignName }, _e);
            newEntries.push(item);
        }
    }

    return { processed: newEntries, expiredCount, changed };
}

/**
 * NB-1 (lane B, 2026-11-29) — reload-merge after entry dispatch.
 * A clearExpirationEffects handler may arm a NEW clock on the SAME store it
 * is being processed from (mid-expiry nested addExpiration — the FP
 * frightful_presence_immunity_grant leg routes through
 * frightfulPresenceService.grantFrightfulPresenceImmunity, whose addExpiration
 * re-reads the store, still holding the fired entries, and appends). A caller
 * that rewrote its pre-dispatch snapshot would silently squash that
 * just-armed clock (the race documented at clearExpirationEffects.js). The
 * store keeps object identity across get/setRuntimeValue (no clone), so the
 * honest rewrite is: RE-READ the store after dispatch and remove only the
 * fired entries by identity — late arrivals survive. With zero nested writes
 * the fresh list is the original list, so the merge reproduces the pre-merge
 * survivor list byte-for-byte (byte-parity).
 */
export function mergeAfterDispatch(list, fallback, expired) {
    if (!Array.isArray(list) || !list.length) return fallback;
    // Identity first (the live store keeps references across get/set); fall
    // back to serialized bytes so stores/mocks that re-materialize entries
    // per read still drain correctly. A late arrival byte-identical to a
    // just-fired entry is dropped — the only producer that could arm one
    // (an FP immunity re-grant) is deduped upstream (#1368(c)).
    const doomed = new Set(expired);
    const doomedBytes = expired.map(e => JSON.stringify(e));
    return list.filter(e => !doomed.has(e) && !doomedBytes.includes(JSON.stringify(e)));
}

/**
 * Expire stale pendingExpirations for a single creature's store.
 * Returns true if any entries were expired.
 */
export function expireForCreature(attackerName, currentRound, campaignName) {
    let list = getRuntimeValue(attackerName, KEY);
    if (!Array.isArray(list)) {
        list = [];
        setRuntimeValue(attackerName, KEY, list, campaignName);
    }
    const { processed, changed } = processExpirationList(list, currentRound, attackerName, campaignName, attackerName);
    if (changed) {
        // NB-1 reload-merge: keep clocks armed by mid-dispatch handlers.
        const expired = list.filter(e => !processed.includes(e));
        setRuntimeValue(attackerName, KEY, mergeAfterDispatch(getRuntimeValue(attackerName, KEY), processed, expired), campaignName);
    }
    return changed;
}

/**
 * Scan all runtime stores for entries targeting a specific name and expire them.
 * Returns true if any entries were expired.
 */
export function expireForTarget(targetName, currentRound, campaignName) {
    const allKeys = getAllStoreKeys();
    let totalChanged = false;

    for (const key of allKeys) {
        if (typeof key !== 'string') continue;
        if (key.toLowerCase() === targetName.toLowerCase()) continue;

        const list = getRuntimeValue(key, KEY);
        if (!Array.isArray(list) || !list.length) continue;

        const { processed, changed } = processExpirationList(list, currentRound, key, campaignName, targetName);
        if (changed) {
            // NB-1 reload-merge: keep clocks armed by mid-dispatch handlers.
            const expired = list.filter(e => !processed.includes(e));
            setRuntimeValue(key, KEY, mergeAfterDispatch(getRuntimeValue(key, KEY), processed, expired), campaignName);
            totalChanged = true;
        }
    }

    return totalChanged;
}

/**
 * OWNER DURATION LAW (AGENTS.md 2026-11-29) — the full SWEEP-CLASS ladder.
 * Finite round counts (1 round = 6 seconds) ALWAYS ride the entry; the
 * `until` marker selects WHICH seams additionally drain it (whichever seam
 * hits first wins, exactly once):
 *   • NO marker (class 1 sub-minute clocks, class 5 indeterminate/no-clock
 *     holds) — absent from this map BY CONSTRUCTION: drained by NO sweep
 *     seam, only by count maturity or a manual GM action.
 *   • 'combat'   — new initiative roll / board clear, short rest, long rest.
 *   • 'rest'     — short OR long rest ONLY; an initiative roll/board clear
 *                  must NEVER drain it (save-granted immunities ≥1h <24h).
 *   • 'longRest' — LONG rest only (day-scale ≥24h: petrification, Frightful
 *                  Presence 24-hr immunity, Animal Friendship, Animal Shapes).
 * Unknown marker values map to nothing and therefore drain at no seam —
 * the manual-GM-action posture, never a guessed class.
 */
export const SWEEP_CLASS_SEAMS = {
    combat: ['newCombat', 'shortRest', 'longRest'],
    rest: ['shortRest', 'longRest'],
    longRest: ['longRest'],
};

/** True only when the entry's marker class includes `seam`
 * ('newCombat' | 'shortRest' | 'longRest'). Unmarked and indeterminate
 * entries answer false at every seam (class 1/5 = count/manual only). */
export function entryDrainsAtSweepSeam(entry, seam) {
    const seams = SWEEP_CLASS_SEAMS[entry?.until];
    return !!seams && seams.includes(seam);
}

/**
 * The UNIVERSAL ELAPSED-TIME LADDER classifier (sweepClassForRounds) and its
 * class-true early-end log copy (sweepClassEarlyEndCopy) — canonical law
 * surface re-exported here, definitions in the zero-import leaf
 * ./durationLadder.js (lane C dedupe, 2026-11-29) so light formatters share
 * the single source without importing this module's engine graph.
 */
export { sweepClassForRounds, sweepClassEarlyEndCopy } from './durationLadder.js';

/**
 * no-timers plan T3/T4 — seam-aware sweep across the full class ladder.
 *
 * OWNER DURATION LAW (AGENTS.md 2026-11-29): every swept entry carries a
 * FINITE round count AND one of the 'combat' / 'rest' / 'longRest' markers.
 * The count matures at round seams via processExpirationList; this sweeper
 * is the EARLIER, CLASS-AWARE drain — `seam` is the boundary being crossed
 * ('newCombat' for a NEW INITIATIVE ROLL / board clear, 'shortRest',
 * 'longRest'; the fix#20-era seams wired at createCreatureHandlers.js:374 /
 * restRules-shortRest.js:451 / restRules-longRest.js:650 via
 * zoneDurationClock's gated wrappers). It runs each drained entry's
 * clearExpirationEffects so the zone badge / targetEffects / tracking key go
 * with it — for every store (new combat) or just the resting creature's
 * store (rests). Whichever seam fires first clears the entry exactly once: a
 * round-matured entry is already gone from the list before any later sweep
 * sees it. RETIRED legacy reads (Infinity serialized to `expiryRounds: null`
 * on disk) carry their marker too and are drained here — never at a round
 * seam, and never silently.
 *
 * Entries the seam does not class-match (unmarked clocks, concentration, and
 * the higher classes at a lower seam — 'rest'/'longRest' NEVER at
 * initiative, 'longRest' NEVER at a short rest) are NEVER touched, and no
 * pendingExpirations list is rewritten when nothing matches ⇒ zero writes
 * when nothing was armed (byte-parity).
 * `seam` defaults to 'newCombat' — the most conservative class set (only
 * 'combat' drains), byte-identical to the pre-ladder 'combat'-only filter
 * for every existing caller.
 * Returns the number of swept entries.
 */
export function sweepCombatScopedExpirations({ campaignName, ownerName = null, seam = 'newCombat' }) {
    if (!campaignName) return 0;
    const keys = ownerName ? [ownerName] : (getAllStoreKeys() || []);
    let swept = 0;
    for (const key of keys) {
        if (typeof key !== 'string') continue;
        const list = getRuntimeValue(key, KEY);
        if (!Array.isArray(list) || !list.length) continue;
        const doomed = list.filter((e) => entryDrainsAtSweepSeam(e, seam));
        if (!doomed.length) continue;
        doomed.forEach((e) => clearExpirationEffects(e.effects, e.target, key, campaignName, e));
        // NB-1 reload-merge: a drain leg may arm a fresh clock on this same
        // store mid-dispatch (the FP immunity grant); re-read and drop the
        // swept entries by identity so late arrivals survive.
        setRuntimeValue(key, KEY, mergeAfterDispatch(getRuntimeValue(key, KEY), list.filter((e) => !doomed.includes(e)), doomed), campaignName);
        swept += doomed.length;
    }
    return swept;
}
