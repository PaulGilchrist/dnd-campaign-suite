import { toggleBuff, isBuffActive } from '../../services/automation/common/buffToggle.js'
import { armTricksterBlessingClock, refreshTricksterBlessingClock } from '../../services/automation/common/tricksterBlessingClock.js'
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js'
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../services/ui/logService.js'
import { executeSweepingAttack, executeBaitAndSwitchChoice, executeCommanderStrikeChoice, executeRallyChoice } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js'
// W10(a) spend-on-confirm gate (owner ruling 2026-12-19 BATCH 5, extended to
// the bait/sweeping picker faces by owner ruling 2026-12-20 B4-4): the
// rallyChoice/commanderStrikeChoice/baitAndSwitchChoice/sweepingAttackTarget
// confirm legs are the ONE spend leg — the open legs roll the die (the modal
// displays the face) and spend nothing.
// Direct import (not the barrel): the gate is a new export of the executor
// file; the barrel re-export layer stays untouched.
import { spendSuperiorityDieOnConfirm } from '../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js'
import { activateBulwarkOfForce } from '../../services/automation/handlers/class-sorcerer/bulwarkOfForceHandler.js'
import { confirmZealousPresence } from '../../services/automation/handlers/class-barbarian/zealousPresenceHandler.js'
import { confirmPsychicWhispers } from '../../services/automation/handlers/buffs/buffHandler.js'
import { confirmMassHeal } from '../../services/automation/handlers/healing/massHealHandler.js'
import { confirmClockworkCavalcadeHeal, confirmClockworkCavalcadeDispel, confirmClockworkCavalcadeRepair } from '../../services/automation/handlers/class-sorcerer/clockworkCavalcadeHandler.js'
import { confirmMassCureWounds } from '../../services/automation/handlers/healing/massCureWoundsHandler.js'
import { confirmPrayerOfHealing } from '../../services/automation/handlers/healing/prayerOfHealingHandler.js'
import { confirmPowerWordFortify } from '../../services/automation/handlers/buffs/powerWordFortifyHandler.js'
import { confirmMassHealingWord } from '../../services/automation/handlers/healing/massHealingWordHandler.js'
import { activateNaturesSanctuary, moveNaturesSanctuary } from '../../services/automation/handlers/class-ranger/naturesSanctuaryHandler.js'
import { activateCoronaOfLight } from '../../services/automation/handlers/class-cleric-paladin/coronaOfLightHandler.js'
import { confirmRadianceOfDawn } from '../../services/automation/handlers/class-cleric-paladin/radianceOfDawnHandler.js'
import { confirmMantleOfInspiration, confirmVitalityOfTheTree } from '../../services/automation/handlers/buffs/tempHpBuffHandler.js'
import { confirmCelestialResilience, skipCelestialResilience } from '../../services/automation/handlers/class-warlock/celestialResilienceHandler.js'
import { confirmOceanicGift } from '../../services/automation/handlers/class-druid/oceanicGiftHandler.js'
import { applyBardicInspiration } from '../../services/automation/handlers/class-bard/bardicInspirationHandler.js'
import { applyInspiringMovement } from '../../services/automation/handlers/reactions/reactionBonusHandler.js'

// Host-lane in-flight latches (fixpass#520 M5 — the openHandFromFlurryInFlight
// carrier idiom, useModalHandlers.js:11-33: this hook is invoked as a PLAIN
// function in its test files (useRef throws outside a render), so the carrier
// cannot be a ref; the lane's state object IS the per-lane-instance key — a
// re-render during the await still reads the SAME object, advancing builds a
// fresh one, free by construction. Entries are deleted on settle (each
// handler's finally), so the sets never accumulate and a throw leaves the lane
// retryable, never wedged (#510-#512 honest-unlatch law). Both lanes dispatch
// from OUTSIDE the central picker's guard:
//  - Repair: InlineChoiceModals.jsx:223 (off-limits domain) mounts a plain
//    inline confirm whose Repair button calls this handler directly — a same-
//    tick double-press re-entered confirmClockworkCavalcadeRepair's consumeUse,
//    whose uses<=0 branch restores the use by spending Sorcery Points (a real
//    double-pay window, the A4 MagicMissile class #518 fixed host-side).
//  - Skip: the picker's Skip/Escape lane is intentionally NOT picker-latched
//    (the zero-write-dismiss law, CreatureSelectionModal) — and this is the
//    family's ONLY logging skip handler (every sibling picker skip is a pure
//    unmount), so a same-tick double-skip duplicated the "skipped granting"
//    audit row.
const clockworkRepairInFlight = new WeakSet()
const celestialSkipInFlight = new WeakSet()

// Owner ruling 6.6(2) (#931 residual, 2026-12-21) — the Trickster Blessing
// confirm-leg copy matrix (pure — the lane's disclosure faces in ONE place):
// GRANT ("activated"), RE-GRANT with the duration REFRESHED (ruling 6.6(2) —
// the ONE live clock's anchor reset to this round), and RE-GRANT with
// nothing to refresh (the 2024 'long_rest' row arms NO clock — the long-rest
// wipe is its ender — so the row simply persists). Every automation logs:
// `log` is the audit row, `popup` the player-facing disclosure.
function tricksterBlessingConfirmCopy({ alreadyBlessed, refreshed, featureName, resolvedTarget, casterName, durationText }) {
    const who = resolvedTarget === casterName ? 'yourself' : resolvedTarget;
    if (!alreadyBlessed) {
        return {
            log: `Blessing granted to ${resolvedTarget} with advantage on Stealth checks.`,
            popup: `${featureName} activated on ${who} (${durationText || '1 hour'})`,
        };
    }
    return {
        log: refreshed
            ? `Blessing re-granted to ${resolvedTarget} with advantage on Stealth checks — duration refreshed.`
            : `Blessing re-granted to ${resolvedTarget} with advantage on Stealth checks.`,
        popup: refreshed
            ? `${featureName} re-granted to ${who} — duration refreshed.`
            : `${featureName} re-granted to ${who} — already active; the blessing persists.`,
    };
}

export default function useCharActionsModalHandlers({
    setPopupHtml,
    setModalState,
    modalState,
    mergedModalState,
}) {
    async function handleSweepingAttackConfirm(targetName, modalData) {
        if (!targetName || !modalData) return;
        // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-20 B4-4 — the BATCH 5
        // shape extended to the residual picker siblings): the open leg rolled
        // the die (the modal displays the face) but spent NOTHING; this confirm
        // is the ONE spend leg. The rolled face transports via modalData.dieValue
        // (the pendingSweepingAttack stash carries it to executeSweepingAttack's
        // fresh confirm-time re-read — no re-roll, the displayed face IS the
        // consumed face); the spend intent via modalData.expendedDie. The gate
        // re-reads the pool fresh — a picker-dwell drain refuses honestly with
        // ZERO spend and the sweep does NOT apply. Cancel (onSkip) is a pure
        // unmount: the rolled die is discarded with zero spend.
        const spend = await spendSuperiorityDieOnConfirm(
            modalData.playerStats, modalData.campaignName, modalData.expendedDie, modalData.maneuverName || 'Sweeping Attack'
        );
        if (!spend.ok) {
            setPopupHtml(spend.popup.payload);
            setModalState({ sweepingAttackTargetModal: null });
            return;
        }
        const result = await executeSweepingAttack(
            {
                automation: { secondaryTargetName: targetName },
                maneuverName: modalData.maneuverName,
            },
            modalData.playerStats,
            modalData.campaignName,
            targetName
        );
        if (result.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ sweepingAttackTargetModal: null });
    }

    async function handleBaitAndSwitchChoiceConfirm(targetName, modalData) {
        if (!targetName || !modalData) return;
        // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-20 B4-4 — the BATCH 5
        // shape extended to the residual picker siblings): the open leg rolled
        // the die (the modal displays the face) but spent NOTHING; this confirm
        // is the ONE spend leg. The rolled face transports via modalData.dieValue
        // (forwarded to the service below — no re-roll, the displayed face IS
        // the consumed face); the spend intent via modalData.expendedDie. The
        // gate re-reads the pool fresh — a picker-dwell drain refuses honestly
        // with ZERO spend and the AC bonus does NOT apply. Cancel (onSkip) is a
        // pure unmount: the rolled die is discarded with zero spend.
        const spend = await spendSuperiorityDieOnConfirm(
            modalData.playerStats, modalData.campaignName, modalData.expendedDie, modalData.maneuverName || 'Bait and Switch'
        );
        if (!spend.ok) {
            setPopupHtml(spend.popup.payload);
            setModalState({ baitAndSwitchChoiceModal: null });
            return;
        }
        const result = await executeBaitAndSwitchChoice(
            {
                dieValue: modalData.dieValue,
                maneuverName: modalData.maneuverName,
            },
            modalData.playerStats,
            modalData.campaignName,
            targetName
        );
        if (result.payload) {
            setPopupHtml(result.payload);
        }
        // MN-002: grant log was never flushed — mirror handleRallyChoiceConfirm.
        if (result?.logEntries) {
            result.logEntries.forEach(entry => addEntry(modalData.campaignName, entry).catch((e) => { console.error("[useCharActionsModalHandlers:log-error]", e); }));
        }
        setModalState({ baitAndSwitchChoiceModal: null });
    }

    async function handleCommanderStrikeChoiceConfirm(targetName, modalData) {
        if (!targetName || !modalData) return;
        // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 — #821
        // remainder item 7): the open leg rolled the die (the modal displays
        // the face) but spent NOTHING; this confirm is the ONE spend leg. The
        // rolled face transports via modalData.dieValue (forwarded to the
        // service below — no re-roll, the displayed face IS the consumed
        // face); the spend intent via modalData.expendedDie. The gate re-reads
        // the pool fresh — a picker-dwell drain refuses honestly with ZERO
        // spend and the grant does NOT apply. Cancel (onSkip) is a pure
        // unmount: the rolled die is discarded with zero spend.
        const spend = await spendSuperiorityDieOnConfirm(
            modalData.playerStats, modalData.campaignName, modalData.expendedDie, modalData.maneuverName || "Commander's Strike"
        );
        if (!spend.ok) {
            setPopupHtml(spend.popup.payload);
            setModalState({ commanderStrikeChoiceModal: null });
            return;
        }
        const result = await executeCommanderStrikeChoice(
            {
                dieValue: modalData.dieValue,
                maneuverName: modalData.maneuverName,
            },
            modalData.playerStats,
            modalData.campaignName,
            targetName
        );
        if (result.payload) {
            setPopupHtml(result.payload);
        }
        // MN-002 class fix: commander_superiority grant log (combatSuperiorityUtils
        // executeCommanderStrikeChoice) was never flushed — mirror handleRallyChoiceConfirm.
        if (result?.logEntries) {
            result.logEntries.forEach(entry => addEntry(modalData.campaignName, entry).catch((e) => { console.error("[useCharActionsModalHandlers:log-error]", e); }));
        }
        setModalState({ commanderStrikeChoiceModal: null });
    }

    async function handleRallyChoiceConfirm(targetName, modalData) {
        if (!targetName || !modalData) return;
        // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 — #821
        // remainder item 7): the open leg rolled the die (the modal displays
        // the face) but spent NOTHING; this confirm is the ONE spend leg. The
        // rolled face transports via modalData.dieValue (totalHp rides it into
        // the service below — no re-roll, the displayed face IS the consumed
        // face); the spend intent via modalData.expendedDie. The gate re-reads
        // the pool fresh — a picker-dwell drain refuses honestly with ZERO
        // spend and the temp HP does NOT apply. Cancel (onSkip) is a pure
        // unmount: the rolled die is discarded with zero spend.
        const spend = await spendSuperiorityDieOnConfirm(
            modalData.playerStats, modalData.campaignName, modalData.expendedDie, modalData.maneuverName || 'Rally'
        );
        if (!spend.ok) {
            setPopupHtml(spend.popup.payload);
            setModalState({ rallyChoiceModal: null });
            return;
        }
        const result = await executeRallyChoice({
            action: {
                dieValue: modalData.dieValue,
                maneuverName: modalData.maneuverName,
            },
            playerStats: modalData.playerStats,
            campaignName: modalData.campaignName,
            chosenName: targetName,
            totalHp: modalData.totalHp,
            extraHp: modalData.extraHp,
            description: modalData.description,
        });
        if (result.payload) {
            setPopupHtml(result.payload);
        }
        if (result?.logEntries) {
            result.logEntries.forEach(entry => addEntry(modalData.campaignName, entry).catch((e) => { console.error("[useCharActionsModalHandlers:log-error]", e); }));
        }
        setModalState({ rallyChoiceModal: null });
    }

    async function handleBulwarkOfForceConfirm(targetNames) {
        if (!targetNames || !modalState.bulwarkOfForceModal) return;
        const result = await activateBulwarkOfForce(
            modalState.bulwarkOfForceModal.action,
            modalState.bulwarkOfForceModal.playerStats,
            modalState.bulwarkOfForceModal.campaignName,
            targetNames
        );
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ bulwarkOfForceModal: null });
    }

    async function handleZealousPresenceConfirm(targetNames) {
        if (!targetNames || !modalState.zealousPresenceModal) return;
        const result = await confirmZealousPresence(
            modalState.zealousPresenceModal.action,
            modalState.zealousPresenceModal.playerStats,
            modalState.zealousPresenceModal.campaignName,
            targetNames
        );
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ zealousPresenceModal: null });
    }

    async function handlePsychicWhispersConfirm(targetNames) {
        if (!targetNames || !modalState.psychicWhispersModal) return;
        const result = await confirmPsychicWhispers(
            modalState.psychicWhispersModal.action,
            modalState.psychicWhispersModal.playerStats,
            modalState.psychicWhispersModal.campaignName,
            targetNames
        );
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ psychicWhispersModal: null });
    }

    async function handleMassHealConfirm(distribution) {
        if (!distribution || !modalState.massHealModal) return;
        const { action, playerStats, campaignName, totalPool, bonusHeal, bonusDetails } = modalState.massHealModal;
        const result = await confirmMassHeal({ action, playerStats, campaignName, distribution, totalPool, bonusHeal, bonusDetails });
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ massHealModal: null });
    }

    async function handleClockworkCavalcadeHealConfirm(distribution) {
        if (!distribution || !mergedModalState.clockworkCavalcadeHealModal) return;
        const { action, playerStats, campaignName } = mergedModalState.clockworkCavalcadeHealModal;
        const result = await confirmClockworkCavalcadeHeal(action, playerStats, campaignName, distribution, mergedModalState.clockworkCavalcadeHealModal.maxHeal);
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ clockworkCavalcadeHealModal: null });
    }

    async function handleClockworkCavalcadeDispelConfirm(targetNames) {
        if (!targetNames || !mergedModalState.clockworkCavalcadeDispelModal) return;
        const { action, playerStats, campaignName } = mergedModalState.clockworkCavalcadeDispelModal;
        const result = await confirmClockworkCavalcadeDispel(action, playerStats, campaignName, targetNames);
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ clockworkCavalcadeDispelModal: null });
    }

    async function handleClockworkCavalcadeRepairConfirm() {
        if (!mergedModalState.clockworkCavalcadeRepairModal) return;
        const lane = mergedModalState.clockworkCavalcadeRepairModal;
        // Host-lane in-flight latch (fixpass#520 M5 — the carrier idiom is
        // documented at the module WeakSets above): the inline Repair button
        // dispatches this handler directly (InlineChoiceModals.jsx:223, off-
        // limits domain — no modal-side latch possible there), and a same-tick
        // double-press re-entered consumeUse's SP-restore branch (double pay).
        // Identity-keyed on the lane state object: the next modal open builds a
        // fresh object, so a held claim never blocks a new repair; the finally
        // releases on settle OR throw (#510-#512 law).
        if (clockworkRepairInFlight.has(lane)) return;
        clockworkRepairInFlight.add(lane);
        try {
            const { action, playerStats, campaignName } = lane;
            const result = await confirmClockworkCavalcadeRepair(action, playerStats, campaignName);
            if (result?.payload) {
                setPopupHtml(result.payload);
            }
            setModalState({ clockworkCavalcadeRepairModal: null });
        } finally {
            clockworkRepairInFlight.delete(lane);
        }
    }

    async function handleMassCureWoundsConfirm(targetNames) {
        if (!targetNames || !mergedModalState.massCureWoundsModal) return;
        const { action, playerStats, campaignName, healExpression, maximize, bonusHeal, bonusDetails, slotLevel } = mergedModalState.massCureWoundsModal;
        const result = await confirmMassCureWounds({ action, playerStats, campaignName, selectedTargetNames: targetNames, healExpression, maximize, bonusHeal, bonusDetails, slotLevel });
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ massCureWoundsModal: null });
    }

    async function handlePrayerOfHealingConfirm(targetNames) {
        if (!targetNames || !mergedModalState.prayerOfHealingModal) return;
        const { action, playerStats, campaignName, healExpression, maximize, bonusHeal, bonusDetails, slotLevel, currentRound } = mergedModalState.prayerOfHealingModal;
        const result = await confirmPrayerOfHealing({ action, playerStats, campaignName, selectedTargetNames: targetNames, healExpression, maximize, bonusHeal, bonusDetails, slotLevel, currentRound });
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ prayerOfHealingModal: null });
    }

    async function handlePowerWordFortifyConfirm(distribution) {
        if (!distribution || !mergedModalState.powerWordFortifyModal) return;
        const { action, playerStats, campaignName } = mergedModalState.powerWordFortifyModal;
        const result = await confirmPowerWordFortify({
    action,
    playerStats,
    campaignName,
    distribution,
    totalTempHp: mergedModalState.powerWordFortifyModal.totalTempHp,
    tempHpExpression: mergedModalState.powerWordFortifyModal.tempHpExpression,
});
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ powerWordFortifyModal: null });
    }

    async function handleMassHealingWordConfirm(targetNames) {
        if (!targetNames || !mergedModalState.massHealingWordModal) return;
        const { action, playerStats, campaignName, healExpression, maximize, bonusHeal, bonusDetails, slotLevel } = mergedModalState.massHealingWordModal;
        const result = await confirmMassHealingWord({ action, playerStats, campaignName, selectedTargetNames: targetNames, healExpression, maximize, bonusHeal, bonusDetails, slotLevel });
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ massHealingWordModal: null });
    }

    async function handleNaturesSanctuaryConfirm(targetNames, mapName) {
        if (!targetNames || !modalState.naturesSanctuaryCreaturesModal) return;
        const { action, isMove } = modalState.naturesSanctuaryCreaturesModal;
        let result;
        if (isMove) {
            result = await moveNaturesSanctuary(
                action,
                modalState.naturesSanctuaryCreaturesModal.playerStats,
                modalState.naturesSanctuaryCreaturesModal.campaignName,
                targetNames
            );
        } else {
            result = await activateNaturesSanctuary(
                action,
                modalState.naturesSanctuaryCreaturesModal.playerStats,
                modalState.naturesSanctuaryCreaturesModal.campaignName,
                mapName,
                targetNames
            );
        }
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ naturesSanctuaryCreaturesModal: null });
    }

    async function handleCoronaEnemySelectionConfirm(selectedEnemies) {
        if (!selectedEnemies || !modalState.coronaEnemySelectionModal) return;
        const result = await activateCoronaOfLight(
            modalState.coronaEnemySelectionModal.action,
            modalState.coronaEnemySelectionModal.playerStats,
            modalState.coronaEnemySelectionModal.campaignName,
            selectedEnemies
        );
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ coronaEnemySelectionModal: null });
    }

    async function handleRadianceOfDawnConfirm(selectedTargets) {
        if (!selectedTargets || !modalState.radianceOfDawnModal) return;
        const result = await confirmRadianceOfDawn(
            modalState.radianceOfDawnModal.action,
            modalState.radianceOfDawnModal.playerStats,
            modalState.radianceOfDawnModal.campaignName,
            selectedTargets
        );
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ radianceOfDawnModal: null });
    }

    async function handleMantleOfInspirationConfirm(selectedTargets) {
        if (!selectedTargets || !modalState.mantleOfInspirationTarget) return;
        const mantleModal = modalState.mantleOfInspirationTarget;
        const result = await confirmMantleOfInspiration({
            action: mantleModal.action,
            playerStats: mantleModal.playerStats,
            campaignName: mantleModal.campaignName,
            selectedTargets,
            dieRoll: mantleModal.dieRoll,
            bardicDieSize: mantleModal.bardicDieSize,
            tempHp: mantleModal.tempHp,
        });
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ mantleOfInspirationTarget: null });
    }

    async function handleCelestialResilienceConfirm(selectedTargets) {
        if (!selectedTargets || !modalState.celestialResilienceModal) return;
        const result = await confirmCelestialResilience(
            modalState.celestialResilienceModal.action,
            modalState.celestialResilienceModal.playerStats,
            modalState.celestialResilienceModal.campaignName,
            selectedTargets
        );
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ celestialResilienceModal: null });
    }

    async function handleCelestialResilienceSkip() {
        if (!modalState.celestialResilienceModal) return;
        const lane = modalState.celestialResilienceModal;
        // Host-lane in-flight latch (fixpass#520 M5 — carrier documented at the
        // module WeakSets above): the picker's Skip/Escape lane is intentionally
        // NOT picker-latched (the zero-write-dismiss law), and this is the
        // family's ONLY logging skip handler — a same-tick double-skip
        // duplicated the "skipped granting" audit row. Identity-keyed on the
        // lane state object; the finally releases on settle OR throw.
        if (celestialSkipInFlight.has(lane)) return;
        celestialSkipInFlight.add(lane);
        try {
            const result = await skipCelestialResilience(lane.action, lane.playerStats, lane.campaignName);
            if (result?.payload) {
                setPopupHtml(result.payload);
            }
            setModalState({ celestialResilienceModal: null });
        } finally {
            celestialSkipInFlight.delete(lane);
        }
    }

    async function handleInspiringSmiteConfirm(distribution) {
        if (!distribution || !modalState.inspiringSmiteModal) return;
        const { action, playerStats: ps, campaignName: cn, channelDivinityCharges, castToken } = modalState.inspiringSmiteModal;
        const playerName = ps.name;

        const targetNames = Object.keys(distribution);
        if (targetNames.length === 0) return;

        for (const targetName of targetNames) {
            const amount = distribution[targetName];
            setTempHp(targetName, amount, cn);
            // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
            // digest #7): PER-TARGET grant rows — the temp_hp class stamps ONE
            // recipient per row (the summary-row shape can't carry the family's
            // stamps). The popup keeps the distribution summary.
            addEntry(cn, {
                type: 'temp_hp',
                targetName,
                amount,
                sourceName: action.name,
                description: `${playerName} grants ${amount} temporary hit points to ${targetName}.`,
            }).catch((e) => { console.error("[useCharActionsModalHandlers:log-error]", e); });
        }

        setRuntimeValue(playerName, 'channelDivinityCharges', channelDivinityCharges - 1, cn);

        // CLA-200: latch this Divine Smite cast as answered so the gated
        // row cannot re-open a fresh 2d8+level pool for the same cast.
        // Awaited sequentially (same-store writes race otherwise).
        await setRuntimeValue(playerName, 'inspiringSmiteUsedToken', castToken ?? Date.now(), cn);

        const totalDistributed = Object.values(distribution).reduce((sum, v) => sum + v, 0);

        const distributionStr = targetNames.map(n => `${n} (${distribution[n]} HP)`).join(', ');
        const html = `<b>${action.name}</b><br/>Granted ${totalDistributed} temporary hit points: ${distributionStr}.`;
        setPopupHtml(html);
        setModalState({ inspiringSmiteModal: null });
    }

    async function handleVitalityOfTheTreeConfirm(selectedTargets) {
        if (!selectedTargets || !modalState.vitalityOfTheTreeTarget) return;
        const result = await confirmVitalityOfTheTree({
                action: modalState.vitalityOfTheTreeTarget.action,
                playerStats: modalState.vitalityOfTheTreeTarget.playerStats,
                campaignName: modalState.vitalityOfTheTreeTarget.campaignName,
                selectedTargets,
                tempHp: modalState.vitalityOfTheTreeTarget.tempHp,
            });
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
        setModalState({ vitalityOfTheTreeTarget: null });
    }

    async function handleTricksterBlessingConfirm(targetName) {
        if (!modalState.tricksterBlessingModal) return;
        const { action, playerStats, campaignName: evtCampaignName } = modalState.tricksterBlessingModal;
        const auto = action.automation;
        const featureName = action.name || 'Blessing of the Trickster';

        const resolvedTarget = targetName || playerStats.name;

        // Owner ruling #45 (digest #45 rec — "fix the bucket read + rule re-use
        // = re-grant (not toggle-off) per RAW"; wave 77 "all as recommended"):
        // the "already active" bucket read is the TARGET's (where the blessing
        // lives — the retired caster-bucket guard in buffHandler.handleTricksterBlessing
        // never fired for ally targets). Re-use on an already-blessed target
        // RE-GRANTS (the buff persists) — it never toggles OFF. RAW: "or until
        // you use this feature again" reads as re-grant, not revoke.
        const alreadyBlessed = isBuffActive(resolvedTarget, featureName, evtCampaignName);

        // Owner ruling 6.6(2) (#931 residual, 2026-12-21): the re-grant
        // REFRESHES the duration — the live clock's appliedRound anchor
        // resets to this round (single row, duration reset, ONE clock).
        // addExpiration APPENDS (expirationQueue.js — no per-target/buff
        // dedupe), so a second addExpiration would stack a twin clock whose
        // ORIGINAL still fires first (a stale early removal) — the refresh
        // rewrites the one live entry instead. The 2024 row arms NO clock
        // ('long_rest' — the long-rest wipe is its ender), so its re-grant
        // refreshes nothing (false, zero writes) and the row simply persists.
        const refreshed = alreadyBlessed
            ? refreshTricksterBlessingClock({
                casterName: playerStats.name,
                targetName: resolvedTarget,
                buffName: featureName,
                campaignName: evtCampaignName,
            })
            : false;

        const copy = tricksterBlessingConfirmCopy({
            alreadyBlessed,
            refreshed,
            featureName,
            resolvedTarget,
            casterName: playerStats.name,
            durationText: auto?.duration,
        });

        if (!alreadyBlessed) {
            // Grant leg — toggleBuff ADDS the buff row (the target holds no such
            // buff per the bucket read above). W-MONK #44 duration law (AGENTS.md
            // 2026-11-29 ladder): the 5e row's authored '1 hour' arms the
            // canonical FINITE 600-round clock + 'rest' sweep marker (a short OR
            // long rest drains it early; count maturity ends it at 1 hour; an
            // initiative roll never does). The 2024 row's 'long_rest' parses to
            // NO clock (manual seam — the long-rest wipe is its ender), so the
            // disk duration byte drives this ruleset-neutrally.
            toggleBuff(
                resolvedTarget,
                featureName,
                auto,
                evtCampaignName,
                resolvedTarget
            );
            armTricksterBlessingClock({
                casterName: playerStats.name,
                targetName: resolvedTarget,
                buffName: featureName,
                durationText: auto?.duration,
                campaignName: evtCampaignName,
            });
            addEntry(evtCampaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: featureName,
                description: copy.log,
            }).catch((e) => { console.error("[useCharActionsModalHandlers:log-error]", e); });
        } else {
            // Re-grant leg — the blessing is ALREADY on the target; this use
            // re-grants it: the buff row persists (toggleBuff is NOT called — its
            // wasActive leg would REMOVE the buff, which the ruling bars). The
            // duration refresh ran above (ruling 6.6(2)): the ONE live clock's
            // anchor reset to this round when a clock existed; with no clock
            // (the 2024 'long_rest' row — the long-rest wipe is its ender) the
            // row simply persists. The audit row records the re-grant AND the
            // refresh outcome (every automation logs).
            addEntry(evtCampaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: featureName,
                description: copy.log,
            }).catch((e) => { console.error("[useCharActionsModalHandlers:log-error]", e); });
        }

        setPopupHtml({
            type: 'automation_info',
            name: featureName,
            automationType: auto?.type,
            description: copy.popup,
            automation: auto,
        });
        setModalState({ tricksterBlessingModal: null });
    }

    async function handleBardicInspirationConfirm(targetName) {
        if (!modalState.bardicInspirationTargetModal) return;
        const { action, playerStats: biPlayerStats, campaignName: biCampaignName, dieSize, hasCombatOptions } = modalState.bardicInspirationTargetModal;
        setModalState({ bardicInspirationTargetModal: null });
        if (!targetName) return;
        const result = await applyBardicInspiration({
    action,
    playerStats: biPlayerStats,
    campaignName: biCampaignName,
    targetName,
    dieSize,
    hasCombatOptions,
});
        if (!result) return;
        if (result.type === 'popup') {
            setPopupHtml(result.payload);
        }
    }

    async function handleInspiringMovementConfirm(allyName) {
        if (!modalState.inspiringMovementAllyModal) return;
        const { action, playerStats: imPlayerStats, campaignName: imCampaignName, halfSpeed, noOAs } = modalState.inspiringMovementAllyModal;
        setModalState({ inspiringMovementAllyModal: null });
        if (!allyName) return;
        const result = await applyInspiringMovement({
    action,
    playerStats: imPlayerStats,
    campaignName: imCampaignName,
    allyName,
    halfSpeed,
    noOAs,
});
        if (!result) return;
        if (result.type === 'popup') {
            setPopupHtml(result.payload);
        }
    }

    async function handleOceanicGiftConfirm(selectedAllyName, doubleOverride) {
        if (!modalState.oceanicGiftTargetModal) return;
        const { action, playerStats: ogPlayerStats, campaignName: ogCampaignName, spellSaveDc, wisMod, doubleEmanation } = modalState.oceanicGiftTargetModal;
        setModalState({ oceanicGiftTargetModal: null });
        if (!selectedAllyName) return;
        const isDouble = doubleOverride ?? doubleEmanation;
        const result = await confirmOceanicGift({ action, playerStats: ogPlayerStats, campaignName: ogCampaignName, selectedAllyName, spellSaveDc, wisMod, doubleEmanation: isDouble });
        if (!result) return;
        if (result.type === 'popup') {
            setPopupHtml(result.payload);
        }
    }

    return {
        handleSweepingAttackConfirm,
        handleBaitAndSwitchChoiceConfirm,
        handleCommanderStrikeChoiceConfirm,
        handleRallyChoiceConfirm,
        handleBulwarkOfForceConfirm,
        handleZealousPresenceConfirm,
        handlePsychicWhispersConfirm,
        handleMassHealConfirm,
        handleClockworkCavalcadeHealConfirm,
        handleClockworkCavalcadeDispelConfirm,
        handleClockworkCavalcadeRepairConfirm,
        handleMassCureWoundsConfirm,
        handlePrayerOfHealingConfirm,
        handlePowerWordFortifyConfirm,
        handleMassHealingWordConfirm,
        handleNaturesSanctuaryConfirm,
        handleCoronaEnemySelectionConfirm,
        handleRadianceOfDawnConfirm,
        handleMantleOfInspirationConfirm,
        handleCelestialResilienceConfirm,
        handleCelestialResilienceSkip,
        handleInspiringSmiteConfirm,
        handleVitalityOfTheTreeConfirm,
        handleTricksterBlessingConfirm,
        handleBardicInspirationConfirm,
        handleInspiringMovementConfirm,
        handleOceanicGiftConfirm,
    };
}
