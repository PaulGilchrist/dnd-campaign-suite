// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Unit tests for createDiceRollHandlers (DiceRollResult.handlers.js).
//
// Seam ownership map:
//   - handlePuncture, handleReroll, handleTacticalMind/Declare, handleDarkOnesLuck,
//     handleBardicInspiration (all three), handleEmpoweredSpell — THIS file.
//   - handleSuperiorityManeuver Q12 parity lane (guard, maneuver-object dispatch,
//     result-row mapping from the executor's returned roll, null-refusal inertness)
//     — THIS file.
//   - handleSavageAttacker + handleSavageAttackerKeep — DiceRollResult.handlers.savageAttacker.test.js.
//   - the result-row rendering seam (row renders the executor's die size/face/total;
//     the client never evaluates or rolls) — DiceRollResult.superiorityDie.test.jsx;
//     the callback-rejection console.error half — DiceRollResult.toggles.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { createDiceRollHandlers } from './DiceRollResult.handlers';

// Deterministic dice: a constant high Math.random makes every die land its max face.
const rollMax = () => vi.spyOn(Math, 'random').mockReturnValue(0.999);

describe('createDiceRollHandlers - handlePuncture', () => {
    let state;
    let props;
    let randomSpy;

    beforeEach(() => {
        state = {
            setPunctureResult: vi.fn(),
            setPunctureUsed: vi.fn(),
        };
        props = {
            rolls: [4, 6],
            formula: '1d8-1 [piercing] + 1d6 [force]',
            total: 9,
            modifier: -1,
            targetName: 'Zombie 1',
            damageType: 'Piercing',
            onPuncture: vi.fn().mockResolvedValue(undefined),
        };
    });

    afterEach(() => {
        randomSpy?.mockRestore();
    });

    it.each([
        // label, rolls, formula, expected new rolls, index of the rerolled die
        ['rerolls the lowest die using its own die size from the formula, not rolls[0] value',
            [4, 6], '1d8-1 [piercing] + 1d6 [force]', [8, 6], 0],
        ['maps the reroll index to the matching die term in a multi-die formula',
            [5, 5, 1], '1d8 + 1d6 + 1d6', [5, 5, 6], 2],
        ['falls back to the first dice term when the formula lists fewer dice than were rolled',
            [7, 2, 5], '1d8', [7, 8, 5], 1],
    ])('%s', async (_label, rolls, formula, newRolls, rerolledIndex) => {
        randomSpy = rollMax();
        props.rolls = rolls;
        props.formula = formula;

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handlePuncture();

        const originalValue = rolls[rerolledIndex];
        const newValue = newRolls[rerolledIndex];

        expect(state.setPunctureResult).toHaveBeenCalledWith({
            originalDice: rolls,
            newDice: newRolls,
            rerolledIndex,
            originalValue,
            newValue,
        });
        expect(state.setPunctureUsed).toHaveBeenCalledWith(true);
        expect(props.onPuncture).toHaveBeenCalledWith({
            damageFormula: formula,
            rolls: newRolls,
            rawDamage: props.total,
            targetName: 'Zombie 1',
            damageTypes: ['Piercing'],
            originalRolls: rolls,
            newRolls,
            rerolledIndex,
            originalValue,
            newValue,
        });
    });

    // B5-13 family batch (owner ruling — no-fallback law): the die resolves
    // from a CHAIN (the lowest die's term, then the formula's first die term)
    // and the old `|| 6` tail fabricated a d6 when the formula yielded NO
    // usable dice term — fabricated damage for a Piercer's d8/d10/d12 weapon
    // (the executor applies the reroll delta to real HP). The validate-first
    // guard mirrors the BI lanes: the chain legs are preserved (the row above
    // still pins them); an empty chain refuses loudly — no roll, no writes,
    // no dispatch. The "falls back to a d6 when the formula has no dice term"
    // pin FLIPS to these rows (strongest form).
    it.each([
        ['a missing formula', undefined],
        ['a formula with no dice term at all', '+3 [poison]'],
        ['a formula whose only dice term is a d0', '1d0'],
    ])('refuses on %s — loud refusal, no roll, no writes, no dispatch', async (_label, formula) => {
        randomSpy = vi.spyOn(Math, 'random');
        props.rolls = [3];
        props.formula = formula;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handlePuncture();

        expect(errSpy).toHaveBeenCalledWith(
            '[Puncture] formula carries no usable dice term — refusing to fabricate a d6:',
            { formula, rolls: [3], lowestIndex: 0, diceSizes: [] },
        );
        expect(randomSpy).not.toHaveBeenCalled();
        expect(state.setPunctureResult).not.toHaveBeenCalled();
        expect(state.setPunctureUsed).not.toHaveBeenCalled();
        expect(props.onPuncture).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it.each([
        ['no rolls', (props) => { props.rolls = []; }],
        ['no onPuncture callback', (props) => { delete props.onPuncture; }],
    ])('puncture click is inert when %s — no state change and no dice rolled', async (_label, mutate) => {
        mutate(props);
        randomSpy = vi.spyOn(Math, 'random');

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handlePuncture();

        expect(state.setPunctureResult).not.toHaveBeenCalled();
        expect(state.setPunctureUsed).not.toHaveBeenCalled();
        expect(randomSpy).not.toHaveBeenCalled();
    });
});

describe('createDiceRollHandlers - handleReroll', () => {
    let state;
    let props;
    let randomSpy;

    beforeEach(() => {
        state = {
            setRerollResult: vi.fn(),
            setRerollUsed: vi.fn(),
        };
        props = {
            bonus: 5,
            onReroll: vi.fn().mockResolvedValue(undefined),
        };
    });

    afterEach(() => {
        randomSpy?.mockRestore();
    });

    // #12/#13 parity (the #814/:1124 template): the reroll click is async —
    // the fresh roll is dispatched FIRST and the result row + used-latch land
    // only on the engine's non-refusal verdict (it returns nothing on the
    // spend path), mirroring handleDarkOnesLuck below.
    it.each([
        ['with autoRerollBonus added to the total', { autoRerollBonus: 2 }, { roll: 20, total: 27 }],
        ['without autoRerollBonus the bonus alone is applied', {}, { roll: 20, total: 25 }],
    ])('d20 reroll reports the fresh roll %s', async (_label, override, expected) => {
        randomSpy = rollMax();
        Object.assign(props, override);

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleReroll();

        expect(state.setRerollResult).toHaveBeenCalledWith(expected);
        expect(state.setRerollUsed).toHaveBeenCalledWith(true);
        expect(props.onReroll).toHaveBeenCalledWith(expected);
    });

    it('still updates state when no onReroll callback is provided', async () => {
        randomSpy = rollMax();
        delete props.onReroll;

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleReroll();

        expect(state.setRerollResult).toHaveBeenCalledWith({ roll: 20, total: 25 });
        expect(state.setRerollUsed).toHaveBeenCalledWith(true);
    });

    // #12/#13 parity (the #814/:1124 template — the handleDarkOnesLuck refusal
    // pin below): the engine (CharSheet.handlers.handleReroll, the W13=A loud-
    // refusal contract) refuses at zero Indomitable uses / Focus Points by
    // RETURNING an infoPopup payload (zero spends, refusal logged). The click
    // path must CONSUME that refusal: no result row, no used-latch — the
    // pre-fix shape set both BEFORE the dispatch and displayed the reroll face
    // on an engine refusal.
    it('a refusal payload from the engine lands NO reroll face — no result row, no used-latch', async () => {
        randomSpy = rollMax();
        props.onReroll = vi.fn().mockResolvedValue({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Indomitable',
                description: 'Indomitable has no uses remaining. Recharges on a Long Rest.',
            },
        });

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleReroll();

        // The fresh roll is still dispatched (the engine needs it on the spend
        // path; the refusal is the engine's verdict on the call, not a silent
        // skip).
        expect(props.onReroll).toHaveBeenCalledWith({ roll: 20, total: 25 });
        expect(state.setRerollResult).not.toHaveBeenCalled();
        expect(state.setRerollUsed).not.toHaveBeenCalled();
    });
});

describe('createDiceRollHandlers - handleTacticalMind / handleTacticalDeclare', () => {
    let state;
    let props;
    let randomSpy;

    beforeEach(() => {
        state = {
            setTacticalResult: vi.fn(),
            setTacticalUsed: vi.fn(),
            setTacticalDeclared: vi.fn(),
            tacticalResult: null,
            tacticalDeclared: null,
            finalRoll: 8,
        };
        props = {
            bonus: 2,
            modifier: 1,
            onTacticalMind: vi.fn().mockResolvedValue(undefined),
        };
    });

    afterEach(() => {
        randomSpy?.mockRestore();
    });

    it('rolls the d10 and boosts the total, but defers the spend — no adjudication sent yet (CLA-352)', () => {
        randomSpy = rollMax();

        const handlers = createDiceRollHandlers(props, state);
        handlers.handleTacticalMind();

        expect(state.setTacticalResult).toHaveBeenCalledWith({ bonus: 10, total: 21 });
        expect(state.setTacticalUsed).toHaveBeenCalledWith(true);
        expect(props.onTacticalMind).not.toHaveBeenCalled();
    });

    it.each([
        ['succeeded', true],
        ['failed', false],
    ])('declare(%s) reports the die value and outcome once', async (_label, success) => {
        state.tacticalResult = { bonus: 10, total: 21 };

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleTacticalDeclare(success);

        expect(state.setTacticalDeclared).toHaveBeenCalledWith(success);
        expect(props.onTacticalMind).toHaveBeenCalledWith({ dieValue: 10, success });
    });

    it('declaration is inert before any roll and once the outcome is known', async () => {
        // Nothing rolled yet.
        const beforeRoll = createDiceRollHandlers(props, state);
        await beforeRoll.handleTacticalDeclare(true);

        // Outcome already declared.
        state.tacticalResult = { bonus: 10, total: 21 };
        state.tacticalDeclared = false;
        const settled = createDiceRollHandlers(props, state);
        await settled.handleTacticalDeclare(true);

        expect(state.setTacticalDeclared).not.toHaveBeenCalled();
        expect(props.onTacticalMind).not.toHaveBeenCalled();
    });

    // B6-6 (owner ruling 2026-12-20 — the #828 DRL template): the executor
    // (CharSheet.handlers.handleTacticalMind) refuses at zero Second Wind uses
    // ('No Second Wind uses remaining.' — refusal logged, zero spends). The
    // declare path must CONSUME that refusal: the pre-fix shape set the
    // declared face BEFORE the await and displayed 'use expended' on an
    // engine refusal.
    it('a refusal from the executor lands NO declared face — the die + declaration are still dispatched', async () => {
        state.tacticalResult = { bonus: 10, total: 21 };
        props.onTacticalMind = vi.fn().mockResolvedValue({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Tactical Mind',
                description: '<b>Tactical Mind</b><br/>No Second Wind uses remaining.',
            },
        });

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleTacticalDeclare(true);

        // The die + declaration ARE dispatched (the executor needs them; the
        // refusal is the executor's verdict on the call, not a silent skip).
        expect(props.onTacticalMind).toHaveBeenCalledWith({ dieValue: 10, success: true });
        expect(state.setTacticalDeclared).not.toHaveBeenCalled();
    });
});

describe('createDiceRollHandlers - handleDarkOnesLuck', () => {
    let state;
    let props;
    let randomSpy;

    beforeEach(() => {
        state = {
            setDarkOnesLuckResult: vi.fn(),
            setDarkOnesLuckUsed: vi.fn(),
            finalRoll: 5,
        };
        props = {
            bonus: 2,
            modifier: -1,
            onDarkOnesLuck: vi.fn().mockResolvedValue(undefined),
        };
    });

    afterEach(() => {
        randomSpy?.mockRestore();
    });

    it('rolls a d10, reports the boosted total exactly once, and forwards the die value', async () => {
        randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5); // d10 → 6

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleDarkOnesLuck();

        expect(state.setDarkOnesLuckResult).toHaveBeenCalledTimes(1);
        expect(state.setDarkOnesLuckResult).toHaveBeenCalledWith({ dieValue: 6, total: 12 });
        expect(state.setDarkOnesLuckUsed).toHaveBeenCalledTimes(1);
        expect(state.setDarkOnesLuckUsed).toHaveBeenCalledWith(true);
        expect(props.onDarkOnesLuck).toHaveBeenCalledWith(6);
    });

    // :1124 DRL roll-popup follow-on (owner ruling 2026-12-19): the #814
    // executor refuses at zero uses by RETURNING an infoPopup payload (the
    // CharSheet.handlers.handleDarkOnesLuck contract — zero spends, refusal
    // logged). The click path must CONSUME that refusal: no result row, no
    // used-latch — the pre-fix shape set both BEFORE the await and displayed
    // the d10 boost as applied on an engine refusal.
    it('a refusal payload from the executor lands NO applied boost — no result row, no used-latch', async () => {
        randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
        props.onDarkOnesLuck = vi.fn().mockResolvedValue({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: "Dark One's Own Luck",
                description: "Dark One's Own Luck has no uses remaining. Recharges on a Short or Long Rest.",
            },
        });

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleDarkOnesLuck();

        // The die is still dispatched (the executor needs it on the spend path;
        // the refusal is the executor's verdict on the call, not a silent skip).
        expect(props.onDarkOnesLuck).toHaveBeenCalledWith(6);
        expect(state.setDarkOnesLuckResult).not.toHaveBeenCalled();
        expect(state.setDarkOnesLuckUsed).not.toHaveBeenCalled();
    });
});

describe('createDiceRollHandlers - handleBardicInspiration', () => {
    let state;
    let props;
    let randomSpy;

    beforeEach(() => {
        state = {
            setBardicInspirationResult: vi.fn(),
            setBardicInspirationUsed: vi.fn(),
            finalRoll: 12,
        };
        props = {
            bonus: 3,
            modifier: 2,
            bardicInspirationDie: '10',
            onBardicInspiration: vi.fn().mockResolvedValue(undefined),
        };
    });

    afterEach(() => {
        randomSpy?.mockRestore();
    });

    it('a valid numeric die string rolls that die size as-is — a d12 stamp rolls a d12, never a fabricated d6', async () => {
        randomSpy = rollMax();
        props.bardicInspirationDie = '12';

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleBardicInspiration();

        expect(state.setBardicInspirationResult).toHaveBeenCalledWith({
            d20Roll: 12,
            dieValue: 12,
            dieSize: 12,
            total: 29,
        });
        expect(state.setBardicInspirationUsed).toHaveBeenCalledWith(true);
        expect(props.onBardicInspiration).toHaveBeenCalledWith(12, 12);
    });

    // B5-13 (owner ruling): the pre-fix `parseInt(..., 10) || 6` silently
    // rolled a d6 for a corrupt/missing stamp — a fabricated die. The fixed
    // guard validates first: a corrupt/missing/non-positive die is a loud
    // console.error + honest refusal, zero writes, no die rolled (no NaN
    // roll either). These rows FLIP the old "falls back to a d6" pins.
    // One row per distinct guard clause: NaN (corrupt/missing stamp), zero
    // (non-positive), fractional (isInteger-vs-isFinite regression pin).
    it.each([
        ['a non-numeric die string', 'd8'],
        ['a zero die', '0'],
        // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
        // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
        // isFinite (the finite-and-positive contract admitted it before).
        ['a FRACTIONAL die (1.5)', 1.5],
    ])('refuses on %s — loud refusal, no roll, no writes, no dispatch', async (_label, dieProp) => {
        randomSpy = vi.spyOn(Math, 'random');
        props.bardicInspirationDie = dieProp;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleBardicInspiration();

        expect(errSpy).toHaveBeenCalledWith(
            '[BI] bardicInspirationDie is missing or corrupt — refusing to fabricate a die:',
            dieProp,
        );
        expect(randomSpy).not.toHaveBeenCalled();
        expect(state.setBardicInspirationResult).not.toHaveBeenCalled();
        expect(state.setBardicInspirationUsed).not.toHaveBeenCalled();
        expect(props.onBardicInspiration).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});

describe('createDiceRollHandlers - handleBardicInspirationDefense', () => {
    let state;
    let props;
    let randomSpy;

    beforeEach(() => {
        state = {
            setBardicInspirationDefenseResult: vi.fn(),
            setBardicInspirationDefenseUsed: vi.fn(),
            finalTotal: 15,
        };
        props = {
            targetAc: 12,
            bardicInspirationDefenseDieSize: 8,
            onBardicInspirationDefense: vi.fn().mockResolvedValue(undefined),
        };
    });

    afterEach(() => {
        randomSpy?.mockRestore();
    });

    it.each([
        ['the boosted AC still beats the attack — it will miss', 15, true],
        ['the boosted AC cannot catch the attack — it still hits', 25, false],
    ])('%s', async (_label, attackTotal, willMiss) => {
        randomSpy = rollMax();
        state.finalTotal = attackTotal;

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleBardicInspirationDefense();

        expect(state.setBardicInspirationDefenseResult).toHaveBeenCalledWith({
            dieValue: 8,
            dieSize: 8,
            newAc: 20,
            willMiss,
            attackTotal,
        });
        expect(state.setBardicInspirationDefenseUsed).toHaveBeenCalledWith(true);
        expect(props.onBardicInspirationDefense).toHaveBeenCalledWith(8, 8, 20, willMiss);
    });

    // fixpass#306 (PP48 follow-on): the old `(props.targetAc || 0) + dieValue`
    // fabricated a base AC of 0 from a nullish targetAc and computed the
    // willMiss verdict from it. No-fallback doctrine: never fabricate.
    // (`== null` is one clause — undefined and null take the same path.)
    it('refuses on a nullish targetAc — inert refusal, never a fabricated base AC of 0', async () => {
        randomSpy = vi.spyOn(Math, 'random');
        props.targetAc = undefined;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleBardicInspirationDefense();

        expect(errSpy).toHaveBeenCalledWith('[BI Defense] targetAc is nullish — refusing to fabricate a base AC of 0.');
        expect(randomSpy).not.toHaveBeenCalled();
        expect(state.setBardicInspirationDefenseResult).not.toHaveBeenCalled();
        expect(state.setBardicInspirationDefenseUsed).not.toHaveBeenCalled();
        expect(props.onBardicInspirationDefense).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('computes a legal targetAc:0 exactly as before — 0 + die, never a refusal', async () => {
        randomSpy = rollMax();
        props.targetAc = 0;
        state.finalTotal = 5;

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleBardicInspirationDefense();

        // d8 max face → 8; newAc = 0 + 8 = 8; attack total 5 < 8 → will miss.
        expect(state.setBardicInspirationDefenseResult).toHaveBeenCalledWith({
            dieValue: 8,
            dieSize: 8,
            newAc: 8,
            willMiss: true,
            attackTotal: 5,
        });
        expect(state.setBardicInspirationDefenseUsed).toHaveBeenCalledWith(true);
        expect(props.onBardicInspirationDefense).toHaveBeenCalledWith(8, 8, 8, true);
    });

    // B5-13 family batch (owner ruling): the old `bardicInspirationDefenseDieSize
    // || 6` silently rolled a fabricated d6 for a corrupt/missing die stamp — for
    // a d10/d12 channel that is fabricated AC. The validate-first guard mirrors
    // B5-13: a valid die is used as-is (the d8 pins above); a corrupt/missing/
    // non-positive die is a loud refusal — no roll, no writes, no dispatch.
    // One row per distinct guard clause: NaN (corrupt/missing stamp), zero
    // (non-positive), fractional (isInteger-vs-isFinite regression pin).
    it.each([
        ['a non-numeric die string', 'd8'],
        ['a zero die', '0'],
        // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
        // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
        // isFinite (the finite-and-positive contract admitted it before).
        ['a FRACTIONAL die (1.5)', 1.5],
    ])('refuses on %s — loud refusal, no roll, no writes, no dispatch', async (_label, dieProp) => {
        randomSpy = vi.spyOn(Math, 'random');
        props.bardicInspirationDefenseDieSize = dieProp;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleBardicInspirationDefense();

        expect(errSpy).toHaveBeenCalledWith(
            '[BI Defense] bardicInspirationDefenseDieSize is missing or corrupt — refusing to fabricate a die:',
            dieProp,
        );
        expect(randomSpy).not.toHaveBeenCalled();
        expect(state.setBardicInspirationDefenseResult).not.toHaveBeenCalled();
        expect(state.setBardicInspirationDefenseUsed).not.toHaveBeenCalled();
        expect(props.onBardicInspirationDefense).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});

describe('createDiceRollHandlers - handleBardicInspirationOffense', () => {
    let state;
    let props;
    let randomSpy;

    beforeEach(() => {
        state = {
            setBardicInspirationOffenseResult: vi.fn(),
            setBardicInspirationOffenseUsed: vi.fn(),
        };
        props = {
            total: 14,
            onBardicInspirationOffense: vi.fn().mockResolvedValue(undefined),
        };
    });

    afterEach(() => {
        randomSpy?.mockRestore();
    });

    // B5-13 family batch (owner ruling): the die resolves from a CHAIN — the
    // direct prop first, then the autoDamage stamp; the FIRST finite positive
    // die wins. The old `... || 6` tail fabricated a d6 when the whole chain
    // was corrupt/missing (fabricated damage for a d10/d12 channel) — the
    // "defaults to a d6" pin FLIPPED to the refusal rows below: a valid die is
    // used as-is, the chain order is preserved, an empty chain refuses loudly.
    it.each([
        ['die size comes from the direct prop', { bardicInspirationOffenseDieSize: 8 }, 8],
        ['a numeric-string die is used as-is', { bardicInspirationOffenseDieSize: '10' }, 10],
        ['when both chain members are valid the first finite positive die wins',
            { bardicInspirationOffenseDieSize: 8, autoDamage: { bardicInspirationOffenseDieSize: 10 } }, 8],
        ['the chain falls through to autoDamage when the direct prop is corrupt',
            { bardicInspirationOffenseDieSize: 'd8', autoDamage: { bardicInspirationOffenseDieSize: 10 } }, 10],
        ['die size falls back to autoDamage', { autoDamage: { bardicInspirationOffenseDieSize: 10 } }, 10],
    ])('%s', async (_label, override, dieSize) => {
        randomSpy = rollMax();
        Object.assign(props, override);

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleBardicInspirationOffense();

        expect(state.setBardicInspirationOffenseResult).toHaveBeenCalledWith({
            dieValue: dieSize,
            dieSize,
            bonusTotal: 14 + dieSize,
        });
        expect(state.setBardicInspirationOffenseUsed).toHaveBeenCalledWith(true);
        expect(props.onBardicInspirationOffense).toHaveBeenCalledWith(dieSize, dieSize);
    });

    // One row per distinct guard clause: NaN chain (empty/corrupt members),
    // zero members (non-positive), fractional (isInteger-vs-isFinite regression
    // pin). Every corrupt-member combination takes the same `.find()` path.
    it.each([
        ['an empty chain', {}, { bardicInspirationOffenseDieSize: undefined, autoDamageDieSize: undefined }],
        ['a zero direct prop and a zero autoDamage stamp',
            { bardicInspirationOffenseDieSize: 0, autoDamage: { bardicInspirationOffenseDieSize: 0 } },
            { bardicInspirationOffenseDieSize: 0, autoDamageDieSize: 0 }],
        // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
        // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
        // isFinite (the finite-and-positive contract admitted it before).
        ['a FRACTIONAL direct prop and a FRACTIONAL autoDamage stamp',
            { bardicInspirationOffenseDieSize: 1.5, autoDamage: { bardicInspirationOffenseDieSize: 1.5 } },
            { bardicInspirationOffenseDieSize: 1.5, autoDamageDieSize: 1.5 }],
    ])('refuses on %s — loud refusal, no roll, no writes, no dispatch', async (_label, override, errPayload) => {
        randomSpy = vi.spyOn(Math, 'random');
        Object.assign(props, override);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleBardicInspirationOffense();

        expect(errSpy).toHaveBeenCalledWith(
            '[BI Offense] bardicInspirationOffenseDieSize chain is missing or corrupt — refusing to fabricate a die:',
            errPayload,
        );
        expect(randomSpy).not.toHaveBeenCalled();
        expect(state.setBardicInspirationOffenseResult).not.toHaveBeenCalled();
        expect(state.setBardicInspirationOffenseUsed).not.toHaveBeenCalled();
        expect(props.onBardicInspirationOffense).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});

describe('createDiceRollHandlers - handleEmpoweredSpell', () => {
    let state;
    let props;

    beforeEach(() => {
        state = {
            setEmpoweredSpellResult: vi.fn(),
            setEmpoweredSpellUsed: vi.fn(),
        };
        props = {
            rolls: [3, 5],
            formula: '2d6',
            total: 8,
            targetName: 'Orc',
            spellName: 'Fireball',
            damageType: 'Fire',
            onEmpoweredSpell: vi.fn().mockResolvedValue({ damage: 12 }),
        };
    });

    it('forwards the last damage event and stores the re-rolled result', async () => {
        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleEmpoweredSpell();

        expect(props.onEmpoweredSpell).toHaveBeenCalledWith({
            damageFormula: '2d6',
            rolls: [3, 5],
            rawDamage: 8,
            targetName: 'Orc',
            spellName: 'Fireball',
            damageTypes: ['Fire'],
        });
        expect(state.setEmpoweredSpellResult).toHaveBeenCalledWith({ damage: 12 });
        expect(state.setEmpoweredSpellUsed).toHaveBeenCalledWith(true);
    });

    it('is inert without an onEmpoweredSpell callback', async () => {
        delete props.onEmpoweredSpell;

        const handlers = createDiceRollHandlers(props, state);
        await handlers.handleEmpoweredSpell();

        expect(state.setEmpoweredSpellResult).not.toHaveBeenCalled();
        expect(state.setEmpoweredSpellUsed).not.toHaveBeenCalled();
    });
});

describe('createDiceRollHandlers - handleSuperiorityManeuver (Q12 parity lane)', () => {
    let state;

    beforeEach(() => {
        state = {
            setSuperiorityResult: vi.fn(),
            setSuperiorityUsed: vi.fn(),
            finalRoll: 11,
            bonus: 0,
            modifier: 0,
        };
    });

    it('is inert without an onSuperiorityManeuver callback — no dispatch, no result row', async () => {
        const handlers = createDiceRollHandlers(
            { finalRoll: 11, bonus: 0, modifier: 0 },
            state,
        );
        await handlers.handleSuperiorityManeuver({ name: 'Riposte', dieExpression: 'superiority_die' });

        expect(state.setSuperiorityResult).not.toHaveBeenCalled();
        expect(state.setSuperiorityUsed).not.toHaveBeenCalled();
    });

    it('dispatches the maneuver object and lands the result row from the executor\'s returned roll', async () => {
        // Q12 parity: the client never rolls — the maneuver object is the whole
        // dispatch, and the row renders the canonical executor's honest numbers.
        const onSuperiorityManeuver = vi.fn().mockResolvedValue({
            maneuverName: 'Riposte',
            dieValue: 5,
            superiorityDieSize: 8,
            newTotal: 21,
        });
        const maneuver = { name: 'Riposte', dieExpression: 'superiority_die' };
        const handlers = createDiceRollHandlers(
            { finalRoll: 11, bonus: 0, modifier: 0, onSuperiorityManeuver },
            state,
        );
        await handlers.handleSuperiorityManeuver(maneuver);

        expect(onSuperiorityManeuver).toHaveBeenCalledWith(maneuver);
        expect(state.setSuperiorityResult).toHaveBeenCalledWith({
            dieValue: 5,
            dieSize: 8,
            maneuverName: 'Riposte',
            total: 21,
        });
        expect(state.setSuperiorityUsed).toHaveBeenCalledWith(true);
    });

    it('a null executor result is the refusal — no row, nothing marked used, maneuver stays offered', async () => {
        const onSuperiorityManeuver = vi.fn().mockResolvedValue(null);
        const handlers = createDiceRollHandlers(
            { finalRoll: 11, bonus: 0, modifier: 0, onSuperiorityManeuver },
            state,
        );
        await handlers.handleSuperiorityManeuver({ name: 'Riposte' });

        expect(onSuperiorityManeuver).toHaveBeenCalledWith({ name: 'Riposte' });
        expect(state.setSuperiorityResult).not.toHaveBeenCalled();
        expect(state.setSuperiorityUsed).not.toHaveBeenCalled();
    });
});
