import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';

import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { checkOncePerTurn, checkOncePerTurnWithSkip, markOncePerTurn } from '../../common/oncePerTurn.js';
import { parseMagicItemName } from '../../../rules/core/attackCalc.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { restoreBaseAttackAfterBash } from '../../../combat/steps/features/shieldBash.js';
import { resolveMassFear } from './massFearHandler.js';
import { validateCunningStrikeOption, getCombatContextSync, applyCunningStrikeCost, isCunningStrikeFeatureName } from './cunningStrikeUtils.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';
import { endPsychicVeil } from '../../../rules/features/psychicVeilService.js';

// Slashing damage hit validation (used by Slasher feat Hamstring)
async function validateSlashingHit(action, playerStats, campaignName) {
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);

    if (!lastAttack) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No attack hit recorded. Hamstring requires a recent attack hit.',
            },
        };
    }

    if (!lastAttack.hit) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Hamstring requires a hit. Your last attack missed.',
            },
        };
    }

    if (lastAttack.attackerName !== playerStats.name) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Hamstring only works on your own attacks.',
            },
        };
    }

    const damageType = (lastAttack.damageType || '').toLowerCase();
    if (damageType !== 'slashing') {
        // fixpass#1152 (S83 face [a], Class D copy face): honest-absence refusal
        // copy — the retired `|| 'unknown'` tail fabricated a type word in
        // player-facing copy ("dealt unknown damage"). Same row class → same
        // claims (the #1142 S80[b] damageTypeWord idiom, superiorHunterDefense-
        // Handler.js:104): typed records keep the exact old interpolation
        // ("dealt Piercing damage."); typeless records carry NO type word
        // ("dealt damage.") — absence, never a fabricated type.
        const typeWord = lastAttack.damageType ? ` ${lastAttack.damageType}` : '';
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Hamstring requires Slashing damage. Your last attack dealt${typeWord} damage.`,
            },
        };
    }

    return null;
}

function infoPopup(name, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            description,
        },
    };
}

function hasEquippedShield(playerStats) {
    const equipped = playerStats.inventory?.equipped || [];
    const equipment = playerStats.equipment || [];
    return equipped.some(itemName => {
        const { baseName } = parseMagicItemName(itemName);
        const match = equipment.find(e => e.name === baseName);
        return match && (match.armor_category === 'Shield' || match.equipment_category === 'Shield');
    });
}

function resolveShieldBashSaveDc(auto, playerStats) {
    if (auto.saveDc === 'ability') return buildSaveDc(auto, playerStats);
    if (auto.saveDc) return auto.saveDc;
    // No-fallback law (B5-13 / charter Class A — PB-tail class-feature-DC family):
    // the retired `?.bonus || 0` / `proficiency || 0` tails LAUNDERED a corrupt/
    // missing character row into a LOWER fabricated save DC (missing STR bonus → 0,
    // missing/corrupt proficiency → 0) that then reached the save prompt and the
    // outcome log row. The rules-true derivation is 8 + STR modifier + proficiency
    // bonus (2024 PHB Shield Master); a sheet missing either input is corrupt-only
    // (every character authors all six abilities; PB derives from level, +2..+6 —
    // never 0 or absent). There is NO rules-true fallback → FAIL CLOSED: loud
    // console.error + null; the caller (handleShieldBash) turns null into the
    // defect-naming refusal popup BEFORE the FT-082 stash, the save prompt, or any
    // log row. ZERO writes, NO refusal-log row (a corrupt character row is NOT a
    // feature-refusal row — refusalLog.js PP143 law). Same shape as the landed
    // family precedent (wrathOfTheSeaHandler resolveWrathWisdomAndDc).
    const strengthAbility = playerStats.abilities?.find(a => a.name === 'Strength');
    const strBonus = Number(strengthAbility?.bonus);
    const prof = Number(playerStats.proficiency);
    if (!Number.isFinite(strBonus) || !(Number.isInteger(prof) && prof > 0)) {
        console.error('[attackRiderHandler] Refusing Shield Bash save DC — Strength bonus or proficiency missing/corrupt (corrupt character row; never fabricate):', playerStats.name, { strengthBonus: strengthAbility?.bonus, proficiency: playerStats.proficiency });
        return null;
    }
    return 8 + strBonus + prof;
}

function logShieldBashSaveOutcome({ action, playerStats, campaignName, targetName, saveDc, saveResult, success }) {
    const saveBonus = saveResult.saveBonus ?? 0;
    addEntry(campaignName, {
        type: 'roll',
        name: action.name,
        characterName: playerStats.name,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType: 'STR',
        saveResult: success ? 'success' : 'failure',
        total: saveResult.total ?? 0,
        rolls: [saveResult.roll ?? 0],
        bonus: saveBonus,
        formula: `1d20${saveBonus !== 0 ? '+' + saveBonus : ''}`,
        // Outcome-neutral copy: the Push/Prone/Skip chooser resolves AFTER this
        // row (bug-attack-rider-log-claims-applied-on-declined-or-saved) — the
        // chooser's own commit/decline rows are the only effect-outcome claims.
        description: `${targetName} ${success ? 'succeeded' : 'failed'} the STR save (DC ${saveDc}).${!success ? ' Choose an effect.' : ''}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });
}

// Shield Bash with push_or_prone: validate prerequisites and do save first
async function handleShieldBash(action, auto, options, playerStats, campaignName) {
    if (!hasEquippedShield(playerStats)) {
        return infoPopup(action.name, 'Shield Bash requires an equipped shield.');
    }

    // Check lastAttack is player's melee weapon attack
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (!lastAttack?.hit) {
        return infoPopup(action.name, 'Shield Bash requires a hit with a melee weapon attack.');
    }
    if (lastAttack.attackerName !== playerStats.name) {
        return infoPopup(action.name, 'Shield Bash requires your own melee weapon attack.');
    }
    if (lastAttack.weaponType !== 'melee') {
        return infoPopup(action.name, 'Shield Bash requires a melee weapon attack.');
    }

    const targetName = lastAttack.targetName;
    if (!targetName) {
        return infoPopup(action.name, 'Shield Bash: no target found.');
    }

    // Check oncePerTurn with skip
    const skipResult = await checkOncePerTurnWithSkip(action.name, `_${action.name.replace(/\s+/g, '_')}_usedRound`, `_${action.name.replace(/\s+/g, '_')}_skippedRound`, playerStats, campaignName);
    if (skipResult) return skipResult;

    // Build save DC
    const saveDc = resolveShieldBashSaveDc(auto, playerStats);
    // The resolver's null contract (B5-13 / charter Class A — PB-tail
    // class-feature-DC family): a corrupt/missing STR bonus or proficiency
    // refuses HERE — before the FT-082 stash below, the save prompt, and any
    // log row. ZERO writes, NO refusal-log row (PP143 — a corrupt character row
    // is NOT a feature-refusal row); the loud console.error lives in the
    // resolver. Defect-naming popup in this function's own refusal idiom
    // (infoPopup), mirroring the landed family precedent's caller face.
    if (saveDc === null) {
        return infoPopup(action.name, `${action.name}: the save DC could not be resolved — Strength modifier or proficiency bonus is missing or corrupt on the character sheet. Nothing spent.`);
    }

    // FT-082 collateral: stash the base weapon attack; the save
    // resolution clobbers campaign lastAttack, which would falsely block
    // same-turn Slasher Hamstring. Restored on success / applyShieldBashEffect.
    await setRuntimeValue(playerStats.name, '_shieldBashBaseAttack', lastAttack, campaignName);

    // Create save prompt

    const { promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerStats.name,
        saveType: 'STR',
        saveDc,
        dcSuccess: false,
        sourceName: action.name,
    });

    addEntry(campaignName, {
        type: 'roll',
        name: action.name,
        characterName: playerStats.name,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType: 'STR',
        description: `${action.name}: ${targetName} must make a STR saving throw (DC ${saveDc}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });

    const saveResult = await promise;
    const success = saveResult.success;

    logShieldBashSaveOutcome({ action, playerStats, campaignName, targetName, saveDc, saveResult, success });

    if (success) {
        await restoreBaseAttackAfterBash(playerStats, campaignName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName} succeeded on STR save (DC ${saveDc}). Shield Bash has no effect.`,
                automation: auto,
            },
        };
    }

    // On failed save — show shieldBash modal
    return {
        type: 'modal',
        modalName: 'shieldBash',
        payload: {
            action: {
                name: action.name,
                options: options,
                automation: auto,
            },
            playerStats,
            campaignName,
            targetName,
            saveDc,
        },
    };
}

function oncePerTurnUsedKey(action) {
    return isCunningStrikeFeatureName(action.name) ? '_CunningStrike_usedRound' : `_${action.name.replace(/\s+/g, '_')}_usedRound`;
}

function expandPushOrProneOptions(auto, options) {
    // Expand push_or_prone effect into options (used by Shield Master 2024).
    // fixpass#1220 (S191): the book's set is BOTH options — 2024 PHB Shield
    // Master (public/data/2024/feats.json:2660): "you either push the target
    // 5 feet from you or cause it to have the Prone condition (your choice)".
    // Mirrors Lane 1's authored shape (shieldBash.js:203-206). The Prone-only
    // set this lane synthesized since batch e385d0a85 (2026-07-30, the "push
    // is not a te state" cleanup stripped the Push option as collateral)
    // dropped a book-granted player choice with NO transport reason — the
    // effect transport expresses both outcomes name-driven
    // (applyShieldBashEffect's Push/Prone branches). Prone keeps the row's
    // save face: ?? not || — the option's saveDc feeds handleRiderSave's
    // buildSaveDc, numeric 0 must ride through as 0 (#495 idiom).
    if (options.length > 0 || auto.effect !== 'push_or_prone') return options;
    return [
        {
            name: 'Push',
            effect: 'push',
            value: 5,
        },
        {
            name: 'Prone',
            effect: 'prone',
            saveType: auto.saveType || 'STR',
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'STR',
        },
    ];
}

async function markAndApplySingleRiderOption({ action, auto, options, playerStats, campaignName, targetName, _mapName, characters }) {
    // #21 law (refusals do not charge) + Class D honesty (#925 canon, #1017):
    // the commit-face use row and the oncePerTurn latch burn ride a REAL
    // commitment only — a null-target commit (applyRiderEffect's "No target
    // selected" refusal face) stamps no "used" row and leaves the latch
    // intact, so the rider stays re-offerable.
    if (targetName) {
        logRiderUse(campaignName, playerStats, action, targetName);
        if (auto.oncePerTurn) {
            const usedKey = oncePerTurnUsedKey(action);
            await markOncePerTurn(action.name, usedKey, playerStats, campaignName);
        }
    }
    const chosen = options[0];
    return applyRiderEffect({ action, playerStats, campaignName, targetName, option: chosen, characters });
}

function logRiderUse(campaignName, playerStats, action, targetName) {
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} used${targetName ? ` against ${targetName}` : ''}`,
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });
}

async function gateHandleOncePerTurn(action, auto, playerStats, campaignName) {
    if (!auto.oncePerTurn) return null;
    return checkOncePerTurn(action.name, oncePerTurnUsedKey(action), playerStats.name, campaignName);
}

function wantsChoice(auto) {
    return auto.chooseOne || (auto.maxEffects || 1) > 1;
}

// #1059 shape: executeHandler already threads the computedCharacters roster as
// the 5th arg (automation/index.js:730) — declared here so the #34(i)
// condition-immunity gate (#1064-fu1) can read the target off it on the
// single-option commit face.
export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || action;
    let options = auto.options || [];

    options = expandPushOrProneOptions(auto, options);

    if (auto.trigger === 'slashing_damage_hit') {
        const invalid = await validateSlashingHit(action, playerStats, campaignName);
        if (invalid) return invalid;
    }

    if (auto.effect === 'push_or_prone' && auto.oncePerTurn && auto.trigger) {
        return handleShieldBash(action, auto, options, playerStats, campaignName);
    }

    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerStats.name) : null;
    const targetName = target?.name || null;

    // Class-D log honesty (#925 canon, #1017): the use row is stamped only once
    // the handler commits — on the single-option face below (latch burn +
    // effect apply). The skip (refusal), modal (routing-only), and ready faces
    // commit nothing and write no row. The null-target face joins the refusal
    // class there (#21: refusals do not charge): no target ⇒ no "used" row and
    // the oncePerTurn latch stays intact — both charges are gated on the
    // commitment inside markAndApplySingleRiderOption (applyRiderOption gates
    // its own charges the same way).

    const skip = await gateHandleOncePerTurn(action, auto, playerStats, campaignName);
    if (skip) return skip;

    if (options.length > 0 && wantsChoice(auto)) {
        return {
            type: 'modal',
            modalName: 'attackRider',
            payload: {
                action,
                playerStats,
                campaignName,
                targetName,
            },
        };
    }

    // Single option — apply immediately
    if (options.length === 1) {
        return markAndApplySingleRiderOption({ action, auto, options, playerStats, campaignName, targetName, _mapName, characters });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} ready. The next eligible attack will apply it.`,
            automation: auto,
        },
    };
}

// Rider option effect descriptions (CLA: multi-choice apply popup).
const RIDER_OPTION_DESCRIPTIONS = {
    next_attack_advantage: (opt, targetName) => ` — the next attack against ${targetName || 'target'} gains +${opt.value || '5'}`,
    push_15ft: () => ' — target pushed 15 ft away',
    speed_reduction: () => ' — target Speed reduced by 15 ft',
    sudden_strike: () => ' — make another attack against a different creature within 5 ft',
    mass_fear: () => ' — target and creatures within 10 ft make WIS save or be Frightened',
    prone: () => ' — target has Prone condition',
    poisoned: () => ' — target has Poisoned condition (1 min, repeating CON save)',
    daze: () => ' — target on next turn can only do one of: move, action, or Bonus Action',
    unconscious: () => ' — target has Unconscious condition (1 min, repeating CON save)',
    blinded: () => ' — target has Blinded condition (until end of its next turn)',
    damage_bonus: (opt) => ` — ${opt.damageExpression || '1d6'} extra damage`,
};

function describeRiderOption(opt, targetName) {
    let desc = opt.name;
    if (opt.effect === 'disadvantage_on_next_save') desc += ' — target has Disadvantage on the next saving throw it makes';
    if (opt.noOpportunityAttacks) desc += ' — target cannot make Opportunity Attacks until the start of your next turn';
    const describe = RIDER_OPTION_DESCRIPTIONS[opt.effect];
    if (describe) desc += describe(opt, targetName);
    if (opt.effect === 'no_opportunity_attacks' && opt.movement) desc += ' — move up to half Speed without provoking Opportunity Attacks';
    if (opt.effect === 'ally_movement' && opt.movement) desc += ' — ally moves up to half Speed without provoking Opportunity Attacks';
    return desc;
}

// If Trip was applied and Versatile Trickster is available, find secondary targets.
// DG 2026-11-06: RAW "another creature within 5 feet of the target" excludes the
// holder themself — drop the attacker at the producer (same style as the
// primary-target exclusion in scanNearbySecondaryTargets) so no consumer can
// render a self radio.
async function scanVersatileSecondaryTarget(chosen, hasVersatileTricksterPassive, playerStats, targetName, campaignName) {
    if (!(chosen.effect === 'prone' && hasVersatileTricksterPassive && targetName)) return null;
    const secondaryTargets = await scanNearbySecondaryTargets(campaignName, targetName, playerStats.name);
    return secondaryTargets.length > 0 ? secondaryTargets : null;
}

// If Versatile Trickster found secondary Trip targets, set runtime value for modal to pick up.
// primarySave: {success, saveType, saveDc} of the resolved primary Trip leg (null when the
// option had no save) — the picker header branches its copy on it so a save-SUCCESS face
// never claims "Trip applied" (bug-vt-picker-header-claims-trip-after-save-success).
function stampVersatileTricksterTargets(playerStats, campaignName, secondaryTargets, targetName, primarySave) {
    setRuntimeValue(playerStats.name, 'versatileTricksterSecondaryTargets', secondaryTargets, campaignName);
    setRuntimeValue(playerStats.name, 'versatileTricksterPrimaryTarget', targetName, campaignName);
    setRuntimeValue(playerStats.name, 'versatileTricksterPrimarySave', primarySave || null, campaignName);
    setRuntimeValue(playerStats.name, 'versatileTricksterAction', { type: 'versatile_trickster', automation: { type: 'versatile_trickster', casting_time: 'passive' } }, campaignName);
}

// Stalker's Flurry secondary targets — CLA-326: store the combatant objects
// directly (like versatileTrickster secondary targets) — cs creatures have no
// `.creature` field, so the old `.map(t => t.creature)` produced undefined rows
// that crashed the picker and left the featureRiders pause unresolved (stranded
// trigger-hit damage).
function stampStalkersFlurryTargets(playerStats, campaignName, chosenOptions, stalkersFlurrySecondaryTarget, targetName) {
    setRuntimeValue(playerStats.name, 'stalkersFlurrySecondaryTargets', stalkersFlurrySecondaryTarget, campaignName);
    setRuntimeValue(playerStats.name, 'stalkersFlurryPrimaryTarget', targetName, campaignName);
    setRuntimeValue(playerStats.name, 'stalkersFlurryOptions', chosenOptions.map(o => o.name), campaignName);
}

// #1064-fu1: `characters` is the computedCharacters roster threaded from
// AttackRiderModal.handleApply (#1064's prop) — the #34(i) condition-immunity
// gate in applyRiderEffect reads the target off it. max-params: the 6th param
// is that roster thread; the positional signature is the established public API
// (AttackRiderModal + the lane-test call sites), so an options-object
// conversion would break every caller for no gain — scoped exception.
// eslint-disable-next-line max-params
export async function applyRiderOption(action, playerStats, campaignName, targetName, optionNames, characters) {
    const auto = action.automation || action;
    const options = auto.options || [];

    const names = Array.isArray(optionNames) ? optionNames : [optionNames];
    const chosenOptions = names.map(name => options.find(o => o.name === name)).filter(Boolean);
    if (chosenOptions.length === 0) return null;

    // CLA-376: clear stale Versatile Trickster picker keys at apply entry so
    // the AttackRiderModal only ever reads this cast's freshly-written keys
    // (stale-key replay re-surfaced the chooser on non-Trip applies).
    setRuntimeValue(playerStats.name, 'versatileTricksterSecondaryTargets', null, campaignName);
    setRuntimeValue(playerStats.name, 'versatileTricksterPrimaryTarget', null, campaignName);
    setRuntimeValue(playerStats.name, 'versatileTricksterPrimarySave', null, campaignName);
    setRuntimeValue(playerStats.name, 'versatileTricksterAction', null, campaignName);

    // Check oncePerTurn for Charger feat
    const skip = await gateRiderOncePerTurn(action, auto, playerStats, campaignName);
    if (skip) return skip;

    setRuntimeValue(playerStats.name, 'pendingRiderChoice', null, campaignName);

    // Store the chosen option for features that read it from runtime state (e.g., Stalker's Flurry)
    const optKey = `_${action.name.replace(/\s+/g, '_')}_option`;
    if (chosenOptions.length === 1) {
        await setRuntimeValue(playerStats.name, optKey, chosenOptions[0].name, campaignName);
    }

    // Validate prerequisites and size limits before applying
    const invalid = findInvalidChosenOption(chosenOptions, targetName, playerStats, campaignName);
    if (invalid) {
        logRiderOptionRefusal(campaignName, playerStats, action, targetName, invalid);
        return riderNotice(action.name, auto, `<b>${invalid.chosen.name}</b> cannot be used: ${invalid.validation.reason}`);
    }

    // #21 law (refusals do not charge) — this file's own FT-106 refusal
    // contract verbatim ("zero spend, latch left unmarked so the rider can be
    // re-offered"): the latch burn and the Sneak-dice cost spend ride a REAL
    // commitment only. A null-target commit applies nothing — every
    // applyRiderEffect leg below returns its "No target selected" refusal —
    // so neither charge runs, no spend row is stamped, and the rider stays
    // re-offerable for a valid target.
    const committed = !!targetName;
    if (committed) {
        // Mark oncePerTurn as used
        await markRiderOncePerTurnUsed(action, auto, playerStats, campaignName);
    }

    // Calculate total cost for Cunning Strike (Sneak Attack dice to forgo)
    const totalCostD6 = chosenOptions.reduce((sum, opt) => {
        const costMatch = opt.cost?.match(/^(\d+)d6$/);
        return sum + (costMatch ? parseInt(costMatch[1], 10) : 0);
    }, 0);

    // Deduct Sneak Attack dice if Cunning Strike cost is specified
    if (committed && totalCostD6 > 0) {
        await applyCunningStrikeCost({
    playerStats,
    campaignName,
    costD6: totalCostD6,
    getRuntimeValue,
    setRuntimeValue,
    addEntry,
});
    }

    const results = [];
    let versatileTricksterSecondaryTarget = null;
    let versatileTricksterPrimarySave = null;

    // Check if Versatile Trickster is available (Arcane Trickster level 13+)
    const hasVersatileTricksterPassive = hasVersatileTrickster(playerStats);

    for (const chosen of chosenOptions) {
        const saveOutcome = {};
        const res = await applyRiderEffect({ action, playerStats, campaignName, targetName, option: chosen, saveOutcome, characters });
        results.push(res);

        const secondaryTargets = await scanVersatileSecondaryTarget(chosen, hasVersatileTricksterPassive, playerStats, targetName, campaignName);
        if (secondaryTargets) {
            versatileTricksterSecondaryTarget = secondaryTargets;
            // Thread the primary Trip save result (same hit-cycle, resolved
            // above) so the picker header can honestly branch on it.
            versatileTricksterPrimarySave = saveOutcome.success === undefined
                ? null
                : { success: saveOutcome.success, saveType: saveOutcome.saveType, saveDc: saveOutcome.saveDc };
        }
    }

    await stampRiderSecondaryTargets({ playerStats, campaignName, targetName, versatileTricksterSecondaryTarget, versatileTricksterPrimarySave, chosenOptions });

    if (results.length === 1) {
        return results[0];
    }

    return buildRiderApplySummary({ action, auto, targetName, chosenOptions, totalCostD6 });
}

function buildRiderApplySummary({ action, auto, targetName, chosenOptions, totalCostD6 }) {
    const effectDescriptions = chosenOptions.map(opt => describeRiderOption(opt, targetName));
    // Class D honesty (fixpass#1100 item 1 — #1096's null-target refusal family):
    // with no target every applyRiderEffect leg refused ("No target selected —
    // effect noted for manual application"), #1096 gates the Sneak-dice spend on
    // the commitment, and the oncePerTurn latch survives — nothing applied,
    // nothing spent. The composed summary must make the SAME honest claim as the
    // per-leg refusal notice (same face class → same claim): no "Applied to …"
    // and no Forgoing-Nd6 spend note that didn't occur. The committed face below
    // is byte-unchanged — there the spend DID occur, so its note is honest.
    if (!targetName) {
        return riderNotice(action.name, auto, `No target selected — effects noted for manual application:<br/>• ${effectDescriptions.join('<br/>• ')}`);
    }
    const costNote = totalCostD6 > 0 ? `<br/><em>(Forgoing ${totalCostD6}d6 Sneak Attack damage dice)</em>` : '';
    return riderNotice(action.name, auto, `Applied to ${targetName}:<br/>• ${effectDescriptions.join('<br/>• ')}${costNote}`);
}

function hasVersatileTrickster(playerStats) {
    return (playerStats.automation?.passives || []).some(
        p => p.type === 'passive_rule' && p.effect === 'versatile_trickster'
    );
}

async function stampRiderSecondaryTargets({ playerStats, campaignName, targetName, versatileTricksterSecondaryTarget, versatileTricksterPrimarySave, chosenOptions }) {
    if (versatileTricksterSecondaryTarget) {
        stampVersatileTricksterTargets(playerStats, campaignName, versatileTricksterSecondaryTarget, targetName, versatileTricksterPrimarySave);
    }

    // If Sudden Strike or Mass Fear was applied, find secondary targets for the effect
    const stalkersFlurrySecondaryTarget = await resolveStalkersFlurrySecondaryTargets(chosenOptions, targetName, campaignName);

    if (stalkersFlurrySecondaryTarget && stalkersFlurrySecondaryTarget.length > 0) {
        stampStalkersFlurryTargets(playerStats, campaignName, chosenOptions, stalkersFlurrySecondaryTarget, targetName);
    }
}

async function gateRiderOncePerTurn(action, auto, playerStats, campaignName) {
    if (!auto.oncePerTurn) return null;
    const usedKey = oncePerTurnUsedKey(action);
    return await checkOncePerTurn(action.name, usedKey, playerStats.name, campaignName);
}

async function markRiderOncePerTurnUsed(action, auto, playerStats, campaignName) {
    if (!auto.oncePerTurn) return;
    const usedKey = oncePerTurnUsedKey(action);
    await markOncePerTurn(action.name, usedKey, playerStats, campaignName);
}

// FT-106: bind the campaign name so the injected size getter reads the live
// combatSummary cache (cs creatures carry `size`) instead of returning null.
function findInvalidChosenOption(chosenOptions, targetName, playerStats, campaignName) {
    const sizeContextSync = (name) => getCombatContextSync(name, campaignName);
    for (const chosen of chosenOptions) {
        const validation = validateCunningStrikeOption(chosen, targetName, playerStats, sizeContextSync);
        if (!validation.valid) return { chosen, validation };
    }
    return null;
}

// FT-106: refusals log with a `<feature>_refused` reason token, zero spend,
// latch left unmarked so the rider can be re-offered and a valid option picked.
function logRiderOptionRefusal(campaignName, playerStats, action, targetName, invalid) {
    const slug = String(action.name || 'action').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    addEntry(campaignName, {
        type: 'automation',
        automationType: `${slug}_refused`,
        characterName: playerStats.name,
        abilityName: action.name,
        name: invalid.chosen.name,
        targetName,
        description: `${action.name} refused — ${invalid.chosen.name}: ${invalid.validation.reason} No effect applied, nothing spent.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });
}

async function resolveStalkersFlurrySecondaryTargets(chosenOptions, targetName, campaignName) {
    const hasStalkersFlurry = chosenOptions.some(o => o.effect === 'sudden_strike');
    if (!hasStalkersFlurry || !targetName) return null;
    return await scanNearbySecondaryTargets(campaignName, targetName);
}

// excludeName (optional): an extra creature never offered as a candidate
// (e.g. the Versatile Trickster holder — RAW "another creature" excludes self).
async function scanNearbySecondaryTargets(campaignName, targetName, excludeName) {
    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures) return [];
    const secondaryTargets = [];
    for (const c of cs.creatures) {
        if (c.name === targetName) continue;
        if (excludeName && c.name === excludeName) continue;
        if (await isWithinRange(targetName, c.name, 5)) secondaryTargets.push(c);
    }
    return secondaryTargets;
}

function riderNotice(name, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

// S316 — the Psychic Veil ender lives in psychicVeilService.endPsychicVeil
// (the veil's own keyed ender — buff row gate, honest end row, validate-first
// conditions read). The former stripPsychicVeil duplicate body is gone; both
// forced-save seams below call the shared service (2024 PHB Soulknife 13:
// "ends early immediately after you ... force a creature to make a saving
// throw" — the act of forcing ends the veil, save outcome irrelevant).

// Push effect: just log and popup, no targetEffect (push is instant)
function applyPushEffect({ action, auto, playerStats, campaignName, targetName, option }) {
    // No-fallback law (B5-13 / charter Class A — fixpass#1222 face (c)): the
    // `|| 10` tail FABRICATED a 10 ft push distance for a valueless option.
    // Producer census: every live producer authors a positive distance — the
    // aligned push_or_prone syntheses (#1220's expansion + the
    // defaultRiderOptions sibling) and Lane 1 author 5, and
    // mapPushEffectOption parses the row's authored distance — and NO book row
    // states a universal default push distance (every push feature states its
    // own: Shield Bash 5 ft, Tavern Brawler 5 ft, Pushing Attack 15 ft). 10 is
    // not a rules fact; absence is reachable only by a corrupt row →
    // validate-first, refuse LOUDLY, zero fabricated writes (no ability_use
    // row carrying a fabricated distance).
    if (!Number.isFinite(option.value) || option.value <= 0) {
        console.error(`[attackRiderHandler] push option "${option.name}" on "${action.name}" authors no valid push distance — refusing to fabricate one:`, option.value);
        return riderNotice(action.name, auto, `${option.name} — ${targetName}: no push distance authored; the push was not applied.`);
    }
    const pushDistance = option.value;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} pushed ${targetName} ${pushDistance} feet away.`,
        targetName: targetName,
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });
    return riderNotice(action.name, auto, `${targetName} was pushed ${pushDistance} feet away.`);
}

function pickOrNull(value) {
    return value || null;
}

function buildRiderEffect(action, targetName, playerStats, option, auto) {
    const effect = {
        target: targetName,
        source: playerStats.name,
        option: option.name,
        effect: option.effect,
        value: pickOrNull(option.value),
        noOpportunityAttacks: option.noOpportunityAttacks || false,
        duration: option.duration || 'until_start_of_next_turn',
        saveType: pickOrNull(option.saveType),
        saveDc: pickOrNull(option.saveDc),
        saveAbility: pickOrNull(option.saveAbility),
        condition: pickOrNull(option.condition),
        repeatingSave: !!option.repeatingSave,
        requires: pickOrNull(option.requires),
        sizeLimit: pickOrNull(option.sizeLimit),
        movement: pickOrNull(option.movement),
        cost: pickOrNull(option.cost),
        ignoreResistance: !!option.ignoreResistance,
        restoreCost: pickOrNull(option.restoreCost),
        damageDoubled: option.damageDoubled || auto.damageDoubled || false,
        damageExpression: pickOrNull(option.damageExpression),
        damageType: pickOrNull(option.damageType),
        label: auto.name || action.name,
    };
    // DI bug fix (bug-devious-strikes-poison-repeat-save-never-fires): options
    // authored `repeatingSave: true` (Devious Strikes Poison/Knock Out, Cunning
    // Strike Poison, Soulknife Rend Mind) advertise a turn-END repeat save but
    // only stamped the BOOLEAN — the generic turn-END roller
    // (repeatSaveService.applyRepeatSaveTurnEnd, navigationHandlers seam) filters
    // `te.repeatSave` OBJECTS (the grantRepeatSaveEffect descriptor shape), so
    // the advertised save never fired and the condition never ended on a
    // success. Emit the consumer's contract alongside the authored boolean:
    // repeating save = the SAME save the rider's primary leg rolled
    // (option.saveType, target's ability) against the SAME resolved source DC
    // (buildSaveDc reads saveAbility as the DC-source ability — the Cunning
    // Strike DC is 8 + PB + DEX by design, mirroring the primary save exactly).
    // The condition gate in resolveOneRepeatSave keeps the pre-save descriptor
    // inert until the failed save grants the condition; success evicts the whole
    // row via evictSavedRiderEffect.
    if (option.repeatingSave && option.saveDc) {
        effect.repeatSave = {
            saveType: option.saveType || 'CON',
            dc: buildSaveDc(option, playerStats),
            condition: option.condition ? String(option.condition).toLowerCase() : null,
        };
    }
    return effect;
}

// Log speed_reduction effect immediately (before save handling)
function logSpeedReduction(action, playerStats, campaignName, targetName, option) {
    const speedValue = option.value || 10;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} used Hamstring on ${targetName}: target's Speed reduced by ${speedValue} ft until the start of ${playerStats.name}'s next turn`,
        targetName: targetName,
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });

    // FT-082: register expiry so "until the start of your next turn" is
    // enforced. Drain seam: expireStaleEffects phase 1 (navigationHandlers
    // / sseHandlers turn boundaries) expires entries whose
    // expireOnCreatureName matches the newly active store owner once the
    // round has advanced — i.e. at the holder's next turn start (same
    // verified pattern as slasher.js slasher_enhanced_critical).
    // Scoped by effect+source+option+target so other speed_reduction
    // writers (Slow mastery, giant ancestry) are untouched.
    if (!option.saveType) {
        addExpiration({ attackerName: playerStats.name, targetName, effects: [
            { type: 'remove_target_effect', effectKey: 'speed_reduction', source: playerStats.name, option: option.name, target: targetName }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
    }
}

// Envenom Weapons: when Poison option of Cunning Strike fails, apply 2d6 Poison damage ignoring resistance
async function applyEnvenomWeapons(playerStats, campaignName, targetName) {
    const passives = playerStats.automation?.passives || [];
    const envenomPassive = passives.find(p =>
        p.type === 'damage_bonus' &&
        p.trigger === 'cunning_strike_poison_save_fail' &&
        p.name === 'Envenom Weapons'
    );
    if (!envenomPassive) return;

    // No-fallback law (B5-13 / charter Class A — fixpass#1247 S207 batch 1,
    // the priority face): the retired tails FABRICATED game value —
    // `rollResult?.total || 7` launders a FAILED roll (rollExpression returns
    // null on junk, the #945 honest-null contract) to 7 DAMAGE; `|| '2d6'`
    // launders a corrupt expression into the rolled input; `|| 'Poison'`
    // launders a corrupt type into the resistance/absorption/ward lanes.
    // Producer census: the one live passive authors damageExpression "2d6" +
    // damageType "Poison" (2024/classes.json:10017-10018 — the book's "2d6
    // Poison damage"), so every invalid face is corrupt-only → validate-first,
    // refuse LOUDLY, zero writes (no damage, no log row; the poisoned
    // condition + the save-outcome row are handleRiderSave's own lane and stay
    // untouched). The old silent `if (poisonDamage <= 0) return;` is subsumed
    // by the roll-result guard below — a non-positive total now refuses LOUDLY
    // instead of laundering to 7 or returning silently.
    const damageExpression = envenomPassive.automation?.damageExpression;
    const damageType = envenomPassive.automation?.damageType;
    if (typeof damageExpression !== 'string' || !damageExpression.trim()
        || typeof damageType !== 'string' || !damageType.trim()) {
        console.error('[attackRiderHandler] Envenom Weapons passive authors no valid damageExpression/damageType — refusing to fabricate the roll (B5-13):', envenomPassive.automation);
        return;
    }
    const rollResult = rollExpression(damageExpression);
    if (!rollResult || !Number.isFinite(rollResult.total) || rollResult.total <= 0) {
        console.error('[attackRiderHandler] Envenom Weapons roll produced no valid total — refusing to fabricate damage (B5-13):', rollResult);
        return;
    }
    const poisonDamage = rollResult.total;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) return;

    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    await applyDamageToTarget(combatSummary, targetName, poisonDamage, [damageType], { campaignName, characters: characters, ignoreResistance: true, attackerName: playerStats.name });
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Envenom Weapons',
        // Copy-honesty census (fixpass#1251, S221 H3): the log row reads the
        // AUTHORED face — the validated damageExpression/damageType locals
        // above — instead of the retired hardcoded "2d6 Poison" (exact for the
        // one live producer, 2024/classes.json:10017-10018, but a future data
        // change would have made the copy lie; display shows what the source
        // writes). Byte-identical for the live row.
        description: `${damageExpression} ${damageType} damage (${poisonDamage}) applied to ${targetName} on failed Cunning Strike poison save`,
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });
}

// DG-2026-11-06 improve: a rider leg that resolves as a SAVE SUCCESS grants
// nothing, so the descriptor row applyRiderEffect wrote pre-save must not
// linger at campaign root where a prone/condition-shaped row (no clock, no
// badge, invisible to every keyed sweep) could later be misread as live.
// Consumer census (2026-11-06): no reader keys on these rows post-resolution
// — the audit trail is the ability_use log row. Scoped by the exact
// target+source+option+effect tuple buildRiderEffect writes, so every other
// rider's rows are untouched. Spread-new-array law (never mutate the store ref).
function evictSavedRiderEffect({ playerStats, campaignName, targetName, option }) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    if (!Array.isArray(storedEffects)) return;
    const keptEffects = storedEffects.filter(te => !(
        te.target === targetName &&
        te.source === playerStats.name &&
        te.option === option.name &&
        te.effect === option.effect
    ));
    if (keptEffects.length !== storedEffects.length) {
        writeTargetEffectsBucket(keptEffects, campaignName);
    }
}

// DI regression (bug-devious-strikes-daze-never-expires): save-gated rider legs stamped
// te rows with until_start_of_next_turn / until_end_of_next_turn but registered NO
// clock (the FT-082 addExpiration in logSpeedReduction is scoped to the non-save
// speed_reduction writers), so a failed-save dazed/blinded condition persisted for the
// whole combat — contextBuilder-sync counts dazed/slow and grants every later attack
// "Adv (conditions)" against the victim. Register ONE FT-082-style clock on the
// failed-save leg, anchored the same way as the verified duration-token patterns:
// - until_start_of_next_turn → attacker-anchored (fires at the attacker's next
//   turn-start, currentRound > appliedRound — FT-082 Hamstring / CLA-148
//   giant-ancestry lane; the victim's restricted "next turn" always falls inside).
// - until_end_of_next_turn → rounds:2 target-axis backstop (CLA-169 Hills Tumble
//   shape; the attacker-anchored anchor is off the target axis for this token).
// One merged write evicts this option's descriptor te row (tuple-scoped so other
// riders' rows survive) AND strips the granted condition. Poison/Knock Out author a
// 1_minute repeating-save duration — combat-scoped by the duration policy, their
// repeat-save lane owns termination (separate filed bug) — they fail the token check
// and keep zero clocks. Trip's prone follows the documented persistent-prone standard
// (cleared only by spending movement), so it stays unclocked too.
function registerRiderConditionExpiry({ playerStats, campaignName, targetName, option }) {
    const duration = option.duration || 'until_start_of_next_turn';
    const startAnchored = duration === 'until_start_of_next_turn';
    if (!startAnchored && duration !== 'until_end_of_next_turn') return;
    if (String(option.condition).toLowerCase() === 'prone') return;
    const effects = [
        { type: 'remove_target_effect', effectKey: option.effect, source: playerStats.name, option: option.name, target: targetName },
        { type: 'condition', condition: option.condition },
    ];
    if (startAnchored) {
        addExpiration({ attackerName: playerStats.name, targetName, effects, campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
    } else {
        addExpiration({ attackerName: playerStats.name, targetName, effects, campaignName, rounds: 2 });
    }
}

async function handleRiderSave({ action, playerStats, campaignName, targetName, option, saveOutcome }) {
    const saveDc = buildSaveDc(option, playerStats);
    const { promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerStats.name,
        saveType: option.saveType,
        saveDc,
        dcSuccess: false,
        saveAbility: option.saveAbility,
    });

    const saveResult = await promise;

    // VT picker-header honesty (bug-vt-picker-header-claims-trip-after-save-success):
    // save legs still return null to the modal (CLA-376 contract), so expose the
    // resolved outcome through this caller-owned holder — applyRiderOption threads
    // it into the versatileTricksterPrimarySave runtime key alongside the VT stamp.
    if (saveOutcome) {
        saveOutcome.success = saveResult.success === true;
        saveOutcome.saveType = option.saveType;
        saveOutcome.saveDc = saveDc;
    }

    // Saved legs leave no state: evict this option's descriptor row (fail
    // legs keep it exactly as before — the row + the granted condition stand).
    if (saveResult.success === true) {
        evictSavedRiderEffect({ playerStats, campaignName, targetName, option });
    }

    if (saveResult.success === false && option.condition) {
        const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== option.condition.toLowerCase());
        const updatedConditions = [...filtered, option.condition];
        setRuntimeValue(targetName, 'activeConditions', updatedConditions, campaignName);
        registerRiderConditionExpiry({ playerStats, campaignName, targetName, option });
    }

    if (saveResult.success === false && option.effect === 'poisoned' && option.saveType === 'CON') {
        await applyEnvenomWeapons(playerStats, campaignName, targetName);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        // Success face says "attempted on" — nothing landed (descriptor row
        // evicted above). Mirrors the honest VT branch (8d818b3bc
        // buildVersatileTricksterDescription); bug-attack-rider-log-claims-
        // applied-on-declined-or-saved.
        description: `${option.name} ${saveResult.success ? 'attempted on' : 'applied to'} ${targetName} — ${targetName} rolled ${saveResult.roll} on ${option.saveType} save (DC ${saveDc}), ${saveResult.success ? 'succeeded' : 'failed'} — ${saveResult.success ? 'no effect' : `${option.condition} condition applied`}`,
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });

    // S316 — forcing this save ends the Psychic Veil (save outcome irrelevant —
    // the book ends the veil on the ACT of forcing the throw).
    endPsychicVeil(playerStats.name, campaignName, 'target forced a creature to make a saving throw');

    return null;
}

// Ordered dispatch for no-save Cunning Strike option descriptions
const NO_SAVE_DESCRIPTION_RULES = [
    [o => o.effect === 'poisoned', () => ' — target must make a Constitution save or be Poisoned for 1 minute (repeats save at end of each turn)'],
    [o => o.effect === 'prone', () => ' — target must make a Dexterity save or gain the Prone condition'],
    [o => o.effect === 'no_opportunity_attacks' && o.movement, () => ' — move up to half Speed without provoking Opportunity Attacks'],
    [o => o.effect === 'ally_movement' && o.movement, () => ' — ally moves up to half Speed without provoking Opportunity Attacks'],
    [o => o.effect === 'daze', () => ' — target must make a Constitution save or on next turn can only do one of: move, action, or Bonus Action'],
    [o => o.effect === 'unconscious', () => ' — target must make a Constitution save or be Unconscious for 1 minute (repeats save at end of each turn)'],
    [o => o.effect === 'blinded', () => ' — target must make a Dexterity save or be Blinded until end of its next turn'],
    [o => o.effect === 'speed_reduction', o => ` — target's Speed reduced by ${o.value || 10} ft until the start of your next turn`],
    [o => o.noOpportunityAttacks, () => ' — target cannot make Opportunity Attacks until the start of your next turn'],
    [o => o.effect === 'disadvantage_on_next_save', () => ' — target has Disadvantage on the next saving throw it makes'],
    [o => o.effect === 'next_attack_advantage', (o, targetName) => ` — the next attack against ${targetName} gains +${o.value || '5'}`],
    [o => o.effect === 'damage_bonus', o => ` — ${o.damageExpression || '1d6'} extra damage`],
];

// Build description for Cunning Strike options
function buildNoSaveDescription(action, playerStats, campaignName, targetName, option) {
    let desc = `${option.name} applied to ${targetName}`;
    const rule = NO_SAVE_DESCRIPTION_RULES.find(([when]) => when(option));
    if (rule) desc += rule[1](option, targetName);

    if (option.effect === 'no_opportunity_attacks' && option.movement) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Cunning Strike',
            description: `${option.name} — ${playerStats.name} can move up to half Speed without provoking Opportunity Attacks.`,
        }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });
    }
    return desc;
}

// Ruling #34(i) predicate (the commandGrovelProneImmune hoist idiom): ONLY an
// option that authors a `condition` can be immunity-gated — the oracle is not
// even consulted for the condition-less faces (push/speed_reduction/sudden_strike/
// Withdraw), so a blanket gate over every rider is impossible by construction.
async function isRiderConditionImmune(option, targetName, characters) {
    if (!option.condition) return false;
    return isConditionImmune2024({ name: targetName }, characters, option.condition);
}

// The #1037 auto-success face (the #1040/#1064 shape): save_result row naming
// the condition + immunity (saveDc resolved by the SAME buildSaveDc the save
// lane would run — pure computation, no writes), immune popup, NO
// createSaveListener prompt, NO descriptor/condition write, NO "applied"
// ability_use row. The VT primary-save holder is stamped success so the picker
// header takes the honest "attempted on … no trip" branch — a primary that
// landed nothing must never claim "Trip applied"
// (bug-vt-picker-header-claims-trip-after-save-success family).
function buildRiderConditionImmunityResult({ action, auto, playerStats, campaignName, targetName, option, saveOutcome }) {
    const saveDc = buildSaveDc(option, playerStats);
    const conditionLabel = option.condition.charAt(0).toUpperCase() + option.condition.slice(1);
    if (saveOutcome) {
        saveOutcome.success = true;
        saveOutcome.saveType = option.saveType;
        saveOutcome.saveDc = saveDc;
    }
    addEntry(campaignName, {
        type: 'save_result',
        name: action.name,
        characterName: playerStats.name,
        targetName,
        saveDc,
        saveType: option.saveType,
        success: true,
        description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the ${conditionLabel} condition).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[attackRiderHandler:log-error]", e); });
    return riderNotice(action.name, auto, `${option.name} — ${targetName} is immune to the ${conditionLabel} condition and automatically succeeds on the saving throw.`);
}

async function applyRiderEffect({ action, playerStats, campaignName, targetName, option, saveOutcome, characters }) {
    const auto = action.automation || action;
    if (!targetName) {
        return riderNotice(action.name, auto, `${option.name}: ${option.effect}<br/><br/><i>No target selected — effect noted for manual application.</i>`);
    }

    // Handle sudden_strike: record for bonus action attack
    if (option.effect === 'sudden_strike') {
        setRuntimeValue(playerStats.name, 'pendingSuddenStrike', true, campaignName);
        return riderNotice(action.name, auto, `Sudden Strike enabled. Make a bonus action attack against a different creature within 5 ft of ${targetName}.`);
    }

    // Handle mass_fear: resolve saves directly. The #34(i) per-target
    // frightened gate lives INSIDE massFearHandler (S8/#1100) — this delegation
    // forwards the roster (`characters`: #1068's dispatcher-face 5th param +
    // #1064's modal-face 6th arg, landed here via applyRiderEffect) so the gate
    // can consult it per target.
    if (option.effect === 'mass_fear') {
        // S316 — mass fear forces WIS saves: the act of forcing ends the veil.
        endPsychicVeil(playerStats.name, campaignName, 'target forced a creature to make a saving throw');
        return resolveMassFear({
    campaignName,
    casterName: playerStats.name,
    primaryTargetName: targetName,
    option,
    playerStats,
    characters,
});
    }

    if (option.effect === 'push') {
        return applyPushEffect({ action, auto, playerStats, campaignName, targetName, option });
    }

    // Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34 — #1064-fu1 follow-on):
    // the 2024 GENERAL condition-immunity rule (2024 PHB p.28) — a 2024 creature
    // immune to a condition AUTOMATICALLY SUCCEEDS on effects imposing it,
    // regardless of the source lane. This save lane's condition-imposing options
    // (authored `condition` field — Trip→Prone, Poison→Poisoned, Daze→Dazed,
    // Knock Out→Unconscious, Obscure→Blinded; 2024 Cunning Strike/Devious
    // Strikes) are gated BEFORE any write: all-or-nothing per #34(iv) — no
    // descriptor append, no save prompt, zero condition writes. The #1040/#1064
    // idiom verbatim: the oracle reads the target by name; the roster rides the
    // threaded `characters` (computedCharacters — NEVER the writer-less runtime
    // 'characters' bucket): the DISPATCHER face declares the 5th param
    // executeHandler already threads (automation/index.js:730, #1059 shape), and
    // the MODAL face rides #1064's AttackRiderModal prop (handleApply →
    // applyRiderOption). The mass_fear delegation above stays ahead of the gate —
    // its per-target frightened saves resolve inside massFearHandler (a separate
    // lane — which now carries its OWN #34(i) per-target frightened gate,
    // S8/#1100; the delegation forwards `characters` to it); the non-condition
    // options impose no condition, so a condition immunity never suppresses them.
    if (await isRiderConditionImmune(option, targetName, characters)) {
        return buildRiderConditionImmunityResult({ action, auto, playerStats, campaignName, targetName, option, saveOutcome });
    }

    // W-COND-OA #31 (owner ruling 2026-12-20): the Withdraw face (the no-OA
    // movement option — `effect: 'no_opportunity_attacks'` + `movement`, the
    // same predicate as the description lanes :335/:815/:833) is the MOVER'S
    // OWN Disengage-family protection: its te rides the USER as a self-target
    // row — the verified Disengage-family pattern (bonusActionChoiceHandler.
    // grantDisengage: the self te + the single until_start_of_next_turn expiry
    // clock + the Disengage-action EVENT, the 2024 Sentinel Guardian disjunct's
    // read path, common/disengageEvent.js). The pre-#31 lane wrote the no-OA
    // movement-denial te onto the ATTACK TARGET (buildRiderEffect → targetName
    // — the misdirected write), so the mover's own OA protection landed on the
    // wrong creature and the user-side protection was never written; the
    // target-side row is NOT written for this option (RAW: Withdraw protects
    // the USER's movement — it says nothing about the target, and the
    // mover-side key stamped on the target would fabricate protection the
    // target never earned).
    const isWithdrawFace = option.effect === 'no_opportunity_attacks' && option.movement;
    if (isWithdrawFace) {
        const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        await writeTargetEffectsBucket([
            ...storedEffects,
            { target: playerStats.name, source: option.name, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ], campaignName);
        addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
            { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: option.name, target: playerStats.name },
        ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
        // The disengager is the rider USER (the creature that moves without
        // provoking), not the attack's target.
        stampDisengageActionEvent({ creatureName: playerStats.name, sourceName: action.name, campaignName });
    } else {
        // Default: apply standard rider effect to the attack target.
        const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const newEffect = buildRiderEffect(action, targetName, playerStats, option, auto);
        const updatedEffects = [...storedEffects, newEffect];
        writeTargetEffectsBucket(updatedEffects, campaignName);
    }

    if (option.effect === 'speed_reduction') {
        logSpeedReduction(action, playerStats, campaignName, targetName, option);
    }

    if (option.saveType) {
        return handleRiderSave({ action, playerStats, campaignName, targetName, option, saveOutcome });
    }

    return riderNotice(action.name, auto, buildNoSaveDescription(action, playerStats, campaignName, targetName, option));
}


