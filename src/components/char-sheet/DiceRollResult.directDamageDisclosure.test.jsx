// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:40:25
// HHH 2026-11-21 improve damage-chip-disclosure: the Actions-table DAMAGE-column
// chip is the ungated direct roller (useSimpleDamageRoll) — it rolls freely even
// while the paired HIT chip's shot is refused by the armed-target/LoS gates.
// Owner decision: DISCLOSURE, not gating. This lane owns the consumer-side
// disclosure seam — the producer-side payload pins (log row + setPopupHtml
// shape incl. the note) live in CharActions.simpleDamageRoll.test.jsx:
//   - the direct-roll face (payload carrying note === DIRECT_DAMAGE_ROLL_NOTE)
//     shows the disclosure line, riding the existing .dice-roll-save-info notice;
//   - the gated staged HIT/MISS attack face (handleAttackClick payload) and the
//     other real damage faces (a different producer note, or no note) never
//     show it — the gate is the EXACT note string, so a near-miss note proves
//     exact-match, not truthiness or substring.
// The generic roll-face fused-token readability law (total digit vs breakdown)
// is owned by DiceRollResult.roll-line-separation.test.jsx; the fused-text test
// here pins ONLY the disclosure seam that lane never renders.
import { render, screen } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';
import { DIRECT_DAMAGE_ROLL_NOTE } from '../../hooks/combat/useSimpleDamageRoll.js';

const DISCLOSURE = 'Direct damage roll — ignores your armed target and enforcement gates.';

// Byte-shape of the popup payload useSimpleDamageRoll sets on a damage-chip press.
const directDamagePopup = () => ({
    type: 'damage',
    name: 'Longbow',
    formula: '1d8+2',
    rolls: [6, 2],
    total: 8,
    modifier: 2,
    damageType: 'Piercing',
    note: DIRECT_DAMAGE_ROLL_NOTE,
});

describe('DiceRollResult direct damage-roll disclosure', () => {
    it('direct damage-roll face shows the disclosure line riding the save-info notice', () => {
        const { container } = render(<DiceRollResult {...directDamagePopup()} />);
        expect(screen.getByText(DISCLOSURE)).toBeInTheDocument();
        // The owner decision: the line RIDES the existing .dice-roll-save-info
        // notice (the styled info box) — it is not a bare unstyled sentence.
        expect(container.querySelector('.dice-roll-save-info')).toHaveTextContent(DISCLOSURE);
    });

    it.each([
        {
            label: 'gated staged-HIT attack face (handleAttackClick payload)',
            props: {
                name: 'Longbow', type: 'attack', rollType: 'attack',
                rolls: [15], bonus: 8, targetName: 'Goblin', targetAc: 15,
                hit: true, autoDamage: { name: 'Longbow', formula: '1d8+2' },
            },
        },
        {
            label: 'committed damage face with target (damageApplied, no note)',
            props: {
                name: 'Longbow', type: 'damage', rolls: [6, 2], total: 8,
                targetName: 'Goblin', finalDamage: 8, damageApplied: true,
            },
        },
        {
            label: 'damage popup carrying a different producer note',
            props: {
                name: 'Fire Bolt', type: 'damage', rolls: [4], total: 4,
                note: 'combined_damage_roll',
            },
        },
    ])('$label never shows the disclosure', ({ props }) => {
        render(<DiceRollResult {...props} />);
        expect(screen.queryByText(DISCLOSURE)).not.toBeInTheDocument();
    });

    it('the disclosure reads as a separate token in the fused roll-face textContent', () => {
        // 2026-11-18 readability law, disclosure seam only: when the popup is
        // read as one string (textContent of the roll-face root), no digit may
        // abut the disclosure sentence into a bogus token, and the sentence
        // must stay whitespace-separated.
        const { container } = render(<DiceRollResult {...directDamagePopup()} />);
        const text = container.querySelector('.dice-roll-result').textContent;
        expect(text).not.toMatch(/\dDirect/);
        expect(text).toMatch(/\sDirect damage roll — ignores your armed target and enforcement gates\./);
    });
});