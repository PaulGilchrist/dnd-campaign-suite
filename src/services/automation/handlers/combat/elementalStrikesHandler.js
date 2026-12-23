import { addEntry } from '../../../ui/logService.js';
import { createSaveListener } from '../../common/savePrompt.js';

// B3 (fixpass#1137) — Elemental Attunement ELEMENTAL STRIKES (PHB 2024 pp.106-107,
// Warrior of the Elements lv3): "Whenever you hit with your Unarmed Strike, you can cause
// it to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its
// normal damage type. When you deal one of these types with it, you can also force the
// target to make a Strength saving throw. On a failed save, you can move the target up to
// 10 feet toward or away from you, as elemental energy swirls around it."
//
// The per-strike DAMAGE-TYPE choice lives in the attack pipeline (the damageTypeModifiers
// step's EA face — attackRollPostDamage.js) and its modal commit handlers. This module is
// the SHARED save-or-move leg that both the hook lane (useModalHandlers.
// handleElementalStrikesChoice) and the standalone lane (useAttackDamageResolution
// buildDamageTypeChoicePayload) call AFTER the typed damage has landed through their own
// proceedWithDamage — one canonical commit shape, no per-lane duplication.
//
// Save contract: the EA row's OWN automation (saveType:STR / saveDc:ability /
// saveAbility:WIS — the canonical fleet contract, fleet-consistent with Open Hand
// Technique #1073) is consumed by the pipeline face, which precomputes the numeric DC via
// buildSaveDc and threads { saveType, saveDc } here. This module never re-authors it.
//
// Log honesty (Class D): createSaveListener stamps the generic save_result row itself
// (savePrompt.js logSaveOutcome — suppressOutcomeLog stays unset). This module stamps the
// ability_use TRIGGER row (the book-true save-or-move stakes, stated once up front) and a
// failure row naming the move the monk may now make. Token position is GM-enforced — the
// app has no grid token-move lane for push/pull (the telekinetic_movement / OHT push
// precedent): the move is logged, never applied to a position.

/**
 * Force the Elemental Strikes Strength save against the hit target and log the move the
 * monk may make on a failed save. Fire-and-forget from the caller's perspective after the
 * typed damage has landed; the save prompt parks on the target's screen until answered
 * (adjudication prompts wait indefinitely — no game timer).
 *
 * @param {object} p
 * @param {string} p.targetName   the creature hit by the elemental unarmed strike
 * @param {string} p.saveType     the EA row's authored save type (e.g. 'STR')
 * @param {number} p.saveDc       the precomputed DC (buildSaveDc off the EA row contract)
 * @param {string} p.playerName   the monk forcing the save
 * @param {string} p.featureName  the feature row name ('Elemental Attunement')
 * @param {string} p.campaignName
 */
export async function applyElementalStrikesSave({ targetName, saveType, saveDc, playerName, featureName, campaignName }) {
    // Validate-first (no-fallback law): a hit with no resolvable target cannot be made to
    // save — refuse loudly, stamp NOTHING fabricated, and leave the landed damage untouched.
    if (!targetName) {
        console.error(`[elementalStrikes] No target on the Elemental Strikes save for ${playerName} — save refused, nothing logged (the typed damage already landed).`);
        return;
    }
    if (!Number.isFinite(saveDc)) {
        console.error(`[elementalStrikes] Non-finite save DC (${JSON.stringify(saveDc)}) for the Elemental Strikes save against ${targetName} — save refused, nothing logged.`);
        return;
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${featureName} — Elemental Strikes: ${targetName} must make a ${saveType} saving throw (DC ${saveDc}); on a failed save, ${playerName} can move it up to 10 feet toward or away.`,
        targetName,
    }).catch((e) => { console.error('[elementalStrikes:log-error]', e); });

    const { promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerName,
        saveType,
        saveDc,
    });

    const saveResult = await promise;
    // A dismissed prompt never resolves (the fleet never-resolves doctrine) — saveResult is
    // only reached on a real roll. success:false ⇒ the monk may move the target.
    if (saveResult && saveResult.success === false) {
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${featureName} — Elemental Strikes: ${targetName} failed the ${saveType} save; ${playerName} may move it up to 10 feet toward or away (GM adjudicates direction and distance).`,
            targetName,
        }).catch((e) => { console.error('[elementalStrikes:log-error]', e); });
    }
}
