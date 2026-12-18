import React, { useCallback } from 'react'
import { getRuntimeValue, setRuntimeValue, useRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js'
import utils from '../../../../services/ui/utils.js'
import { addEntry } from '../../../../services/ui/logService.js'
import { getCombatSummary } from '../../../../services/encounters/combatData.js'
import { reanchorTargetsToLiveBoard } from '../../../../services/automation/handlers/healing/liveTargetHp.js'
import SecondaryTargetModal from './SecondaryTargetModal.jsx'
import '../../CharSheet.css'

const CUREABLE_CONDITIONS = ['Blinded', 'Deafened', 'Paralyzed', 'Poisoned', 'Stunned'];

function conditionMatches(c, targetCondition) {
    return (typeof c === 'string' ? c.toLowerCase() : '').trim() === (typeof targetCondition === 'string' ? targetCondition.toLowerCase() : '').trim();
}

function getCombatSummaryConditionKeys(campaignName, targetName) {
    try {
        const combatSummary = getCombatSummary(campaignName);
        const creature = combatSummary?.creatures?.find(c => utils.getName(c.name) === utils.getName(targetName));
        if (creature && Array.isArray(creature.conditions)) {
            return creature.conditions.map(c => c.key);
        }
    } catch { /* ignore */ }
    return [];
}

function getTargetConditions(targetName, campaignName) {
    // Get conditions from runtime state (where Stunning Strike writes them)
    const runtimeConditions = getRuntimeValue(targetName, 'activeConditions') || [];

    // Also check combat summary for conditions stored on NPCs
    const csKeys = getCombatSummaryConditionKeys(campaignName, targetName);
    if (csKeys.length === 0) return runtimeConditions;

    // Merge both sources, deduplicate case-insensitively
    const seen = new Set(runtimeConditions.map(c => String(c).toLowerCase()));
    const merged = [...runtimeConditions];
    for (const key of csKeys) {
        const lower = String(key).toLowerCase();
        if (!seen.has(lower)) {
            merged.push(key);
            seen.add(lower);
        }
    }
    return merged;
}

// CLA-159: pending picker stage — mirrors the verified Healing Light target-modal
// seam (CLA-163): SecondaryTargetModal inside .short-rest-modal, confirmLabel Heal.
// Dialog tier (backlog 2026-11-10 HD, ShortRestModal bc409413d pattern): the
// borrowed .short-rest-modal shell IS the dialog root — role + aria-modal +
// aria-labelledby → SecondaryTargetModal's visible .sp-header title (via titleId).
// refusalNote (HoH pre-spend-at-full-HP improve): the commit-time capacity gate
// refused a zero-capacity target with ZERO Focus spent — the picker stays open
// with the note inline, mirroring the d595cff2c noHealCapacity copy placement
// (.healing-restriction-note, same global class Healing-Light uses).
// LC 2026-11-14 (picker-stage echo): re-anchor each mount-time row's HP pair on
// the LIVE combat-summary row, bucket-first via resolveLiveTargetHp — the exact
// precedence collectTouchTargets used to build the snapshot, so the display read
// is just re-taken against the current board. The mount snapshot froze the cs-row
// fallbacks (bucket currentHitPoints stays canonical for `N`; the live row supplies
// `M`), so a mid-dwell scoped PATCH / full-store POST on combatSummary.creatures
// now lands in the `N of M HP` text and radio aria-label within one echo instead
// of stranding the chooser on the open-moment values (stale max once made the
// honest commit-time full-HP gate refuse a legitimate heal). Roster membership
// (range/liveness) stays the open-moment snapshot — collectTouchTargets ran at
// dispatch and is the feature's range law, not display state. Targets with no
// live row (cache absent, left the board) keep their snapshot values byte-
// identically, so every snapshot-consumer face renders unchanged.
// (Re-anchoring itself now lives in liveTargetHp.js — shared with the spell-
// picker heal lanes' vacancy cue, 2026-12-04 run AO improve.)

// LC 2026-11-14 (improve hoh-picker-skip-semantics): the shared chooser's
// `Skip` button is a misread trap here — onSkip does NOT dismiss, it routes
// the monk through the SAME commit lane as a target pick (`runHeal(monkName)`,
// real focus spend when damaged). The picker therefore relabels it honestly
// (`Heal self`) and passes onDismiss = onClose, a distinct zero-spend Cancel
// riding the same pure-dismiss lane as Escape (setModalState clears a local UI
// flag only: zero focus, zero heal, zero log rows).
function HandOfHealingPickerStage({ healName, creatureTargets, onPick, onSkip, onClose, refusalNote, campaignName }) {
    // Same wake-vs-read order as the result-stage subscription below (and the
    // fe3e5eece cs-row echo law it implemented): App.jsx handleChangeKeyEvent
    // runs syncCombatSummaryCache BEFORE the store notify, so when this echo
    // wakes the render the getCombatSummary source above already carries the
    // new board. 'combatSummary' is a registered CAMPAIGN key (2026-12-10,
    // player-experience-polish P7), so the wake rides the campaign store's
    // board object. Recomputed every render (no memo — the subscription IS the
    // wake-dep, mirroring cureableConditions below).
    useRuntimeValue('campaign', 'combatSummary', campaignName)
    const liveCreatureTargets = reanchorTargetsToLiveBoard(creatureTargets, campaignName)

    return (
        <div className="short-rest-overlay no-print">
            <div
                className="short-rest-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="hand-of-healing-target-modal-title"
            >
                {refusalNote && (
                    <p className="healing-restriction-note">{refusalNote}</p>
                )}
                {/* Heal-lane vacancy cue (owner ruling 2026-12-18, run2#3216):
                    arm fullHpCue like EVERY sibling heal picker
                    (TargetSpellPopups/CharBonusActions/MassCureWoundsModal) —
                    SecondaryTargetModal's cue contract names the HoH family,
                    whose commit lane refuses at full HP. The cue INFORMS ONLY
                    (chip + aria segment on full-HP rows); rows, CTA and the
                    refusal behavior are untouched. */}
                <SecondaryTargetModal
                    title={`Choose target for ${healName}`}
                    titleId="hand-of-healing-target-modal-title"
                    targets={liveCreatureTargets}
                    onTargetSelected={onPick}
                    onSkip={onSkip}
                    skipLabel="Heal self"
                    onDismiss={onClose}
                    featureDescription={`Choose a creature you can touch to heal with ${healName}.`}
                    confirmLabel="Heal"
                    confirmIcon="fa-hand-holding-heart"
                    showHp={true}
                    liveHp={true}
                    fullHpCue={true}
                    campaignName={campaignName}
                />
            </div>
        </div>
    );
}

function PhysiciansTouchSection({ targetName, healName, monkName, campaignName, hasPhysiciansTouch }) {
    const [curedCondition, setCureCondition] = React.useState(null);
    const [cureRefusal, setCureRefusal] = React.useState(null);
    // Auto-cure is the MOUNT law only (owner decision 2026-11-14, backlog KB
    // external-cure-auto-spend): the free Physician's Touch may be spent
    // automatically ONLY by the curable set computed from mount-time data.
    // Every later render — an echo from a foreign write or otherwise — shows
    // the picker instead, so an external cure shrinking the set to exactly
    // ONE never spends the touch on a condition nobody chose to cure.
    const isFirstRender = React.useRef(true);

    // Display echo subscription (82f517b26 cure-conditions-echo parity with
    // HealingPoolModal): the cureableConditions read below is imperative, so
    // without this subscription the option list snapshotted at open — an
    // externally-cured condition left a stale clickable button (whose press
    // wrote a zero-delta bucket re-POST plus a phantom `condition broken`
    // audit row) and a newly-arrived curable condition never surfaced.
    // Subscribing re-renders on every activeConditions echo so the list
    // recomputes; the commit-time guard in removeCondition keeps the audit
    // ledger honest for the click-before-echo race.
    useRuntimeValue(targetName, 'activeConditions', campaignName)

    // KB 2026-11-14 (cs-row echo): the merge in getTargetConditions also reads
    // the combat-summary creature row, which previously woke nothing — a
    // cs-side cure left a stale Remove button until some other render. The SSE
    // adoption (App.jsx handleChangeKeyEvent) first refreshes the combatData
    // cache the merge reads, then notifies the store, so subscribing the board
    // re-renders the list after the cache already carries the new board (same
    // wake-vs-read order the bucket subscription above gives activeConditions).
    // 'combatSummary' is a registered CAMPAIGN key (2026-12-10, player-
    // experience-polish P7) — the wake rides the campaign store's board object.
    useRuntimeValue('campaign', 'combatSummary', campaignName)

    const removeCondition = useCallback((conditionName) => {
        const conditions = getTargetConditions(targetName, campaignName);
        const filtered = conditions.filter(c => !conditionMatches(String(c).toLowerCase(), conditionName.toLowerCase()));
        // Commit-time presence guard (615a7580a cureRefusal parity): re-read
        // the live bucket and refuse when the condition is already gone —
        // zero write, zero log row, an inline note in the
        // `<Target> is not affected by <Label>.` copy family. `condition
        // broken` may only ever be recorded for a condition that actually
        // broke.
        if (filtered.length === conditions.length) {
            setCureRefusal(`${targetName} is not affected by ${conditionName}.`);
            return;
        }
        setCureRefusal(null);
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);

        addEntry(campaignName, {
            type: 'condition',
            characterName: targetName,
            condition: conditionName,
            action: 'broken',
            sourceName: `${monkName} (${healName})`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[HandOfHealingModal] Error:", e); });

        setCureCondition(conditionName);
    }, [campaignName, targetName, healName, monkName]);

    // Recomputed every render (HealingPoolModal parity: targetConditions is a
    // plain per-render read there too) — the useRuntimeValue subscription
    // above is the wake-deps, so no memo cache to invalidate.
    const cureableConditions = (() => {
        const conditions = getTargetConditions(targetName, campaignName);
        return Array.isArray(conditions)
            ? CUREABLE_CONDITIONS.filter(cc => conditions.some(c => conditionMatches(c, cc)))
            : [];
    })();

    React.useEffect(() => {
        // Mount-only auto-cure (see isFirstRender note): the first effect run
        // cures from the MOUNT-time curable set; every later render — echo or
        // otherwise — short-circuits here so the choice stays with the user.
        if (!isFirstRender.current) {
            return;
        }
        isFirstRender.current = false;
        if (cureableConditions.length === 1 && hasPhysiciansTouch) {
            removeCondition(cureableConditions[0]);
        }
    }, [cureableConditions, hasPhysiciansTouch, removeCondition]);

    if (curedCondition) {
        return (
            <div className="short-rest-section healing-cured-condition">
                <h4><i className="fas fa-shield-virus"></i> Condition Cleared</h4>
                <div>
                    <i className="fas fa-check-circle"></i> {curedCondition} removed from {targetName} (Physician&apos;s Touch)
                </div>
            </div>
        );
    }

    // Picker tier: THE ENTIRE CURE SURFACE REQUIRES THE FEATURE — the >1 leg
    // used to lack the hasPhysiciansTouch guard the auto-cure effect and the
    // single leg honor (bug ledger #28 / run2#1916): a feature-less monk with
    // ≥2 cureable conditions got the full picker and could cure conditions for
    // a feature they don't have (write + 'condition broken' row). Multi → full
    // option list; exactly ONE curable with the touch still unspent reaches
    // here only via an ECHO (a mount-time single was already auto-cured by the
    // effect above) — surface the single `Remove <Label>` button instead of
    // spending the free touch (owner decision 2026-11-14).
    if (hasPhysiciansTouch && cureableConditions.length > 0) {
        return (
            <>
                <div className="short-rest-section">
                    <h4><i className="fas fa-shield-virus"></i> Physician&apos;s Touch</h4>
                    <p>{cureableConditions.length > 1
                        ? 'Target has multiple conditions. Select one to remove:'
                        : 'Select the condition to remove with the free Physician\u2019s Touch:'}</p>
                    <div className="healing-cure-options">
                        {[...new Set(cureableConditions)].map((condition, i) => (
                            <button key={`${condition}-${i}`} className="char-btn ct-btn" onClick={() => removeCondition(condition)}>
                                <i className="fas fa-check-circle"></i> Remove {condition}
                            </button>
                        ))}
                    </div>
                </div>
                {/* Sibling of the section (HealingPoolModal cureRefusal placement):
                    after a refusal the echo re-render can filter the whole
                    section away — the note must still surface why nothing
                    happened. */}
                {cureRefusal && (
                    <p className="healing-restriction-note">{cureRefusal}</p>
                )}
            </>
        );
    }

    return cureRefusal ? <p className="healing-restriction-note">{cureRefusal}</p> : null;
}

// Raw rolled total is derived from the exact operands this line prints
// (dice faces + flat bonus), so the disclosure can never drift from what the
// player sees: healAmount is rollResult.total + wisModifier + bonusHeal and
// bonus is wisModifier + bonusHeal (healingHandler.performMonkHeal), i.e.
// always sum(rolls) + bonus.
function rollFaceSum(rollValues, bonus) {
    return rollValues.reduce((sum, r) => sum + Number(r), 0) + bonus;
}

// 2026-12-04 improve (HoH result stage): when the max-HP clamp bit, the line
// used to print operands summing to the raw roll beside an unrelated clamped
// total (`1d12 + 7 + 2: 7 + 9 = 5 HP restored`) — unreconcilable arithmetic.
// The clamped face now labels the operand sum as the raw roll and discloses
// the cap plus the target's pre-heal HP (`capped at 5 HP restored (Goblin was
// at 2/7 HP)`), mirroring the repo's established `capped at N (reason)` idiom
// (giantAncestryUtils) and the `rolled N — M regained` disclosure
// (monsterLegendaryUses). Display-only: clamp math, spend and ledger bytes are
// the handler's; "HP restored" still ONLY ever names actualHeal.
function HealingRollLine({ result }) {
    const rollValues = Array.isArray(result.rolls) ? result.rolls : [];
    const rawTotal = rollFaceSum(rollValues, result.bonus);
    const clamped = rawTotal > result.actualHeal;
    const preHealHp = result.targetCurrentHp - result.actualHeal;
    return (
        <div className="healing-roll-details">
            <span className="healing-formula">{result.formula}: </span>
            <span className="healing-dice-rolled">{rollValues.join(' + ')}</span>
            {result.bonus !== 0 && <span className="healing-bonus"> {result.bonus >= 0 ? '+' : '-'} {Math.abs(result.bonus)}</span>}
            {clamped ? (
                <span className="healing-total"> = {rawTotal} rolled{' \u2014'} capped at <strong>{result.actualHeal}</strong> HP restored{result.actualHeal === 0
                    ? ' (Already at full HP)'
                    : ` (${result.targetName} was at ${preHealHp}/${result.targetMaxHp} HP)`}</span>
            ) : (
                // Ledger honesty (bug-hand-of-healing-modal-overstates-restored-hp):
                // the clamped actualHeal — HP really restored — is what the audit row
                // reports via healDesc, so the modal shows it too, never the raw roll.
                // Unclamped, that number IS the operand sum: the line reconciles plainly.
                <span className="healing-total"> = <strong>{result.actualHeal}</strong> HP restored{result.actualHeal === 0 && ' (Already at full HP)'}</span>
            )}
        </div>
    );
}

function HandOfHealingResultStage({ healName, result, monkName, campaignName, hasPhysiciansTouch, onClose }) {
    return (
        // Dialog tier per bc409413d (see picker-stage note): shell = dialog root,
        // labelled by its visible <h3>.
        <div className="short-rest-overlay no-print">
            <div
                className="short-rest-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="hand-of-healing-modal-title"
            >
                <h3 id="hand-of-healing-modal-title"><i className="fas fa-hand-sparkles"></i> {healName}</h3>

                <div className="short-rest-section">
                    <h4>Healing{'\u2014'}{result.targetName} ({result.targetCurrentHp} / {result.targetMaxHp} HP)</h4>
                    <HealingRollLine result={result} />
                </div>

                <PhysiciansTouchSection
                    targetName={result.targetName}
                    healName={healName}
                    monkName={monkName}
                    campaignName={campaignName}
                    hasPhysiciansTouch={hasPhysiciansTouch}
                />

                <div className="short-rest-actions">
                    <button className="char-btn ct-btn" onClick={onClose}>
                        <i className="fa-solid fa-check"></i> Done
                    </button>
                </div>
            </div>
        </div>
    );
}

function HandOfHealingModal({ healName, formula, rolls, bonus, actualHeal, monkName, targetName, targetCurrentHp, targetMaxHp, hasPhysiciansTouch, campaignName, pending, creatureTargets, confirmHeal, onClose }) {
    const [result, setResult] = React.useState(pending ? null : { targetName, formula, rolls, bonus, actualHeal, targetCurrentHp, targetMaxHp });
    const [healError, setHealError] = React.useState(null);
    const [refusalNote, setRefusalNote] = React.useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#549 A3): runHeal awaits the host-injected confirmHeal
    // (healingHandler picker commit — Focus spend + HP write + log row) with
    // the picker MOUNTED, and BOTH picker doors dispatch through it (the Heal
    // CTA via onTargetSelected AND `Heal self` via onSkip → runHeal(monkName) —
    // the self-door is the lane a picker-CTA-only latch would miss); the modal
    // unmounts only on Done→onClose, so a same-tick double-press double-
    // dispatched the commit (double spend + double heal + double rows). The ref
    // guards same-tick re-entry across BOTH doors; the state swaps the picker
    // for the family committed face. ONE honest unlatch (#519 reject
    // assessment): the zero-spend refusal committed NOTHING — the picker
    // re-arms with its inline note ("another target can still be chosen"
    // contract, refusal-note lane). The error stage (resolves-null / dispatch
    // catch) is the TERMINAL face with no retry door — NO catch-release leg
    // (#519: release ONLY where a reject surfaces a retry face); the held
    // latch is invisible there (healError renders before the committed branch).
    // A committed resolve (setResult) HOLDS — the result stage carries no
    // dispatch face. No scoped reset: the host's state-spread payload is stable
    // during the dispatch (no in-place re-injection lane).
    const [dispatched, setDispatched] = React.useState(false);
    const dispatchedRef = React.useRef(false);

    const runHeal = useCallback(async (name) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const payload = await confirmHeal?.(name);
            // Pre-spend refusal (target at max HP / pool drained at commit): no
            // Focus was spent and no row was logged — release the latch, keep
            // the picker open with an inline note so another target can still
            // be chosen.
            if (payload?.refusal) {
                dispatchedRef.current = false;
                setDispatched(false);
                setRefusalNote(payload.refusal);
                return;
            }
            if (!payload) {
                setHealError('Healing failed to resolve.');
                return;
            }
            setResult(payload);
        } catch (e) {
            console.error('[HandOfHealingModal] confirm heal failed:', e);
            setHealError('Healing failed to resolve.');
        }
    }, [confirmHeal]);

    React.useEffect(() => {
        const handleKey = (e) => {
            if (e.key === 'Escape') {
                // preventDefault marks this Escape handled so the stacked
                // SecondaryTargetModal WINDOW lane stands down (single-fire;
                // this host owns dismissal for every stage).
                e.preventDefault();
                onClose();
            }
          };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onClose]);

    if (pending && !result) {
        if (healError) {
            return (
                // Dialog tier per bc409413d; mutually exclusive with the picker
                // and result stages, so the id below never co-mounts.
                <div className="short-rest-overlay no-print">
                    <div
                        className="short-rest-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="hand-of-healing-modal-title"
                    >
                        <h3 id="hand-of-healing-modal-title"><i className="fas fa-hand-sparkles"></i> {healName}</h3>
                        <div className="short-rest-section">{healError}</div>
                        <div className="short-rest-actions">
                            <button className="char-btn ct-btn" onClick={onClose}>
                                <i className="fa-solid fa-check"></i> Done
                            </button>
                        </div>
                    </div>
                </div>
            );
        }
        if (dispatched) {
            // Committed face (fixpass#549): the picker is swapped out — every
            // face (rows, Heal CTA, `Heal self`, Cancel) inert — for the family
            // note (sp-note rides the SavePromptModal.css family token, not
            // duplicated here; #547/#521 convention). healError renders ABOVE
            // this branch, so the terminal error stage always wins over the
            // held latch. Dialog tier per bc409413d — BUT the shell is labelled
            // by the committed note, not the h3: the healName is already the
            // dialog name of BOTH the result and error stages, and a transient
            // same-named stage would make every exact-name stage-swap gate
            // (the dialog-semantics lane polls one) match the transient face
            // instead of the settle; the note text is this stage's visible
            // face and announces the actionable truth through the dispatch.
            // No Done face: the dispatch is in flight (Escape stays the dismiss
            // lane — the modal's document handler).
            return (
                <div className="short-rest-overlay no-print">
                    <div
                        className="short-rest-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="hand-of-healing-committed-note"
                    >
                        <h3><i className="fas fa-hand-sparkles"></i> {healName}</h3>
                        <p className="sp-note" id="hand-of-healing-committed-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    </div>
                </div>
            );
        }
        return (
            <HandOfHealingPickerStage
                healName={healName}
                creatureTargets={creatureTargets || []}
                onPick={runHeal}
                onSkip={() => runHeal(monkName)}
                onClose={onClose}
                refusalNote={refusalNote}
                campaignName={campaignName}
            />
        );
    }

    return (
        <HandOfHealingResultStage
            healName={healName}
            result={result}
            monkName={monkName}
            campaignName={campaignName}
            hasPhysiciansTouch={hasPhysiciansTouch}
            onClose={onClose}
        />
    );
}

export default HandOfHealingModal;
