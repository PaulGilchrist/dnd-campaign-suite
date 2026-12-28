export function createDiceRollHandlers(props, state) {
    const {
        bonus = 0, modifier = 0, total, rolls, formula, targetName, damageType,
        bardicInspirationDie, bardicInspirationOffenseDieSize, autoDamage,
        bardicInspirationDefenseDieSize, spellName, onReroll, onTacticalMind, onDarkOnesLuck,
        onBardicInspiration, onBardicInspirationDefense, onBardicInspirationOffense,
        onEmpoweredSpell, onPuncture, onSavageAttacker, onSavageAttackerChoice, onSuperiorityManeuver,
        onMissManeuver,
    } = props;

    const {
        setRerollResult, setRerollUsed,
        setTacticalResult, setTacticalUsed, tacticalResult,
        tacticalDeclared, setTacticalDeclared,
        setBardicInspirationResult, setBardicInspirationUsed,
        setBardicInspirationDefenseResult, setBardicInspirationDefenseUsed,
        setBardicInspirationOffenseResult, setBardicInspirationOffenseUsed,
        setSuperiorityResult, setSuperiorityUsed,
        setEmpoweredSpellResult, setEmpoweredSpellUsed,
        setDarkOnesLuckResult, setDarkOnesLuckUsed,
        setPunctureResult, setPunctureUsed,
        setSavageAttackerResult, setSavageAttackerUsed,
        savageAttackerResult,
        finalRoll,
    } = state;

    // #12/#13 parity (the #814/:1124 template — the handleDarkOnesLuck twin
    // below): the engine (CharSheet.handlers.handleReroll, the W13=A loud-
    // refusal contract) owns the spend axis — at zero Indomitable uses /
    // Focus Points it REFUSES loudly and RETURNS an infoPopup payload (zero
    // spends, refusal logged). Consume that honesty instead of painting a
    // reroll face on a refusal: roll the d20, dispatch it, and land the result
    // row + used-latch ONLY when the engine did not refuse (it returns nothing
    // on the spend path). The pre-fix shape set the row BEFORE the dispatch and
    // ignored the return, so a refused click still DISPLAYED the reroll face
    // though nothing was spent. The offer itself is gated on the leg's
    // remaining pool in DiceRollResult.jsx (TRIGGER_BUTTON_SPECS) — the loud
    // refusal stays the backstop for stale popups.
    const handleReroll = async () => {
        const newRoll = Math.floor(Math.random() * 20) + 1;
        const rerollBonus = props.autoRerollBonus || 0;
        const rerollInfo = { roll: newRoll, total: newRoll + bonus + rerollBonus };
        const refusal = onReroll ? await onReroll(rerollInfo) : undefined;
        if (refusal) return;
        setRerollResult(rerollInfo);
        setRerollUsed(true);
    };

    // CLA-352: roll the d10 when the offer is taken, but defer the
    // Second Wind spend until the GM adjudicates the boosted total
    // (mirrors the verified Psi-Bolstered Knack spend-only-if-succeeds
    // model — the sheet check payload carries no DC).
    const handleTacticalMind = () => {
        const dieResult = Math.floor(Math.random() * 10) + 1;
        const newTotal = (Number(finalRoll) || 0) + (Number(bonus) || 0) + (Number(modifier) || 0) + dieResult;
        setTacticalResult({ bonus: dieResult, total: newTotal });
        setTacticalUsed(true);
    };

    // B6-6 (owner ruling 2026-12-20 — the #828 DRL template): the executor
    // (CharSheet.handlers.handleTacticalMind, the CLA-352 contract) owns the
    // uses axis — at zero Second Wind uses it REFUSES loudly ('No Second Wind
    // uses remaining.', refusal logged, zero spends). Consume that honesty on
    // the declare lane: the pre-fix shape set the declared face BEFORE the
    // await and dropped the return value, so a refused declare still DISPLAYED
    // 'use expended' though nothing was spent. Dispatch first, land the
    // declared face only when the executor did not refuse (it returns nothing
    // on the accept path). The offer itself is gated on remaining uses in
    // DiceRollResult.jsx (FeatureTriggerButtons) — the loud refusal stays the
    // backstop for stale popups.
    const handleTacticalDeclare = async (success) => {
        if (!tacticalResult || tacticalDeclared !== null) return;
        const refusal = onTacticalMind ? await onTacticalMind({ dieValue: tacticalResult.bonus, success: success === true }) : undefined;
        if (refusal) return;
        setTacticalDeclared(success === true);
    };

    // :1124 DRL roll-popup follow-on (owner ruling 2026-12-19): the executor
    // (CharSheet.handlers.handleDarkOnesLuck, the #814 contract) owns the uses
    // axis — at zero uses it REFUSES loudly and RETURNS an infoPopup payload
    // (zero spends, refusal logged). Consume that honesty instead of painting a
    // success face on a refusal: roll the d10, dispatch it, and land the result
    // row + used-latch ONLY when the executor did not refuse (it returns nothing
    // on the spend path). The pre-fix shape set the row BEFORE the await and
    // dropped the return value, so a refused click still DISPLAYED the d10
    // boost as applied though no use was spent. The offer itself is gated on
    // remaining uses in DiceRollResult.jsx (FeatureTriggerButtons) — the loud
    // refusal stays the backstop for stale popups.
    const handleDarkOnesLuck = async () => {
        const dieValue = Math.floor(Math.random() * 10) + 1;
        const refusal = onDarkOnesLuck ? await onDarkOnesLuck(dieValue) : undefined;
        if (refusal) return;
        const currentTotal = finalRoll + bonus + modifier;
        setDarkOnesLuckResult({ dieValue, total: currentTotal + dieValue });
        setDarkOnesLuckUsed(true);
    };

    // No-fallback law (B5-13, owner ruling): the live stamp is a numeric
    // die-size string ('6'/'8'/'10'/'12' via bardicInspirationHandler's
    // String(dieSize) — #815 proved the fallback unreachable in-app), but a
    // silent `|| 6` would fabricate a d6 for a d12 bard on a corrupt stamp,
    // and removing it to nothing would roll NaN. A d6 default is not
    // rule-defined. Validate first: a valid die is used as-is; a
    // corrupt/missing/non-positive die is a loud refusal — no roll, no
    // writes, no dispatch (the lane's refusal idiom, mirror: the BI Defense
    // targetAc guard below).
    const handleBardicInspiration = async () => {
        const dieSize = Number(bardicInspirationDie);
        // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
        // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
        if (!Number.isInteger(dieSize) || dieSize <= 0) {
            console.error('[BI] bardicInspirationDie is missing or corrupt — refusing to fabricate a die:', bardicInspirationDie);
            return;
        }
        const dieValue = Math.floor(Math.random() * dieSize) + 1;
        const newTotal = finalRoll + bonus + modifier + dieValue;
        setBardicInspirationResult({ d20Roll: finalRoll, dieValue, dieSize, total: newTotal });
        setBardicInspirationUsed(true);
        if (onBardicInspiration) await onBardicInspiration(dieValue, dieSize);
    };

    const handleBardicInspirationDefense = async () => {
        // No-fallback doctrine (PP39): boosting an UNKNOWN AC must never
        // fabricate a base of 0 — refuse inertly, the lane's missing-data
        // refusal idiom (mirror: the parent's targetName guard). No die
        // rolled, no state, no verdict, no dispatch. A LEGAL targetAc:0 is
        // not nullish and still computes exactly as before (0 + die).
        if (props.targetAc == null) {
            console.error('[BI Defense] targetAc is nullish — refusing to fabricate a base AC of 0.');
            return;
        }
        // No-fallback law (B5-13 family): a silent `|| 6` would fabricate a d6
        // for a d10/d12 channel. Validate first (same idiom as the BI lane
        // above): a valid die is used as-is; a corrupt/missing/non-positive
        // die is a loud refusal — no roll, no writes, no dispatch.
        const dieSize = Number(bardicInspirationDefenseDieSize);
        // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
        // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
        if (!Number.isInteger(dieSize) || dieSize <= 0) {
            console.error('[BI Defense] bardicInspirationDefenseDieSize is missing or corrupt — refusing to fabricate a die:', bardicInspirationDefenseDieSize);
            return;
        }
        const dieValue = Math.floor(Math.random() * dieSize) + 1;
        const newAc = props.targetAc + dieValue;
        const attackTotal = state.finalTotal;
        const willMiss = attackTotal < newAc;
        setBardicInspirationDefenseResult({ dieValue, dieSize, newAc, willMiss, attackTotal });
        setBardicInspirationDefenseUsed(true);
        if (onBardicInspirationDefense) {
            await onBardicInspirationDefense(dieValue, dieSize, newAc, willMiss);
        } else {
            console.error('[BI Defense] onBardicInspirationDefense is falsy!');
        }
    };

    const handleBardicInspirationOffense = async () => {
        // No-fallback law (B5-13 family): the die resolves from a CHAIN — the
        // direct prop first, then the autoDamage stamp; take the FIRST finite
        // positive die in the chain. A silent `|| 6` tail would fabricate a d6
        // for a d10/d12 channel (fabricated damage); removing it to nothing
        // would roll NaN. Validate: an empty chain is a loud refusal — no
        // roll, no writes, no dispatch.
        // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
        // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
        const dieSize = [bardicInspirationOffenseDieSize, autoDamage?.bardicInspirationOffenseDieSize]
            .map(Number)
            .find((n) => Number.isInteger(n) && n > 0);
        if (dieSize === undefined) {
            console.error('[BI Offense] bardicInspirationOffenseDieSize chain is missing or corrupt — refusing to fabricate a die:', {
                bardicInspirationOffenseDieSize,
                autoDamageDieSize: autoDamage?.bardicInspirationOffenseDieSize,
            });
            return;
        }
        const dieValue = Math.floor(Math.random() * dieSize) + 1;
        const newTotal = total + dieValue;
        setBardicInspirationOffenseResult({ dieValue, dieSize, bonusTotal: newTotal });
        setBardicInspirationOffenseUsed(true);
        if (onBardicInspirationOffense) await onBardicInspirationOffense(dieValue, dieSize);
    };

    const handleEmpoweredSpell = async () => {
        if (onEmpoweredSpell) {
            const lastEvent = {
                damageFormula: formula,
                rolls: rolls,
                rawDamage: total,
                targetName: targetName,
                spellName: spellName || '',
                damageTypes: damageType ? [damageType] : [],
            };
            const result = await onEmpoweredSpell(lastEvent);
            setEmpoweredSpellResult(result);
            setEmpoweredSpellUsed(true);
        }
    };

    const handlePuncture = async () => {
        if (!rolls || rolls.length === 0 || !onPuncture) return;

        const sortedWithIndex = rolls
            .map((r, i) => ({ value: r, index: i }))
            .sort((a, b) => a.value - b.value);
        const lowestIndex = sortedWithIndex[0].index;
        const originalRolls = [...rolls];

        const diceSizes = [];
        if (formula) {
            for (const diceMatch of formula.matchAll(/(\d+)d(\d+)/gi)) {
                const count = parseInt(diceMatch[1], 10);
                const size = parseInt(diceMatch[2], 10);
                if (size > 0) {
                    for (let i = 0; i < count; i++) diceSizes.push(size);
                }
            }
        }
        // No-fallback law (B5-13 family): the die resolves from a CHAIN — the
        // lowest-roll's die term first, then the formula's first die term;
        // take the FIRST finite positive die in the chain (mirror: the BI
        // Offense chain guard above). A silent `|| 6` tail would fabricate a
        // d6 for a Piercer's d8/d10/d12 weapon whenever the formula yields no
        // usable dice term at all (empty/missing/corrupt formula — fabricated
        // damage). Validate: an empty chain is a loud refusal — no roll, no
        // writes, no dispatch.
        const dieSize = [diceSizes[lowestIndex], diceSizes[0]]
            .find((n) => Number.isInteger(n) && n > 0); // #1006 integer-and-positive (mirror: BI Offense chain)
        if (dieSize === undefined) {
            console.error('[Puncture] formula carries no usable dice term — refusing to fabricate a d6:', {
                formula,
                rolls,
                lowestIndex,
                diceSizes,
            });
            return;
        }
        const newRoll = Math.floor(Math.random() * dieSize) + 1;
        const newRolls = [...rolls];
        newRolls[lowestIndex] = newRoll;

        setPunctureResult({
            originalDice: originalRolls,
            newDice: newRolls,
            rerolledIndex: lowestIndex,
            originalValue: originalRolls[lowestIndex],
            newValue: newRoll,
        });
        setPunctureUsed(true);

        await onPuncture({
            damageFormula: formula,
            rolls: newRolls,
            rawDamage: total,
            targetName: targetName,
            damageTypes: damageType ? [damageType] : [],
            originalRolls,
            newRolls,
            rerolledIndex: lowestIndex,
            originalValue: originalRolls[lowestIndex],
            newValue: newRoll,
        });
    };

    const handleSavageAttacker = () => {
        if (!rolls || rolls.length === 0 || !formula || !onSavageAttacker) return;

        // Group-aware dice census (mirror handlePuncture): multi-group popups
        // like "1d6+3 [slashing] + 9d6 [Sneak Attack]" carry the base + bonus
        // pool in ONE rolls array, so the guard must match the formula's TOTAL
        // dice against the pool, never just the first group's count.
        const diceSizes = [];
        for (const diceMatch of formula.matchAll(/(\d+)d(\d+)/gi)) {
            const count = parseInt(diceMatch[1], 10);
            const size = parseInt(diceMatch[2], 10);
            if (size <= 0) return;
            for (let i = 0; i < count; i++) diceSizes.push(size);
        }
        if (diceSizes.length !== rolls.length) {
            console.error('[SavageAttacker] roll pool size', rolls.length,
                'does not match the formula dice —', formula);
            return;
        }

        // RAW (feats.json 5e + 2024): the feat rerolls the WEAPON's damage dice
        // only — the FIRST formula group. Bonus groups (Sneak Attack, riders)
        // keep their original rolls. Crit "*2" markers are display-only: the
        // pool carries a single set, exactly as single-group crit popups do.
        const weaponDice = parseInt(formula.match(/(\d+)d(\d+)/i)[1], 10);
        const originalWeapon = rolls.slice(0, weaponDice);
        const newWeapon = originalWeapon.map((_, i) => Math.floor(Math.random() * diceSizes[i]) + 1);
        const newRolls = [...rolls];
        newWeapon.forEach((value, i) => { newRolls[i] = value; });

        const originalTotal = originalWeapon.reduce((sum, r) => sum + r, 0);
        const newTotal = newWeapon.reduce((sum, r) => sum + r, 0);

        setSavageAttackerResult({
            original: originalWeapon.join(', '),
            rerolled: newWeapon.join(', '),
            // Full pools ride into the choice handler so Keep-Reroll settles the
            // weapon-dice delta (bonus dice are identical in both arrays) and the
            // popup keeps showing every rolled die.
            originalRolls: [...rolls],
            newRolls,
            originalTotal,
            newTotal,
            better: newTotal > originalTotal,
            awaitingChoice: newTotal > originalTotal,
        });
        setSavageAttackerUsed(true);

        // Audit payload carries only the rerolled weapon dice (CharSheet.handlers
        // .handleSavageAttacker logs/compares exactly these).
        onSavageAttacker({
            damageFormula: formula,
            rolls: originalWeapon,
            rawDamage: total,
            targetName: targetName,
            damageTypes: damageType ? [damageType] : [],
            originalRolls: originalWeapon,
            newRolls: newWeapon,
        });
    };

    const handleSavageAttackerKeep = (keep) => {
        if (!savageAttackerResult || !savageAttackerResult.awaitingChoice || !onSavageAttackerChoice) return;

        setSavageAttackerResult({ ...savageAttackerResult, awaitingChoice: false, kept: keep });

        onSavageAttackerChoice({
            keep,
            originalRolls: savageAttackerResult.originalRolls,
            newRolls: savageAttackerResult.newRolls,
            originalTotal: savageAttackerResult.originalTotal,
            newTotal: savageAttackerResult.newTotal,
            rawDamage: total,
            modifier: modifier || 0,
            targetName: targetName,
            damageTypes: damageType ? [damageType] : [],
        });
    };

    // Q12 manual-popup Combat Superiority FULL PARITY (owner ruling 2026-12-19):
    // NO client-side die face — the canonical executor
    // (CharSheet.handlers.handleSuperiorityManeuver) rolls + expends through
    // rollManeuverDie/checkSuperiorityDice (the no-latch-duplication law: the
    // CLA-286 Relentless latch + the level-table die size live in the canonical
    // lane, never re-implemented here). The PP103 miss-maneuver precedent
    // governs this lane — never reintroduce a Math.random face. The executor's
    // returned roll lands the result row (one arithmetic source: the retroactive
    // popup total IS the logged total). A null result is the executor's refusal
    // (no dice — its popup carries the fact): nothing expended, the maneuver
    // stays offered.
    const handleSuperiorityManeuver = async (maneuver) => {
        if (!onSuperiorityManeuver) return;
        try {
            const result = await onSuperiorityManeuver(maneuver);
            if (!result) return;
            setSuperiorityResult({
                dieValue: result.dieValue,
                dieSize: result.superiorityDieSize,
                maneuverName: result.maneuverName,
                total: result.newTotal,
            });
            setSuperiorityUsed(true);
        } catch (e) {
            console.error('[DiceRollResult] Superiority maneuver failed:', e);
        }
    };

    // PP103 (owner ruling 2026-12-17 — REVIVE): the miss-popup maneuver offer
    // (the ruling's (b) shape — popup-inline). Unlike the skill-check lane
    // above there is NO client-side roll here: the adjudication belongs to the
    // commit side (resolveMissManeuverStandalone via AttackResultPopup's
    // handleMissManeuver) — the executor rolls + expends the real superiority
    // die through the real lane, and the conversion lands on the popup. Never
    // reintroduce a Math.random face on this lane.
    const handleMissManeuver = async (maneuver) => {
        if (!onMissManeuver) return;
        try {
            await onMissManeuver(maneuver);
        } catch (e) {
            console.error('[DiceRollResult] Miss maneuver failed:', e);
        }
    };

    return {
        handleReroll,
        handleTacticalMind,
        handleTacticalDeclare,
        handleDarkOnesLuck,
        handleBardicInspiration,
        handleBardicInspirationDefense,
        handleBardicInspirationOffense,
        handleEmpoweredSpell,
        handlePuncture,
        handleSavageAttacker,
        handleSavageAttackerKeep,
        handleSuperiorityManeuver,
        handleMissManeuver,
    };
}
