// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Modal UI lane for CLA-379 War Bond chooser: rendering/instructions, selection
// semantics (replace vs cap, existing-seed), confirm payload + result popup → Done,
// and cancel via Skip. Handler internals (pairing, persistence, log entries) are
// owned by warBondHandler.test.jsx; chooser registration by useCharActionsAutomation tests.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import WarBondChooserModal from './WarBondChooserModal.jsx';

function renderModal(overrides = {}) {
    const onConfirm = overrides.onConfirm || vi.fn();
    const onClose = overrides.onClose || vi.fn();
    render(
        <WarBondChooserModal
            title="War Bond — Summon Bonded Weapon"
            icon="fa-link"
            options={['Scimitar', 'Longsword']}
            maxChoices={1}
            confirmLabel="Summon"
            {...overrides}
            onConfirm={onConfirm}
            onClose={onClose}
        />
    );
    return { onConfirm, onClose };
}

describe('WarBondChooserModal (CLA-379)', () => {
    it('renders chooser with title, instruction, options, inert confirm, and Skip closes without confirming', () => {
        const { onConfirm, onClose } = renderModal();

        expect(screen.getByText('War Bond — Summon Bonded Weapon')).toBeTruthy();
        expect(screen.queryByText(/Choose up to/)).toBeNull();
        expect(screen.getByText(/Choose one weapon/)).toBeTruthy();
        const boxes = screen.getAllByRole('checkbox');
        expect(boxes).toHaveLength(2);
        expect(screen.getByRole('checkbox', { name: 'Scimitar' }).checked).toBe(false);
        expect(screen.getByRole('checkbox', { name: 'Longsword' }).checked).toBe(false);
        expect(screen.getByText('Selected: 0/1')).toBeTruthy();
        expect(screen.getByRole('button', { name: /Summon/ }).disabled).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('single-choice mode replaces the selection so exactly one weapon stays checked', () => {
        renderModal();

        fireEvent.click(screen.getByRole('checkbox', { name: 'Longsword' }));
        expect(screen.getByText('Selected: 1/1')).toBeTruthy();
        fireEvent.click(screen.getByRole('checkbox', { name: 'Scimitar' }));

        const checked = screen.getAllByRole('checkbox').filter(cb => cb.checked);
        expect(checked).toHaveLength(1);
        expect(screen.getByRole('checkbox', { name: 'Scimitar' }).checked).toBe(true);
        expect(screen.getByRole('checkbox', { name: 'Longsword' }).checked).toBe(false);
        expect(screen.getByText('Selected: 1/1')).toBeTruthy();
    });

    it('bond mode seeds existing selections and caps selection at maxChoices', () => {
        renderModal({
            title: 'War Bond — Bond Weapons',
            options: ['Scimitar', 'Longsword', 'Mace'],
            maxChoices: 2,
            existing: ['Longsword'],
            confirmLabel: 'Bond',
        });

        expect(screen.getByText(/Choose up to/).textContent).toBe('Choose up to 2 weapons:');
        expect(screen.getByText('Selected: 1/2')).toBeTruthy();
        expect(screen.getByRole('checkbox', { name: 'Longsword' }).checked).toBe(true);

        fireEvent.click(screen.getByRole('checkbox', { name: 'Scimitar' }));
        expect(screen.getByText('Selected: 2/2')).toBeTruthy();

        // Third weapon is capped: disabled and stays unchecked.
        const mace = screen.getByRole('checkbox', { name: 'Mace' });
        expect(mace.disabled).toBe(true);
        fireEvent.click(mace);
        expect(mace.checked).toBe(false);

        // Unchecking frees the cap for re-selection.
        fireEvent.click(screen.getByRole('checkbox', { name: 'Longsword' }));
        expect(screen.getByText('Selected: 1/2')).toBeTruthy();
        expect(screen.getByRole('checkbox', { name: 'Scimitar' }).disabled).toBe(false);
    });

    it('confirm dispatches the exact ordered selection once, shows the result popup, and Done closes', async () => {
        const { onConfirm, onClose } = renderModal({
            options: ['Scimitar', 'Longsword'],
            maxChoices: 2,
            confirmLabel: 'Summon',
            onConfirm: vi.fn(async () => ({
                type: 'popup',
                payload: { type: 'automation_info', name: 'War Bond', description: 'Summoned Scimitar, Longsword.' },
            })),
        });

        fireEvent.click(screen.getByRole('checkbox', { name: 'Scimitar' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Longsword' }));
        expect(screen.getByRole('button', { name: /Summon/ }).disabled).toBe(false);

        fireEvent.click(screen.getByRole('button', { name: /Summon/ }));
        await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
        expect(onConfirm).toHaveBeenCalledWith(['Scimitar', 'Longsword']);
        expect(screen.getByText('Summoned Scimitar, Longsword.')).toBeTruthy();
        // Result view replaces the chooser — nothing left to confirm.
        expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    // ── Escaped-render regression (Wave D1 #28, injection-audit PLAIN-ESCAPE):
    // the result face renders result.payload.description as JSX text — a
    // markup-laden description (inventory weapon names via warBondHandler.js,
    // §4.4 awareness flag: custom-magic-item names would make them
    // player-authored) must render LITERALLY, never as injected elements.
    // The old dangerouslySetInnerHTML sink (:34) parsed description markup
    // as raw HTML. Both legs are mutant-discriminating against a sink
    // regression: under the old sink getByText(full literal copy) fails
    // (text split across injected elements) AND the element census bites
    // independently.
    it('result copy escapes markup — literal text, zero element injection', async () => {
        const hostile = 'Bonded <b>Scimitar</b>, <img src=x> (2/2). Summon a bonded weapon as a Bonus Action.';
        renderModal({
            options: ['Scimitar', 'Longsword'],
            maxChoices: 2,
            confirmLabel: 'Bond',
            onConfirm: vi.fn(async () => ({
                type: 'popup',
                payload: { type: 'automation_info', name: 'War Bond', description: hostile },
            })),
        });

        fireEvent.click(screen.getByRole('checkbox', { name: 'Scimitar' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Longsword' }));
        fireEvent.click(screen.getByRole('button', { name: /Bond/ }));

        // Leg 1: the full hostile copy exists as ONE literal text node (an
        // injected sink would split it across elements). Leg 2: census bites
        // independently — no markup element was injected into the body.
        await waitFor(() => expect(screen.getByText(hostile)).toBeInTheDocument());
        const body = document.querySelector('.sp-body');
        expect(body.querySelector('b, i, img, script')).toBeNull();
    });

    // ── Committed latch (fixpass#520 M2 — #481 family idiom): the chooser
    // (bond row + summon modal hosts) awaited onConfirm with zero guard — a
    // same-tick double-press inside the service await double-bonded /
    // double-summoned (double warBondWeapons write + double log rows). The
    // pins are the #511/#519 mutant-discriminating shape: a
    // disabled-attribute-only fix fails the raw-dispatchEvent leg (the second
    // click re-dispatches before React can re-render).
    it('same-tick double-press on confirm dispatches once, commits the CTA inert, and the result face replaces the chooser', async () => {
        let resolveConfirm;
        const { onConfirm } = renderModal({
            options: ['Scimitar', 'Longsword'],
            maxChoices: 1,
            confirmLabel: 'Summon',
            onConfirm: vi.fn(() => new Promise((resolve) => { resolveConfirm = resolve; })),
        });

        fireEvent.click(screen.getByRole('checkbox', { name: 'Scimitar' }));
        await act(async () => {
            const btn = screen.getByRole('button', { name: /Summon/ });
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onConfirm).toHaveBeenCalledWith(['Scimitar']);
        // Committed face during the host's wait: the CTA is inert + the family
        // committed-note. Skip stays live (the chooser's only dismiss lane —
        // the MM-popup transport twin's shape).
        expect(screen.getByRole('button', { name: /Summon/ })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Skip' })).not.toBeDisabled();
        expect(screen.getByTestId('warbond-committed')).toBeInTheDocument();

        // The truthy resolve lands: the result face replaces the chooser.
        await act(async () => {
            resolveConfirm({ type: 'popup', payload: { type: 'automation_info', name: 'War Bond', description: 'Summoned Scimitar.' } });
        });
        expect(screen.getByText('Summoned Scimitar.')).toBeInTheDocument();
        expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });

    it('a host REJECT releases the latch — loud log, honest error face, the selection retries', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        let rejectConfirm;
        const { onConfirm } = renderModal({
            onConfirm: vi.fn(() => new Promise((resolve, reject) => { rejectConfirm = reject; })),
        });

        fireEvent.click(screen.getByRole('checkbox', { name: 'Scimitar' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Summon/ }));
        });
        expect(onConfirm).toHaveBeenCalledTimes(1);

        // The host's setRuntimeValue fetch REJECTED — nothing committed on this
        // leg (#510-#512 law): the latch releases, the error face is honest,
        // and the CTA re-arms on the retained selection.
        await act(async () => {
            rejectConfirm(new Error('network'));
        });
        expect(errorSpy).toHaveBeenCalledWith('War Bond confirm failed', expect.any(Error));
        expect(screen.queryByTestId('warbond-committed')).not.toBeInTheDocument();
        expect(screen.getByTestId('warbond-confirm-error')).toHaveTextContent('Failed to confirm War Bond: network');
        expect(screen.getByRole('button', { name: /Summon/ })).not.toBeDisabled();

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Summon/ }));
        });
        expect(onConfirm).toHaveBeenCalledTimes(2);
        expect(screen.queryByTestId('warbond-confirm-error')).not.toBeInTheDocument();
        errorSpy.mockRestore();
    });

    it('a falsy resolve is a contract breach — the latch releases with a loud log, the chooser stays retryable', async () => {
        // warBondHandler's handleBond/handleSummon ALWAYS resolve a popup
        // object — a falsy one committed nothing (the OpenHandTechniqueModal
        // null-breach idiom): release + loud log, never a dead-end chooser.
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { onConfirm } = renderModal({ onConfirm: vi.fn(async () => undefined) });

        fireEvent.click(screen.getByRole('checkbox', { name: 'Scimitar' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Summon/ }));
        });
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith('WarBondChooserModal: onConfirm resolved without a result payload');
        expect(screen.queryByTestId('warbond-committed')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Summon/ })).not.toBeDisabled();

        // The retained selection retries.
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Summon/ }));
        });
        expect(onConfirm).toHaveBeenCalledTimes(2);
        errorSpy.mockRestore();
    });
});
