import { onSpellSelected as onDivineInterventionSpellSelected } from '../../services/automation/handlers/class-cleric-paladin/divineInterventionHandler.js'
import { assertCanAct, bucketForAction } from '../../services/combat/assertCanAct.js'
import { chargeSlot } from '../../services/combat/chargeEconomy.js'

// L5-002: automation descriptors that resolve into an immediate roll and
// therefore charge their economy slot (modal results defer — plan §7.2).
const AUTOMATION_CHARGEABLE_RESULTS = new Set(['roll', 'attack_roll'])
import { confirmTelepathicSpeech } from '../../services/automation/handlers/buffs/buffHandler.js'
import { executeSpellCast } from '../../services/rules/spells/spellCastService.js'
import { getCombatContext, getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js'
import { markOncePerTurn } from '../../services/automation/common/oncePerTurn.js'
import { getCurrentCombatRound } from '../../services/encounters/combatData.js'
import { getClassFeatures } from '../../services/character/classFeatures.js'
import { grantFleetStep } from '../../services/rules/features/fleetStepService.js'
import { foldConditionAttackMode } from '../../services/automation/contextBuilder-sync.js'

const MONK_KI_FEATURES = ['Flurry of Blows', 'Patient Defense', 'Step of the Wind', 'Heightened Flurry of Blows', 'Heightened Patient Defense', 'Heightened Step of the Wind', 'Hand of Healing', 'Stunning Strike'];

// Class A #1168 (S68 — the chooser-menu fabrication tail, the #1125[d]/#1131-face-1
// family, dispatch-lane shape): the validated chooser-menu thread (null =
// corrupt/missing — the dispatch threads honest absence, never a fabricated menu;
// the #1125/#1131/#1153 validator shape VERBATIM). Census at current bytes: every
// feeding row (Fiendish Resilience + Elemental Affinity, both editions; Elemental
// Adept 2024) authors damageTypes, and the producer handlers validate the row
// before returning a modal payload — so a dispatch payload without a usable face
// is CORRUPT-ONLY (a malformed dispatch): loud + zero writes either way.
function resolveChooserDamageTypesMenu(damageTypes) {
    if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
    return damageTypes.every(t => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

// Target-validity leg of gateStunningStrike (hoisted for the complexity ceiling):
// the armed target can go stale between the qualifying hit and this click (GM
// empties the dropdown) or be self-armed. Refuses with the SAME resolution
// (getTargetFromAttacker on the combat context) and byte-identical wording as
// saveOnlyHandler's own no_target/cannot_target_self refusal — but in the GATE,
// BEFORE spendMonkFocusPoint burns the Focus Point + once-per-turn latch
// (zero-spend refusal, §5). Returns true when a refusal was issued.
async function refuseStaleStunningStrikeTarget({ action, playerStats, playerName, combat, campaignName, setPopupHtml, addEntry }) {
    const armedTargetName = getTargetFromAttacker(combat, playerName)?.name || null;
    if (armedTargetName && armedTargetName !== playerStats.name) return false;
    const isSelf = armedTargetName !== null;
    await refuseTriggerGate({ action, playerStats, campaignName, setPopupHtml, addEntry,
        message: isSelf
            ? `You can't target yourself with ${action.name} — it requires another creature.`
            : `No target selected — ${action.name} requires another creature. Select a target in combat first.`,
        reasonToken: isSelf ? 'cannot_target_self' : 'no_target' });
    return true;
}

async function gateStunningStrike({ action, auto, playerStats, playerName, campaignName, getRuntimeValue, addEntry, setPopupHtml }) {
    if (!(action.name === 'Stunning Strike' && auto?.trigger === 'monk_weapon_or_unarmed_hit')) {
        return { armed: false, round: 1, blocked: false };
    }
    const lastAttack = getRuntimeValue('campaign', 'lastAttack', campaignName);
    const combat = await getCombatContext(campaignName);
    const stunningStrikeRound = combat?.round || 1;
    const denyStunningStrike = (reason) => {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${action.name} blocked — ${reason}`,
        }).catch((e) => { console.error("[useCharActionsAutomation:log-error]", e); });
        setPopupHtml(`<b>${action.name}</b><br/>${reason}`);
    };
    const used = getRuntimeValue(playerName, '_StunningStrike_usedRound', campaignName);
    if (used && stunningStrikeRound <= (used.round ?? stunningStrikeRound)) {
        denyStunningStrike('Once per turn — already used this turn.');
        return { armed: false, round: stunningStrikeRound, blocked: true };
    }
    if (!lastAttack || lastAttack.attackerName !== playerName) {
        denyStunningStrike('Last attack was not made by you.');
        return { armed: false, round: stunningStrikeRound, blocked: true };
    }
    if (lastAttack.weaponType !== 'melee' || lastAttack.isAutoMiss === true) {
        denyStunningStrike('Requires a melee weapon attack.');
        return { armed: false, round: stunningStrikeRound, blocked: true };
    }
    if (lastAttack.hit !== true) {
        denyStunningStrike('Last melee attack did not hit.');
        return { armed: false, round: stunningStrikeRound, blocked: true };
    }
    // Target-validity leg BEFORE the Focus pre-spend (see refuseStaleStunningStrikeTarget).
    if (await refuseStaleStunningStrikeTarget({ action, playerStats, playerName, combat, campaignName, setPopupHtml, addEntry })) {
        return { armed: false, round: stunningStrikeRound, blocked: true };
    }
    return { armed: true, round: stunningStrikeRound, blocked: false };
}

// CLA-159: 'Hand of Healing' removed — the FP-free Hand of Healing exemption is
// only for HoH used AS PART of Flurry, which lives entirely in bonusAttacksHandler
// (CLA-144/CLA-158). The standalone sheet lane still always charges 1 Focus Point,
// but spends it at COMMIT inside healingHandler (HoH pre-spend-at-full-HP improve),
// never as a pre-spend here.
const FOCUS_COST_SKIP_FEATURES = ['Flurry of Blows', 'Heightened Flurry of Blows'];

function shouldSkipFocusPointCost(action, hasFlurryHealingHarm, cloakActive) {
    // Skip FP cost for Flurry of Blows / Heightened Flurry of Blows with Flurry of
    // Healing and Harm, or for Flurry of Blows when Cloak of Shadows (Shadow Flurry)
    // is active (CLA-166 skip list: flurry rows only).
    if (hasFlurryHealingHarm && FOCUS_COST_SKIP_FEATURES.includes(action.name)) return true;
    return cloakActive && FOCUS_COST_SKIP_FEATURES.includes(action.name);
}

function resolveCurrentFocusPoints(playerStats, campaignName, getRuntimeValue) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const maxFP = classLevel?.focus_points || getClassFeatures(playerStats)?.maxFocusPoints || 0;
    const storedFP = getRuntimeValue(playerStats.name, 'focusPoints', campaignName);
    return storedFP != null ? Number(storedFP) : (playerStats._trackedResources?.focusPoints?.current ?? maxFP);
}

async function markStunningStrikeUsed({ playerStats, playerName, campaignName, action, addEntry, getRuntimeValue }) {
    // W11(a) one-writer-per-key uniformity: the latch stamp rides the canonical
    // markOncePerTurn writer ({ round, activeCreature }) instead of a direct
    // object literal — byte-identical stamp, canonical writer.
    await markOncePerTurn(action.name, '_StunningStrike_usedRound', playerStats, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${action.name} — expended 1 ${playerStats.rules === '2024' ? 'Focus Point' : 'ki point'} to attempt to stun ${getRuntimeValue('campaign', 'lastAttack', campaignName)?.targetName || 'target'}.`,
    }).catch((e) => { console.error("[useCharActionsAutomation:log-error]", e); });
}

async function spendMonkFocusPoint({ action, auto, playerStats, playerName, campaignName, cloakActive, hasFlurryHealingHarm, stunningStrikeArmed, getRuntimeValue, setRuntimeValue, setPopupHtml, addEntry }) {
    // Spend 1 focus point for monk Ki features before dispatching
    // Skip pre-spend for 2024 patient_defense: patientDefenseHandler is the sole FP
    // writer (focus mode spends 1 FP, plain Disengage spends none) — pre-spending here
    // double-charged and blocked the plain-Disengage fallback (CLA-247)
    // Skip pre-spend for step_of_the_wind too: stepOfTheWindHandler is the sole FP
    // writer for both rulesets (gates FP>=1, spends once, writes the Disengage te) —
    // pre-spending here double-charged 2 FP per click (CLA-333)
    if (!(MONK_KI_FEATURES.includes(action.name) && auto?.type !== 'patient_defense' && auto?.type !== 'step_of_the_wind')) {
        return true;
    }
    if (shouldSkipFocusPointCost(action, hasFlurryHealingHarm, cloakActive)) return true;
    const currentFP = resolveCurrentFocusPoints(playerStats, campaignName, getRuntimeValue);
    // Validate-first guard (fixpass#480 twin family — CLASS C extension of the
    // healingHandler gateMonkHealCommit spend-chokepoint finiteness idiom,
    // mirrored at THIS lane's own spend writer): spendMonkFocusPoint is the
    // pre-spend FP writer for every monk ki feature except Hand of Healing
    // (which returns below before the spend — the guarded healingHandler
    // commit gate is that lane's sole FP writer). A corrupt focus face
    // reaches here non-finite — the stored bucket via Number() (NaN) or a
    // corrupt-TRUTHY class/disk face through resolveCurrentFocusPoints' `||`
    // ladder — and `currentFP <= 0` is FALSE for both (NaN/'abc'
    // comparisons), so the gate would PASS and the spend below would write
    // NaN−1 into the runtime store. Refuse loudly naming the defect, ZERO
    // spend, no dispatch — a corrupt store is NOT the exhaustion face
    // (family law PP143), so no refusal-log row. Finiteness, not typeof.
    if (!Number.isFinite(currentFP)) {
        console.error('[useCharActionsAutomation] Refusing monk-feature focus pre-spend — resolved focusPoints is not a finite number:', playerStats.name, currentFP);
        setPopupHtml(`<b>${action.name}</b><br/>${action.name} could not be used — its ${playerStats.rules === '2024' ? 'focus' : 'ki'} counter is invalid. Nothing was spent.`);
        return false;
    }
    if (currentFP <= 0) {
        // CLA-159: refusal must be logged with zero spend (§5 refusal convention)
        await refuseTriggerGate({ action, playerStats, campaignName, setPopupHtml, addEntry,
            message: `No ${playerStats.rules === '2024' ? 'Focus Points' : 'ki points'} remaining.`,
            reasonToken: 'no_focus_points' });
        return false;
    }
    // HoH pre-spend-at-full-HP improve (owner decision: REFUSE PRE-SPEND): 'Hand of
    // Healing' no longer pre-spends here. Its target is only known when the CLA-163
    // picker commits — one click AFTER this seam — so the pre-spend burned 1 Focus
    // on targets the commit-time resolveLiveTargetHp capacity gate then had to
    // refuse at zero heal. healingHandler.performMonkHeal is the SOLE Focus writer
    // for this lane now (Hand of Ultimate Mercy precedent — absent from
    // MONK_KI_FEATURES for the same reason). This seam keeps only the exhausted-
    // pool refusal above (CLA-159, §5 zero-spend refusal on click).
    if (action.name === 'Hand of Healing') return true;
    await setRuntimeValue(playerStats.name, 'focusPoints', currentFP - 1, campaignName);
    window.dispatchEvent(new CustomEvent('focus-points-updated'));
    if (stunningStrikeArmed) {
        await markStunningStrikeUsed({ playerStats, playerName, campaignName, action, addEntry, getRuntimeValue });
    }
    return true;
}

function gateFeatureOptionChoice({ auto, action, playerStats, campaignName, getRuntimeValue, setModalState }) {
    // If feature has options that need choosing (e.g. Blessed Strikes), present choice
    if (auto?.type === 'damage_bonus' && auto?.options?.length > 0) {
        const optionKey = `_${action.name.replace(/\s+/g, '_')}_option`;
        const chosenOption = getRuntimeValue(playerStats.name, optionKey, campaignName);
        if (!chosenOption) {
            setModalState({ featureChoice: { action, options: auto.options, optionKey } });
            return true;
        }
    }
    // Defensive Tactics: present choice between Escape the Horde and Multiattack Defense
    if (auto?.type === 'defensive_tactics') {
        const optionKey = `_${action.name.replace(/\s+/g, '_')}_choice`;
        const chosenOption = getRuntimeValue(playerStats.name, optionKey, campaignName);
        if (!chosenOption) {
            setModalState({ featureChoice: { action, options: ['Escape the Horde', 'Multiattack Defense'], optionKey } });
            return true;
        }
    }
    return false;
}

// Refusal convention (playbook §5): popup + automation <feature>_refused log
// with a reason token, zero spend (CLA-399).
async function refuseTriggerGate({ action, playerStats, campaignName, setPopupHtml, addEntry, message, reasonToken }) {
    setPopupHtml(`<b>${action.name}</b><br/>${message}`);
    const refusalSlug = String(action.name || 'action').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'action';
    await addEntry(campaignName, {
        type: 'automation',
        characterName: playerStats.name,
        automationType: `${refusalSlug}_refused`,
        name: action.name,
        description: `${action.name} refused — ${reasonToken}: ${message}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[useCharActionsAutomation:log-error]', e); });
}

// Check trigger conditions for gated actions
async function gateTriggerRequirement({ auto, action, playerStats, campaignName, getRuntimeValue, setRuntimeValue, setPopupHtml, addEntry }) {
    if (auto?.trigger === 'after_casting_action_spell') {
        const lastCast = getRuntimeValue(playerStats.name, 'lastActionSpellCast', campaignName);
        if (!lastCast) {
            await refuseTriggerGate({ action, playerStats, campaignName, setPopupHtml, addEntry,
                message: 'You must cast a spell with a casting time of an action first.',
                reasonToken: 'no_action_spell_cast' });
            return false;
        }
        await setRuntimeValue(playerStats.name, 'lastActionSpellCast', 0, campaignName);
    }
    // CLA-143: after_attack_action triggers (Monk Flurry of Blows / Heightened
    // Flurry of Blows / Patient Defense / Step of the Wind) were unenforced —
    // they fired with no prior Attack action and burned Focus. Round-keyed latch
    // `_attackActionTakenRound` is armed by the Attack-action row lane
    // (useCharActionsAttackHandlers.js, CLA-274 pattern); re-arms at round wrap,
    // consumed zero times so one Attack action arms every FP option (RAW 2024).
    if (auto?.trigger === 'after_attack_action') {
        const currentRound = getCurrentCombatRound(campaignName);
        // B5-1 single-shape read (2026-12-20): the CLA-143 arm marker is the
        // canonical { round, activeCreature } record (the useCharActionsAttackHandlers
        // writer stamps it); the null leg = 0 (never armed, finite by contract). A
        // corrupt face resolves NON-FINITE — the OLD `Number(... ?? 0)` read already
        // failed CLOSED here (`NaN !== round` → refuse), but SILENTLY. FAIL CLOSED +
        // loud: console.error naming the defect; the comparison is unchanged.
        const armedLatch = getRuntimeValue(playerStats.name, '_attackActionTakenRound', campaignName);
        const armedRound = Number(armedLatch == null ? 0 : armedLatch.round);
        if (!Number.isFinite(armedRound)) {
            console.error('[useCharActionsAutomation] after_attack_action gate — stored _attackActionTakenRound is not a finite number:', playerStats.name);
        }
        if (armedRound !== currentRound) {
            await refuseTriggerGate({ action, playerStats, campaignName, setPopupHtml, addEntry,
                message: 'You must take the Attack action first.',
                reasonToken: 'no_attack_action_taken' });
            return false;
        }
    }
    return true;
}

function dispatchRollResult(payload, rollDamage) {
    if (payload.rollType !== 'damage') return;
    rollDamage(
        { name: payload.name, formula: payload.formula, total: payload.total, rolls: payload.rolls, modifier: payload.modifier, context: payload.contextConfig || {} }
    );
}

function dispatchAttackRollResult(payload, rollAttack, conditionAttackMode) {
    const { attack, targetName } = payload;
    // No-fallback law (charter Class A — the #1045/#1098 attack-lane family,
    // the dispatch-seam twin): every handler emitting an attack_roll payload
    // derives its attack from sheet attack rows (equipment.json census
    // 2026-12-22: every weapon declares damage_type; unarmed rows stamp
    // 'Bludgeoning') or guards its own row (bonusActionAttackHandler #1045),
    // so a typeless payload attack is corrupt-only. The retired
    // `|| 'Slashing'` tail fabricated a type into the roll options (campaign
    // lastAttack stamp + damage resolution + log/popup). Refuse LOUDLY before
    // the roll — zero fabricated writes.
    if (typeof attack?.damageType !== 'string' || attack.damageType.trim() === '') {
        console.error('[useCharActionsAutomation] Refusing attack_roll dispatch — the payload attack carries no damageType (never fabricate):', attack?.name ?? '(no attack)');
        return;
    }
    const autoDamageFormula = attack?.autoDamageFormula || null;
    const autoDamageName = attack?.autoDamageName || attack?.name;
    const damageType = attack.damageType;
    // W-COND-OA #30 sibling (owner ruling 2026-12-20 — #884's CharReactions
    // OA-roll fold): the attacker-own-condition face FOLDS here
    // (foldConditionAttackMode — a blinded attacker's automation attack rolls
    // at disadvantage, RAW: conditions apply to ALL attack rolls). The pre-fix
    // `forcedMode: undefined` pin skipped it.
    rollAttack(attack.name, attack.hitBonus, { targetName, forcedMode: foldConditionAttackMode(conditionAttackMode), isOpportunityAttack: false, autoDamageFormula, autoDamageName, damageType });
}

function finalizeAutomationOutcome(result, auto, addEntry, campaignName, onBuffsChange) {
    if (result.logEntries) {
        result.logEntries.forEach(entry => addEntry(campaignName, entry).catch((e) => { console.error("[useCharActionsAutomation:log-error]", e); }));
    }
    if (result.type === 'popup' && (auto?.type === 'temp_buff' || auto?.type === 'combat_stance')) {
        if (onBuffsChange) onBuffsChange();
    }
}

function applyCastTriggerResult(tr, spell, setModalState, setPopupHtml) {
    if (tr.type === 'modal') {
        if (tr.modalName === 'wildMagicSurge') {
            setModalState({ wildMagicSurgeModal: tr.payload });
        }
    } else if (tr.type === 'popup') {
        const name = tr.payload?.name || spell.name || 'Automation';
        const description = tr.payload?.description || '';
        setPopupHtml({ type: 'automation_info', name, description });
    }
}

function buildCastHealPopup(healResult, spell) {
    const bonusHealDetail = healResult.bonusDetails?.length > 0
        ? healResult.bonusDetails.map(d => `${d.amount} ${d.name}`).join(', ')
        : '';
    const rawTotal = healResult.rawTotal ?? healResult.healAmount;
    return {
        type: 'heal',
        name: spell.name,
        formula: healResult.formula,
        rolls: healResult.rolls || [],
        total: rawTotal,
        targetName: healResult.targetName,
        finalHeal: healResult.healAmount,
        bonusHeal: healResult.bonusHeal || 0,
        bonusHealDetail,
        healingRerollOriginalRolls: healResult.healingRerollOriginalRolls || null,
        healingRerollDisplayRolls: healResult.healingRerollDisplayRolls || null,
    };
}

function dispatchAutomationResult(result, { modalMap, setPopupHtml, rollDamage, rollAttack, onBuffsChange, conditionAttackMode }) {
    switch (result.type) {
        case 'popup':
            setPopupHtml(result.payload);
            break;
        case 'modal': {
            const handler = modalMap[result.modalName];
            if (handler) {
                handler(result.payload);
            }
            break;
        }
        case 'roll':
            dispatchRollResult(result.payload, rollDamage);
            break;
        case 'attack_roll':
            dispatchAttackRollResult(result.payload, rollAttack, conditionAttackMode);
            break;
        case 'notify_buffs_changed':
            if (onBuffsChange) onBuffsChange();
            break;
    }
}

export default function useCharActionsAutomation({
    cannotAct,
    playerStats,
    campaignName,
    mapName,
    characters,
    conditionAttackMode,
    getRuntimeValue,
    setRuntimeValue,
    setPopupHtml,
    setModalState,
    modalState,
    rollDamage,
    rollAttack,
    executeHandler,
    addEntry,
    onBuffsChange,
}) {
    async function handleAutomationAction(action) {
        const HAS_FLURRY_HEALING_HARM = playerStats.specialActions?.some(f => f.name === "Flurry of Healing and Harm");

        const simpleModal = (stateKey) => (payload) => setModalState({ [stateKey]: payload });

        const modalMap = {
            healingPool: simpleModal('healingPoolModal'),
            handOfHealing: simpleModal('handOfHealingModal'),
            // In-sheet corpse chooser (backlog 2026-11-14 NP): the payload
            // carries the bucket-0 candidate roster + the confirmResurrect
            // commit closure from handOfUltimateMercyHandler; this opener
            // threads the host-side wiring (telepathicSpeech precedent) —
            // a resolved commit closes the chooser and surfaces the success
            // automation_info popup, a dismiss/Cancel closes zero-spend.
            handOfUltimateMercy: (payload) => setModalState({ handOfUltimateMercyModal: {
                ...payload,
                onResolved: (popupPayload) => {
                    setModalState({ handOfUltimateMercyModal: null });
                    if (popupPayload) setPopupHtml(popupPayload);
                },
                onClose: () => {
                    setModalState({ handOfUltimateMercyModal: null });
                },
            }}),
            fontOfMagic: () => setModalState({ fontOfMagicModal: true }),
            resourcePool: simpleModal('resourcePoolModal'),
            wildCompanion: simpleModal('wildCompanionModal'),
            setCondition: simpleModal('setConditionModal'),
            blindnessDeafness: simpleModal('blindnessDeafnessModal'),
            eyebiteEffect: simpleModal('eyebiteEffectModal'),
            // THEME 3 (owner ruling 2026-12-21 — Symbol build): the
            // automation-lane twin of the cast lane's symbolGlyph routing.
            symbolGlyph: simpleModal('symbolGlyphModal'),
            attackRider: simpleModal('attackRiderModal'),
            openHandTechnique: simpleModal('openHandTechniqueModal'),
            shieldBash: simpleModal('shieldBashModal'),
            quiveringPalm: simpleModal('quiveringPalmModal'),
            combatStance: simpleModal('combatStanceModal'),
            teleport: simpleModal('teleportModal'),
            healingIllusion: simpleModal('healingIllusionModal'),
            invokeDuplicity: simpleModal('invokeDuplicityModal'),
            saveAttackHeal: simpleModal('saveAttackHealModal'),
            saveAttackAoe: simpleModal('saveAttackAoeModal'),
            // CLA-384: warpingImplosion chooser was unregistered — modal result silently dropped
            warpingImplosion: simpleModal('warpingImplosionModal'),
            aoeCondition: simpleModal('aoeConditionModal'),
            // B2 (fixpass#1133 — EA fu1 row-economy re-route): the
            // 'elementalAttunement' entry DIED with the move — the EA row is
            // a start-of-turn activation hosted by CharSpecialActions now
            // (its modal dispatches through that lane's MODAL_DISPATCH), so
            // this CharActions-tree lane never routes it. No compat branch.
            elementalBurst: simpleModal('elementalBurstModal'),
            divineSpark: simpleModal('divineSparkModal'),
            divineIntervention: (payload) => setModalState({ divineInterventionAction: action, divineInterventionModal: payload }),
            moonlightStepResource: simpleModal('moonlightStepResourceModal'),
            moonlightStepFallback: simpleModal('moonlightStepFallbackModal'),
            starryFormConstellation: simpleModal('starryFormConstellationModal'),
            twinklingConstellation: simpleModal('twinklingConstellationModal'),
            arcaneCharge: simpleModal('arcaneChargeModal'),
            // CLA-379: warBondSummon chooser was unregistered — modal result silently dropped
            warBondSummon: simpleModal('warBondSummonModal'),
            warMagicCantrip: simpleModal('warMagicCantripModal'),
            warMagicSpell: simpleModal('warMagicSpellModal'),
            sacredWeaponDamageType: simpleModal('sacredWeaponModal'),
            primalCompanionBonusActionCommand: simpleModal('primalCompanionBonusActionModal'),
            primalCompanionSummon: simpleModal('primalCompanionSummonModal'),
            mistyWanderer: simpleModal('mistyWandererModal'),
            feyReinforcements: simpleModal('feyReinforcementsModal'),
            stepsOfTheFeyTaunt: simpleModal('stepsOfTheFeyTauntModal'),
            telekineticMovement: simpleModal('telekineticMovementModal'),
            bonusActionChoice: simpleModal('bonusActionChoiceModal'),
            stealthAttack: simpleModal('stealthAttackModal'),
            revelationInFlesh: simpleModal('revelationInFleshModal'),
            bastionOfLaw: simpleModal('bastionOfLawModal'),
            elementalAffinity: (payload) => {
                const affAction = payload?.action;
                // Class A #1168 (S68): the validated menu thread — a corrupt
                // payload refuses to fabricate the five-type menu (loud + honest
                // absence in state; zero writes).
                const affTypes = resolveChooserDamageTypesMenu(payload?.damageTypes);
                if (!affTypes) {
                    console.error('[useCharActionsAutomation] elementalAffinity modal dispatch carries no usable damageTypes — threading honest absence (zero writes, never fabricate a chooser menu):', payload);
                }
                setModalState({ elementalAffinityModal: { action: affAction, playerStats, campaignName, damageTypes: affTypes, existingType: payload?.existingType } });
            },
            fiendishResilience: (payload) => {
                const frAction = payload?.action;
                // Class A #1168 (S68): the validated menu thread — a corrupt
                // payload refuses to fabricate the twelve-type menu (loud +
                // honest absence in state; zero writes).
                const frTypes = resolveChooserDamageTypesMenu(payload?.damageTypes);
                if (!frTypes) {
                    console.error('[useCharActionsAutomation] fiendishResilience modal dispatch carries no usable damageTypes — threading honest absence (zero writes, never fabricate a chooser menu):', payload);
                }
                setModalState({ fiendishResilienceModal: { action: frAction, playerStats, campaignName, damageTypes: frTypes, existingType: payload?.existingType } });
            },
            dragonCompanion: simpleModal('dragonCompanionModal'),
            wildMagicSurge: simpleModal('wildMagicSurgeModal'),
            weaponMasteryChoice: simpleModal('weaponMasteryChoiceModal'),
            weaponKindMastery: simpleModal('weaponKindMasteryModal'),
            bendFateChoice: simpleModal('bendFateModal'),
            thirdEye: simpleModal('thirdEyeModal'),
            soulstitchSpells: simpleModal('soulstitchSpellsModal'),
            illusoryReality: simpleModal('illusoryRealityModal'),
            celestialRevelation: simpleModal('celestialRevelationModal'),
            celestialResilienceModal: (payload) => setModalState({ celestialResilienceModal: { ...payload, playerStats, campaignName } }),
            elfishLineage: simpleModal('elfishLineageModal'),
            gnomishLineage: simpleModal('gnomishLineageModal'),
            fiendishLegacy: simpleModal('fiendishLegacyModal'),
            breathWeaponShape: (payload) => setModalState({ breathWeaponShapeModal: { action: payload.action, playerStats, campaignName, options: payload.options } }),
            hypnoticPatternShake: (payload) => setModalState({ hypnoticPatternShakeModal: payload }),
            // Q5-C sleep-shake door (owner ruling 2026-11-29): the 'sleep_shake'
            // handle() chooser — was silently dropped here pre-wire-up (suite
            // headers #1957-#1959). Mirror of the hypnoticPatternShake route above.
            sleepShake: simpleModal('sleepShakeModal'),
            combatSuperiority: simpleModal('combatSuperiorityModal'),
            sweepingAttackTarget: simpleModal('sweepingAttackTargetModal'),
            baitAndSwitchChoice: simpleModal('baitAndSwitchChoiceModal'),
            // MN-016: Rally bonus-action row returned {type:'modal', modalName:'rallyChoice'}
            // with no map entry — die was spent and the picker silently dropped.
            rallyChoice: simpleModal('rallyChoiceModal'),
            bulwarkOfForceTarget: simpleModal('bulwarkOfForceModal'),
            zealousPresenceTarget: simpleModal('zealousPresenceModal'),
            clockworkCavalcade: simpleModal('clockworkCavalcadeModal'),
            naturesSanctuaryCreatures: simpleModal('naturesSanctuaryCreaturesModal'),
            coronaEnemySelection: simpleModal('coronaEnemySelectionModal'),
            radianceOfDawn: simpleModal('radianceOfDawnModal'),
            mantleOfInspirationTarget: simpleModal('mantleOfInspirationTarget'),
            vitalityOfTheTreeTarget: simpleModal('vitalityOfTheTreeTarget'),
            tricksterBlessing: simpleModal('tricksterBlessingModal'),
            bardicInspirationTarget: simpleModal('bardicInspirationTargetModal'),
            inspiringMovementAlly: simpleModal('inspiringMovementAllyModal'),
            arcaneWardRestore: simpleModal('arcaneWardRestoreModal'),
            oceanicGiftTarget: simpleModal('oceanicGiftTargetModal'),
            psychicWhispersTarget: simpleModal('psychicWhispersModal'),
            telepathicSpeech: (payload) => {
                const { action: speechAction, creatureTargets } = payload;
                setModalState({ secondaryTargetModal: {
                    title: speechAction.name || 'Telepathic Speech',
                    icon: 'fa-brain',
                    targets: creatureTargets,
                    confirmLabel: 'Establish Link',
                    confirmIcon: 'fa-brain',
                    description: 'Choose one creature within 30 feet to communicate with telepathically.',
                    featureDescription: `Range: ${Math.max(1, playerStats.abilities?.find(a => a.name === 'Charisma')?.bonus || 1)} mile(s) | Duration: ${playerStats.level} minute(s)`,
                    onTargetSelected: async (targetName) => {
                        setModalState({ secondaryTargetModal: null });
                        // CLA-053: the picker confirm was a zero-effect no-op —
                        // confirmTelepathicSpeech is the SOLE writer of
                        // awakenedMindTarget + the Awakened Mind activeBuff +
                        // the bond log. Chain it (pattern: useModalHandlers.js
                        // flurry onTargetSelected → executeFlurryWithHealing).
                        const confirmResult = await confirmTelepathicSpeech(speechAction, playerStats, campaignName, targetName);
                        if (confirmResult?.type === 'popup') {
                            setPopupHtml(confirmResult.payload);
                        }
                        if (onBuffsChange) onBuffsChange();
                    },
                    onSkip: () => {
                        setModalState({ secondaryTargetModal: null });
                    },
                }});
            },
            flurryOfBlows: simpleModal('flurryOfBlowsModal'),
            elementalEpitome: simpleModal('epitomeModal'),
            destructiveStride: simpleModal('destructiveStrideModal'),
            destructiveStrideTarget: simpleModal('destructiveStrideTargetModal'),
            animateDead: simpleModal('animateDeadModal'),
            createUndead: simpleModal('createUndeadModal'),
            summonSpirit: simpleModal('summonSpiritModal'),
        };

        // L5-001: enforcement gate (no-op while enforcement.mode === 'off').
        // Bonus-action rows charge the bonusAction bucket; everything else the
        // action slot (multi-attack still consumes ONE action — plan §7.2).
        const gate = assertCanAct({
            campaignName,
            creatureName: playerStats.name,
            bucket: bucketForAction(action),
            cannotAct,
            setPopupHtml,
            source: 'useCharActionsAutomation',
        });
        if (!gate.allowed) return;

        const playerName = playerStats.name;
        const activeBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
        const cloakActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.effect === 'cloak_of_shadows');

        const auto = action.automation;

        // CLA-342: Stunning Strike fires only when your own melee weapon/unarmed
        // attack HIT, once per turn — refuse before any Focus Point/ki is spent
        // (mirrors the verified quiveringPalmHandler lastAttack hit gates).
        const ssGate = await gateStunningStrike({ action, auto, playerStats, playerName, campaignName, getRuntimeValue, addEntry, setPopupHtml });
        if (ssGate.blocked) return;
        const stunningStrikeArmed = ssGate.armed;

        if (gateFeatureOptionChoice({ auto, action, playerStats, campaignName, getRuntimeValue, setModalState })) return;

        // CLA-143: gate runs BEFORE the Focus pre-spend — an unmet trigger must
        // refuse with ZERO Focus burned (previously spend ran first and the
        // after_attack_action trigger had no enforcement at all).
        const triggerProceed = await gateTriggerRequirement({ auto, action, playerStats, campaignName, getRuntimeValue, setRuntimeValue, setPopupHtml, addEntry });
        if (!triggerProceed) return;

        const fpProceed = await spendMonkFocusPoint({ action, auto, playerStats, playerName, campaignName, cloakActive, hasFlurryHealingHarm: HAS_FLURRY_HEALING_HARM, stunningStrikeArmed, getRuntimeValue, setRuntimeValue, setPopupHtml, addEntry });
        if (!fpProceed) return;

        const result = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (!result) return;

        dispatchAutomationResult(result, { modalMap, setPopupHtml, rollDamage, rollAttack, onBuffsChange, conditionAttackMode });

        // L5-002: charge the economy slot when the descriptor rolls immediately
        // (no-op while enforcement off). 'modal' results defer to their modal's
        // confirm seam (plan §7.2): the deferred-charge chooser lanes stamp the
        // slot there — BonusActionChoiceModal (bonusAction) and, W9=B owner
        // ruling 2026-11-30, SleepShakeModal + HypnoticPatternShakeModal
        // (action, RAW action-to-shake-awake features). Cancel-then-nothing is
        // why the router never charges a modal result at press.
        if (AUTOMATION_CHARGEABLE_RESULTS.has(result.type)) {
            chargeSlot({ creatureName: playerStats.name, bucket: bucketForAction(action), campaignName });
        }

        finalizeAutomationOutcome(result, auto, addEntry, campaignName, onBuffsChange);

        // CLA-405: a resolved Bonus Action feature row (any casting_time
        // "1 bonus action" / action 'bonus_action' row that is NOT Step of the
        // Wind) arms the Fleet Step Step-of-the-Wind grant for the rest of the
        // turn — SP-128 flag-lane shape, refusals above never reach this line
        // so a refused BA burns no grant.
        if (auto?.casting_time === '1 bonus action' || auto?.action === 'bonus_action') {
            grantFleetStep(playerStats, campaignName, action.name, auto)
                .catch((e) => { console.error('[useCharActionsAutomation:fleet-step]', e); });
        }
    }

    async function handleDivineInterventionCast(selectedSpell) {
        setModalState({ divineInterventionModal: null, divineInterventionAction: null });
        const action = getRuntimeValue('charActions', 'divineInterventionAction', campaignName) || modalState?.divineInterventionAction;
        if (!action) return;

        const result = await onDivineInterventionSpellSelected(action, playerStats, campaignName, selectedSpell);
        if (!result) return;

        if (result.type === 'spell_selected') {
            const spell = result.spell;
            const getTargetInfoFn = async () => {
                const cs = await getCombatContext(campaignName);
                return cs ? getTargetFromAttacker(cs, playerStats.name) : null;
            };
            executeSpellCast(spell, {}, {
                rollAttack,
                rollDamage,
                playerStats,
                getTargetInfo: getTargetInfoFn,
                campaignName,
                mapName,
                characters,
            }).then((healResult) => {
                if (healResult?.triggerResult) {
                    applyCastTriggerResult(healResult.triggerResult, spell, setModalState, setPopupHtml);
                }
                if (healResult && healResult.healAmount > 0) {
                    setPopupHtml(buildCastHealPopup(healResult, spell));
                }
            }).catch((e) => { console.error('[CharActions] executeSpellCast error:', e); });

            setPopupHtml({
                type: 'automation_info',
                name: result.name,
                description: `Divine Intervention cast ${spell.name}. Divine Intervention recharges ${result.rechargeMessage}`,
            });
        }
    }

    return {
        handleAutomationAction,
        handleDivineInterventionCast,
    };
}
