import { evaluateAutoExpression } from '../automationExpressions.js'

// Owner ruling 1.5 (2026-12-21, Theme-1 die family): the `|| 6` tail is
// DELETED. DUAL-KEY read per ruleset — 2024 authors `bardic_die` flat on
// every Bard row, 5e authors `class_specific.bardic_inspiration_die`; the
// disk holds the per-level ladder, so the code never duplicates it and never
// fabricates a flat d6. VALIDATE-FIRST (B5-13 / charter Class A, the #935
// getMartialArtsDie shape): the authored face (first key present — undefined
// means absent; an authored null/0 IS corrupt) is Number-normalized +
// finite-and-positive, else loud console.error + null (the envelope carries
// dieSize: null — honest absence, never a fabricated d6). This builder runs
// ONLY for characters whose features carry the bardic_inspiration automation
// (DISPATCH by feature type), so an absent die there IS a data defect — the
// loud face is correct (contrast the eager automationExpressions token
// builder, which stays silent-on-absent for every character).
function resolveBardicDieSize(playerStats) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level)
    const rawFlat = classLevel?.bardic_die
    const rawSpecific = classLevel?.class_specific?.bardic_inspiration_die
    const rawDie = rawFlat !== undefined ? rawFlat : rawSpecific
    const die = Number(rawDie)
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) {
        console.error('[automationInfoBuilder/bardic] refusing to fabricate a Bardic Inspiration die — the level-matching class_levels entry has no valid die (name:', playerStats?.name, 'level:', playerStats?.level, 'raw:', rawDie, ')')
        return null
    }
    return die
}

export const bardicHandlers = {
    'bardic_inspiration': (feature, playerStats) => {
        const auto = feature.automation
        const usesMax = auto.uses_expression
            ? evaluateAutoExpression(auto.uses_expression, playerStats)
            : 0
        const dieSize = resolveBardicDieSize(playerStats)
        return {
            type: 'bardic_inspiration',
            name: feature.name,
            range: auto.range || '60_ft',
            action: auto.action || 'bonus_action',
            usesMax,
            usesRecharge: auto.recharge || 'long_rest',
            dieSize,
            hasAutomation: true
        }
    },

    'bardic_inspiration_defense': (feature, _playerStats) => {
        return {
            type: 'bardic_inspiration_defense',
            name: feature.name,
            hasAutomation: true,
            casting_time: '1 reaction',
        }
    },

    'bardic_inspiration_offense': (feature, _playerStats) => {
        return {
            type: 'bardic_inspiration_offense',
            name: feature.name,
            hasAutomation: true,
            casting_time: '1 reaction',
        }
    }
}
