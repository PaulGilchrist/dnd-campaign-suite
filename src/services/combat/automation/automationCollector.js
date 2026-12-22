import { buildAttackInfo } from './automationInfoBuilder.js'
import { routeAutomation } from './automationRouter.js'
export { collectTurnStartEffects } from './turnStartEffects.js'
export { processFeatureAutomation } from './processFeatureAutomation.js'

const SPECIAL_AUTOMATIONS = [
    {
        matches: auto => auto?.type === 'passive_rule' && auto?.effect === 'arcane_ward',
        collect: (feature, auto, result) => {
            result.passives.push({
                type: 'arcane_ward',
                name: feature.name,
                wardHpExpression: auto.wardHpExpression || '',
                wardRestoreExpression: auto.wardRestoreExpression || '',
                bonusActionRestore: !!auto.bonusActionRestore,
            })
        },
    },
    {
        matches: auto => auto?.type === 'projected_ward',
        collect: (feature, auto, result) => {
            // No-fallback law (charter Class A — fixpass#1111-residual S47
            // face [c], the #1108 damage_aura collector-guard sibling idiom —
            // turnStartEffects.js's landed validate-first refusal): the retired
            // `|| 30` tails (the outer row + the nested automation leg)
            // fabricated a 30-ft projection range for a row that declared none.
            // The census: BOTH disk rows (classes.json + 2024/classes.json
            // Projected Ward) author range 30, so the tails are corrupt-only.
            // Validate-first: a row with no positive finite numeric range
            // refuses LOUDLY with the row DROPPED (zero fabricated writes; the
            // reaction simply does not appear) — console-only per
            // refusalLog.js:7-8 (a collector seam is not a table event). The
            // disk rows author a NUMBER, so strict typeof + finiteness (the
            // searing resolveRowUsesCap ROW-face discipline — no pinned
            // coercion face exists for the ROW range).
            if (typeof auto.range !== 'number' || !Number.isFinite(auto.range) || auto.range <= 0) {
                console.error('[automationCollector] Refusing projected_ward collection — row carries no usable range (never fabricate):', feature.name, auto.range)
                return
            }
            // No-fallback law (charter Class A — fixpass#1118 S49 face [c],
            // completing the #1116 face-[c] entry): the retired
            // `wardTrigger || 'ally_damage_taken'` + `casting_time || '1 reaction'`
            // tails re-fabricated values for a corrupt row INSIDE the already-
            // guarded entry. Census: BOTH disk rows (classes.json +
            // 2024/classes.json Projected Ward) author wardTrigger
            // 'ally_damage_taken' and casting_time '1 reaction', so the tails
            // are corrupt-only. Same landed idiom: declared values ride
            // verbatim; a missing/empty/non-string face refuses LOUDLY with the
            // row DROPPED (zero fabricated writes), console-only per
            // refusalLog.js:7-8. String-face discipline mirrors the builder
            // seam (typeof string + non-blank).
            if (typeof auto.wardTrigger !== 'string' || auto.wardTrigger.trim() === '') {
                console.error('[automationCollector] Refusing projected_ward collection — row carries no usable wardTrigger (never fabricate):', feature.name, auto.wardTrigger)
                return
            }
            if (typeof auto.casting_time !== 'string' || auto.casting_time.trim() === '') {
                console.error('[automationCollector] Refusing projected_ward collection — row carries no usable casting_time (never fabricate):', feature.name, auto.casting_time)
                return
            }
            result.reactions.push({
                type: 'projected_ward',
                name: feature.name,
                range: auto.range,
                reaction: true,
                automation: {
                    type: 'projected_ward',
                    name: feature.name,
                    range: auto.range,
                    reaction: true,
                    wardTrigger: auto.wardTrigger,
                    casting_time: auto.casting_time,
                    hasAutomation: true,
                },
            })
        },
    },
    {
        matches: auto => auto?.type === 'passive_rule' && auto?.effect === 'arcane_apotheosis',
        collect: (feature, auto, result) => {
            result.passives.push({
                type: 'passive_rule',
                name: feature.name,
                effect: 'arcane_apotheosis',
                hasAutomation: true,
            })
        },
    },
    {
        matches: auto => auto?.type === 'passive_rule' && auto?.effect === 'spell_breaker',
        collect: (feature, auto, result) => {
            result.passives.push({
                type: 'spell_breaker',
                name: feature.name,
                spellLevel: auto.spellLevel || 1,
                alwaysPreparedSpells: auto.alwaysPreparedSpells || [],
                bonusActionSpells: auto.bonusActionSpells || [],
                dispelAbilityCheckBonus: auto.dispelAbilityCheckBonus || '',
                slotRetentionSpells: auto.slotRetentionSpells || [],
            })
        },
    },
    {
        matches: auto => auto?.type === 'passive_rule' && auto?.effect === 'relentless',
        collect: (feature, auto, result) => {
            result.passives.push({
                type: 'passive_rule',
                name: feature.name,
                effect: 'relentless',
                hasAutomation: true,
            })
        },
    },
    {
        // CLA-301: Sacred Weapon — the feature-held passive marker that gates
        // the steps/features/sacredWeapon.js damage-type-swap consumer. The row
        // itself stays routed as a temp_buff special action (fall through below).
        matches: auto => auto?.type === 'temp_buff' && auto?.effect === 'sacred_weapon',
        collect: (feature, auto, result) => {
            result.passives.push({
                type: 'passive_buff',
                name: feature.name,
                effect: 'sacred_weapon',
                hasAutomation: true,
            })
        },
        fallThrough: true,
    },
]

function collectCantripRangeBonus(info, result) {
    if (info.type !== 'damage_bonus' || !info.rangeBonusCantrip) return
    const bonusMatch = String(info.rangeBonusCantrip).match(/(\d+)/)
    if (!bonusMatch) return
    result.passives.push({
        type: 'cantrip_range_bonus',
        name: info.name,
        effect: 'cantrip_range_bonus',
        bonusExpression: bonusMatch[1],
        hasAutomation: true,
    })
}

export function collectAutomationFromFeatures(features, playerStats) {
    const result = {
        actions: [],
        bonusActions: [],
        reactions: [],
        specialActions: [],
        passives: [],
        autoEffects: [],
        saveModifiers: [],
        primalKnowledge: [],
        ritualSpells: []
    }

    if (!features) return result

    features.forEach(feature => {
        if (!feature?.automation) return
        const automations = Array.isArray(feature.automation) ? feature.automation : [feature.automation]
        for (const auto of automations) {
            const special = SPECIAL_AUTOMATIONS.find(entry => entry.matches(auto))
            if (special) {
                special.collect(feature, auto, result)
                if (!special.fallThrough) continue
            }
            const info = buildAttackInfo({ ...feature, automation: auto }, playerStats)
            if (!info) continue

            routeAutomation(info, auto, result)

            collectCantripRangeBonus(info, result)
        }
    })

    return result
}

