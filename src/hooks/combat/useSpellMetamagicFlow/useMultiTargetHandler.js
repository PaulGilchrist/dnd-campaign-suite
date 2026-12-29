import { addEntry } from '../../../services/ui/logService.js'

// Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S193/#1218
// spellLevel sibling-tail census): the retired `pending.spellLevel || 0` tails
// in this file laundered a pending with NO spellLevel into a fabricated
// level-0 cast row. Census: the production arm site stamps a numeric
// spellLevel — handleMultiTargetGate validate-firsts spell.level and refuses
// before the arm (useSpellMetamagicGates.js, S193/#1218), so the tails fired
// only on un-armable corrupt shapes reaching these handlers — and the
// laundered 0 WOULD reach the chronicle. This is the multi-target lane's belt
// per #1215's refuseCorruptSkipPending template. Validate-first (== null — a
// legal level 0, i.e. Word of Radiance's cantrip pending, flows through), loud
// console.error naming the defect + the corrupt pending, honest refusal
// (true — the handler returns BEFORE the clear + the row: no pending
// dismissal, zero writes).
function refuseCorruptPendingSpellLevel(pending, seam) {
  if (pending.spellLevel == null) {
    console.error(`[useMultiTargetHandler] ${seam}: refusing for "${pending.spellName}" — pending.spellLevel is missing; corrupt pending. No cast row, no execute, no write.`);
    return true;
  }
  return false;
}

// Charter Class A (B5-13 no-fallback law — creatureTargets sibling-tail census,
// Batch #482): the retired `pending.creatureTargets || []` tails laundered a
// pending with NO (or an empty) roster into a fabricated chronicle row
// (targets: [], targetName: null), and `targetName: targets[0] || null`
// launders an empty-string first target to null. Census: the sole production
// arm site REFUSES empty rosters — handleMultiTargetGate (useSpellMetamagicGates.js)
// returns false on creatureTargets.length === 0, never arming such a pending —
// and stamps string name rosters from getCreatureTargets, so a missing/empty/
// non-name-entry roster reaching these handlers is the same un-armable
// corrupt-shape belt gap as #1218. Validate-first (mirrors the arm site's
// refusal), loud console.error naming the defect + the corrupt pending, honest
// refusal (true — the handler returns BEFORE the clear + the row: no pending
// dismissal, zero writes).
function refuseCorruptPendingTargetRoster(pending, seam) {
  const roster = pending.creatureTargets
  const hasBadEntry = Array.isArray(roster) && roster.some((t) => typeof t !== 'string' || t === '')
  if (!Array.isArray(roster) || roster.length === 0 || hasBadEntry) {
    console.error(`[useMultiTargetHandler] ${seam}: refusing for "${pending.spellName}" — pending.creatureTargets is missing, empty, or holds a non-name entry; corrupt pending. No cast row, no execute, no write.`);
    return true;
  }
  return false;
}

export function useMultiTargetHandler(playerStats, campaignName, cfClearPending, getPending, onExecute) {
  const handleConfirm = (result) => {
    const pending = getPending('multiTarget')
    if (!pending) return

    if (refuseCorruptPendingSpellLevel(pending, 'handleConfirm')) return

    if (refuseCorruptPendingTargetRoster(pending, 'handleConfirm')) return

    cfClearPending('multiTarget')

    const targets = pending.creatureTargets
    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: targets[0],
      targets: targets,
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useMultiTargetHandler:log-error]", e); })

    const metaCtx = {}
    if (result?.secondTarget) {
      metaCtx.multiTarget = result.secondTarget
    }

    onExecute(pending.spell, metaCtx)
  }

  const handleSkip = () => {
    const pending = getPending('multiTarget')
    if (!pending) return

    if (refuseCorruptPendingSpellLevel(pending, 'handleSkip')) return

    if (refuseCorruptPendingTargetRoster(pending, 'handleSkip')) return

    cfClearPending('multiTarget')

    const targets = pending.creatureTargets
    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: targets[0],
      targets: targets,
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useMultiTargetHandler:log-error]", e); })

    onExecute(pending.spell, {})
  }

  return { handleConfirm, handleSkip }
}
