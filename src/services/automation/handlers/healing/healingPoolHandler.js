import { resolveHealingPoolExpression, evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js'
import { getCombatContext } from '../../../rules/combat/damageUtils.js'
import { isWithinRange } from '../../../rules/combat/rangeCheck.js'
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js'
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js'
import { resolveLiveTargetHp } from './liveTargetHp.js'
import { addEntry } from '../../../ui/logService.js'
// Split-party presence gate (creaturePresence.js) — the SAME predicate the
// canonical collector getCsAndTargets folds ("away PCs hold no slot and are not
// valid targets"). Its own module so this lane always gets the REAL predicate
// even where tests partial-mock initiativeService. The scan's range seam is
// fail-open (owner law: maps are optional) — it can NEVER be what excludes an
// away hero; the presence gate is. bug-heal-candidate-builders-include-away-heroes.
import { isCreaturePresent } from '../../../combat/creaturePresence.js'
// Rules-aware undead/construct exclusion (undeadConstructExclusion.js — the ONE
// shared gate the cure/heal family carries). The 5e Paladin Lay on Hands row
// (public/data/classes.json) carries the verbatim SRD clause "This feature has
// no effect on undead and constructs."; the 2024 revision REMOVED it (SRD
// 5.2.1 — the 2024 rows carry no clause), so the gate is context-driven:
// 5e/unset casters are blocked, 2024 casters are not (blocking there would be
// stricter than 2024 RAW). Same mechanism + shape as the massHealUtils
// eligible filter. bug-healing-pool-undead-construct-gate-book-check.
import { is5eUndeadConstructContext, isUndeadOrConstruct } from '../../../rules/features/undeadConstructExclusion.js'

export function resolveChannelDivinityCharges(playerStats) {
    const storedCharges = getRuntimeValue(playerStats.name, 'channelDivinityCharges')
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges
    // B5-13 no-fallback guard (fixpass#1259): the retired `?? 2` default
    // FABRICATED 2 Channel Divinity uses on any row that authors none — levels
    // the book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd)
    // received a fake grant. Absent authorship is a corrupt row, not a grant:
    // loud console.error + honest absence (max 0 flows into the existing
    // exhaustion gate, which refuses with no_channel_divinity_charges — zero
    // writes). Never fabricate.
    if (authoredCharges == null) {
        console.error('[healingPoolHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level)
    }
    const maxCharges = authoredCharges == null ? 0 : authoredCharges
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges
    return { currentCharges, maxCharges }
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    if (auto.resourceCost === 'channel_divinity') {
        const { currentCharges } = resolveChannelDivinityCharges(playerStats)
        // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
        // run2#1831 precedent): resolveChannelDivinityCharges coerces a non-numeric
        // channelDivinityCharges bucket to NaN through Number(), and `NaN <= 0` is
        // FALSE — the gate below would PASS and the healing-pool modal would open
        // on a corrupt charge pool. The default leg is provably finite (authored
        // charges, guarded to 0 when absent — fixpass#1259), so non-finite can
        // ONLY be a corrupt stored bucket.
        // Refuse loudly naming the defect, ZERO writes. Finiteness, not typeof.
        if (!Number.isFinite(currentCharges)) {
            console.error('[healingPoolHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name)
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: 'No Channel Divinity charges remaining.',
                    automation: auto,
                },
            }
        }
        if (currentCharges <= 0) {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `${playerStats.name} attempted to use ${action.name} but has no Channel Divinity charges remaining.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[healingPoolHandler] Error:', e); });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: 'No Channel Divinity charges remaining.',
                    automation: auto,
                },
            };
        }
    }

    const prof = playerStats.proficiency || 0
    const level = playerStats.level || 1
    const baseExpression = auto.poolExpression || ''
    const resolvedExpression = resolveHealingPoolExpression(baseExpression, auto.scaling, playerStats)
    const poolInfo = resolveHealingPool({ auto, action, playerStats, resolvedExpression, prof, level })

    const rangeFt = auto?.range ? rangeToFeet(auto.range) : 60
    const combatSummary = await getCombatContext(campaignName)
    let creatureTargets = null

    if (combatSummary && combatSummary.creatures?.length > 0) {
        // Split-party law (getCsAndTargets / §236 / §598): an away PC holds
        // no slot and is NOT a valid target. The presence gate runs BEFORE
        // the (fail-open) range seam so an unplaced away token can never slip
        // through — the same .filter(isCreaturePresent) idiom creaturePresence
        // .js / the massHealUtils eligible filter fold.
        // bug-heal-candidate-builders-include-away-heroes: the pre-fix scan
        // listed every in-range row, away heroes included.
        //
        // Undead/construct exclusion folded into the SAME pre-filter (the ONE
        // shared rules-aware gate the cure/heal family carries —
        // undeadConstructExclusion.js): the 5e Lay on Hands row carries the
        // verbatim SRD clause "This feature has no effect on undead and
        // constructs." — for a 5e/unset caster those rows are not candidates
        // at all (never range-consulted). The 2024 revision REMOVED the clause
        // (SRD 5.2.1; the 2024 rows carry none), so a 2024 caster is NOT
        // blocked — blocking there would be stricter than 2024 RAW. Same shape
        // as the massHealUtils eligible filter; the arrow is scored as its own
        // function, so handle stays at its complexity-15 cap (an in-loop
        // branch would trip it — the away-gate precedent).
        // bug-healing-pool-undead-construct-gate-book-check.
        const exclusionApplies = is5eUndeadConstructContext(playerStats)
        const candidateCreatures = combatSummary.creatures.filter(
            c => isCreaturePresent(c) && !(exclusionApplies && isUndeadOrConstruct(c))
        )
        const targets = []
        for (const creature of candidateCreatures) {
            if (await isWithinRange(playerStats.name, creature.name, rangeFt)) {
                // Bucket-first HP (liveTargetHp): heal writes never move the cs row,
                // so the chooser must show what the modal shows one click later.
                targets.push({ name: creature.name, type: creature.type, ...resolveLiveTargetHp(creature) })
            }
        }
        if (targets.length > 0) {
            creatureTargets = targets
        }
    }

    return {
        type: 'modal',
        modalName: 'healingPool',
        payload: buildHealingPoolPayload({ auto, action, playerStats, resolvedExpression, poolInfo, creatureTargets }),
    };
}

function resolveHealingPool({ auto, action, playerStats, resolvedExpression, prof, level }) {
    const diceMatch = resolvedExpression.match(/^(\d+)d(\d+)$/i)
    const explicitDicePool = auto.isDicePool === true
    const isDicePool = explicitDicePool || !!diceMatch
    const pool = isDicePool
        ? (diceMatch ? parseInt(diceMatch[1], 10) : (explicitDicePool ? evaluateAutoExpression(resolvedExpression, playerStats, prof, level) || 0 : (auto.pool ?? 0)))
        : (auto.pool ?? 0)
    const dieType = isDicePool
        ? (explicitDicePool ? auto.dieType : parseInt(diceMatch[2], 10))
        : null
    const resourceKey = auto.resourceKey || (isDicePool ? action.name.toLowerCase().replace(/\s+/g, '') + 'Pool' : null)
    return { pool, dieType, resourceKey, isDicePool }
}

function buildHealingPoolPayload({ auto, action, playerStats, resolvedExpression, poolInfo, creatureTargets }) {
    const { pool, dieType, resourceKey, isDicePool } = poolInfo;
    const restoringTouchData = playerStats.specialActions?.find(
          f => f.name === 'Restoring Touch'
          );
    return {
        name: action.name,
        pool: pool,
        poolExpression: resolvedExpression,
        isDicePool: isDicePool,
        dieType: dieType,
        resourceKey: resourceKey,
        alsoCures: auto.alsoCures || [],
        cureCost: auto.cureCost || 5,
        range: auto.range || '',
        resourceCost: auto.resourceCost || '',
        bloodiedOnly: !!auto.bloodiedOnly,
        restoringTouchConditions: restoringTouchData?.automation?.cureConditions || [],
        maxDicePerUse: auto.maxDicePerUse || '',
        creatureTargets: creatureTargets,
        };
}
