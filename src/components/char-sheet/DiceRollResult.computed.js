import { useState } from 'react';

const DAMAGE_ROLL_TYPES = new Set(['damage', 'save-damage', 'aoe-damage', 'overchannel-damage', 'graze-damage']);
const CHECK_ROLL_TYPES = new Set(['check', 'skill']);

function computeIsDamageType(type, rollType) {
    return DAMAGE_ROLL_TYPES.has(type) || DAMAGE_ROLL_TYPES.has(rollType);
}

// #763 follow-on (2, owner ruling 2026-12-19 Q3): EXPORTED — the Precision
// Attack conversion lane (useAttackDamageResolution.js resolvePopupDiceOrigins)
// must adjudicate on the SAME mode-selected d20 face this popup displays and
// recomputes (advantage → higher, disadvantage → lower, normal → first), not
// rolls[0]: under advantage/disadvantage the producer stamps BOTH raw dice
// (buildPopupData — rolls: [r1, r2]) and rolls[0] can be the discarded one,
// so the conversion's ledger arithmetic could diverge from the popup's verdict.
export function computeFinalRoll(mode, safeRolls) {
    const r1 = safeRolls[0] || 0;
    const r2 = safeRolls[1] || 0;
    if (mode === 'advantage') return Math.max(r1, r2);
    if (mode === 'disadvantage') return Math.min(r1, r2);
    return r1;
}

// #24 (adjudication 2026-12-27 — completing bug-stroke-of-luck-natural-20-
// no-crit-damage): the 5e Stroke of Luck attack conversion is "turn the miss
// into a hit" — the d20 FACE does NOT become a 20 (the computeConvertedNat20
// ledger's 5e intent: no face-20 → never crits), so a 5e attack conversion
// keeps the rolled face and the "Natural 20!" notice never fires. The 2024
// wording ("turn the roll into a 20") and the 5e ability-check clause ("treat
// the d20 roll as a 20") DO turn the face into a 20 — the same ruleset split
// computeConvertedNat20 gates the crit channel on, complemented.
// #24 follow-on: the split is computed ONCE here and read by the display
// helpers, the click stamp (DiceRollResult handleStrokeOfLuckClick), and the
// conversion verdict below — never re-derived at a call site.
function computeStrokeKeepsRolledFace({ rollType, playerStats }) {
    return rollType === 'attack' && playerStats?.rules === '5e';
}

function computeDisplayRoll({ luckyRerolled, luckyRerollValue, strokeResult, rerollResult, bardicInspirationResult, finalRoll, strokeKeepsRolledFace }) {
    if (luckyRerolled) return luckyRerollValue;
    if (strokeResult !== null) return strokeKeepsRolledFace ? finalRoll : 20;
    if (rerollResult !== null) return rerollResult.roll;
    if (bardicInspirationResult !== null) return bardicInspirationResult.d20Roll;
    return finalRoll;
}

// #24 follow-on: the stroke total reads the DISPLAYED face (displayRoll is
// computeDisplayRoll's output — the rolled face for a 5e attack, 20 for the
// 2024 all-D20-Test and 5e ability-check clauses), so the total can never
// claim a natural 20 the face doesn't show. The pre-fix hardcoded
// 20 + bonus + modifier was the deferred book-false surface.
function computeDisplayTotal({ luckyRerolled, luckyRerollValue, bonus, modifier, strokeResult, rerollResult, bardicInspirationResult, originalTotal, displayRoll }) {
    if (luckyRerolled) return luckyRerollValue + bonus + modifier;
    if (strokeResult !== null) return displayRoll + bonus + modifier;
    if (rerollResult !== null) return rerollResult.total;
    if (bardicInspirationResult !== null) return bardicInspirationResult.total;
    return originalTotal;
}

function computeBaseTotal({ starryDragonFloorTotal, d20Floor10Total, reliableTalentTotal, wisCheckApplies, wisDisplayTotal, finalDisplayTotal }) {
    if (starryDragonFloorTotal !== null) return starryDragonFloorTotal;
    if (d20Floor10Total !== null) return d20Floor10Total;
    if (reliableTalentTotal !== null) return reliableTalentTotal;
    if (wisCheckApplies) return wisDisplayTotal;
    return finalDisplayTotal;
}

function computeEffectiveAc(props) {
    if (props.effectiveAc !== undefined) return props.effectiveAc;
    if (props.targetAc === undefined) return undefined;
    return props.targetAc + (props.coverAcBonus || 0) + (props.defensiveDuelistBonus || 0) + (props.baitAndSwitchBonus || 0)
        + (props.shieldAcBonus || 0) + (props.shieldOfFaithAcBonus || 0) + (props.wardingBondAcBonus || 0) - (props.slowAcPenalty || 0);
}

function computeHomingStrikesApplied(rollType, homingStrikesBonus, isAutoMiss) {
    return rollType === 'attack' && Number(homingStrikesBonus) > 0 && !isAutoMiss;
}

// PP103 (owner ruling 2026-12-17 — REVIVE): the Precision Attack conversion
// die — superiorityDieAdded is stamped by handlePrecisionAttackMiss on the
// converted popup ONLY (the popup marker IS the offer latch: one conversion
// per miss popup). Fold gate: an attack face with a positive die. No isAutoMiss
// leg (the Homing Strikes fold carries one): the offer seam excludes the
// auto-miss face, so superiorityDieAdded is never stamped there — and the
// recompute's own auto-miss law (computeComputedHit's first line) governs the
// verdict regardless.
function computePrecisionDieAdded(rollType, superiorityDieAdded) {
    if (rollType !== 'attack') return 0;
    const die = Number(superiorityDieAdded);
    return Number.isFinite(die) && die > 0 ? die : 0;
}

function computeComputedHit({ isAutoMiss, targetName, hit, effectiveAc, finalTotal, missToHitApplied }) {
    if (isAutoMiss) return false;
    // FT-007: Boon of Combat Prowess / Stroke-of-Luck conversions are
    // authoritative hits even though the original total stays below AC — do
    // not let the recompute below undo the conversion (CLA-320 mirror).
    if (missToHitApplied) return true;
    if (targetName && hit !== undefined && effectiveAc !== undefined) return finalTotal >= effectiveAc;
    return hit;
}

// bug-stroke-of-luck-natural-20-no-crit-damage: the 2024 Stroke of Luck
// wording ("turn the roll into a 20") makes the d20 FACE a 20 — on an attack
// roll that is a natural 20 = critical hit (the 2024 crit rule keys on the
// face). Gate: stroke actually pressed (strokeResult), attack face, 2024
// host. The 5e twin's canonical wording is "turn the miss into a hit" (no
// face-20 → never crits), check/save conversions never hit the attack gate,
// and the Boon of Combat Prowess twin ("you can hit instead") never sets
// strokeResult — all three stay byte-unchanged.
function computeConvertedNat20({ strokeResult, rollType, playerStats }) {
    return strokeResult !== null && rollType === 'attack' && playerStats?.rules === '2024';
}

// bug-boon-nat1-conversion-keeps-critical-miss-banner: a miss→hit
// conversion (the FT-007 channels — host AttackResultPopup's
// `missToHitApplied` prop, a standalone Boon-offer click's `boonUsed` state,
// or — #24 follow-on — a standalone 5e attack Stroke click) removes the
// miss, so the natural-1 fumble notice must not survive on the converted
// face beside "✓ HIT" (mirror of the e923a05ef convertedNat20 suppression
// that replaced the "Natural 20!" face). An unconverted natural-1 miss keeps
// its "Critical Miss!" banner byte-unchanged. The 5e attack leg is the
// authoritative "turn the miss into a hit" on the honest rolled-face total
// (the pre-fix popup only "hit" because the dishonest 20+ total cleared it);
// the 2024 attack face-20 verdict lane is byte-unchanged.
function computeMissToHitConversion({ missToHitApplied, boonUsed, strokeUsed, strokeKeepsRolledFace }) {
    return missToHitApplied || boonUsed || (strokeUsed && strokeKeepsRolledFace);
}

function computeD20TestFailed({ waitingForPlayerSave, computedHit, isAutoMiss, saveResult, success }) {
    if (waitingForPlayerSave) return false;
    if (computedHit !== undefined) return !computedHit && !isAutoMiss;
    if (saveResult && saveResult.success !== undefined) return saveResult.success !== true;
    return success !== true;
}

function computeStrReplace({ strSaveReplace, strCheckReplace, rollType, displayTotal, strScore }) {
    const appliesReplace = (strSaveReplace && rollType === 'save') || (strCheckReplace && CHECK_ROLL_TYPES.has(rollType));
    const strReplaceApplied = appliesReplace && displayTotal < (strScore || 10);
    const finalDisplayTotal = strReplaceApplied ? strScore : displayTotal;
    return { appliesReplace, strReplaceApplied, finalDisplayTotal };
}

function computeWisTotals({ wisCheckReplace, wisCheckMinBonus, bonus, modifier, rollType, finalRoll, displayTotal }) {
    const wisBonus = wisCheckReplace ? (wisCheckMinBonus || 1) : bonus;
    const wisCheckApplies = wisCheckReplace && CHECK_ROLL_TYPES.has(rollType);
    const wisDisplayTotal = wisCheckApplies ? finalRoll + wisBonus + modifier : displayTotal;
    return { wisBonus, wisCheckApplies, wisDisplayTotal };
}

function computeFloorTotals({ reliableTalent, d20Floor10, starryDragonFloor, displayRoll, bonus, modifier, rollType }) {
    const reliableTalentTotal = reliableTalent && CHECK_ROLL_TYPES.has(rollType) && displayRoll <= 9 ? 10 + bonus + modifier : null;
    const d20Floor10Total = d20Floor10 && displayRoll <= 9 ? 10 + bonus + modifier : null;
    const starryDragonFloorTotal = starryDragonFloor && displayRoll <= 9 ? 10 + bonus + modifier : null;
    return { reliableTalentTotal, d20Floor10Total, starryDragonFloorTotal };
}

export function useDiceRollState(props) {
    const {
        rolls, rollType, bonus = 0, modifier = 0, total = 0,
        hit, isAutoMiss,
        reliableTalent, d20Floor10, starryDragonFloor, strSaveReplace, strCheckReplace, strScore,
        wisCheckReplace, wisCheckMinBonus, luckyRerolled, luckyRerollValue,
        targetName, homingStrikesBonus, missToHitApplied,
    } = props;

    const {
        isCrit, isAutoCrit, type, forcedMode, isNatural1,
    } = props;

    const [mode, setMode] = useState(forcedMode || 'normal');
    const [rerollUsed, setRerollUsed] = useState(false);
    const [rerollResult, setRerollResult] = useState(null);
    const [tacticalUsed, setTacticalUsed] = useState(false);
    const [tacticalResult, setTacticalResult] = useState(null);
    const [tacticalDeclared, setTacticalDeclared] = useState(null);
    const [strokeUsed, setStrokeUsed] = useState(false);
    const [strokeResult, setStrokeResult] = useState(null);
    const [bardicInspirationUsed, setBardicInspirationUsed] = useState(false);
    const [bardicInspirationResult, setBardicInspirationResult] = useState(null);
    const [bardicInspirationDefenseUsed, setBardicInspirationDefenseUsed] = useState(false);
    const [bardicInspirationDefenseResult, setBardicInspirationDefenseResult] = useState(null);
    const [bardicInspirationOffenseUsed, setBardicInspirationOffenseUsed] = useState(false);
    const [bardicInspirationOffenseResult, setBardicInspirationOffenseResult] = useState(null);
    const [superiorityUsed, setSuperiorityUsed] = useState(false);
    const [superiorityResult, setSuperiorityResult] = useState(null);
    const [psiKnackClicked, setPsiKnackClicked] = useState(false);
    const [psiKnackResult, setPsiKnackResult] = useState(null);
    const [psiKnackConsumed, setPsiKnackConsumed] = useState(false);
    const [empoweredSpellUsed, setEmpoweredSpellUsed] = useState(false);
    const [empoweredSpellResult, setEmpoweredSpellResult] = useState(null);
    const [darkOnesLuckUsed, setDarkOnesLuckUsed] = useState(false);
    const [darkOnesLuckResult, setDarkOnesLuckResult] = useState(null);
    const [boonUsed, setBoonUsed] = useState(false);
    const [punctureUsed, setPunctureUsed] = useState(false);
    const [punctureResult, setPunctureResult] = useState(null);
    const [savageAttackerUsed, setSavageAttackerUsed] = useState(false);
    const [savageAttackerResult, setSavageAttackerResult] = useState(null);

    const isD20 = type === 'd20';
    const isDamageType = computeIsDamageType(type, rollType);
    const isHealType = type === 'heal';
    const isCritDamage = isDamageType && (isCrit || isAutoCrit);

    const safeRolls = Array.isArray(rolls) ? rolls : [];
    const finalRoll = isD20 ? computeFinalRoll(mode, safeRolls) : safeRolls.reduce((sum, r) => sum + r, 0);

    const originalTotal = (isDamageType || isHealType) ? total : (finalRoll + bonus + modifier);
    const strokeKeepsRolledFace = computeStrokeKeepsRolledFace({ rollType, playerStats: props.playerStats });
    const displayRoll = computeDisplayRoll({ luckyRerolled, luckyRerollValue, strokeResult, rerollResult, bardicInspirationResult, finalRoll, strokeKeepsRolledFace });
    const displayTotal = computeDisplayTotal({ luckyRerolled, luckyRerollValue, bonus, modifier, strokeResult, rerollResult, bardicInspirationResult, originalTotal, displayRoll });
    const { appliesReplace, strReplaceApplied, finalDisplayTotal } = computeStrReplace({ strSaveReplace, strCheckReplace, rollType, displayTotal, strScore });
    const { wisBonus, wisCheckApplies, wisDisplayTotal } = computeWisTotals({ wisCheckReplace, wisCheckMinBonus, bonus, modifier, rollType, finalRoll, displayTotal });
    const { reliableTalentTotal, d20Floor10Total, starryDragonFloorTotal } = computeFloorTotals({ reliableTalent, d20Floor10, starryDragonFloor, displayRoll, bonus, modifier, rollType });
    const baseTotal = computeBaseTotal({ starryDragonFloorTotal, d20Floor10Total, reliableTalentTotal, wisCheckApplies, rollType, wisDisplayTotal, finalDisplayTotal });
    // CLA-320: Homing Strikes (Soul Blades) — the authoritative resolver has
    // already folded the psionic die into the attack; mirror it here so the
    // popup's recomputed hit agrees with the flipped hit and "Done" appears.
    const homingStrikesApplied = computeHomingStrikesApplied(rollType, homingStrikesBonus, isAutoMiss);
    // PP103: the Precision Attack conversion die rides the recomputed attack
    // total — the CLA-320 Homing Strikes mirror above: the popup's recomputed
    // verdict + Done gate follow the honest arithmetic (original + die vs AC)
    // instead of the pre-conversion face.
    const precisionDieAdded = computePrecisionDieAdded(rollType, props.superiorityDieAdded);
    const finalTotal = baseTotal + (homingStrikesApplied ? Number(homingStrikesBonus) : 0) + precisionDieAdded;
    const missToHitConversion = computeMissToHitConversion({ missToHitApplied, boonUsed, strokeUsed, strokeKeepsRolledFace });
    const showFumble = isNatural1 && rollType === 'attack' && !missToHitConversion;

    // SP-105: trust the resolver's authoritative effectiveAc when forwarded
    // (covers Shield of Faith, Shield, cover, reactions); otherwise recompute
    // from the forwarded per-bonus fields so computedHit agrees with hit.
    const effectiveAc = computeEffectiveAc(props);
    // FT-007: boonUsed (standalone offer click) or missToHitApplied (host
    // AttackResultPopup conversion) both authoritatively flip a miss to a hit.
    const computedHit = computeComputedHit({ isAutoMiss, targetName, hit, effectiveAc, finalTotal, missToHitApplied: missToHitConversion });

    const isSaveDamageType = type === 'save-damage';

    // CLA-339: Stroke of Luck triggers only on a FAILED D20 Test. Mirrors the
    // verified failure-only offer gates (Boon of Combat Prowess: !hit &&
    // !isAutoMiss; Psi-Bolstered Knack: success !== true). When no outcome
    // flag is known (adjudicated check), the offer stands.
    const { saveResult, success, waitingForPlayerSave } = props;
    const d20TestFailed = computeD20TestFailed({ waitingForPlayerSave, computedHit, isAutoMiss, saveResult, success });

    const convertedNat20 = computeConvertedNat20({ strokeResult, rollType, playerStats: props.playerStats });

    return {
        mode, setMode,
        rerollUsed, setRerollUsed, rerollResult, setRerollResult,
        tacticalUsed, setTacticalUsed, tacticalResult, setTacticalResult,
        tacticalDeclared, setTacticalDeclared,
        strokeUsed, setStrokeUsed, strokeResult, setStrokeResult,
        bardicInspirationUsed, setBardicInspirationUsed, bardicInspirationResult, setBardicInspirationResult,
        bardicInspirationDefenseUsed, setBardicInspirationDefenseUsed, bardicInspirationDefenseResult, setBardicInspirationDefenseResult,
        bardicInspirationOffenseUsed, setBardicInspirationOffenseUsed, bardicInspirationOffenseResult, setBardicInspirationOffenseResult,
        superiorityUsed, setSuperiorityUsed, superiorityResult, setSuperiorityResult,
        psiKnackClicked, setPsiKnackClicked, psiKnackResult, setPsiKnackResult, psiKnackConsumed, setPsiKnackConsumed,
        empoweredSpellUsed, setEmpoweredSpellUsed, empoweredSpellResult, setEmpoweredSpellResult,
        darkOnesLuckUsed, setDarkOnesLuckUsed, darkOnesLuckResult, setDarkOnesLuckResult,
        boonUsed, setBoonUsed,
        punctureUsed, setPunctureUsed, punctureResult, setPunctureResult,
        savageAttackerUsed, setSavageAttackerUsed, savageAttackerResult, setSavageAttackerResult,
        isD20, isDamageType, isHealType, isCritDamage, isSaveDamageType,
        safeRolls, finalRoll, originalTotal, displayRoll, displayTotal,
        appliesReplace, strReplaceApplied, finalDisplayTotal, wisBonus, wisDisplayTotal,
        reliableTalentTotal, d20Floor10Total, starryDragonFloorTotal, finalTotal, showFumble,
        effectiveAc, computedHit, isNatural1, homingStrikesApplied, precisionDieAdded, d20TestFailed, convertedNat20,
        strokeKeepsRolledFace,
    };
}
