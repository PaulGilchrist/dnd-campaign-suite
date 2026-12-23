import { getAbilityModifier, resolveFeatChosenAbility } from '../../../shared/abilityLookup.js'
import { normalizeCastingTime } from '../../../shared/castingTimeUtils.js'

// ── Class Feature Handlers ───────────────────────────────────────────

// Cluster saveDc contract (fixpass#629): a declared NUMBER rides through
// as-is (authored 0 stays 0 — the #495 buildSaveDc contract), any other
// truthy token rides through, absent/'' renders null — honest absence,
// NEVER a fabricated DC-10 (the old `|| 10`).
function resolveDeclaredSaveDc(auto) {
    return typeof auto.saveDc === 'number' ? auto.saveDc : auto.saveDc || null
}

// No-fallback law (B5-13 / charter Class A — fixpass#1226 face (b2)): the
// telekinetic_shove `|| 5` tail FABRICATED a 5 ft push distance for a row
// that authored no valid pushDistance. Producer census (current bytes): the
// sole disk producer (2024/feats.json Telekinesis benefits[2].automation:3158)
// authors pushDistance: 5 — the feat's book distance ("or be moved 5 feet
// toward or away from you") lives in the DATA row, never in a code fallback
// (#1224 face (b2) precedent). This builder is a pure collector (no popup
// face): the honest shape is the null below + a loud console.error (this
// family's own builder-guard idiom — starry.js resourceKey, reaction.js
// range/uses); the apply-side refusal is telekineticShoveHandler's guard
// (same fixpass, face (b1)). The envelope's pushDistance has zero production
// readers (repo-wide census) — the honest null lands only in the record,
// never in a fabricated claim. Helper extraction is behavior-preserving —
// complexity ratchet: the inline guard pushed the method over the ceiling and
// the baseline is never raised (the psionicStrikeHandler resolveValidated
// PsionicDie / #842 extraction precedent).
function resolveValidatedShovePushDistance(auto, featureName) {
    const hasPushDistance = Number.isFinite(auto.pushDistance) && auto.pushDistance > 0
    if (!hasPushDistance) {
        console.error(`[classFeatureHandlers] Builder: telekinetic_shove feature "${featureName}" authors no valid automation.pushDistance — passing the honest null through, refusing to fabricate a 5 ft distance:`, auto.pushDistance)
    }
    return hasPushDistance ? auto.pushDistance : null
}

// No-fallback law (B5-13 / charter Class A — fixpass#1229 face (f3)): the
// telekinetic_shove builder's `|| 'STR'` / `|| '30'` / `|| '1 bonus action'`
// tails FABRICATED save-type / range / casting-time faces for a row that
// authored none. Producer census (current bytes): the sole disk producer
// (2024/feats.json Telekinesis benefits[2].automation) authors all three
// (saveType "STR" :3154, range "30" :3157, casting_time "1 bonus action"
// :3160 — the feat's book faces), so the tails were corrupt-only. This builder
// is a pure collector (no popup face): the honest shape is the null below + a
// loud console.error (this family's builder-guard idiom — the
// resolveValidatedShovePushDistance sibling above and reaction.js's
// resolveSearingMaskerFaces); the apply-side refusal is telekineticShoveHandler's
// guard (fixpass#1229 face (f1)). Declared non-empty strings ride verbatim (the
// producer's declaration is authoritative — the string-face idiom,
// reaction.js:55: the builder seam guards absence). Helper extraction is
// behavior-preserving — complexity ratchet: the inline guards would push the
// method over the ceiling and the baseline is never raised.
function resolveValidatedShoveStringFaces(auto, featureName) {
    const saveType = typeof auto.saveType === 'string' && auto.saveType.trim() !== '' ? auto.saveType : null
    if (!saveType) {
        console.error(`[classFeatureHandlers] Builder: telekinetic_shove feature "${featureName}" authors no valid automation.saveType — passing the honest null through, refusing to fabricate a save type:`, auto.saveType)
    }
    const range = typeof auto.range === 'string' && auto.range.trim() !== '' ? auto.range : null
    if (!range) {
        console.error(`[classFeatureHandlers] Builder: telekinetic_shove feature "${featureName}" authors no valid automation.range — passing the honest null through, refusing to fabricate a range:`, auto.range)
    }
    const castingTime = typeof auto.casting_time === 'string' && auto.casting_time.trim() !== '' ? auto.casting_time : null
    if (!castingTime) {
        console.error(`[classFeatureHandlers] Builder: telekinetic_shove feature "${featureName}" authors no valid automation.casting_time — passing the honest null through, refusing to fabricate a casting time:`, auto.casting_time)
    }
    return { saveType, range, casting_time: castingTime }
}

export const classFeatureHandlers = {
    'telekinetic_shove': (feature, playerStats) => {
        const auto = feature.automation
        const prof = playerStats.proficiency || 0
        // FT-094: DC ability is the ASI actually chosen for the Telekinesis feat,
        // not the static feats.json saveAbility (fallback = known data value).
        const saveAbility = resolveFeatChosenAbility('Telekinesis', playerStats.featAbilityChoices)
            || auto.saveAbility
            || 'INT'
        // The 'ability' leg computes 8+mod+prof for the chosen ability (the
        // runtime twin telekineticShoveHandler.js merges the same choice into
        // buildSaveDc); the else-leg carries the cluster contract above
        // (fixpass#629 — the disk row authors saveDc:'ability').
        const saveDc = auto.saveDc === 'ability'
            ? 8 + getAbilityModifier(playerStats.abilities, saveAbility) + prof
            : resolveDeclaredSaveDc(auto)
        let action = auto.action
        if (!action && auto.casting_time) {
            const ct = normalizeCastingTime(auto.casting_time)
            if (ct === '1 bonus action') {
                action = 'bonus_action'
            } else if (ct === '1 action') {
                action = 'action'
            }
        }
        // fixpass#1226 face (b2): the honest-null shove-distance guard lives
        // in resolveValidatedShovePushDistance above (complexity-ratchet
        // extraction — census + rationale at the helper).
        // fixpass#1229 face (f3): the honest-null save-type / range /
        // casting-time guards live in resolveValidatedShoveStringFaces above
        // (census + rationale at the helper).
        const faces = resolveValidatedShoveStringFaces(auto, feature.name)
        return {
            type: 'telekinetic_shove',
            name: feature.name,
            saveType: faces.saveType,
            saveDc,
            saveAbility,
            range: faces.range,
            pushDistance: resolveValidatedShovePushDistance(auto, feature.name),
            action: action || 'bonus_action',
            casting_time: faces.casting_time,
            hasAutomation: true
        }
    },

    // S45 dead-builder removal (fixpass#1130, Class E — 2026-12-22): the
    // 'arcane_ward' and 'projected_ward' builder entries were DELETED from
    // this map at this site. Both builder entries were production-unreachable
    // at the 100%-sure bar:
    // · 'arcane_ward' is keyed on a DIRECT automation.type 'arcane_ward' — no
    //   disk row carries that type in either ruleset (the Wizard rows are
    //   passive_rule + effect 'arcane_ward': classes.json / 2024/
    //   classes.json). The collector's SPECIAL_AUTOMATIONS intercepts those
    //   rows (no fallThrough) and its inline transform produces the live
    //   passive row; collector output never re-enters buildAttackInfo;
    //   getPassiveBuffs/getAutomationInfo — both zero-prod-caller lanes here —
    //   were since DELETED as dead code (#1181 S65[c] / #1204 S137, Class E;
    //   records at their sites), so this deadness argument holds a fortiori;
    //   rules-fightingStyles filters passive-only with no ward rows in
    //   feats/backgrounds.
    // · 'projected_ward' IS disk-typed, but the collector intercepts EVERY
    //   projected_ward row via SPECIAL_AUTOMATIONS (no fallThrough) BEFORE
    //   buildAttackInfo — the live reaction lane runs through the collector's
    //   reactions row → CharReactions → HANDLER_MAP['projected_ward']
    //   (automation/index.js, the runtime handler registry — a different
    //   surface). rules-fightingStyles as above (the getPassiveBuffs/
    //   getAutomationInfo lanes cited above were since DELETED — #1181/#1204).
    //   The dead tails (:range || 30, :wardTrigger ||
    //   'ally_damage_taken', :casting_time || '1 reaction') died WITH the
    //   entry — both disk rows author those fields, so the tails were
    //   corrupt-only IF alive; per the task: no guard on dead code, deletion
    //   is the fix.
    // Living neighbors preserved (not this item's scope): telekinetic_shove
    // (2024/feats.json row), arcane_ward_bonus_action (2024/classes.json
    // row — collector falls through to this map), animal_aspect (2024/
    // classes.json row), clouds_jaunt (custom-feature lane). Pins: the
    // arcane_ward/projected_ward describes in class-feature-handlers.test.js
    // were deleted WITH the faces (evidence: that file's header + the
    // misc.test.js liveness floor); the live ward rows stay pinned by
    // automationCollector.coverage/types tests (the SPECIAL_AUTOMATIONS homes).

    'arcane_ward_bonus_action': (feature, _playerStats) => {
        const auto = feature.automation
        // No-fallback law (B5-13 / charter Class A — fixpass#1229 face (f3)): the
        // `|| '1 bonus action'` tail FABRICATED a casting time for a row that
        // authored none. Producer census (current bytes): the sole disk producer
        // (2024/classes.json Wizard lv3 "Arcane Ward - Bonus Action Restore",
        // :13293) authors casting_time: "1 bonus action" — so the tail was
        // corrupt-only. Pure collector: honest null + loud console.error (this
        // family's builder-guard idiom). Declared non-empty strings ride verbatim.
        const castingTime = typeof auto.casting_time === 'string' && auto.casting_time.trim() !== '' ? auto.casting_time : null
        if (!castingTime) {
            console.error(`[classFeatureHandlers] Builder: arcane_ward_bonus_action feature "${feature.name}" authors no valid automation.casting_time — passing the honest null through, refusing to fabricate a casting time:`, auto.casting_time)
        }
        return {
            type: 'arcane_ward_bonus_action',
            name: feature.name,
            action: 'bonus_action',
            casting_time: castingTime,
            hasAutomation: true
        }
    },

    'animal_aspect': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'animal_aspect',
            name: feature.name,
            options: auto.options || [],
            casting_time: auto.casting_time || '',
            hasAutomation: true
        }
    },

    'clouds_jaunt': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'clouds_jaunt',
            name: feature.name,
            distance: auto.distance || '30 ft',
            range: auto.range || '30_ft',
            uses: auto.uses || null,
            recharge: auto.recharge || 'long_rest',
            casting_time: auto.casting_time || '1 bonus action',
            automation: auto,
            hasAutomation: true
        }
    },
}
