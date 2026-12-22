import { useRef, useState } from 'react';
import { confirmTeleport, isExtendedAvailable } from '../../../services/automation/handlers/class-warlock/tempTeleportHandler.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function TeleportShell({ children }) {
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                {children}
            </div>
        </div>
    );
}

function TeleportAppliedView({ result, action, isSwap, triggeredByElementalStride, onClose }) {
    return (
        <TeleportShell>
            <div className="sp-header">
                <i className={`fa-solid ${isSwap ? 'fa-arrows-rotate' : triggeredByElementalStride ? 'fa-wind' : 'fa-tree'}`}></i> {action.name}
            </div>
            {/* JSX text render — every confirmTeleport leg builds PLAIN prose
                (applyPlainTeleport / applyTranspositionOutcome + the
                Improved-Shadow-Step / Shared-Moonlight suffixes); zero
                intentional markup in any template. Never
                dangerouslySetInnerHTML: targetName inside those suffixes is
                GM-authored-data (injection-audit Wave C #15, PLAIN-ESCAPE
                class — HurlThroughHell/Clairvoyant precedent shape). */}
            <div className="sp-body">{result.payload.description}</div>
            <div className="sp-actions">
                <button className="sp-roll-btn" onClick={onClose}>Done</button>
            </div>
        </TeleportShell>
    );
}

function TeleportElementalView({ action, elementalDistance, handleConfirm, dispatched, onClose }) {
    return (
        <TeleportShell>
            <div className="sp-header">
                <i className="fa-solid fa-wind"></i> {action.name} — Thunder
            </div>
            <div className="sp-body">
                <p>Teleport up to {elementalDistance} to an unoccupied space you can see.</p>
                {/* Family committed-note (generic face): the committed dispatch
                    is why both footer faces are inert. */}
                {dispatched && (
                    <p className="sp-note">
                        Effects are being applied — this choice is already committed.
                    </p>
                )}
            </div>
            <div className="sp-actions">
                <button className="sp-roll-btn" onClick={handleConfirm} disabled={dispatched}>
                    <i className="fa-solid fa-wind"></i> Teleport
                </button>
                <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
            </div>
        </TeleportShell>
    );
}

function TeleportSwapView({ action, auto, handleConfirm, dispatched, onClose }) {
    return (
        <TeleportShell>
            <div className="sp-header">
                <i className="fa-solid fa-arrows-rotate"></i> {action.name}
            </div>
            <div className="sp-body">
                <p>Swap places with your illusion (up to {(auto && auto.distance) || '30 ft'}).</p>
                {/* Family committed-note (generic face): the committed dispatch
                    is why both footer faces are inert. */}
                {dispatched && (
                    <p className="sp-note">
                        Effects are being applied — this choice is already committed.
                    </p>
                )}
            </div>
            <div className="sp-actions">
                <button className="sp-roll-btn" onClick={handleConfirm} disabled={dispatched}>
                    <i className="fa-solid fa-arrows-rotate"></i> Swap
                </button>
                <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
            </div>
        </TeleportShell>
    );
}

function TeleportRangeOptions({ useExtended, extendedAvailable, setUseExtended, standardDistance, extendedDistance }) {
    return (
        <div style={{ textAlign: 'left', marginTop: '12px' }}>
            <label style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: !useExtended ? 'rgba(255,255,255,0.15)' : 'transparent', border: !useExtended ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                <input
                    type="radio"
                    name="teleportRange"
                    checked={!useExtended}
                    onChange={() => setUseExtended(false)}
                    style={{ marginRight: '8px' }}
                />
                <strong>{standardDistance}</strong>
                <span style={{ opacity: 0.8, marginLeft: '8px' }}>— Standard teleport</span>
            </label>
            <label style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: extendedAvailable ? 'pointer' : 'not-allowed', background: useExtended ? 'rgba(255,255,255,0.15)' : 'transparent', border: useExtended ? '1px solid var(--color-link)' : '1px solid transparent', opacity: extendedAvailable ? 1 : 0.5 }}>
                <input
                    type="radio"
                    name="teleportRange"
                    checked={useExtended}
                    onChange={() => extendedAvailable && setUseExtended(true)}
                    disabled={!extendedAvailable}
                    style={{ marginRight: '8px' }}
                />
                <strong>{extendedDistance}</strong>
                <span style={{ opacity: 0.8, marginLeft: '8px' }}>
                    {extendedAvailable ? '— Once per Rage' : '— Already used this Rage'}
                </span>
            </label>
        </div>
    );
}

function BringAlliesNote({ auto }) {
    return (
        <p style={{ marginTop: '12px', opacity: 0.8 }}>
            <i className="fa-solid fa-users"></i> When using the extended teleport, you can bring up to {auto.allyCount} willing creatures within 10 ft of you. Each appears within {(auto && auto.teleportRange) || '10 ft'} of your destination.
        </p>
    );
}

function TeleportStandardView({ action, auto, isMoonlightStep, useExtended, extendedAvailable, setUseExtended, handleConfirm, dispatched, onClose }) {
    const standardDistance = (auto && auto.distance) || '60 ft';
    const extendedDistance = (auto && auto.extendedDistance) || '150 ft';
    const showBringAllies = !isMoonlightStep && !!auto && !!auto.bringAllies && auto.allyCount > 0;
    return (
        <TeleportShell>
            <div className="sp-header">
                <i className={isMoonlightStep ? "fa-solid fa-moon" : "fa-solid fa-tree"}></i> {action.name}
            </div>
            <div className="sp-body">
                <p>Teleport to an unoccupied space you can see:</p>
                {isMoonlightStep ? (
                    <p style={{ marginTop: '12px', opacity: 0.8 }}>
                        Gains Advantage on next attack roll.
                    </p>
                ) : (
                    <TeleportRangeOptions
                        useExtended={useExtended}
                        extendedAvailable={extendedAvailable}
                        setUseExtended={setUseExtended}
                        standardDistance={standardDistance}
                        extendedDistance={extendedDistance}
                    />
                )}
                {showBringAllies && <BringAlliesNote auto={auto} />}
                {/* Family committed-note (generic face): the committed dispatch
                    is why both footer faces are inert. */}
                {dispatched && (
                    <p className="sp-note">
                        Effects are being applied — this choice is already committed.
                    </p>
                )}
            </div>
            <div className="sp-actions">
                <button className="sp-roll-btn" onClick={handleConfirm} disabled={dispatched}>
                    <i className={isMoonlightStep ? "fa-solid fa-moon" : "fa-solid fa-tree"}></i> Teleport
                </button>
                <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
            </div>
        </TeleportShell>
    );
}

function TeleportModal({ action, playerStats, campaignName, characters, onClose, triggeredByElementalStride, isMoonlightStep }) {
    const auto = action?.automation || {};
    const isSwap = auto?.effect === 'teleport_swap_with_illusion';
    const extendedAvailable = isExtendedAvailable(playerStats.name, campaignName);
    const [useExtended, setUseExtended] = useState(false);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET): ONE handleConfirm serves BOTH
    // legs — the async confirmTeleport leg (result-face setResult/setApplied
    // effective only post-resolve, so a same-tick double-press re-fires the
    // teleport over the whole await window: double token move + double log
    // rows) and the elemental-stride SYNC leg (the window there is the
    // same-tick re-entry itself; value-idempotent pure state sets, but the
    // ref closes the window uniformly). State drives the three selection
    // views' disabled faces + the committed note; the ref guards same-tick
    // re-entry. Release assessment (#519 discipline): confirmTeleport cannot
    // reject (sync setRuntimeValue mirror + applyTeleportTokenMove's internal
    // catch + floating addEntry .catch legs) and NO retry face exists (no
    // setError) → HOLDS; the applied view replaces the selection faces on
    // settle (terminal) and the hosts (TeleportBlock / CharActionModals)
    // unmount only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const elementalOption = triggeredByElementalStride
        ? (auto?.options || []).find(o => o.effect === 'teleport')
        : null;
    const elementalDistance = elementalOption?.teleportDistance || '30 ft';

    const handleConfirm = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        if (triggeredByElementalStride) {
            const description = `${action.name}: Teleported ${elementalDistance} to an unoccupied space you can see.`;
            setResult({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description,
                    automation: auto,
                },
            });
            setApplied(true);
            return;
        }
        // fixpass#1061 (ledger #34(i) deferred lane): the `characters` roster
        // prop (carried by the teleport-modal payload from the handler) rides
        // through to confirmTeleport so the shadow_step_teleport leg can
        // consult the 2024 Blinded-immunity oracle at its save seam. This
        // modal never spends a slot — the moonlight-step slot fallback is a
        // separate modal (moonlightStepFallback) — so consumedSlotLevel stays
        // explicitly empty here, exactly as the pre-threading 4-arg call.
        const res = await confirmTeleport(action, playerStats, campaignName, useExtended, undefined, characters);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return <TeleportAppliedView result={result} action={action} isSwap={isSwap} triggeredByElementalStride={triggeredByElementalStride} onClose={onClose} />;
    }

    if (triggeredByElementalStride) {
        return <TeleportElementalView action={action} elementalDistance={elementalDistance} handleConfirm={handleConfirm} dispatched={dispatched} onClose={onClose} />;
    }

    if (isSwap) {
        return <TeleportSwapView action={action} auto={auto} handleConfirm={handleConfirm} dispatched={dispatched} onClose={onClose} />;
    }

    return (
        <TeleportStandardView
            action={action}
            auto={auto}
            isMoonlightStep={isMoonlightStep}
            useExtended={useExtended}
            extendedAvailable={extendedAvailable}
            setUseExtended={setUseExtended}
            handleConfirm={handleConfirm}
            dispatched={dispatched}
            onClose={onClose}
        />
    );
}

export default TeleportModal;
