import { getCombatContext } from '../rules/combat/damageUtils.js'
// #1074 fix: retired fallback was getRuntimeValue('campaign','activeCreatureName',campaignName) — arity-2 read (useRuntimeState.js:63), campaignName ignored, cross-context bleed.

export { getCombatContext }

// In-memory store for combat data (synced via SSE events), keyed by campaign name
const cachedCombatSummaries = new Map()

/**
 * Call this when combat summary is updated on the server.
 * Used by Initiative.jsx to seed the cache from its SSE handler.
 */
export function setCombatSummaryCache(summary, campaignName) {
  if (campaignName) {
    if (summary === null) {
      cachedCombatSummaries.delete(campaignName)
    } else {
      cachedCombatSummaries.set(campaignName, summary)
    }
  }
}

/**
 * Ack-time cache publish for GUARDED board writers (bug-two-tab-quick-spawn-
 * lost-update-audit-divergence): the join/load/+NPC lanes publish their
 * accepted board to sync cache readers after the POST acks — but when another
 * tab's guarded commit (a HIGHER boardVersion, e.g. a 409 re-apply) is echoed
 * into this tab while the ack-resume chain is still running, a blind publish
 * rewinds the cache to the stale local clone and the tab keeps rendering its
 * own board forever (no further echo ever arrives) while the server moved on.
 * Publish only when the incoming board is at least as new as the cache —
 * boardVersion is monotonic across guarded writers (server stamp-carry keeps
 * the chain alive through unguarded writes). A board or cache WITHOUT a numeric
 * stamp (legacy lanes, mocks, pre-version campaigns) never blocks: the
 * historical publish semantics are unchanged for them. Returns whether the
 * publish happened so callers gate their paired React state write identically.
 */
export function setCombatSummaryCacheIfCurrent(summary, campaignName) {
  const incoming = Number(summary?.boardVersion)
  const live = campaignName ? cachedCombatSummaries.get(campaignName) : null
  const liveVersion = Number(live?.boardVersion)
  if (Number.isFinite(liveVersion) && Number.isFinite(incoming) && incoming < liveVersion) {
    return false
  }
  setCombatSummaryCache(summary, campaignName)
  return true
}

function resolveActiveCreatureName(fromApi, campaignName) {
  if (fromApi.activeCreatureName) return
  if (fromApi.creatures?.length > 0) {
    fromApi.activeCreatureName = fromApi.creatures[0].name
  }
  if (fromApi.activeCreatureName) return
  const cached = getActiveCreatureName(campaignName) // #1074-fix: campaign-keyed cache, was current-context runtime read
  if (cached) {
    fromApi.activeCreatureName = cached
  }
}

export async function loadCombatSummary(campaignName, { strict = false } = {}) {
  if (!campaignName) return null
  try {
    const fromApi = await getCombatContext(campaignName, { strict })
    if (!fromApi) return null
    resolveActiveCreatureName(fromApi, campaignName)
    setCombatSummaryCache(fromApi, campaignName)
    return fromApi
  } catch (error) {
    // strict (EB Join lane): a transport failure must reach the caller —
    // returning null here would normalize a possibly-live board away.
    // Lenient loads keep the null-as-"no combat" degradation (default).
    if (strict) throw error
    console.warn('[combatData] Combat context unavailable from API:', error)
  }
  return null
}

export function getCombatSummary(campaignName) {
  if (!campaignName) return null
  return cachedCombatSummaries.get(campaignName) ?? null
}

export async function loadActiveCreatureName(campaignName) {
  if (campaignName) {
    try {
      const fromApi = await getCombatContext(campaignName)
      if (fromApi?.activeCreatureName) {
        return fromApi.activeCreatureName
      }
      const cached = getActiveCreatureName(campaignName) // #1074-fix: campaign-keyed cache, was current-context runtime read
      if (cached) {
        return cached
      }
    } catch (error) { console.warn('[combatData] Active creature name unavailable from API:', error) }
  }
  return null
}

export function getActiveCreatureName(campaignName) {
  const cs = getCombatSummary(campaignName)
  if (!cs) return null
  return cs.activeCreatureName || null
}

export async function loadCurrentCombatRound(campaignName) {
  const cs = await loadCombatSummary(campaignName)
  return cs?.round ?? 1
}

export function getCurrentCombatRound(campaignName) {
  const cs = getCombatSummary(campaignName)
  if (!cs) return 1
  return cs.round ?? 1
}
