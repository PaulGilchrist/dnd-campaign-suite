// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:46:00
// NB 2026-11-18 backlog (popup-footer leading-space family, sibling of
// 2da7466dd): the Savage Attacker chip on the damage-result popup face
// (DamageFeatureTriggers 'savage') must keep its label RAW-textContent
// BYTE-EXACT — a JSX text node carrying a leading space after the icon
// (" Savage Attacker") trips raw-text locators. The label is ONE expression
// child after the <i> icon; the icon gap stays CSS-owned
// (.dice-roll-savage-btn i margin-right). This lane pins ONLY the raw bytes,
// the icon+label child-node idiom and the chip identity. Chooser UI, click
// payloads and the awaitingChoice row text are owned by the
// savageAttackerChoice / rerollResults / handlers.savageAttacker lanes —
// deliberately not re-asserted here.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import DiceRollResult from './DiceRollResult.jsx';

describe('damage-result popup Savage Attacker chip is raw-text byte-exact', () => {
    it('raw textContent is exactly "Savage Attacker": one <i> icon child + one expression text node inside the chip button', () => {
        render(
            <DiceRollResult
                name="Greatsword"
                type="damage"
                rolls={[2, 3]}
                bonus={0}
                total={5}
                formula="2d6"
                savageAttacker={true}
                onSavageAttacker={vi.fn()}
            />
        );

        // Exact raw-text locator resolves first-try to exactly one element.
        const matches = screen.getAllByText('Savage Attacker', { exact: true });
        expect(matches).toHaveLength(1);
        const chip = matches[0];

        // The raw anchor (trim would hide a leading space — byte compare only).
        expect(chip.textContent).toBe('Savage Attacker');

        // It is the chip button, carrying the CSS-gap class beside the shared
        // reroll-button skin.
        expect(chip.tagName).toBe('BUTTON');
        expect(chip).toHaveClass('dice-roll-reroll-btn', 'dice-roll-savage-btn');

        // 2da7466dd idiom: exactly one <i> element child (the icon, gap
        // CSS-owned) followed by ONE text node — the label is a single
        // expression child, not a leading-space text node, and no duplicate
        // icon (a second icon would keep textContent intact but break this).
        expect(chip.childNodes).toHaveLength(2);
        expect(chip.childNodes[0].nodeType).toBe(1);
        expect(chip.childNodes[0].tagName).toBe('I');
        expect(chip.childNodes[1].nodeType).toBe(3);
        expect(chip.childNodes[1].nodeValue).toBe('Savage Attacker');
    });
});