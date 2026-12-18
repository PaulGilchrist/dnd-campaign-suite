// Q5-C sleep-shake door (owner ruling 2026-11-29), W8-WIDENED (owner ruling
// 2026-11-30 W8=A — RAW full parity): the RAW "another creature takes an
// action to shake it awake" affordance — now for ANY unconscious creature,
// with or without the sleep_staged te (CharActions' gate scans both the te
// ladders and the condition vocabularies). Sibling mirror of
// HypnoticPatternShakeModal.jsx (same sp-overlay shell, same target
// chooser, same featureName single-source law), opened by the CharActions
// "Shake Awake" runtime row → executeHandler('sleep_shake') → handle() target
// selection → modalMap 'sleepShake' route. Unlike the sibling's advisory
// re-run, this confirm rides the REAL lane: wakeSleepTarget strips the
// sleep_staged te ladder (the #1413 drift-detector producer — RAW "the effect
// ends early if ... shaken awake"), then the #1957 confirm seam
// (sleepShakeHandler.handleConfirm, direct-import idiom proven at
// SecondaryModals.jsx) strips any residual activeConditions and writes the
// ability_use log + closing popup. TE-ABSENT WAKE PATH (W8): for sleepers with
// NO sleep_staged te (Eyebite Asleep, rider-granted Unconscious)
// wakeSleepTarget early-returns false BEFORE any read or write
// (sleepService.js:382 `if (!sleepEffects.length) return false`) — a clean
// zero-write no-op, never a throw; handleConfirm below is then the REAL
// worker: it strips unconscious/incapacitated from the target's runtime
// activeConditions (both vocabularies' store) and logs exactly once. The
// sibling's modal logs its own ability_use; this one NEVER does — handleConfirm
// owns that row (duplicate would double-log).
// W9=B (owner ruling 2026-11-30): a completed confirm HARD-CONSUMES the
// shaker's Action slot at this confirm seam — RAW: "someone uses an action to
// shake or slap the sleeper awake" (spells.json Sleep). The press-time
// assertCanAct gated the bucket and deferred the charge ('modal' results,
// plan §7.2); Cancel never reaches the charge, so an abandoned chooser spends
// nothing. See handleShake for the seam (mirror of BonusActionChoiceModal's
// L5-002 deferred-charge chooser apply seam).
import { useRef, useState, useCallback } from 'react';
import { handleConfirm } from '../../../../services/automation/handlers/spells/sleepShakeHandler.js';
import { wakeSleepTarget } from '../../../../services/rules/features/sleepService.js';
import { chargeSlot, chargeSlotState } from '../../../../services/combat/chargeEconomy.js';
import { logFeatureRefusal } from '../../../../services/automation/common/refusalLog.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function SleepShakeModal({ attackerName, campaignName, targets, rangeFeet, featureName, onClose }) {
    const [selected, setSelected] = useState(null);
    const [processing, setProcessing] = useState(false);
    // G8a=B error face (CombatStanceModal's {error && <p>} family pattern):
    // the exhausted-economy deny keeps the modal OPEN with an honest reason
    // instead of waking on a free ride.
    const [error, setError] = useState(null);
    // W9=B double-spend guard (MassSuggestionModal SP-079 confirmStartedRef
    // idiom): one opened modal = at most one committed confirm, so a re-entrant
    // click can never wake twice nor charge the Action slot twice.
    const confirmStartedRef = useRef(false);

    // Single source for the capability name (fix#164 interpolate-single-source,
    // COMPLETED 2026-12-18 — #632-artifact head #2): header, chooser button,
    // refusal row, and the dispatched action name all read this one value, so
    // a custom (renamed) feature never shows the factory default on any face.
    // The ability_use log row AGREES too: handleConfirm interpolates
    // `action.name || defaultFeatureName` (#484 coherence, landed #625 —
    // pinned in sleepShakeHandler.confirm.test.js), retiring the old
    // wakeOnDamageShake.js:178 log-vs-action divergence for good.
    const displayName = featureName || 'Shake Awake';

    const handleShake = useCallback(async () => {
        if (!selected) return;
        if (confirmStartedRef.current) return;

        // G8a=B (lane GY, owner ruling 2026-11-30) — confirm-time DENY: with
        // action-economy enforcement ON and the shaker's Action already spent,
        // the shake is an action the RAW text prices ("someone uses an action
        // to shake or slap the sleeper awake"), so the confirm REFUSES: no
        // wake, no confirm-log, no charge, the error face explains, and the
        // shared refusal row (shake_awake_refused) leaves an honest trace.
        // Enforcement OFF ⇒ chargeSlotState reports 'inactive', never a deny
        // (the pre-G8 free play stays byte-identical); 'available' ⇒ the W9=B
        // charge-on-resolve seam below spends the slot as pinned. Checked
        // BEFORE confirmStartedRef latches so a refused press stays retryable
        // (e.g. after a GM refund lands via SSE).
        if (chargeSlotState({ creatureName: attackerName, bucket: 'action', campaignName }) === 'exhausted') {
            logFeatureRefusal(campaignName, {
                featureName: displayName,
                characterName: attackerName,
                reason: 'no action remaining',
                why: `${attackerName} has no Action remaining this turn.`,
            });
            setError(`${displayName} refused: ${attackerName} has no Action remaining this turn. Nothing spent.`);
            return;
        }

        confirmStartedRef.current = true;
        setProcessing(true);

        const action = {
            automation: {
                type: 'sleep_shake',
                range: `${rangeFeet} ft`,
            },
            name: displayName,
        };

        try {
            // RAW order: the sleep effect ENDS on the shake — wakeSleepTarget
            // sheds every sleep_staged te on the target (+ its staged condition,
            // per-instance 'Sleep ends (shaken awake)' logs). Running it BEFORE
            // handleConfirm is load-bearing: with te present the confirm seam
            // then finds the sleep conditions already gone and skips its own
            // condition strip/logs (filtered.length === condArray.length), so
            // each condition removal logs exactly once, while its ability_use
            // row + closing popup still commit unconditionally. W8 te-absent
            // sleepers (Eyebite/rider): wakeSleepTarget no-ops false (zero
            // writes) and the confirm strip below does the real work — one
            // condition-removed log set per condition + the ability_use row.
            wakeSleepTarget(campaignName, selected, 'shaken awake');
            const result = await handleConfirm(action, { name: attackerName }, campaignName, null, selected);
            if (!result) {
                console.error('[SleepShakeModal] Confirm seam returned no result for target:', selected);
            } else {
                // W9=B charge-on-resolve (owner ruling 2026-11-30): the resolved
                // confirm spends the Action slot exactly once. Bucket 'action'
                // matches the press gate's bucketForAction(SHAKE_AWAKE_ROW) — the
                // row carries no casting_time/action key, so classifyBucket
                // defaults it to 'action'. A no-result/rejected confirm resolves
                // nothing — no charge (BonusActionChoiceModal §7.2 seam posture);
                // enforcement/actionEconomy OFF ⇒ chargeSlot is itself a
                // zero-write no-op (off-switch owned by chargeEconomy.test.js).
                chargeSlot({ creatureName: attackerName, bucket: 'action', campaignName });
            }
        } catch (e) {
            console.error('[SleepShakeModal] Shake failed for target:', selected, e);
        }

        setProcessing(false);
        onClose();
    }, [selected, attackerName, campaignName, rangeFeet, displayName, onClose]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-moon"></i> {displayName}
                </div>
                <div className="sp-body">
                    {!processing ? (
                        <>
                            {error && <p className="error">{error}</p>}
                            <p>Select a sleeping creature to shake awake. The target must be within {rangeFeet} feet and unconscious (asleep by Spell, Eyebite, or any other effect).</p>
                            <div className="abjure-targets-list">
                                {targets.map(t => (
                                    <label key={t} className={`abjure-target-row ${selected === t ? 'abjure-target-selected' : ''}`}>
                                        <input
                                            type="radio"
                                            name="sleepShakeTarget"
                                            checked={selected === t}
                                            onChange={() => setSelected(t)}
                                        />
                                        <span className="abjure-target-name">{t}</span>
                                    </label>
                                ))}
                            </div>
                        </>
                    ) : (
                        <p>Shaking target awake...</p>
                    )}
                </div>
                <div className="sp-actions">
                    {!processing ? (
                        <>
                            <button className="sp-roll-btn" onClick={handleShake} disabled={!selected} type="button">
                                <i className="fa-solid fa-hand"></i> {displayName} ({selected ? selected : 'none'})
                            </button>
                            <button className="sp-dismiss-btn" onClick={onClose} type="button">
                                Cancel
                            </button>
                        </>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

export default SleepShakeModal;
