import utils from '../../services/ui/utils.js'
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { resolveBarkskinAcFloor } from '../../hooks/combat/targetAcComputation.js'

export function buildRuntimeConditions(creature, lookupName) {
    const rawConditions = getRuntimeValue(lookupName, 'activeConditions')
    // Defensive shape guard (improvement 2026-11-10): one malformed row used to
    // freeze the ENTIRE Initiative view to zero cards in every tab.
    const runtimeConditions = Array.isArray(rawConditions) ? rawConditions : []
    const conditionMeta = getRuntimeValue(lookupName, 'activeConditionMeta') || {}
    const csConditions = creature.conditions || []
    return runtimeConditions.map((rawKey, i) => {
        // Defensive String() (mirrors the cs.key idiom below, improvement
        // 2026-11-10): a stray object/number entry renders a sanitized label
        // instead of throwing key.charAt and killing the whole board render.
        const key = String(rawKey)
        const condKey = key.toLowerCase()
        const meta = conditionMeta[condKey]
        const csMatch = csConditions.find(cs => String(cs.key).toLowerCase() === condKey)
        return {
            id: `runtime-${key}-${i}`,
            key,
            label: csMatch?.label || (key === 'speed_zero' ? 'Speed 0' : key.charAt(0).toUpperCase() + key.slice(1)),
            dc: (meta?.dc ?? csMatch?.dc) || 0,
            ability: (meta?.ability ?? csMatch?.ability) || 'con',
        }
    })
}

// Warding Bond AC: MAX single-bond read — owner ruling 2026-12-18 (gated
// addendum 11, verbatim): "They do not sum or take first. The highest AC
// is used from any single warding bond." Mirrors getWardingBondAcBonus
// (loggedDiceRollUtils.js, fixpass#739) exactly: truthy gate preserved
// (zero stays hidden), Number||0 coercion per row, negatives compare
// honestly. Was: first-truthy .find — display/roll divergence whenever a
// store held more than one bonded stamp (defense-only shape).
function resolveWardingBondAcBonus(activeBuffs) {
    if (!Array.isArray(activeBuffs)) return 0
    let highest = null
    for (const buff of activeBuffs) {
        if (buff.effect !== 'warding_bond' || !buff.acBonus) continue
        const bonus = Number(buff.acBonus) || 0
        if (highest === null || bonus > highest) highest = bonus
    }
    return highest === null ? 0 : highest
}

function computePlayerAc(creature, stats, lookupName, characters) {
    const activeBuffs = getRuntimeValue(lookupName, 'activeBuffs') || []
    const shieldOfFaithBonus = Array.isArray(activeBuffs) && activeBuffs.some(b => b.effect === 'shield_of_faith') ? 2 : 0
    const wardingBondBonus = resolveWardingBondAcBonus(activeBuffs)
    // B5-7: the barkskin floor follows the CASTER's rules field (the buff's
    // sourceCharacter → the roster) — 5e 16 / 2024 17, never a hardcoded 17.
    const barkskinBuff = Array.isArray(activeBuffs) ? activeBuffs.find(b => b && b.effect === 'barkskin') : null
    const circleFormsAC = creature.wildShapeSource ? (getRuntimeValue(creature.name, 'circleFormsAC') ?? null) : null
    const baseAc = (stats?.armorClass ?? 10) + shieldOfFaithBonus + wardingBondBonus
    // Item #11 (adjudication 2026-12-27): barkskin is a FLOOR, not a replace —
    // 5e "the target's AC can't be less than 16" / 2024 "an Armor Class of 17
    // if its AC is lower than that." Mirrors the enforcement idiom
    // (targetAcComputation.js:86 Math.max): the floor folds ON TOP of the full
    // base AC (armorClass + shield/warding folds), never replacing the base
    // with the raw floor — an AC-18 character displayed 16 while attacks
    // adjudicated 18+.
    return circleFormsAC ?? (barkskinBuff ? Math.max(baseAc, resolveBarkskinAcFloor(barkskinBuff, characters)) : baseAc)
}

/**
 * Single source of truth for a player row's HP DISPLAY ladder: the runtime
 * bucket's `currentHitPoints` mirror, falling back through the bucket's max
 * (`hitPoints`) and the roster character's own `computedStats.hitPoints`.
 * A fresh-entered bucket may legitimately carry only `{hitPoints:max}` (the
 * mount seed writes no `currentHitPoints` until the first HP event) — that
 * means AT MAX, never an invisible 0. The card commit handler reads its
 * old-HP through this SAME ladder so the value the GM adjudicates against
 * is the number the card displays (bug-initiative-player-hp-zero-commit-
 * dead-noop-before-bucket-hydration).
 */
export function resolvePlayerHpTruth(lookupName, characters) {
    const character = characters.find(ch => utils.getName(ch.name) === lookupName)
    const stats = character?.computedStats || character
    const runtimeMaxHp = getRuntimeValue(lookupName, 'hitPoints')
    const runtimeCurrentHp = getRuntimeValue(lookupName, 'currentHitPoints')
    // Fresh-mount settle gate (improvement 2026-11-16 XB): a player row's HP
    // truth is the per-character runtime bucket or the roster's own stats —
    // neither exists yet when an SSE-replayed/stored board paints before the
    // rules-engine enrichment resolves, so the `?? 0` below is a FABRICATED
    // value. Flag the row as still settling (presentational only — merge logic
    // and store writes untouched) and let CreatureHp render a disabled
    // placeholder input instead of a misleading live 0. Data-derived: the flag
    // flips exactly when the bake lands real numbers; never a timer. A baked
    // 1/1 creation placeholder IS data (runtime hitPoints=1) and stays
    // enabled normally (pitfall 37 lane unchanged).
    const hpPending = runtimeMaxHp == null && stats?.hitPoints == null
    const maxHp = runtimeMaxHp ?? stats?.hitPoints ?? 0
    return { maxHp, currentHp: runtimeCurrentHp ?? maxHp, hpPending }
}

export function buildPlayerDisplayFields(creature, lookupName, characters) {
    const character = characters.find(ch => utils.getName(ch.name) === lookupName)
    const stats = character?.computedStats || character
    const { maxHp, currentHp, hpPending } = resolvePlayerHpTruth(lookupName, characters)
    return {
        imagePath: character?.imagePath || '',
        ac: computePlayerAc(creature, stats, lookupName, characters),
        resistances: stats?.resistances || [],
        immunities: stats?.immunities || [],
        currentHp,
        maxHp,
        hpPending,
    }
}

// CLA-360: structural second-turn entries resolve live state via the holder's real name.
export function buildDisplayCreature(creature, characters) {
    const lookupName = creature.holderName || creature.name
    const conditions = buildRuntimeConditions(creature, lookupName)
    if (creature.type !== 'player') {
        return { ...creature, conditions }
    }
    return { ...creature, ...buildPlayerDisplayFields(creature, lookupName, characters), conditions }
}
