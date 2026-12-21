import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';

import { findPactSlotLevel, hasPactSlotAvailable } from './pactMagicUtils.js';

const USES_KEY = 'hurlThroughHellUses';
const TURN_USED_KEY = 'hurlThroughHellTurnUsed';

function hurlPopup(featureName, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            description,
            automation: auto,
        },
    };
}

// Attack-trigger gates: once-per-turn latch, lastAttack ownership/roll/hit,
// and target selection. Returns a refusal popup, or { targetName } to proceed.
async function gateHurlTrigger(playerName, campaignName, featureName, auto) {
    // CLA-175: round-keyed once-per-turn latch (CLA-109/CLA-273 pattern) —
    // B5-1 single-shape read (2026-12-20): the stamp is the canonical
    // { round, activeCreature } record; compares stored.round against the
    // current round so the latch self-re-arms each round instead of treating
    // any sentinel as "used". The null leg (never stamped) resolves to a
    // provably finite 0 — never a corruption face.
    const storedLatch = getRuntimeValue(playerName, TURN_USED_KEY, campaignName);
    const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Validate-first guard (B5-1 — fleet NaN-gate idiom, attackRollBonuses
    // readLatchRound #849 Batch D): a corrupt stored face resolves to a
    // non-finite round and the old `Number(turnUsed) === round` FAILED OPEN —
    // the feature re-fired on a corrupt latch. FAIL CLOSED: loud console.error +
    // a DEFECT-NAMING popup (the file's corrupt-uses idiom — a corrupt store is
    // NOT an "already used this turn" face, so the used-claim is never
    // fabricated), ZERO writes, no W13=A row.
    if (!Number.isFinite(latchRound)) {
        console.error('[hurlThroughHellHandler] Refusing Hurl Through Hell trigger — stored round latch is not a finite number:', playerName, TURN_USED_KEY);
        return hurlPopup(featureName, auto, `${featureName} could not be used — its stored round latch is invalid. Nothing was spent.`);
    }
    if (latchRound === getCurrentCombatRound(campaignName)) {
        // W13=A closure sweep (unlogged-refusal residue part (iii)): the round-keyed
        // once-per-turn latch denial was popup-only (this file had no refusal log at
        // all) — log the '<feature>_refused' row before the popup (fleet turn-latch
        // token 'already_used_this_turn', PP18 E-face precedent; dreadAmbushHandler's
        // in-file logged gate is the twin). Before the popup, nothing spent.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'already_used_this_turn', why: 'already used this turn (once per turn).' });
        return hurlPopup(featureName, auto, `${featureName}: Already used this turn. Once per turn.`);
    }

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);

    // W13=A (unlogged-refusal residue part iv-b): the lastAttack trigger gates
    // below were popup-only. Press-lane trace: the ONLY production entry is the
    // interactive row press (hurl_through_hell ∈ INTERACTIVE_HANDLER_TYPES,
    // automationService.js) → executeHandler → this gate; every denial popup is
    // the terminal player-facing surface (CharSpecialActions.handleAutomationClick
    // → setPopupHtml), NOTHING returned is discarded, and the uses decrement lives
    // downstream in HurlThroughHellModal — so each gate DENIES the press with
    // nothing spent = Face-D. Token provenance: no_recent_attack = the reaction-
    // family twin byte-exact (reactionDamageHandler:155); not_your_attack MINTED
    // (no fleet twin names the attacker-mismatch blocker — giantAncestry's
    // attackerRollGate attacker face is popup-only, reactionDamage's
    // not_target_of_last_attack is the target direction); not_an_attack MINTED
    // (rollType gate, no twin); attack_missed = the giantAncestry attackerHitRefusal
    // cross-shape twin (PP29 no_damage_dealt precedent); no_armed_target = the
    // registry twin (warMagicSpellHandler:473 / reactionDamageHandler:255 —
    // getTargetFromAttacker null = no armed target). The no-target face's
    // "effect noted for manual application" copy is ADVISORY remedy text, NOT a
    // success-with-note: the handler returns the popup instead of the modal, so
    // the effect NEVER applies here (save/incapacitation/uses-decrement are the
    // modal's) — the press is DENIED → Face-D (PP18: W13=A outranks copy framing).
    // Check lastAttack — triggers "when you hit with an attack roll"
    if (!lastAttack) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack found.' });
        return hurlPopup(featureName, auto, `${featureName}: Requires that you hit with an attack roll. No attack recorded.`);
    }
    if (lastAttack.attackerName !== playerName) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'not_your_attack', why: 'the last attack was not made by you.' });
        return hurlPopup(featureName, auto, `${featureName}: Requires that you hit with an attack roll. Last attack was not yours.`);
    }
    if (lastAttack.rollType !== 'attack') {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'not_an_attack', why: 'the last action was not an attack.' });
        return hurlPopup(featureName, auto, `${featureName}: Requires that you hit with an attack roll. Last action was not an attack.`);
    }
    if (lastAttack.hit !== true) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'attack_missed', why: 'the last attack missed.' });
        return hurlPopup(featureName, auto, `${featureName}: Requires that you hit with an attack roll. Last attack missed.`);
    }

    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerName) : null;
    const targetName = target?.name || null;

    if (!targetName) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_armed_target', why: 'no target selected.' });
        return hurlPopup(featureName, auto, `${featureName}: No target selected — effect noted for manual application.`);
    }

    return { targetName };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Hurl Through Hell';

    const gate = await gateHurlTrigger(playerName, campaignName, featureName, auto);
    if (gate.type === 'popup') return gate;
    const targetName = gate.targetName;

    // Build save DC
    const saveDc = buildSaveDc(auto, playerStats);
    const saveType = auto.saveType || 'CHA';

    // Resolve damage expression with scaling
    const damageExpression = auto.damageExpression || '8d10';
    const damageType = auto.damageType || 'Psychic';
    const dieRoll = rollExpression(damageExpression);
    // No-fallback law (B5-13 family / charter Class A — A13 roll-tail wave, the
    // A8 rollProtectiveFieldDie / rollPsionicDamage guards as template):
    // validate-first on the roll RESULT. The damage expression is authored data
    // ('8d10' canonically); a corrupt/unparseable expression makes rollExpression
    // return null, and the old `|| 0` tail FABRICATED a 0 damage total into the
    // modal payload — the confirm leg would then run the save + uses decrement
    // over a fabricated zero. A null/invalid roll is refused LOUDLY here (the
    // error names the expression + the roll face) with the defect-naming popup
    // idiom — before the uses gate, the modal, and every write (developer
    // guard: a corrupt roll is not a feature face, so no refusal-log row).
    // Nothing was spent (the decrement lives in HurlThroughHellModal — it never
    // opens).
    const damageTotal = dieRoll?.total;
    if (!Number.isFinite(damageTotal)) {
        console.error('[hurlThroughHell] damage roll returned no valid result — refusing to fabricate a roll value:', damageExpression, dieRoll);
        return hurlPopup(featureName, auto, `${featureName} could not be used — its damage roll could not be resolved. Nothing was spent.`);
    }

    // Check uses remaining
    const storedUses = getRuntimeValue(playerName, USES_KEY, campaignName);
    const currentUses = Number(storedUses ?? 0);
    const maxUses = auto.uses || 1;

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 (c) defense-in-depth —
    // census lane 2; fence-B reactionSaveHealHandler bare-before-use shape): a
    // corrupt stored bucket coerces to NaN; `NaN < maxUses` is FALSE and the
    // pact arm is FALSE too (hasPactSlotAvailable requires currentUses >=
    // maxUses — NaN fails it), so canUse refused with a FABRICATED
    // no_uses_remaining exhaustion row over a corrupt counter and the
    // corruption persisted unrepaired (the bounded face: a fabricated
    // exhaustion claim, never a NaN write — the modal's hasUse floor and the
    // fence-B readPactSlotSpend guard hold the write lane). The default leg is
    // the literal 0 — provably finite — so non-finite can ONLY be a corrupt
    // stored bucket: the BARE single-operand form applies. FAILS CLOSED: loud
    // console.error + defect-naming popup, ZERO writes, NO refusal-log row (a
    // corrupt store is NOT an exhaustion face). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error(`[hurlThroughHell] Refusing uses gate — stored ${USES_KEY} bucket is not a finite number:`, playerName, storedUses);
        return hurlPopup(featureName, auto, `${featureName} could not be used — its stored ${USES_KEY} counter is invalid. Nothing was spent.`);
    }

    // Find Pact Magic slot level (highest spell slot level the warlock has)
    const pactSlotLevel = findPactSlotLevel(playerStats);

    // Check Pact Magic slot availability if needed
    const pactSlotsAvailable = hasPactSlotAvailable({ playerStats, playerName, campaignName, auto, currentUses, maxUses, pactSlotLevel });

    // Check if we can use at all
    const canUse = currentUses < maxUses || (auto.pactMagicRecharge && pactSlotsAvailable);

    if (!canUse) {
        let reason = `${featureName}: No uses remaining. Recharges on a Long Rest.`;
        let refusalReason = 'no_uses_remaining';
        let refusalWhy = 'no uses remaining (recharges on a Long Rest).';
        if (auto.pactMagicRecharge) {
            reason = `${featureName}: No uses remaining. Recharges on a Long Rest, or expend a Pact Magic spell slot to use ${featureName}. No Pact Magic slots available.`;
            // W13=A (unlogged-refusal residue part iv-b): the uses-exhausted denial
            // was popup-only — the PP1/PP2 no_uses_remaining class. The pact-recharge
            // arm is the compound slot-restore shape: token 'no_uses_remaining_no_slots'
            // reuses the illusorySelfHandler:67 twin byte-exact (uses exhausted AND no
            // spell slot available to restore one — Pact Magic slots are spell slots in
            // this app's model), mirroring the saveAttackHandler:194 /
            // zealousPresenceHandler:53 compound-token precedent. Before the popup,
            // nothing spent (the decrement lives in HurlThroughHellModal).
            refusalReason = 'no_uses_remaining_no_slots';
            refusalWhy = `no uses remaining and no Pact Magic spell slot available to use ${featureName} (recharges on a Long Rest).`;
        }
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: refusalReason, why: refusalWhy });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                description: reason,
                automation: auto,
            },
        };
    }

    // Return modal for confirmation
    return {
        type: 'modal',
        modalName: 'hurlThroughHell',
        payload: {
            action,
            playerStats,
            campaignName,
            targetName,
            saveType,
            saveDc,
            damageType,
            damageExpression,
            damageTotal,
            dieRoll,
            currentUses,
            maxUses,
            pactSlotLevel,
            pactSlotsAvailable,
            pactMagicRecharge: !!auto.pactMagicRecharge,
        },
    };
}
