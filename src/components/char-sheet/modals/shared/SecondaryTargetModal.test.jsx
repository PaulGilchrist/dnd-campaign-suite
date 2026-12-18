// @maintained-by-ai 2026-11-28
// Component-level lane for SecondaryTargetModal (the ONLY spec that renders the real
// component standalone — all CharActionModals/SecondaryTargetModals lanes mock it; host
// prop mapping, chooser toggles, and the distanceBadgeText COPY are owned elsewhere:
// spellOverlayService.test.js pins the four badge strings, so here only the wiring —
// which targets get a badge and when the lookup fires — is pinned).
// Contract pinned here: map-badge wiring + lookup guards (no ids, option-only roster,
// null resolve), radio/row selection machine (confirm inert before selection, forwards
// selected key, committed dispatch latches the footer faces inert — fixpass#550), the
// default footer has no Cancel tier), option ({value,label})
// targets rendering label and forwarding value, HP/size row metadata + explicit
// `Select <Name>` aria-labels (EH a11y parity; the inverted-pair honesty lane lives in
// SecondaryTargetModal.inverted-hp.test.jsx), the live hideConfirm guard (ref rec #176
// "dead conditional"), and the selectHint why-disabled affordance. Skip/dismiss LABEL
// defaults are pinned through the live consumer in HandOfHealingModal.picker-dismiss
// .test.jsx; only the per-consumer override wiring is pinned here.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetTargetMapStatuses = vi.fn();

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
    };
});

import SecondaryTargetModal from './SecondaryTargetModal.jsx';

const creatureTargets = [
    { name: 'Goblin A', type: 'creature' },
    { name: 'Goblin B', type: 'creature' },
];

const mapProps = { campaignName: 'test-campaign', attackerName: 'Wizard', rangeFt: 30 };

describe('SecondaryTargetModal', () => {
    beforeEach(() => {
        mockGetTargetMapStatuses.mockReset().mockResolvedValue(null);
    });

    const baseProps = {
        title: 'Pick a Target',
        targets: creatureTargets,
        onTargetSelected: vi.fn(),
        onSkip: vi.fn(),
    };

    it('looks up map statuses once per mount and badges only the targets it resolved', async () => {
        const targets = [
            { name: 'In', type: 'creature' },
            { name: 'Unresolved', type: 'creature' },
        ];
        mockGetTargetMapStatuses.mockResolvedValue({ In: { status: 'in', distFt: 10 } });

        render(<SecondaryTargetModal {...baseProps} targets={targets} {...mapProps} />);

        await waitFor(() => {
            expect(screen.getByText('In range · 10 ft')).toBeInTheDocument();
        });
        expect(mockGetTargetMapStatuses).toHaveBeenCalledTimes(1);
        expect(mockGetTargetMapStatuses).toHaveBeenCalledWith('test-campaign', 'Wizard', ['In', 'Unresolved'], 30);
        // Badge TEXT is the service unit's copy; this lane owns the wiring: every
        // resolved target gets exactly one badge and an unresolved row renders none.
        expect(document.querySelectorAll('.secondary-target-dist')).toHaveLength(1);
        expect(screen.getByText('Unresolved')).toBeInTheDocument();
    });

    it('never queries when the map lane is unavailable and renders badge-free on a null resolve', async () => {
        // Without campaignName/attackerName the lookup must never fire.
        const unmounted = render(<SecondaryTargetModal {...baseProps} />);
        expect(screen.getByText('Goblin A')).toBeInTheDocument();
        expect(mockGetTargetMapStatuses).not.toHaveBeenCalled();
        unmounted.unmount();

        // Ids present but an option-only roster: nothing name-addressable to look up.
        const options = render(
            <SecondaryTargetModal {...baseProps} {...mapProps} targets={[{ label: 'Switch Places', value: 'switch' }]} />
        );
        expect(mockGetTargetMapStatuses).not.toHaveBeenCalled();
        options.unmount();

        // With ids but no active map (service resolves null), targets still render
        // and no badge lane appears (the null result never enters state).
        render(<SecondaryTargetModal {...baseProps} {...mapProps} />);
        await waitFor(() => {
            expect(mockGetTargetMapStatuses).toHaveBeenCalledTimes(1);
        });
        expect(screen.queryByText(/In range|Out of range|Off map|Blocked/)).not.toBeInTheDocument();
        expect(screen.getByText('Goblin A')).toBeInTheDocument();
    });

    // SP-052: radio selection must persist across repeat clicks — the bug
    // claim was "clicking ElfTest radio twice snaps back to Bandit 1".
    it('keeps confirm inert until a selection, forwards it once, and commits the footer faces inert', () => {
        const onTargetSelected = vi.fn();
        const onSkip = vi.fn();
        render(<SecondaryTargetModal {...baseProps} onTargetSelected={onTargetSelected} onSkip={onSkip} />);

        // Default footer face with no skipLabel/onDismiss: Skip only, no Cancel tier.
        expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

        const confirm = screen.getByRole('button', { name: /Attack/ });
        expect(confirm).toBeDisabled();
        fireEvent.click(confirm);
        expect(onTargetSelected).not.toHaveBeenCalled();

        const radios = document.querySelectorAll('input[name="secondaryTarget"]');
        fireEvent.click(radios[1]);
        fireEvent.click(radios[1]);
        let checked = Array.from(document.querySelectorAll('input[name="secondaryTarget"]')).filter(r => r.checked);
        expect(checked).toHaveLength(1);
        expect(checked[0].closest('.secondary-target-row').textContent).toContain('Goblin B');

        // Row label click is a first-class selection affordance too.
        fireEvent.click(document.querySelectorAll('.secondary-target-row')[0]);
        checked = Array.from(document.querySelectorAll('input[name="secondaryTarget"]')).filter(r => r.checked);
        expect(checked).toHaveLength(1);
        expect(checked[0].closest('.secondary-target-row').textContent).toContain('Goblin A');

        expect(confirm).not.toBeDisabled();
        fireEvent.click(confirm);
        expect(onTargetSelected).toHaveBeenCalledTimes(1);
        expect(onTargetSelected).toHaveBeenCalledWith('Goblin A');

        // fixpass#550 latch flip: the committed dispatch makes the Skip face
        // INERT (the former leg clicked Skip here and expected the close — it
        // encoded the pre-latch live-footer shape). The Skip→onSkip wiring is
        // pinned by the skipLabel/dismissLabel test below (pre-dispatch, still
        // live) and the Escape→cancel-lane law by
        // SecondaryTargetModal.escape-dismiss.test.jsx.
        expect(screen.getByRole('button', { name: /Skip/ })).toBeDisabled();
        expect(onSkip).not.toHaveBeenCalled();
        expect(onTargetSelected).toHaveBeenCalledTimes(1);
    });

    // Backlog 2026-11-15 QY (Revivify chooser why-disabled hint): a consumer that
    // passes selectHint gets visible copy beside the disabled confirm while no
    // radio is checked; checking a radio enables the confirm AND retires the
    // hint in the same render. Gate semantics stay byte-unchanged (disabled
    // confirm still no-ops). Consumers that omit selectHint render the unchanged
    // default face — no hint lane anywhere.
    it('shows the selectHint affordance beside the disabled confirm and retires it on selection', () => {
        const onTargetSelected = vi.fn();
        const { unmount } = render(
            <SecondaryTargetModal
                {...baseProps}
                onTargetSelected={onTargetSelected}
                confirmLabel="Cast Revivify"
                selectHint="Select a creature first."
            />
        );

        const confirm = screen.getByRole('button', { name: /Cast Revivify/ });
        expect(confirm).toBeDisabled();
        const hint = screen.getByText('Select a creature first.');
        // The affordance rides the footer lane beside the confirm button.
        expect(hint.closest('.sp-actions')).not.toBeNull();
        expect(hint).toHaveClass('secondary-target-note');

        fireEvent.click(confirm);
        expect(onTargetSelected).not.toHaveBeenCalled();

        const radios = document.querySelectorAll('input[name="secondaryTarget"]');
        fireEvent.click(radios[0]);
        expect(confirm).not.toBeDisabled();
        expect(screen.queryByText('Select a creature first.')).not.toBeInTheDocument();

        unmount();

        // Default face unchanged (no selectHint): nothing selected, no hint lane.
        const plain = render(<SecondaryTargetModal {...baseProps} />);
        expect(screen.getByRole('button', { name: /Attack/ })).toBeDisabled();
        expect(plain.container.querySelector('.secondary-target-select-hint')).toBeNull();
        plain.unmount();

        // Empty roster with a hint configured: nothing can be selected, so the
        // affordance stays out (the confirm is disabled for the no-targets reason).
        const empty = render(
            <SecondaryTargetModal
                {...baseProps}
                targets={[]}
                selectHint="Select a creature first."
            />
        );
        expect(screen.queryByText('Select a creature first.')).not.toBeInTheDocument();
        empty.unmount();
    });

    it('renders option targets by label with a Select <Name> radio and forwards their value on confirm', () => {
        const onTargetSelected = vi.fn();
        render(
            <SecondaryTargetModal
                title="Bait and Switch"
                targets={[{ label: 'Switch Places', value: 'switch' }, { label: 'Stay Put', value: 'stay' }]}
                onTargetSelected={onTargetSelected}
                onSkip={vi.fn()}
                confirmLabel="Confirm"
            />
        );

        expect(screen.getByText('Switch Places')).toBeInTheDocument();
        expect(screen.queryByText('switch')).not.toBeInTheDocument();
        // 2026-11-13 EH a11y parity: option rows carry the explicit accessible
        // name too, with no HP segment (options have no HP).
        expect(screen.getByRole('radio', { name: 'Select Switch Places' })).toBeInTheDocument();

        const confirm = screen.getByRole('button', { name: /Confirm/ });
        expect(confirm).toBeDisabled();
        fireEvent.click(document.querySelectorAll('.secondary-target-row')[0]);
        expect(confirm).not.toBeDisabled();
        fireEvent.click(confirm);
        expect(onTargetSelected).toHaveBeenCalledWith('switch');
    });

    // 2026-11-13 EH: rows carry size/HP metadata chips, and every candidate radio
    // gets an explicit `Select <Name>` aria-label (allies-editor precedent) so AT
    // row nav never announces the mashed label concatenation. The inverted-pair
    // honesty lane (current > max renders NO HP data) lives in the inverted-hp sibling.
    it('renders row metadata chips and exact Select <Name> aria-labels per target kind', () => {
        render(
            <SecondaryTargetModal
                {...baseProps}
                targets={[
                    { name: 'Hero', type: 'pc', size: 'Medium', currentHp: 55, maxHp: 132 },
                    { name: 'Goblin', type: 'npc', size: 'Small', currentHp: 7, maxHp: 35 },
                    { name: 'No Hp', type: 'creature' },
                ]}
                showSize
            />
        );

        const heroRow = screen.getByText('Hero').closest('.secondary-target-row');
        expect(heroRow).toHaveTextContent('(Medium)');
        expect(heroRow).toHaveTextContent('55/132 HP (42%)');

        const npcRow = screen.getByText('Goblin').closest('.secondary-target-row');
        expect(npcRow).toHaveTextContent('(Small)');
        expect(npcRow).toHaveTextContent('20%');
        expect(npcRow).not.toHaveTextContent('7/35 HP');

        expect(screen.getByText('No Hp')).toBeInTheDocument();
        expect(document.querySelectorAll('.secondary-target-row')).toHaveLength(3);

        // Exact-string equality proves the explicit aria-label overrides the
        // implicit label, so the mashed concatenation ("Hero55/132 HP (42%)")
        // never reaches the accessible name.
        const radios = Array.from(document.querySelectorAll('input[type="radio"][name="secondaryTarget"]'));
        expect(radios.map(r => r.getAttribute('aria-label'))).toEqual([
            'Select Hero, 55 of 132 HP',
            'Select Goblin, 20% HP',
            'Select No Hp',
        ]);
    });

    // ref #176 adjudication: the `!hideConfirm || targets.length > 0` guard's false
    // face (confirm suppressed) is REachable — restoration effect-step producers pass
    // hideConfirm={!hasEffects} with targets derived from the same empty array.
    it('suppresses the confirm button only when hideConfirm is set and targets are empty', () => {
        // False-face row: hideConfirm=true, targets=[] -> no confirm, Skip remains to dismiss.
        const hidden = render(
            <SecondaryTargetModal
                title="Greater Restoration"
                targets={[]}
                hideConfirm
                onTargetSelected={vi.fn()}
                onSkip={vi.fn()}
                confirmLabel="Remove Effect"
            />
        );
        expect(screen.queryByRole('button', { name: /Remove Effect/ })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Skip/ })).toBeInTheDocument();
        hidden.unmount();

        // Contrast row: hideConfirm falsy, targets=[] -> confirm renders (disabled),
        // so the guard — not just the disabled attr — is what hides the button above.
        render(
            <SecondaryTargetModal
                title="Cure Wounds"
                targets={[]}
                onTargetSelected={vi.fn()}
                onSkip={vi.fn()}
                confirmLabel="Cast Cure Wounds"
            />
        );
        const visibleConfirm = screen.getByRole('button', { name: /Cast Cure Wounds/ });
        expect(visibleConfirm).toBeDisabled();
    });

    // improve hoh-picker-skip-semantics (LC 2026-11-14): per-consumer override wiring.
    // The default-face and consumer-semantic lanes (real `Heal self` commit,
    // zero-spend `Cancel` close) are pinned through the live HoH mount in
    // HandOfHealingModal.picker-dismiss.test.jsx; only the label overrides —
    // including the dismissLabel branch no consumer exercises — ride here.
    it('honors skipLabel/dismissLabel overrides with a separate dismiss handler', () => {
        const onSkip = vi.fn();
        const onDismiss = vi.fn();
        render(
            <SecondaryTargetModal
                {...baseProps}
                onSkip={onSkip}
                skipLabel="Heal self"
                dismissLabel="Back"
                onDismiss={onDismiss}
            />
        );
        // Relabelled footer: neither default label survives.
        expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Heal self' }));
        expect(onSkip).toHaveBeenCalledTimes(1);
        // Distinct no-spend dismiss rides its own handler, never onSkip.
        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(onSkip).toHaveBeenCalledTimes(1);
    });

    // ── Committed latch during dispatch (fixpass#550; the template is
    // fixpass#547's FlurryOfBlowsTargetPopup latch test, siblings #532/#536):
    // handleConfirm fired the onTargetSelected config callback with ZERO
    // internal guard, so a same-tick double-press DOUBLE-FIRED every consumer
    // lane (double-apply on await-then-callback hosts — the flurry Hand of
    // Healing Healing-and-Harm branch proven in #547's trace; the PowerWord
    // gate's await-behind-prop lane double-spends the slot). Per-shape latch
    // verdicts (#519 discipline): a NON-THENABLE host callback (vi.fn()/
    // promise-dropping wrappers) surfaces no settle signal → the latch HOLDS
    // until the host unmounts; a THENABLE one releases at settle (the #512 VT
    // observable-retry lane) or on an uncaught rejection (never-wedge law).
    describe('Committed latch during dispatch', () => {
        it('same-tick double-press dispatches once, commits all footer faces inert, and holds', () => {
            const onTargetSelected = vi.fn();
            const onSkip = vi.fn();
            const onDismiss = vi.fn();
            render(
                <SecondaryTargetModal
                    {...baseProps}
                    onTargetSelected={onTargetSelected}
                    onSkip={onSkip}
                    onDismiss={onDismiss}
                />
            );

            fireEvent.click(document.querySelectorAll('input[name="secondaryTarget"]')[0]);
            expect(screen.getByRole('button', { name: /Attack/ })).toBeEnabled();

            // Same-tick double-press: both clicks dispatch BEFORE React can re-render
            // the committed state — the ref latch is the only guard in this window.
            // Mutant-discriminating against a disabled-attribute-only fix: without
            // the ref guard the second click re-dispatches (times(2)).
            act(() => {
                const btn = screen.getByRole('button', { name: /Attack/ });
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(onTargetSelected).toHaveBeenCalledTimes(1);
            expect(onTargetSelected).toHaveBeenCalledWith('Goblin A');

            // Committed face: EVERY rendered footer face inert for the whole
            // pending window (confirm + Skip + the optional dismiss tier) plus
            // the family committed-note — the rows and variant face stay (the
            // host owns the unmount; the #547 shape). This host is a
            // NON-THENABLE vi.fn() (promise-dropping wrappers' shape): no
            // settle signal exists, so the latch HOLDS.
            expect(screen.getByRole('button', { name: /Attack/ })).toBeDisabled();
            expect(screen.getByRole('button', { name: /Skip/ })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // User-face re-click during the pending window — jsdom fires click
            // even on the disabled button (#528 harness nuance), so this leg
            // bites the ref latch itself: still no second dispatch, and the held
            // latch survives the flush (the host unmount is outside this island):
            // the committed face is the terminal truth.
            fireEvent.click(screen.getByRole('button', { name: /Attack/ }));
            expect(onTargetSelected).toHaveBeenCalledTimes(1);
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
        });

        // The #512 VT lane's verdict (AttackRiderModal's handleVtTargetSelected
        // swallows its reject and keeps the picker open — the landed
        // versatileTrickster pin demands confirm stays retryable): a THENABLE
        // host callback settles observably, so the latch releases AT settle —
        // never a wedge behind a dishonest committed face.
        it('a thenable host callback releases the latch at settle — the observable-retry lane', async () => {
            let settleCommit;
            const onTargetSelected = vi.fn(() => new Promise(resolve => { settleCommit = resolve; }));
            render(
                <SecondaryTargetModal
                    {...baseProps}
                    onTargetSelected={onTargetSelected}
                    onSkip={vi.fn()}
                />
            );

            fireEvent.click(document.querySelectorAll('input[name="secondaryTarget"]')[0]);
            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Attack/ }));
            });
            expect(onTargetSelected).toHaveBeenCalledTimes(1);
            // Pending window: the committed face holds while the callback is unsettled.
            expect(screen.getByRole('button', { name: /Attack/ })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // Settle → release: the picker re-arms (selection retained) and the
            // next press is a fresh dispatch — the retry face, not a wedge.
            await act(async () => { settleCommit(); });
            expect(screen.getByRole('button', { name: /Attack/ })).toBeEnabled();
            expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: /Attack/ }));
            expect(onTargetSelected).toHaveBeenCalledTimes(2);
            expect(onTargetSelected).toHaveBeenLastCalledWith('Goblin A');
        });

        // The #510/#512 never-wedge law at the shared seam: a host callback
        // that REJECTS uncaught (pre-#512 hosts rejected into the void) gets
        // the component-level catch — loud log + release, never a stranded
        // committed face.
        it('an uncaught host rejection releases the latch and logs loud', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const onTargetSelected = vi.fn(() => Promise.reject(new Error('host reject')));
            render(
                <SecondaryTargetModal
                    {...baseProps}
                    onTargetSelected={onTargetSelected}
                    onSkip={vi.fn()}
                />
            );

            fireEvent.click(document.querySelectorAll('input[name="secondaryTarget"]')[0]);
            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Attack/ }));
            });
            expect(onTargetSelected).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith('SecondaryTargetModal: onTargetSelected rejected', expect.any(Error));
            expect(screen.getByRole('button', { name: /Attack/ })).toBeEnabled();
            errorSpy.mockRestore();
        });
    });

    // ── Cat-1 injection face (fixpass⚠#11 Wave A #10): the description <p> is
    // an INTENTIONAL dangerouslySetInnerHTML surface — markup-bearing suppliers
    // interpolate GM-authored names into it (CharBonusActions.jsx:110
    // `<b>${targetName}</b>`, the AttackRiderModal VT/Sudden-Strike picker
    // headers, `<strong>${range}</strong>` restoration legs, chooserDescription
    // lanes). The SINK-LEVEL sanitizeHtml wrap covers EVERY consumer;
    // sanitize.js runs UNMOCKED here, so the allowlist contract is exercised
    // live: the intentional tags survive, hostile tags strip with their
    // content.
    describe('hostile description sanitization', () => {
        function renderWithDescription(description) {
            const { container } = render(<SecondaryTargetModal {...baseProps} description={description} />);
            return container.querySelector('.sp-body');
        }

        it.each([
            { label: '<script>', name: '<script>alert(1)</script>', tag: 'script' },
            { label: '<img src=x onerror=...>', name: '<img src=x onerror=alert(1)>', tag: 'img' },
        ])('a hostile target name carrying $label injects zero elements into the supplier markup', ({ name, tag }) => {
            // Mirrors CharBonusActions.jsx:110's `within 5 feet of
            // <b>${targetName}</b>` leg.
            const body = renderWithDescription(`Choose a different creature within 5 feet of <b>${name}</b> to attack with your weapon:`);
            expect(body).not.toBeNull();
            const p = body.querySelector('p');
            // Census: the hostile tag never becomes an element, and its raw
            // bytes never survive. Mutant-discriminating against the
            // unsanitized wrap: under the raw sink both bite.
            expect(p.querySelector(tag)).toBeNull();
            expect(p.innerHTML).not.toContain(`<${tag}`);
            // The intentional wrapper still surrounds the inert copy.
            expect(p.querySelector('b')).not.toBeNull();
            expect(p).toHaveTextContent('Choose a different creature within 5 feet of');
        });

        it('keeps the intentional <b> wrapper as markup after sanitization, not escaped to literal text', () => {
            const body = renderWithDescription('Choose a different creature within 5 feet of <b>Goblin A</b> to attack with your warhammer:');
            // Mutant-discriminating against a whole-body plain-escape "fix": the
            // wrapper must remain an element (TacticalMasterModal.test idiom).
            const wrapper = body.querySelector('p b');
            expect(wrapper).not.toBeNull();
            expect(wrapper).toHaveTextContent('Goblin A');
            expect(body.querySelector('p').innerHTML).not.toContain('&lt;b&gt;');
        });
    });
});
