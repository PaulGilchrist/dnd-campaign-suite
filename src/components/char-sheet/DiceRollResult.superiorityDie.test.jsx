// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// DiceRollResult — superiority result-row rendering seam tests (Q12 parity).
//
// Seam ownership map (consolidated per the DiceRollResult.handlers.test.js header):
//   - THIS file: the result row lands from the canonical executor's returned
//     roll (owner ruling 2026-12-19 Q12 — FULL PARITY). Clicking a maneuver
//     dispatches the maneuver object — NO client-side die face: the client
//     never evaluates the dieExpression (pinned below) and the roll + spend
//     run through rollManeuverDie/checkSuperiorityDice in the executor
//     (CharSheet.handlers suites + combatSuperiorityUtils.test.js pin the
//     canonical side), and the row renders the executor's die size/face/total
//     verbatim. The "client never rolls" guarantee is structural: the
//     dispatch-payload pin lives in DiceRollResult.handlers.test.js (a bare
//     Math.random spy is NOT assertable here — React's dev scheduler jitters
//     task priority with Math.random during the first async act flush, the
//     documented AOEConditionModal.integration.test.jsx phenomenon). Also the
//     refusal shape: a null executor result lands no row and keeps the offer.
//   - The retired pre-Q12 seam — client-side die-size selection (evaluate-
//     AutoExpression + Math.random face + (name, dieValue) dispatch) and its
//     evaluate-throw path — is GONE; the throw/rejection console.error half
//     lives in DiceRollResult.toggles.test.jsx (callback rejection).
//   - handleSuperiorityManeuver guard payload (inert without a callback) +
//     dispatch/row-mapping unit pins: DiceRollResult.handlers.test.js.
//   - superiority click dispatch ('Precision Attack') and offer→result UI
//     transition: DiceRollResult.interactive.test.jsx.
import { render, screen, fireEvent, act } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';
import * as automationExpressions from '../../services/combat/automation/automationExpressions.js';

const normalize = (text) => text.replace(/\s+/g, ' ').trim();

function renderManeuverPopup(maneuver, onSuperiorityManeuver) {
    return render(
        <DiceRollResult
            name="Intimidation"
            type="d20"
            rolls={[14]}
            bonus={3}
            rollType="skill"
            availableSuperiorityManeuvers={[maneuver]}
            playerStats={{ level: 3 }}
            onSuperiorityManeuver={onSuperiorityManeuver}
        />
    );
}

describe('DiceRollResult — superiority result row from the canonical executor', () => {
    let evaluateSpy;
    let consoleSpy;

    beforeEach(() => {
        evaluateSpy = vi.spyOn(automationExpressions, 'evaluateAutoExpression');
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        evaluateSpy.mockRestore();
        consoleSpy.mockRestore();
    });

    it.each([
        // label, maneuver name, executor result → the row renders the executor's numbers verbatim
        ['renders a d8 row for a level 3 Battle Master roll', 'Commanding Presence', { maneuverName: 'Commanding Presence', dieValue: 5, superiorityDieSize: 8, newTotal: 22 }, 'Commanding Presence: d8 5 → 22 (+5)'],
        ['renders a d10 row for a level 10 Battle Master roll', 'Commanding Presence', { maneuverName: 'Commanding Presence', dieValue: 6, superiorityDieSize: 10, newTotal: 23 }, 'Commanding Presence: d10 6 → 23 (+6)'],
        ['renders a d12 row for a level 18 Battle Master roll', 'Commanding Presence', { maneuverName: 'Commanding Presence', dieValue: 7, superiorityDieSize: 12, newTotal: 24 }, 'Commanding Presence: d12 7 → 24 (+7)'],
        ['renders an explicit-face row (Superior Technique d6)', 'Test Maneuver', { maneuverName: 'Test Maneuver', dieValue: 4, superiorityDieSize: 6, newTotal: 21 }, 'Test Maneuver: d6 4 → 21 (+4)'],
    ])('%s', async (_label, name, result, expectedRow) => {
        const onSuperiorityManeuver = vi.fn().mockResolvedValue(result);
        const { container } = renderManeuverPopup(
            { name, dieExpression: 'superiority_die' },
            onSuperiorityManeuver,
        );

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
        });

        // Q12: the client never evaluates the die expression — the die size +
        // face arrive from the canonical executor's roll (the "no client roll"
        // half is the dispatch-payload pin in DiceRollResult.handlers.test.js).
        expect(evaluateSpy).not.toHaveBeenCalled();
        expect(onSuperiorityManeuver).toHaveBeenCalledWith({ name, dieExpression: 'superiority_die' });
        expect(normalize(container.querySelector('.dice-roll-reroll-result').textContent)).toBe(expectedRow);
        expect(screen.queryByRole('button', { name: new RegExp(name) })).not.toBeInTheDocument();
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('a null executor result (no Superiority Dice) lands no row and keeps the maneuver offered', async () => {
        const onSuperiorityManeuver = vi.fn().mockResolvedValue(null);
        const { container } = renderManeuverPopup(
            { name: 'Commanding Presence', dieExpression: 'superiority_die' },
            onSuperiorityManeuver,
        );

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Commanding Presence/ }));
        });

        expect(onSuperiorityManeuver).toHaveBeenCalledWith({ name: 'Commanding Presence', dieExpression: 'superiority_die' });
        expect(container.querySelector('.dice-roll-reroll-result')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Commanding Presence/ })).toBeInTheDocument();
        expect(consoleSpy).not.toHaveBeenCalled();
    });
});