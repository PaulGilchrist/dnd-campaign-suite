// S252 F1 — the pre-roll maneuver-declaration service (2014 PHB Lunging
// Attack). BOOK (2014 PHB p.73, verified against rules sources 2026-12-23 —
// matches the row's book-verbatim description on disk): "When you make a
// melee weapon attack on your turn, you can expend one superiority die to
// increase your reach for that attack by 5 feet. If you hit, you add the
// superiority die to the attack's damage roll."
//
// Why the reach clause was GM-adjudicated in #1281 (all three blockers
// re-verified at current bytes for S252):
//  1. The melee-reach gate — contextBuilder-map.js applyRangeEffect →
//     computeRangeEffect (rangeValidation.js:93-103, auto-miss beyond
//     MELEE_RANGE_FT + meleeReachBonus) — fires while the attack context is
//     built, which runs BEFORE the d20 roll (useExtraAttackChain.js
//     rollWeaponSwing: buildCtx → rollAttack). A post-hit rider cannot
//     retroactively extend a resolved attack's reach.
//  2. The only reach channel — meleeReachBonus — is feat-derived
//     (featRangeService resolveMeleeReachBonus) plus the Elemental Attunement
//     runtime grant, both consumed in that same pre-roll build.
//  3. No pre-roll declaration lane existed in ANY ruleset: the post-hit rider
//     matcher requires hit === true (combatSuperiorityQueries.js:52
//     TRIGGER_MATCHERS.melee_weapon_attack_hit) and the pending-prompt stamp
//     (attackPostProcessing.js storeRollContextAndSuperiorityPrompt) is
//     post-resolution — both rider surfaces fire after the roll.
//
// The lane: the declaration is the committal act — roll + expend + stamp +
// log (the book ties the expend to the declaration: "you can expend one
// superiority die to increase your reach"). The next melee weapon attack's
// context build consumes the stamp (maneuverDeclarationStore.js
// consumeDeclaredManeuverReach): the reach extension composes into the
// gate's feats (contextBuilder-map applyDeclaredManeuverReach) and the rolled
// face transfers to the declared-die sticky, which rides the attack's damage
// ONLY on a hit (attackRollDamageCalc superiority fold, melee-gated). An
// attack that resolves WITHOUT a hit clears the sticky
// (attackPostProcessing clearDeclaredManeuverDieOnMiss) — the expended die
// never phantom-folds into a later attack. The row's trigger
// (melee_weapon_attack_declaration) is deliberately UNKNOWN to
// TRIGGER_MATCHERS (default-false, combatSuperiorityQueries.js
// matchesManeuverTrigger), so neither post-hit rider surface offers the row
// anymore: one die, one maneuver, one attack.
//
// The stamp store (keys + gate + consume leg) lives in the LIGHT leaf
// maneuverDeclarationStore.js — contextBuilder-map.js and maneuvers.js read
// it without pulling this service's dice/utils chain into their graphs (see
// the store's header). Do NOT re-merge.
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import {
    findManeuver,
    getKnownManeuvers,
    checkSuperiorityDice,
    rollManeuverDie,
    expendSuperiorityDie,
    buildManeuverNotFoundPopup,
    buildNoDiceRemainingPopup,
} from './combatSuperiorityUtils.js';
import {
    MANEUVER_DECLARATION_TRIGGER,
    DECLARED_MANEUVER_KEY,
} from './maneuverDeclarationStore.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

// The declaration act (the Special Actions row press — the
// combat_superiority_declaration handler). Validate-first (charter Class A —
// the #1150/#27 refusal ordering): every gate runs BEFORE the roll/expend, so
// a refusal never spends a die (refusalLog.js's "Nothing spent." claim stays
// true). Re-declaration overwrites the stamp — each declaration logs its own
// die, so nothing is spent silently.
export async function declareManeuverForAttack(maneuverName, playerStats, campaignName) {
    const maneuver = await findManeuver(maneuverName, playerStats.rules);
    if (!maneuver || maneuver.trigger !== MANEUVER_DECLARATION_TRIGGER) {
        return buildManeuverNotFoundPopup(maneuverName, maneuverName);
    }

    const knownNames = getKnownManeuvers(playerStats, campaignName);
    if (!knownNames.includes(maneuver.name)) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: maneuver.name,
                description: `${maneuver.name}: you have not learned this maneuver.`,
            },
        };
    }

    // The reach grant is DATA (declarationReachFeet) — validate-first: a
    // missing/non-finite/non-positive figure is a corrupt row, refused loudly
    // before any roll/spend (the lane never fabricates a reach figure).
    const reachFeet = maneuver.declarationReachFeet;
    if (!Number.isFinite(reachFeet) || reachFeet <= 0) {
        console.error('[maneuverDeclaration] Refusing declaration — row carries no valid declarationReachFeet (never fabricate):', maneuver.name, reachFeet);
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'declaration_reach_invalid',
            why: 'the maneuver row carries no valid declarationReachFeet',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: maneuver.name,
                description: `${maneuver.name}: the maneuver row carries no valid reach figure — nothing declared.`,
            },
        };
    }

    const { superiorityDice, hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);
    if (!hasDiceRemaining) {
        // S262/S258 refusal-row family idiom (the press-time exhaustion gate —
        // a Face-D denial, logged before the unchanged popup, nothing spent).
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return buildNoDiceRemainingPopup(maneuver.name);
    }

    // The die is rolled AND expended at declaration: the book ties the expend
    // to the declaration itself, and roll→expend adjacency is the lane's
    // stale-count-free spend idiom (expendSuperiorityDie takes the roll-time
    // pool count — a deferred spend would race the pool).
    const { dieValue, dieDescription, expendedDie } = rollManeuverDie(maneuver, playerStats, campaignName);
    await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);

    await setRuntimeValue(playerStats.name, DECLARED_MANEUVER_KEY, {
        maneuverName: maneuver.name,
        dieValue,
        reachFeet,
        round: getCurrentCombatRound(campaignName),
        timestamp: Date.now(),
    }, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description: `<b>${maneuver.name}</b><br/>${dieDescription} Your next melee weapon attack increases its reach by ${reachFeet} feet; on a hit, add ${dieValue} to its damage roll.`,
        },
        logEntries: [{
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuver.name,
            description: `Declared ${maneuver.name}. ${dieDescription} The next melee weapon attack gains +${reachFeet} ft reach; on a hit the die rides its damage.`,
        }],
    };
}
