import { useRef, useState } from 'react';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const ACTION_TYPE_LABELS = {
    attack_rider: 'Attack Riders (on hit)',
    bonus_action: 'Bonus Actions',
    reaction: 'Reactions',
    skill_check: 'Skill Checks',
    movement: 'Movement',
    grant_attack: 'Grant Attack',
};

const ACTION_TYPE_ORDER = ['attack_rider', 'bonus_action', 'reaction', 'skill_check', 'movement', 'grant_attack'];

const ACTION_TYPE_HINTS = {
    attack_rider: 'on hit',
    bonus_action: 'bonus action',
    reaction: 'reaction',
    skill_check: 'skill check',
};

// MN-014: hints must reflect the maneuver's OWN trigger, not its actionType —
// Precision Attack (attack_roll_miss) was labelled "on hit" in the miss modal.
const TRIGGER_HINTS = {
    weapon_attack_hit: 'on hit',
    melee_weapon_attack_hit: 'on hit',
    attack_roll_miss: 'on miss',
    melee_attack_miss: 'on miss',
    melee_damage_taken: 'when hit in melee',
    replace_attack: 'to replace an attack',
};

function maneuverHint(m) {
    return TRIGGER_HINTS[m.trigger] || ACTION_TYPE_HINTS[m.actionType] || '';
}

// "Attack Riders (on miss)" when every rider in the offered group is miss-triggered,
// "(on hit)" when all are hit-triggered, plain when mixed.
function groupLabel(type, maneuvers) {
    if (type !== 'attack_rider') return ACTION_TYPE_LABELS[type] || type;
    const missCount = maneuvers.filter(m => m.trigger === 'attack_roll_miss' || m.trigger === 'melee_attack_miss').length;
    if (maneuvers.length > 0 && missCount === maneuvers.length) return 'Attack Riders (on miss)';
    if (missCount === 0) return 'Attack Riders (on hit)';
    return 'Attack Riders';
}

// MN-018: HIT-triggered riders require the attack to have actually hit.
const TRIGGER_PREDICATES = {
    weapon_attack_hit: (attack, playerName) => attack.attackerName === playerName && attack.hit === true && (attack.weaponType === 'melee' || attack.weaponType === 'ranged' || attack.isUnarmedStrike),
    melee_weapon_attack_hit: (attack, playerName) => attack.attackerName === playerName && attack.hit === true && (attack.weaponType === 'melee' || attack.isUnarmedStrike),
    attack_roll_miss: (attack, playerName) => attack.attackerName === playerName && attack.hit === false,
    melee_attack_miss: (attack, playerName) => attack.targetName === playerName && (attack.weaponType === 'melee' || attack.isUnarmedStrike) && attack.hit === false,
    melee_damage_taken: (attack, playerName) => attack.targetName === playerName && (attack.weaponType === 'melee' || attack.isUnarmedStrike),
    melee_attack_straight_line: (attack, playerName) => attack.attackerName === playerName && (attack.weaponType === 'melee' || attack.isUnarmedStrike),
    replace_attack: (attack, playerName) => attack.attackerName === playerName && attack.replacingAttack === true,
};

function buildLastAttackContext(lastAttack) {
    if (!lastAttack) return null;
    return {
        hit: lastAttack.hit,
        isCrit: lastAttack.isCrit || false,
        weaponType: lastAttack.weaponType || null,
        isUnarmedStrike: lastAttack.isUnarmedStrike || false,
        replacingAttack: lastAttack.replacingAttack || false,
        attackerName: lastAttack.attackerName || null,
        targetName: lastAttack.targetName || null,
    };
}

function computeManeuverList({ availableManeuvers, allManeuvers, selectionMode, isPromptMode, attackContext, lastAttack, knownManeuvers, playerStats }) {
    if (availableManeuvers && availableManeuvers.length > 0) return availableManeuvers;
    if (!allManeuvers || allManeuvers.length === 0) return [];
    if (selectionMode) return allManeuvers;
    if (!isPromptMode) {
        return allManeuvers.filter(m => knownManeuvers.includes(m.name));
    }
    const effectiveAttack = attackContext || buildLastAttackContext(lastAttack);
    if (!effectiveAttack) {
        return allManeuvers.filter(m => knownManeuvers.includes(m.name));
    }
    const playerName = playerStats?.name;
    return allManeuvers.filter(m => {
        if (!knownManeuvers.includes(m.name)) return false;
        if (!m.trigger || m.trigger === 'any') return true;
        // MN-018: HIT-triggered riders require the attack to have actually hit.
        const predicate = TRIGGER_PREDICATES[m.trigger];
        return predicate ? predicate(effectiveAttack, playerName) : false;
    });
}

function computeHasSuperiorityDice(playerStats) {
    if (!playerStats?.name) return true;
    const dice = getRuntimeValue(playerStats.name, 'superiorityDice');
    const value = dice != null ? Number(dice) : (playerStats._trackedResources?.superiorityDice?.current || 0);
    return value > 0;
}

function shouldShowUseGroup(type, isPrompt, groupedManeuvers, knownManeuvers) {
    if (type === 'skill_check') return false;
    if (isPrompt) return !!groupedManeuvers[type];
    if (type === 'attack_rider') return false;
    return !!groupedManeuvers[type] && groupedManeuvers[type].some(m => knownManeuvers.includes(m.name));
}

function groupManeuversByType(maneuverList) {
    const grouped = {};
    for (const m of maneuverList) {
        const type = m.actionType || 'other';
        if (!grouped[type]) grouped[type] = [];
        grouped[type].push(m);
    }
    return grouped;
}

function SpOverlay({ wide, children }) {
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className={wide ? 'sp-modal sp-modal--wide' : 'sp-modal'}>
                {children}
            </div>
        </div>
    );
}

function AppliedResultView({ result, onClose }) {
    return (
        <SpOverlay>
            <div className="sp-header">
                <i className="fa-solid fa-bolt"></i> {result.payload.name || 'Maneuver'}
            </div>
            {/* JSX text render — the executeManeuver family (executeManeuver.js +
                combatSuperiorityUtils.js) builds PLAIN prose (maneuver name, die
                description, target/ally names, save outcome); zero intentional
                markup — the markup-bearing executeActionManeuvers templates ride
                OTHER lanes (SecondaryTargetModal descriptions / the sanitized
                CharSheet popup), never this sink. Never dangerouslySetInnerHTML:
                targetName/allyName are GM-authored-data (injection-audit Wave C
                #20, PLAIN-ESCAPE class — HurlThroughHell/Clairvoyant precedent
                shape). */}
            <div className="sp-body">{result.payload.description}</div>
            <div className="sp-actions">
                <button className="sp-roll-btn" onClick={onClose}>Done</button>
            </div>
        </SpOverlay>
    );
}

function SimpleNoticeView({ title, message, onClose }) {
    return (
        <SpOverlay>
            <div className="sp-header">
                <i className="fa-solid fa-bolt"></i> {title}
            </div>
            <div className="sp-body">
                <p>{message}</p>
            </div>
            <div className="sp-actions">
                <button className="sp-dismiss-btn" onClick={onClose}>Close</button>
            </div>
        </SpOverlay>
    );
}

function SelectionGroupCheckbox({ maneuver, isSelected, atMax, onToggle }) {
    return (
        <div style={{ marginBottom: '2px' }}>
            <label
                style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    padding: '6px 10px',
                    borderRadius: '4px',
                    cursor: atMax ? 'not-allowed' : 'pointer',
                    background: isSelected ? 'rgba(255,255,255,0.12)' : 'transparent',
                    border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent',
                    opacity: atMax ? 0.5 : 1,
                }}
            >
                <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => {
                        if (!atMax) onToggle(maneuver.name);
                    }}
                    disabled={atMax}
                    style={{ marginTop: '2px', flexShrink: 0 }}
                />
                <div style={{ flex: 1 }}>
                    <div>
                        <strong>{maneuver.name}</strong>
                    </div>
                    {maneuver.description && (
                        <div style={{ fontSize: '0.85em', opacity: 0.7, marginTop: '2px', lineHeight: 1.3 }}>
                            {maneuver.description}
                        </div>
                    )}
                </div>
            </label>
        </div>
    );
}

function ManeuverRadioItem({ maneuver, isSelected, onSelect }) {
    return (
        <label
            style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '6px 10px',
                marginBottom: '2px',
                borderRadius: '4px',
                cursor: 'pointer',
                background: isSelected ? 'rgba(255,255,255,0.12)' : 'transparent',
                border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent',
            }}
        >
            <input
                type="radio"
                name="combatManeuver"
                checked={isSelected}
                onChange={() => onSelect(maneuver.name)}
                style={{ marginTop: '2px', flexShrink: 0 }}
            />
            <div style={{ flex: 1 }}>
                <div>
                    <strong>{maneuver.name}</strong>
                    <span style={{ opacity: 0.7, marginLeft: '6px', fontSize: '0.85em' }}>
                        — {maneuverHint(maneuver)}
                    </span>
                </div>
                {maneuver.description && (
                    <div style={{ fontSize: '0.85em', opacity: 0.7, marginTop: '2px', lineHeight: 1.3 }}>
                        {maneuver.description}
                    </div>
                )}
            </div>
        </label>
    );
}

function SelectionView({ isPrompt, knownManeuvers, maxOptions, selectedForSelection, groupedManeuvers, toggleSelection, handleConfirmSelection, handleClearSelection, dispatched, onClose }) {
    const isKnown = knownManeuvers.length > 0;
    return (
        <SpOverlay wide>
            <div className="sp-header">
                <i className="fa-solid fa-bolt"></i> {isPrompt ? 'Combat Superiority — Choose Maneuver' : 'Combat Superiority — Select Maneuvers'}
            </div>
            <div className="sp-body">
                <p>
                    {isKnown
                        ? `Your known maneuvers: ${knownManeuvers.length}. You can know up to ${maxOptions}. Select your maneuvers below. You can change your selection at any time.`
                        : `Choose up to ${maxOptions} maneuvers. You learn 3 at level 3, and gain more at levels 7, 10, and 15.`
                    }
                </p>
                <p style={{ opacity: 0.7, marginTop: '4px' }}>
                    {selectedForSelection.length}/{maxOptions} selected
                </p>
                {ACTION_TYPE_ORDER.filter(t => groupedManeuvers[t]).map(type => (
                    <div key={type} style={{ marginTop: '12px' }}>
                        <h4 style={{ margin: '0 0 4px 0', fontSize: '0.95em', opacity: 0.9 }}>
                            {groupLabel(type, groupedManeuvers[type])}
                        </h4>
                        {groupedManeuvers[type].map(m => (
                            <SelectionGroupCheckbox
                                key={m.name}
                                maneuver={m}
                                isSelected={selectedForSelection.includes(m.name)}
                                atMax={selectedForSelection.length >= maxOptions && !selectedForSelection.includes(m.name)}
                                onToggle={toggleSelection}
                            />
                        ))}
                    </div>
                ))}
                {/* Family committed-note (AttackRiderModal :349-355 generic
                    face — this modal has no paid cost, so the non-CS copy
                    rides): the committed dispatch is why every footer face is
                    inert. */}
                {dispatched && (
                    <p className="sp-note">
                        Effects are being applied — this choice is already committed.
                    </p>
                )}
            </div>
            <div className="sp-actions">
                <button
                    className="sp-roll-btn"
                    onClick={handleConfirmSelection}
                    disabled={selectedForSelection.length === 0 || dispatched}
                >
                    <i className="fa-solid fa-check"></i> Confirm Selection
                </button>
                {isKnown && (
                    <button className="sp-dismiss-btn" onClick={handleClearSelection} disabled={dispatched}>
                        Clear Selection
                    </button>
                )}
                <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
            </div>
        </SpOverlay>
    );
}

function UseView({ isPrompt, groupedManeuvers, knownManeuvers, selectedForUse, setSelectedForUse, handleUseManeuver, handleReopenSelection, dispatched, onClose }) {
    return (
        <SpOverlay>
            <div className="sp-header">
                <i className="fa-solid fa-bolt"></i> {isPrompt ? 'Combat Superiority — Use Maneuver' : 'Combat Superiority — Choose Maneuver'}
            </div>
            <div className="sp-body">
                <p>{isPrompt ? 'Choose a maneuver to use:' : 'Choose a maneuver to use:'}</p>
                {ACTION_TYPE_ORDER.filter(t => shouldShowUseGroup(t, isPrompt, groupedManeuvers, knownManeuvers)).map(type => (
                    <div key={type} style={{ marginTop: '12px' }}>
                        <h4 style={{ margin: '0 0 4px 0', fontSize: '0.95em', opacity: 0.9 }}>
                            {groupLabel(type, groupedManeuvers[type])}
                        </h4>
                        {groupedManeuvers[type].filter(m => knownManeuvers.includes(m.name)).map(m => (
                            <ManeuverRadioItem
                                key={m.name}
                                maneuver={m}
                                isSelected={selectedForUse === m.name}
                                onSelect={setSelectedForUse}
                            />
                        ))}
                    </div>
                ))}
                {/* Family committed-note (AttackRiderModal :349-355 generic
                    face — this modal has no paid cost, so the non-CS copy
                    rides): the committed dispatch is why every footer face is
                    inert. */}
                {dispatched && (
                    <p className="sp-note">
                        Effects are being applied — this choice is already committed.
                    </p>
                )}
            </div>
            <div className="sp-actions">
                <button className="sp-roll-btn" onClick={handleUseManeuver} disabled={!selectedForUse || dispatched}>
                    <i className="fa-solid fa-bolt"></i> Use Maneuver
                </button>
                <button className="sp-dismiss-btn" onClick={handleReopenSelection} disabled={dispatched}>
                    <i className="fa-solid fa-gear"></i> Manage Maneuvers
                </button>
                <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
            </div>
        </SpOverlay>
    );
}

function CombatSuperiorityModal({ payload, onConfirm, onReopenSelection, onClose }) {
    const {
        allManeuvers,
        knownManeuvers,
        maxOptions,
        selectionMode,
        availableManeuvers,
        attackContext,
        skillContext,
        lastAttack,
        playerStats,
    } = payload || {};

    const [selectedForSelection, setSelectedForSelection] = useState(knownManeuvers || []);
    const [selectedForUse, setSelectedForUse] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom — the
    // shorter double-click exposure ShieldBash carried pre-#481; fixpass#511
    // consistency family): every onConfirm leg here (use / confirm-selection /
    // clear-selection / reopen-fallback) dispatches to the host
    // (handleCombatSuperiorityConfirm), which writes and closes the lane — no
    // indefinite save-listener wait behind the prop (contrast Open Hand), so
    // the exposure is the same-tick double-press window itself. ONE latch
    // guards all dispatch legs: state drives the views' disabled faces, the
    // ref guards same-tick re-entry. The use leg releases on a REJECTED
    // dispatch (ShieldBash's catch-release: retryable, selection retained).
    // Every RESOLVED leg HOLDS — the host's resolve value is not a contract
    // (it resolves undefined on every real success path, and null is a success
    // signal elsewhere in the family), so a resolved dispatch is committed,
    // never an honest unlatch (contrast ShieldBash's skip-leg null). No
    // host-advance reset: the host unmounts on dispatch; its reopen lane
    // replaces the payload in place only from an UNCOMMITTED state (contrast
    // the flurry queue's latchTargetRef, OpenHandTechniqueModal fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    if (!payload) return null;

    const isPromptMode = !!attackContext || !!skillContext;
    const isPrompt = isPromptMode;

    const hasSuperiorityDice = computeHasSuperiorityDice(playerStats);

    const toggleSelection = (maneuverName) => {
        setSelectedForSelection(prev => {
            if (prev.includes(maneuverName)) {
                return prev.filter(n => n !== maneuverName);
            }
            if (prev.length >= maxOptions) return prev;
            return [...prev, maneuverName];
        });
    };

    const handleConfirmSelection = () => {
        if (selectedForSelection.length === 0 || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(selectedForSelection, null);
    };

    const handleClearSelection = () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm([], null);
    };

    const handleReopenSelection = () => {
        if (onReopenSelection) {
            onReopenSelection().catch(e => console.error('[CombatSuperiorityModal] Reopen selection failed:', e));
        } else {
            // Reopen-fallback leg: the same onConfirm dispatch lane — latched.
            if (dispatchedRef.current) return;
            dispatchedRef.current = true;
            setDispatched(true);
            onConfirm(selectedForSelection, null);
        }
    };

    const handleUseManeuver = async () => {
        if (!selectedForUse || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const res = await onConfirm(null, selectedForUse);
            setResult(res);
            setApplied(true);
        } catch (e) {
            // Failed dispatch releases the latch: the retained selection retries
            // instead of sitting wedged behind a committed face.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('[CombatSuperiorityModal] Use maneuver failed:', e);
        }
    };

    const maneuverList = computeManeuverList({ availableManeuvers, allManeuvers, selectionMode, isPromptMode, attackContext, lastAttack, knownManeuvers, playerStats });

    const groupedManeuvers = groupManeuversByType(maneuverList);

    const knownManeuverObjects = selectionMode ? [] : maneuverList.filter(m => knownManeuvers.includes(m.name));

    if (!selectionMode && applied && result) {
        return <AppliedResultView result={result} onClose={onClose} />;
    }

    if (!selectionMode && !hasSuperiorityDice) {
        return <SimpleNoticeView title="Combat Superiority" message="No Superiority Dice remaining. Recharges on a Short or Long Rest." onClose={onClose} />;
    }

    if (selectionMode) {
        return (
            <SelectionView
                isPrompt={isPrompt}
                knownManeuvers={knownManeuvers}
                maxOptions={maxOptions}
                selectedForSelection={selectedForSelection}
                groupedManeuvers={groupedManeuvers}
                toggleSelection={toggleSelection}
                handleConfirmSelection={handleConfirmSelection}
                handleClearSelection={handleClearSelection}
                dispatched={dispatched}
                onClose={onClose}
            />
        );
    }

    if (knownManeuverObjects.length === 0) {
        return <SimpleNoticeView title="Combat Superiority" message="No maneuvers selected. Use Combat Superiority again to select your maneuvers." onClose={onClose} />;
    }

    return (
        <UseView
            isPrompt={isPrompt}
            groupedManeuvers={groupedManeuvers}
            knownManeuvers={knownManeuvers}
            selectedForUse={selectedForUse}
            setSelectedForUse={setSelectedForUse}
            handleUseManeuver={handleUseManeuver}
            handleReopenSelection={handleReopenSelection}
            dispatched={dispatched}
            onClose={onClose}
        />
    );
}

export default CombatSuperiorityModal;
