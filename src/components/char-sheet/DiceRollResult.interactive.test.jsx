// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// DiceRollResult — interactive click-dispatch seam tests.
//
// Seam ownership map:
//   - THIS file: click-dispatch behaviour of the popup — the damage-type-choice /
//     damage-type-skip window CustomEvents fired by DamageTypeChoiceSection buttons,
//     prop-callback dispatch on click (onDone incl. autoDamage.damageTypeChoices,
//     onBardicInspirationDefense/Offense), offer-visibility gating, and post-click
//     UI transitions (offer replaced by result row).
//   - DamageTypeChoiceSection rendering contract: DiceRollResult.damageTypeChoice.test.jsx.
//   - createDiceRollHandlers payload contracts: DiceRollResult.handlers.test.js
//     (savageAttacker: handlers.savageAttacker.test.js).
//   - damage-type event CONSUMERS: CharActions.events.test.jsx.
//   - Psi-Bolstered Knack panel/offer: DiceRollResult.toggles.test.jsx.
//   - Tactical Mind: the uses gate + the declared-SUCCEEDED face live in
//     DiceRollResult.tacticalMind.test.jsx; this file keeps the rollType/verdict
//     OFFER gate and the declared-FAILED component face.
//   - Superiority maneuver click dispatch + result row (Q12 parity):
//     superiorityDie.test.jsx (+ handlers.test.js payload pins) — the duplicate
//     dispatch/row test was trimmed out of this file 2026-12-24; the maneuver-LIST
//     → button mapping below stays (the sibling always renders exactly one).
//   - Done auto-damage gating (hit shows Done + dispatch, miss shows no Done):
//     shieldOfFaith.test.jsx boundary table + boon-of-combat-prowess.test.jsx —
//     the plain-context duplicates were trimmed out 2026-12-24; the
//     damageTypeChoices Done leg below stays (no sibling covers it).
//   - Crit / Natural 20 / crit-miss notice gating: rendering.test.jsx's matrix —
//     the bare-render isCrit/isAutoCrit copy was trimmed out 2026-12-24.
import { render, screen, fireEvent, act } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';
import { seedTrackedResources } from '../../hooks/runtime/useRuntimeState.js';

// B6-6 (the #828 DRL template): the Tactical Mind offer is gated on remaining
// Second Wind uses (FeatureTriggerButtons store read) — the tactical rows in
// this file seed the bucket so they pin their own gates (rollType/verdict +
// the declared-FAILED face), never the uses gate or the accepted-declare face
// (both owned by DiceRollResult.tacticalMind.test.jsx).
const TACTICAL_CHARACTER = 'DRL Tactical Interactive';

// Deterministic dice: 0.5 → d20=11, d10=6, d8=5, d6=4. Restored in afterEach.
let randomSpy;
beforeEach(() => {
    randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
    randomSpy.mockRestore();
});

const normalize = (text) => text.replace(/\s+/g, ' ').trim();

describe('DiceRollResult — offer visibility', () => {
    it.each([
        ['luckyAdvantage', /Lucky: Advantage \(1 LP\)/],
        ['luckyDisadvantage', /Lucky: Disadvantage \(1 LP\)/],
        ['strokeOfLuck', /Stroke of Luck/],
        ['autoReroll', /Reroll/],
    ])('%s is offered on a d20 roll and hidden on a damage roll', (prop, name) => {
        const view = render(
            <DiceRollResult name="Attack" type="d20" rolls={[8, 15]} bonus={3} {...{ [prop]: true }} />
        );
        expect(view.getByRole('button', { name })).toBeInTheDocument();
        view.unmount();

        render(
            <DiceRollResult name="Fireball" type="damage" rolls={[6, 5, 4]} bonus={0} {...{ [prop]: true }} />
        );
        expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    });

    it('renders no feature offers when no offer props are provided', () => {
        render(<DiceRollResult name="Attack" type="d20" rolls={[12]} bonus={3} />);
        for (const pattern of [/Lucky/, /Stroke of Luck/, /Reroll/, /Tactical Mind/]) {
            expect(screen.queryByRole('button', { name: pattern })).not.toBeInTheDocument();
        }
    });

    it.each([
        ['plain reroll', { autoReroll: true }, true, /Reroll/],
        ['reroll with bonus', { autoReroll: true, autoRerollBonus: 2 }, true, /Reroll \(\+2\)/],
        ['auto-conditional reroll (roll_equals_1)', { autoReroll: true, autoRerollCondition: 'roll_equals_1' }, false, /Reroll/],
    ])('reroll button for %s', (_label, overrides, visible, name) => {
        render(<DiceRollResult name="Attack" type="d20" rolls={[12]} bonus={3} {...overrides} />);
        if (visible) {
            expect(screen.getByRole('button', { name })).toBeInTheDocument();
        } else {
            expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
        }
    });

    it.each([
        ['failed check', { rollType: 'check', rolls: [5] }, true],
        ['failed skill', { rollType: 'skill', rolls: [5] }, true],
        ['attack', { rollType: 'attack', rolls: [5] }, false],
        ['known successful check (CLA-352)', { rollType: 'check', rolls: [19], success: true }, false],
        ['natural 20 check (CLA-352)', { rollType: 'check', rolls: [20] }, false],
    ])('tactical mind offer on %s', (_label, overrides, visible) => {
        seedTrackedResources(TACTICAL_CHARACTER, { secondWindUses: 1 });
        render(
            <DiceRollResult name="Athletics" type="d20" bonus={3} tacticalMind={true} playerStats={{ name: TACTICAL_CHARACTER }} {...overrides} />
        );
        if (visible) {
            expect(screen.getByRole('button', { name: /Tactical Mind/ })).toBeInTheDocument();
        } else {
            expect(screen.queryByRole('button', { name: /Tactical Mind/ })).not.toBeInTheDocument();
        }
    });

    it.each([
        [['Precision Attack', 'Trip Attack'], ['Precision Attack (Superiority Die)', 'Trip Attack (Superiority Die)']],
        [[], []],
        [null, []],
    ])('superiority maneuver buttons when maneuvers is %s', (maneuvers, expectedNames) => {
        render(
            <DiceRollResult
                name="Attack"
                type="d20"
                rolls={[12]}
                bonus={3}
                rollType="attack"
                availableSuperiorityManeuvers={maneuvers?.map((name) => ({ name }))}
            />
        );
        const names = screen.queryAllByRole('button', { name: /Superiority Die/ }).map((b) => b.textContent.trim());
        expect(names).toEqual(expectedNames);
    });

    it.each([true, false])('halfling Lucky reroll message when luckyRerolled is %s', (luckyRerolled) => {
        const { container } = render(
            <DiceRollResult
                name="DEX Save"
                type="d20"
                rolls={[1, 19]}
                bonus={2}
                luckyRerolled={luckyRerolled}
                luckyRerollValue={14}
            />
        );
        if (luckyRerolled) {
            expect(screen.getByText(/Lucky \(Halfling\): rerolled natural 1 → 14/)).toBeInTheDocument();
            expect(normalize(container.querySelector('.dice-rolled').textContent)).toBe('14 (Lucky reroll)');
        } else {
            expect(screen.queryByText(/Lucky \(Halfling\)/)).not.toBeInTheDocument();
        }
    });
});

describe('DiceRollResult — click dispatch and result rows', () => {
    function renderResultRow(overrides) {
        const { container } = render(
            <DiceRollResult name="Attack" type="d20" rolls={[12]} bonus={3} {...overrides} />
        );
        return () => normalize(container.querySelector('.dice-roll-reroll-result').textContent);
    }

    // #12/#13 parity (the #814/:1124 template): the reroll click is async —
    // the result row lands only after the engine's verdict (a refusal leaves
    // the offer standing; the refusal face lives in
    // DiceRollResult.rerollGate.test.jsx). No onReroll prop here → the engine
    // face is undefined → the row lands.
    it('reroll click replaces the offer with the exact rerolled total', async () => {
        const rowText = renderResultRow({ autoReroll: true });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Reroll/ }));
        });
        expect(screen.queryByRole('button', { name: /Reroll/ })).not.toBeInTheDocument();
        expect(rowText()).toBe('Rerolled: 11 + 3 = 14');
    });

    it('stroke of luck click replaces the offer with a natural 20 total', () => {
        const rowText = renderResultRow({ strokeOfLuck: true });
        fireEvent.click(screen.getByRole('button', { name: /Stroke of Luck/ }));
        expect(screen.queryByRole('button', { name: /Stroke of Luck/ })).not.toBeInTheDocument();
        expect(rowText()).toBe('Stroke of Luck: d20 → 20 + 3 = 23');
        expect(screen.getByText('20 (Stroke of Luck)')).toBeInTheDocument();
    });

    it('CLA-352: declaring Still Failed dispatches the failed outcome and the unexpended-spend notice', async () => {
        const onTacticalMind = vi.fn().mockResolvedValue(undefined);
        seedTrackedResources(TACTICAL_CHARACTER, { secondWindUses: 1 });
        render(
            <DiceRollResult
                name="Athletics"
                type="d20"
                rolls={[5]}
                bonus={3}
                rollType="check"
                tacticalMind={true}
                playerStats={{ name: TACTICAL_CHARACTER }}
                onTacticalMind={onTacticalMind}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: /Tactical Mind/ }));
        // Spend is deferred: rolling the d10 alone must not report anything.
        expect(onTacticalMind).not.toHaveBeenCalled();

        // B6-6 (the #828 template): the declared face lands AFTER the executor's
        // verdict — the declare click is async. This is the declared-FAILED
        // component face (the accepted face + the refusal shape live in
        // DiceRollResult.tacticalMind.test.jsx; the d10 row itself is pinned
        // there too — the dieValue below proves the roll).
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Still Failed/ }));
        });
        expect(onTacticalMind).toHaveBeenCalledWith({ dieValue: 6, success: false });
        expect(screen.getByText('Check still failed — Second Wind use not expended.')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Still Failed/ })).not.toBeInTheDocument();
    });

    it('bardic inspiration defense dispatches the new AC on a hit, and the offer is gated to hits', () => {
        const onBardicInspirationDefense = vi.fn();
        const view = render(
            <DiceRollResult
                name="Longsword"
                type="attack"
                rolls={[18]}
                bonus={5}
                targetName="Goblin"
                targetAc={16}
                hit={true}
                bardicInspirationDefense={true}
                bardicInspirationDefenseDieSize={6}
                onBardicInspirationDefense={onBardicInspirationDefense}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: /Bardic Inspiration - Defense/ }));
        // d6 = 4 → AC 16 + 4 = 20; attack total 23 still hits.
        expect(onBardicInspirationDefense).toHaveBeenCalledWith(4, 6, 20, false);
        expect(screen.queryByRole('button', { name: /Bardic Inspiration - Defense/ })).not.toBeInTheDocument();
        expect(normalize(view.container.querySelector('.dice-roll-reroll-result').textContent))
            .toBe('Bardic Inspiration - Defense: 1d6 → 4 → AC 20 (Attack still hits)');
        view.unmount();

        // The offer gate is computedHit: a miss never offers the row.
        render(
            <DiceRollResult
                name="Longsword"
                type="attack"
                rolls={[8]}
                bonus={5}
                targetName="Goblin"
                targetAc={14}
                hit={false}
                bardicInspirationDefense={true}
                bardicInspirationDefenseDieSize={6}
                onBardicInspirationDefense={onBardicInspirationDefense}
            />
        );
        expect(screen.queryByRole('button', { name: /Bardic Inspiration - Defense/ })).not.toBeInTheDocument();
        expect(onBardicInspirationDefense).toHaveBeenCalledTimes(1);
    });

    it('bardic inspiration offense dispatches the bonus damage, and the offer is gated to damage rolls', () => {
        const onBardicInspirationOffense = vi.fn();
        const view = render(
            <DiceRollResult
                name="Fireball"
                type="damage"
                rolls={[6, 5, 4]}
                bonus={0}
                total={15}
                bardicInspirationOffense={true}
                bardicInspirationOffenseDieSize={6}
                onBardicInspirationOffense={onBardicInspirationOffense}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: /Bardic Inspiration - Offense/ }));
        expect(onBardicInspirationOffense).toHaveBeenCalledWith(4, 6);
        expect(screen.queryByRole('button', { name: /Bardic Inspiration - Offense/ })).not.toBeInTheDocument();
        expect(normalize(view.container.querySelector('.dice-roll-reroll-result').textContent))
            .toBe('Bardic Inspiration - Offense: 1d6 → +4 → 19');
        view.unmount();

        // The offer gate is isDamageType: a d20 roll never offers the row.
        render(
            <DiceRollResult
                name="Athletics"
                type="d20"
                rolls={[12]}
                bonus={3}
                bardicInspirationOffense={true}
                bardicInspirationOffenseDieSize={6}
                onBardicInspirationOffense={onBardicInspirationOffense}
            />
        );
        expect(screen.queryByRole('button', { name: /Bardic Inspiration - Offense/ })).not.toBeInTheDocument();
        expect(onBardicInspirationOffense).toHaveBeenCalledTimes(1);
    });

    it('auto-damage type choices dispatch Done with the chosen type instead of plain Done', () => {
        const onDone = vi.fn();
        render(
            <DiceRollResult
                name="Maul"
                type="attack"
                rolls={[18]}
                bonus={5}
                targetName="Goblin"
                targetAc={14}
                hit={true}
                rollType="attack"
                autoDamage={{ damageTypeChoices: ['Radiant', 'Necrotic'] }}
                onDone={onDone}
            />
        );
        expect(screen.queryByRole('button', { name: /Done/ })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Radiant' }));
        expect(onDone).toHaveBeenCalledWith(true, 'Radiant');
    });
});

describe('DiceRollResult — damage type choice dispatch (owned seam)', () => {
    const choiceProps = {
        name: 'Flame Blade',
        type: 'damage_type_choice',
        rolls: [18],
        bonus: 5,
        baseFormula: '1d8',
        baseRolls: [5],
        baseTotal: 5,
        bonusFormula: '1d8',
        bonusRolls: [3],
        bonusTotal: 3,
        types: ['Fire', 'Cold'],
    };

    let choiceSpy;
    let skipSpy;
    beforeEach(() => {
        choiceSpy = vi.fn();
        skipSpy = vi.fn();
        window.addEventListener('damage-type-choice', choiceSpy);
        window.addEventListener('damage-type-skip', skipSpy);
        render(<DiceRollResult {...choiceProps} />);
    });
    afterEach(() => {
        window.removeEventListener('damage-type-choice', choiceSpy);
        window.removeEventListener('damage-type-skip', skipSpy);
    });

    it.each(['Fire', 'Cold'])('%s button dispatches damage-type-choice with exactly that type', (chosenType) => {
        fireEvent.click(screen.getByRole('button', { name: chosenType }));
        expect(choiceSpy).toHaveBeenCalledTimes(1);
        expect(choiceSpy.mock.calls[0][0].detail).toEqual({ chosenType });
        expect(skipSpy).not.toHaveBeenCalled();
    });

    it('Skip button dispatches damage-type-skip with no payload', () => {
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        expect(skipSpy).toHaveBeenCalledTimes(1);
        expect(skipSpy.mock.calls[0][0].detail).toBeNull();
        expect(choiceSpy).not.toHaveBeenCalled();
    });
});

// Display-lane pins (hit/miss line, total slot) kept here as the family's SOLE
// owners — no sibling covers these three behaviors. Re-home candidates for
// combatDisplay.test.jsx / rendering.test.jsx if the seam map is ever enforced.
describe('DiceRollResult — hit/save info and totals', () => {
    it('shows exact hit and save-DC lines together on one damage roll', () => {
        render(
            <DiceRollResult
                name="Fireball"
                type="damage"
                rolls={[6, 5, 4]}
                bonus={0}
                total={15}
                targetName="Goblin"
                hit={true}
                rollType="attack"
                dc={16}
                dcType="DEX"
                dcSuccess="half"
            />
        );
        expect(screen.getByText(/HIT/)).toHaveTextContent('✓ HIT (15 vs AC —)');
        expect(screen.getByText(/Save DC 16 DEX/)).toHaveTextContent('Save DC 16 DEX: half damage on save');
    });

    it('adds the summed reaction bonus to the AC in the hit/miss line', () => {
        render(
            <DiceRollResult
                name="Longsword"
                type="attack"
                rolls={[18]}
                bonus={3}
                targetName="Goblin"
                targetAc={14}
                hit={true}
                rollType="attack"
                defensiveDuelistBonus={1}
                baitAndSwitchBonus={2}
            />
        );
        expect(screen.getByText(/HIT|MISS/)).toHaveTextContent('✓ HIT (21 vs AC 17 + 3 reaction)');
    });

    it.each([
        ['type is save-damage', { type: 'save-damage' }, false],
        ['rollType is save-damage', { type: 'damage', rollType: 'save-damage' }, false],
        ['save-damage has finalDamage > 0', { type: 'save-damage', finalDamage: 5 }, true],
    ])('hides the total when %s', (_label, overrides, visible) => {
        const { container } = render(
            <DiceRollResult name="Fireball" rolls={[6]} bonus={0} finalDamage={0} damageApplied={true} {...overrides} />
        );
        expect(Boolean(container.querySelector('.dice-roll-total'))).toBe(visible);
    });
});