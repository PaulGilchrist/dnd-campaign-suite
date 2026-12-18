import { useRef, useState, useEffect } from 'react';
import './SecondaryTargetModal.css';
import { sanitizeHtml } from '../../../../services/ui/sanitize.js';
import { getTargetMapStatuses, distanceBadgeText } from '../../../../services/maps/spellOverlayService.js';
import { useRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveLiveTargetHp } from '../../../../services/automation/handlers/healing/liveTargetHp.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function isOptionTarget(target) {
    return 'value' in target;
}

// Dead-row law (bug-heal-lanes-revive-dead-creatures, 2026-12-06): heal
// producers stamp dead candidates with `dead: true` (markDeadHealTargets /
// reanchorTargetsToLiveBoard, mirroring the shared heal seam's refusal
// predicate). Unlike the informs-only `At full HP` vacancy cue, a dead row
// IS gated here — the commit seam refuses a positive heal on the dead, so a
// selectable radio would only ever pay for a refusal; the row renders with a
// `Dead` cue, a disabled radio, and clicks never select it.
function isDeadTarget(target) {
    return !isOptionTarget(target) && target.dead === true;
}

function targetKeyOf(target) {
    return isOptionTarget(target) ? target.value : target.name;
}

// Row placement (backlog 2026-12-07 run BL heal-picker improve): candidates
// arrive in board order, so a dead creature rolled first parked a disabled
// `0 of N HP, Dead` row in the top slot the GM must scan past on every heal
// pick. Dead rows sink BELOW all living ones via a stable partition — living
// rows keep their board order, dead rows keep theirs; no wounded-vs-full
// tiering, no collapse UI. The gate FACE is untouched (disabled radio, Dead
// aria segment, .secondary-target-dead span) — placement only. Lanes that
// never stamp `dead` (every non-heal consumer, and option targets, which
// isDeadTarget refuses) hit the identity return, so they render the exact
// same list object — byte-identical markup.
function partitionDeadLast(targets) {
    const dead = targets.filter(isDeadTarget);
    if (dead.length === 0 || dead.length === targets.length) return targets;
    return [...targets.filter(t => !isDeadTarget(t)), ...dead];
}

// Never render current > max (backlog 2026-11-14 MM HoH mount-snapshot improve):
// the picker's mount row resolves `N` bucket-first but `M` may still fall back
// to a stale combatSummary max — the campaign-select re-seed (App.jsx) bakes
// 1/1 player placeholder rows, and a third-party currentHitPoints write from a
// tab whose mirror hydrated before party stats settle (the async
// seedCharacterRuntimeData window, or a stats-computation failure) creates a
// thin bucket {currentHitPoints} with no hitPoints — so the first paint read
// `Select EvasiveFighter, 60 of 1 HP (6000%)`. A current>max pair ALWAYS means
// the two halves came from different truths: no displayable HP fact exists, so
// skip the chip, the percent lane and the aria HP segment rather than
// fabricate a max. Honest pairs (bucket hitPoints first via resolveLiveTargetHp
// — `60 of 112`) render byte-identically to before.
function hasHpValues(target) {
    return target.currentHp != null && target.maxHp != null && target.currentHp <= target.maxHp;
}

function hpPercent(target) {
    return Math.round((target.currentHp / target.maxHp) * 100);
}

// Vacancy disclosure (2026-12-04 run AO heal-picker improve): a resolved,
// honest HP pair with nothing missing is a zero-vacancy heal target — the
// commit will pay the slot/die and heal 0 (`X is already at full HP`). The
// leaf mirrors the fixed resolveTargetHpBounds capacity gate the commit lanes
// run, so the cue can never contradict the post-commit disclosure. maxHp <= 0
// is never "full" (it fails hasHpValues anyway — belt against a 0/0 divide).
function isAtFullHp(target) {
    return hasHpValues(target) && target.maxHp > 0 && target.currentHp === target.maxHp;
}

function rowVisibilityFlags(target, showHp, showSize) {
    const isNpcOrMonster = !target || target.type === 'npc' || target.type === 'monster';
    return {
        shouldShowHp: showHp !== false && !isNpcOrMonster && hasHpValues(target),
        shouldShowSize: showSize && target.size,
    };
}

// Accessible name for a candidate row's radio (backlog 2026-11-13 EH): mirrors the
// explicit `Select <Name>` precedent in AllySelectionModal/EncounterMonsterTable.
// HP shown on the row stays information-complete via a clean separator, so AT row
// nav no longer announces the mashed concatenation ("Name55/132 HP (4%)").
// showFullHpCue (run AO vacancy-cue improve) rides the same comma-separated
// segment law as the row's visible chip, so AT hears the vacancy disclosure too.
function rowAriaLabel(target, shouldShowHp, showFullHpCue, dead) {
    const name = isOptionTarget(target) ? target.label : target.name;
    let label = `Select ${name}`;
    if (!isOptionTarget(target) && hasHpValues(target)) {
        label += shouldShowHp
            ? `, ${target.currentHp} of ${target.maxHp} HP`
            : `, ${hpPercent(target)}% HP`;
    }
    if (showFullHpCue) label += ', At full HP';
    if (dead) label += ', Dead';
    return label;
}

function TargetNameContent({ target, shouldShowSize, shouldShowHp, showFullHpCue, showDeadCue }) {
    return (
        <>
            <strong>{target.name}</strong>
            {shouldShowSize && <span className="secondary-target-size">({target.size})</span>}
            {shouldShowHp && <span className="secondary-target-hp">
                {target.currentHp}/{target.maxHp} HP ({hpPercent(target)}%)
            </span>}
            {!shouldShowHp && hasHpValues(target) && <span className="secondary-target-hp">
                {hpPercent(target)}%
            </span>}
            {/* Pre-commit vacancy cue (run AO heal-picker improve): the shipped
                MagicMissileArmedTargetWarning disclosure idiom — honest copy
                BEFORE the commit CTA can pay, INFORMS ONLY, never gates. The
                tooltip mirrors the post-commit disclosure face. */}
            {showFullHpCue && (
                <span
                    className="secondary-target-full-hp"
                    title="This creature is already at full HP — a heal committed here pays its cost and heals 0."
                >
                    At full HP
                </span>
            )}
            {showDeadCue && (
                <span
                    className="secondary-target-dead"
                    title="This creature is dead — healing does not revive the dead; a resurrection feature (e.g. Revivify) is required."
                >
                    Dead
                </span>
            )}
        </>
    );
}

function SecondaryTargetRow({ target, selected, showHp, showSize, fullHpCue, handleSelect, mapStatuses }) {
    const isSelected = selected === targetKeyOf(target);
    const { shouldShowHp, shouldShowSize } = rowVisibilityFlags(target, showHp, showSize);
    const status = !isOptionTarget(target) && mapStatuses ? mapStatuses[target.name] : null;
    const showFullHpCue = !!fullHpCue && !isOptionTarget(target) && isAtFullHp(target);
    const dead = isDeadTarget(target);
    // A dead row never selects: the disabled radio covers pointer hits on the
    // input, and the label-level onClick fires independently of the input's
    // disabled state, so the refusal is enforced here too (zero selection →
    // the confirm CTA stays disabled → the commit can never run the seam).
    const selectIfAlive = () => { if (!dead) handleSelect(targetKeyOf(target)); };
    return (
        <label
            className={`secondary-target-row ${isSelected ? 'secondary-target-selected' : ''} ${dead ? 'secondary-target-disabled' : ''}`}
            onClick={selectIfAlive}
        >
            <input
                type="radio"
                name="secondaryTarget"
                aria-label={rowAriaLabel(target, shouldShowHp, showFullHpCue, dead)}
                checked={isSelected}
                disabled={dead}
                onChange={selectIfAlive}
            />
            <span className="secondary-target-name">
                {isOptionTarget(target) ? (
                    <strong>{target.label}</strong>
                ) : (
                    <TargetNameContent
                        target={target}
                        shouldShowSize={shouldShowSize}
                        shouldShowHp={shouldShowHp}
                        showFullHpCue={showFullHpCue}
                        showDeadCue={dead}
                    />
                )}
            </span>
            {status && (
                <span className={`secondary-target-dist secondary-target-dist-${status.status}`}>
                    {distanceBadgeText(status)}
                </span>
            )}
        </label>
    );
}

// Bucket-live variant of the row (improve heal-modal-live-hp-echo): heal
// choosers pass `liveHp` so each candidate row subscribes to the target's
// runtime HP buckets — an SSE echo landing mid-dwell re-renders the row and
// its radio aria-label instead of stranding them on the open-moment snapshot.
// HP still resolves through resolveLiveTargetHp (bucket-first, cs-row
// fallback) — the same precedence the producer used at open time, so monsters
// (no runtime HP keys) keep their row values untouched. Snapshot consumers
// never mount this wrapper, so their rows render byte-identically.
function LiveHpTargetRow({ campaignName, ...rowProps }) {
    useRuntimeValue(rowProps.target.name, 'currentHitPoints', campaignName);
    useRuntimeValue(rowProps.target.name, 'hitPoints', campaignName);
    return <SecondaryTargetRow {...rowProps} target={{ ...rowProps.target, ...resolveLiveTargetHp(rowProps.target) }} />;
}

// Why-disabled affordance beside the confirm (see selectHint note below).
// Module-level so the picker's own branch complexity stays unchanged; renders
// NOTHING for consumers that omit selectHint, once a radio is checked,
// or when there is nothing to select.
function SelectTargetHint({ text, selected, targetCount }) {
    if (!text || selected || targetCount === 0) return null;
    return <span className="secondary-target-note secondary-target-select-hint">{text}</span>;
}

// Family committed-note (the fixpass#547 FlurryOfBlowsTargetPopup generic face —
// exact sibling extraction, #521/#524 copy): the committed confirm dispatch is
// why the footer faces are inert. The sp-note token rides the family CSS from
// common/SavePromptModal.css — not duplicated here (AOEConditionModal
// convention). Plain-escape JSX text.
function CommittedNote({ show }) {
    if (!show) return null;
    return (
        <p className="sp-note">
            Effects are being applied — this choice is already committed.
        </p>
    );
}

// Confirm CTA inertness gate (fixpass#550): inert when nothing is selected,
// the roster is empty, or the dispatch has committed. Module-level so the
// picker's own branch complexity stays unchanged (the SelectTargetHint
// idiom above).
function confirmGateClosed(selected, targetCount, dispatched) {
    return !selected || targetCount === 0 || dispatched;
}

// Dispatch + per-shape latch verdict (fixpass#550, #519 discipline — the
// verdicts the handleConfirm comment documents). The host callback's THENABLE
// shape is the observable window-end signal: settle releases the latch — the
// VT lane (fixpass#512's pinned retry face: its host swallows the reject and
// the picker stays open, selection retained, so a hold would wedge it) and
// unmount-first / await-then-unmount hosts alike (those settle only after
// this instance is gone — the release lands on an unmounting component,
// observationally a HOLD). An UNCAUGHT rejection releases + logs loud (the
// #510/#512 family never-wedge law — a wedge would strand the picker behind
// a dishonest committed face). A NON-THENABLE callback (the generic
// builder's promise-dropping wrapper arrows, sync hosts) surfaces no settle
// signal at all: HOLD — no leg here, the latch persists until the host
// unmounts, covering their cross-tick pending window.
function fireCommit(selected, onTargetSelected, release) {
    const outcome = onTargetSelected(selected);
    if (outcome && typeof outcome.then === 'function') {
        outcome.then(release, (e) => {
            release();
            console.error('SecondaryTargetModal: onTargetSelected rejected', e);
        });
    }
}

// skipLabel / onDismiss / dismissLabel are per-consumer props (improve LC 2026-11-14
// hoh-picker-skip-semantics): the HoH picker's onSkip is NOT a dismiss — it
// self-heals the monk through the same commit lane as a target pick (real focus
// spend), so that consumer relabels the button (`Heal self`) and passes a
// distinct zero-spend Cancel via onDismiss. Every consumer that omits these
// props renders the unchanged `Skip` face — no global rename.
// selectHint is the why-disabled affordance (backlog 2026-11-15 QY Revivify
// chooser improve): consumers whose confirm gate is "no radio checked yet" pass
// visible copy (e.g. `Select a creature first.`) that rides the established
// .secondary-target-note chrome while the confirm sits disabled and vanishes
// the moment a row is selected — the single-radio sibling of the multi-select
// choosers' `Label (N)` count face (MassHealModal/CreatureSelectionModal),
// which is uninformative on a 0/1 radio list. Consumers that omit the prop
// render the unchanged default face.
// fullHpCue is the heal-lane vacancy disclosure (2026-12-04 run AO improve):
// truthy only for consumers whose commit lane refuses/pays-zero at a full-HP
// target (Cure Wounds, Healing Word, Heal, Aura of Vitality — the healed
// spellGates lanes plus the HoH family). Candidates re-anchored onto live
// board HP (reanchorTargetsToLiveBoard + liveHp) that resolve honestly full
// gain an `At full HP` chip and aria segment BEFORE the commit CTA — the
// MagicMissileArmedTargetWarning disclosure idiom (INFORMS ONLY: rows, CTA
// and slot-payment logic are untouched, the post-commit honest disclosure
// stays). Consumers that omit the prop, or supply no resolvable HP pair,
// render byte-identical markup.
function SecondaryTargetModal({ title, titleId, targets, onTargetSelected, onSkip, featureDescription, description, confirmLabel, confirmIcon, showHp, showSize, hideConfirm, variantLabel, variantChecked, onVariantChange, variantDisabled, campaignName, attackerName, rangeFt, liveHp, fullHpCue, skipLabel, onDismiss, dismissLabel, selectHint }) {
    const [selected, setSelected] = useState(null);
    const [mapStatuses, setMapStatuses] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    // Escape rides the designed cancel lane (owner-sanctioned modal-family law
    // 2026-11-30, mirroring QuickMonsterSpawn/EffectAdder): the no-spend
    // onDismiss tier when the consumer provides one, otherwise the unpaid
    // Skip — never onTargetSelected. HoH's `Skip = Heal self` (a real Focus
    // spend) is exactly why onDismiss wins: Escape must equal explicit
    // Cancel, not commit. Bound at WINDOW so host lanes that already own
    // Escape on document (HandOfHealingModal, HandOfUltimateMercyModal,
    // HealingPoolModal) fire first and stand this one down via their
    // preventDefault (useWizardEscape's suppression law restated for
    // stacked pickers) — those lanes stay single-fire, byte-identical.
    useEffect(() => {
        const handleKey = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            if (onDismiss) onDismiss();
            else onSkip();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onDismiss, onSkip]);

    useEffect(() => {
        if (!campaignName || !attackerName || targets.length === 0) return undefined;
        let cancelled = false;
        const names = targets.filter(t => !isOptionTarget(t)).map(t => t.name);
        if (names.length === 0) return undefined;
        getTargetMapStatuses(campaignName, attackerName, names, rangeFt).then(statuses => {
            if (statuses && !cancelled) setMapStatuses(statuses);
        });
        return () => { cancelled = true; };
    }, [campaignName, attackerName, rangeFt]); // eslint-disable-line react-hooks/exhaustive-deps

    const iconClass = confirmIcon || 'fa-crosshairs';
    const label = confirmLabel || 'Attack';
    // Shared candidate-list source: partitioning here means every consumer
    // lane (Aura of Vitality, Healing Word, and every other picker riding
    // this modal) gets the ordering automatically — no per-caller divergence.
    const orderedTargets = partitionDeadLast(targets);

    const handleSelect = (targetName) => {
        setSelected(targetName);
    };

    // Committed latch (fixpass#550 — the SHARED-COMPONENT head of the #547
    // FlurryOfBlowsTargetPopup family, siblings #532/#536): handleConfirm fired
    // the onTargetSelected CONFIG callback with zero internal guard — a
    // same-tick double-press re-fired it before the host's clear/unmount could
    // land, DOUBLE-APPLYING await-then-callback consumers (proven in #547's
    // trace: the flurry Hand of Healing Healing-and-Harm branch). The face is
    // invisible to the onConfirm( keying scans (#513/#540). dispatchedRef is
    // set SYNCHRONOUSLY before the dispatch — unconditionally correct for
    // EVERY host shape. The committed face (all footer faces disabled + family
    // sp-note) vanishes with the unmount for unmount-first hosts and shows
    // through the pending window for await-behind-prop hosts (the generic
    // builder's wrapper-arrow lanes, the PowerWord gate's slot await).
    // Per-shape latch verdicts (#519 discipline — fireCommit above): a
    // THENABLE host callback settles observably → release at settle (the VT
    // lane's caught-and-logged reject keeps its #512 retry face; unmount
    // lanes' releases are no-ops); an UNCAUGHT rejection releases + logs loud
    // (#510/#512 never-wedge law); a NON-THENABLE callback (promise-dropping
    // wrappers, sync hosts) surfaces no signal → HOLD until the host unmounts.
    // Skip/dismiss faces join the latch because THIS component's onSkip is
    // consumer-defined and can itself be a spend lane (HoH `Heal self` — see
    // the skipLabel note below); Escape stays live — the close lane (#547
    // law). Per-instance lane scoping (#520 law): hosts mount/unmount this
    // instance on its modal-state lane — no in-place re-render to defer to
    // (contrast the #492 OpenHandTechniqueModal queue). jsdom fires onClick on
    // programmatically disabled buttons (#528 harness nuance) — the ref
    // carries the real guard.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleConfirm = () => {
        if (dispatchedRef.current) return;
        if (!selected) return;
        dispatchedRef.current = true;
        setDispatched(true);
        fireCommit(selected, onTargetSelected, () => {
            dispatchedRef.current = false;
            setDispatched(false);
        });
    };

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                {/* titleId: optional anchor for a wrapping shell's aria-labelledby
                    (backlog 2026-11-10 HD dialog tier). Undefined = no attribute,
                    zero DOM change for every other consumer. */}
                <div className="sp-header" id={titleId}>
                    <i className={`fa-solid ${iconClass}`}></i> {title}
                </div>
                <div className="sp-body">
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery): the
                        description prop is supplier-authored with intentional markup —
                        CharBonusActions.jsx:110 `<b>${targetName}</b>`, the AttackRider
                        VT/Sudden-Strike picker headers, `<strong>${range}</strong>`
                        restoration legs — over GM-authored names. The sink-level wrap
                        covers EVERY consumer (allowlist sanitize.js:19 keeps the tags,
                        strips hostile ones). Never return to a raw
                        dangerouslySetInnerHTML here (GM-authored-data face). */}
                    {description && <p dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} />}
                    {!description && targets.length > 0 && <p>Choose a target from the {targets.length} available:</p>}
                    <div className="secondary-target-list">
                        {orderedTargets.map((target, i) => {
                            const Row = liveHp && !isOptionTarget(target) ? LiveHpTargetRow : SecondaryTargetRow;
                            return (
                                <Row
                                    key={i}
                                    target={target}
                                    selected={selected}
                                    showHp={showHp}
                                    showSize={showSize}
                                    fullHpCue={fullHpCue}
                                    handleSelect={handleSelect}
                                    mapStatuses={mapStatuses}
                                    campaignName={campaignName}
                                />
                            );
                        })}
                    </div>
                    {variantLabel && (
                        <label className={`secondary-target-variant ${variantDisabled ? 'secondary-target-variant-disabled' : ''}`}>
                            <input
                                type="checkbox"
                                checked={!!variantChecked}
                                disabled={!!variantDisabled}
                                onChange={(e) => onVariantChange?.(e.target.checked)}
                            />
                            {variantLabel}
                        </label>
                    )}
                    {featureDescription && (
                        <p className="secondary-target-note">{featureDescription}</p>
                    )}
                    <CommittedNote show={dispatched} />
                </div>
                <div className="sp-actions">
                    {/* LIVE guard — rec #176 "always-true" refuted (it short-circuited the
                        boolean algebra: trivially-true when hideConfirm is falsy, but three
                        producers pass it truthy). Truth table (guard = confirm rendered):
                          hideConfirm=F, targets>0 -> T   (default: every creature picker)
                          hideConfirm=F, targets=0 -> T   (button shown, disabled below)
                          hideConfirm=T, targets>0 -> T   (defensive; no producer reaches it)
                          hideConfirm=T, targets=0 -> F   (REachable: GR/LR effect step with
                            hideConfirm={!hasEffects} fed the same empty array as targets —
                            GreaterRestorationHost / GreaterRestorationTargetPicker /
                            LesserRestorationTargetPicker) */}
                    {!hideConfirm || targets.length > 0 ? (
                        <button
                            className="sp-roll-btn"
                            onClick={handleConfirm}
                            disabled={confirmGateClosed(selected, targets.length, dispatched)}
                            type="button"
                        >
                            <i className={`fa-solid ${iconClass}`}></i> {label}
                        </button>
                    ) : null}
                    {/* Why-disabled affordance (see SelectTargetHint above): shown ONLY
                        while the gate that disables the confirm is "nothing checked",
                        so it disappears the moment a radio is selected. The confirm's
                        own disabled expression and handleConfirm guard are untouched —
                        pressing the disabled button still no-ops zero-write. */}
                    <SelectTargetHint text={selectHint} selected={selected} targetCount={targets.length} />
                    <button className="sp-dismiss-btn" onClick={onSkip} type="button" disabled={dispatched}>
                        {skipLabel || 'Skip'}
                    </button>
                    {/* Distinct no-spend dismiss tier (modal-family `Cancel` precedent:
                        AspectOfTheWildsModal / TeleportModal / FeatureChoiceModal) —
                        rendered only for consumers that pass a real dismiss handler. */}
                    {onDismiss && (
                        <button className="sp-dismiss-btn" onClick={onDismiss} type="button" disabled={dispatched}>
                            {dismissLabel || 'Cancel'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

export default SecondaryTargetModal;
