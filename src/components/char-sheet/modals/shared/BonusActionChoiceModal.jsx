import { useRef, useState } from 'react';
import { applyBonusActionChoice } from '../../../../services/automation/handlers/combat/bonusActionChoiceHandler.js';
import { chargeSlot } from '../../../../services/combat/chargeEconomy.js';
import { addEntry } from '../../../../services/ui/logService.js';
import '../../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

const INTERNAL_SKILL_CHECK_EVENT = 'internal-skill-check';

// CLA-067: per-option log suffix — the old fallback mislabeled Dash/Disengage/Hide
// as "Object use".
const CHOICE_LOG_SUFFIX = {
    Dash: 'Speed doubled until the end of the turn',
    Disengage: 'No Opportunity Attacks until the end of the turn',
    Hide: 'Dexterity (Stealth) check initiated',
    'Sleight of Hand': 'Dexterity (Sleight of Hand) check initiated',
    'Thieves\' Tools': 'Thieves\' Tools check initiated',
    'Use an Object': 'Object use',
};

function BonusActionChoiceModal({ action, options: optionsProp, playerStats, campaignName, onClose }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY FLEET): handleApply awaits
    // applyBonusActionChoice INLINE (self-apply; the result face swaps the view
    // only post-resolve) and then stamps the deferred L5-002 economy charge,
    // so a same-tick double-press re-fires the whole commit over the await
    // window (double grant write + double ability_use row + double bonusAction
    // charge). State drives both footer faces' disabled + the committed note;
    // the ref guards same-tick re-entry. Release assessment (#519 discipline):
    // the chain cannot reject (the handler's writes are sync mirrors + floating
    // .catch'd addEntry legs; grantHide's internal wait resolves; chargeSlot is
    // sync) and NO retry face exists — the handler's no-result/null arm is
    // unreachable from this face (every applyBonusActionChoice leg returns a
    // popup object) → HOLDS; the result view replaces the chooser on settle
    // (terminal) and the host (CharActionModals.SecondaryModals) unmounts only
    // via onClose. A resolved no-result settle (synthetic only) also HOLDS —
    // a resolved settle is terminal truth, not a reject.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyBonusActionChoice(action, playerStats, campaignName, selected);
        setResult(res);
        setApplied(true);
        // L5-002: deferred chooser-modal charge — useCharActionsAutomation gated
        // this row at click and deferred the economy stamp to this confirm seam
        // ('modal' results defer, plan §7.2; mirror of handleHordeBreakerTargetSelected).
        // No-op while enforcement/actionEconomy is off; Cancel never reaches here,
        // so an abandoned chooser still spends nothing. A no-result apply resolves
        // nothing — no charge; under the committed latch the chooser stays open but
        // COMMITTED-INERT (a resolved settle HOLDS — the unreachable synthetic arm).
        if (res) {
            chargeSlot({ creatureName: playerStats.name, bucket: 'bonusAction', campaignName });
        }

        // ONE-ROW-PER-USE LOG INVARIANT (backlog 2026-12-02 run AB): this is the
        // SOLE `ability_use` row producer for a chooser commit — the handler and
        // its grants write no log rows (mirrors the attack chain's
        // one-row-per-action law).
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${selected} selected — ${CHOICE_LOG_SUFFIX[selected] || 'Bonus action used'}`,
        }).catch((e) => { console.error("[bonusActionChoiceModal:log-error]", e); });

        if (selected === 'Sleight of Hand') {
            window.dispatchEvent(new CustomEvent(INTERNAL_SKILL_CHECK_EVENT, {
                detail: { skillName: 'Sleight of Hand', checkType: 'skill' },
            }));
        }
        else if (selected === 'Thieves\' Tools') {
            window.dispatchEvent(new CustomEvent(INTERNAL_SKILL_CHECK_EVENT, {
                detail: { skillName: 'Thieves\' Tools', checkType: 'check' },
            }));
        }
    };

    // Removed (maintenance pass #177, ledger test-maintain-bugs.md:195): a cleanup-only
    // useEffect that reset applied/result/selected on unmount. React 18+ silently ignores
    // setState on unmounted components, and this effect registered no listeners or abort
    // handles (fix#145 house law N/A), so the resets were pure post-unmount no-ops.

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hand"></i> {action.name}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        bonusActionChoiceHandler.js applyBonusActionChoice (:171) from
                        the plain grant() legs (:37/:53/:80/:82), the Fast Hands
                        statics (:154/:157/:160), and option.description (data plain
                        both disks: classes.json:9287-9300, 2024/classes.json:9173-9186).
                        No host-lane wrapper synthesizes markup around this description
                        (CharActionModals.SecondaryModals.jsx:778 mount is plain
                        prop-forward). Never dangerouslySetInnerHTML — PLAIN-ESCAPE
                        shape (Wave D2 #41). */}
                    <div className="sp-body">{result.payload?.description || ''}</div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    const options = optionsProp || action.automation?.options || [];

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-hand"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Choose a Bonus Action:</p>
                    <div className="choice-list">
                        {options.map((opt, i) => {
                            const isSelected = selected === opt.name;
                            return (
                                <label key={i} className={`choice-option${isSelected ? ' choice-selected' : ''}`}>
                                    <input
                                        type="radio"
                                        name="bonusActionChoice"
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                    />
                                    <span className="choice-label">
                                        <strong>{opt.name}</strong>
                                        <span className="choice-description">— {opt.description}</span>
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-hand"></i> Use Bonus Action
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default BonusActionChoiceModal;
