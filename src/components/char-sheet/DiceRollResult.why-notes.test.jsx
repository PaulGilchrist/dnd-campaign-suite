// P5-01 — the ATTACK-surface door: DiceRollResult renders the rules-as-
// written "why" notes ONLY on attack rolls (the owner's v1 scope), with the
// DISPLAYED mode and the crit flag CritNotices itself uses. Checks, damage,
// and every other rollType render no notes — the gate is the rollType, and
// the facts are the same ones the verdict line reads (one truth, one place).
import { render, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import DiceRollResult from './DiceRollResult.jsx';

afterEach(cleanup);

const renderRoll = (props = {}) => render(
    <DiceRollResult name="Longsword" type="d20" rollType="attack" rolls={[14]} bonus={5} hit targetAc={15} targetName="Goblin" {...props} />,
);

describe('DiceRollResult — attack why-notes door (P5-01)', () => {
    it('an attack roll renders the attack-rule note under the verdict', () => {
        const { container } = renderRoll();
        const notes = container.querySelector('.roll-why-notes');
        expect(notes).not.toBeNull();
        expect(notes.textContent).toContain('attack roll');
        expect(notes.textContent).toContain('Making an Attack');
    });

    it('the note follows the hit/miss verdict line (order: verdict, then why)', () => {
        const { container } = renderRoll();
        const order = Array.from(container.querySelectorAll('.dice-roll-hit-miss, .roll-why-notes'))
            .map(el => el.className.split(' ')[0]);
        expect(order).toEqual(['dice-roll-hit-miss', 'roll-why-notes']);
    });

    it('a non-attack roll (check) renders NO notes — the v1 scope gate', () => {
        const { container } = render(
            <DiceRollResult name="Perception" type="d20" rollType="check" rolls={[14]} bonus={5} />,
        );
        expect(container.querySelector('.roll-why-notes')).toBeNull();
    });

    it('a damage roll renders NO notes — out of v1 scope, even with the chain-inherited attack rollType', () => {
        // The real staged-damage face keeps rollType 'attack' from the attack
        // chain but is type 'damage' (roll-line-separation.test.jsx renders
        // exactly this shape) — the isD20 half of the gate is what excludes it.
        const { container } = render(
            <DiceRollResult name="Fireball" type="damage" rollType="attack" rolls={[6, 5, 4]} formula="8d6" total={15} damageApplied finalDamage={15} targetName="Goblin 1" />,
        );
        expect(container.querySelector('.roll-why-notes')).toBeNull();
    });

    it('advantage on the attack adds the two-dice rule line', () => {
        const { container } = renderRoll({ rolls: [14, 9], forcedMode: 'advantage' });
        expect(container.querySelectorAll('.roll-why-line')).toHaveLength(2);
        expect(container.querySelector('.roll-why-notes').textContent).toContain('higher');
    });

    it('a critical attack adds the doubled-dice rule line', () => {
        const { container } = renderRoll({ rolls: [20], isCrit: true });
        const text = container.querySelector('.roll-why-notes').textContent;
        expect(text).toContain('natural 20');
        expect(text).toContain('twice');
    });

    it('a plain attack with no mode and no crit carries exactly the base line', () => {
        const { container } = renderRoll();
        expect(container.querySelectorAll('.roll-why-line')).toHaveLength(1);
    });
});