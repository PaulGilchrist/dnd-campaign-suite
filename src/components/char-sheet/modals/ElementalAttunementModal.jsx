import React, { useState, useCallback, useRef } from 'react';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import { addEntry } from '../../../services/ui/logService.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
import { clauseDurationClock } from '../../../services/rules/effects/zoneDurationClock.js';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

// fixpass#1058 (ledger #26 — BOOK-TRUE completion): the shipped modal implemented a
// FABRICATED feature — an element-picker "manifestation" that rolled DEX/CON saves for
// creatures in an area, dealt 1d10/1d8/1d6 damage, and applied speed-reduction/push.
// None of that exists in the book. PHB 2024 (Warrior of the Elements, pp. 106-107) grants:
// "At the start of your turn, you can expend 1 Focus Point to imbue yourself with
// elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated
// condition" — benefits REACH (+10 ft Unarmed Strike reach) and ELEMENTAL STRIKES
// (per-hit damage-type choice; on a hit the target makes a Strength save or is moved up
// to 10 ft toward/away). This modal is the BOOK-TRUE activation: a self-imbue confirmation
// that spends 1 Focus Point and stamps the attunement state — no targets, no saves, no
// damage at activation. The per-hit benefits live in the attack lane (follow-on); the
// row's saveDc/saveAbility contract stays the feature's canonical STR-save contract.
//
// OWNER DURATION LAW — lane-5 RESOLVED (owner rulings Q1 + Q12, 2026-11-29): Elemental
// Attunement is a 10-MINUTE manifestation. The 2024 classes.json row is internally
// consistent — prose "The energy lasts for 10 minutes" AND automation.duration
// "10_minutes" — and the engine rides the authored row through the canonical owner-law
// parser clauseDurationClock (minutes×10 at 1 round = 6 seconds ⇒ {rounds: 100,
// until: 'combat'}, the universal elapsed-time ladder class for ≥1 min <1 h). Shared
// lifecycle KEPT and CONFIRMED INTENDED (owner): the clear-list below ends the
// manifestation flags + Stride of the Elements buff + Elemental Epitome + Destructive
// Stride keys together at whichever seam hits first — the 100-round maturity (expireStaleEffects
// turn seam, ungated) or a 'combat'-class sweep (the roller's own new initiative roll via
// clearAllExpirationEffects — which FIRES this entry's release effects there, so
// Initiative.jsx clearPlayerRoundFlags stays a redundant belt-and-braces flag null of the
// same flags; a short or long rest). Epitome/Stride carry NO clocks of their own: pure
// runtime keys gated on elementalAttunementActive with round-value once-per-turn latches —
// they now live/expire with the full 10 minutes.

// Canonical current-FP read — the SAME stored → tracked → class-max chain the
// handler's open-gate and the spendMonkFocusPoint seam (useCharActionsAutomation)
// use, so the commit gate and the open gate can never diverge on the pool value.
function resolveCommitFocusPoints(playerStats, campaignName) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const maxFP = classLevel?.focus_points || 0;
    const storedFP = getRuntimeValue(playerStats.name, 'focusPoints', campaignName);
    return storedFP != null ? Number(storedFP) : (playerStats._trackedResources?.focusPoints?.current ?? maxFP);
}

export default function ElementalAttunementModal({ action, playerStats, campaignName, onClose }) {
    // Honest refusal note for a commit-time refusal (duration unparseable, corrupt or
    // empty Focus pool): the modal STAYS open, the note states what happened and that
    // nothing was spent or stamped; Cancel is the exit. W10(a) honest-copy discipline:
    // no retry promise, no fabricated completeness.
    const [refusalNote, setRefusalNote] = useState(null);

    // Fixpass#1058 double-commit guard (the retired results-face carried the same
    // EXACTLY-ONCE discipline): a stale second Activate tap inside one flush must not
    // spend Focus twice or arm a second clock. The ref mutation is synchronous, so two
    // taps in one flush commit exactly once.
    const committedRef = useRef(false);

    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef);

    // EAQ-2 refusal-row discipline (owner ruling 2026-11-29): the loud abort is also
    // TABLE VISIBLE — type 'automation' + automationType 'elemental_attunement_refused'.
    // The log row is the ONLY write on a refusal path: zero-state-write census still
    // holds (no spend, no flags, no clock).
    const raiseRefusal = useCallback((reason, note) => {
        const refusalMessage = `${action.name} refused — ${reason}`;
        console.error(`[ElementalAttunementModal] ${refusalMessage}`);
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'elemental_attunement_refused',
            characterName: playerStats.name,
            abilityName: action.name,
            description: refusalMessage,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[ElementalAttunementModal] Error logging attunement refusal:', e); });
        setRefusalNote(note);
    }, [action.name, playerStats.name, campaignName]);

    const handleActivate = useCallback(() => {
        if (committedRef.current) return;

        // Commit-time validate-first re-check (S127 / #1139 — charter Class A, the
        // no-fallback law at the write seam): the handler gates the flag at OPEN
        // time, but the modal can be opened while the attunement is INACTIVE and
        // another activation lands from a different tab/device before this commit
        // (the player-character lane is every-origin writable — owner ruling
        // 2026-12-07; the ticket: "not an editor-lane race"). Without this
        // re-read the stale commit would RE-CHARGE the 1 Focus Point and queue a
        // SECOND expiration clock on top of the live attunement (addExpiration
        // APPENDS — expirationQueue.js; the single-tab double-tap face is the
        // committedRef guard above, this is the CROSS-tab face). Re-read the flag
        // BEFORE the spend; already active ⇒ loud refusal (raiseRefusal idiom —
        // the refusal row is the ONLY write on the path), ZERO spend/stamp/clock.
        if (getRuntimeValue(playerStats.name, 'elementalAttunementActive', campaignName)) {
            raiseRefusal(
                'Elemental Attunement is already active — this modal opened while the attunement was inactive and another activation landed before this commit. No effect applied — no Focus Point spent, no state stamped, no clock armed.',
                'Elemental Attunement is already active. Nothing was spent or stamped — cancel to close.',
            );
            return;
        }

        // Unparseable authored duration ⇒ LOUD ABORT BEFORE any write (no-clock law:
        // never fabricate one; dragonWings loud-detect precedent — abort rather than
        // throw so the Activate handler can never crash the sheet on a data hole).
        const armedDuration = clauseDurationClock(action.automation?.duration);
        if (!armedDuration) {
            raiseRefusal(
                `the automation row carries no parseable ≥1-minute duration (authored duration byte: ${JSON.stringify(action.automation?.duration ?? null)}). No effect applied — no Focus Point spent, no state stamped, no clock armed.`,
                'The automation row carries no parseable ≥1-minute duration. Nothing was spent or stamped — cancel to close.',
            );
            return;
        }

        // Focus Points — the book cost (1 FP). Canonical current-FP read (the helper
        // above — the same chain the handler's open-gate and the spendMonkFocusPoint
        // seam use), then the run2#360 NaN gate: a corrupt stored bucket coerces to
        // NaN through Number(), and `NaN <= 0` is FALSE — the gate would PASS and the
        // spend would write NaN−1 into focusPoints. The default legs are provably
        // finite, so non-finite can ONLY be a corrupt stored bucket. Refuse loudly
        // naming the defect, ZERO writes. Finiteness, not typeof.
        const currentFP = resolveCommitFocusPoints(playerStats, campaignName);
        if (!Number.isFinite(currentFP)) {
            console.error('[ElementalAttunementModal] Refusing Focus Point spend — stored focusPoints is not a finite number:', playerStats.name);
            raiseRefusal(
                'the stored Focus Points counter is not a finite number. No effect applied — no Focus Point spent, no state stamped, no clock armed.',
                'The stored Focus Points counter is not a finite number. Nothing was spent or stamped — cancel to close.',
            );
            return;
        }
        // Commit-time zero-pool gate: the handler gates FP > 0 at OPEN time; the pool
        // can drain between open and commit. Validate-first at the write seam — never
        // spend into a negative pool.
        if (currentFP <= 0) {
            raiseRefusal(
                'No Focus Points remaining. No effect applied — no Focus Point spent, no state stamped, no clock armed.',
                'No Focus Points remaining. Nothing was spent or stamped — cancel to close.',
            );
            return;
        }

        committedRef.current = true;

        // Q9 display law: authored time-words straight off the row (the ×10 round math
        // stays in the enforcement code).
        const durationWords = String(action.automation.duration).replace(/_/g, ' ');

        // COMMIT — the book cost first (spend 1 Focus Point), then the attunement state.
        // Fire-and-forget like every runtime-store stamp in this lane: the spend rides
        // the same shared writer as the flag stamp, and the focus-points-updated event
        // refreshes the sheet's FP display (fleet idiom — elementalBurstHandler:42,
        // spendMonkFocusPoint:143).
        setRuntimeValue(playerStats.name, 'focusPoints', currentFP - 1, campaignName);
        window.dispatchEvent(new CustomEvent('focus-points-updated'));

        setRuntimeValue(playerStats.name, 'elementalAttunementActive', true, campaignName);

        addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'elementalAttunementActive' },
                { type: 'remove_active_buff', buffName: 'Stride of the Elements' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'elementalEpitomeActive' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'epitomeResistanceType' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'epitomeEmpoweredUsedRound' },
                // CLA-113: deactivation must also drop the epitome resistance activeBuffs
                // entry, the numeric +20 speed_boost buff, and the Destructive Stride
                // keys — otherwise epitome state leaks past Attunement expiry.
                { type: 'remove_active_buff', buffName: 'Elemental Epitome' },
                { type: 'remove_active_buff', buffName: 'Destructive Stride' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'destructiveStrideActive' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'destructiveStrideDamageType' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: '_Destructive_Stride_usedRound' },
            ], campaignName, rounds: armedDuration.rounds, until: armedDuration.until });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name}'s <strong>${action.name}</strong> lasts ${durationWords}.`,
        }).catch((e) => { console.error('[ElementalAttunementModal] Error logging expiration:', e); });

        onClose();
    }, [action, playerStats, campaignName, onClose, raiseRefusal]);

    const handleCancel = useCallback(() => {
        onClose();
    }, [onClose]);

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-wand-magic-sparkles"></i> Elemental Attunement
                </div>
                <div className="sp-body">
                    {/* The row's own description IS the book-true feature text (PHB 2024
                        pp. 106-107: start-of-turn timing, 1 Focus Point, 10 minutes /
                        Incapacitated, Reach + Elemental Strikes with the Strength save) —
                        rendered single-source, never re-typed here. */}
                    <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(action.description) }} />
                    {refusalNote && <p className="sp-note">{refusalNote}</p>}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleActivate} type="button">
                        <i className="fa-solid fa-wand-magic-sparkles"></i> Activate
                    </button>
                    <button className="sp-dismiss-btn" onClick={handleCancel} type="button">Cancel</button>
                </div>
            </div>
        </div>
    );
}
