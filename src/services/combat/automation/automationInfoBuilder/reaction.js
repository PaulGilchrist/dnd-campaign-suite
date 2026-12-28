import { evaluateAutoExpression, getSaveDc } from '../automationExpressions.js'

function resolveScaledExpr(auto, playerStats, fallback) {
    let resolvedExpr = auto.damageExpression || fallback
    if (!auto.scaling) return resolvedExpr
    const entries = Object.entries(auto.scaling)
        .map(([k, v]) => ({ level: parseInt(k, 10), expr: String(v) }))
        .filter(e => !isNaN(e.level))
        .sort((a, b) => a.level - b.level)
    for (const entry of entries) {
        if (playerStats.level >= entry.level) {
            resolvedExpr = entry.expr
        }
    }
    return resolvedExpr
}

function resolveReactionSaveDc(auto, playerStats, prof) {
    if (auto.saveDc === 'ability') {
        return getSaveDc(playerStats, auto.saveAbility || 'WIS', prof)
    }
    let saveDc = auto.saveDc
    if (auto.saveDcExpression && !saveDc) {
        saveDc = evaluateAutoExpression(auto.saveDcExpression, playerStats)
    }
    // Cluster saveDc contract (fixpass#629, the save.js resolveAbilitySaveDc
    // sibling): a declared NUMBER rides through as-is — the typeof leg keeps an
    // authored 0 at 0 (#495 buildSaveDc contract; || would collapse it into
    // the handler's DC-10 error leg); tokens ride through; absent/'' render
    // null — honest absence, NEVER a fabricated DC.
    return typeof saveDc === 'number' ? saveDc : saveDc || null
}

// No-fallback law (charter Class A — fixpass#1111 face [b], the upstream
// builder MASKER): the retired `range || '30_ft'`, `allyRange || '60_ft'`,
// the usesMax mirror `auto.uses ?? 1` and the identical `uses ?? 1` tail each
// fabricated a game value AND masked a corrupt row BEFORE #1107's landed
// handler guards could see it — resolveAutomationRangeFeet / resolveRowUsesCap
// fire only on honest absence (a masked row sailed through). The sole disk row
// (2024/classes.json Searing Vengeance — the ONLY ruleset that authors this
// feature) declares range "30_ft", allyRange "60_ft", uses 1, usesMax 1, so
// every tail is corrupt-only. Declared values ride verbatim (?? keeps a
// declared 0 on the numeric faces — #953); missing → the honest null absence +
// console-only loudness (refusalLog.js:7-8 — the builder seam never writes
// refusal rows); #1107's handler guards become the loud honest face at press.
// The usesMax mirror is retired WITH the masker: the row's OWN usesMax
// declaration is the cap face resolveRowUsesCap consumes — deriving it from
// `uses` overrode a divergent or missing row declaration. Out-of-line for the
// eslint complexity budget (the §45 hoist precedent — this file's own
// resolveReactionSaveDc sibling). String faces: a declared non-empty string
// passes verbatim (a corrupt-but-declared string rides to the handler's parse
// guards — the builder seam guards absence, the handler guards parseability);
// missing/falsy/non-string → null (this file's damageType string-face idiom).
function resolveSearingMaskerFaces(auto, featureName) {
    const range = typeof auto.range === 'string' && auto.range.trim() !== '' ? auto.range : null
    if (!range) {
        console.error(`[searingVengeance] Builder: searing_vengeance feature "${featureName}" declares no automation.range — passing the honest absence through, refusing to fabricate a range`)
    }
    const allyRange = typeof auto.allyRange === 'string' && auto.allyRange.trim() !== '' ? auto.allyRange : null
    if (!allyRange) {
        console.error(`[searingVengeance] Builder: searing_vengeance feature "${featureName}" declares no automation.allyRange — passing the honest absence through, refusing to fabricate an ally range`)
    }
    const uses = auto.uses ?? null
    if (uses == null) {
        console.error(`[searingVengeance] Builder: searing_vengeance feature "${featureName}" declares no automation.uses — passing the honest absence through, refusing to fabricate a use count`)
    }
    const usesMax = auto.usesMax ?? null
    if (usesMax == null) {
        console.error(`[searingVengeance] Builder: searing_vengeance feature "${featureName}" declares no automation.usesMax — passing the honest absence through, refusing to fabricate a uses cap`)
    }
    return { range, allyRange, uses, usesMax }
}

// No-fallback law (charter Class A — fixpass#1111-residual S47 face [d], the
// #1111 face-[b] searing masker idiom applied to the illusory_self +
// beguiling_defenses handlers): the validated uses count for a row (null =
// missing — the builder seam passes the honest absence through with
// console-only loudness per refusalLog.js:7-8; the handler-side uses gate is
// the loud honest face at press). Declared rides verbatim (?? keeps a declared
// 0 — #953). NO usesMax mirror: neither feature's disk rows author usesMax,
// and the cap must never be derived from `uses` (the #1111 usesMax mirror
// lesson). Census: BOTH disk rows (classes.json + 2024/classes.json Beguiling
// Defenses) and the sole disk row (2024/classes.json Illusory Self — the only
// ruleset that authors it) DECLARE uses 1, so the retired `|| 1` tails are
// corrupt-only. Out-of-line for the eslint complexity budget (the §45 hoist
// precedent this file's own resolveSearingMaskerFaces follows — the
// beguiling_defenses handler sat at the ceiling with the inline guard).
function resolveUsesFace(auto, featureName, { logTag, typeLabel }) {
    const uses = auto.uses ?? null
    if (uses == null) {
        console.error(`[${logTag}] Builder: ${typeLabel} feature "${featureName}" declares no automation.uses — passing the honest absence through, refusing to fabricate a use count`)
    }
    return uses
}

export const reactionHandlers = {
    'reaction_bonus': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'reaction_bonus',
            name: feature.name,
            trigger: auto.trigger || '',
            bonusExpression: auto.bonusExpression || '',
            condition: auto.condition || '',
            selfMovement: auto.selfMovement || '',
            allyMovement: auto.allyMovement || '',
            allyRange: auto.allyRange || '30 ft',
            noOAs: !!auto.noOAs,
            resourceCost: auto.resourceCost || '',
            effect: auto.effect || '',
            saveType: auto.saveType || '',
            saveDc: auto.saveDc || '',
            duration: auto.duration || '',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'reaction_damage': (feature, playerStats) => {
        const auto = feature.automation
        // Class A (gated item 2 / ledger #479): PB rides RAW into resolveReactionSaveDc's
        // getSaveDc — the ONE site that validates it (loud refusal on a corrupt/absent
        // face, never the fabricated 0 the retired `|| 0` tail baked).
        const prof = playerStats.proficiency
        return {
            type: 'reaction_damage',
            name: feature.name,
            trigger: auto.trigger || '',
            damageExpression: resolveScaledExpr(auto, playerStats, ''),
            damageType: auto.damageType || '',
            saveType: auto.saveType || null,
            saveDc: resolveReactionSaveDc(auto, playerStats, prof),
            saveAbility: auto.saveAbility || 'WIS',
            alsoInflicts: auto.alsoInflicts || null,
            resourceCost: auto.resourceCost || null,
            range: auto.range || '5_ft',
            casting_time: auto.casting_time || '1 reaction',
            effect: auto.effect || null,
            hasAutomation: true
        }
    },

    'reaction_debuff': (feature, playerStats) => {
        const auto = feature.automation
        const usesMax = auto.uses_expression
            ? evaluateAutoExpression(auto.uses_expression, playerStats)
            : 0
        // No-fallback law (charter Class A — fixpass#1141 S78, the owner-ruled
        // #10→(b) Protection-lane redefinition, the entangled pair's builder
        // half): the retired `|| '60_ft'` tail fabricated a 60-ft gate for a
        // row that declared none — AND it masked the corrupt row BEFORE
        // reactionDebuffHandler's new validate-first guard could see it (the
        // #1111 face-[b] masker lesson; the handler's `: 5` twin retired in
        // the SAME change — the two fallbacks were entangled per the #1125
        // §5 record and ruled to retire together). Census: every healthy
        // reaction_debuff producer AUTHORS range — Cutting Words
        // (classes.json + 2024/classes.json, '60 ft'), Warding Flare 2024
        // (#1122, '30 ft'), Branches of the Tree ('30 ft'), and the
        // Protection feat (2024/feats.json — #1141 authors '5 ft'); the
        // fighting-style synth rows (rules-fightingStyles.js, #1141 authors
        // '5_ft') are code-built and never builder-fed. The tail is therefore
        // corrupt-only: declared rides verbatim (corrupt-but-declared strings
        // ride to the handler's parse guard — the builder seam guards absence,
        // the handler guards parseability); missing/falsy/non-string → the
        // honest null absence + console-only loudness (this file's searing/
        // beguiling idiom — refusalLog.js:7-8, the builder seam never writes
        // refusal rows); the handler's resolveAttacksVsAllyRangeFeet is the
        // loud honest face at press.
        const range = typeof auto.range === 'string' && auto.range.trim() !== '' ? auto.range : null
        if (!range) {
            console.error(`[reactionDebuff] Builder: reaction_debuff feature "${feature.name}" declares no automation.range — passing the honest absence through, refusing to fabricate a range`)
        }
        return {
            type: 'reaction_debuff',
            name: feature.name,
            trigger: auto.trigger || '',
            debuffExpression: auto.debuffExpression || '',
            subtractive: !!auto.subtractive,
            effect: auto.effect || '',
            uses_expression: auto.uses_expression || '',
            usesMax,
            recharge: auto.recharge || 'long_rest',
            range,
            casting_time: auto.casting_time || '1 reaction',
            triggerTypes: ['attack_roll', 'damage_roll', 'ability_check'],
            hasAutomation: true
        }
    },

    'reaction_save': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'reaction_save',
            name: feature.name,
            trigger: auto.trigger || '',
            saveType: auto.saveType || 'WIS',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row (CharReactions wraps it as the executable .automation)
            // to buildSaveDc as 0 (savePrompt.js contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'CHA',
            condition: auto.condition || '',
            duration: auto.duration || '',
            range: auto.range || '120_ft',
            casting_time: auto.casting_time || '1 reaction',
            target: auto.target || 'different_creature',
            hasAutomation: true
        }
    },

    'shadowy_dodge': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'shadowy_dodge',
            name: feature.name,
            range: auto.range || '30_ft',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'glorious_defense': (feature, playerStats) => {
        const auto = feature.automation
        const chaBonus = playerStats.abilities?.find(a => a.name === 'Charisma')?.bonus || 0;
        const acBonus = Math.max(1, chaBonus);
        const usesMax = Math.max(1, chaBonus);
        return {
            type: 'glorious_defense',
            name: feature.name,
            acBonusExpression: `Math.max(1, CHA modifier)`,
            acBonus: acBonus,
            usesMax: usesMax,
            range: auto.range || '10_ft',
            trigger: auto.trigger || '',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'beguiling_defenses': (feature, playerStats) => {
        const auto = feature.automation
        // Class A (gated item 2 / ledger #479): PB rides RAW into getSaveDc below —
        // the ONE site that validates it (loud refusal on a corrupt/absent face,
        // never the fabricated 0 the retired `|| 0` tail baked).
        const prof = playerStats.proficiency
        // No-fallback law (charter Class A — the #1098 automation-row Radiant
        // family, the #1106 searing_vengeance builder-face sibling in THIS
        // file): the retired `|| 'Psychic'` tail fabricated the retaliation
        // type for a typeless row. BOTH disk rows (public/data/classes.json +
        // public/data/2024/classes.json Beguiling Defenses — the only two
        // rulesets that author this feature) declare damageType "Psychic", so
        // a typeless row is corrupt-only. Loud console.error + the honest null
        // absence passes through (this file's own saveDc null idiom —
        // resolveReactionSaveDc) — never a fabricated type.
        const damageType = typeof auto.damageType === 'string' && auto.damageType.trim() !== '' ? auto.damageType : null
        if (!damageType) {
            console.error(`[beguilingDefenses] Builder: beguiling_defenses feature "${feature.name}" declares no automation.damageType — passing the honest absence through, refusing to fabricate a damage type`)
        }
        // No-fallback law (charter Class A — fixpass#1111-residual S47 face [d],
        // the #1111 face-[b] searing masker idiom): the retired `|| 1` tail is
        // gone — see resolveUsesFace for the full census + the usesMax-mirror
        // lesson (the disk rows DECLARE uses 1; the tail is corrupt-only).
        const uses = resolveUsesFace(auto, feature.name, { logTag: 'beguilingDefenses', typeLabel: 'beguiling_defenses' })
        return {
            type: 'beguiling_defenses',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            // beguiling_defenses routes the 'ability' leg through getSaveDc with
            // saveAbility; the else-leg carries the SAME cluster contract
            // (fixpass#629, the save.js charm_person-exception sibling): number
            // passthrough — an authored 0 stays 0 (#495 idiom; || would collapse
            // it into buildSaveDc's DC-10 error leg) — token passthrough, honest
            // null absence, never a fabricated DC.
            saveDc: auto.saveDc === 'ability'
                ? getSaveDc(playerStats, auto.saveAbility || 'CHA', prof)
                : (typeof auto.saveDc === 'number' ? auto.saveDc : auto.saveDc || null),
            saveAbility: auto.saveAbility || 'CHA',
            damageType,
            uses,
            recharge: auto.recharge || 'long_rest',
            pactMagicRecharge: auto.pactMagicRecharge || false,
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'searing_vengeance': (feature, _playerStats) => {
        const auto = feature.automation
        // No-fallback law (charter Class A — the #1098 automation-row Radiant
        // family, the B3-7 starry.js builder-face twin): the retired
        // `|| 'Radiant'` tail fabricated the burst type for a typeless row.
        // The sole disk row (2024/classes.json Searing Vengeance — the ONLY
        // ruleset that authors this feature) declares damageType "Radiant",
        // so a typeless row is corrupt-only. Loud console.error + the honest
        // null absence passes through (this file's own saveDc null idiom —
        // resolveReactionSaveDc) — never a fabricated type.
        const damageType = typeof auto.damageType === 'string' && auto.damageType.trim() !== '' ? auto.damageType : null
        if (!damageType) {
            console.error(`[searingVengeance] Builder: searing_vengeance feature "${feature.name}" declares no automation.damageType — passing the honest absence through, refusing to fabricate a damage type`)
        }
        // No-fallback law (charter Class A — fixpass#1111 face [b], the
        // upstream builder MASKER): the four masker tails are gone — declared
        // values ride verbatim, missing → the honest null absence + loud
        // console-only face (resolveSearingMaskerFaces — see resolver for the
        // full census; #1107's handler guards are the loud honest faces at
        // press).
        const { range, allyRange, uses, usesMax } = resolveSearingMaskerFaces(auto, feature.name)
        return {
            type: 'searing_vengeance',
            name: feature.name,
            healExpression: auto.healExpression || '',
            damageExpression: auto.damageExpression || '',
            damageType,
            range,
            condition: auto.condition || 'blinded',
            conditionDuration: auto.conditionDuration || 'until_end_of_current_turn',
            trigger: auto.trigger || 'death_save_by_ally_or_self',
            allyRange,
            uses,
            usesMax,
            recharge: auto.recharge || 'long_rest',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'illusory_self': (feature, _playerStats) => {
        const auto = feature.automation
        // No-fallback law (charter Class A — fixpass#1111-residual S47 face [d],
        // the #1111 face-[b] searing masker idiom): the retired `|| 1` tail is
        // gone — see resolveUsesFace for the full census + the usesMax-mirror
        // lesson (the sole disk row DECLARES uses 1; the tail is corrupt-only).
        const uses = resolveUsesFace(auto, feature.name, { logTag: 'illusorySelf', typeLabel: 'illusory_self' })
        return {
            type: 'illusory_self',
            name: feature.name,
            trigger: auto.trigger || 'attack_hit',
            uses,
            recharge: auto.recharge || 'short_or_long_rest',
            spellSlotRestore: auto.spellSlotRestore || null,
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'reaction_counterspell': (feature, playerStats) => {
        const auto = feature.automation
        const prof = playerStats.proficiency || 0
        const chaBonus = playerStats.abilities?.find(a => a.name === 'Charisma')?.bonus || 0
        return {
            type: 'reaction_counterspell',
            name: feature.name,
            trigger: auto.trigger || 'creature_casting_spell',
            saveType: auto.saveType || 'CON',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row to the save-DC lane as 0 (buildSaveDc contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'CHA',
            saveBonus: 8 + chaBonus + prof,
            range: auto.range || '60 ft',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'lucky_point': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'lucky_point',
            name: feature.name,
            effect: auto.effect || 'advantage',
            target: auto.target || 'd20',
            cost: auto.cost || 1,
            casting_time: auto.casting_time || 'reaction',
            hasAutomation: true
        }
    },

    'reaction_spell': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'reaction_spell',
            name: feature.name,
            trigger: auto.trigger || '',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'sentinel_guardian': (feature, playerStats) => {
        const auto = feature.automation
        const meleeAttacks = (playerStats.attacks || []).filter(
            a => a.type === 'Action' && a.range === 'melee'
        )
        const attack = meleeAttacks.length > 0 ? meleeAttacks[0] : (playerStats.attacks || [])[0]
        return {
            type: 'sentinel_guardian',
            name: feature.name,
            trigger: auto.trigger || 'creature_disengages_or_hits_other_within_5ft',
            range: auto.range || '5_ft',
            oaType: auto.oaType || 'any_attack_miss_or_disengage',
            casting_time: auto.casting_time || '1 reaction',
            attack: attack || null,
            hasAutomation: true
        }
    },

    'interception': (feature, playerStats) => {
        const auto = feature.automation
        const prof = playerStats.proficiency || 0
        return {
            type: 'interception',
            name: feature.name,
            trigger: auto.trigger || 'ally_within_5ft_attacked',
            range: auto.range || '5_ft',
            damageExpression: auto.damageExpression || '1d10',
            damageType: auto.damageType || '',
            damageBonusExpression: auto.damageBonusExpression || 'proficiency_bonus',
            damageBonus: prof,
            requiresShield: !!auto.requiresShield,
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    // Class E #1147 (S81-F5 — the #1141 census: NO disk row carries automation
    // "type": "protection", git log -S verified none ever did in public/data;
    // the fighting-style synths carry the FEATURE-level type 'protection' but
    // their automation.type is 'reaction_debuff' — rules-fightingStyles.js —
    // and the 2024 Protection feat row is likewise reaction_debuff —
    // 2024/feats.json; the handler registry has no 'protection' key —
    // automation/index.js — the standalone protectionHandler.js that once
    // owned the type was deleted in 055ed57a7). This builder entry was
    // therefore production-dead since birth (added 4856a6004 alongside the
    // fighting styles; only test fixtures ever reached it — protection.test.js
    // #954), and its `range: auto.range || '5_ft'` / trigger / casting_time
    // `||` tails fabricated display fields for a type that can never be
    // authored. DELETED per the no-fallback law + Class E (the
    // steps/index.js:43-52 buildGenericSteps deletion-record precedent): the
    // honest press/display lane for Protection is reaction_debuff →
    // reactionDebuffHandler (the effect 'disadvantage_on_attacks_vs_ally'),
    // fully guarded by #1141/#1147. Residual EXECUTED (S137/fixpass#1204
    // comment pass): the ROUTES 'protection' entry was DELETED by #1181
    // S65[b] (Class E — inline deletion record at automationRouter.js:226-241,
    // the filed family-extension follow-on, now closed).

    'dread_ambush_damage': (feature, playerStats) => {
        const auto = feature.automation
        // No-fallback law (charter Class A — fixpass#1111 face [a], the #1098
        // automation-row family, this file's own beguiling_defenses landed
        // sibling): the retired `|| 'Psychic'` tail fabricated the strike type
        // for a typeless row. The sole disk row (2024/classes.json Dread
        // Ambush — the only ruleset that authors this feature) declares
        // damageType "Psychic", so a typeless row is corrupt-only. Loud
        // console.error + the honest null absence passes through (this file's
        // saveDc null idiom — resolveReactionSaveDc) — never a fabricated
        // type. DOWNSTREAM RESIDUAL — COMPLETED by fixpass#1111-residual S47
        // face [a]: dreadAmbushHandler.js now validate-first guards the row
        // faces (resolveDreadAmbushRowFaces) and refuses a typeless row loudly
        // with nothing spent — the handler tail that re-fabricated the null is
        // gone.
        const damageType = typeof auto.damageType === 'string' && auto.damageType.trim() !== '' ? auto.damageType : null
        if (!damageType) {
            console.error(`[dreadAmbush] Builder: dread_ambush_damage feature "${feature.name}" declares no automation.damageType — passing the honest absence through, refusing to fabricate a damage type`)
        }
        // No-fallback law (charter Class A — fixpass#1111-residual S47 face [a]
        // family completion, the Class C identical-instance extension): the
        // `resolveScaledExpr(..., '2d6')` fallback leg was the SAME masker shape
        // — it fabricated '2d6' for a row that declared no damageExpression AND
        // masked the corrupt row BEFORE the handler's new row-face guard could
        // see it (the #1111 masker lesson). The census: the sole disk row
        // DECLARES damageExpression "2d6" (plus scaling { "11": "2d8" }), so
        // the fallback is corrupt-only. Honest null absence + console-only
        // loudness; scaling entries (the row's OWN authored expressions) still
        // override by level. The handler's resolveDreadAmbushRowFaces is the
        // loud honest face at press (damage_expression_missing).
        const resolvedExpr = resolveScaledExpr(auto, playerStats, null)
        if (resolvedExpr == null) {
            console.error(`[dreadAmbush] Builder: dread_ambush_damage feature "${feature.name}" declares no automation.damageExpression — passing the honest absence through, refusing to fabricate a damage expression`)
        }
        const usesMax = auto.uses_expression
            ? evaluateAutoExpression(auto.uses_expression, playerStats)
            : 1
        return {
            type: 'dread_ambush_damage',
            name: feature.name,
            trigger: auto.trigger || '',
            damageExpression: resolvedExpr,
            damageType,
            oncePerTurn: !!auto.oncePerTurn,
            uses_expression: auto.uses_expression || '',
            usesMax,
            recharge: auto.recharge || 'long_rest',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'shield': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'shield',
            name: feature.name,
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    }
}
