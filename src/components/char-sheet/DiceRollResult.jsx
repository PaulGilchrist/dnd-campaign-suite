import { Fragment } from 'react';
import './DiceRollResult.css';
import { useDiceRollState } from './DiceRollResult.computed.js';
import { createDiceRollHandlers } from './DiceRollResult.handlers.js';
import { DIRECT_DAMAGE_ROLL_NOTE } from '../../hooks/combat/useSimpleDamageRoll.js';
import { signFormatter } from '../../services/ui/formatUtils.js';
import { getClassFeatures } from '../../services/character/classFeatures.js';
import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import RollWhyNotes from '../common/RollWhyNotes.jsx';

// P5-01 (owner scope 2027-01-01 — attacks + saves): the ATTACK surface's
// rules-as-written "why" notes. The gate is the d20 ATTACK-ROLL face itself
// (type 'd20' + rollType 'attack' — state.isD20 is the component's own
// truth): the staged DAMAGE face inherits rollType 'attack' from the chain
// but is type 'damage', and damage is out of v1 scope — it must never carry
// the note. One chokepoint covers every attack host (the sheet's
// AttackResultPopup, the GM monster card lane). Facts are the DISPLAYED
// truth: state.mode is the mode-selected face the total reads, and the crit
// flag mirrors CritNotices' own condition (a converted natural 20 IS a crit
// display). Sibling-component idiom so the main function's branch budget is
// untouched; every other roll face renders nothing.
function AttackWhyNotes({ props, state }) {
    if (props.rollType !== 'attack' || !state.isD20) return null;
    return (
        <RollWhyNotes
            surface="attack"
            mode={state.mode}
            isCrit={Boolean(props.isCrit || props.isAutoCrit || state.convertedNat20)}
        />
    );
}

function AutoDamageActionButton({ autoDamage, computedHit, onDone }) {
    if (autoDamage.damageTypeChoices?.length > 0) {
        return (
            <div className="lunar-radiance-choice">
                <div className="lunar-radiance-choice-label">Choose damage type:</div>
                {autoDamage.damageTypeChoices.map((choice) => (
                    <button
                        key={choice}
                        className="dice-roll-reroll-btn lunar-radiance-choice-btn"
                        onClick={() => onDone?.(computedHit, choice)}
                        type="button"
                    >
                        {choice}
                    </button>
                ))}
            </div>
        );
    }
    return (
        <button className="dice-roll-reroll-btn dice-roll-done-btn" onClick={() => onDone?.(computedHit)} type="button">
            {/* RZ 2026-11-18 (OA-chip byte-exact precedent, MonsterCardBody
                PendingOpportunityAttackRow): the label is ONE expression child —
                a JSX text node after the icon carried a leading space into
                textContent (" Done"), tripping strict-text harnesses (§53
                leading-space family, generalised away for the popup-footer
                family). Icon gap stays CSS-owned (.dice-roll-done-btn i
                margin-right), so the raw text is byte-exact 'Done'. */}
            <i className="fa-solid fa-check"></i>{'Done'}
        </button>
    );
}

function PsiBolsteredKnackPanel({ psiBolsteredKnack, psiBolsteredKnackDieSize, success, rollType, psiKnackClicked, psiKnackConsumed, psiKnackResult, onKnackClick, onSucceeded, onFailed }) {
    if (!psiBolsteredKnack || (rollType !== 'check' && rollType !== 'skill')) return null;

    if (psiKnackClicked && psiKnackResult !== null) {
        return (
            <div className="dice-roll-reroll-result">
                <i className="fa-solid fa-brain"></i> Psi-Bolstered Knack: +{psiKnackResult.dieValue} (d{psiKnackResult.dieSize}) → <strong>{psiKnackResult.newTotal}</strong>
                {!psiKnackConsumed && (
                    <div className="dice-roll-save-info">Check declared failed — Psionic Energy die is expended only if the boosted total succeeds.</div>
                )}
                {!psiKnackConsumed && (
                    <div className="dice-roll-reroll dice-roll-psi-knack-actions">
                        <button className="dice-roll-reroll-btn" onClick={onSucceeded} type="button">
                            <i className="fa-solid fa-check"></i> Succeeded
                        </button>
                        <button className="dice-roll-reroll-btn" onClick={onFailed} type="button">
                            <i className="fa-solid fa-xmark"></i> Still Failed
                        </button>
                    </div>
                )}
            </div>
        );
    }

    if (!psiKnackClicked && success !== true) {
        // A4 (B6-8 follow-on #5 — no-fallback law B5-13): validate-first die
        // claim — the stamped size rides from the canonical resolver (the
        // CharAbilities stamp lane makes the executor's own
        // evaluateAutoExpression('psionic_energy_die') call). A missing/corrupt
        // stamp earns NO die claim (honest absence, the B6-7 idiom), never a
        // fabricated d6. The executor rolls the canonical die regardless —
        // the label never claims a face it cannot verify.
        const psiDieClaim = Number.isInteger(psiBolsteredKnackDieSize) && psiBolsteredKnackDieSize > 0
            ? ` (d${psiBolsteredKnackDieSize})`
            : '';
        return (
            <div className="dice-roll-reroll">
                <button className="dice-roll-reroll-btn" onClick={onKnackClick} type="button">
                    <i className="fa-solid fa-brain"></i> Psi-Bolstered Knack{psiDieClaim} — failed proficient check?
                </button>
            </div>
        );
    }

    return null;
}

function TacticalMindAdjudicationPanel({ tacticalUsed, tacticalResult, tacticalDeclared, onDeclare }) {
    if (!tacticalUsed || tacticalResult === null) return null;
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-hand"></i> Tactical Mind: +{tacticalResult.bonus} → <strong>{tacticalResult.total}</strong>
            {tacticalDeclared === null && (
                <div className="dice-roll-save-info">Second Wind use is expended only if the boosted total succeeds the DC.</div>
            )}
            {tacticalDeclared === true && (
                <div className="dice-roll-save-info">Check succeeded — Second Wind use expended.</div>
            )}
            {tacticalDeclared === false && (
                <div className="dice-roll-save-info">Check still failed — Second Wind use not expended.</div>
            )}
            {tacticalDeclared === null && (
                <div className="dice-roll-reroll">
                    <button className="dice-roll-reroll-btn" onClick={() => onDeclare(true)} type="button">
                        <i className="fa-solid fa-check"></i> Succeeded
                    </button>
                    <button className="dice-roll-reroll-btn" onClick={() => onDeclare(false)} type="button">
                        <i className="fa-solid fa-xmark"></i> Still Failed
                    </button>
                </div>
            )}
        </div>
    );
}

function headerIconClass(type, isSaveDamageType, isHealType) {
    if (type === 'd20') return 'fa-dice-d20';
    if (type === 'attack') return 'fa-crosshairs';
    if (type === 'save' || isSaveDamageType) return 'fa-shield-halved';
    if (type === 'initiative') return 'fa-gavel';
    if (isHealType) return 'fa-heart';
    return 'fa-bolt';
}

function RollHeader({ props, state }) {
    if (props.type === 'damage_type_choice') return null;
    return (
        <div className="dice-roll-header">
            <i className={`fa-solid ${headerIconClass(props.type, state.isSaveDamageType, state.isHealType)}`}></i>
            {props.name}
        </div>
    );
}

function rollDiceSpan(props, state) {
    const { luckyRerolled, luckyRerollValue } = props;
    const { strokeResult, rerollResult, bardicInspirationResult, isD20, mode, safeRolls, finalRoll } = state;
    if (strokeResult !== null) {
        return <span className="dice-rolled">{strokeResult.roll} (Stroke of Luck)</span>;
    }
    if (luckyRerolled) {
        return <span className="dice-rolled">{luckyRerollValue} (Lucky reroll)</span>;
    }
    if (rerollResult !== null) {
        return <span className="dice-rolled">{rerollResult.roll} (reroll)</span>;
    }
    if (bardicInspirationResult !== null) {
        return <span className="dice-rolled">{bardicInspirationResult.d20Roll}</span>;
    }
    if (isD20 && mode !== 'normal' && safeRolls.length === 2) {
        return <span className="dice-rolled">{safeRolls[0]}, {safeRolls[1]} → {finalRoll}</span>;
    }
    const critDiceRolls = state.isCritDamage && props.rolls ? props.rolls.map((r, i) => {
        const label = props.critLabels?.[i] || null;
        return label ? `${r}*2 [${label}]` : `${r}*2`;
    }) : null;
    return (
        <span className="dice-rolled">
            {isD20
                ? (mode === 'normal' ? safeRolls[0] || 0 : finalRoll)
                : (critDiceRolls ? critDiceRolls.join(', ') : safeRolls.join(', '))
            }
        </span>
    );
}

function rollModifierText(props, state) {
    const { bonus = 0, bonusDetail, modifier = 0 } = props;
    const { strokeResult, rerollResult, bardicInspirationResult, strReplaceApplied, finalDisplayTotal, isCritDamage } = state;
    if (strokeResult !== null) return ` +${strokeResult.total - strokeResult.roll}`;
    if (rerollResult !== null) return ` +${rerollResult.total - rerollResult.roll}`;
    if (bardicInspirationResult !== null) return ` +${bardicInspirationResult.total - bardicInspirationResult.d20Roll}`;
    if (strReplaceApplied) return ` → ${finalDisplayTotal} (Indomitable Might)`;
    if (isCritDamage) return ` +${modifier}${bonusDetail && bonus > 0 ? ' ' + bonusDetail : ''}`;
    if ((bonus + modifier) >= 0 && (bonus + modifier) !== 0) return ` +${(bonus + modifier)}${bonusDetail ? ' ' + bonusDetail : ''}`;
    if ((bonus + modifier) < 0) return ` ${(bonus + modifier)}${bonusDetail ? ' ' + bonusDetail : ''}`;
    return '';
}

// 2026-11-18 QA readability law (roll-face fused token): when the popup's text
// is read as one string (textContent of .popup-modal / .dice-roll-result), the
// raw .dice-roll-total digit abutted the breakdown's `d20 …` and read as a
// dice-notation token — `Glaive 17` + `d20 8 +9` → `Glaive17d20 8 +9`. Two
// fixes at this single owner: (1) literal space text nodes bracketing the
// breakdown div — the only separators that survive block-adjacent textContent
// (they collapse to nothing visually), so neither the total digit nor the
// modifier tail ever abuts a neighbouring block's digits (`+315 damage`);
// (2) d20-test lines close with the full equation `… → total` so die and
// total read as one parseable sentence
// (`d20 8 +9 → 17`), consistent on every face that uses this builder (sheet
// CharActions lane, AttackResultPopup host, monster-chip MonsterCardModal).
// The equation tail prints ONLY when the shown die + shown modifier actually
// sum to the shown total — d20 floors, Homing Strikes, WIS replacement and
// the Indomitable Might replace already print their own resolution line (and
// the replace line already ends in the total), so an appended equation there
// would be arithmetically false.
function displayedModifierValue(props, state) {
    const { bonus = 0, modifier = 0 } = props;
    if (state.rerollResult !== null) return state.rerollResult.total - state.rerollResult.roll;
    if (state.bardicInspirationResult !== null) return state.bardicInspirationResult.total - state.bardicInspirationResult.d20Roll;
    return bonus + modifier;
}

function rollTotalEquation(props, state) {
    if (!state.isD20 || state.strReplaceApplied) return '';
    const shown = state.displayRoll + displayedModifierValue(props, state);
    return shown === state.finalTotal ? ` → ${state.finalTotal}` : '';
}

function RollSummary({ props, state }) {
    const { type, rollType, formula = '', finalDamage } = props;
    if (type === 'damage_type_choice') return null;
    if ((state.isSaveDamageType || rollType === 'save-damage') && finalDamage !== undefined && finalDamage <= 0) return null;
    return (
        <>
            <div className="dice-roll-total">{state.finalTotal}</div>
            {' '}
            <div className="dice-roll-breakdown">
                {formula ? `${formula}: ` : type === 'd20' ? 'd20 ' : ''}
                {rollDiceSpan(props, state)}
                {rollModifierText(props, state)}
                {rollTotalEquation(props, state)}
            </div>
            {' '}
        </>
    );
}

function FloorNotices({ props, state }) {
    const { reliableTalent, rollType, d20Floor10, starryDragonFloor } = props;
    const { safeRolls } = state;
    return (
        <>
            {reliableTalent && (rollType === 'check' || rollType === 'skill') && safeRolls[0] <= 9 && (
              <div className="dice-roll-reliable-talent">
                <i className="fa-solid fa-star"></i> Reliable Talent: d20 {safeRolls[0]} → 10
              </div>
            )}
            {d20Floor10 && safeRolls[0] <= 9 && (
              <div className="dice-roll-reliable-talent">
                <i className="fa-solid fa-clock"></i> Trance of Order: d20 {safeRolls[0]} → 10
              </div>
            )}
            {starryDragonFloor && safeRolls[0] <= 9 && (
              <div className="dice-roll-reliable-talent">
                <i className="fa-solid fa-star"></i> Starry Form (Dragon): d20 {safeRolls[0]} → 10
              </div>
            )}
        </>
    );
}

// bug-away-initiative-roll-no-notice-rendered: an away PC's initiative roll is
// shown (and logged) but never stamped on the tracker (split-party law in
// hooks/combat/initiativeProcessing.js). The producer threads awayNote on the
// popup payload — render it as an amber notice under the total so the table is
// never left reading a naked total that looks applied.
function AwayNotice({ props }) {
    if (!props.awayNote) return null;
    return (
        <div className="dice-roll-away-note">
            <i className="fa-solid fa-person-walking-arrow-right"></i> {props.awayNote}
        </div>
    );
}

// Extra Attack chain affordance (ZB 2026-11-23 backlog): during a 2+ swing
// Attack action the swing popups were byte-identical, leaving the GM no way
// to tell which swing a Done commits. The chain threads an ordinal on the
// roll context (useExtraAttackChain) and buildPopupData carries it here —
// ABSENT on single-swing presses, so those faces stay byte-identical.
// Affordance only: no roll, log row, latch or Cancel-refund behavior rides
// this field. Sits after RollSummary so its trailing digit never abuts the
// total's digits in a raw textContent read (QA readability law above).
function ExtraAttackSwingNotice({ props }) {
    const swing = props.extraAttackSwing;
    if (!swing) return null;
    return (
        <div className="dice-roll-extra-attack-swing">
            <i className="fa-solid fa-rotate"></i> Swing {swing.swing} of {swing.of}
        </div>
    );
}

// HHH 2026-11-21 improve damage-chip-disclosure: the Actions-table DAMAGE-column
// chip is the ungated direct roller (useSimpleDamageRoll) — it rolls freely even
// while the paired HIT chip's shot is refused by the armed-target/line-of-sight
// gates. The table reads as one attack row, so the direct face must self-disclose
// that this roll is NOT the gated lane. Producer-signature gate: only the exact
// DIRECT_DAMAGE_ROLL_NOTE payload shows this line — the staged HIT/MISS attack
// face (handleAttackClick) and every other damage popup carry a different (or no)
// note and stay byte-unchanged. Owner decision: disclosure, not gating.
function DirectRollNotice({ props }) {
    if (props.note !== DIRECT_DAMAGE_ROLL_NOTE) return null;
    return (
        <div className="dice-roll-save-info">
            <i className="fa-solid fa-circle-info"></i> Direct damage roll — ignores your armed target and enforcement gates.
        </div>
    );
}

function RollAdjustmentNotices({ props, state }) {
    const { rayOfEnfeebleReduction, rayOfEnfeebleRoll, weakeningBreathReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll,
        healingRerollOriginalRolls, healingRerollDisplayRolls, elementalAdeptBonus, rolls,
        gwfApplied, gwfOriginalRolls, gwfDisplayRolls, tavernBrawlerRerolls } = props;
    const { safeRolls } = state;
    return (
        <>
            {gwfApplied && gwfOriginalRolls && (
              <div className="dice-roll-gwf">
                <i className="fa-solid fa-shield-halved"></i> Great Weapon Fighting: {gwfOriginalRolls.join(', ')} → {(gwfDisplayRolls || safeRolls).join(', ')}
              </div>
            )}
            {rayOfEnfeebleReduction > 0 && (
              <div className="dice-roll-ray-enfeeblement">
                <i className="fa-solid fa-hand-fist"></i> -1d8 [Enfeeblement]: -{rayOfEnfeebleRoll}
              </div>
            )}
            {weakeningBreathReduction > 0 && (
              <div className="dice-roll-ray-enfeeblement">
                <i className="fa-solid fa-hand-fist"></i> -1d6 [Weakening Breath]: -{weakeningBreathRoll}
              </div>
            )}
            {resistanceReduction > 0 && (
              <div className="dice-roll-resistance">
                <i className="fa-solid fa-shield-halved"></i> -1d4 [Resistance]: -{resistanceRoll}
              </div>
            )}
            {healingRerollOriginalRolls && (
              <div className="dice-roll-healing-reroll">
                <i className="fa-solid fa-heart"></i> Healing Rerolls: {healingRerollOriginalRolls.join(', ')} → {(healingRerollDisplayRolls || safeRolls).join(', ')}
              </div>
            )}
            {elementalAdeptBonus > 0 && rolls && Array.isArray(rolls) && (
              <div className="dice-roll-elemental-adept">
                <i className="fa-solid fa-fire"></i> Elemental Adept: {rolls.filter(r => r === 1).length}× 1 → 2 (+{elementalAdeptBonus})
              </div>
            )}
            {tavernBrawlerRerolls && tavernBrawlerRerolls.length > 0 && (
              <div className="dice-roll-reroll-result">
                <i className="fa-solid fa-fist-raised"></i> Tavern Brawler: {tavernBrawlerRerolls.map(r => r.original).join(', ')} → {tavernBrawlerRerolls.map(r => r.rerolled).join(', ')}
              </div>
            )}
        </>
    );
}

// Forced-mode chip copy. Multi-source disadvantage attribution (2026-11-03 QA
// backlog): when the roll seam carries 2+ reasons (range band + Lion rage
// aura), stack one chip per source so neither "why" is silently dropped.
// 2026-11-04 backlog parity: a 1-reason list now feeds the single-chip slot
// too (monster-lane aura presses thread the reason via disadvantageReasons /
// advantageReason), so an aura-only press prints its "why" instead of the
// generic conditions copy; range-band-only singles are byte-identical because
// the builder lists the band reason first. 0 reasons keep the legacy chain.
// bug-adv-chip-borrows-range-reason: rangeReason is ALWAYS disadvantage-family
// prose (applyRangeEffect/applyMeleeProximity set it only on a band
// disadvantage or an out-of-range auto-miss), so it must never ride the Adv
// prefix — the AUTO-MISS banner already prints it. An advantage with no
// threaded reason falls back to the generic conditions copy.
function buildForcedModeChips({ forcedMode, advantageReason, rangeReason, disadvantageReasons }) {
    const prefix = forcedMode === 'advantage' ? 'Adv' : 'Disadv';
    const reasons = forcedMode === 'disadvantage' && Array.isArray(disadvantageReasons)
        ? disadvantageReasons.filter(Boolean)
        : [];
    if (reasons.length >= 2) {
        return reasons.map(reason => ({ label: `${prefix} (${reason})`, title: reason }));
    }
    const single = advantageReason || reasons[0] || (forcedMode === 'disadvantage' ? rangeReason : null);
    return [{
        label: `${prefix} (${single || 'conditions'})`,
        title: single || 'Automatically set by active conditions',
    }];
}

function RollModeToggles({ props, state }) {
    const { forcedMode, advantageReason, rangeReason, disadvantageReasons } = props;
    const { isD20, mode, setMode } = state;
    if (!isD20) return null;
    return (
        <div className="dice-roll-toggles">
            <label className={`badge-toggle ${mode === 'advantage' ? 'active' : ''}`}>
                <input
                   type="checkbox"
                   checked={mode === 'advantage'}
                   onChange={() => setMode(mode === 'advantage' ? 'normal' : 'advantage')}
                   className="dice-roll-mode-input"
                />
                Advantage
            </label>
            <label className={`badge-toggle ${mode === 'disadvantage' ? 'active' : ''}`}>
                <input
                   type="checkbox"
                   checked={mode === 'disadvantage'}
                   onChange={() => setMode(mode === 'disadvantage' ? 'normal' : 'disadvantage')}
                   className="dice-roll-mode-input"
                />
                Disadvantage
            </label>
            {forcedMode && forcedMode !== 'normal' && (
               buildForcedModeChips({ forcedMode, advantageReason, rangeReason, disadvantageReasons }).map(chip => (
                 <span key={chip.label} className="badge-toggle forced-mode-badge" title={chip.title}>
                   <i className="fa-solid fa-asterisk"></i> {chip.label}
                 </span>
               ))
             )}
        </div>
    );
}

function CritNotices({ props, state }) {
    const { isCrit, isAutoCrit } = props;
    const { isCritDamage, displayRoll, showFumble, convertedNat20 } = state;
    return (
        <>
            {(isCritDamage || isCrit || isAutoCrit || convertedNat20) && <div className="dice-roll-crit">Critical Hit! — damage dice doubled</div>}
            {(state.isD20 && !isCrit && !isAutoCrit && !convertedNat20 && displayRoll === 20) && <div className="dice-roll-crit">Natural 20!</div>}
            {showFumble && <div className="dice-roll-crit dice-roll-crit-miss">Critical Miss!</div>}
        </>
    );
}

function HitMissLine({ props, state, acDisplay, hitMissTotal }) {
    const { targetName, isAutoMiss, coverReason, rangeReason, rollType,
        defensiveDuelistBonus, baitAndSwitchBonus } = props;
    const { computedHit, isSaveDamageType } = state;
    if (!targetName || computedHit === undefined || isSaveDamageType || rollType !== 'attack') return null;
    const reactionBonus = (defensiveDuelistBonus > 0 || (baitAndSwitchBonus || 0) > 0)
        ? ` + ${Math.max(0, defensiveDuelistBonus || 0) + Math.max(0, baitAndSwitchBonus || 0)} reaction`
        : '';
    const outcome = isAutoMiss
        ? `✗ AUTO-MISS (${coverReason || rangeReason || 'out of range'})`
        : `${computedHit ? '✓ HIT' : '✗ MISS'} (${hitMissTotal} vs AC ${acDisplay}${reactionBonus})`;
    return (
        <div className={`dice-roll-hit-miss ${computedHit ? 'hit' : 'miss'}`}>
            {outcome}
        </div>
    );
}

function AttackOutcomeNotices({ props, state, acDisplay }) {
    const { unerringStrikeApplied, homingStrikesUsed, homingStrikesBonus, coverAcBonus, coverLevel } = props;
    if (!unerringStrikeApplied && !(state.homingStrikesApplied && homingStrikesUsed !== false) && !(coverAcBonus > 0) && !(state.precisionDieAdded > 0)) return null;
    return (
        <>
            {unerringStrikeApplied && (
              <div className="dice-roll-reroll-result">
                <i className="fa-solid fa-shield-halved"></i> Unerring Strike: missed weapon attack turned into a hit
              </div>
            )}
            {state.homingStrikesApplied && homingStrikesUsed !== false && (
              <div className="dice-roll-reroll-result">
                <i className="fa-solid fa-brain"></i> Soul Blades (Homing Strikes): psionic die +{Number(homingStrikesBonus)} → {state.finalTotal} vs AC {acDisplay} — miss converted into a hit, 1 Psionic Energy expended
              </div>
            )}
            {/* PP103: the Precision Attack conversion arithmetic (the Homing
                Strikes notice twin). The verdict clause rides a flipped
                computedHit ONLY — a still-miss (or unknown-AC) face keeps its
                standing verdict from the hit/miss line above, never a claimed
                recomputation (the tri-state law). */}
            {state.precisionDieAdded > 0 && (
              <div className="dice-roll-reroll-result">
                <i className="fa-solid fa-bolt"></i> Precision Attack: superiority die +{state.precisionDieAdded} → {state.finalTotal} vs AC {acDisplay}{state.computedHit ? ' — miss converted into a hit' : ''}
              </div>
            )}
            {coverAcBonus > 0 && (
              <div className="dice-roll-cover">
                {coverLevel === 'threeQuarter' ? '3/4' : '1/2'} Cover (+{coverAcBonus} AC)
              </div>
            )}
        </>
    );
}

function SaveResultLine({ success, total, dc, roll, bonus, mode }) {
    return (
        <div className={`dice-roll-save-result ${success ? 'save-success' : 'save-failure'}`}>
            {success ? '✓ SAVE SUCCESS' : '✗ SAVE FAILURE'} ({total} vs DC {dc})
            <span className="dice-roll-save-detail"> (d20 {roll} + {bonus})</span>
            {mode === 'disadvantage' && <span className="dice-roll-save-detail"> [Disadvantage]</span>}
            {mode === 'advantage' && <span className="dice-roll-save-detail"> [Advantage]</span>}
        </div>
    );
}

function saveRollNoticesVisibility(props, state) {
    const { waitingForPlayerSave, saveResult, rollType, saveDc, dc, success } = props;
    return {
        showSaveResult: saveResult !== undefined && saveResult !== null,
        showDcUnknown: rollType === 'save' && saveDc == null,
        showSaveInfo: dc !== undefined && success === undefined && !waitingForPlayerSave && !state.isSaveDamageType,
        showConditionSaveResult: rollType === 'condition-save' && success !== undefined,
    };
}

function SaveRollNotices({ props, state }) {
    const { waitingForPlayerSave, saveType, saveDc, onQuickRoll, saveResult,
        dc, dcType, dcSuccess } = props;
    const { finalTotal, safeRolls, mode } = state;
    const saveAbilityLabel = saveType ? saveType.toUpperCase() : '';
    const visible = saveRollNoticesVisibility(props, state);
    return (
        <>
            {waitingForPlayerSave && (
              <div className="dice-roll-save-waiting">
                <i className="fa-solid fa-spinner fa-spin"></i> Waiting for <strong>{props.targetName}</strong> to roll {saveAbilityLabel} save (DC {saveDc})...
                {onQuickRoll && (
                  <button className="dice-roll-quick-roll" onClick={() => onQuickRoll()} type="button">
                    <i className="fa-solid fa-dice-d20"></i> Quick Roll (Local)
                  </button>
                )}
              </div>
            )}
            {visible.showSaveResult && (
              <SaveResultLine success={saveResult.success} total={saveResult.total} dc={saveDc} roll={saveResult.roll} bonus={saveResult.bonus} mode={mode} />
            )}
            {visible.showDcUnknown && (
              <div className="dice-roll-save-info">
                <i className="fa-solid fa-triangle-exclamation"></i> DC Unknown — no success or failure
              </div>
            )}
            {visible.showSaveInfo && (
              <div className="dice-roll-save-info">
                Save DC {dc} {dcType}: {dcSuccess === 'half' ? 'half damage on save' : 'no damage on save'}
              </div>
            )}
            {visible.showConditionSaveResult && (
              <SaveResultLine success={props.success} total={finalTotal} dc={dc} roll={safeRolls[0] || 0} bonus={props.bonus} mode={mode} />
            )}
        </>
    );
}

function HitOutcomeDetails({ props, state }) {
    const { resistanceNotice, hunterLoreNotice, finalDamage, damageApplied, damageReduced,
        targetName, targetCurrentHp, targetOldHp, interceptedFeature } = props;
    // Pre-hit HP comes from the damage applier (applyResult.oldHp). Reconstructing it as
    // newHp + finalDamage over-reports on lethal blows: applyDamage.js clamps at 0
    // (Math.max(0, oldHp - damage)), so overkill damage resurfaces as phantom HP.
    // The addition fallback only covers feeds that never applied damage (immunity popups,
    // finalDamage 0) where both sides of the transition are already the current value.
    const preHitHp = targetOldHp ?? targetCurrentHp + finalDamage;
    return (
        <>
            {resistanceNotice && (
              <div className="dice-roll-resistance">{resistanceNotice}</div>
            )}
            {hunterLoreNotice && (
              <div className="dice-roll-hunter-lore">
                <i className="fa-solid fa-eye"></i> {hunterLoreNotice.split('\n').map((line, i) => (
                  <span key={i}>
                    {i > 0 && <br />}
                    {line}
                  </span>
                ))}
              </div>
            )}
            {finalDamage !== undefined && damageApplied && (
              <div className="dice-roll-damage-applied">
                {damageReduced ? (
                  <span><strong>{finalDamage}</strong> damage applied to <strong>{targetName}</strong> (reduced from {state.originalTotal}){targetCurrentHp !== undefined ? ` — HP: ${preHitHp} → ${targetCurrentHp}` : ''}</span>
                ) : (
                  <span><strong>{finalDamage}</strong> damage applied to <strong>{targetName}</strong>{targetCurrentHp !== undefined ? ` — HP: ${preHitHp} → ${targetCurrentHp}` : ''}</span>
                )}
              </div>
            )}
            {state.isDamageType && interceptedFeature && (
              <div className="dice-roll-intercepted">
                <i className="fa-solid fa-shield-halved"></i> {interceptedFeature}: damage intercepted, {targetName} survives!
              </div>
            )}
            {props.thresholdKill && (
              <div className="dice-roll-damage-applied">
                <i className="fa-solid fa-skull"></i> <strong>{targetName}</strong> {props.thresholdNote}
              </div>
            )}
        </>
    );
}

function HealOutcomeNotice({ props, state }) {
    const { finalHeal, healReduced, bonusHeal, bonusHealDetail, targetName, targetCurrentHp } = props;
    if (!state.isHealType) return null;
    const originalTotal = state.originalTotal;
    return (
        <div className="dice-roll-heal-applied">
            {finalHeal <= 0 ? (
              <span><strong>{targetName}</strong> is already at full HP</span>
            ) : healReduced ? (
              <span><strong>{finalHeal}</strong> healing applied to <strong>{targetName}</strong> (reduced from {originalTotal}){targetCurrentHp !== undefined ? ` — HP: ${targetCurrentHp + finalHeal} → ${targetCurrentHp}` : ''}</span>
            ) : (
              <span><strong>{finalHeal}</strong> healing applied to <strong>{targetName}</strong>{targetCurrentHp !== undefined ? ` — HP: ${targetCurrentHp + finalHeal} → ${targetCurrentHp}` : ''}</span>
            )}
            {bonusHeal > 0 && (
              <div className="dice-roll-heal-bonus">
                <i className="fa-solid fa-wand-magic-sparkles"></i> Bonus: +{bonusHeal} ({bonusHealDetail})
              </div>
            )}
        </div>
    );
}

const TRIGGER_BUTTON_SPECS = [
    {
        key: 'reroll',
        // #12/#13 offer gate (the darkOnesLuck/tacticalMind twins):
        // s.rerollRemaining is the FeatureTriggerButtons store read below — the
        // SAME truth the engine gate (CharSheet.handlers.handleReroll) consumes
        // leg by leg (the module-scope selectors): the Disciplined Survivor leg
        // gates on the focusPoints pool, the Indomitable leg on the
        // indomitableUses pool. At zero pool the row is never offered (the
        // engine's loud refusal stays the backstop for stale popups); null =
        // the Fanatical Focus ('raging') leg, which carries no uses axis.
        show: (p, s) => p.autoReroll && !s.rerollUsed && (s.isD20 || p.type === 'save-damage') && p.autoRerollCondition !== 'roll_equals_1' && (s.rerollRemaining === null || s.rerollRemaining > 0),
        icon: 'fa-rotate',
        handler: 'handleReroll',
        label: (p) => `Reroll${p.autoRerollBonus ? ` (+${p.autoRerollBonus})` : ''}`,
    },
    {
        key: 'strokeOfLuck',
        show: (p, s) => p.strokeOfLuck && !s.strokeUsed && s.isD20 && s.d20TestFailed,
        icon: 'fa-star',
        handler: 'handleStrokeOfLuck',
        label: () => 'Stroke of Luck',
    },
    {
        key: 'boonOfCombatProwess',
        show: (p, s) => p.autoRerollForAttack && !s.boonUsed && s.isD20 && !p.hit && !p.isAutoMiss,
        icon: 'fa-shield-halved',
        handler: 'handleBoonOfCombatProwess',
        label: () => 'Boon of Combat Prowess',
    },
    {
        key: 'bardicInspiration',
        show: (p, s) => p.bardicInspiration && !s.bardicInspirationUsed && s.isD20 && (p.rollType === 'check' || p.rollType === 'skill' || p.rollType === 'save'),
        icon: 'fa-music',
        handler: 'handleBardicInspiration',
        label: (p) => `Bardic Inspiration (d${p.bardicInspirationDie})`,
    },
    {
        key: 'luckyAdvantage',
        show: (p, s) => p.luckyAdvantage && s.isD20,
        icon: 'fa-eye',
        handler: 'handleLuckyAdvantage',
        label: () => 'Lucky: Advantage (1 LP)',
    },
    {
        key: 'luckyDisadvantage',
        show: (p, s) => p.luckyDisadvantage && s.isD20,
        icon: 'fa-eye-slash',
        handler: 'handleLuckyDisadvantage',
        label: () => 'Lucky: Disadvantage (1 LP)',
    },
    {
        key: 'tacticalMind',
        // B6-6 offer gate (owner ruling 2026-12-20 — the #828 template):
        // s.secondWindRemaining is the FeatureTriggerButtons store read below —
        // the SAME truth the engine gate consumes (CharSheet.handlers.
        // handleTacticalMind: the secondWindUses runtime bucket, an unseeded
        // bucket absorbing the book-granted pool — the S285 convergence). At
        // zero remaining the row is never offered (the engine's loud refusal
        // stays the backstop for stale popups).
        show: (p, s) => p.tacticalMind && !s.tacticalUsed && s.secondWindRemaining > 0 && s.isD20 && (p.rollType === 'check' || p.rollType === 'skill') && s.d20TestFailed && s.displayRoll !== 20,
        icon: 'fa-hand',
        handler: 'handleTacticalMind',
        label: (p) => `Tactical Mind${p.tacticalMindBonus ? ` (+${p.tacticalMindBonus})` : ''}`,
    },
    {
        key: 'darkOnesLuck',
        // :1124 offer gate (owner ruling 2026-12-19): s.darkOnesLuckRemaining is
        // the FeatureTriggerButtons store read below — the SAME truth the #814
        // engine gate consumes. At zero uses the row is never offered (the
        // engine's loud refusal stays the backstop for stale popups).
        show: (p, s) => p.darkOnesLuck && !s.darkOnesLuckUsed && s.darkOnesLuckRemaining > 0 && s.isD20 && (p.rollType === 'check' || p.rollType === 'skill' || p.rollType === 'save'),
        icon: 'fa-fire',
        handler: 'handleDarkOnesLuck',
        label: () => 'Dark One\'s Own Luck (1d10)',
    },
];

// S285 convergence (the darkOnesLuck twin): the Tactical Mind offer gate mirrors
// the engine's secondWindUses selector — the runtime bucket, unseeded falling
// back to the producer-computed trackedResources max (the computeSecondWindMax-
// seeded {current,max} row — #1317: absent = legitimate unseeded), else zero.
// Module-scope helper: the selector's ??/? chains would otherwise push
// FeatureTriggerButtons over the complexity ratchet (npm run lint is
// --max-warnings 0 against config/complexity-baseline.js).
function secondWindRemainingUses(playerStats, storedUses) {
    return Number(storedUses ?? playerStats?._trackedResources?.secondWindUses?.max ?? 0);
}

// #12/#13 reroll offer-gate selectors (the darkOnesLuck/secondWind twins — the
// gate mirrors the SAME truth the engine gate CharSheet.handlers.handleReroll
// consumes, LEG BY LEG, so it never offers what the engine would refuse):
//   - the Disciplined Survivor leg reads the focusPoints bucket — a REMAINING
//     axis (spend counts down), unseeded falling back to the class-level
//     focus_points ladder → the getClassFeatures rung (the engine's
//     family-canon resolver, autoRerollHandler.js consumeFocusPoints twin).
//   - the Indomitable leg reads the indomitableUses bucket — a USES-SPENT axis
//     against the level ladder max (>=17→3, >=13→2, else 1), unseeded = zero
//     spent (the engine's `?? 0` face — an unseeded bucket is the FULL pool).
// A corrupt bucket coerces to NaN through the ?? selectors and `NaN > 0` is
// FALSE — the row is not offered, fail-closed, matching the engine's loud
// refuse-and-no-spend face for corrupt buckets. Module-scope helpers: the
// ??/? chains would otherwise push FeatureTriggerButtons over the complexity
// ratchet (the secondWindRemainingUses reason above).
function rerollFocusRemainingPoints(playerStats, storedFocus) {
    // No playerStats — no class ladder, no pool truth: fail-closed zero (the
    // sibling gates' no-playerStats face; the engine's own !playerStats face
    // is a silent no-op, never a spend).
    if (!playerStats) return 0;
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const maxFocus = classLevel?.focus_points ?? getClassFeatures(playerStats)?.maxFocusPoints ?? 0;
    return Number(storedFocus ?? maxFocus);
}

function rerollIndomitableRemainingUses(playerStats, storedUses) {
    const current = Number(storedUses ?? 0);
    const max = (playerStats?.level || 0) >= 17 ? 3 : (playerStats?.level || 0) >= 13 ? 2 : 1;
    return max - current;
}

function rerollPoolRemaining(playerStats, autoRerollCondition, storedFocus, storedIndomitableUses) {
    // The engine's leg dispatch (handleReroll): 'raging' → Fanatical Focus,
    // which carries NO uses axis (never pool-gated); 'disciplined_survivor' →
    // the focus pool; every other condition → the Indomitable pool. null =
    // ungated (the spec's show clause reads it as "no pool to check").
    if (autoRerollCondition === 'raging') return null;
    if (autoRerollCondition === 'disciplined_survivor') return rerollFocusRemainingPoints(playerStats, storedFocus);
    return rerollIndomitableRemainingUses(playerStats, storedIndomitableUses);
}

function FeatureTriggerButtons({ props, state, handlers }) {
    const { availableSuperiorityManeuvers, availableMissManeuvers, superiorityDieAdded, playerStats } = props;
    const { superiorityUsed } = state;
    // One character key for EVERY pool read below (single source; the repeated
    // playerStats?.name legs would each count a complexity branch — the
    // ratchet reason the secondWindRemainingUses selector moved to module
    // scope above).
    const characterKey = playerStats?.name;
    // :1124 DRL offer gate (owner ruling 2026-12-19): the luck row is offered
    // only while the warlock HAS uses left — reading the SAME truth the #814
    // engine gate (CharSheet.handlers.handleDarkOnesLuck) gates on: the
    // darkOnesLuckUses runtime bucket (null = unspent/rearmed) falling back to
    // the producer-computed trackedResources max (rulesFactory → the
    // addFiendBlessing {current,max} row — the 5e/2024 axis math lives THERE,
    // never re-derived here). Live subscription: a spend or rest re-arm
    // anywhere flips the offer without a re-mount.
    const darkOnesLuckStoredUses = useRuntimeValue(characterKey, 'darkOnesLuckUses');
    const darkOnesLuckRemaining = Number(darkOnesLuckStoredUses ?? playerStats?._trackedResources?.darkOnesLuckUses?.max ?? 0);
    // B6-6 DRL offer gate (owner ruling 2026-12-20 — the #828 template): the
    // Tactical Mind row is offered only while the fighter HAS Second Wind uses
    // left — reading the SAME truth the engine gate
    // (CharSheet.handlers.handleTacticalMind) gates on: the secondWindUses
    // runtime bucket, unseeded falling back to the producer-computed
    // trackedResources max (rulesFactory → the addMartialResources {current,max}
    // row seeded by computeSecondWindMax — the 5e/2024 axis math lives THERE,
    // never re-derived here). S285 convergence (the darkOnesLuck twin above):
    // the engine's absent-bucket face IS this book-granted pool
    // (`?? computeSecondWindMax(playerStats)` — #1317: absent = legitimate
    // unseeded), so the gate mirrors it with the same selector — the gate still
    // never offers what the engine would refuse (#828 UI-mirrors-engine
    // invariant intact; only the engine's unseeded face changed). Live
    // subscription: a spend or rest re-arm anywhere flips the offer without a
    // re-mount.
    const secondWindStoredUses = useRuntimeValue(characterKey, 'secondWindUses');
    const secondWindRemaining = secondWindRemainingUses(playerStats, secondWindStoredUses);
    // #12/#13 DRL offer gate (the darkOnesLuck/secondWind twins above): the
    // reroll row is offered only while the leg's pool is non-empty — reading
    // the SAME truth the engine gate (CharSheet.handlers.handleReroll)
    // consumes, leg by leg (the module-scope selectors above): the
    // Disciplined Survivor leg on the focusPoints bucket (remaining axis), the
    // Indomitable leg on the indomitableUses bucket (uses-spent axis vs the
    // level ladder), the Fanatical Focus ('raging') leg carrying no uses axis.
    // Live subscription: a spend or rest re-arm anywhere flips the offer
    // without a re-mount.
    const rerollStoredFocus = useRuntimeValue(characterKey, 'focusPoints');
    const rerollStoredIndomitableUses = useRuntimeValue(characterKey, 'indomitableUses');
    const rerollRemaining = rerollPoolRemaining(playerStats, props.autoRerollCondition, rerollStoredFocus, rerollStoredIndomitableUses);
    const gatedState = { ...state, darkOnesLuckRemaining, secondWindRemaining, rerollRemaining };
    return (
        <>
            {TRIGGER_BUTTON_SPECS.map((spec) => {
                if (!spec.show(props, gatedState)) return null;
                return (
                  <div key={spec.key} className="dice-roll-reroll">
                    <button className="dice-roll-reroll-btn" onClick={handlers[spec.handler]} type="button">
                      <i className={`fa-solid ${spec.icon}`}></i> {spec.label(props)}
                    </button>
                  </div>
                );
            })}
            {availableSuperiorityManeuvers && availableSuperiorityManeuvers.length > 0 && !superiorityUsed && (
              <div className="dice-roll-reroll">
                {availableSuperiorityManeuvers.map(m => (
                  <button key={m.name} className="dice-roll-reroll-btn" onClick={() => handlers.handleSuperiorityManeuver(m)} type="button">
                    <i className="fa-solid fa-bolt"></i> {m.name} (Superiority Die)
                  </button>
                ))}
              </div>
            )}
            {/* PP103 (owner ruling 2026-12-17 — REVIVE): the miss-popup maneuver
                offer — the ruling's (b) shape (popup-inline). Renders only when
                the roll seam stamped the miss-channel offer (attack-miss face +
                known maneuver + dice remaining); the superiorityDieAdded marker
                on the converted popup IS the latch (one conversion per miss
                popup — no local state). The click commits through the handler
                lane to resolveMissManeuverStandalone; NO pipeline runs on a
                miss — the miss stays a miss unless the honest conversion
                arithmetic flips the popup, where the existing Done lane commits. */}
            {availableMissManeuvers && availableMissManeuvers.length > 0 && !superiorityDieAdded && (
              <div className="dice-roll-reroll">
                {availableMissManeuvers.map(m => (
                  <button key={m.name} className="dice-roll-reroll-btn" onClick={() => handlers.handleMissManeuver(m)} type="button">
                    <i className="fa-solid fa-bolt"></i> {m.name} (Superiority Die)
                  </button>
                ))}
              </div>
            )}
        </>
    );
}

function DamageFeatureTriggers({ props, state, handlers }) {
    const { bardicInspirationDefense, bardicInspirationDefenseDieSize, bardicInspirationOffense,
        bardicInspirationOffenseDieSize, empoweredSpell, piercerPuncture, savageAttacker } = props;
    const triggers = [
        {
            key: 'bardicDefense',
            when: () => bardicInspirationDefense && !state.bardicInspirationDefenseUsed && state.computedHit,
            render: () => (
              <div className="dice-roll-reroll">
                <button className="dice-roll-reroll-btn" onClick={handlers.handleBardicInspirationDefense} type="button">
                  <i className="fa-solid fa-music"></i> Bardic Inspiration - Defense (d{bardicInspirationDefenseDieSize})
                </button>
              </div>
            ),
        },
        {
            key: 'bardicOffense',
            when: () => bardicInspirationOffense && !state.bardicInspirationOffenseUsed && state.isDamageType,
            render: () => (
              <div className="dice-roll-reroll">
                <button className="dice-roll-reroll-btn" onClick={() => handlers.handleBardicInspirationOffense()} type="button">
                  <i className="fa-solid fa-music"></i> Bardic Inspiration - Offense (d{bardicInspirationOffenseDieSize})
                </button>
              </div>
            ),
        },
        {
            key: 'empowered',
            when: () => empoweredSpell && !state.empoweredSpellUsed && state.isDamageType,
            render: () => (
              <div className="dice-roll-reroll">
                <button className="dice-roll-reroll-btn" onClick={handlers.handleEmpoweredSpell} type="button">
                  <i className="fa-solid fa-wand-magic-sparkles"></i> Empowered Spell (1 SP)
                </button>
              </div>
            ),
        },
        {
            key: 'puncture',
            when: () => piercerPuncture && !state.punctureUsed && state.isDamageType,
            render: () => (
              <div className="dice-roll-reroll">
                <button className="dice-roll-reroll-btn" onClick={handlers.handlePuncture} type="button">
                  <i className="fa-solid fa-bolt"></i> Piercer - Puncture
                </button>
              </div>
            ),
        },
        {
            key: 'savage',
            when: () => savageAttacker && !state.savageAttackerUsed && state.isDamageType,
            render: () => (
              <div className="dice-roll-reroll">
                <button className="dice-roll-reroll-btn dice-roll-savage-btn" onClick={handlers.handleSavageAttacker} type="button">
                  {/* NB 2026-11-18 (popup-footer leading-space family, 2da7466dd
                      idiom): the damage-result-popup Savage Attacker chip rides
                      the dwell face as a bare label — a JSX text node after the
                      icon carried a leading space into textContent
                      (" Savage Attacker"), tripping raw-text locators. The
                      label is ONE expression child; the icon gap stays
                      CSS-owned (.dice-roll-savage-btn i margin-right), so the
                      raw text is byte-exact 'Savage Attacker' and the visible
                      copy/behavior are unchanged. */}
                  <i className="fa-solid fa-arrows-spin"></i>{'Savage Attacker'}
                </button>
              </div>
            ),
        },
    ];
    return (
        <>
            {triggers.map(trigger => trigger.when() ? <Fragment key={trigger.key}>{trigger.render()}</Fragment> : null)}
        </>
    );
}

function SavageAttackerResult({ savageAttackerResult, onKeep, onSavageAttackerChoice }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-arrows-spin"></i> Savage Attacker: {savageAttackerResult.original} → {savageAttackerResult.rerolled}
            {savageAttackerResult.awaitingChoice ? ` — choose which total to keep (${savageAttackerResult.originalTotal} or ${savageAttackerResult.newTotal})` : savageAttackerResult.kept === 'reroll' ? ` — Reroll kept (+${savageAttackerResult.newTotal - savageAttackerResult.originalTotal})` : ' — Original kept'}
            {savageAttackerResult.awaitingChoice && onSavageAttackerChoice && (
              <div className="dice-roll-reroll">
                <button className="dice-roll-reroll-btn" onClick={() => onKeep('original')} type="button">
                  <i className="fa-solid fa-check"></i> Keep First ({savageAttackerResult.originalTotal})
                </button>
                <button className="dice-roll-reroll-btn" onClick={() => onKeep('reroll')} type="button">
                  <i className="fa-solid fa-dice"></i> Keep Reroll ({savageAttackerResult.newTotal})
                </button>
              </div>
            )}
        </div>
    );
}

function BardicInspirationDefenseRow({ bardicInspirationDefenseResult }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-music"></i> Bardic Inspiration - Defense: 1d{bardicInspirationDefenseResult.dieSize} → {bardicInspirationDefenseResult.dieValue} → AC {bardicInspirationDefenseResult.newAc} ({bardicInspirationDefenseResult.willMiss ? 'Attack misses!' : 'Attack still hits'})
        </div>
    );
}

function EmpoweredSpellResult({ empoweredSpellResult }) {
    const diff = empoweredSpellResult.damageDifference;
    const diffSuffix = diff > 0 ? ` (+${diff})` : diff < 0 ? ` (${diff})` : '';
    const messageSuffix = diff === 0 && !empoweredSpellResult.message ? '' : empoweredSpellResult.message ? ` — ${empoweredSpellResult.message}` : '';
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-wand-magic-sparkles"></i> Empowered Spell: rerolled {empoweredSpellResult.rerollCount} dice ({empoweredSpellResult.originalDice?.join(', ')} → {empoweredSpellResult.newDice?.join(', ')}) → <strong>{empoweredSpellResult.newTotal}</strong>{diffSuffix}{messageSuffix}
        </div>
    );
}

function PunctureResultRow({ punctureResult }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-bolt"></i> Piercer - Puncture: {punctureResult.originalDice?.join(', ')} → {punctureResult.newDice?.join(', ')}
        </div>
    );
}

function RerollResultRow({ rerollResult }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-rotate"></i> Rerolled: {rerollResult.roll} + {rerollResult.total - rerollResult.roll} = <strong>{rerollResult.total}</strong>
        </div>
    );
}

function StrokeOfLuckResultRow({ strokeResult }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-star"></i> Stroke of Luck: d20 → {strokeResult.roll} + {strokeResult.total - strokeResult.roll} = <strong>{strokeResult.total}</strong>
        </div>
    );
}

function BoonOfCombatProwessRow() {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-shield-halved"></i> Boon of Combat Prowess: Miss converted to Hit
        </div>
    );
}

function BardicInspirationResultRow({ bardicInspirationResult }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-music"></i> Bardic Inspiration: 1d{bardicInspirationResult.dieSize} → {bardicInspirationResult.dieValue} + <strong>{bardicInspirationResult.total}</strong>
        </div>
    );
}

function BardicInspirationOffenseRow({ bardicInspirationOffenseResult }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-music"></i> Bardic Inspiration - Offense: 1d{bardicInspirationOffenseResult.dieSize} → +{bardicInspirationOffenseResult.dieValue} → <strong>{bardicInspirationOffenseResult.bonusTotal}</strong>
        </div>
    );
}

function DarkOnesLuckRow({ darkOnesLuckResult }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-fire"></i> Dark One's Own Luck: +{darkOnesLuckResult.dieValue} (d10) → <strong>{darkOnesLuckResult.total}</strong>
        </div>
    );
}

function SuperiorityResultRow({ superiorityResult }) {
    return (
        <div className="dice-roll-reroll-result">
            <i className="fa-solid fa-bolt"></i> {superiorityResult.maneuverName}: d{superiorityResult.dieSize} {superiorityResult.dieValue} → <strong>{superiorityResult.total}</strong> (+{superiorityResult.dieValue})
        </div>
    );
}

function FeatureResultSummary({ props, state, handlers }) {
    const sections = [
        { key: 'reroll', when: () => state.rerollUsed && state.rerollResult !== null, render: () => <RerollResultRow rerollResult={state.rerollResult} /> },
        { key: 'stroke', when: () => state.strokeUsed && state.strokeResult !== null, render: () => <StrokeOfLuckResultRow strokeResult={state.strokeResult} /> },
        { key: 'boon', when: () => state.boonUsed && props.autoRerollForAttack, render: () => <BoonOfCombatProwessRow /> },
        { key: 'bardic', when: () => state.bardicInspirationUsed && state.bardicInspirationResult !== null, render: () => <BardicInspirationResultRow bardicInspirationResult={state.bardicInspirationResult} /> },
        { key: 'bardicDefense', when: () => state.bardicInspirationDefenseUsed && state.bardicInspirationDefenseResult !== null, render: () => <BardicInspirationDefenseRow bardicInspirationDefenseResult={state.bardicInspirationDefenseResult} /> },
        { key: 'bardicOffense', when: () => state.bardicInspirationOffenseUsed && state.bardicInspirationOffenseResult !== null, render: () => <BardicInspirationOffenseRow bardicInspirationOffenseResult={state.bardicInspirationOffenseResult} /> },
        { key: 'empowered', when: () => state.empoweredSpellUsed && state.empoweredSpellResult, render: () => <EmpoweredSpellResult empoweredSpellResult={state.empoweredSpellResult} /> },
        { key: 'puncture', when: () => state.punctureUsed && state.punctureResult, render: () => <PunctureResultRow punctureResult={state.punctureResult} /> },
        { key: 'savage', when: () => state.savageAttackerUsed && state.savageAttackerResult, render: () => <SavageAttackerResult savageAttackerResult={state.savageAttackerResult} onKeep={handlers.handleSavageAttackerKeep} onSavageAttackerChoice={props.onSavageAttackerChoice} /> },
        { key: 'tactical', when: () => true, render: () => <TacticalMindAdjudicationPanel tacticalUsed={state.tacticalUsed} tacticalResult={state.tacticalResult} tacticalDeclared={state.tacticalDeclared} onDeclare={handlers.handleTacticalDeclare} /> },
        { key: 'darkOnesLuck', when: () => state.darkOnesLuckUsed && state.darkOnesLuckResult !== null, render: () => <DarkOnesLuckRow darkOnesLuckResult={state.darkOnesLuckResult} /> },
        { key: 'superiority', when: () => state.superiorityUsed && state.superiorityResult !== null, render: () => <SuperiorityResultRow superiorityResult={state.superiorityResult} /> }
    ];
    return (
        <>
            {sections.map(section => section.when() ? <Fragment key={section.key}>{section.render()}</Fragment> : null)}
        </>
    );
}

function SecondarySaveResultRow({ secondarySaveResult, saveDc }) {
    return (
        <div className={`dice-roll-secondary-save-result ${secondarySaveResult.success ? 'save-success' : 'save-failure'}`}>
            {secondarySaveResult.success ? '✓ SAVE SUCCESS' : '✗ SAVE FAILURE'} ({secondarySaveResult.total} vs DC {saveDc})
        </div>
    );
}

function SecondaryDamageTotalRow({ finalDamage, damageType, secondaryFinalDamage, secondaryDamageType }) {
    return (
        <div className="dice-roll-secondary-total">
            {finalDamage} {damageType || ''} damage + {secondaryFinalDamage} {secondaryDamageType || ''} damage = <strong>{finalDamage + secondaryFinalDamage} total damage</strong>
        </div>
    );
}

function SecondaryDamageAppliedRow({ finalDamage, secondaryFinalDamage, targetName, targetCurrentHp, targetOldHp }) {
    // Same clamp law as HitOutcomeDetails: prefer the applier's true pre-hit HP over
    // reconstructing newHp + both legs (overkill on a kill resurfaces as phantom HP).
    const preHitHp = targetOldHp ?? targetCurrentHp + finalDamage + secondaryFinalDamage;
    return (
        <div className="dice-roll-damage-applied">
            <span><strong>{finalDamage + secondaryFinalDamage}</strong> damage applied to <strong>{targetName}</strong>{targetCurrentHp !== undefined ? ` — HP: ${preHitHp} → ${targetCurrentHp}` : ''}</span>
        </div>
    );
}

function SecondaryDamageSection({ props }) {
    const { secondaryFormula, secondaryRolls, secondaryModifier, secondaryTotal, secondarySaveResult,
        saveDc, secondaryFinalDamage, finalDamage, damageType, secondaryDamageType,
        damageApplied, targetName, targetCurrentHp, targetOldHp } = props;
    if (!secondaryFormula) return null;
    const hasTotals = secondaryFinalDamage !== undefined && finalDamage !== undefined;
    return (
        <div className="dice-roll-secondary-damage">
            <div className="dice-roll-secondary-label">Secondary Damage:</div>
            <div className="dice-roll-secondary-formula">
              {secondaryFormula}: {secondaryRolls ? secondaryRolls.join(', ') : ''}{secondaryModifier !== undefined && secondaryModifier !== 0 ? ` +${secondaryModifier}` : ''} = {secondaryTotal}
            </div>
            {secondarySaveResult && <SecondarySaveResultRow secondarySaveResult={secondarySaveResult} saveDc={saveDc} />}
            {hasTotals && <SecondaryDamageTotalRow finalDamage={finalDamage} damageType={damageType} secondaryFinalDamage={secondaryFinalDamage} secondaryDamageType={secondaryDamageType} />}
            {hasTotals && damageApplied && <SecondaryDamageAppliedRow finalDamage={finalDamage} secondaryFinalDamage={secondaryFinalDamage} targetName={targetName} targetCurrentHp={targetCurrentHp} targetOldHp={targetOldHp} />}
        </div>
    );
}

function DamageTypeChoiceSection({ props }) {
    const { name, baseFormula, baseRolls, baseTotal, bonusFormula, bonusRolls, bonusTotal, types } = props;
    if (props.type !== 'damage_type_choice') return null;
    return (
        <div className="dice-roll-damage-type-choice">
            <div className="dice-roll-header">
                <i className="fa-solid fa-bolt"></i> {name}
            </div>
            <p>Choose the damage type for this hit:</p>
            <div className="damage-type-choice-body">
                <div className="dice-roll-breakdown">
                    <strong>Weapon Damage:</strong> {baseFormula}: {baseRolls?.join(', ')} = {baseTotal}
                </div>
                <div className="dice-roll-breakdown">
                    <strong>Divine Strike:</strong> {bonusFormula}: {bonusRolls?.join(', ')} = {bonusTotal}
                </div>
                <div className="damage-type-choice-options">
                    <div className="damage-type-choice-label">Choose bonus damage type:</div>
                    {types?.map((typeChoice) => (
                        <button
                            key={typeChoice}
                            className="sp-roll-btn damage-type-choice-btn"
                            onClick={() => {
                                window.dispatchEvent(new CustomEvent('damage-type-choice', { detail: { chosenType: typeChoice } }));
                            }}
                        >
                            {typeChoice}
                        </button>
                    ))}
                </div>
            </div>
            <div className="sp-actions">
                <button className="sp-dismiss-btn" onClick={() => {
                    window.dispatchEvent(new CustomEvent('damage-type-skip'));
                }}>Skip</button>
            </div>
        </div>
    );
}

function HolyAuraSaveNotice({ props }) {
    const holyAuraSaveResult = props.holyAuraSaveResult;
    if (!holyAuraSaveResult) return null;
    return (
        <div className="dice-roll-holy-aura-save">
            <i className="fa-solid fa-shield-halved"></i>
            <strong>— Holy Aura Save:</strong>
            <span className="dice-roll-save-detail">
              d20 {holyAuraSaveResult.roll} + {holyAuraSaveResult.modifier} = {holyAuraSaveResult.total} vs DC {holyAuraSaveResult.dc}
            </span>
            <span className={`dice-roll-save-result ${holyAuraSaveResult.success ? 'save-success' : 'save-failure'}`}>
              {holyAuraSaveResult.success ? 'SAVE SUCCESSFUL' : 'SAVE FAILED'}
            </span>
            {!holyAuraSaveResult.success && <span className="dice-roll-save-effect">Fiend/Undead blinded!</span>}
        </div>
    );
}

// MA-0007: GM-adjudication offer for monster conditional charge-damage clauses
// (monsters.json conditional_damage). Offered on HIT only — never on misses,
// auto-misses, or after a decision has been made.
function ChargeBonusOffer({ props, state }) {
    const offer = props.chargeBonusOffer;
    if (!offer) return null;
    if (props.chargeBonusResolved) {
        return (
            <div className="dice-roll-reroll-result">
                <i className={`fa-solid ${props.chargeBonusResolved === 'granted' ? 'fa-bolt' : 'fa-ban'}`}></i>
                {props.chargeBonusResolved === 'granted'
                    ? `Charge bonus applied (+${offer.formula} ${offer.damageType}).`
                    : 'Charge bonus declined — base damage only.'}
            </div>
        );
    }
    if (state.computedHit !== true) return null;
    return (
        <div className="dice-roll-reroll">
            <button className="dice-roll-reroll-btn" onClick={() => props.onChargeBonus?.()} type="button">
                <i className="fa-solid fa-wind"></i> {offer.label}
            </button>
            <button className="dice-roll-reroll-btn" onClick={() => props.onChargeBonusDecline?.()} type="button">
                <i className="fa-solid fa-ban"></i> No charge (base damage only)
            </button>
        </div>
    );
}

// MA-0325: GM-adjudicated two-handed damage-dice choice (monsters.json
// damage_dice_two_handed, e.g. Azer Warhammer "1d8 + 3, or 1d10 + 3 if used
// with two hands"). ALTERNATIVE primary dice (MA-0007 offer-on-result shape):
// choosing two-handed swaps the Done auto-damage formula in the modal before
// damage is applied. Offered on HIT only — never on misses or after a pick.
function TwoHandedVariantOffer({ props, state }) {
    const offer = props.twoHandedVariantOffer;
    if (!offer) return null;
    if (props.twoHandedVariantResolved) {
        return (
            <div className="dice-roll-reroll-result">
                <i className={`fa-solid ${props.twoHandedVariantResolved === 'two-handed' ? 'fa-hand-fist' : 'fa-hand'}`}></i>
                {props.twoHandedVariantResolved === 'two-handed'
                    ? `Two-Handed applied (${offer.formula} ${offer.damageType}).`
                    : `One-Handed applied (${offer.baseFormula} ${offer.damageType}).`}
            </div>
        );
    }
    if (state.computedHit !== true) return null;
    return (
        <div className="dice-roll-reroll">
            <button className="dice-roll-reroll-btn" onClick={() => props.onTwoHandedVariant?.('two-handed')} type="button">
                <i className="fa-solid fa-hand-fist"></i> Two-Handed: {offer.formula} {offer.damageType}
            </button>
            <button className="dice-roll-reroll-btn" onClick={() => props.onTwoHandedVariant?.('one-handed')} type="button">
                <i className="fa-solid fa-hand"></i> One-Handed: {offer.baseFormula} {offer.damageType}
            </button>
        </div>
    );
}

// MA-0436: GM-adjudicated melee-vs-ranged damage-dice choice (monsters.json
// damage_dice_ranged, e.g. Bugbear Javelin "2d6 + 2 in melee or 1d6 + 2 at
// range"). MA-0325 two-handed mirror: ALTERNATIVE primary dice, offered on HIT
// only; choosing ranged swaps the Done auto-damage formula in the modal before
// damage is applied. Range band (range "30/120") is a logged advisory
// (gridless-lenient) — the mode CHOICE is the enforced part.
function RangedVariantOffer({ props, state }) {
    const offer = props.rangedVariantOffer;
    if (!offer) return null;
    if (props.rangedVariantResolved) {
        return (
            <div className="dice-roll-reroll-result">
                <i className={`fa-solid ${props.rangedVariantResolved === 'ranged' ? 'fa-crosshairs' : 'fa-hand-fist'}`}></i>
                {props.rangedVariantResolved === 'ranged'
                    ? `Ranged applied (${offer.formula} ${offer.damageType}).`
                    : `Melee applied (${offer.baseFormula} ${offer.damageType}).`}
            </div>
        );
    }
    if (state.computedHit !== true) return null;
    return (
        <div className="dice-roll-reroll">
            <button className="dice-roll-reroll-btn" onClick={() => props.onRangedVariant?.('melee')} type="button">
                <i className="fa-solid fa-hand-fist"></i> Melee: {offer.baseFormula} {offer.damageType}
            </button>
            <button className="dice-roll-reroll-btn" onClick={() => props.onRangedVariant?.('ranged')} type="button">
                <i className="fa-solid fa-crosshairs"></i> Ranged: {offer.formula} {offer.damageType}
            </button>
        </div>
    );
}

// MA-0855: GM-adjudicated condition-choice rider (monsters.json hit_choice,
// e.g. Githzerai Psion Psychic Warp — "the githzerai's choice of (A) Charmed
// … or (B) Prone"). MA-0325 two-handed chooser mirror: one button per option,
// offered on HIT only, resolved-state notice once picked. Picking grants ONLY
// that condition (modal resolveHitChoiceSelection); the hit_conditions array
// auto-grant is suppressed so a hit never silently grants both (RAW-wrong).
function ChoiceOffer({ props, state }) {
    const offer = props.hitChoiceOffer;
    if (!offer) return null;
    if (props.hitChoiceResolved) {
        const chosen = props.hitChoiceResolved.charAt(0).toUpperCase() + props.hitChoiceResolved.slice(1);
        return (
            <div className="dice-roll-reroll-result">
                <i className="fa-solid fa-wand-magic-sparkles"></i>
                {`${chosen} applied (${offer.attackName} GM choice).`}
            </div>
        );
    }
    if (state.computedHit !== true) return null;
    return (
        <div className="dice-roll-reroll">
            {offer.options.map((option) => {
                const label = option.charAt(0).toUpperCase() + option.slice(1);
                return (
                    <button key={option} className="dice-roll-reroll-btn" onClick={() => props.onHitChoice?.(option)} type="button">
                        <i className="fa-solid fa-circle-half-stroke"></i> {label}
                    </button>
                );
            })}
        </div>
    );
}

// AC modifier labels for the popup "vs AC" line (MA-0341 added Parry).
// Module helper keeps DiceRollResult under the complexity ceiling.
function buildAcBuffLabels({ shieldAcBonus, shieldOfFaithAcBonus, wardingBondAcBonus, parryAcBonus, guardianProtectionAcBonus, slowAcPenalty }) {
    const labels = [];
    if (shieldOfFaithAcBonus > 0) labels.push(`+${shieldOfFaithAcBonus} Shield of Faith`);
    // #477 family idiom (AC face): computeEffectiveAc folds ANY truthy bond, so
    // a negative bond is already in the recomputed AC — the label renders the
    // signed value too instead of hiding it behind a >0 gate (zero hides: the
    // fold adds nothing).
    if (wardingBondAcBonus) labels.push(`${signFormatter.format(wardingBondAcBonus)} Warding Bond`);
    if (parryAcBonus > 0) labels.push(`+${parryAcBonus} Parry`);
    if (guardianProtectionAcBonus > 0) labels.push(`+${guardianProtectionAcBonus} Protection`);
    if (shieldAcBonus > 0) labels.push(`+${shieldAcBonus} Shield`);
    if (slowAcPenalty > 0) labels.push(`−${slowAcPenalty} Slow`);
    return labels;
}

function DiceRollResult(props) {
    const {
        bonus = 0, modifier = 0,
        targetAc,
        shieldAcBonus, shieldOfFaithAcBonus, wardingBondAcBonus, slowAcPenalty, parryAcBonus, guardianProtectionAcBonus,
        success,
        autoDamage,
        luckyRerolled, luckyRerollValue,
        isPotentCantrip,
        psiBolsteredKnack, psiBolsteredKnackDieSize,
        onStrokeOfLuck, onLuckyAdvantage, onLuckyDisadvantage,
        onPsiBolsteredKnack,
        onDone,
    } = props;

    const state = useDiceRollState(props);
    const handlers = createDiceRollHandlers(props, state);
    const {
        setMode,
        setStrokeResult, setStrokeUsed,
        setBoonUsed,
        psiKnackClicked, psiKnackResult, psiKnackConsumed, setPsiKnackResult, setPsiKnackClicked, setPsiKnackConsumed,
        effectiveAc,
        finalTotal, displayTotal, finalRoll, strokeKeepsRolledFace, homingStrikesApplied, precisionDieAdded,
    } = state;

    // PP103: the hit/miss line totals the converted face at the FOLDED total
    // (the Homing Strikes leg above — the recomputed verdict must agree with
    // the total shown against AC).
    const hitMissTotal = (homingStrikesApplied || precisionDieAdded > 0) ? finalTotal : displayTotal;
    const acBuffLabels = buildAcBuffLabels({ shieldAcBonus, shieldOfFaithAcBonus, wardingBondAcBonus, parryAcBonus, guardianProtectionAcBonus, slowAcPenalty });
    const acDisplay = `${effectiveAc ?? targetAc ?? '—'}${acBuffLabels.length ? ` (${acBuffLabels.join(', ')})` : ''}`;

    // B6-8 (owner ruling 2026-12-20 — the #791/Q12 template): NO client-side
    // die face — the canonical executor (CharSheet.handlers.
    // handlePsiBolsteredKnack) rolls the Psionic Energy die through the
    // canonical psionic_energy_die lane and RETURNS the honest roll (die size
    // + face + total); the result row lands from it (one arithmetic source:
    // the retroactive popup total IS the logged total). A falsy result is the
    // executor's refusal (its popup carries the fact): nothing expended, the
    // offer stays. Never reintroduce a Math.random face here. Stage 2
    // (Succeeded / Still Failed) carries the executor's own values back for
    // the spend + log.
    const handlePsiKnackClick = async () => {
        if (!onPsiBolsteredKnack) return;
        try {
            const result = await onPsiBolsteredKnack({});
            if (!result) return;
            setPsiKnackResult({ dieValue: result.dieValue, dieSize: result.dieSize, newTotal: result.newTotal });
            setPsiKnackClicked(true);
        } catch (e) {
            console.error('[DiceRollResult] Psi-Bolstered Knack failed:', e);
        }
    };

    const handlePsiKnackSucceeded = () => {
        setPsiKnackConsumed(true);
        if (onPsiBolsteredKnack) onPsiBolsteredKnack({ dieValue: psiKnackResult.dieValue, dieSize: psiKnackResult.dieSize, success: true });
    };

    const handlePsiKnackFailed = () => {
        setPsiKnackConsumed(true);
        if (onPsiBolsteredKnack) onPsiBolsteredKnack({ dieValue: psiKnackResult.dieValue, dieSize: psiKnackResult.dieSize, success: false });
    };

    const handleStrokeOfLuckClick = () => {
        // #24 follow-on: stamp the edition-true face — the 5e attack conversion
        // keeps the rolled face ("turn the miss into a hit"); the 2024 all-D20-
        // Test and 5e ability-check clauses turn it into a 20 ("treat the d20
        // roll as a 20"). The face span, result row, and total all read this record.
        const face = strokeKeepsRolledFace ? finalRoll : 20;
        setStrokeResult({ roll: face, total: face + bonus + modifier });
        setStrokeUsed(true);
        if (onStrokeOfLuck) onStrokeOfLuck('strokeOfLuck');
    };

    const handleBoonOfCombatProwessClick = () => {
        setBoonUsed(true);
        if (onStrokeOfLuck) onStrokeOfLuck('boonOfCombatProwess');
    };

    const handleLuckyAdvantage = () => {
        setMode('advantage');
        if (onLuckyAdvantage) onLuckyAdvantage();
    };

    const handleLuckyDisadvantage = () => {
        setMode('disadvantage');
        if (onLuckyDisadvantage) onLuckyDisadvantage();
    };

    const triggerHandlers = {
        ...handlers,
        handleStrokeOfLuck: handleStrokeOfLuckClick,
        handleBoonOfCombatProwess: handleBoonOfCombatProwessClick,
        handleLuckyAdvantage,
        handleLuckyDisadvantage,
    };

    return (
        <div className="dice-roll-result">
            <RollHeader props={props} state={state} />
            <RollSummary props={props} state={state} />

            <ExtraAttackSwingNotice props={props} />
            <AwayNotice props={props} />
            <DirectRollNotice props={props} />
            <FloorNotices props={props} state={state} />
            <RollAdjustmentNotices props={props} state={state} />

            <RollModeToggles props={props} state={state} />

            <CritNotices props={props} state={state} />
            <HitMissLine props={props} state={state} acDisplay={acDisplay} hitMissTotal={hitMissTotal} />
            <AttackWhyNotes props={props} state={state} />
            <AttackOutcomeNotices props={props} state={state} acDisplay={acDisplay} />

            <SaveRollNotices props={props} state={state} />

            <HitOutcomeDetails props={props} state={state} />

            <HealOutcomeNotice props={props} state={state} />

            {isPotentCantrip && (
              <div className="dice-roll-potent-cantrip">
                <i className="fa-solid fa-wand-magic-sparkles"></i> Potent Cantrip: half damage on miss
              </div>
            )}

            {luckyRerolled && (
              <div className="dice-roll-reroll-result">
                <i className="fa-solid fa-star"></i> Lucky (Halfling): rerolled natural 1 → {luckyRerollValue}
              </div>
            )}

            <FeatureTriggerButtons props={props} state={state} handlers={triggerHandlers} />

            <PsiBolsteredKnackPanel
                psiBolsteredKnack={psiBolsteredKnack}
                psiBolsteredKnackDieSize={psiBolsteredKnackDieSize}
                success={success}
                rollType={props.rollType}
                psiKnackClicked={psiKnackClicked}
                psiKnackConsumed={psiKnackConsumed}
                psiKnackResult={psiKnackResult}
                onKnackClick={handlePsiKnackClick}
                onSucceeded={handlePsiKnackSucceeded}
                onFailed={handlePsiKnackFailed}
            />

            <DamageFeatureTriggers props={props} state={state} handlers={handlers} />

            <ChargeBonusOffer props={props} state={state} />

            <TwoHandedVariantOffer props={props} state={state} />

            <RangedVariantOffer props={props} state={state} />

            <ChoiceOffer props={props} state={state} />

            <FeatureResultSummary props={props} state={state} handlers={handlers} />

            <SecondaryDamageSection props={props} />

            <DamageTypeChoiceSection props={props} />

            {autoDamage && state.computedHit && (
              <div className="dice-roll-reroll">
                <AutoDamageActionButton autoDamage={autoDamage} computedHit={state.computedHit} onDone={onDone} />
              </div>
            )}

            <HolyAuraSaveNotice props={props} />

            {/* Staged (Done-gated) hits are NOT backdrop-dismissable — the
                overlay has no click handler — so the dismiss hint would lie
                there; Done or the popup's Cancel attack row are the exits. */}
            {!(autoDamage && state.computedHit) && (
              <div className="dice-roll-hint">click to dismiss</div>
            )}
        </div>
    );
}

export default DiceRollResult;
