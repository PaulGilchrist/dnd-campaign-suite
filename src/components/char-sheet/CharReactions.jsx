import React from 'react'
import { assertCanAct } from '../../services/combat/assertCanAct.js'
import { chargeSlot } from '../../services/combat/chargeEconomy.js'
import Popup from '../common/popup.jsx'
import SpellDetailPopup from './char-spells/SpellDetailPopup.jsx'
import MetamagicPopup from './popups/MetamagicPopup.jsx'
import ArcaneWardRestoreModal from './modals/arcane/ArcaneWardRestoreModal.jsx'
import BastionOfLawSpendModal from './modals/divine/BastionOfLawSpendModal.jsx'
import SecondaryTargetModal from './modals/shared/SecondaryTargetModal.jsx'
import BendFateModal from './modals/BendFateModal.jsx'
import BoonFateModal from './modals/BoonFateModal.jsx'
import StepsOfTheFeyTauntModal from './modals/StepsOfTheFeyTauntModal.jsx'
import SearingVengeanceModal from './modals/SearingVengeanceModal.jsx'
// #38 (owner-ordered W-BUILDS resume-wiring): the RESUME-family pause hosts —
// the seam's routePauseState routes tacticalMaster/shieldBash configs (wired
// onConfirm/onClose legs) into this lane's modalState; the whole-config spread
// fulfills them (the owner ruling 2026-12-19 :1121 idiom — CharActions.jsx:218
// twin). tacticalMaster: the weapon-OA face; shieldBash: the Reactive-Spell
// face (the #38 trace — noSavePath stamps no OA marker).
import TacticalMasterModal from './modals/TacticalMasterModal.jsx'
import ShieldBashChoiceModal from './modals/ShieldBashChoiceModal.jsx'
import { getReactionSpellNames, applyPotentSpellcasting } from '../../services/ui/spellSectionUtils.js'
import { castableRowTestId } from '../../services/shared/castableRowTestId.js'
import { getCategories } from '../../services/character/featureCategories.js'
import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { buildFeatureDetailHtml } from '../../hooks/combat/useActionPopup.js'
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js'
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js'
import { OPPORTUNITY_ATTACK, MELEE_REACH_FEET } from '../../services/combat/baseCombatActions.js'
import { clearPendingOa, findPendingOaFor, isPendingOaLive, buildOaResolutionLog, buildSpeedyOaDisadvantageReason, buildSpeedyOaDisadvantageLog } from '../../services/combat/pendingOpportunityAttacks.js'
import { hasAutomation, hasSpeedyOpportunityDisadvantage } from '../../services/combat/automation/automationService.js'
import { getCombatContext, getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js'
import { useRuntimeValue, getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { executeHandler, confirmSearingVengeance, skipSearingVengeance } from '../../services/automation/index.js'
import { createSaveListener } from '../../services/automation/common/savePrompt.js'
import { logFeatureRefusal } from '../../services/automation/common/refusalLog.js'
import { addEntry } from '../../services/ui/logService.js'
import { addExpiration } from '../../services/rules/effects/expirations.js'
import { twistDurationToExpiry } from '../../services/automation/handlers/class-ranger/beguilingTwistHandler.js'
import { applyWarCasterReaction } from '../../services/automation/handlers/reactions/reactionSpellHandler.js'
import { applyInspiringMovement } from '../../services/automation/handlers/reactions/reactionBonusHandler.js'
import { normalizeAutoDamage, resolveAttackDamageStandalone } from './useAttackDamageResolution.js'
import { useSpellMetamagicFlow } from '../../hooks/combat/useSpellMetamagicFlow.js'
import { useSpellUpcastFlow } from '../../hooks/combat/useSpellUpcastFlow.js'
import { useSpellPositionResolver } from '../../hooks/combat/useSpellPositionResolver.js';
import { useSpellCastExecutor } from '../../hooks/combat/useSpellCastExecutor.js';
import { buildAttackContext } from '../../services/automation/contextBuilder.js';
import { applyAttackFeatureContext } from './CharActions.attackFeatureContext.js';
import { resolveSpellDamageAtLevel, isAutoHitSpell, isHealOnlySpell, resolveHealExpression } from '../../services/rules/core/spellDamageUtils.js'
import { signFormatter } from '../../services/ui/formatUtils.js';
import './CharActions.css'
import SectionGuide from './SectionGuide.jsx';

const REACTION_MODAL_KEYS = {
    arcaneWardRestore: 'arcaneWardRestoreModal',
    inspiringMovementAlly: 'inspiringMovementAllyModal',
    beguilingTwist: 'beguilingTwistModal',
    bastionOfLawSpend: 'bastionOfLawSpendModal',
    bendFateChoice: 'bendFateModal',
    boonFateChoice: 'boonFateModal',
    deflectRedirect: 'deflectRedirectModal',
    stepsOfTheFeyTaunt: 'stepsOfTheFeyTauntModal',
    energyRedirection: 'energyRedirectionModal',
    commandingPresenceReaction: 'commandingPresenceReactionModal',
};

// #24 (owner ruling 2026-12-20 — W-REACTION wave): the modal results whose
// CONFIRM is wired through THIS host (a handle*Confirm / onConfirm callback
// below) — these lanes DEFER the reaction charge to their confirm seam
// (cancel/skip/dismiss leaves the reaction unspent). Every other modal face
// keeps the charge at open, exactly as today: the self-applying modals
// (bendFateChoice / boonFateChoice / stepsOfTheFeyTaunt / arcaneWardRestore —
// the confirm lives INSIDE the modal component, no host callback) and any
// unrecognized modalName (applyAutomationModalResult renders the
// feature-detail fallback — no picker opens). Wiring those confirm seams is
// a follow-on (the modal component files are outside this ruling's fence).
const HOST_WIRED_CONFIRM_MODAL_NAMES = new Set([
    'deflectRedirect',
    'energyRedirection',
    'commandingPresenceReaction',
    'searingVengeance',
    'inspiringMovementAlly',
    'beguilingTwist',
    'bastionOfLawSpend',
]);

function appendDynamicReactions(reactions, playerStats, activeBuffs, pwhStance) {
    // Add automation reactions from playerStats.automation.reactions (e.g., Commanding Presence reaction)
    const automationReactions = playerStats.automation?.reactions || [];
    for (const auto of automationReactions) {
        const featureName = auto.name || auto.type;
        if (featureName && !reactions.find(r => r.name === featureName)) {
            reactions.push({
                name: featureName,
                description: auto.description || '',
                automation: { ...auto },
            });
        }
    }

    // Add dynamic reactions from active buffs (e.g., Revivification from Rage of the Gods)
    for (const buff of activeBuffs) {
        if (buff.reactionSave && !reactions.find(r => r.name === 'Revivification')) {
            reactions.push({
                name: 'Revivification',
                description: 'When a creature within 30 feet of you would drop to 0 Hit Points, you can take a Reaction to expend a use of your Rage to instead change the target\'s Hit Points to a number equal to your Barbarian level.',
                automation: {
                    type: 'revivification',
                    reactionSave: buff.reactionSave,
                },
            });
        }
    }

    // Add Stand reaction from Power Word Heal
    if (pwhStance && !reactions.find(r => r.name === 'Stand (Power Word Heal)')) {
        reactions.push({
            name: 'Stand (Power Word Heal)',
            description: 'You can use your Reaction to stand up.',
        });
    }
}

// Add Bastion of Law ward reaction if active — replace the action entry
// with the spend variant so clicking it triggers handleSpendDice (SPEND
// modal) instead of handleBastionOfLaw (CREATE modal).
function applyBastionOfLawReaction(reactions, wardActive, wardDice) {
    if (!wardActive || wardDice.length === 0) return;
    const bastionReaction = {
        name: 'Bastion of Law',
        description: `Ward active (${wardDice.length}d8 remaining). Click when you take damage to spend dice and reduce damage.`,
        automation: {
            type: 'bastion_of_law_spend',
        },
    };
    const existingIdx = reactions.findIndex(r => r.name === 'Bastion of Law');
    if (existingIdx !== -1) {
        reactions[existingIdx] = bastionReaction;
    } else {
        reactions.push(bastionReaction);
    }
}

function refreshTrackedReactionDescriptions(reactions, playerStats) {
    // Update Stone's Endurance description based on remaining uses
    const stonesEnduranceCurrent = getRuntimeValue(playerStats.name, 'stonesEnduranceUses');
    const stonesEnduranceUses = stonesEnduranceCurrent != null ? stonesEnduranceCurrent : (playerStats._trackedResources?.stonesEnduranceUses?.current ?? 0);
    const stonesEnduranceReaction = reactions.find(r => r.name === "Stone's Endurance");
    if (stonesEnduranceReaction) {
        stonesEnduranceReaction.description = stonesEnduranceUses > 0
            ? `When you take damage, you can take a Reaction to roll 1d12 + CON modifier and heal up to that amount (capped at damage taken). ${stonesEnduranceUses} uses remaining. Recharges on a Long Rest.`
            : 'No uses remaining. Uses will reset on the next Long Rest.';
    }

    // Update Storm's Thunder description based on remaining uses
    const stormsThunderCurrent = getRuntimeValue(playerStats.name, 'stormsThunderUses');
    const stormsThunderUses = stormsThunderCurrent != null ? stormsThunderCurrent : (playerStats._trackedResources?.stormsThunderUses?.current ?? 0);
    const stormsThunderReaction = reactions.find(r => r.name === "Storm's Thunder");
    if (stormsThunderReaction) {
        stormsThunderReaction.description = stormsThunderUses > 0
            ? `When you take damage from a creature within 60 feet of you, you can take a Reaction to deal 1d8 thunder damage to that creature. ${stormsThunderUses} uses remaining. Recharges on a Long Rest.`
            : 'No uses remaining. Uses will reset on the next Long Rest.';
    }
}

// Build the reactions list + reaction-spells list immutably from playerStats,
// active buffs, and dynamic buff/stance grants. Returns the entries the
// component renders plus the click-through reaction spells.
function buildReactions({ playerStats, activeBuffs, pwhStance, wardActive, wardDice }) {
    const reactions = [...(playerStats.reactions || [])];

    appendDynamicReactions(reactions, playerStats, activeBuffs, pwhStance);
    applyBastionOfLawReaction(reactions, wardActive, wardDice);
    refreshTrackedReactionDescriptions(reactions, playerStats);

    const reactionSpellNames = getReactionSpellNames(playerStats);
    let reactionSpells = [];
    // fix#148: guard the inner array, not just the container. Persisted disk census
    // shows slot-only containers (test-campaign HeroesFeastBard.json has
    // spell_slots_level_1..9 with no spells key) and store round-trips can carry
    // { spells: null }; both crashed here pre-fix (.spells.length TypeError,
    // pinned RED in CharReactions.rendering.test.jsx). Absent/null/[] all reach the
    // same UI outcome — section omitted by the reactionSpells.length>0 guard below —
    // so absent is treated as none, silent, per fix#40 precedent and the house
    // ?.spells treatment (spellSectionUtils.js:53, formatUtils.js:19).
    if (playerStats.spellAbilities?.spells?.length > 0) {
        reactionSpells = playerStats.spellAbilities.spells.filter(spell => reactionSpellNames.has(spell.name));
    }
    // Add base reactions to reaction list
    if (!reactions.find((reaction) => reaction.name === OPPORTUNITY_ATTACK.name)) {
        reactions.push(OPPORTUNITY_ATTACK);
    }

    return { reactions, reactionSpells };
}

function RedirectForceModals({ modalState, handleRedirectConfirm, handleRedirectSkip, handleEnergyRedirectionConfirm, handleEnergyRedirectionSkip }) {
    return (
        <>
            {modalState.deflectRedirectModal && (
                <SecondaryTargetModal
                    title={modalState.deflectRedirectModal.title}
                    targets={modalState.deflectRedirectModal.targets}
                    confirmLabel={modalState.deflectRedirectModal.confirmLabel || 'Redirect Force'}
                    confirmIcon={modalState.deflectRedirectModal.confirmIcon || 'fa-bolt'}
                    featureDescription={modalState.deflectRedirectModal.featureDescription}
                    description={modalState.deflectRedirectModal.description}
                    onTargetSelected={handleRedirectConfirm}
                    onSkip={handleRedirectSkip}
                />
            )}
            {modalState.energyRedirectionModal && (
                <SecondaryTargetModal
                    title={modalState.energyRedirectionModal.title}
                    targets={modalState.energyRedirectionModal.targets}
                    confirmLabel={modalState.energyRedirectionModal.confirmLabel || 'Redirect'}
                    confirmIcon={modalState.energyRedirectionModal.confirmIcon || 'fa-bolt'}
                    featureDescription={modalState.energyRedirectionModal.featureDescription}
                    description={modalState.energyRedirectionModal.description}
                    onTargetSelected={handleEnergyRedirectionConfirm}
                    onSkip={handleEnergyRedirectionSkip}
                />
            )}
        </>
    );
}

function ReactiveSpellPicker({ reactiveSpellEligible, onPick, onDismiss }) {
    return (
        <Popup onClickOrKeyDown={onDismiss}>
            <div className="dice-roll-result">
                <div className="dice-roll-header">
                    <i className="fa-solid fa-wand-magic-sparkles"></i>Reactive Spell
                </div>
                <div>Select a single target spell with casting time of 1 action to cast as a reaction:</div>
                <div className="reactive-spell-list">
                    {[...reactiveSpellEligible].sort((a, b) => a.name.localeCompare(b.name)).map((spellData) => (
                        <div key={spellData.name} className="clickable reactive-spell-row"
                            onClick={(e) => {
                                e.stopPropagation();
                                onPick(spellData);
                            }}>
                            <span>{spellData.name}</span>
                        </div>
                    ))}
                </div>
            </div>
        </Popup>
    );
}

function ReactionModals({ modalState, playerStats, campaignName, mapName, characters, setModalState, setPopupHtml, h }) {
    return (
        <>
            {modalState.arcaneWardRestoreModal && (
                <ArcaneWardRestoreModal
                    {...modalState.arcaneWardRestoreModal}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    onClose={() => setModalState({ arcaneWardRestoreModal: null })}
                />
            )}
            {modalState.inspiringMovementAllyModal && (
                <SecondaryTargetModal
                    title="Inspiring Movement — Choose Ally"
                    targets={modalState.inspiringMovementAllyModal.creatureTargets}
                    confirmLabel="Move"
                    confirmIcon="fa-person-walking"
                    featureDescription="Both you and the chosen ally move up to half your Speeds without provoking Opportunity Attacks."
                    onTargetSelected={h.handleInspiringMovementConfirm}
                    onSkip={() => h.handleInspiringMovementConfirm(null)}
                />
            )}
            {modalState.beguilingTwistModal && (
                <SecondaryTargetModal
                    title="Beguiling Twist — Choose Target"
                    targets={modalState.beguilingTwistModal.targets}
                    confirmLabel="Force Save"
                    confirmIcon="fa-wand-sparkles"
                    featureDescription={`Target must make a WIS save (DC ${modalState.beguilingTwistModal.saveDc}) or be ${modalState.beguilingTwistModal.conditionKey} for 1 minute.`}
                    onTargetSelected={h.handleBeguilingTwistConfirm}
                    onSkip={() => h.handleBeguilingTwistConfirm(null)}
                />
            )}
            {modalState.bastionOfLawSpendModal && (
                <BastionOfLawSpendModal
                    {...modalState.bastionOfLawSpendModal}
                    playerName={playerStats.name}
                    campaignName={campaignName}
                    onClose={() => setModalState({ bastionOfLawSpendModal: null })}
                    onConfirm={async (diceToSpend, rollResultData) => {
                        // #24 (owner ruling 2026-12-20 — W-REACTION): the CONFIRM
                        // seam — the reaction charge lands here; closing the
                        // modal without confirming leaves the reaction unspent.
                        chargeSlot({ creatureName: playerStats.name, bucket: 'reaction', campaignName });
                        const action = {
                            automation: { type: 'bastion_of_law_spend' },
                            numDice: diceToSpend,
                            preRollResult: rollResultData,
                        };
                        const result = await executeHandler(action, playerStats, campaignName, mapName, characters);
                        if (result) {
                            if (result.type === 'popup') {
                                setPopupHtml(result.payload);
                            }
                            if (result.type === 'modal') {
                                setModalState({ bastionOfLawSpendModal: result.payload });
                            }
                        }
                    }}
                />
            )}
            {modalState.bendFateModal && (
                <BendFateModal
                    {...modalState.bendFateModal}
                    onClose={() => setModalState({ bendFateModal: null })}
                />
            )}
            {modalState.boonFateModal && (
                <BoonFateModal
                    {...modalState.boonFateModal}
                    onClose={() => setModalState({ boonFateModal: null })}
                />
            )}
            <RedirectForceModals modalState={modalState} handleRedirectConfirm={h.handleRedirectConfirm} handleRedirectSkip={h.handleRedirectSkip} handleEnergyRedirectionConfirm={h.handleEnergyRedirectionConfirm} handleEnergyRedirectionSkip={h.handleEnergyRedirectionSkip} />
            {modalState.stepsOfTheFeyTauntModal && (
                <StepsOfTheFeyTauntModal
                    {...modalState.stepsOfTheFeyTauntModal}
                    onClose={() => setModalState({ stepsOfTheFeyTauntModal: null })}
                />
            )}
            {modalState.searingVengeanceModal && (
                <SearingVengeanceModal
                    creatureTargets={modalState.searingVengeanceModal.creatureTargets}
                    onConfirm={h.handleSearingVengeanceConfirm}
                    onSkip={h.handleSearingVengeanceSkip}
                />
            )}
            {modalState.commandingPresenceReactionModal && (
                <SecondaryTargetModal
                    title={modalState.commandingPresenceReactionModal.title}
                    targets={modalState.commandingPresenceReactionModal.targets}
                    confirmLabel={modalState.commandingPresenceReactionModal.confirmLabel || 'Force Save'}
                    confirmIcon={modalState.commandingPresenceReactionModal.confirmIcon || 'fa-wand-sparkles'}
                    featureDescription={modalState.commandingPresenceReactionModal.featureDescription}
                    description={modalState.commandingPresenceReactionModal.description}
                    onTargetSelected={h.handleCommandingPresenceConfirm}
                    onSkip={h.handleCommandingPresenceSkip}
                />
            )}
            {modalState.secondaryTargetModal && (
                // #819 follow-on (owner ruling 2026-12-19 BATCH 4): the standalone
                // damage seam routes the cantrip temp-HP picker config here (the
                // Reactive-Spell lane's cantripBonuses pause) — the picker's wired
                // faces close through this same setModalState and resume the paused
                // pipeline. Whole-config spread: the owner ruling 2026-12-19 (:1121)
                // fulfillment idiom (CharActions.jsx:218 twin) — no per-field list
                // that could silently drop a config face.
                <SecondaryTargetModal {...modalState.secondaryTargetModal} />
            )}
            {modalState.divineFuryChoice && (
                // B4-8 (owner ruling 2026-12-20 — standalone-pause-subclass-census):
                // the CharReactions opportunity-attack lane's divineFury pause —
                // Path of the Zealot lv3+ while raging (2024/classes.json:1120, the
                // ONLY shipped first_hit_while_raging ' or ' row) — fired
                // PRE-proceedToDamage, so while unwired it stranded the ENTIRE OA
                // damage (the pipeline paused at automationBonuses). The seam's
                // synthesis face (buildDivineFuryPayload) rides the wired
                // onChoose/onSkip; the type buttons parse the producer's
                // data-driven damageType ('Necrotic or Radiant'). Global sp-* CSS
                // only (no inline styles) — sp-actions is the existing flex row.
                <div className="sp-overlay">
                    <div className="sp-modal">
                        <div className="sp-header">
                            <i className="fa-solid fa-bolt"></i> Divine Fury — Damage Type
                        </div>
                        <div className="sp-body">
                            <p>Choose the damage type for this hit:</p>
                            <div className="sp-actions">
                                {modalState.divineFuryChoice.damageType.split(' or ').map((type) => (
                                    <button key={type} className="sp-roll-btn" onClick={() => modalState.divineFuryChoice.onChoose(type)}>
                                        {type}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="sp-actions">
                            <button className="sp-dismiss-btn" onClick={modalState.divineFuryChoice.onSkip}>Skip</button>
                        </div>
                    </div>
                </div>
            )}
            {modalState.damageTypeChoice && (
                // B4-8 — the damageTypeChoice synthesis pause (three producer
                // faces: the generic weapon-hit bonus / the damage-type modifier /
                // the unarmed rider — routed INSIDE buildDamageTypeChoicePayload by
                // the pause-snapshot key). The OA lane's Cleric/Druid ' or '
                // weapon-hit rows (Blessed/Elemental Strikes) + the Monk Empowered
                // Strikes / Unarmed Fighting unarmed faces fired PRE-proceedToDamage
                // and stranded the ENTIRE OA damage while unwired. Title + type
                // buttons are the producer's data-driven payload; the wired
                // onChoose/onSkip carry the face routing + latch stamps.
                <div className="sp-overlay">
                    <div className="sp-modal">
                        <div className="sp-header">
                            <i className="fa-solid fa-bolt"></i> {modalState.damageTypeChoice.title}
                        </div>
                        <div className="sp-body">
                            <p>Choose the damage type for this hit:</p>
                            <div className="sp-actions">
                                {modalState.damageTypeChoice.types.map((type) => (
                                    <button key={type} className="sp-roll-btn" onClick={() => modalState.damageTypeChoice.onChoose(type)}>
                                        {type}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="sp-actions">
                            <button className="sp-dismiss-btn" onClick={modalState.damageTypeChoice.onSkip}>Skip</button>
                        </div>
                    </div>
                </div>
            )}
            {/* #38 — the RESUME-family hosts render unconditionally-mounted with
                their own key gating (extraction keeps this function under the
                complexity ratchet — the rationale lives on the component below).
                P2-07 fix: this was BARE `//` text inside the fragment, so JSX
                rendered the comment literally on the sheet — owner-caught. */}
            <ResumeFamilyPauseModals
                tacticalMasterPending={modalState.tacticalMasterPending}
                shieldBashModal={modalState.shieldBashModal}
                characters={characters}
            />
        </>
    );
}

// #38 (owner-ordered W-BUILDS resume-wiring): the RESUME-family pause hosts on
// the CharReactions lanes. Both fire POST-proceedToDamage (the hit's damage has
// ALREADY landed), so while unwired they stranded the DOWNSTREAM chain (the
// mastery rider / Topple confirm, or the post-bash steps, never ran). The seam's
// payloads are self-contained — buildTacticalMasterPayload / buildShieldBashPayload
// ride the wired onConfirm/onClose legs (close + apply + resume the paused chain
// through the per-call resumeAttackPipeline) — so each host is a pure whole-config
// spread (the owner ruling 2026-12-19 :1121 fulfillment idiom, the
// secondaryTargetModal host twin above).
// - tacticalMasterPending: the weapon-OA face (buildOpportunityAttackRollOptions
//   forwards the weapon-row name; the step has no OA gate).
// - shieldBashModal: the Reactive-Spell face (the #38 trace — noSavePath stamps NO
//   isOpportunityAttack, so a Shield Master + shield casting a no-save melee
//   cantrip as a reaction reaches the shieldBashRider step).
// fixpass#1075 — ruling #34(i): the characters roster threads to the
// ShieldBashChoiceModal prop (the #1073 CharActionModals shape) so the Prone
// leg's condition-immunity gate can read the target; TacticalMasterModal
// imposes no condition and stays unthreaded.
function ResumeFamilyPauseModals({ tacticalMasterPending, shieldBashModal, characters }) {
    return (
        <>
            {tacticalMasterPending && <TacticalMasterModal {...tacticalMasterPending} />}
            {shieldBashModal && <ShieldBashChoiceModal {...shieldBashModal} characters={characters} />}
        </>
    );
}

// W-COND-OA #30 fold idiom (owner ruling 2026-12-20 — the attacker-own-
// condition face): the sheet's net condition attack mode folds into forcedMode
// — 'normal'/absent → undefined (byte-identical to the pre-fix shape; the
// CharSpells header-chip idiom, one helper for both #30 lanes).
function foldConditionAttackMode(mode) {
    return mode !== 'normal' ? mode : undefined;
}

// fix#344(a): the hit chip dispatches through the SAME SP-109 gate the canonical
// paths use — isSlowed/refuseSlowedReaction (:456-469, threaded in via props :878-879,
// name-cell precedent :345, handleReactionClick precedent :478-481). cannotAct folds
// through the shared assertCanAct popup lane (RB-1115: loud reason denial, zero
// rolls). Reuse, no reimplementation.
function renderReactionSpellHitCell({ spell, playerStats, campaignName, cannotAct, autoHit, isSpellAtk, hasAttackType, resolvedDamage, damageType, rollAttack, isSlowed, refuseSlowedReaction, setPopupHtml, conditionAttackMode }) {
    if (autoHit) return <div></div>;
    if (isSpellAtk) {
        if (!hasAttackType) return <div></div>;
        return <div className={"clickable" + (cannotAct ? " disabled-attack" : "")} aria-label={`${spell.name} reaction attack roll`} onClick={() => {
            if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'reaction', cannotAct, setPopupHtml, source: 'reaction-spell-hit-cell' }).allowed) return;
            if (isSlowed()) { refuseSlowedReaction(spell.name); return; }
            const attackItem = { ...spell, type: 'Reaction', hitBonus: playerStats.spellAbilities?.toHit, saveDc: null, saveType: null, saveSuccess: null, damage: resolvedDamage, damageType };
            // W-COND-OA #30 (owner ruling 2026-12-20): the attacker-own-condition
            // face FOLDS here (foldConditionAttackMode — a blinded attacker's
            // reaction spell attack rolls at disadvantage, RAW: conditions apply
            // to ALL attack rolls), matching the cast lane's conditionAttackMode
            // fold. The pre-fix `forcedMode: undefined` pin skipped it.
            rollAttack(attackItem.name, attackItem.hitBonus, { forcedMode: foldConditionAttackMode(conditionAttackMode) });
        }}>{signFormatter.format(playerStats.spellAbilities?.toHit)}</div>;
    }
    return <div className="save-dc-display">DC {playerStats.spellAbilities?.saveDc} {spell.dc?.dc_type}</div>;
}

function ReactionSpellRow({ spell, playerStats, campaignName, cannotAct, rollAttack, gateMetamagic, getReactionSpellDamageDisplay, isSlowed, refuseSlowedReaction, setSelectedSpell, setPopupHtml, conditionAttackMode }) {
    const damageType = typeof spell.damage === 'string' ? '' : (spell.damage?.damage_type || '');
    // fixpass#300 (#22): heal-ONLY rows display the heal expression; a
    // damage+heal row (Vampiric Touch) displays its DAMAGE formula and rolls
    // its authored attack — the 'half_damage' heal is a post-damage
    // capability, not the row's display face.
    const resolvedDamage = isHealOnlySpell(spell)
        ? resolveHealExpression(spell, playerStats.level, playerStats.spellAbilities?.modifier || 0)
        : resolveSpellDamageAtLevel(spell, playerStats.level);
    const autoHit = isAutoHitSpell(spell);
    const isSpellAtk = !spell.dc;
    const hasAttackType = spell.attack_type != null && spell.attack_type !== '';
    return <React.Fragment>
        <div className='left clickable' data-testid={castableRowTestId(spell.name)} onClick={() => {
            if (isSlowed()) { refuseSlowedReaction(spell.name); return; }
            setSelectedSpell(spell);
        }}>{spell.name}</div>
        <div>{spell.level === 0 ? 'Cantrip' : spell.level}</div>
        <div>{spell.range}</div>
        {renderReactionSpellHitCell({ spell, playerStats, campaignName, cannotAct, autoHit, isSpellAtk, hasAttackType, resolvedDamage, damageType, rollAttack, isSlowed, refuseSlowedReaction, setPopupHtml, conditionAttackMode })}
        <div className={resolvedDamage ? "clickable" : ""} aria-label={resolvedDamage ? `${spell.name} reaction damage roll` : undefined} onClick={() => {
            // RB-1115: cannotAct folds through the shared assertCanAct popup lane
            // (loud reason denial, zero cast).
            // fix#344(a): SP-109 gate parity with the name cell above — the damage chip
            // routes through the same isSlowed/refuseSlowedReaction gate, refused loudly.
            if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'reaction', cannotAct, setPopupHtml, source: 'reaction-spell-damage-cell' }).allowed) return;
            if (isSlowed()) { refuseSlowedReaction(spell.name); return; }
            // SINGLE ENTRY POINT for reaction spell casting:
            // gateMetamagic is the single entry point (calls prepareSpellCast → spell slots, concentration)
            // NEVER call reactionCastAction, castAction, or executeSpellCast directly from JSX onClick handlers.
            gateMetamagic(spell, {});
        }}>{getReactionSpellDamageDisplay(spell)}</div>
        <div className='left'>{damageType || (isHealOnlySpell(spell) ? 'Healing' : 'Utility')}</div>
    </React.Fragment>;
}

// #24 (owner ruling 2026-12-20 — W-REACTION; complexity ratchet #295 — the
// fleet extraction idiom, the recordGateRefusal/matchesSupplementalTrigger
// twins): the Reactive-Spell picker face is the eligibleSpells popup; every
// other popup is a picker-less face. Decision-neutral predicate.
function isReactiveSpellPickerPopup(payload) {
    return Array.isArray(payload.eligibleSpells) && payload.eligibleSpells.length > 0;
}

function applyAutomationModalResult(result, reaction, { campaignName, characters, setModalState, setPopupHtml }) {
    const modalKey = REACTION_MODAL_KEYS[result.modalName];
    if (result.modalName === 'searingVengeance') {
        setModalState({ searingVengeanceModal: { ...result.payload, reaction, campaignName, characters } });
    } else if (modalKey) {
        setModalState({ [modalKey]: result.payload });
    } else {
        const html = buildFeatureDetailHtml(reaction);
        if (html) setPopupHtml(html);
    }
}

function buildProtectedRefusal(target, campaignName) {
    const targetNoOA = getRuntimeValue(target.name, 'inspiringMovementNoOA');
    // CLA-353: cs combatants carry no automation/passives (initiativeService.js:15-23),
    // so gate Tactical Shift (and any other no-OA source, e.g. Step of the Wind) on the
    // live campaign-level no_opportunity_attacks te instead of a dead passive lookup.
    const campaignTargetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const targetNoOATe = campaignTargetEffects.find(te => te.effect === 'no_opportunity_attacks'
        && (Array.isArray(te.target) ? te.target.includes(target.name) : te.target === target.name));
    if (!targetNoOA && !targetNoOATe) return null;
    const protector = targetNoOATe ? (targetNoOATe.source || 'Tactical Shift') : 'Inspiring Movement';
    return {
        html: `<b>Opportunity Attack</b><br/>${target.name} is protected by ${protector} and cannot be targeted by Opportunity Attacks right now.`,
        log: `Opportunity Attack refused — ${target.name} is protected by ${protector} and cannot be targeted by Opportunity Attacks.`,
    };
}

/** Holder-side OA denial — the per-lane MIRROR of the trigger-side predicate
 *  opportunityTrigger.defenderBlockedReason (#987 trigger face; module-private
 *  there and that file is frozen for this fix, so the mirror follows the #987
 *  precedent: the same strict both-carrier predicate the conditionEffects
 *  display fold uses, so the 'No OA' badge and every denial lane never
 *  diverge). Both defender-side no-OA carriers block the holder: the
 *  `cannot_make_opportunity_attacks` registry key (te.reason rides) AND the
 *  rider-lane `noOpportunityAttacks` boolean field (Open Hand Addle /
 *  Staggering Blow — owner ruling 4.7c). The mover-side `no_opportunity_attacks`
 *  (Disengage family, W-COND-OA #33 split) NEVER blocks the holder's own OA —
 *  its reader is buildProtectedRefusal above (the TARGET side). Strict
 *  `target === holderName` matching, byte-identical to the trigger predicate. */
function holderOaDenialReason(holderName, campaignName) {
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const rows = targetEffects.filter((e) => e && e.target === holderName);
    const te = rows.find((e) => e.effect === 'cannot_make_opportunity_attacks');
    if (te) return te.reason || 'A condition prevents opportunity attacks.';
    const denial = rows.find((e) => e.noOpportunityAttacks === true);
    if (denial) return denial.reason || 'A condition prevents opportunity attacks.';
    return null;
}

function buildOpportunityAttackRefusal(target, campaignName, playerName) {
    // #1024 (adjudication ledger cluster #24 — owner DECIDED, DISPATCH wave B):
    // the HOLDER-side OA denial on the free-press face. BOOK: a creature denied
    // OAs cannot take OAs — full stop, sheet-free-press included; the trigger
    // face already enforces both defender-side carriers (#987), this is the
    // same law at the sheet press. Holder first — it is the most fundamental
    // refusal (the trigger engine likewise checks block before economy).
    const holderDenied = holderOaDenialReason(playerName, campaignName);
    if (holderDenied) {
        return {
            html: `<b>Opportunity Attack</b><br/>${playerName} cannot make Opportunity Attacks right now — ${holderDenied}`,
            log: `Opportunity Attack refused — ${playerName} cannot make Opportunity Attacks: ${holderDenied}`,
        };
    }
    const protectedRefusal = buildProtectedRefusal(target, campaignName);
    if (protectedRefusal) return protectedRefusal;
    const targetManeuveringNoOA = getRuntimeValue(target.name, 'maneuveringStepNoOA');
    if (targetManeuveringNoOA) {
        const grantSource = getRuntimeValue(target.name, 'maneuveringStepNoOASource');
        if (!grantSource || grantSource === playerName) {
            return { html: `<b>Opportunity Attack</b><br/>${target.name} was granted Maneuvering Attack movement and cannot be targeted by Opportunity Attacks from ${grantSource || playerName} right now.` };
        }
    }
    // Speedy (Agile Movement) is deliberately NOT a refusal branch here: RAW
    // still allows the opportunity attack — it rolls with Disadvantage — so
    // withholding the reaction on an advisory popup would be rules-wrong
    // (bug-speedy-oa-disadvantage-inert). The fold lands on the roll options
    // instead (buildOpportunityAttackRollOptions).
    return null;
}

/** Refusal gate for an OA press, evaluated against the creature being attacked.
 *  A plain sheet press evaluates the sheet's armed target-select; a pending-
 *  trigger resolution (bug-monster-oa-resolution-auto-missed-by-melee-range-
 *  gate) passes the MARKED MOVER as explicit target — the marker pins the roll
 *  to the provoking mover, so the gate checks that mover, never a stale arming.
 *  Returns the resolved target name alongside the refusal so the SAME board
 *  lookup feeds the Speedy disadvantage fold (one getCombatContext per press). */
async function resolveOpportunityAttackRefusal(campaignName, playerName, explicitTargetName = null) {
    try {
        const cs = await getCombatContext(campaignName);
        if (!cs) return { refusal: null, targetName: null };
        const target = explicitTargetName
            ? (cs.creatures || []).find(c => c && c.name === explicitTargetName) || null
            : getTargetFromAttacker(cs, playerName);
        return {
            refusal: target ? buildOpportunityAttackRefusal(target, campaignName, playerName) : null,
            targetName: target?.name || null,
        };
    } catch (_e) { return { refusal: null, targetName: null }; }
}

/** 2024 Speedy feat (Agile Movement) consult for the OA press. The combatSummary
 *  creature row carries NO `automation` key (mount-merge keeps display fields
 *  only), so a hasPassiveEffect(row) read was permanently false — the pre-fix
 *  inert advisory. Consult the OA TARGET'S DERIVED stats through the campaign
 *  characters list — RAW: "Opportunity Attacks have Disadvantage against you"
 *  (the Speedy holder IS the OA's target — the mover in this lane's framing),
 *  the exact `character?.computedStats || character` lookup behind the
 *  Initiative "OA Disadv" badge (Initiative.jsx). A mover with no character
 *  file (a bestiary monster) has no derived passives to consult. Owner ruling
 *  4.7(b) trace (2026-12-21): renamed from `defenderHasSpeedyOaDisadvantage`
 *  — the consulted creature is the OA's TARGET, never the sheet-holder (this
 *  lane's marker/engine terminology reserves "defender" for the OA presser);
 *  the consult side was always RAW-correct, the old name taught the wrong
 *  role. */
function oaTargetHasSpeedyDisadvantage(targetName, characters) {
    if (!targetName) return false;
    const character = (characters || []).find(c => c && c.name === targetName);
    if (!character) return false;
    return hasSpeedyOpportunityDisadvantage(character.computedStats || character);
}

function pickOpportunityAttackRoll(playerStats) {
    const meleeAttacks = playerStats.attacks.filter(a => a.type === 'Action' && a.range === MELEE_REACH_FEET);
    return meleeAttacks.length > 0 ? meleeAttacks[0] : playerStats.attacks[0];
}

// No-fallback law (charter Class A) — the #1045-family row validator (the
// bonusActionAttackHandler.js house idiom): a valid attack row's string faces
// (damage type) must be present and non-blank; a corrupt/absent face refuses,
// never fabricates a default.
function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim() !== '';
}

// Class A corrupt-face helpers for the reaction attack_roll lane (hoisted —
// handleAutomationReaction's complexity budget). A typeless payload attack is
// corrupt-only: every reaction handler's attack payload derives from sheet
// attack rows (equipment.json census: every weapon declares damage_type;
// unarmed rows stamp 'Bludgeoning'). The refuse helper is the landed
// searingVengeanceHandler data-hole shape — loud console.error + refusal row +
// popup, ZERO writes (no charge, no roll).
function isTypelessAttackPayload(attack) {
    return !isNonEmptyString(attack?.damageType);
}

function refuseCorruptReactionAttack({ campaignName, reaction, playerStats, attack, setPopupHtml }) {
    console.error('[CharReactions] Refusing reaction attack roll — the payload attack carries no damageType (never fabricate):', attack?.name);
    logFeatureRefusal(campaignName, {
        featureName: reaction.name,
        characterName: playerStats.name,
        reason: 'damage_type_missing',
        why: `the attack row of '${reaction.name}' carries no damage type`,
    });
    setPopupHtml({ type: 'automation_info', name: reaction.name, description: `${reaction.name} refused: the attack row carries no damage type. Nothing spent.` });
}

/** An opportunity attack is a FULL melee weapon attack (bug-sheet-oa-hit-deals-
 *  no-damage): the damage stage in useLoggedDiceRoll is gated on exactly the
 *  autoDamageFormula trio, so both sheet OA press lanes must forward the chosen
 *  attack row's damage fields — same derivation as the attack_roll automation
 *  lane (result.payload `attack.damage || null` / `attack.name` / the row's
 *  OWN `attack.damageType`, validate-first-guarded at the OA press seams —
 *  the retired `|| 'Slashing'` fabrication tail is gone, Class A) and the
 *  fields the normal attack-row lane transports. A row with no authored damage
 *  honestly keeps formula null (no damage stage — the pre-fix face for that
 *  degenerate row). A row with no authored damageType is corrupt (equipment.
 *  json census: every weapon declares damage_type) — the OA press seams
 *  refuse it loudly BEFORE any write.
 *  When the defender holds the 2024 Speedy feat (Agile Movement) the press
 *  rolls with FORCED Disadvantage (bug-speedy-oa-disadvantage-inert) — the
 *  honest RAW face, visible as `mode:'disadvantage'` on the roll ledger and
 *  the `Disadv (…)` chip via the advantageReason channel. Without a Speedy
 *  defender the options object stays byte-identical to the pre-fix shape. */
function buildOpportunityAttackRollOptions(attackRoll, speedyTargetName = null) {
    return {
        forcedMode: speedyTargetName ? 'disadvantage' : undefined,
        ...(speedyTargetName ? { advantageReason: buildSpeedyOaDisadvantageReason(speedyTargetName) } : {}),
        isOpportunityAttack: true,
        autoDamageFormula: attackRoll.damage || null,
        autoDamageName: attackRoll.name,
        damageType: attackRoll.damageType,
    };
}

// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29): Beguiling Twist's
// redirect-condition clock resolves through twistDurationToExpiry (owned by
// beguilingTwistHandler.js, fix#31 family) at the top of
// handleBeguilingTwistConfirm — BEFORE the save listener and any state write.

function CharReactions({ playerStats, campaignName, cannotAct, mapName, characters, conditionAttackMode, conditionEffects }) {
    const { setPopupHtml } = useDiceRollPopup();
    // CharReactions owns its modal state locally (never prop-controlled).
    // Declared above the dice-roll lane: the autoDamageRoll closure below hands
    // this setter to resolveAttackDamageStandalone (#819 follow-on wiring).
    const [modalState, setModalState] = React.useState({});
    // #819 follow-on (owner ruling 2026-12-19 BATCH 4 — standalone-lane cantrip
    // picker): the Reactive-Spell lane CAN carry the cantrip temp-HP picker pause
    // (War Caster + lv14 Twilight Cleric Blessed Strikes — the only shipped
    // damage_bonus+options+tempHpExpression producer) — hand the damage seam the
    // lane's REAL setModalState so the pause routes to the ReactionModals
    // secondaryTargetModal host instead of stranding (the pre-fix `() => {}`
    // no-op rendered no picker and the cantrip damage never landed).
    const { rollAttack, rollDamage } = useLoggedDiceRoll(playerStats.name, campaignName, { characters, autoDamageSource: 'char-reactions', autoDamageRoll: async (autoDamage, isCrit) => {
            const { attack, ctx: ctxOverrides } = normalizeAutoDamage(autoDamage, isCrit, playerStats);
            await resolveAttackDamageStandalone(attack, ctxOverrides, { playerStats, campaignName, setPopupHtml, rollDamage, setModalState });
        } });
    const [selectedSpell, setSelectedSpell] = React.useState(null);
    const [reactiveSpellEligible, setReactiveSpellEligible] = React.useState(null);
    const [isReactiveSpellFlow, setIsReactiveSpellFlow] = React.useState(false);

    const activeBuffs = useRuntimeValue(playerStats?.name, 'activeBuffs', campaignName) ?? [];

    // Pending-trigger OA marker for THIS defender (bug-monster-oa-resolution-
    // auto-missed-by-melee-range-gate): armed by the token-move trigger, which
    // already adjudicated blockers and (economy on) charged the reaction. While
    // it stands, the sheet's OA row resolves THROUGH the marker — no second
    // charge, no spent-reaction denial, roll pinned to the marked mover.
    const pendingOa = findPendingOaFor(useRuntimeValue('campaign', 'pendingOAs', campaignName), playerStats.name);
    const oaResolvedRef = React.useRef(null);

    const pwhStance = useRuntimeValue(playerStats?.name, 'powerWordHealStandPermission', campaignName);

    const getReactionSpellDamageDisplay = React.useCallback((spell) => {
        if (isHealOnlySpell(spell)) {
            const spellCastingMod = playerStats.spellAbilities?.modifier || 0;
            return resolveHealExpression(spell, playerStats.level, spellCastingMod);
        }
        const resolved = resolveSpellDamageAtLevel(spell, playerStats.level);
        if (!resolved || spell.level !== 0) return resolved;
        return applyPotentSpellcasting(resolved, playerStats, campaignName);
    }, [playerStats, campaignName]);

    // Build reactions list immutably
    const wardActive = useRuntimeValue(playerStats?.name, 'bastionOfLawActive', campaignName);
    const wardDice = useRuntimeValue(playerStats?.name, 'bastionOfLawWardDice', campaignName) || [];
    const { reactions, reactionSpells } = buildReactions({ playerStats, activeBuffs, pwhStance, wardActive, wardDice });

    // SP-109: a slowed creature can't take Reactions.
    const isSlowed = () => {
        const conditions = getRuntimeValue(playerStats.name, 'activeConditions', campaignName) || [];
        return Array.isArray(conditions) && conditions.some(c => String(c).toLowerCase() === 'slow');
    };
    const refuseSlowedReaction = (reactionName) => {
        setPopupHtml(`<b>Reaction Blocked</b><br/>${playerStats.name} is Slowed and can't take Reactions.`);
        addEntry(campaignName, {
            type: 'automation',
            creatureName: playerStats.name,
            name: 'Slow',
            description: `${reactionName} blocked — ${playerStats.name} is Slowed and can't take Reactions.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[CharReactions:log-error]', e); });
    };

    // #24 (owner ruling 2026-12-20 — W-REACTION): the ONE reaction-charge
    // seam for this host. Picker-OPENING lanes (host-wired modal results +
    // the Reactive-Spell picker) charge at their CONFIRM — cancel/skip/
    // dismiss leaves the reaction unspent. Picker-less lanes charge at
    // RESOLVE (the Stand/OA idiom — the resolving click, unchanged from
    // today's dispatch charge). Enforcement-gated: chargeSlot is a zero-write
    // no-op while actionEconomy is off (chargeEconomy.js:39).
    const chargeReactionSlot = React.useCallback(
        () => chargeSlot({ creatureName: playerStats.name, bucket: 'reaction', campaignName }),
        [playerStats.name, campaignName]
    );

    // ledger #21 Design I (owner ruling — resolution-marked): the picker-less
    // popup face charges the reaction ONLY on the handler-stamped resolution
    // marker (`resolved: true`). Extracted as a file-local helper to hold
    // handleAutomationReaction under the complexity ratchet (#295 law — the
    // `resolved === true` condition would otherwise push it to 16, cap 15).
    // "Refusals do NOT charge" is the DEFAULT by construction: a refusal (or a
    // data hole) never stamps the marker, so nothing charges for it.
    const chargeIfResolved = (result) => {
        if (result.resolved === true) chargeReactionSlot();
    };

    const handleReactionClick = async (reaction) => {
        if (cannotAct) {
            // RB-1115: loud cannotAct denial via the shared assertCanAct popup
            // lane (UI-only). Deliberately a cannotAct-ONLY guard placed BEFORE
            // the pending-OA route: pending-trigger presses must keep bypassing
            // the economy gate below (spent-budget self-denial law).
            assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'reaction', cannotAct, setPopupHtml, source: 'char-reactions' });
            return;
        }
        // Pending-trigger OA press (bug-monster-oa-resolution-auto-missed-by-
        // melee-range-gate): the trigger already paid and adjudicated this
        // reaction — route through the marker lane BEFORE the economy gate so
        // the spent-reaction budget the trigger charged can never self-deny
        // the resolution it was charged for. A press with no marker keeps the
        // gated lane below byte-identical (free-press convenience preserved).
        if (reaction.name === OPPORTUNITY_ATTACK.name && pendingOa) {
            handleTriggeredOpportunityAttack(pendingOa);
            return;
        }
        // L5-001/002: enforcement gate (no-op while enforcement off). Reactions are
        // rules-correct off-turn but consume on activation. Charging happens on the
        // concrete lane below (OA / automation / stand) — this dispatch site defers
        // so delegated paths can't double-charge.
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'reaction', setPopupHtml, source: 'char-reactions' }).allowed) return;
        if (isSlowed()) {
            refuseSlowedReaction(reaction.name);
            return;
        }
        if (hasAutomation(reaction)) {
            handleAutomationReaction(reaction);
            return;
        }
        if (reaction.name === OPPORTUNITY_ATTACK.name) {
            handleOpportunityAttack();
            return;
        }
        if (reaction.name === 'Stand (Power Word Heal)') {
            // L5-002: standing here consumes the reaction (#24: picker-less —
            // charge at resolve, the Stand/OA idiom).
            chargeReactionSlot();
            const conditions = getRuntimeValue(playerStats.name, 'activeConditions', campaignName) || [];
            const newConditions = conditions.filter(c => String(c).toLowerCase() !== 'prone');
            if (newConditions.length !== conditions.length) {
                setRuntimeValue(playerStats.name, 'activeConditions', newConditions, campaignName);
            }
            setRuntimeValue(playerStats.name, 'powerWordHealStandPermission', false, campaignName);
            const html = `<b>Stand (Power Word Heal)</b><br/>You used your Reaction to stand up.`;
            setPopupHtml(html);
            return;
        }
        const html = buildFeatureDetailHtml(reaction);
        if (html) setPopupHtml(html);
    };

    const showOpportunityAttackRefusal = (refusal) => {
        setPopupHtml(refusal.html);
        if (refusal.log) {
            addEntry(campaignName, {
                type: 'automation',
                creatureName: playerStats.name,
                name: 'Opportunity Attack',
                description: refusal.log,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[CharReactions:OA-refusal-log-error]', e); });
        }
    };

    const handleOpportunityAttack = async () => {
        const { refusal, targetName } = await resolveOpportunityAttackRefusal(campaignName, playerStats.name);
        if (refusal) {
            showOpportunityAttackRefusal(refusal);
            return;
        }
        const attackRoll = pickOpportunityAttackRoll(playerStats);
        if (attackRoll) {
            // No-fallback law (charter Class A — the #1045/#1098 attack-lane
            // family): the OA row's damageType is authored (equipment.json
            // census: every weapon declares damage_type; unarmed rows stamp
            // 'Bludgeoning'), so a typeless row is corrupt-only — refuse
            // LOUDLY through the lane's native refusal shape BEFORE any write
            // (no Speedy row, no charge, no roll). The retired `|| 'Slashing'`
            // tail in buildOpportunityAttackRollOptions would have fabricated
            // a type into the roll options (campaign lastAttack stamp + damage
            // resolution). Zero fabricated writes.
            if (!isNonEmptyString(attackRoll.damageType)) {
                console.error('[CharReactions] Refusing opportunity attack — the attack row carries no damageType (never fabricate):', attackRoll.name);
                showOpportunityAttackRefusal({
                    html: `<b>Opportunity Attack</b><br/>${playerStats.name}'s ${attackRoll.name} row carries no damage type — the attack cannot roll.`,
                    log: `${playerStats.name}'s opportunity attack was refused — the ${attackRoll.name} row carries no damage type. Nothing spent.`,
                });
                return;
            }
            // Speedy OA target (Agile Movement): the OA still fires — RAW it
            // rolls with Disadvantage; ledger names the rule (audit honesty).
            const speedy = oaTargetHasSpeedyDisadvantage(targetName, characters);
            if (speedy) {
                addEntry(campaignName, buildSpeedyOaDisadvantageLog({ attackerName: playerStats.name, moverName: targetName, actionName: attackRoll.name }))
                    .catch((e) => { console.error('[CharReactions:Speedy-log-error]', e); });
            }
            // L5-002: the OA fires here — charge the reaction budget (#24:
            // picker-less — charge at resolve, the Stand/OA idiom).
            chargeReactionSlot();
            rollAttack(attackRoll.name, attackRoll.hitBonus, buildOpportunityAttackRollOptions(attackRoll, speedy ? targetName : null));
        }
    };

    /** Pending-trigger OA resolution (bug-monster-oa-resolution-auto-missed-by-
     *  melee-range-gate, PC face of the same root bug): the pre-fix lane ran
     *  `assertCanAct(bucket:'reaction')` at dispatch AND `chargeSlot` again at
     *  fire — after the trigger had already spent the reaction at
     *  opportunityTrigger.js, so with actionEconomy on the resolution was
     *  DENIED by the budget it had already paid ("No reaction left this turn"
     *  enforcement_denied row), and when budget happened to stand it would
     *  have been double-charged. This lane rolls honestly against the MARKED
     *  MOVER, charges nothing, and consumes the marker. */
    const handleTriggeredOpportunityAttack = async (marker) => {
        if (isSlowed()) { refuseSlowedReaction(`${OPPORTUNITY_ATTACK.name} on ${marker.mover}`); return; }
        // promptId latch: the consume POST/SSE echo lands a beat later, so a
        // same-tab double-click can never roll the one charged reaction twice.
        if (oaResolvedRef.current === marker.promptId) return;
        oaResolvedRef.current = marker.promptId;
        let cs = null;
        try { cs = await getCombatContext(campaignName); } catch (_e) { cs = null; }
        if (!isPendingOaLive(cs, marker)) {
            // The mover left the encounter (away/dead/off-board) after the
            // trigger — drop the marker WITHOUT refunding the spent reaction.
            clearPendingOa(campaignName, playerStats.name);
            oaResolvedRef.current = null;
            setPopupHtml(`<b>Opportunity Attack</b><br/>${marker.mover} is no longer in the encounter — ${playerStats.name}'s opportunity attack is spent with no target.`);
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'opportunity_attack_dropped',
                creatureName: playerStats.name,
                name: 'Opportunity Attack',
                description: `${playerStats.name}'s opportunity attack was dropped — ${marker.mover} left the encounter. Reaction stays spent.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[CharReactions:OA-drop-log-error]', e); });
            return;
        }
        const { refusal } = await resolveOpportunityAttackRefusal(campaignName, playerStats.name, marker.mover);
        if (refusal) {
            // Refused presses consume nothing — release the latch for retry.
            oaResolvedRef.current = null;
            showOpportunityAttackRefusal(refusal);
            return;
        }
        const attackRoll = pickOpportunityAttackRoll(playerStats);
        if (!attackRoll) {
            oaResolvedRef.current = null;
            return;
        }
        // No-fallback law (charter Class A — the #1045/#1098 attack-lane
        // family, the marker-lane twin of the OA press guard): a typeless OA
        // row is corrupt-only — refuse LOUDLY through this lane's native
        // refusal shape (latch released for retry, marker UNCONSUMED — the
        // lane's refused-presses-consume-nothing law) BEFORE the resolution
        // row / marker clear / roll. Zero fabricated writes.
        if (!isNonEmptyString(attackRoll.damageType)) {
            console.error('[CharReactions] Refusing triggered opportunity attack — the attack row carries no damageType (never fabricate):', attackRoll.name);
            oaResolvedRef.current = null;
            showOpportunityAttackRefusal({
                html: `<b>Opportunity Attack</b><br/>${playerStats.name}'s ${attackRoll.name} row carries no damage type — the attack cannot roll.`,
                log: `${playerStats.name}'s opportunity attack against ${marker.mover} was refused — the ${attackRoll.name} row carries no damage type. The marker stays for retry.`,
            });
            return;
        }
        // Speedy mover (Agile Movement): the marked-mover OA rolls with FORCED
        // Disadvantage — the marker already pinned the mover (bug-speedy-
        // oa-disadvantage-inert).
        const speedy = oaTargetHasSpeedyDisadvantage(marker.mover, characters);
        if (speedy) {
            addEntry(campaignName, buildSpeedyOaDisadvantageLog({ attackerName: playerStats.name, moverName: marker.mover, actionName: attackRoll.name }))
                .catch((e) => { console.error('[CharReactions:Speedy-log-error]', e); });
        }
        addEntry(campaignName, buildOaResolutionLog({ defenderName: playerStats.name, moverName: marker.mover }))
            .catch((e) => { console.error('[CharReactions:OA-resolution-log-error]', e); });
        clearPendingOa(campaignName, playerStats.name);
        rollAttack(attackRoll.name, attackRoll.hitBonus, { ...buildOpportunityAttackRollOptions(attackRoll, speedy ? marker.mover : null), targetName: marker.mover });
    };

    const handleAutomationReaction = async (reaction) => {
        // #24 (owner ruling 2026-12-20 — W-REACTION): the dispatch gate charges
        // NOTHING — the pre-fix `charge: true` here charged BEFORE the picker
        // opened, so cancelling a picker-opening reaction left it spent (the
        // ruling's defect). The split now hangs on the RESULT shape below:
        // host-wired picker lanes charge at their confirm seam; picker-less
        // lanes charge at resolve (the Stand/OA idiom — the same click as
        // today's dispatch charge). The gate stays the enforcement check
        // (spent-budget self-denial + blockers + cannotAct).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'reaction', cannotAct, setPopupHtml, source: 'char-reactions-automation' }).allowed) return;
        const auto = reaction.automation;
        if (!auto) return;

        const result = await executeHandler(reaction, playerStats, campaignName, mapName, characters);
        if (!result) {
            // #24 / adjudication ledger #21 (owner ruling — Design I + F-980-B):
            // the degenerate face is a DATA HOLE — the handler returned null (no
            // automation, no actionable entry, no registered handler), so the
            // feature committed NOTHING. "No charge unless the use committed" →
            // charge NOTHING (the pre-fix charge burned the reaction on a no-op;
            // F-980-B folds this face in). The feature detail stays informational.
            const html = buildFeatureDetailHtml(reaction);
            if (html) setPopupHtml(html);
            return;
        }

        // MN-017/MN-013: handlers return logEntries that must reach the campaign
        // log (mirrors the MN-016 Rally flush in useCharActionsModalHandlers).
        if (Array.isArray(result.logEntries)) {
            result.logEntries.forEach(entry => addEntry(campaignName, entry).catch((e) => { console.error('[CharReactions] Error flushing logEntries:', e); }));
        }

        if (result.type === 'attack_roll') {
            const { attack, targetName } = result.payload;
            // No-fallback law (charter Class A — the searingVengeanceHandler
            // data-hole twin, "automation row carries no damageType"): refuse
            // LOUDLY with the press-facing data-hole shape (console.error +
            // refusal row + popup — the landed searingVengeance/spellCastHandler
            // idiom, hoisted helpers above) BEFORE the charge — #24 "no charge
            // unless the use committed": a corrupt payload commits nothing, so
            // it charges nothing. The retired `|| 'Slashing'` tail would have
            // fabricated a type into the roll options (campaign lastAttack
            // stamp + damage resolution).
            if (isTypelessAttackPayload(attack)) {
                refuseCorruptReactionAttack({ campaignName, reaction, playerStats, attack, setPopupHtml });
                return;
            }
            // #24: picker-less — the roll IS the reaction firing; charge at
            // resolve (the Stand/OA idiom — same click as today's dispatch
            // charge), then roll.
            chargeReactionSlot();
            const autoDamageFormula = attack.damage || null;
            const autoDamageName = attack.name;
            const damageType = attack.damageType;
            // W-COND-OA #30 (owner ruling 2026-12-20): the attacker-own-condition
            // face FOLDS on the OA roll lane too (foldConditionAttackMode — a
            // blinded attacker's OA rolls at disadvantage, RAW: conditions apply
            // to ALL attack rolls, including OAs). The pre-fix
            // `forcedMode: undefined` pin skipped it.
            rollAttack(attack.name, attack.hitBonus, { targetName, forcedMode: foldConditionAttackMode(conditionAttackMode), isOpportunityAttack: true, autoDamageFormula, autoDamageName, damageType });
            return;
        }

        if (result.type === 'popup') {
            // FT-099: eligibleSpells checked FIRST — the Reactive Spell picker
            // must render clickable rows; the read-only automation_info popup is
            // the fallback (refusals, "no spells available").
            if (isReactiveSpellPickerPopup(result.payload)) {
                // #24: picker-opening — the Reactive-Spell picker DEFERS the
                // charge to the cast confirm (handleReactiveSpellCast); a
                // dismissed picker leaves the reaction unspent.
                setReactiveSpellEligible(result.payload.eligibleSpells);
                return;
            }
            // #24 / adjudication ledger #21 (owner ruling — Design I,
            // resolution-marked): the picker-less popup face charges ONLY on the
            // handler-stamped resolution marker (`resolved: true`) — the
            // verdict-rides-the-result contract idiom (precedent: the SP-005
            // payment verdict on metaCtx). A handler that COMMITTED the use
            // (effect applied / save prompt armed / resource spent) stamps the
            // marker; a REFUSAL (gate denial — nothing committed) leaves it
            // absent, so "refusals do NOT charge" is the DEFAULT by construction
            // (the pre-fix face charged every non-picker popup, refusals included
            // — counterSpellHandler's "Nothing spent."-class refusals burned the
            // reaction). F-980-B: a data hole commits nothing → charges nothing
            // (it simply never stamps the marker).
            chargeIfResolved(result);
            if (result.payload.type === 'automation_info') {
                setPopupHtml(result.payload);
            }
            return;
        }

        if (result.type === 'modal') {
            // #24: picker-opening — the host-wired confirm lanes (see
            // HOST_WIRED_CONFIRM_MODAL_NAMES) charge in their confirm handler;
            // every other modal face (self-applying modals + unrecognized
            // modalNames) charges at open, exactly as today.
            if (!HOST_WIRED_CONFIRM_MODAL_NAMES.has(result.modalName)) chargeReactionSlot();
            applyAutomationModalResult(result, reaction, { campaignName, characters, setModalState, setPopupHtml });
            return;
        }

        // #24 / adjudication ledger #21 (owner ruling — Design I + F-980-B): the
        // unrecognized result face is a DATA HOLE — an unknown handler shape
        // committed nothing provable, so "no charge unless the use committed" →
        // charge NOTHING (the pre-fix charge burned the reaction on an
        // unresolvable result; F-980-B folds this face in). The feature detail
        // stays informational.
        const html = buildFeatureDetailHtml(reaction);
        if (html) setPopupHtml(html);
    };

    const handleRedirectConfirm = React.useCallback(async (targetName) => {
        if (!modalState.deflectRedirectModal) return;
        setModalState({ deflectRedirectModal: null });
        if (!targetName) return;
        // #24 (owner ruling 2026-12-20 — W-REACTION): the CONFIRM seam — the
        // reaction charge lands here (the #864 lane moved only the handler-
        // level ki spend; the reaction charge now follows the same confirm
        // seam). Skip/cancel never reaches this line — a dismissed picker
        // leaves the reaction unspent.
        chargeReactionSlot();
        // W10(a) spend-on-confirm (owner ruling 2026-12-19 BATCH 5 item 6, the
        // #821 fleet pattern): the producer's confirm leg re-gates the
        // Focus/Ki bucket fresh at confirm — surface its refusal popup
        // (picker-dwell drain / corrupt bucket) instead of dropping it;
        // byte-twin of handleEnergyRedirectionConfirm's leg below.
        const result = await modalState.deflectRedirectModal.onTargetSelected(targetName);
        if (result && result.type === 'popup') {
            setPopupHtml(result.payload);
        }
    }, [modalState.deflectRedirectModal, setModalState, setPopupHtml, chargeReactionSlot]);

    // fixpass#564 (the #561 clear-first skip family, same-tick axis): this
    // skip IS a commit face — the producer's onSkip (damageReductionHandler.js:405)
    // writes the ability_use "chose not to redirect force" audit row — and the
    // picker's Skip/Escape lane calls onSkip RAW (SecondaryTargetModal.jsx:444/
    // :295, the zero-write-dismiss law leaves it un-latched). State-flag guard +
    // clear-first cannot stand a same-tick second press down (the queued clear
    // never lands before it; the stale closure still sees the truthy captured
    // flag), so the double-skip duplicated the audit row (the #526 mutant
    // class). #526/#561 ref-latch: claim SYNCHRONOUSLY before the await,
    // release at settle. #519 reject-trace: the awaited onSkip is the
    // producer's addEntry inline-.catch'd commit — nothing can reject — so the
    // release is unconditional; a reopened picker skips again (a second skip is
    // a second, deliberate use).
    const redirectSkipInFlightRef = React.useRef(false);
    const handleRedirectSkip = React.useCallback(async () => {
        if (!modalState.deflectRedirectModal) return;
        if (redirectSkipInFlightRef.current) return;
        redirectSkipInFlightRef.current = true;
        setModalState({ deflectRedirectModal: null });
        await modalState.deflectRedirectModal.onSkip?.();
        redirectSkipInFlightRef.current = false; // settle releases the latch
    }, [modalState.deflectRedirectModal, setModalState]);

    const handleEnergyRedirectionConfirm = React.useCallback(async (targetName) => {
        if (!modalState.energyRedirectionModal) return;
        setModalState({ energyRedirectionModal: null });
        if (!targetName) return;
        // #24 (owner ruling 2026-12-20 — W-REACTION): the CONFIRM seam — the
        // reaction charge lands here; skip/cancel leaves the reaction unspent.
        chargeReactionSlot();
        const result = await modalState.energyRedirectionModal.onTargetSelected(targetName);
        if (result && result.type === 'popup') {
            setPopupHtml(result.payload);
        }
    }, [modalState.energyRedirectionModal, setModalState, setPopupHtml, chargeReactionSlot]);

    // fixpass#564 (the #561 clear-first skip family, same-tick axis): this
    // skip IS a commit face — the producer's onSkip (reactionDamageHandler.js:1346)
    // writes the ability_use "chose not to redirect energy" audit row — and the
    // picker's Skip/Escape lane calls onSkip RAW (SecondaryTargetModal.jsx:444/
    // :295, the zero-write-dismiss law leaves it un-latched). State-flag guard +
    // clear-first cannot stand a same-tick second press down (the queued clear
    // never lands before it; the stale closure still sees the truthy captured
    // flag), so the double-skip duplicated the audit row (the #526 mutant
    // class). #526/#561 ref-latch: claim SYNCHRONOUSLY before the await,
    // release at settle. #519 reject-trace: the awaited onSkip is the
    // producer's addEntry inline-.catch'd commit — nothing can reject — so the
    // release is unconditional; a reopened picker skips again (a second skip is
    // a second, deliberate use).
    const energyRedirectionSkipInFlightRef = React.useRef(false);
    const handleEnergyRedirectionSkip = React.useCallback(async () => {
        if (!modalState.energyRedirectionModal) return;
        if (energyRedirectionSkipInFlightRef.current) return;
        energyRedirectionSkipInFlightRef.current = true;
        setModalState({ energyRedirectionModal: null });
        await modalState.energyRedirectionModal.onSkip?.();
        energyRedirectionSkipInFlightRef.current = false; // settle releases the latch
    }, [modalState.energyRedirectionModal, setModalState]);

    const handleSearingVengeanceConfirm = React.useCallback(async (selectedTargets) => {
        if (!modalState.searingVengeanceModal) return;
        setModalState({ searingVengeanceModal: null });
        const { campaignName: modalCampaign, characters: modalCharacters, automation } = modalState.searingVengeanceModal;
        if (!selectedTargets || selectedTargets.length === 0) return;
        // #24 (owner ruling 2026-12-20 — W-REACTION): the CONFIRM seam — the
        // reaction charge lands here; skip/empty-selection leaves the reaction
        // unspent.
        chargeReactionSlot();
        const result = await confirmSearingVengeance({
    automation,
    playerStats,
    campaignName: modalCampaign,
    characters: modalCharacters,
    payload: { ...modalState.searingVengeanceModal, selectedTargets },
});
        if (result) {
            if (result.type === 'popup') {
                setPopupHtml(result.payload);
            }
        }
    }, [modalState.searingVengeanceModal, setModalState, playerStats, setPopupHtml, chargeReactionSlot]);

    // fixpass#564 (the #561 clear-first skip family, same-tick axis): this
    // skip IS a commit face — skipSearingVengeance (searingVengeanceHandler.js:360)
    // writes the ability_use "declined Searing Vengeance" audit row — and the
    // picker's Skip/Escape lane calls onSkip RAW (CreatureSelectionModal.jsx:713/
    // :478 via SearingVengeanceModal, the zero-write-dismiss law leaves it
    // un-latched). State-flag guard + clear-first cannot stand a same-tick
    // second press down (the queued clear never lands before it; the stale
    // closure still sees the truthy captured flag), so the double-skip
    // duplicated the audit row (the #526 mutant class). #526/#561 ref-latch:
    // claim SYNCHRONOUSLY before the await, release at settle. #519
    // reject-trace: skipSearingVengeance's addEntry is inline-.catch'd and the
    // popup build synchronous — nothing can reject — so the release is
    // unconditional; a reopened picker skips again (a second skip is a second,
    // deliberate use).
    const searingVengeanceSkipInFlightRef = React.useRef(false);
    const handleSearingVengeanceSkip = React.useCallback(async () => {
        if (!modalState.searingVengeanceModal) return;
        if (searingVengeanceSkipInFlightRef.current) return;
        searingVengeanceSkipInFlightRef.current = true;
        setModalState({ searingVengeanceModal: null });
        const { campaignName: modalCampaign, automation } = modalState.searingVengeanceModal;
        const result = await skipSearingVengeance(automation, playerStats, modalCampaign, modalState.searingVengeanceModal);
        if (result) {
            if (result.type === 'popup') {
                setPopupHtml(result.payload);
            }
        }
        searingVengeanceSkipInFlightRef.current = false; // settle releases the latch
    }, [modalState.searingVengeanceModal, setModalState, playerStats, setPopupHtml]);

    const handleCommandingPresenceConfirm = React.useCallback(async (targetName) => {
        if (!modalState.commandingPresenceReactionModal) return;
        setModalState({ commandingPresenceReactionModal: null });
        if (!targetName) return;
        // #24 (owner ruling 2026-12-20 — W-REACTION): the CONFIRM seam — the
        // reaction charge lands here; skip/cancel leaves the reaction unspent.
        chargeReactionSlot();
        const { onTargetSelected } = modalState.commandingPresenceReactionModal;
        const result = await onTargetSelected(targetName);
        if (result) {
            if (result.type === 'popup') {
                setPopupHtml(result.payload);
            }
        }
    }, [modalState.commandingPresenceReactionModal, setModalState, setPopupHtml, chargeReactionSlot]);

    // fixpass#564 (the #561 clear-first skip family, same-tick axis): this
    // skip IS a commit face — the producer's onSkip (executeActionManeuvers.js:879)
    // calls commandingPresenceRefuse (:785), which writes the automation
    // "commanding_presence_refused / declined" audit row — and the picker's
    // Skip/Escape lane calls onSkip RAW (SecondaryTargetModal.jsx:444/:295, the
    // zero-write-dismiss law leaves it un-latched). State-flag guard +
    // clear-first cannot stand a same-tick second press down (the queued clear
    // never lands before it; the stale closure still sees the truthy captured
    // flag), so the double-skip duplicated the audit row (the #526 mutant
    // class). #526/#561 ref-latch: claim SYNCHRONOUSLY before the await,
    // release at settle. #519 reject-trace: the producer's onSkip body is the
    // SYNCHRONOUS commandingPresenceRefuse (its addEntry inline-.catch'd) —
    // nothing can reject — so the release is unconditional; a reopened picker
    // skips again (a second skip is a second, deliberate use).
    const commandingPresenceSkipInFlightRef = React.useRef(false);
    const handleCommandingPresenceSkip = React.useCallback(async () => {
        if (!modalState.commandingPresenceReactionModal) return;
        if (commandingPresenceSkipInFlightRef.current) return;
        commandingPresenceSkipInFlightRef.current = true;
        setModalState({ commandingPresenceReactionModal: null });
        const { onSkip } = modalState.commandingPresenceReactionModal;
        if (onSkip) {
            await onSkip();
        }
        commandingPresenceSkipInFlightRef.current = false; // settle releases the latch
    }, [modalState.commandingPresenceReactionModal, setModalState]);

    const getTargetInfo = React.useCallback(async () => {
        const cs = await getCombatContext(campaignName);
        if (!cs) return null;
        return getTargetFromAttacker(cs, playerStats.name);
    }, [playerStats.name, campaignName]);

    const { resolvePositions: resolveReactionSpellPositions, cachedPosRef: cachedReactionCastPosRef } = useSpellPositionResolver(campaignName, mapName, playerStats.name);

    const { castAction: reactionCastAction } = useSpellCastExecutor({ rollAttack, rollDamage, playerStats, getTargetInfo, campaignName, mapName, characters, setPopupHtml, extraMeta: {}, cachedPosRef: cachedReactionCastPosRef, setModalState });

    // PP127 carrier delivery (owner ruling 2026-12-19 [2] — hub-side fold;
    // see CharActions' actionCastWithRollFlags for the full law). Carrier
    // source = the canonical buildCtx shape on THIS lane's inputs: the
    // map-variant builder (delegates to the sync builder when gridless) +
    // the CLA-216 Lucky arm (applyAttackFeatureContext). B4-10: BOTH props
    // ride the additive plumbing from CharSheet (the sheet's CE pipeline
    // owner) — conditionAttackMode folds the attacker-own-condition face (a
    // blinded attacker's reaction spell attack rolls at disadvantage) and
    // conditionEffects arms the Lucky triple, mirroring CharBonusActions'
    // buildBonusSpellRollFlags. featRangeEffects null (the legitimate
    // un-wired face). The provider is LAZY — the hub fires it only at the
    // roll decision point (#820 latch-theft law), so save/heal/blocked casts
    // never consume the attack latches.
    const buildReactionSpellRollFlags = React.useCallback(async (attack) => buildAttackContext({
        attack, playerStats, campaignName, mapName, conditionAttackMode, featRangeEffects: null,
    }).then(ctx => applyAttackFeatureContext(ctx, conditionEffects)), [playerStats, campaignName, mapName, conditionAttackMode, conditionEffects]);

    const reactionCastWithRollFlags = React.useCallback((spell, metaCtx) => {
        reactionCastAction(spell, { ...metaCtx, attackRollFlags: () => buildReactionSpellRollFlags(spell) });
    }, [reactionCastAction, buildReactionSpellRollFlags]);

    const { pendingMetamagic, gateMetamagic, handleConfirm, handleSkip } = useSpellMetamagicFlow({ playerStats: playerStats, campaignName: campaignName, onExecute: reactionCastWithRollFlags, setSecondaryTargetModal: null, characters: characters, setPopupHtml: setPopupHtml });
    const { buildUpcastLevels } = useSpellUpcastFlow(playerStats, campaignName);

    const handleReactionSpellCast = React.useCallback(async (spell, metaCtx) => {
        setSelectedSpell(null);

        await resolveReactionSpellPositions();
        gateMetamagic(spell, metaCtx);
    }, [gateMetamagic, resolveReactionSpellPositions]);

    const handleReactiveSpellCast = React.useCallback(async (spell, metaCtx) => {
        setReactiveSpellEligible(null);
        setSelectedSpell(null);

        const cs = await getCombatContext(campaignName);
        const target = getTargetFromAttacker(cs, playerStats.name);
        if (!target) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Reactive Spell',
                description: 'Reactive Spell requires a target — set the Target dropdown on your initiative card first. Nothing was cast.',
            });
            addEntry(campaignName, {
                type: 'automation',
                characterName: playerStats.name,
                automationType: 'reactive_spell_refused',
                name: 'Reactive Spell',
                description: 'Reactive Spell: requires a target — nothing was cast.',
                timestamp: Date.now(),
            }).catch((e) => { console.error('[CharReactions:reactive-spell-refusal-log-error]', e); });
            return;
        }

        const applied = await applyWarCasterReaction(target.name, spell.name, spell, playerStats, campaignName);
        if (!applied?.ok) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Reactive Spell',
                description: `Reactive Spell — ${applied?.refused || 'Refused.'} No spell slot consumed.`,
            });
            return;
        }

        // #24 (owner ruling 2026-12-20 — W-REACTION): the Reactive-Spell
        // picker's CONFIRM seam — the reaction charge lands at the cast, so a
        // dismissed picker or a refused cast (no target / applyWarCaster
        // refusal above) leaves the reaction unspent.
        chargeReactionSlot();

        // Real cast leg — gateMetamagic → prepareSpellCast pays the slot
        // numerically, then reactionCastAction resolves the spell.
        await resolveReactionSpellPositions();
        gateMetamagic(spell, metaCtx);
    }, [gateMetamagic, resolveReactionSpellPositions, campaignName, playerStats, setPopupHtml, chargeReactionSlot]);

    const handleInspiringMovementConfirm = React.useCallback(async (allyName) => {
        if (!modalState.inspiringMovementAllyModal) return;
        const { action, playerStats: imPlayerStats, campaignName: imCampaignName, halfSpeed, noOAs } = modalState.inspiringMovementAllyModal;
        setModalState({ inspiringMovementAllyModal: null });
        if (!allyName) return;
        // #24 (owner ruling 2026-12-20 — W-REACTION): the CONFIRM seam — the
        // reaction charge lands here; the skip face routes confirm(null), so
        // a cancelled picker leaves the reaction unspent.
        chargeReactionSlot();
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
    }, [modalState.inspiringMovementAllyModal, setModalState, setPopupHtml, chargeReactionSlot]);

    const handleBeguilingTwistConfirm = React.useCallback((targetName) => {
        if (!modalState.beguilingTwistModal) return;
        const { playerStats: btPlayerStats, campaignName: btCampaignName, conditionKey, saveDc, featureName, triggeredBy, action: btAction } = modalState.beguilingTwistModal;
        setModalState({ beguilingTwistModal: null });
        if (!targetName) return;
        // #24 (owner ruling 2026-12-20 — W-REACTION): the CONFIRM seam — the
        // reaction charge lands here; cancel leaves the reaction unspent. A
        // later save-prompt dismissal keeps the spend (§9 pay-early family —
        // the dismissal handler's own note).
        chargeReactionSlot();

        // OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — 1 round = 6
        // seconds): Beguiling Twist's redirect condition is authored ≥1 MINUTE
        // (2024 classes.json, Ranger/Fey Wanderer — the reaction_save row
        // "duration": "1_minute" that executeHandler flattens out of the
        // feature's automation array; the log prose says "for 1 minute"). That
        // is a COMBAT duration ⇒ the canonical FINITE minutes×10 count (10
        // rounds) carrying the until:'combat' sweep marker (expirationQueue.js:
        // 7-22; clauseDurationClock, zoneDurationClock.js:75-80;
        // postCastRiderHandler.riderDurationToExpiry twin, fix#31) — a new
        // initiative roll, short rest, or long rest drains it before the count
        // matures. The CLA-033 parseDurationRounds() || 10 recipe is GONE IN
        // BOTH HALVES (the minute-token-0 laundering AND the illegal `|| 10`
        // fabrication): the authored byte is always present on the disk row, so
        // a missing/unparseable one is a producer data hole — LOUD throw BEFORE
        // the save listener is created and long before any state write (fix#24;
        // saveProcessing:561-566 idiom).
        const expiry = twistDurationToExpiry(btAction?.automation?.duration);

        const { promptId } = createSaveListener(btCampaignName, {
            targetName,
            saveType: 'WIS',
            saveDc,
            condition: conditionKey,
            saveConditions: [conditionKey],
        });

        addEntry(btCampaignName, {
            type: 'ability_use',
            characterName: btPlayerStats.name,
            abilityName: featureName,
            description: `${btPlayerStats.name} used ${featureName} — ${targetName} (different creature from ${triggeredBy || 'the saver'}) must make WIS save (DC ${saveDc}) or be ${conditionKey} for 1 minute (range 120 ft, GM-adjudicated).`,
            promptId,
        }).catch((e) => { console.error("[beguilingTwist] Error:", e); });

        const handleSaveResult = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);

            if (!event.detail.success) {
                const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
                const filtered = (Array.isArray(conditions) ? conditions : []).filter(c => String(c).toLowerCase() !== conditionKey);
                setRuntimeValue(targetName, 'activeConditions', [...filtered, conditionKey], btCampaignName);

                // OWNER DURATION LAW: the 10-round FINITE count armed above at
                // 1 round = 6 seconds rides with the until:'combat' sweep
                // marker — maturity or the seam sweep, whichever hits first.
                addExpiration({ attackerName: btPlayerStats.name, targetName, effects: [
                    { type: 'condition', condition: conditionKey }
                ], campaignName: btCampaignName, rounds: expiry.rounds, until: expiry.until });

                addEntry(btCampaignName, {
                    type: 'save_result',
                    characterName: btPlayerStats.name,
                    targetName,
                    saveDc,
                    saveType: 'WIS',
                    success: false,
                    description: `${targetName} failed WIS save. ${targetName} is now ${conditionKey} for 1 minute.`,
                }).catch((e) => { console.error("[beguilingTwist] Error:", e); });
            } else {
                addEntry(btCampaignName, {
                    type: 'save_result',
                    characterName: btPlayerStats.name,
                    targetName,
                    saveDc,
                    saveType: 'WIS',
                    success: true,
                    description: `${targetName} succeeded on WIS save. ${featureName} has no effect.`,
                }).catch((e) => { console.error("[beguilingTwist] Error:", e); });
            }
        };

        // Dismiss hygiene (save-dismissed family, 2026-11-05): a GM Dismiss on
        // the un-rolled prompt never dispatches save-result (dismiss doctrine —
        // a dismissed save never resolves), so this raw listener used to leak
        // one window listener + closure set per dismissed cast while
        // createSaveListener's own listener detached itself. Mirrors
        // savePrompt.js:167-172 / DivineSparkModal's save-dismissed opt-in:
        // detach BOTH listeners and log the abandonment as
        // beguiling_twist_refused — zero further state; the reaction spend
        // stays (§9 pay-early family).
        const handleSaveDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            window.removeEventListener('save-result', handleSaveResult);
            addEntry(btCampaignName, {
                type: 'automation',
                characterName: btPlayerStats.name,
                abilityName: featureName,
                automationType: 'reaction_save',
                automationDetail: 'beguiling_twist_refused',
                reason: 'save_dismissed',
                description: `${featureName} refused — ${targetName}'s save prompt was dismissed, no condition applied.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[beguilingTwist] Error:", e); });
        };

        window.addEventListener('save-result', handleSaveResult);
        window.addEventListener('save-dismissed', handleSaveDismissed);

        setPopupHtml({
            type: 'automation_info',
            name: featureName,
            targetName,
            description: `Target ${targetName} must make a WIS saving throw (DC ${saveDc}) or be ${conditionKey} for 1 minute.`,
        });
    }, [modalState.beguilingTwistModal, setModalState, setPopupHtml, chargeReactionSlot]);

    return (
        <div className='char-actions'>
            {/*
             * CHAR REACTIONS — Spells with casting time of "Reaction".
             * These go on the reaction bar of the character sheet.
             * Use getReactionSpellNames() to determine which spells belong here.
             *
             * MODALS/HANDLERS: Reaction spells that need target selection or complex
             * automation should go in CharReactions modals or CharActionModals when
             * triggered by action-based events (e.g. Opportunity Attack, War Caster).
             *
             * DO NOT put action or bonus action spell handlers here.
             */}
            <SectionGuide section="reactions" />
            {selectedSpell && (
                <Popup onClickOrKeyDown={() => { setSelectedSpell(null); setIsReactiveSpellFlow(false); }} showCloseButton={false}>
                    <SpellDetailPopup
                        spell={selectedSpell}
                        playerStats={playerStats}
                        campaignName={campaignName}
                        playerLevel={playerStats.level}
                        upcastLevels={buildUpcastLevels(selectedSpell)}
                        onClose={() => { setSelectedSpell(null); setIsReactiveSpellFlow(false); }}
                        onCast={isReactiveSpellFlow ? handleReactiveSpellCast : handleReactionSpellCast}
                    />
                </Popup>
            )}
            {reactiveSpellEligible && (
                <ReactiveSpellPicker
                    reactiveSpellEligible={reactiveSpellEligible}
                    onDismiss={() => { setReactiveSpellEligible(null); }}
                    onPick={(spellData) => {
                        setReactiveSpellEligible(null);
                        setSelectedSpell({ ...spellData, prepared: 'Always' });
                        setIsReactiveSpellFlow(true);
                    }}
                />
            )}
            {pendingMetamagic && (
                <div>
                    <MetamagicPopup
                        spell={{ name: pendingMetamagic.spellName, level: pendingMetamagic.spellLevel || 0 }}
                        playerStats={{ ...playerStats, _metamagicCurrentSP: pendingMetamagic._currentSP }}
                        campaignName={campaignName}
                        onConfirm={handleConfirm}
                        onSkip={handleSkip}
                    />
                </div>
            )}
            {reactionSpells.length > 0 && <div className='attacks'>
                <div className='left'><b>Name</b></div>
                <div><b>Level</b></div>
                <div><b>Range</b></div>
                <div><b>Hit</b></div>
                <div><b>Damage</b></div>
                <div className='left'><b>Type</b></div>
                {reactionSpells.map((spell) => (
                    <ReactionSpellRow
                        key={spell.name}
                        spell={spell}
                        playerStats={playerStats}
                        campaignName={campaignName}
                        cannotAct={cannotAct}
                        rollAttack={rollAttack}
                        gateMetamagic={gateMetamagic}
                        getReactionSpellDamageDisplay={getReactionSpellDamageDisplay}
                        isSlowed={isSlowed}
                        refuseSlowedReaction={refuseSlowedReaction}
                        setSelectedSpell={setSelectedSpell}
                        setPopupHtml={setPopupHtml}
                        conditionAttackMode={conditionAttackMode}
                    />
                ))}<div className='half-line'></div>
            </div>}
            <ReactionModals
                modalState={modalState}
                playerStats={playerStats}
                campaignName={campaignName}
                mapName={mapName}
                characters={characters}
                setModalState={setModalState}
                setPopupHtml={setPopupHtml}
                h={{
                    handleInspiringMovementConfirm,
                    handleBeguilingTwistConfirm,
                    handleRedirectConfirm,
                    handleRedirectSkip,
                    handleEnergyRedirectionConfirm,
                    handleEnergyRedirectionSkip,
                    handleSearingVengeanceConfirm,
                    handleSearingVengeanceSkip,
                    handleCommandingPresenceConfirm,
                    handleCommandingPresenceSkip
                }}
            />
            {reactions.filter(r => !getCategories(playerStats.rules || '5e').featuresToIgnore.includes(r.name)).map((reaction) => {
                // FT-103: the old `&& reaction.name !== 'Reactive Strike'` hard-block
                // was removed — the row now rides the generic hasAutomation →
                // executeHandler → attack_roll lane, same as every other clickable
                // reaction (OA contrast control). Gate/economy live in reactionDamageHandler.
                const isClickable = reaction.details || reaction.name === OPPORTUNITY_ATTACK.name || reaction.name === 'Stand (Power Word Heal)' || hasAutomation(reaction);
                return <div key={reaction.name}>
                    <b className={isClickable ? "clickable" : ""} onClick={() => isClickable && handleReactionClick(reaction)}>{reaction.name}:</b> <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(reaction.description) }}></span>
                </div>
            })}
        </div>
    )
}

export default CharReactions