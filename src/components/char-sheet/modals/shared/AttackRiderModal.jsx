import { useState, useEffect, useRef } from 'react';
import { applyRiderOption } from '../../../../services/automation/handlers/combat/attackRiderHandler.js';
import { sanitizeHtml } from '../../../../services/ui/sanitize.js';
import { isCunningStrikeFeatureName } from '../../../../services/automation/handlers/combat/cunningStrikeUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import utils from '../../../../services/ui/utils.js';
import SecondaryTargetModal from './SecondaryTargetModal.jsx';
import ChooserModalFooter from './ChooserModalFooter.jsx';
import { CHOOSER_FOOTER_LABELS } from './chooserFooterLabels.js';
import '../../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';
import { writeTargetEffectsBucket } from '../../../../services/combat/conditions/targetEffectsBucket.js'

const RIDER_EFFECT_LABELS = [
    [opt => opt.effect === 'disadvantage_on_next_save', () => 'Disadvantage on next save'],
    [opt => opt.noOpportunityAttacks && !opt.movement, () => 'Cannot make Opportunity Attacks'],
    [opt => opt.effect === 'next_attack_advantage', opt => `+${opt.value || '5'} to next attack`],
    [opt => opt.effect === 'push_15ft', () => 'Push 15 ft'],
    // Charger chooser rows must read `label — distinct explanation`: the
    // 2026-11-18 backlog found "Push 10 ft— Push 10 ft" because this rule
    // echoed the option name. Mirrors ShieldBashChoiceModal's "Push target
    // 5 feet away from you" copy; the size clause derives from the Charger
    // feat text ("push the target up to 10 feet away if it is no more than
    // one size larger than you").
    [opt => opt.effect === 'push', opt => `Push target ${opt.value || 10} feet away from you${opt.sizeLimit === 'one_size_larger' ? ' (no more than one size larger than you)' : ''}`],
    [opt => opt.effect === 'speed_reduction', () => 'Speed reduced by 15 ft'],
    [opt => opt.effect === 'sudden_strike', () => 'Make another attack vs. different creature within 5 ft'],
    [opt => opt.effect === 'mass_fear', () => 'Target + creatures within 10 ft make WIS save or be Frightened'],
    [opt => opt.effect === 'prone', () => 'Target makes DEX save or gains Prone condition'],
    [opt => opt.effect === 'poisoned', () => 'Target makes CON save or becomes Poisoned (1 min, repeating)'],
    [opt => opt.effect === 'no_opportunity_attacks' && opt.movement, opt => `Move up to ${opt.movement} without provoking OAs`],
    [opt => opt.effect === 'daze', () => 'Target makes CON save or on next turn can only do one of: move, action, or Bonus Action'],
    [opt => opt.effect === 'unconscious', () => 'Target makes CON save or becomes Unconscious (1 min, repeating)'],
    [opt => opt.effect === 'blinded', () => 'Target makes DEX save or becomes Blinded (until end of its next turn)'],
    [opt => opt.effect === 'damage_bonus', opt => `${opt.damageExpression || '1d6'} damage`],
    [opt => opt.cost, opt => `Cost: ${opt.cost} Sneak Attack dice`],
];

function describeRiderOptionEffects(opt) {
    const effects = [];
    for (const [match, label] of RIDER_EFFECT_LABELS) {
        if (match(opt)) effects.push(label(opt));
    }
    return effects;
}

function riderOptionList(action) {
    return action.options || action.automation?.options || [];
}

function riderMaxEffects(action) {
    return action.automation?.maxEffects || action.maxEffects || 1;
}

function buildRiderLabelText(multiSelect, maxEffects, targetName) {
    const against = targetName ? ` against <b>${targetName}</b>` : '';
    if (multiSelect) return `Choose up to ${maxEffects} effect${maxEffects > 1 ? 's' : ''}${against}:`;
    return `Choose an effect${against}:`;
}

function riderCanApply(multiSelect, selectedMulti, selected) {
    if (multiSelect) return selectedMulti.length > 0;
    return !!selected;
}

// Explicit accessible name for every option input (backlog 2026-11-18 charger
// chooser a11y parity): mirrors ShieldBashChoiceModal's `<Option> <target>`
// convention (7357a6689, SecondaryTargetModal `Select <Name>` idiom) so
// role/accessible-name locators resolve each row in one try. Unlike Shield
// Bash, this chooser legitimately mounts without a target — the instruction
// line already drops " against <T>" then (buildRiderLabelText), so the aria
// drops the target segment the same way and the row resolves by option name.
function riderOptionAriaLabel(opt, targetName) {
    return targetName ? `${opt.name} ${targetName}` : opt.name;
}

function RiderResultOverlay({ title, description, onClose }) {
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {title}
                </div>
                {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery): supplier
                    descriptions carry intentional <b>/<strong> markup around GM-authored
                    names (versatileTricksterHandler refusal, buildStalkersFlurryResult,
                    applyRiderOption family) — the allowlist (sanitize.js:19) keeps the
                    tags, strips hostile ones. Never return to a raw dangerouslySetInnerHTML
                    here (GM-authored-data face). */}
                <div className="sp-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }}>
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={onClose}>Done</button>
                </div>
            </div>
        </div>
    );
}

function buildVersatileTricksterDescription(primarySave, targetName) {
    // bug-vt-picker-header-claims-trip-after-save-success: when the primary Trip
    // leg resolved as a SAVE SUCCESS nothing was applied (evictSavedRiderEffect
    // removed the descriptor), so the header must not claim "Trip applied" —
    // mirrors the honest 82ded5c1c result-popup copy. The fail face (and the
    // save-less/legacy-key-absent face) keeps the original applied copy.
    if (primarySave && primarySave.success) {
        const saveLabel = utils.getAbilityLongName(primarySave.saveType) || primarySave.saveType;
        return `Trip attempted on <b>${targetName}</b> but ${targetName} succeeded its ${saveLabel} save (DC ${primarySave.saveDc}) — no trip. Versatile Trickster still lets you Trip another creature within 5 feet of the spectral hand:`;
    }
    return `Trip applied to <b>${targetName}</b>. Versatile Trickster allows you to also Trip another creature within 5 feet of the spectral hand:`;
}

function VersatileTricksterFlow({ targets, vtApplied, vtResult, targetName, playerStats, campaignName, characters, onClose, setVtResult, setVtApplied }) {
    // Same read-in-render pattern as StalkersFlurryFlow's stalkersFlurryOptions.
    const primarySave = getRuntimeValue(playerStats.name, 'versatileTricksterPrimarySave', campaignName);

    const handleVtTargetSelected = async (selectedTargetName) => {
        try {
            const { applyVersatileTrickster } = await import('../../../../services/automation/handlers/class-fighter-rogue/versatileTricksterHandler.js');
            const vtAction = getRuntimeValue(playerStats.name, 'versatileTricksterAction', campaignName);
            const res = await applyVersatileTrickster(vtAction, playerStats, campaignName, selectedTargetName, characters);
            setVtResult(res);
            setVtApplied(true);
        } catch (e) {
            // Catch hygiene (ShieldBashChoiceModal :66-73 family idiom,
            // fixpass#510): SecondaryTargetModal fire-and-forgets this handler,
            // so an uncaught REJECT here escapes as an UNHANDLED rejection.
            // Caught and logged instead — this milder face has no committed
            // latch (nothing to release): the picker stays open with its
            // selection retained and retryable.
            console.error(`Versatile Trickster failed for "${selectedTargetName}"`, e);
        }
    };

    if (vtApplied && vtResult) {
        return <RiderResultOverlay title="Versatile Trickster" description={vtResult.payload.description} onClose={onClose} />;
    }
    return (
        <SecondaryTargetModal
            title="Versatile Trickster"
            targets={targets}
            description={buildVersatileTricksterDescription(primarySave, targetName)}
            onTargetSelected={handleVtTargetSelected}
            onSkip={onClose}
            confirmLabel={CHOOSER_FOOTER_LABELS.tripSecondaryTarget}
            confirmIcon="fa-bolt"
            showSize={true}
        />
    );
}

function StalkersFlurryFlow({ targets, sfApplied, sfResult, targetName, playerStats, campaignName, onClose, setSfResult, setSfApplied }) {
    const stalkerOptions = getRuntimeValue(playerStats.name, 'stalkersFlurryOptions', campaignName);
    const isSuddenStrike = stalkerOptions?.includes('Sudden Strike');

    const applyMassFearRetarget = (selectedTargetName) => {
        const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const massFearIndex = targetEffects.findIndex(te => te.effect === 'mass_fear');
        if (massFearIndex === -1) return;
        const updatedEffects = [...targetEffects];
        updatedEffects[massFearIndex] = { ...updatedEffects[massFearIndex], target: selectedTargetName };
        writeTargetEffectsBucket(updatedEffects, campaignName);
    };

    const handleSfTargetSelected = async (selectedTargetName) => {
        setRuntimeValue(playerStats.name, 'stalkersFlurryChosenTarget', selectedTargetName, campaignName);
        if (isSuddenStrike) {
            setRuntimeValue(playerStats.name, 'pendingSuddenStrikeTarget', selectedTargetName, campaignName);
            setRuntimeValue(playerStats.name, 'pendingSuddenStrike', true, campaignName);
            onClose();
            return;
        }
        applyMassFearRetarget(selectedTargetName);
        setSfResult(buildStalkersFlurryResult(isSuddenStrike, selectedTargetName));
        setSfApplied(true);
    };

    if (sfApplied && sfResult) {
        return <RiderResultOverlay title="Stalker's Flurry" description={sfResult.payload.description} onClose={onClose} />;
    }
    return (
        <SecondaryTargetModal
            title="Stalker's Flurry"
            targets={targets}
            description={isSuddenStrike
                ? `Sudden Strike: Choose a target within 5 ft of <b>${targetName}</b> for your bonus action attack:`
                : `Mass Fear: Choose a target for the fear effect. The target and creatures within 10 ft will make a Wisdom save or be Frightened.`}
            onTargetSelected={handleSfTargetSelected}
            onSkip={onClose}
            confirmLabel={isSuddenStrike ? CHOOSER_FOOTER_LABELS.attackTarget : CHOOSER_FOOTER_LABELS.applyFear}
            confirmIcon="fa-bolt"
            showSize={true}
        />
    );
}

function buildStalkersFlurryResult(isSuddenStrike, selectedTargetName) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: "Stalker's Flurry",
            description: isSuddenStrike
                ? `Sudden Strike target set to <b>${selectedTargetName}</b>. You may now make a bonus action attack against this creature.`
                : `Mass Fear epicenter set to <b>${selectedTargetName}</b>. ${selectedTargetName} and creatures within 10 ft must make a Wisdom save or be Frightened.`,
        },
    };
}

function AttackRiderModal({ action, playerStats, campaignName, targetName, characters, onClose }) {
    const [selected, setSelected] = useState(null);
    const [selectedMulti, setSelectedMulti] = useState([]);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    const [versatileTricksterTargets, setVersatileTricksterTargets] = useState(null);
    const [vtApplied, setVtApplied] = useState(false);
    const [vtResult, setVtResult] = useState(null);
    const [stalkersFlurryTargets, setStalkersFlurryTargets] = useState(null);
    const [sfApplied, setSfApplied] = useState(false);
    const [sfResult, setSfResult] = useState(null);
    // DG 2026-11-06: pressing Apply Effects dispatches applyRiderOption,
    // which PAYS the Cunning Strike cost (ability_use row + Sneak dice
    // deducted) before awaiting save prompts — those stack behind this
    // still-open chooser. A Cancel pressed in that window kept the spend
    // but abandoned the effect (playbook §9 paid-cost family). Once
    // dispatched the choice is committed: Cancel/Apply disable until the
    // legs resolve (SaveAttackAoeModal `dispatched`-latch precedent —
    // state drives the disabled attribute, the ref guards same-tick
    // re-entry so a double-click can never pay a second cost row).
    // Pre-apply Cancel remains a free "roll with no effect" exit.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    useEffect(() => {
        if (applied && !result && !versatileTricksterTargets && !stalkersFlurryTargets) {
            onClose();
        }
    }, [applied, result, versatileTricksterTargets, stalkersFlurryTargets, onClose]);

    const options = riderOptionList(action);
    const maxEffects = riderMaxEffects(action);
    const multiSelect = maxEffects > 1;

    // Check for Versatile Trickster secondary targets after applying.
    // CLA-376: gate on `applied` alone — save-bearing single-option picks
    // (Trip) return null from applyRiderOption, so `result` truthiness hid the
    // chooser. applyRiderOption clears these keys at entry, so persisted keys
    // here are always this cast's fresh Trip scan.
    useEffect(() => {
        if (applied) {
            const secondaryTargets = getRuntimeValue(playerStats.name, 'versatileTricksterSecondaryTargets', campaignName);
            if (secondaryTargets && secondaryTargets.length > 0) {
                setVersatileTricksterTargets(secondaryTargets);
            }
        }
    }, [applied, playerStats.name, campaignName]);

    // Check for Stalker's Flurry secondary targets after applying
    useEffect(() => {
        if (applied && result) {
            const secondaryTargets = getRuntimeValue(playerStats.name, 'stalkersFlurrySecondaryTargets', campaignName);
            if (secondaryTargets && secondaryTargets.length > 0) {
                setStalkersFlurryTargets(secondaryTargets);
            }
        }
    }, [applied, result, playerStats.name, campaignName]);

    const handleApply = async () => {
        const chosenNames = multiSelect ? selectedMulti : (selected ? [selected] : []);
        if (chosenNames.length === 0 || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            // #1064-fu1: forward the roster (#1064's prop) as applyRiderOption's
            // 6th arg — the #34(i) condition-immunity gate in applyRiderEffect
            // reads the target off computedCharacters (never the runtime bucket).
            const res = await applyRiderOption(action, playerStats, campaignName, targetName, chosenNames, characters);
            setResult(res);
            // CLA-376: Trip save legs return null — open the VT picker off the
            // freshly-written (entry-cleared) persisted keys, not result truthiness.
            const vtTargets = getRuntimeValue(playerStats.name, 'versatileTricksterSecondaryTargets', campaignName);
            if (vtTargets && vtTargets.length > 0) setVersatileTricksterTargets(vtTargets);
            setApplied(true);
        } catch (e) {
            // Catch release (ShieldBashChoiceModal :66-73 family idiom,
            // fixpass#510): a REJECT committed nothing — release the latch and
            // the retained selection retries (a reject leaves this same target
            // retryable), never a dead-end committed face. Self-dispatch only
            // (no host leg), so there is no latchTargetRef to clear here.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error(`${action.name} failed`, e);
            setError(`Failed to apply ${action.name}: ${e.message}`);
        }
    };

    const toggleMultiSelect = (optName) => {
        setSelectedMulti(prev => {
            if (prev.includes(optName)) return prev.filter(n => n !== optName);
            if (prev.length >= maxEffects) return prev;
            return [...prev, optName];
        });
    };

    // Versatile Trickster secondary target selection
    if (versatileTricksterTargets && versatileTricksterTargets.length > 0) {
        return <VersatileTricksterFlow targets={versatileTricksterTargets} vtApplied={vtApplied} vtResult={vtResult} targetName={targetName} playerStats={playerStats} campaignName={campaignName} characters={characters} onClose={onClose} setVtResult={setVtResult} setVtApplied={setVtApplied} />;
    }

    // Stalker's Flurry secondary target selection
    if (stalkersFlurryTargets && stalkersFlurryTargets.length > 0) {
        return <StalkersFlurryFlow targets={stalkersFlurryTargets} sfApplied={sfApplied} sfResult={sfResult} targetName={targetName} playerStats={playerStats} campaignName={campaignName} onClose={onClose} setSfResult={setSfResult} setSfApplied={setSfApplied} />;
    }

    if (applied) {
        if (result) {
            return <RiderResultOverlay title={action.name} description={result.payload.description} onClose={onClose} />;
        }
        return null;
    }

    const labelText = buildRiderLabelText(multiSelect, maxEffects, targetName);
    const canApply = riderCanApply(multiSelect, selectedMulti, selected);

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {action.name}
                </div>
                <div className="sp-body">
                    {/* Catch-release error face (ShieldBashChoiceModal :112 family
                        shape, fixpass#510): a REJECT committed nothing, so the
                        chooser re-armed — this plain-text paragraph (React-escaped;
                        no sanitize sink needed) is the honest explanation. */}
                    {error && <p>{error}</p>}
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery):
                        buildRiderLabelText (:55-59) is an intentional-markup template
                        wrapping the GM-authored targetName in <b> — the allowlist
                        (sanitize.js:19) keeps the tag, strips hostile ones. Never return
                        to a raw dangerouslySetInnerHTML here (GM-authored-data face). */}
                    <p dangerouslySetInnerHTML={{ __html: sanitizeHtml(labelText) }}></p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {options.map((opt, i) => {
                            const effects = describeRiderOptionEffects(opt);
                            const isSelected = multiSelect ? selectedMulti.includes(opt.name) : selected === opt.name;
                            const inputType = multiSelect ? 'checkbox' : 'radio';
                            const inputChecked = isSelected;
                            const handleChange = multiSelect
                                ? () => toggleMultiSelect(opt.name)
                                : () => setSelected(opt.name);
                            return (
                                <label key={i} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type={inputType}
                                        name={multiSelect ? `riderOption_${i}` : 'riderOption'}
                                        aria-label={riderOptionAriaLabel(opt, targetName)}
                                        checked={inputChecked}
                                        onChange={handleChange}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <strong>{opt.name}</strong>
                                    {effects.length > 0 && <span style={{ opacity: 0.8, marginLeft: '8px' }}>— {effects.join(', ')}</span>}
                                </label>
                            );
                        })}
                    </div>
                    {multiSelect && (
                        <p style={{ opacity: 0.7, fontSize: '0.85em', marginTop: '8px' }}>
                            {selectedMulti.length}/{maxEffects} selected
                        </p>
                    )}
                    {dispatched && (
                        <p className="sp-note">
                            {isCunningStrikeFeatureName(action.name)
                                ? 'Cunning Strike cost is already committed — resolve the effect to continue.'
                                : 'Effects are being applied — this choice is already committed.'}
                        </p>
                    )}
                </div>
                <ChooserModalFooter
                    confirmIcon="fa-bolt"
                    confirmLabel={multiSelect ? CHOOSER_FOOTER_LABELS.applyEffects : CHOOSER_FOOTER_LABELS.applyEffect}
                    onConfirm={handleApply}
                    confirmDisabled={!canApply}
                    committed={dispatched}
                    declineLabel={CHOOSER_FOOTER_LABELS.cancel}
                    onDecline={onClose}
                />
            </div>
        </div>
    );
}

export default AttackRiderModal;
