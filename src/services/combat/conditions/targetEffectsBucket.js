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
    setRuntimeValue('campaign', 'targetEffects', rows, campaignName, ...skipSyncRest);
}
