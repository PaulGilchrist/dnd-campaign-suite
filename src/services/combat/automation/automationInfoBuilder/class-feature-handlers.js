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
        return {
            type: 'telekinetic_shove',
            name: feature.name,
            saveType: auto.saveType || 'STR',
            saveDc,
            saveAbility,
            range: auto.range || '30',
            pushDistance: auto.pushDistance || 5,
            action: action || 'bonus_action',
            casting_time: auto.casting_time || '1 bonus action',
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
    //   getPassiveBuffs filters type 'arcane_ward' out (and has zero prod
    //   callers); getAutomationInfo has zero prod callers; rules-fightingStyles
    //   filters passive-only with no ward rows in feats/backgrounds.
    // · 'projected_ward' IS disk-typed, but the collector intercepts EVERY
    //   projected_ward row via SPECIAL_AUTOMATIONS (no fallThrough) BEFORE
    //   buildAttackInfo — the live reaction lane runs through the collector's
    //   reactions row → CharReactions → HANDLER_MAP['projected_ward']
    //   (automation/index.js, the runtime handler registry — a different
    //   surface). getPassiveBuffs/getAutomationInfo/rules-fightingStyles as
    //   above. The dead tails (:range || 30, :wardTrigger ||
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
        return {
            type: 'arcane_ward_bonus_action',
            name: feature.name,
            action: 'bonus_action',
            casting_time: auto.casting_time || '1 bonus action',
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
