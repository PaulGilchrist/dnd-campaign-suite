import { useState, useEffect, useRef } from 'react';
import './SecondaryTargetModal.css';
import CreatureBadge from '../../../common/CreatureBadge.jsx';
import { getCurrentOverlayTarget, getCreaturesInsideOverlay, getTargetMapStatuses, distanceBadgeText } from '../../../../services/maps/spellOverlayService.js';
import { loadActiveIndoorMap, listTokenCandidates, computeCubeMembership } from '../../../../services/maps/areaMembership.js';
import { getWardEffectKeys } from '../../../../services/rules/spells/spellCastService/execution/blockChecks.js';
import { getEffectDefinition } from '../../../../services/combat/conditions/targetEffectDefinitions.js';
import { getRuntimeValue, useRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveLiveTargetHp } from '../../../../services/automation/handlers/healing/liveTargetHp.js';
import { sanitizeHtml } from '../../../../services/ui/sanitize.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

// SP-005 unpaid-commit refusal face (bug-complexspell-sibling-confirms-missing-
// unpaid-slot-gate): the gated chooser lanes pay at confirm (createConfirmHandler),
// so a slot drained by a concurrent tab while the picker dwells comes back from
// onConfirm as a refusal string — the lane keeps pending armed, this picker stays
// open and renders the copy on its own sp-note sp-note-danger face (the shipped
// MagicMissileTargetPopup UnpaidRefusalNote transport). A module component (not
// an inline &&) keeps the picker under the complexity cap. The tail copy is
// RESOURCE-NEUTRAL by owner ruling (B6-1): this note is shared across ~20 hosts
// whose refusal heads span slot lanes AND use-based lanes (Breath Weapon uses no
// slots at all; Channel Divinity is a use resource) — the tail must never name
// slots or "cast"; each head already names its own resource and recharge.
function UnpaidRefusalNote({ refusal }) {
    if (!refusal) return null;
    return (
        <p className="sp-note sp-note-danger" role="alert" data-testid="picker-unpaid-refusal">
            <i className="fa-solid fa-triangle-exclamation"></i>{' '}
            {refusal} Nothing was spent — Skip, or try again once the resource is available.
        </p>
    );
}

// Committed-latch + catch-release note (fixpass#520 A6 central, the #510–#512
// latch family — MassHealModal fixpass#519 generic face, MagicMissileTargetPopup
// fixpass#518 CommittedVolleyNote/ConfirmErrorNote transport twin): the confirm
// dispatch is in flight (or committed against this lane) and the CTA is inert —
// these notes are the honest reason / the honest failure. Mutually exclusive
// faces (the catch releases the latch before the error rides). A module
// component (UnpaidRefusalNote idiom) keeps the picker under the complexity
// cap.
function CommittedDispatchNote({ dispatched, error }) {
    if (error) {
        return (
            <p className="sp-note sp-note-danger" role="alert" data-testid="picker-confirm-error">
                <i className="fa-solid fa-triangle-exclamation"></i> {error}
            </p>
        );
    }
    if (!dispatched) return null;
    return (
        <p className="sp-note" data-testid="picker-committed">
            Effects are being applied — this choice is already committed.
        </p>
    );
}

// Un-armed area-helper explainer (backlog 2026-12-09 run CJ): when a spell
// authors the cube helper (areaCubeFt) but it cannot arm — no active INDOOR
// map, or no candidate holds a token on it — the picker would otherwise
// silently degrade to the plain free roster multi-select with zero signal.
// This one-line secondary hint names why the spatial helper is missing and
// how to get one. Armed (areaCenters non-empty) or non-area consumers render
// nothing. A module component (UnpaidRefusalNote idiom) keeps the picker
// body under the complexity cap; purely informational — zero writes.
function AreaHelperUnavailableNote({ show, title }) {
    if (!show) return null;
    return (
        <p className="secondary-target-note" data-testid="area-helper-unavailable-note">
            <i className="fa-solid fa-dungeon"></i>{' '}
            {`Position creature tokens on an active indoor map to center the ${title} cube.`}
        </p>
    );
}

// '' and non-numeric bucket values are the app's "no data" fingerprint
// (liveTargetHp.js storedNumber idiom) — treat them as absent, never render NaN.
function bucketNumber(name, key) {
    const stored = getRuntimeValue(name, key);
    if (stored == null || stored === '') return null;
    const num = Number(stored);
    return Number.isFinite(num) ? num : null;
}

// Per-row HP affordance. Monster/creature rows keep the combatSummary pair they
// arrive with (bucket HP keys never exist for them). PC rows take the character
// bucket as their ONLY HP truth: a mounted mid-session board can carry stub cs
// player rows with `currentHp: 1` placeholders, so feeding those to the picker
// would print a fabricated percentage (Known Quirks: the bucket is the HP truth
// face for players). No bucket pair → no chip (honest degradation to the bare
// name, the pre-improve face). A current>max pair means the halves came from
// different truths (SecondaryTargetModal hasHpValues law) — skip rather than
// invent a max.
function rowHpPercent(target) {
    const isPlayer = target.type === 'player';
    const currentHp = isPlayer ? bucketNumber(target.name, 'currentHitPoints') : target.currentHp;
    const maxHp = isPlayer ? bucketNumber(target.name, 'hitPoints') : target.maxHp;
    if (currentHp == null || maxHp == null || currentHp > maxHp || maxHp <= 0) return null;
    return `${Math.round((currentHp / maxHp) * 100)}%`;
}

// ── Heal-lane tiers (backlog 2026-12-09 run CL MCW-picker improve) ──
// Mirror of the SecondaryTargetModal law so a multi-select heal picker (Mass
// Cure Wounds) gets the SAME faces its single-target siblings (Aura of
// Vitality, Healing Word) already ship: live bucket HP text, the informs-only
// `At full HP` vacancy cue, the dead-row gate, and dead-last ordering. Every
// helper is opt-in per host prop — lanes that omit liveHp/fullHpCue carry no
// `dead` stamp (only reanchorTargetsToLiveBoard/markDeadHealTargets stamp one),
// so they render byte-identically.

// Dead-row gate (SecondaryTargetModal dead-row law, bug-heal-lanes-revive-
// dead-creatures): a stamped candidate renders DISABLED with a `Dead` cue and
// never selects — the commit seam refuses a positive heal on the dead, so a
// checkable box would only ever pay for a refusal. Strings are never dead.
function isDeadTarget(target) {
    return typeof target === 'object' && target !== null && target.dead === true;
}

// Dead rows sink BELOW all living ones via a stable partition (backlog
// 2026-12-07 run BL ordering law). Lanes that never stamp `dead` hit the
// identity return — the exact same list object, byte-identical markup.
function partitionDeadLast(targets) {
    const dead = targets.filter(isDeadTarget);
    if (dead.length === 0 || dead.length === targets.length) return targets;
    return [...targets.filter(t => !isDeadTarget(t)), ...dead];
}

// Never render current > max (SecondaryTargetModal hasHpValues law): a half-
// mixed pair means the halves came from different truths — skip the chip
// rather than fabricate a max. Safe on string targets (undefined fields).
function hasHpValues(target) {
    return target.currentHp != null && target.maxHp != null && target.currentHp <= target.maxHp;
}

function hpPercent(target) {
    return Math.round((target.currentHp / target.maxHp) * 100);
}

// Zero-vacancy candidate (SecondaryTargetModal isAtFullHp law): the commit
// will pay the slot/die and heal 0. Mirrors the same capacity gate, so the
// cue can never contradict the post-commit disclosure.
function isAtFullHp(target) {
    return hasHpValues(target) && target.maxHp > 0 && target.currentHp === target.maxHp;
}

// Tooltip vocabulary shared with SecondaryTargetModal's rows (hover/AT copy).
const FULL_HP_CUE_TOOLTIP = 'This creature is already at full HP — a heal committed here pays its cost and heals 0.';
const DEAD_ROW_TOOLTIP = 'This creature is dead — healing does not revive the dead; a resurrection feature (e.g. Revivify) is required.';

// Heal-lane presentation flags for one candidate, resolved once per row (kept
// out of PickerTargetRow for the complexity ceiling): which HP chip face the
// name column gets (the live pair over the legacy percent chip), the vacancy
// cue, and the pair's aria segment. Lanes without the props keep the legacy
// percent chip and no cues.
function healLaneFace(target, liveHp, fullHpCue) {
    const showHealPair = !!liveHp && hasHpValues(target);
    return {
        showHealPair,
        healHpText: showHealPair ? `${target.currentHp} of ${target.maxHp} HP` : null,
        hpDisplay: showHealPair ? null : rowHpPercent(target),
        showFullHpCue: !!fullHpCue && isAtFullHp(target),
    };
}

// Cube-membership badge (area helper). One face table so the badge and the
// row's separating aria-label (backlog 2026-12-01 run E: screen readers got
// glued word-salad names like "ElderPaladinIn range · 10 ftOutside area")
// can never drift apart. The tooltip rides the title attribute only — it is
// hover/AT copy, never visible text, so the rows render byte-identically.
const AREA_STATUS_FACES = {
    inside: {
        cls: 'secondary-target-dist-in',
        text: 'In area',
        tooltip: 'This creature\'s map token is inside the centered cube.',
    },
    outside: {
        cls: 'secondary-target-dist-out',
        text: 'Outside area',
        tooltip: 'This creature\'s map token is provably outside the centered cube, so it cannot be selected.',
    },
    unknown: {
        cls: 'secondary-target-dist-off-map',
        text: 'No map token',
        tooltip: 'This creature has no map token, so its position relative to the centered cube is unknown — it can still be selected manually.',
    },
};

function AreaStatusBadge({ areaStatus }) {
    const face = AREA_STATUS_FACES[areaStatus];
    if (!face) return null;
    return <span className={`secondary-target-dist ${face.cls}`} title={face.tooltip}>{face.text}</span>;
}

// Ward/block cue vocabulary (protection-blind pickers, backlog 2026-12-03 run
// AI): a Globe/AMF/Forcecage candidate picker names the consequence ("this
// creature is already warded — spells into it are gated"), not the spell-name
// restatement. Icon/color/tooltip ride the targetEffects registry definition
// (the same vocabulary the cards' CreatureBadges use); the row itself renders
// CreatureBadge — no bespoke styling. Rows only read the ward store when the
// consumer passes wardCue (the Globe/AMF/Forcecage renderers); every other
// picker keeps its free-roster face byte-identical.
const WARD_CUE_LABELS = {
    globe_barrier: 'Protected by Globe',
    antimagic_field: 'Protected by Antimagic Field',
    forcecage: 'Protected by Forcecage',
};

function WardCueBadges({ wardKeys }) {
    return wardKeys.map(wardKey => {
        const def = getEffectDefinition(wardKey);
        return (
            <CreatureBadge
                key={wardKey}
                icon={def?.icon}
                label={WARD_CUE_LABELS[wardKey]}
                cls={def?.cls}
                tooltip={def?.description || WARD_CUE_LABELS[wardKey]}
            />
        );
    });
}

// Accessible name for a row's checkbox, mirroring the SecondaryTargetModal
// rowAriaLabel idiom (comma-separated segments, backlog 2026-11-13 EH): the
// label textContent used to concatenate the name, HP chip, distance chip and
// area badge into one glued string ("AasimarTestOff mapNo map token"). The
// explicit aria-label replaces that computation wholesale, so every segment
// the row shows visually (HP, distance, area status, Careful Spell mark)
// rides it as a distinct comma-separated token.
function rowAriaLabel({ name, hpDisplay, healHpText, status, areaStatus, carefulSpellProtected, wardCueLabels, showFullHpCue, dead }) {
    const parts = [name];
    if (healHpText) parts.push(healHpText);
    else if (hpDisplay) parts.push(`${hpDisplay} HP`);
    if (status) parts.push(distanceBadgeText(status));
    const face = AREA_STATUS_FACES[areaStatus];
    if (face) parts.push(face.text);
    if (carefulSpellProtected) parts.push('Careful Spell protected');
    for (const label of wardCueLabels) parts.push(label);
    if (showFullHpCue) parts.push('At full HP');
    if (dead) parts.push('Dead');
    return parts.join(', ');
}

// Name-column face of one candidate row: the bare name plus the HP chip (the
// heal-lane `50/103 HP (49%)` pair face when liveHp arms it, else the legacy
// percent chip), the informs-only `At full HP` vacancy cue, and the gated
// `Dead` cue (tooltips mirror SecondaryTargetModal's copy). A module component
// keeps PickerTargetRow inside the complexity ceiling.
function TargetNameFace({ target, showHealPair, hpDisplay, showFullHpCue, dead }) {
    return (
        <span className="secondary-target-name">
            <strong>{target.name || target}</strong>
            {showHealPair && (
                <span className="secondary-target-hp">
                    {target.currentHp}/{target.maxHp} HP ({hpPercent(target)}%)
                </span>
            )}
            {hpDisplay && (
                <span className="secondary-target-hp">
                    ({hpDisplay} HP)
                </span>
            )}
            {showFullHpCue && (
                <span className="secondary-target-full-hp" title={FULL_HP_CUE_TOOLTIP}>At full HP</span>
            )}
            {dead && (
                <span className="secondary-target-dead" title={DEAD_ROW_TOOLTIP}>Dead</span>
            )}
        </span>
    );
}

// Per-row presentation of one candidate. A component (not inline JSX) so the
// picker body stays inside the complexity ceiling; HP resolves through
// rowHpPercent at render — the runtime store is fully hydrated at campaign
// select, well before any cast opens this modal.
// areaStatus (Forcecage area helper, backlog 2026-12-01 run D): 'inside' |
// 'outside' | 'unknown' | null — null means the helper is not armed (every
// non-Forcecage consumer, and Forcecage with no spatial data, keeps today's
// free roster pick byte-identical). 'outside' rows are provably not in the
// chosen cube: disabled + marked, never checkable.
function PickerTargetRow({ target, selected, maxTargets, mapStatuses, areaStatus, metamagicHeighten, heightenTarget, heightenWasCheckedRef, wardCue, liveHp, fullHpCue, onToggle, onHeightenToggle }) {
    const name = target.name || target;
    const isSelected = selected.includes(name);
    const outsideArea = areaStatus === 'outside';
    const atMax = !outsideArea && maxTargets && typeof maxTargets === 'number' && selected.length >= maxTargets && !isSelected;
    const dead = isDeadTarget(target);
    const rowDisabled = atMax || outsideArea || dead;
    const { showHealPair, healHpText, hpDisplay, showFullHpCue } = healLaneFace(target, liveHp, fullHpCue);
    const status = mapStatuses ? mapStatuses[name] : null;
    const wardKeys = wardCue ? getWardEffectKeys(name) : [];
    const ariaLabel = rowAriaLabel({
        name,
        hpDisplay,
        healHpText,
        status,
        areaStatus,
        carefulSpellProtected: !!target.carefulSpellProtected,
        wardCueLabels: wardKeys.map(wardKey => WARD_CUE_LABELS[wardKey]),
        showFullHpCue,
        dead,
    });
    return (
        <label
            className={`secondary-target-row ${isSelected ? 'secondary-target-selected' : ''} ${rowDisabled ? 'secondary-target-disabled' : ''}`}
        >
            <input
                type="checkbox"
                aria-label={ariaLabel}
                checked={isSelected}
                disabled={rowDisabled}
                onChange={() => onToggle(name)}
            />
            <TargetNameFace
                target={target}
                showHealPair={showHealPair}
                hpDisplay={hpDisplay}
                showFullHpCue={showFullHpCue}
                dead={dead}
            />
            {status && (
                <span className={`secondary-target-dist secondary-target-dist-${status.status}`}>
                    {distanceBadgeText(status)}
                </span>
            )}
            <AreaStatusBadge areaStatus={areaStatus} />
            <WardCueBadges wardKeys={wardKeys} />
            {target.carefulSpellProtected && (
                <span className="sp-note" style={{ fontSize: '0.85em', color: '#4ade80', marginLeft: '4px' }}>✓ Careful Spell protected</span>
            )}
            {metamagicHeighten && (
                <span style={{ fontSize: '0.85em', color: '#60a5fa', display: 'inline-flex', alignItems: 'center', gap: '4px', marginLeft: '8px' }}>
                    <input
                        type="radio"
                        name="heightenTarget"
                        checked={heightenTarget === name}
                        onPointerDown={(e) => { heightenWasCheckedRef.current = e.currentTarget.checked; }}
                        onChange={(e) => { e.stopPropagation(); onHeightenToggle(name); }}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (heightenWasCheckedRef.current) {
                                onHeightenToggle(name); // was checked; no change event fires here -> toggle back to null
                            }
                            heightenWasCheckedRef.current = false;
                        }}
                        title="Select this target for Heightened Spell disadvantage"
                    />
                    Heighten
                    <span className="sp-note" style={{ fontSize: '0.8em', marginLeft: '4px' }}>(gives target disadvantage)</span>
                </span>
            )}
        </label>
    );
}

// Bucket-live variant of the row (SecondaryTargetModal LiveHpTargetRow law):
// heal choosers pass `liveHp` so each candidate row subscribes to the target's
// runtime HP buckets — an SSE echo landing mid-dwell re-renders the row and
// its checkbox aria-label instead of stranding them on the open-moment
// snapshot. HP still resolves through resolveLiveTargetHp (bucket-first,
// row fallback), the same precedence the re-anchor pass used at open time.
// Snapshot consumers never mount this wrapper, so their rows render byte-
// identically.
function LiveHpPickerRow({ campaignName, ...rowProps }) {
    const target = typeof rowProps.target === 'string' ? { name: rowProps.target } : rowProps.target;
    useRuntimeValue(target.name, 'currentHitPoints', campaignName);
    useRuntimeValue(target.name, 'hitPoints', campaignName);
    return <PickerTargetRow {...rowProps} target={{ ...target, ...resolveLiveTargetHp(target) }} />;
}

export default function CreatureSelectionModal({
    title,
    icon,
    targets,
    description,
    note,
    maxTargets,
    confirmLabel,
    confirmIcon,
    // picker-confirm-live-while-prompts-stack: consumers that dispatch a
    // fire-and-forget cast from onConfirm pass this once the cast is in
    // flight so the picker (which stays mounted behind the prompt queue)
    // cannot re-dispatch. Falsy default = byte-identical for every other
    // consumer.
    confirmDisabled,
    onConfirm,
    onSkip,
    defaultSelected,
    metamagicHeighten,
    heightenTarget,
    setHeightenTarget,
    campaignName,
    attackerName,
    rangeFt,
    // Forcecage area helper (backlog 2026-12-01 run D, owner shape "A:
    // in-modal area helper"): the authored cube side in feet (disk row).
    // Undefined for every other consumer — the picker stays a byte-identical
    // free roster multi-select.
    areaCubeFt,
    // Protection-blind pickers (backlog 2026-12-03 run AI): truthy only for
    // the Globe/AMF/Forcecage renderers — candidate rows for creatures
    // already carrying a ward te gain a CreatureBadge cue. Undefined
    // (falsy) for every other consumer keeps its face byte-identical.
    wardCue,
    // Heal-lane tiers (backlog 2026-12-09 run CL MCW-picker improve): `liveHp`
    // arms the bucket-live rows (resolveLiveTargetHp + bucket subscriptions,
    // the AoV/Healing Word SecondaryTargetModal pattern), `fullHpCue` the
    // informs-only `At full HP` vacancy disclosure. The dead-row gate and
    // dead-last ordering ride any `dead`-stamped candidate (producers re-anchor
    // via reanchorTargetsToLiveBoard). Consumers that omit these props render
    // byte-identically.
    liveHp,
    fullHpCue,
}) {
    const [selected, setSelected] = useState(defaultSelected || []);
    const [mapStatuses, setMapStatuses] = useState(null);
    // Refusal copy returned by an unpaid-gated confirm lane (see UnpaidRefusalNote).
    const [unpaidRefusal, setUnpaidRefusal] = useState(null);
    // Committed latch (#481/#511 held-latch family — fixpass#520 A6 CENTRAL:
    // this is the shared refusal-transport picker behind ~20 hosts, and
    // handleConfirm awaited onConfirm with ZERO internal guard, so a same-tick
    // double-press double-dispatched every picker-hosted lane. MagicMissile-
    // TargetPopup fixpass#518 is the shape twin: same SP-005 refusal-string
    // transport, same host-await-behind-prop window). State drives the CTA's
    // disabled face + the committed note; the ref guards same-tick re-entry.
    // Two honest unlatches — the refusal-string transport (an unpaid refusal
    // committed NOTHING: pending stays armed host-side, the retained selection
    // retries) and the dispatch catch (a host REJECT likewise committed
    // nothing — release, never wedge; #510-#512 law; the createConfirmHandler
    // applyFn throw rides, so this lane CAN reject). A committed resolve
    // (undefined) HOLDS: the host unmounts this picker on settle (await-then-
    // unmount family law), and the save-prompt-stack lane keeps it mounted but
    // inert behind the queue (the confirmDisabled prop twin, SaveAttackAoe).
    // LANE SCOPING (the #492 flurry law, useModalHandlers.js:11-33): the latch
    // is per-instance — every mounted picker IS one lane, so no latch can ever
    // cross lanes (a module-global flag is the mutant this shape kills); the
    // flurry/open-hand in-place multi-target lane is a DIFFERENT picker
    // (OpenHandTechniqueModal) whose #492 latchTargetRef + render-phase reset
    // stays untouched, and every CreatureSelectionModal host mounts/unmounts
    // this instance on its lane flag — no in-place re-render exists to defer
    // to (the MassHealModal fixpass#519 "no host-advance reset" shape). The
    // Skip/Escape faces stay live by this file's own zero-write-dismiss law
    // (the Escape === Skip window lane below) — the latch covers the dispatch
    // CTA only, the MM-popup transport twin's shape.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    const [confirmError, setConfirmError] = useState(null);
    // Area-helper state: empty centers = helper unavailable (no active indoor
    // map or no candidate holds a token → today's free pick renders
    // untouched); '' center = armed but no cube placed yet (free pick until
    // one is); areaStatus = { name: 'inside' | 'outside' | 'unknown' } once
    // centered. No mount-time doc is kept — every center change re-fetches
    // the active map (see handleAreaCenterSelect), so a second tab's token
    // moves are visible mid-pick (backlog 2026-12-01 run E).
    const [areaCenters, setAreaCenters] = useState([]);
    const [areaCenter, setAreaCenter] = useState('');
    const [areaStatus, setAreaStatus] = useState(null);
    // Un-armed explainer (backlog 2026-12-09 run CJ): true once the mount arm
    // check RESOLVES with no helper (no active indoor map or no candidate
    // holds a token) — never during the in-flight load, so the note cannot
    // flash while the map fetch is pending. Purely informational render.
    const [areaHelperUnavailable, setAreaHelperUnavailable] = useState(false);
    // Snapshot of the Heighten radio's native checkedness at pointerdown, before the
    // click completes. Radio change events never fire on an already-checked radio, so
    // re-click deselect is gated on this snapshot (and stays inert when the same click
    // newly selected the radio, since browsers dispatch change before click).
    const heightenWasCheckedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    // Escape rides the SAME lane as the explicit Skip button (owner-sanctioned
    // modal-family law 2026-11-30, mirroring QuickMonsterSpawn/EffectAdder):
    // nothing is written until Confirm, so Escape is a pure zero-write dismiss.
    // Bound at WINDOW (not document): hosts that already own Escape on their
    // document lane (ShortRestModal while this picker sub-mounts) fire FIRST —
    // their lanes preventDefault the event and this one stands down, so the
    // press stays single-fire with unchanged stage-specific semantics
    // (useWizardEscape's suppression law restated for stacked pickers).
    useEffect(() => {
        const handleKey = (e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) onSkip();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [onSkip]);

    useEffect(() => {
        if (!campaignName || !attackerName || targets.length === 0) return undefined;
        let cancelled = false;
        const names = targets.map(t => t.name || t);
        (async () => {
            const overlay = await getCurrentOverlayTarget(campaignName, attackerName);
            if (overlay && !cancelled) {
                const inside = await getCreaturesInsideOverlay(campaignName, overlay, names);
                if (inside.length && !cancelled) {
                    setSelected(prev => [...new Set([...prev, ...inside])]);
                }
            }
            const statuses = await getTargetMapStatuses(campaignName, attackerName, names, rangeFt);
            if (statuses && !cancelled) setMapStatuses(statuses);
        })();
        return () => { cancelled = true; };
    }, [campaignName, attackerName, rangeFt]); // eslint-disable-line react-hooks/exhaustive-deps

    // Area-helper arm: load the active indoor map once to arm the control and
    // list the token-holding candidates. No active map / outdoor map / zero
    // candidate tokens leaves the helper un-armed — the picker renders and
    // behaves exactly as the free roster pick it is today (criterion:
    // fallback face). This mount-time load is only the INITIAL value: every
    // center change re-fetches fresh map data below.
    useEffect(() => {
        if (!areaCubeFt || !campaignName || targets.length === 0) return undefined;
        let cancelled = false;
        (async () => {
            const mapData = await loadActiveIndoorMap(campaignName);
            if (cancelled) return;
            const centers = mapData
                ? listTokenCandidates(mapData, targets.map(t => t.name || t))
                : [];
            if (centers.length) setAreaCenters(centers);
            setAreaHelperUnavailable(!centers.length);
        })();
        return () => { cancelled = true; };
    }, [campaignName, areaCubeFt]); // eslint-disable-line react-hooks/exhaustive-deps

    // Fence for the center-change re-fetch: a slow earlier response must
    // never overwrite the outcome of a newer center selection.
    const areaFetchSeqRef = useRef(0);

    // Choosing the cube's center re-derives membership from FRESH map tokens:
    // it awaits loadActiveIndoorMap again (backlog 2026-12-01 run E — a
    // second tab's mid-pick token moves must be visible in this same open
    // picker, not a mount-time snapshot). Inside candidates are pre-checked,
    // provably-outside ones are dropped from the selection, and manual picks
    // among position-unknown candidates survive a center change (they were
    // never measurable). A null fresh doc (active map deactivated or flipped
    // to outdoor mid-pick, or map I/O failed) clears the badges and keeps the
    // free pick — the helper never blocks or crashes a cast on map I/O.
    const handleAreaCenterSelect = async (centerName) => {
        setAreaCenter(centerName);
        if (!centerName) {
            setAreaStatus(null);
            return;
        }
        const seq = ++areaFetchSeqRef.current;
        const mapData = await loadActiveIndoorMap(campaignName);
        if (seq !== areaFetchSeqRef.current) return;
        const names = targets.map(t => t.name || t);
        const membership = mapData
            ? computeCubeMembership(mapData, names, centerName, areaCubeFt)
            : null;
        if (!membership) {
            setAreaStatus(null);
            return;
        }
        // Keep the center list current too: a token moved onto the grid since
        // mount is now a valid cube center.
        setAreaCenters(listTokenCandidates(mapData, names));
        const status = {};
        for (const name of membership.inside) status[name] = 'inside';
        for (const name of membership.outside) status[name] = 'outside';
        for (const name of membership.unknown) status[name] = 'unknown';
        setAreaStatus(status);
        setSelected(prev => [...membership.inside,
            ...prev.filter(n => membership.unknown.includes(n))]);
    };

    const toggleTarget = (name) => {
        if (areaStatus && areaStatus[name] === 'outside') return;
        // Dead rows never toggle: the checkbox is disabled for pointer hits,
        // this guard covers every other caller lane (SecondaryTargetModal's
        // selectIfAlive law). Zero selection ⇒ a dead name can never reach
        // onConfirm.
        if (targets.some(t => isDeadTarget(t) && (t.name || t) === name)) return;
        setUnpaidRefusal(null);
        setSelected(prev =>
            prev.includes(name)
                ? prev.filter(n => n !== name)
                : !maxTargets || prev.length < maxTargets
                    ? [...prev, name]
                    : prev
        );
    };

    const handleHeightenSelect = (name) => {
        if (setHeightenTarget) {
            setHeightenTarget(heightenTarget === name ? null : name);
        }
    };

    const handleConfirm = async () => {
        if (selected.length === 0 || confirmDisabled || dispatchedRef.current) return;
        // Commit the latch BEFORE the host await (MM-popup :184-190 shape). A
        // refused (unpaid) confirm keeps the picker open (pending stays armed)
        // and returns its honest refusal copy; a committed one clears pending and
        // unmounts this host — the transport is refusal-only (MM-popup law).
        setUnpaidRefusal(null);
        setConfirmError(null);
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const refusal = await onConfirm(selected);
            if (typeof refusal === 'string') {
                // Honest unlatch: the unpaid refusal committed nothing — re-arm
                // the CTA for the post-refill retry (the refusal face carries
                // the copy).
                dispatchedRef.current = false;
                setDispatched(false);
                setUnpaidRefusal(refusal);
            }
        } catch (e) {
            // Catch release (#510-#512 law): the host's confirm REJECTED —
            // nothing committed on this leg; release the latch and the retained
            // selection retries, never a wedged committed face.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('CreatureSelectionModal: onConfirm rejected', e);
            setConfirmError(`Confirm failed: ${e.message}`);
        }
    };

    const iconClass = confirmIcon || 'fa-crosshairs';
    const label = confirmLabel || 'Confirm';
    // Shared candidate-list source (SecondaryTargetModal partitionDeadLast law):
    // partitioning here means every consumer lane gets dead-last ordering
    // automatically. Lanes that never stamp `dead` hit the identity return and
    // render the exact same list — byte-identical markup.
    const orderedTargets = partitionDeadLast(targets);

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className={`fa-solid ${icon}`}></i> {title}
                </div>
                <div className="sp-body">
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery — Wave B
                        SANITIZE bucket #14): the description prop is supplier-authored with
                        intentional <strong> markup over data-derived save types/ranges —
                        ElementalAttunementModal:381, SaveAttackAoeModal buildPickerCopy/
                        zoneOnlyPickerCopy, AOEConditionModal:697, HypnoticPatternModal:271,
                        MassSuggestionModal:386, SleepModal:64, TashasLaughterModal:397,
                        RadianceOfDawnModal:18. The sink-level wrap covers EVERY consumer
                        (allowlist sanitize.js:19 keeps the tags, strips hostile ones).
                        Never return to a raw dangerouslySetInnerHTML here (data-derived
                        face). The note face below takes the SAME wrap by the wave's #43
                        census override: the triage recorded note= as static/numeric-only,
                        but the re-census found markup-bearing suppliers it missed —
                        AOEConditionModal:698 `<strong>${conditionLabel}</strong>` plus the
                        static-<strong> notes at HypnoticPatternModal:272,
                        MassSuggestionModal:387, SleepModal:65, TashasLaughterModal:398. */}
                    {description && <p dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} />}
                    {!description && targets.length > 0 && <p>{description || `Choose ${maxTargets ? `up to ${maxTargets}` : 'multiple'} targets:`}</p>}
                    {note && <p className="sp-note" dangerouslySetInnerHTML={{ __html: sanitizeHtml(note) }} />}
                    <UnpaidRefusalNote refusal={unpaidRefusal} />
                    <CommittedDispatchNote dispatched={dispatched} error={confirmError} />
                    {areaCenters.length > 0 && (
                        <div className="secondary-target-note">
                            <label>
                                <i className="fa-solid fa-dungeon"></i>{' '}
                                {`Area helper — center the ${areaCubeFt}-ft cube on a creature with a map token: `}
                                <select
                                    data-testid="area-center-select"
                                    value={areaCenter}
                                    onChange={(e) => handleAreaCenterSelect(e.target.value)}
                                >
                                    <option value="">— no cube placed (free pick) —</option>
                                    {areaCenters.map(name => (
                                        <option key={name} value={name}>{`Center cube on ${name}`}</option>
                                    ))}
                                </select>
                            </label>
                        </div>
                    )}
                    <AreaHelperUnavailableNote
                        show={!areaCenters.length && areaHelperUnavailable}
                        title={title}
                    />
                    <div className="secondary-target-list">
                        {orderedTargets.map((target, i) => {
                            const Row = liveHp ? LiveHpPickerRow : PickerTargetRow;
                            return (
                                <Row
                                    key={i}
                                    target={target}
                                    selected={selected}
                                    maxTargets={maxTargets}
                                    mapStatuses={mapStatuses}
                                    areaStatus={areaStatus ? areaStatus[target.name || target] : null}
                                    metamagicHeighten={metamagicHeighten}
                                    heightenTarget={heightenTarget}
                                    heightenWasCheckedRef={heightenWasCheckedRef}
                                    wardCue={wardCue}
                                    liveHp={liveHp}
                                    fullHpCue={fullHpCue}
                                    campaignName={campaignName}
                                    onToggle={toggleTarget}
                                    onHeightenToggle={handleHeightenSelect}
                                />
                            );
                        })}
                        {targets.length === 0 && (
                            <p className="sp-note">No targets available.</p>
                        )}
                    </div>
                </div>
                <div className="sp-actions">
                    <button
                        className="sp-roll-btn"
                        onClick={handleConfirm}
                        disabled={selected.length === 0 || confirmDisabled || dispatched}
                        type="button"
                    >
                        <i className={`fa-solid ${iconClass}`}></i> {label} ({selected.length})
                    </button>
                    <button className="sp-dismiss-btn" onClick={onSkip} type="button">
                        Skip
                    </button>
                </div>
            </div>
        </div>
    );
}
