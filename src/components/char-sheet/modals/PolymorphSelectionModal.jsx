import React from 'react';
import { loadMonsters } from '../../../services/ui/dataLoader.js';
import { getClassFeatures } from '../../../services/character/classFeatures.js';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';
import './PolymorphSelectionModal.css';

function parseChallengeRating(crString) {
    if (!crString) return 0;
    if (crString.includes('/')) {
        const parts = crString.split('/');
        return parseFloat(parts[0]) / parseFloat(parts[1]);
    }
    return parseFloat(crString) || 0;
}

// wildShapeLimitations is prose from classRules.getDruidFeatures / classRules2024.getDruidFeatures:
// an "X only" clause enumerates the ALLOWED movement modes and a trailing
// "(no ...)" clause enumerates FORBIDDEN ones, e.g. 'walk only (no swim or fly)',
// 'walk or swim only (no fly)', 'walk, swim, or fly'. A mode is therefore allowed
// unless the no-clause names it, or an only-clause exists and excludes it.
const MOVEMENT_MODES = ['climb', 'swim', 'fly', 'burrow'];

function isSpeedAllowed(limitations, mode) {
    if (new RegExp(`\\bno\\b[^)]*\\b${mode}\\b`).test(limitations)) return false;
    const allowedClause = limitations.match(/^(.*?)\s+only\b/);
    return allowedClause ? allowedClause[1].includes(mode) : true;
}

// Named export exists so the limitation-polarity contract can be pinned with
// exact toEqual (test file); DOM lanes in both test files cover render.
// eslint-disable-next-line react-refresh/only-export-components
export function filterBeastSpeeds(beastSpeeds, limitations) {
    if (!beastSpeeds) return {};
    if (!limitations) return beastSpeeds;
    const filtered = {};
    if (beastSpeeds.walk) filtered.walk = beastSpeeds.walk;
    MOVEMENT_MODES.forEach(mode => {
        if (beastSpeeds[mode] && isSpeedAllowed(limitations, mode)) filtered[mode] = beastSpeeds[mode];
    });
    return filtered;
}

function formatSpeed(speeds) {
    const parts = [];
    if (speeds.walk) parts.push(`Walk ${speeds.walk}`);
    if (speeds.climb) parts.push(`Climb ${speeds.climb}`);
    if (speeds.swim) parts.push(`Swim ${speeds.swim}`);
    if (speeds.fly) parts.push(`Fly ${speeds.fly}`);
    return parts.join(', ');
}

function getBeastActionsSummary(actions) {
    if (!actions || actions.length === 0) return 'No actions';
    return actions.map(a => a.name).join(', ');
}

function filterCreatureList(allMonsters, { allowAnyCreature, excludeTypes, mode, effectiveMaxCR, wildShapeLimitations }) {
    let creatureList = allMonsters;
    if (!allowAnyCreature) {
        creatureList = creatureList.filter(m => m.type && m.type.toLowerCase() === 'beast');
    }

    if (excludeTypes.length > 0) {
        const lowerExclude = excludeTypes.map(t => t.toLowerCase());
        creatureList = creatureList.filter(m => !lowerExclude.includes((m.type || '').toLowerCase()));
    }

    if (mode === 'object_into_creature') {
        creatureList = creatureList.filter(m => {
            const cr = parseChallengeRating(m.challenge_rating);
            return cr <= 9;
        });
    } else {
        creatureList = creatureList.filter(m => {
            const cr = parseChallengeRating(m.challenge_rating);
            return cr <= effectiveMaxCR;
        });
    }

    if (!allowAnyCreature) {
        creatureList = creatureList.filter(m => {
            if (!wildShapeLimitations) return true;
            const filteredSpeeds = filterBeastSpeeds(m.speed, wildShapeLimitations);
            return filteredSpeeds.walk;
        });
    }

    return creatureList.sort((a, b) => {
        const crA = parseChallengeRating(a.challenge_rating);
        const crB = parseChallengeRating(b.challenge_rating);
        if (crA !== crB) return crA - crB;
        return a.name.localeCompare(b.name);
    });
}

function computeListCopy({ allowAnyCreature, mode, effectiveMaxCR, wildShapeLimitations }) {
    const listLabel = allowAnyCreature
        ? (mode === 'object_into_creature' ? 'Choose a creature form (CR 9 or lower)' : `Choose a creature form (CR ${effectiveMaxCR} or lower)`)
        : `Choose a beast form (CR ${effectiveMaxCR} or lower)`;
    const searchPlaceholder = allowAnyCreature ? 'Search creatures...' : 'Search beasts...';
    const noResultsMsg = allowAnyCreature
        ? (mode === 'object_into_creature' ? 'No creatures match the CR 9 requirement.' : `No creatures match the target's CR requirement.`)
        : `No beasts match ${wildShapeLimitations ? 'your Wild Shape limitations' : 'the target\'s CR requirement'}.`;
    return { listLabel, searchPlaceholder, noResultsMsg };
}

function resolveWildShapeLimitations(playerStats) {
    if (!playerStats) return null;
    return getClassFeatures(playerStats)?.wildShapeLimitations || 'walk only (no swim or fly)';
}

function resolveEffectiveMaxCR(playerStats, maxCR) {
    if (typeof maxCR === 'number') return maxCR;
    return getClassFeatures(playerStats)?.maxWildShapeChallengeRating || 0;
}

function LoadingView({ icon, title, rootRef }) {
    return (
        <div className="sp-overlay sp-overlay--evasion" ref={rootRef}>
            <div className="sp-modal" role="dialog" aria-modal="true" aria-label={title}>
                <div className="sp-header"><i className={`fa-solid ${icon}`}></i> {title}</div>
                <div className="sp-body"><p>Loading available creatures...</p></div>
            </div>
        </div>
    );
}

function ErrorView({ icon, title, error, onCancel, rootRef }) {
    return (
        <div className="sp-overlay sp-overlay--evasion" ref={rootRef}>
            <div className="sp-modal" role="dialog" aria-modal="true" aria-label={title}>
                <div className="sp-header"><i className={`fa-solid ${icon}`}></i> {title}</div>
                <div className="sp-body"><p className="sp-note">{error}</p></div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onCancel}>Close</button>
                </div>
            </div>
        </div>
    );
}

// Family committed-note (generic face — the non-CS copy rides, #521/#524
// shape): the committed confirm dispatch is why both footer faces are inert.
// Local face component (the LoadingView/ErrorView pattern; the family's note
// components follow TruePolymorphPathModal's UnpaidRefusalNote). Plain-escape
// JSX text.
function CommittedNote({ show }) {
    if (!show) return null;
    return (
        <p className="sp-note">
            Effects are being applied — this choice is already committed.
        </p>
    );
}

// Keyboard parity on every row (backlog 2026-11-17 focus entrance): activation
// semantics are UNCHANGED — Enter/Space route to the exact same onSelect the
// click fires (arm the row, never confirm), and Space's native scroll is
// preventDefault'ed like a real button. role=option + aria-selected mirrors
// the visible .selected arm.
function BeastRow({ beast, isSelected, wildShapeLimitations, onSelect }) {
    const cr = parseChallengeRating(beast.challenge_rating);
    const beastSpeeds = filterBeastSpeeds(beast.speed, wildShapeLimitations);
    const imageUrl = `https://paulgilchrist.github.io/dnd-tools/images/${beast.index}.jpg`;

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(beast);
        }
    };

    return (
        <div
            className={`wild-shape-beast-item ${isSelected ? 'selected' : ''}`}
            role="option"
            aria-selected={isSelected}
            tabIndex={0}
            onClick={() => onSelect(beast)}
            onKeyDown={handleKeyDown}
        >
            <div className="wild-shape-beast-avatar">
                <img
                    src={imageUrl}
                    alt={beast.name}
                    onError={(e) => { e.target.style.display = 'none'; }}
                />
            </div>
            <div className="wild-shape-beast-info">
                <div className="wild-shape-beast-name">
                    {beast.name}
                    <span className="wild-shape-beast-cr">CR {cr}</span>
                </div>
                <div className="wild-shape-beast-stats">
                    <span>{beast.size}</span>
                    <span>{formatSpeed(beastSpeeds)}</span>
                </div>
                <div className="wild-shape-beast-actions">
                    {getBeastActionsSummary(beast.actions)}
                </div>
            </div>
        </div>
    );
}

function PolymorphSelectionModal({ playerStats, maxCR, campaignName, title = 'Wild Shape', icon = 'fa-paw', actionLabel = 'Wild Shape', allowAnyCreature = false, mode = 'creature_to_creature', excludeTypes = [], onConfirm, onCancel }) {
    const [beasts, setBeasts] = React.useState([]);
    const [selectedBeast, setSelectedBeast] = React.useState(null);
    const [loading, setLoading] = React.useState(true);
    const [error, setError] = React.useState(null);
    const [searchTerm, setSearchTerm] = React.useState('');

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#532 B2 polymorph family; held-latch shape per #511/#519 + the
    // #521 arcane trio / #524 A8): confirm dispatches onConfirm, and ALL FOUR
    // hosts (CharSheet.modals.jsx wild_shape_select / polymorph_select /
    // shapechange_select / true_polymorph_select) run setPopupHtml(null) FIRST
    // (unmount-first) and then fire-and-forget the handler promise — the
    // same-tick window between the click and React's unmount flush leaves this
    // modal rendered and unlatched, so a double-press re-fires the dispatch
    // (double form activation / double wild-shape use spend + log rows). State
    // drives both footer faces' disabled + the committed note; the ref guards
    // same-tick re-entry. The latch HOLDS — no catch-release leg (#519
    // per-member assessment): the host handlers (CharSheet.jsx
    // handleWildShapeConfirm / handlePolymorphConfirm / handleShapechangeConfirm
    // / handleTruePolymorphConfirm) are async and their service awaits CAN
    // reject, but the host's onConfirm unmounts this modal BEFORE the dispatch
    // call and never awaits or re-renders it — a reject settles only after
    // this instance is gone, so no settle is observable to release against
    // (contrast TruePolymorphPathModal fixpass#520, whose modal STAYS open for
    // the refusal retry and carries the catch release). No scoped reset: the
    // host unmounts this modal, never re-renders it in place (contrast the
    // flurry queue's latchTargetRef, OpenHandTechniqueModal fixpass#492).
    // Escape stays live — the close lane, zero dispatch exposure (the host's
    // onCancel is the already-nulled setPopupHtml during the window).
    const [dispatched, setDispatched] = React.useState(false);
    const dispatchedRef = React.useRef(false);

    // Focus entrance/restore tier (backlog 2026-11-17): the overlay ref anchors
    // useOverlayEntranceFocus (first-focusable pull on open + pre-open
    // anchor/fallback restore on close, mirroring the Add/Give role=dialog
    // choosers and the useMenuRoving idiom). Escape stays on the document-level
    // listener below — it never needed focus inside the panel.
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef, !loading);

    const wildShapeLimitations = resolveWildShapeLimitations(playerStats);
    const effectiveMaxCR = resolveEffectiveMaxCR(playerStats, maxCR);
    // CLA-391: compare excludeTypes by value — callers pass inline arrays, and a
    // fresh `[]` default per render refired this effect every render (loop -> crash).
    const excludeTypesKey = excludeTypes.join('|');

    React.useEffect(() => {
        async function loadBeasts() {
            try {
                const allMonsters = await loadMonsters();
                setBeasts(filterCreatureList(allMonsters, { allowAnyCreature, excludeTypes, mode, effectiveMaxCR, wildShapeLimitations }));
            } catch (err) {
                console.error('[PolymorphSelectionModal] Error loading beasts:', err);
                setError('Failed to load creature data.');
            } finally {
                setLoading(false);
            }
        }
        loadBeasts();
    }, [playerStats, effectiveMaxCR, wildShapeLimitations, campaignName, allowAnyCreature, mode, excludeTypesKey]); // eslint-disable-line react-hooks/exhaustive-deps

    const filteredBeasts = React.useMemo(() => {
        if (!searchTerm.trim()) return beasts;
        const term = searchTerm.toLowerCase();
        return beasts.filter(b => b.name.toLowerCase().includes(term));
    }, [beasts, searchTerm]);

    const handleSelect = (beast) => {
        setSelectedBeast(beast);
    };

    const handleConfirm = () => {
        if (dispatchedRef.current) return;
        if (!selectedBeast) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(selectedBeast);
    };

    // Arrow rove across the option rows (useMenuRoving's focusMenuRow tier:
    // rows re-queried per key so a live search filters the walk, wrap at both
    // ends, ArrowUp from the top lands on the bottom). Tab already walks the
    // tabIndex=0 rows natively; Enter/Space activation lives on BeastRow.
    const handleListKeyDown = (e) => {
        const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (!delta) return;
        const rows = Array.from(e.currentTarget.querySelectorAll('.wild-shape-beast-item'));
        const idx = rows.indexOf(document.activeElement);
        if (idx === -1) return;
        e.preventDefault(); // arrows scroll the list natively
        rows[(idx + delta + rows.length) % rows.length].focus();
    };

    React.useEffect(() => {
        const handleKey = (e) => { if (e.key === 'Escape') onCancel() };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onCancel]);

    if (loading) {
        return <LoadingView icon={icon} title={title} rootRef={overlayRef} />;
    }

    if (error) {
        return <ErrorView icon={icon} title={title} error={error} onCancel={onCancel} rootRef={overlayRef} />;
    }

    const { listLabel, searchPlaceholder, noResultsMsg } = computeListCopy({ allowAnyCreature, mode, effectiveMaxCR, wildShapeLimitations });

    // The listbox role pairs with BeastRow's role=option; it is only stamped
    // while options exist (an aria-required-children clean face — the
    // no-results <p> renders in a plain list container).
    const listProps = filteredBeasts.length > 0
        ? { role: 'listbox', 'aria-label': listLabel, onKeyDown: handleListKeyDown }
        : {};

    return (
        <div className="sp-overlay sp-overlay--evasion" ref={overlayRef}>
            <div className="sp-modal" role="dialog" aria-modal="true" aria-label={title}>
                <div className="sp-header"><i className={`fa-solid ${icon}`}></i> {title}</div>
                <div className="sp-body">
                    <p>{listLabel}</p>
                    {wildShapeLimitations && !allowAnyCreature && (
                        <div className="wild-shape-info">
                            <strong>Movement:</strong> {wildShapeLimitations}
                        </div>
                    )}
                    {excludeTypes.length > 0 && (
                        <div className="wild-shape-info">
                            <strong>Excluded Types:</strong> {excludeTypes.join(', ')}
                        </div>
                    )}
                    <div className="wild-shape-search">
                        <input
                            type="text"
                            placeholder={searchPlaceholder}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <div className="wild-shape-list" {...listProps}>
                        {filteredBeasts.length === 0 ? (
                            <p className="sp-note">{noResultsMsg}</p>
                        ) : (
                            filteredBeasts.map((beast) => (
                                <BeastRow
                                    key={beast.index}
                                    beast={beast}
                                    isSelected={selectedBeast?.index === beast.index}
                                    wildShapeLimitations={wildShapeLimitations}
                                    onSelect={handleSelect}
                                />
                            ))
                        )}
                    </div>
                    <CommittedNote show={dispatched} />
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onCancel} disabled={dispatched}>Cancel</button>
                    <button
                        className="sp-roll-btn"
                        onClick={handleConfirm}
                        disabled={!selectedBeast || dispatched}
                    >
                        <i className={`fa-solid ${icon}`}></i> {actionLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default PolymorphSelectionModal;
