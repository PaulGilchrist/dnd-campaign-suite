import { useEffect } from 'react'
import { getCombatContext } from '../../services/rules/combat/damageUtils.js'
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js'
import { addEntry } from '../../services/ui/logService.js'

export default function useCharActionsEventListeners({
    setPopupHtml,
    setModalState,
    rollDamage,
    playerName,
    campaignName,
    popupHtml,
    setRuntimeValue,
}) {
    // Handle damage type choice popup (e.g. Blessed Strikes: Necrotic or Radiant)
    useEffect(() => {
        const handleHealingPopup = (e) => {
            const { targetName, healingName, rollInfo, maximizeHealingDice, popupText } = e.detail || {};
            const diceRoll = rollInfo ? ` [${rollInfo}]` : '';
            const maximizeNote = maximizeHealingDice ? ' (maximized)' : '';
            setPopupHtml(`<b>${healingName}</b> on ${targetName}${diceRoll}${maximizeNote}<br/><br/>${popupText}`);
        };
        const handleDamagePopup = (e) => {
            const { targetName, spellName, popupText, rollInfo } = e.detail || {};
            const diceRoll = rollInfo ? ` [${rollInfo}]` : '';
            setPopupHtml(`<b>${spellName}</b> on ${targetName}${diceRoll}<br/><br/>${popupText}`);
        };
        const handleInspiringSmite = (e) => {
            setModalState({ inspiringSmiteModal: e.detail });
        };
        window.addEventListener('healing-popup', handleHealingPopup);
        window.addEventListener('damage-popup', handleDamagePopup);
        window.addEventListener('inspiring-smite-pending', handleInspiringSmite);
        return () => {
            window.removeEventListener('healing-popup', handleHealingPopup);
            window.removeEventListener('damage-popup', handleDamagePopup);
            window.removeEventListener('inspiring-smite-pending', handleInspiringSmite);
        };
    }, [setPopupHtml, setModalState]);

    // Listeners are scoped to the popup's lifetime: symmetric cleanup (house
    // idiom, same as every other effect in this file) guarantees that once the
    // popup is dismissed (popupHtml becomes null) or the sheet unmounts, both
    // listeners are gone — a stale closure can never re-roll a dead choice and
    // reopening replaces the pair instead of stacking a second copy.
    useEffect(() => {
        if (popupHtml?.type === 'damage_type_choice') {
            const handleChoice = (event) => {
                const { bonusFormula, bonusRolls, bonusTotal, usedKey, currentRound, targetName, attackerName, name } = popupHtml;
                const context = {
                    damageType: event.detail.chosenType,
                    targetName,
                    attackerName,
                };
                rollDamage({ name: name, formula: bonusFormula, total: bonusTotal, rolls: bonusRolls, modifier: 0, context: context });
                if (usedKey) {
                    setRuntimeValue(playerName, usedKey, currentRound, campaignName);
                }
                setPopupHtml(null);
            };
            const handleSkip = () => {
                setPopupHtml(null);
            };
            window.addEventListener('damage-type-choice', handleChoice);
            window.addEventListener('damage-type-skip', handleSkip);
            return () => {
                window.removeEventListener('damage-type-choice', handleChoice);
                window.removeEventListener('damage-type-skip', handleSkip);
            };
        }
    }, [popupHtml, playerName, campaignName, rollDamage, setPopupHtml, setRuntimeValue]);

    // soulstitch-modal-show listener
    useEffect(() => {
        const handler = (event) => {
            setModalState({ soulstitchSpellsModal: event.detail });
        };
        window.addEventListener('soulstitch-modal-show', handler);
        return () => window.removeEventListener('soulstitch-modal-show', handler);
    }, [setModalState]);

    // bewitching-modal-show listener (CLA-037): the post-cast auto rider discards
    // its modal return value, so postCastRiderService bridges it here — same
    // soulstitch-modal-show lineage.
    useEffect(() => {
        const handler = (event) => {
            setModalState({ stepsOfTheFeyTauntModal: event.detail });
        };
        window.addEventListener('bewitching-modal-show', handler);
        return () => window.removeEventListener('bewitching-modal-show', handler);
    }, [setModalState]);

    // potent-spellcasting-temp-hp listener
    useEffect(() => {
        const handler = async (event) => {
            const { title, tempHp, campaignName: evtCampaignName, attackerName, confirmLabel: evtConfirmLabel } = event.detail;
            const cs = await getCombatContext(evtCampaignName);
            const allAllies = cs?.creatures?.filter(c =>
                c.type === 'player' || c.type === 'npc' || c.type === 'monster'
            ) || [];
            const allyTargets = allAllies.map(c => ({
                name: c.name,
                currentHp: c.currentHp,
                maxHp: c.maxHp,
                size: c.size,
                type: c.type,
            }));
            // fixpass#567 skip-lane scan (LATCH-GAP FAMILY): this onSkip IS a
            // commit face — temp HP to SELF (setTempHp) + a roll audit row —
            // and the picker's Skip/Escape lane calls it RAW
            // (SecondaryTargetModal.jsx:444/:295; the picker's dispatched latch
            // tracks the CONFIRM dispatch only, the Skip face is never disabled
            // during the skip window). A same-tick double-skip duplicated the
            // temp-HP audit row (the #526 audit-dup class) + a redundant
            // setTempHp write.
            // LATCH-ONLY per owner escalation E2 (gated addendum 3): the FACE
            // question (skipLabel relabel / onDismiss tier) is pending — no
            // relabel, no dismiss, no ruleset gate here; the latch is correct
            // under both pending resolutions (the scan endorsed latch-first).
            // Shape (#570 rationale): per-lane closure claim — one bus event
            // builds ONE modal config and every picker generation receives the
            // SAME onSkip closure, so a captured boolean is the per-lane claim
            // (#564 handler-local re-entry). #519 verdict: HOLD — every leg of
            // the skip is synchronous (setTempHp writes synchronously, the
            // addEntry promise is discarded, the clear is queued synchronously
            // last), so there is no await to release against and the modal
            // unmounts at the flush: the closure dies with it. A fresh bus
            // event builds a fresh closure (free by construction — no wedge).
            let skipInFlight = false;
            setModalState({ secondaryTargetModal: {
                title,
                targets: allyTargets,
                confirmLabel: evtConfirmLabel || 'Grant Temp HP',
                onTargetSelected: async (targetName) => {
                    setTempHp(targetName, tempHp, evtCampaignName);
                    addEntry(evtCampaignName, {
                        type: 'roll',
                        characterName: attackerName,
                        rollType: 'temp-hp',
                        name: 'Potent Spellcasting',
                        targetName,
                        note: `Gained ${tempHp} temporary hit points from Potent Spellcasting`,
                        total: tempHp,
                    }).catch((e) => { console.error("[CharActions] Error:", e); });
                    setModalState({ secondaryTargetModal: null });
                },
                onSkip: () => {
                    if (skipInFlight) return;
                    skipInFlight = true;
                    setTempHp(attackerName, tempHp, evtCampaignName);
                    addEntry(evtCampaignName, {
                        type: 'roll',
                        characterName: attackerName,
                        rollType: 'temp-hp',
                        name: 'Potent Spellcasting',
                        targetName: attackerName,
                        note: `Gained ${tempHp} temporary hit points from Potent Spellcasting`,
                        total: tempHp,
                    }).catch((e) => { console.error("[CharActions] Error:", e); });
                    setModalState({ secondaryTargetModal: null });
                },
                featureDescription: `Grant ${tempHp} temporary hit points to a creature within 60 feet.`,
                description: 'Choose a creature to grant temporary hit points from Potent Spellcasting.',
            }});
        };
        window.addEventListener('potent-spellcasting-temp-hp', handler);
        return () => window.removeEventListener('potent-spellcasting-temp-hp', handler);
    }, [setModalState]);

    // sweeping-attack-modal-show listener
    useEffect(() => {
        const handler = (event) => {
            setModalState({ sweepingAttackTargetModal: event.detail });
        };
        window.addEventListener('sweeping-attack-modal-show', handler);
        return () => window.removeEventListener('sweeping-attack-modal-show', handler);
    }, [setModalState]);

    // bait-and-switch-modal-show listener
    useEffect(() => {
        const handler = (event) => {
            setModalState({ baitAndSwitchChoiceModal: event.detail });
        };
        window.addEventListener('bait-and-switch-modal-show', handler);
        return () => window.removeEventListener('bait-and-switch-modal-show', handler);
    }, [setModalState]);

    // commander-strike-modal-show listener
    useEffect(() => {
        const handler = (event) => {
            setModalState({ commanderStrikeChoiceModal: event.detail });
        };
        window.addEventListener('commander-strike-modal-show', handler);
        return () => window.removeEventListener('commander-strike-modal-show', handler);
    }, [setModalState]);

    // rally-choice-modal-show listener
    useEffect(() => {
        const handler = (event) => {
            setModalState({ rallyChoiceModal: event.detail });
        };
        window.addEventListener('rally-choice-modal-show', handler);
        return () => window.removeEventListener('rally-choice-modal-show', handler);
    }, [setModalState]);

    // combat-stance-modal-show listener: the Special Actions grid bridges its
    // combat_stance chooser (lv14 Power of the Wilds → Falcon/Lion/Ram) here —
    // same CHOICE_MODAL_EVENTS lineage as rally-choice-modal-show. Opens the
    // tree's CombatStanceModal with {action, playerStats, campaignName},
    // mirroring useCharActionsAutomation's combatStance simpleModal lane.
    useEffect(() => {
        const handler = (event) => {
            setModalState({ combatStanceModal: event.detail });
        };
        window.addEventListener('combat-stance-modal-show', handler);
        return () => window.removeEventListener('combat-stance-modal-show', handler);
    }, [setModalState]);
}
