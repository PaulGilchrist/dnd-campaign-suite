import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import storage from '../../../ui/storage.js';
import { SLOW_TE_EFFECTS } from '../../../combat/conditions/slowEffects.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// #34(iii) disposition (fixpass #1046, SESSION 34 wave 2 — ORCHESTRATOR
// ADJUDICATION LEDGER): NO condition-immunity gate on this lane, BY DESIGN.
// The spell-lane condition-immunity gate (ruling 5.7 / isConditionImmune2024
// and the playerIsImmuneToCondition registry) is PHB-CONDITIONS-ONLY scope —
// BOOK: `slow` is NOT a PHB condition. The PHB condition lists (2014 PHB
// Appendix A: blinded/charmed/deafened/frightened/grappled/incapacitated/
// invisible/paralyzed/petrified/poisoned/prone/restrained/stunned/unconscious;
// the 2024 PHB condition set likewise) carry no "Slow" — it is a SPELL-SPECIFIC
// condition authored by the Slow spell itself (a bundle the app models as the
// `slow` condition + SLOW_TE_EFFECTS rows). No creature carries a book-declared
// Slow immunity, so there is nothing for an immunity oracle to match and the
// gate does not apply. Do NOT add isConditionImmune2024/playerIsImmuneToCondition
// here — a `slow` condition key would match no declared immunity (silent no-op)
// and misrepresent the spell as a PHB-condition effect.

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Slow
// authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 1 minute' ⇒ {rounds:10, until:'combat'} (canonical
// parser ×10 — the pre-fix comment's '10 rounds' was prose with no bytes).
// BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); the
// end-of-turn repeat-WIS-save lane ends it earlier by RAW; first seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

async function recordSlowSaveSuccess(campaignName, casterName, targetName, dc, saveResult) {
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'success',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });
    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-slow',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against Slow.`,
    }).catch((e) => { console.error("[slow] Error:", e); });
}

async function applySlowToTarget({ campaignName, action, casterName, targetName, dc, saveResult }) {
    // Apply slow condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'slow');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'slow'], campaignName);

    // Store condition metadata with DC and ability for recurring WIS save
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        slow: {
            ...(existingMeta.slow || {}),
            dc,
            ability: 'wis',
        },
    }, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['slow'],
        appliedDamage: 0,
    });

    // Add expiration for concentration (authored 1 minute ⇒ {10,'combat'}
    // backstop clock — see concentrationBackstopClock doc; concentration stays
    // the primary ender)
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'slow' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    // Store target effects for the slow debuffs with condition reference for concentration cleanup
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const effects = Array.isArray(targetEffects) ? targetEffects : [];

    // Remove existing slow effects from this caster for this target
    const existingFiltered = effects.filter(
        te => !(te.target === targetName && te.source === casterName &&
            SLOW_TE_EFFECTS.includes(te.effect))
    );

    const slowEffect = (effect, extra) => ({
        target: targetName,
        effect,
        source: casterName,
        duration: 'concentration',
        condition: 'slow',
        ...extra,
    });

    // SP-109: the -2 AC penalty is carried by the slow CONDITION
    // (conditionEffects case 'slow' → acPenalty) and folded into hit
    // resolution via getSlowAcPenalty — no ac_penalty te (would double-count).
    const allEffects = [
        ...existingFiltered,
        slowEffect('no_reactions'),
        slowEffect('dex_save_disadvantage'),
        slowEffect('action_limit'),
        slowEffect('single_attack_limit'),
        slowEffect('somatic_failure_chance', { chance: 25 }),
    ];
    writeTargetEffectsBucket(allEffects, campaignName);

    // Persist the caster's concentration with the real save DC (SP-107 pattern)
    const summary = getCombatSummary(campaignName);
    if (summary?.creatures) {
        const casterCreature = summary.creatures.find(c => c.name === casterName);
        if (casterCreature && casterCreature.concentration?.spell !== action.name) {
            addConcentration(summary, casterName, action.name, dc);
            storage.set('combatSummary', summary, campaignName);
        }
    }

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Slow',
        reason: 'Slow spell',
        note: `${targetName} is affected by Slow: Speed halved, -2 AC penalty, disadvantage on DEX saves, no reactions, action OR bonus action (not both), one attack max, 25% somatic spell failure.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[slow] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-slow',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against Slow. Speed halved, -2 AC, disadvantage on DEX saves, no reactions, action/bonus action (not both), one attack max, and 25% somatic spell failure chance.`,
    }).catch((e) => { console.error("[slow] Error:", e); });
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures in combat. Slow has no effect.',
            },
        };
    }

    const casterName = playerStats.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: action.metaCtx?.targets ? 'single' : 'aoe',
    });

    const selectedTargets = action.metaCtx?.targets;
    let targets;
    if (selectedTargets && Array.isArray(selectedTargets) && selectedTargets.length > 0) {
        targets = selectedTargets.map(name => ({ name }));
    } else {
        targets = cs.creatures.filter(c => c.name !== casterName);
    }

    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const target of targets) {
        const targetName = target.name;

        // B7-A #30 (2026-12-20): the metaCtx.heightenTarget disadvantage read was DELETED as dead — neither producer (slowService, runSlow) stamps it; re-thread Heightened Spell when a producer lands.
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'WIS',
            saveDc: dc,
            dcSuccess: 'none',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Slow! ${targetName} must make a WIS save (DC ${dc}) or be slowed.`,
            promptId,
        }).catch((e) => { console.error("[slow] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await recordSlowSaveSuccess(campaignName, casterName, targetName, dc, saveResult);
        } else {
            affectedCount++;
            await applySlowToTarget({ campaignName, action, casterName, targetName, dc, saveResult });
            results.push(`${targetName} is slowed.`);
        }
    }

    const summary = affectedCount > 0
        ? `Slow affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures have Speed halved, -2 AC penalty, disadvantage on DEX saves, no reactions, action or bonus action (not both), one attack max, and 25% somatic spell failure chance.`
        : `No creatures affected by Slow. ${savedCount} creature(s) saved.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
