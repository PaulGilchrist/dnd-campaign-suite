import { buildSaveDc } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';

/**
 * Forcecage spell handler (per-ruleset).
 * Mechanics:
 * - 100-foot range, Cube-shaped prison of magical force (cage or box)
 * - Creatures completely inside the area are trapped (selected via CreatureSelectionModal)
 * - Trapped creatures can't leave by nonmagical means
 * - No attack, spell, or effect can pass between inside and outside the prison
 * - W17=A (owner ruling 2026-11-30, textbook): there is NO repeat escape save.
 *   A trapped creature only gets a CHA save when it ATTEMPTS teleportation or
 *   interplanar travel (success exits and wastes the magic, failure can't exit
 *   and wastes it) — GM-adjudicated; the teleport-attempt lane is a NEW QUEUE.
 * - Cage extends into the Ethereal Plane (blocks ethereal travel)
 * - Can't be dispelled by Dispel Magic
 * - G2 FACET 3 (owner ruling D3=B-then-A 2026-11-29 — textbook-verified, the
 *   disk rows are TRUE and the handler's blanket concentration stamp was the
 *   defect): 5e public/data/spells.json '1 hour' concentration FALSE (SRD);
 *   2024 public/data/2024/spells.json 'Concentration, up to 1 hour' TRUE. The
 *   per-ruleset diskRow envelope from forcecageService.js (#1365) rides
 *   action.automation.duration/.concentration and SELECTS the semantics here:
 *   5e casts write ZERO concentration (no addConcentration, te concentration
 *   false, log copy without the 'Concentration' word); 2024 keeps it.
 *   BOTH rulesets arm the same finite clock off the authored hour via the
 *   canonical parser clauseCombatScopedDuration ⇒ {rounds:600, until:'rest'}
 *   (≥1 h <24 h ladder rung: a short OR long rest sweeps it — an initiative
 *   roll never drains an hour-scale clock; maturity at +600 is the whichever-
 *   first partner). For 5e the clock is the ender (nothing else clears the
 *   cage); for 2024 CONCENTRATION remains the primary ender
 *   (clearPendingExpirations, concentrationService.js:289, untouched) and the
 *   clock is the fix#32-Hex BACKSTOP. The badge-CHA-save reroll seam
 *   (createRollConditionSaveHandler handleForcecageSuccess) was RETIRED
 *   2026-11-30 (owner ruling W17=A) — Forcecage grants no repeat save.
 */

function getForcecageEffects() {
    const effects = getRuntimeValue('campaign', 'targetEffects') || [];
    return Array.isArray(effects) ? effects.filter(te => te.effect === 'forcecage') : [];
}

// isCreatureTrappedInForcecage: DEAD EXPORT — REMOVED 2026-11-30 (owner
// ruling W7=A, trapped-check retirement sweep). Zero call sites repo-wide and
// unused inside this module (isForcecageBlocked below reads
// getForcecageEffects() directly; the retired handleEscape twin — deleted
// 2026-11-29, Q6 — did its own find()). Symmetric twin of the
// banishment/maze/imprisonment removals in the same sweep.

/**
 * True when an attack/effect between attacker and target must be blocked by
 * a Forcecage barrier. Allowed only when both are inside the same cage or
 * both are outside any cage.
 */
export function isForcecageBlocked(attackerName, targetName, _campaignName) {
    if (!attackerName || !targetName) return false;
    const forcecageEffects = getForcecageEffects();
    if (forcecageEffects.length === 0) return false;

    const attackerTrapped = forcecageEffects.some(te => te.target === attackerName);
    const targetTrapped = forcecageEffects.some(te => te.target === targetName);

    if (!attackerTrapped && !targetTrapped) return false;
    if (attackerTrapped && targetTrapped) {
        // Both trapped — allowed only if they share the same cage (same source)
        const attackerSources = forcecageEffects
            .filter(te => te.target === attackerName)
            .map(te => te.source);
        return !forcecageEffects.some(te => te.target === targetName && attackerSources.includes(te.source));
    }
    return true;
}

// removeForcecageEffect: dead export — REMOVED 2026-11-30 (owner ruling
// W17=A). Its sole production consumer was createRollConditionSaveHandler's
// handleForcecageSuccess reroll seam, retired with the ruling. The te enders
// now are the {600,'rest'} clock (both rulesets; 5e ender / 2024 backstop),
// 2024 concentration loss (clearPendingExpirations), the rest-sweep filters
// (restRules-shortRest/restRules-longRest), and the manual GM badge-×
// (ConditionEffectBadges REMOVE_HANDLERS.target_effect) — none of which route
// through this function (expiry removals use the generic handleRemoveTargetEffect).

function imprisonTarget(targetName, casterName, dc, campaignName, { isConcentrating, durationLabel, clock }) {
    // Track the Forcecage effect with DC and source for cleanup and the
    // GM-adjudicated teleport-attempt save (dc is reference data; W17=A: the
    // engine never re-rolls it automatically)
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? [...storedEffects] : [];
    const forcecageEffect = {
        target: targetName,
        effect: 'forcecage',
        source: casterName,
        dc: dc,
        saveAbility: 'CHA',
        // FACET 3 (D3): 5e te reflects the authored '1 hour' NON-concentrating
        // duration (no concentration flag); 2024 keeps the concentration stamp.
        duration: isConcentrating ? 'concentration' : durationLabel,
        ...(isConcentrating ? { concentration: true } : {}),
    };
    const existingIdx = effects.findIndex(
        te => te.target === targetName && te.effect === 'forcecage'
    );
    if (existingIdx >= 0) {
        effects[existingIdx] = forcecageEffect;
    } else {
        effects.push(forcecageEffect);
    }
    setRuntimeValue('campaign', 'targetEffects', effects, campaignName);

    // FACET 3: the pre-fix unmarked hold becomes the authored-hour clock
    // {rounds:600, until:'rest'} (canonical parser off the disk duration). 5e:
    // the clock is the ENDER (nothing else clears the cage); 2024: BACKSTOP under
    // concentration (clearPendingExpirations stays primary) — first seam wins.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'forcecage', target: targetName, source: casterName },
    ], campaignName, rounds: clock?.rounds, until: clock?.until });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Forcecaged',
        reason: 'Forcecage spell',
        // FACET 3: class-true duration copy — 5e drops the false 'Concentration'
        // word (authored '1 hour'); 2024 keeps 'Concentration, up to 1 hour'.
        note: `${targetName} is trapped in a Forcecage cast by ${casterName}. Cannot leave by nonmagical means. No attack, spell, or effect can pass between inside and outside the prison. No repeat save — attempting teleportation or interplanar travel forces a CHA save (DC ${dc}): success exits the cage, failure wastes the magic. Cage extends into the Ethereal Plane. Can't be dispelled by Dispel Magic. ${durationLabel}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[forcecage] Error:", e); });
}

function resolveForcecageDc(auto, playerStats) {
    let dc = buildSaveDc(auto, playerStats);
    if (auto.saveDc === 'ability' && playerStats.spellAbilities?.saveDc != null) {
        dc = playerStats.spellAbilities.saveDc;
    }
    return dc;
}

function registerForcecageConcentration(casterName, playerStats, campaignName) {
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) return;
    const concentrationDc = playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    addConcentration(combatSummary, casterName, 'Forcecage', concentrationDc);
    storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = resolveForcecageDc(auto, playerStats);
    const casterName = playerStats.name;

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures in combat. Forcecage has no effect.',
            },
        };
    }

    // Selected targets come from the CreatureSelectionModal. No fallback — missing
    // targets means the handler was invoked without a proper selection.
    const selectedTargetNames = action.metaCtx?.creatures;
    if (!Array.isArray(selectedTargetNames) || selectedTargetNames.length === 0) {
        console.error(`[forcecage] No creatures selected for Forcecage. action.metaCtx.creatures is missing.`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures selected for Forcecage. Nothing is trapped.',
            },
        };
    }

    const targets = cs.creatures.filter(c => selectedTargetNames.includes(c.name));
    if (targets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures selected for Forcecage. Nothing is trapped.',
            },
        };
    }

    // FACET 3 (D3=B-then-A): the ruleset diskRow (duration + concentration flag)
    // rides action.automation from forcecageService.js. The clock is DERIVED off
    // the authored hour via the canonical parser — 5e '1 hour' and 2024
    // 'Concentration, up to 1 hour' both ⇒ {rounds:600, until:'rest'}.
    const durationLabel = auto.duration || '1 hour';
    const isConcentrating = auto.concentration === true;
    const clock = clauseCombatScopedDuration(durationLabel);
    if (!clock) {
        console.error(`[forcecage] Unparseable authored duration "${durationLabel}" — no clock armed (manual GM removal only)`);
    }

    // Register concentration ONLY when the ruleset row is concentrated (2024).
    // 5e Forcecage (concentration:false) writes ZERO concentration — the clock
    // and the manual GM badge-× are the only enders (W17=A: no escape reroll).
    if (isConcentrating) {
        registerForcecageConcentration(casterName, playerStats, campaignName);
    }

    const trapped = [];

    for (const target of targets) {
        imprisonTarget(target.name, casterName, dc, campaignName, { isConcentrating, durationLabel, clock });
        trapped.push(target.name);
    }

    const summary = trapped.length > 0
        ? `Forcecage traps ${trapped.length} creature(s): ${trapped.join(', ')}. Trapped creatures can't leave by nonmagical means. No attack, spell, or effect can pass between inside and outside the prison. There is no repeat escape save — a creature attempting teleportation or interplanar travel must first make a CHA save (DC ${dc}).`
        : 'No creatures trapped by Forcecage.';

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
