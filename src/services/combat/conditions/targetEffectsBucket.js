// CANONICAL HOME for every write to the campaign `targetEffects` bucket
// (2026-12-01 run H backlog, owner ruling 2026-12-01: drain-to-evict is
// producer law, not a per-lane opt-in). Producers that filter/drain rows must
// never persist an emptied bucket as an `[]` ghost in change-data: the lane
// that empties the bucket DELETEs the key outright (deleteRuntimeKey → server
// DELETE + null echo → applyStoreUpdate removes it on every mounted tab).
// Buckets that still hold rows keep the exact whole-bucket broadcast POST
// every reader/SSE tab already trusts. Mirrors setSavePromptBucket
// (services/automation/common/savePrompt.js) and generalises the private
// setTargetEffectsBucket copies 421eb7be4 left in
// components/initiative/ConditionEffectBadges.jsx and
// services/rules/features/hpMaxReduceManualEnd.js. Every reader already does
// `getRuntimeValue('campaign', 'targetEffects') || []`, so GET-absent and `[]`
// are the same truth — only the dust differs.
import { setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';

// CANONICAL te-row target resolution (backlog 2026-12-01 run H silent-badge-
// filter): one shape the badge lane all reads the same way — scalar `target`,
// legacy array `target` (first entry), or a `targetName`-only row written by
// a hand/edge producer that skipped the `target` key. Returns undefined only
// when the row carries NEITHER — that row is an unrenderable ghost the read
// side console.warns instead of dropping silently.
const firstFilled = value =>
    Array.isArray(value)
        ? (value.length > 0 ? value[0] : undefined)
        : (value != null && value !== '' ? value : undefined);

/**
 * Resolve a te row's subject creature name: `target` (scalar or first array
 * entry) first, `targetName` as the documented fallback, undefined for a
 * row missing both.
 */
export function resolveTeTarget(te) {
    if (!te) return undefined;
    return firstFilled(te.target) ?? firstFilled(te.targetName);
}

// Ghost disclosure for rows resolving to NO subject (missing both target and
// targetName): filtering them out silently left a dead-effect row that only a
// change-data GET revealed. console.warn names the offending row instead.
// Deduped by row object identity so a 15-card board warns ONE time per
// ghost, not once per card/re-render.
const warnedGhosts = new WeakSet();

export function warnUnresolvedTeRow(te) {
    if (!te || resolveTeTarget(te) !== undefined) return;
    if (warnedGhosts.has(te)) return;
    warnedGhosts.add(te);
    console.warn('targetEffects row missing target:', te);
}

// Write-seam normalization: a row missing `target` but carrying a non-empty
// `targetName` gains `target: targetName` (shallow copy) so every reader —
// badge lane, engine, sweeps — sees the one canonical shape. Rows that
// already carry a target (any accepted shape) are written byte-unchanged,
// same object reference, never mutated in place.
function normalizeTeRow(row) {
    if (!row || firstFilled(row.target) !== undefined || firstFilled(row.targetName) === undefined) return row;
    return { ...row, target: row.targetName };
}

/**
 * Write the whole campaign `targetEffects` bucket.
 *
 * @param {Array} rows the full replacement bucket (surviving te rows).
 * @param {string} campaignName
 * @param {boolean} [skipSync] tolerated pass-through for SSE-echoed lanes
 *   (summonedCreatureService et al. historically passed `true`; the
 *   setRuntimeValue POST lane ignores the flag today, and the evict branch is
 *   inherently local-mirror + DELETE, so it is forwarded unchanged rather
 *   than dropped — converted call sites keep their exact argument shape).
 */
export function writeTargetEffectsBucket(rows, campaignName, ...skipSyncRest) {
    if (!rows || rows.length === 0) {
        deleteRuntimeKey('campaign', 'targetEffects', campaignName);
        return;
    }
    // Spread keeps the POST lane byte-faithful to each converted call site:
    // 4-arg writers stay 4-arg (skipSync never enters the call), 5-arg
    // writers forward their flag value verbatim.
    setRuntimeValue('campaign', 'targetEffects', rows.map(normalizeTeRow), campaignName, ...skipSyncRest);
}
