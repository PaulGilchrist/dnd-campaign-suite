import { rollExpression, rollExpressionDoubled } from '../../services/dice/diceRoller.js';
import { markCritDoubledGroups } from '../../services/combat/critFormulaStamp.js';
import { resolveDiceExpression } from '../../services/combat/automation/automationExpressions.js';
import { getCurrentCombatRound, getCombatSummary } from '../../services/encounters/combatData.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { applyConstellationOption } from '../../services/automation/handlers/class-sorcerer/starryFormHandler.js';
import { applyConstellationOption as twinklingApply } from '../../services/automation/handlers/class-sorcerer/twinklingConstellationHandler.js';
import { applyFlurryOfBlows } from '../../services/automation/handlers/combat/bonusAttacksHandler.js';
import { applyOpenHandTechnique } from '../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js';
import { buildSaveDc } from '../../services/automation/common/savePrompt.js';

// Host-side committed latch for the flurry open-hand confirm lane — the fleet
// dispatchedRef idiom (fixpass#481/#485: set-before-await, block-re-entry,
// release-on-settle) adapted to this lane's two constraints:
// (1) The latch belongs to the HOST, not the modal: OpenHandTechniqueModal
// re-renders IN PLACE as currentIndex advances through a multi-target flurry,
// so a modal-side latch would freeze target 2 (#481's report). The modal now
// latches its own dispatches on this lane too (fixpass#488R Face 1 wired the
// onConfirm path into the #481 idiom, scoped per target), but that latch is
// VISUAL ONLY — this host latch is what enforces one-dispatch per target.
// (2) The carrier cannot be a useRef: this hook is called as a plain function
// (all five useModalHandlers-*.test.js files invoke it outside a React render,
// where useRef throws). The lane's state object IS the per-lane-instance key:
// a re-render during the await still reads the SAME object (setModalState has
// not fired yet), so every handler generation sees the latch; advancing to the
// next target builds a NEW object (currentIndex+1), free by construction.
// The entry's value is the skip-during-await mark (fixpass#488R Face 2): a
// skip that fires while a confirm await is in flight marks the entry
// superseded, and the late resolve then writes NOTHING — the stale closure's
// nextIndex would otherwise overwrite the skip's fresh read (identical after
// ONE skip; a DOUBLE skip mid-await REGRESSES the index). Entries are deleted
// on settle (the handler's finally), so the map never accumulates and a reject
// leaves the same target retryable, never wedged.
const openHandFromFlurryInFlight = new WeakMap();

export default function useModalHandlers({
    playerStats, campaignName,
    _rollDamage, proceedWithDamage,
    pendingDamage, setPendingDamage,
    setModalState, modalState,
    setPopupHtml,
}) {
    const handleMasteryClose = async () => {
        setModalState({ weaponMasteryModal: null });
        if (pendingDamage) {
            const { attack, formula, total, rolls, modifier } = pendingDamage;
            proceedWithDamage({ attack, formula, total, rolls, modifier });
            setPendingDamage(null);
        }
    };

    const handleWeaponMasteryChoice = (_masteryName) => {
        setModalState({ weaponMasteryChoiceModal: null });
    };

    const handleDivineFuryDamageType = (chosenType) => {
        const pending = pendingDamage;
        if (!pending) {
            setModalState({ divineFuryChoice: null });
            return;
        }
        const { attack, formula, total, rolls, modifier, bonusExpr, bonusTotal, bonusRolls } = pending;
        const newFormula = `${formula} + ${bonusExpr} [${chosenType.toLowerCase()}]`;
        const newTotal = total + bonusTotal;
        const newRolls = [...rolls, ...bonusRolls];
        const playerName = playerStats.name;
        const currentRound = getCurrentCombatRound(campaignName);
        // Shape convergence (owner ruling 2026-12-19 BATCH-2, fixpass#847): the
        // Divine Fury latch joins the canonical { round, activeCreature } record —
        // this lane was self-consistent bare-on-bare with the step writer, but ONE
        // canonical shape is the law; the all-or-nothing lane converges BOTH faces
        // together (the step reader + writer in attackRollBonuses.js flip to the
        // record + stored?.round in the same change). activeCreature is the
        // HOLDER's name (FT-082).
        setRuntimeValue(playerName, '_divineFuryUsedRound', { round: currentRound, activeCreature: playerName }, campaignName);
        setModalState({ divineFuryChoice: null });
        setPendingDamage(null);
        proceedWithDamage({ attack, formula: newFormula, total: newTotal, rolls: newRolls, modifier });
    };

    const handleDivineFurySkip = () => {
        const pending = pendingDamage;
        if (!pending) {
            setModalState({ divineFuryChoice: null });
            return;
        }
        const { attack, formula, total, rolls, modifier } = pending;
        setModalState({ divineFuryChoice: null });
        setPendingDamage(null);
        proceedWithDamage({ attack, formula, total, rolls, modifier });
    };

    const handleGenericDamageTypeChoice = (chosenType) => {
        const pending = pendingDamage;
        if (!pending) {
            setModalState({ damageTypeChoice: null });
            return;
        }
        const { attack, formula, total, rolls, modifier, bonusExpr, bonusTotal, bonusRolls, oncePerTurnKey } = pending;
        const newFormula = `${formula} + ${bonusExpr} [${chosenType.toLowerCase()}]`;
        const newTotal = total + bonusTotal;
        const newRolls = [...rolls, ...bonusRolls];
        if (oncePerTurnKey) {
            // B5-1 convergence (2026-12-20): the canonical { round, activeCreature }
            // record (activeCreature = the HOLDER, FT-082 / markOncePerTurn twin) —
            // the reader (attackRollBonuses weaponHitBonusSpent, WAVE BATCH D) reads
            // stored.round with the NaN-GATE fail-closed matrix. This writer formerly
            // stamped a BARE round, so the record-only reader resolved it NaN and
            // FAILED CLOSED — the weapon-hit bonus was refused for the REST of combat
            // after the first modal confirm (Blessed/Elemental Strikes, the shipped
            // " or "-damageType oncePerTurn rows). Same idiom as the divineFury /
            // damageTypeModifier siblings below.
            setRuntimeValue(playerStats.name, oncePerTurnKey, { round: getCurrentCombatRound(campaignName), activeCreature: playerStats.name }, campaignName);
        }
        setModalState({ damageTypeChoice: null });
        setPendingDamage(null);
        proceedWithDamage({ attack, formula: newFormula, total: newTotal, rolls: newRolls, modifier });
    };

    const handleGenericDamageTypeSkip = () => {
        const pending = pendingDamage;
        if (!pending) {
            setModalState({ damageTypeChoice: null });
            return;
        }
        const { attack, formula, total, rolls, modifier } = pending;
        setModalState({ damageTypeChoice: null });
        setPendingDamage(null);
        proceedWithDamage({ attack, formula, total, rolls, modifier });
    };

    const handleDamageTypeModifierChoice = (chosenType) => {
        const pending = pendingDamage;
        if (!pending) {
            setModalState({ damageTypeChoice: null });
            return;
        }
        const { attack, formula, total, rolls, modifier, _damageTypeModifier } = pending;
        if (_damageTypeModifier) {
            attack.damageType = chosenType.toLowerCase();
            const usedKey = `_${_damageTypeModifier.name.replace(/\s+/g, '_')}_usedRound`;
            // Latch-shape law (owner ruling 2026-12-19, "Empowered + Unarmed"):
            // the spent stamp is the canonical { round, activeCreature } record —
            // the reader (attackRollPostDamage.js:59, W11(a)) gates on
            // stored?.round. This writer formerly stamped a BARE round number,
            // so a spent Empowered Strikes read unspent (undefined !== round),
            // the gate never fired and the damage-type chooser re-offered on
            // every unarmed hit in the same round. activeCreature is the HOLDER's
            // name (FT-082 — never the stale cs mirror); same idiom as
            // damageTypeModifierHandler.js:52 / markOncePerTurn.
            setRuntimeValue(playerStats.name, usedKey, { round: getCurrentCombatRound(campaignName), activeCreature: playerStats.name }, campaignName);
        }
        // Guard (#1348): rewrite the bracket annotation ONLY when the modifier is present —
        // absence means nothing was spent, so the displayed label must stay byte-untouched.
        const newFormula = _damageTypeModifier
            ? formula.replace(/\[[^\]]+\]/, `[${chosenType.toLowerCase()}]`)
            : formula;
        setModalState({ damageTypeChoice: null });
        setPendingDamage(null);
        proceedWithDamage({ attack, formula: newFormula, total, rolls, modifier });
    };

    const handleDamageTypeModifierSkip = () => {
        const pending = pendingDamage;
        if (!pending) {
            setModalState({ damageTypeChoice: null });
            return;
        }
        const { attack, formula, total, rolls, modifier, _damageTypeModifier } = pending;
        if (_damageTypeModifier) {
            const usedKey = `_${_damageTypeModifier.name.replace(/\s+/g, '_')}_usedRound`;
            // Same record spend as the choice lane above — both faces burn the
            // once-per-turn latch into the shape the reader gate consumes.
            setRuntimeValue(playerStats.name, usedKey, { round: getCurrentCombatRound(campaignName), activeCreature: playerStats.name }, campaignName);
        }
        setModalState({ damageTypeChoice: null });
        setPendingDamage(null);
        proceedWithDamage({ attack, formula, total, rolls, modifier });
    };

    const handleEnhancedUnarmedChoice = (chosenOptionName) => {
        const pending = pendingDamage;
        if (!pending) {
            setModalState({ damageTypeChoice: null });
            return;
        }
        const { attack, formula, total, rolls, rider, _attackRider, isCrit } = pending;
        if (_attackRider) {
            const chosenOption = _attackRider.options.find(o => o.name === chosenOptionName);
            if (chosenOption && chosenOption.effect === 'damage_bonus') {
                // CLA-016 inert-rider family, MODAL-lane twin of fixpass#389 (the step
                // side is attackRollPostDamage.js resolveUnarmedRiderOption): the disk
                // rows (2024 feats.json Unarmed Fighting — '1d6/1d8 + STR modifier')
                // are TOKEN-form; diceRoller rolls NdM/constants only, so the raw token
                // string parses NULL and the bonus was silently dropped. Resolve through
                // the shared automation token table first (the assassinate.js:37 /
                // celestialRevelation sibling idiom) — the #385 sign-aware fold rides
                // the resolver (a negative STR folds the authored '+' away, never the
                // '+-' shape parseExpression rejects). A resolved face that still will
                // not roll is a corrupt row: loud refusal, never a silent drop.
                // Owner ruling 2026-12-19 [10] (Enhanced Unarmed Strike rider crit =
                // CRIT-DOUBLES — rules-faithful: crits double damage dice): the modal
                // twin of the step lane's crit face — a crit rolls the rider die through
                // the canonical doubled dispatcher (rollExpressionDoubled — the
                // base/sneak lane's own roller; single-set rolls, flat modifier never
                // doubled) and stamps the sheet-lane `*2` marker (markCritDoubledGroups
                // — the shared zero-import stamp) so the doubled die is visible in the
                // breakdown. The crit flag rides pendingDamage from the pipeline pause
                // snapshot (actionPipeline.js / applyPauseState). W6(a) REPLACEMENT
                // semantics are UNCHANGED: the crit-doubled rider roll still replaces
                // the base payload, never adds to it.
                const resolved = resolveDiceExpression(chosenOption.damageExpression, playerStats);
                const riderResult = isCrit ? rollExpressionDoubled(resolved) : rollExpression(resolved);
                if (riderResult) {
                    // W6(a) ruling (test-maintain-gated.md, Wave 6 — REPLACEMENT
                    // SEMANTICS): the rider roll REPLACES the normal unarmed-strike
                    // damage (feat text: '1d6 plus your Strength modifier instead of
                    // the normal damage of an Unarmed Strike' — 2024 feats.json:3248);
                    // never added to it. One canonical composition across both lanes —
                    // the step twin is resolveUnarmedRiderOption in attackRollPostDamage.js.
                    const newFormula = `${isCrit ? markCritDoubledGroups(resolved) : resolved} [${chosenOption.damageType || 'same_as_weapon'}]`;
                    const newTotal = riderResult.total;
                    const newRolls = [...riderResult.rolls];
                    const usedKey = `_${_attackRider.name.replace(/\s+/g, '_')}_usedRound`;
                    // Shape convergence (owner ruling 2026-12-19): the Unarmed
                    // Fighting latch joins the canonical { round, activeCreature }
                    // record — this lane was self-consistent bare-on-bare, but ONE
                    // canonical shape is the law; its reader
                    // (attackRollPostDamage.js:182) flips to stored?.round in the
                    // same change.
                    setRuntimeValue(playerStats.name, usedKey, { round: getCurrentCombatRound(campaignName), activeCreature: playerStats.name }, campaignName);
                    setModalState({ damageTypeChoice: null });
                    setPendingDamage(null);
                    proceedWithDamage({ attack, formula: newFormula, total: newTotal, rolls: newRolls, modifier: rider });
                    return;
                }
                console.error(`[useModalHandlers] Unresolvable unarmed rider damage expression "${chosenOption.damageExpression}" (resolved: "${resolved}")`);
            }
        }
        setModalState({ damageTypeChoice: null });
        setPendingDamage(null);
        proceedWithDamage({ attack, formula, total, rolls, modifier: rider });
    };

    const handleEnhancedUnarmedSkip = () => {
        const pending = pendingDamage;
        if (!pending) {
            setModalState({ damageTypeChoice: null });
            return;
        }
        const { attack, formula, total, rolls, rider, _attackRider } = pending;
        if (_attackRider) {
            const usedKey = `_${_attackRider.name.replace(/\s+/g, '_')}_usedRound`;
            // Same record spend as the choice lane above (shape convergence,
            // owner ruling 2026-12-19).
            setRuntimeValue(playerStats.name, usedKey, { round: getCurrentCombatRound(campaignName), activeCreature: playerStats.name }, campaignName);
        }
        setModalState({ damageTypeChoice: null });
        setPendingDamage(null);
        proceedWithDamage({ attack, formula, total, rolls, modifier: rider });
    };

    const handleFeatureChoiceConfirm = (chosenOption) => {
        const featureChoice = modalState.featureChoice;
        if (!featureChoice) return;
        const { action, optionKey } = featureChoice;
        setRuntimeValue(playerStats.name, optionKey, chosenOption, campaignName);
        setModalState({ featureChoice: null });
        const restMessage = (action.automation?.type === 'hunter_prey' || action.automation?.type === 'defensive_tactics')
            ? 'This choice can be changed on a Short or Long Rest.'
            : 'This choice can be changed by clicking the feature again.';
        setPopupHtml(`<b>${action.name}</b><br/>Option chosen: <b>${chosenOption}</b>. ${restMessage}`);
    };

    const handleFeatureChoiceSkip = () => {
        setModalState({ featureChoice: null });
    };

    const handleConstellationSelect = async (payload, optionName) => {
        const { action, playerStats: ps, campaignName: cn } = payload;
        const isTwinkled = ps.level >= 10;
        let result;
        if (isTwinkled) {
            result = await twinklingApply(action, ps, cn, optionName);
        } else {
            result = await applyConstellationOption(action, ps, cn, optionName);
        }
        if (result) {
            setPopupHtml(result.payload);
        }
        setModalState({ starryFormConstellationModal: null, twinklingConstellationModal: null });
    };

    const handleWeaponKindMasteryClose = () => {
        setModalState({ weaponKindMasteryModal: null });
    };

    const handleFlurryOfBlowsConfirm = async (result) => {
        const flurryPayload = modalState.flurryOfBlowsModal;
        if (!flurryPayload) return;

        const { action, playerStats, campaignName, mapName, numAttacks } = flurryPayload;
        setModalState({ flurryOfBlowsModal: null });

        const hasFlurryHealingHarm = playerStats.specialActions?.some(f => f.name === "Flurry of Healing and Harm");

        if (hasFlurryHealingHarm) {
            const cs = getCombatSummary(campaignName);
            if (cs) {
                const healingTargets = cs.creatures
                    .filter(c => c.name !== playerStats.name)
                    .map(c => ({ name: c.name, currentHp: c.currentHp, maxHp: c.maxHp }));

                if (healingTargets.length > 0) {
                    // fixpass#567 skip-lane scan (LATCH-GAP FAMILY): the HoH
                    // picker's Skip is a COMMIT lane identical in exposure to
                    // the CONFIRM lane #547 proved (same-tick re-dispatch
                    // double-applies) — SecondaryTargetModal's Skip/Escape calls
                    // onSkip RAW (:444/:295; its dispatched latch tracks the
                    // CONFIRM dispatch only, the Skip face is never disabled
                    // during the skip window). This skip commits the whole
                    // flurry: executeFlurryWithoutHealing → applyFlurryOfBlows
                    // (the strikes) fire-and-forget, so a same-tick second
                    // press re-fired the strike chain (double rolls/damage/
                    // Open-Hand prompts — the #547 class; the #547/#492 flurry
                    // guards are its regression companions on the CONFIRM and
                    // open-hand lanes only). DESIGN is picker-law sanctioned
                    // (:250-255: an early-return would silently cancel the
                    // whole action) — skip must commit, never dismiss.
                    // Shape (#570 rationale): per-lane closure claim — the
                    // picker config is built ONCE per confirm and every picker
                    // generation receives the SAME onSkip closure, so a captured
                    // boolean is the per-lane claim (#564 handler-local
                    // re-entry). #519 verdict: HOLD — unmount-first (the clear
                    // is queued SYNCHRONOUSLY before the dispatch), so the
                    // awaited leg's settle lands only after this instance is
                    // gone: no observable settle exists to release against
                    // (#528). The claim cannot wedge: the closure dies with the
                    // unmounted modal, and a fresh flurry confirm builds a fresh
                    // closure (free by construction).
                    let hoHSkipInFlight = false;
                    setModalState({
                        secondaryTargetModal: {
                            title: 'Select Target for Hand of Healing',
                            targets: healingTargets,
                            description: 'Choose a creature to heal with Hand of Healing. Subsequent strikes will use Hand of Harm.',
                            confirmLabel: 'Heal',
                            confirmIcon: 'fa-heart',
                            showHp: true,
                            onTargetSelected: async (selectedTarget) => {
                                setModalState({ secondaryTargetModal: null });
                                await executeFlurryWithHealing({ action, playerStats, campaignName, mapName, numAttacks, distribution: result.distribution, healingTarget: selectedTarget });
                            },
                            onSkip: () => {
                                if (hoHSkipInFlight) return;
                                hoHSkipInFlight = true;
                                setModalState({ secondaryTargetModal: null });
                                executeFlurryWithoutHealing({ action, playerStats, campaignName, mapName, numAttacks, distribution: result.distribution });
                            },
                        },
                    });
                    return;
                }
            }
        }

        const applyResult = await applyFlurryOfBlows({ action, playerStats, campaignName, _mapName: mapName, distribution: result.distribution, numAttacks });
        if (!applyResult) return;

        if (applyResult.handOfHarmSavePromises && applyResult.handOfHarmSavePromises.length > 0) {
            try {
                await Promise.all(applyResult.handOfHarmSavePromises);
            } catch (e) {
                console.error('[useModalHandlers] Error waiting for Hand of Harm saves:', e);
            }
        }

        if (applyResult.openHandTargets && applyResult.openHandTargets.length > 0) {
            const firstTarget = applyResult.openHandTargets[0];
            const ohAuto = firstTarget.action;
            const saveDc = buildSaveDc(ohAuto, playerStats);
            setModalState({
                openHandFromFlurry: {
                    targets: applyResult.openHandTargets,
                    saveDc,
                    currentIndex: 0,
                    popupHtml: applyResult.payload,
                },
            });
            return;
        }

        if (applyResult?.type === 'popup') {
            setPopupHtml(applyResult.payload);
        }
    };

    const executeFlurryWithHealing = async ({ action, playerStats, campaignName, mapName, numAttacks, distribution, healingTarget }) => {
        const applyResult = await applyFlurryOfBlows({ action, playerStats, campaignName, _mapName: mapName, distribution, numAttacks, healingTarget });
        if (!applyResult) return;

        if (applyResult.handOfHarmSavePromises && applyResult.handOfHarmSavePromises.length > 0) {
            try {
                await Promise.all(applyResult.handOfHarmSavePromises);
            } catch (e) {
                console.error('[useModalHandlers] Error waiting for Hand of Harm saves:', e);
            }
        }

        if (applyResult.openHandTargets && applyResult.openHandTargets.length > 0) {
            const firstTarget = applyResult.openHandTargets[0];
            const ohAuto = firstTarget.action;
            const saveDc = buildSaveDc(ohAuto, playerStats);
            setModalState({
                openHandFromFlurry: {
                    targets: applyResult.openHandTargets,
                    saveDc,
                    currentIndex: 0,
                    popupHtml: applyResult.payload,
                },
            });
            return;
        }

        if (applyResult?.type === 'popup') {
            setPopupHtml(applyResult.payload);
        }
    };

    const executeFlurryWithoutHealing = async ({ action, playerStats, campaignName, mapName, numAttacks, distribution }) => {
        const applyResult = await applyFlurryOfBlows({ action, playerStats, campaignName, _mapName: mapName, distribution, numAttacks });
        if (!applyResult) return;

        if (applyResult.openHandTargets && applyResult.openHandTargets.length > 0) {
            const firstTarget = applyResult.openHandTargets[0];
            const ohAuto = firstTarget.action;
            const saveDc = buildSaveDc(ohAuto, playerStats);
            setModalState({
                openHandFromFlurry: {
                    targets: applyResult.openHandTargets,
                    saveDc,
                    currentIndex: 0,
                    popupHtml: applyResult.payload,
                },
            });
            return;
        }

        if (applyResult?.type === 'popup') {
            setPopupHtml(applyResult.payload);
        }
    };

    const handleFlurryOfBlowsSkip = () => {
        setModalState({ flurryOfBlowsModal: null });
    };

    const handleOpenHandFromFlurryConfirm = async (result) => {
        const openHandState = modalState.openHandFromFlurry;
        if (!openHandState) return;

        const { targets, saveDc, currentIndex, popupHtml } = openHandState;
        const currentTarget = targets[currentIndex];
        if (!currentTarget) return;

        // Host latch (fixpass#481 sibling 2): a re-click during the host-side
        // await below must not re-dispatch against the same target (double
        // effect rows + double save prompt + double log). Set before the await;
        // the finally deletes it on settle — resolve OR reject (honest unlatch,
        // #481/#485 doctrine): the progression after a resolve is unchanged,
        // and a reject leaves this same target retryable. The entry's value is
        // the skip-during-await mark (fixpass#488R Face 2) — checked below.
        if (openHandFromFlurryInFlight.has(openHandState)) return;
        const inFlight = { superseded: false };
        openHandFromFlurryInFlight.set(openHandState, inFlight);

        try {
            const { action, playerStats: ps, campaignName: cn } = currentTarget;

            // fixpass#1073 — ruling #34(i): the characters roster rides the
            // confirm argument (CharActionModals has `characters`; this hook has
            // no such prop) so applyOpenHandTechnique's Topple→Prone immunity
            // gate can consult the oracle. Absent → the oracle's honest
            // roster-miss degrade (not immune), never a fabricated face.
            const applyRes = await applyOpenHandTechnique({
                action, playerStats: ps, campaignName: cn,
                targetName: currentTarget.targetName, selectedOptionName: result.optionName, saveDc,
                characters: result.characters,
            });

            // Skip-during-await (fixpass#488R Face 2): a skip that fired while
            // this await was in flight marked the entry superseded — it already
            // advanced the lane by reading the FRESH state object. This
            // closure's nextIndex is stale (identical after ONE skip; a DOUBLE
            // skip mid-await would REGRESS the index), so the late resolve
            // writes NOTHING: the effect rows + save-outcome log were committed
            // during the await, and progression belongs to whoever read fresh
            // state at call time.
            if (inFlight.superseded) return;

            const nextIndex = currentIndex + 1;
            if (nextIndex < targets.length) {
                setModalState({
                    openHandFromFlurry: {
                        targets,
                        saveDc,
                        currentIndex: nextIndex,
                        popupHtml,
                    },
                });
            } else {
                setModalState({ openHandFromFlurry: null });
                if (applyRes?.type === 'popup') {
                    setPopupHtml(applyRes.payload);
                }
            }
        } finally {
            openHandFromFlurryInFlight.delete(openHandState);
        }
    };

    const handleOpenHandFromFlurrySkip = () => {
        const openHandState = modalState.openHandFromFlurry;
        if (!openHandState) return;

        // A confirm awaiting against this exact state object (setModalState
        // has not fired yet, so this IS the object its closure captured): mark
        // it superseded so the late resolve cannot write a stale-closure index
        // over this advance (fixpass#488R Face 2 — single skip: identical-value
        // rewrite; double skip: regression). No confirm in flight → plain advance.
        const inFlight = openHandFromFlurryInFlight.get(openHandState);
        if (inFlight) inFlight.superseded = true;

        const { targets, saveDc, currentIndex, popupHtml } = openHandState;
        const nextIndex = currentIndex + 1;

        if (nextIndex < targets.length) {
            setModalState({
                openHandFromFlurry: {
                    targets,
                    saveDc,
                    currentIndex: nextIndex,
                    popupHtml,
                },
            });
        } else {
            setModalState({ openHandFromFlurry: null });
            if (popupHtml) {
                setPopupHtml(popupHtml);
            }
        }
    };

    return {
        handleMasteryClose,
        handleWeaponMasteryChoice,
        handleDivineFuryDamageType,
        handleDivineFurySkip,
        handleGenericDamageTypeChoice,
        handleGenericDamageTypeSkip,
        handleDamageTypeModifierChoice,
        handleDamageTypeModifierSkip,
        handleEnhancedUnarmedChoice,
        handleEnhancedUnarmedSkip,
        handleFeatureChoiceConfirm,
        handleFeatureChoiceSkip,
        handleConstellationSelect,
        handleWeaponKindMasteryClose,
        handleFlurryOfBlowsConfirm,
        handleFlurryOfBlowsSkip,
        handleOpenHandFromFlurryConfirm,
        handleOpenHandFromFlurrySkip,
    };
}
