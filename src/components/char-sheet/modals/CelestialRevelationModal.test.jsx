// @maintained-by-ai 2026-12-11
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import CelestialRevelationModal from './CelestialRevelationModal.jsx';

// CelestialRevelationModal — component-only unit tests (choose-one chooser + result screen).
//
// Caller seams deferred elsewhere (deliberately NOT covered here):
// - celestial_revelation → handle() routing and modal mounting: CharActionModals
//   (this modal is mocked in CharActionModals.async-confirm-handlers.test.jsx;
//   handle()'s gate/uses/modal-open logic is pinned in celestialRevelationHandler.test.js).
// - confirmCelestialRevelation behavior itself (level/uses gates, runtime-store writes,
//   expirations, buffs, campaign log): celestialRevelationHandler.test.js — this file
//   only pins the modal's exact call payloads, with same-object identity for the
//   pass-through playerStats/payload props.
// - Radiant rider in the attack pipeline (buildCelestialRevelationStep):
//   attackRollBonuses-cla048-celestial-rider.test.js.
//
// Component flag (run2#2523, ADJUDICATED fixpass SUB-BATCH A — CONSUMED):
// - MISSING CATCH lane: handleApply awaits confirmCelestialRevelation with no try/catch
//   (contrast BendFateModal.jsx, which has a mockRejected error/retry path). #519
//   reject-assessment verdict: HOLD — confirmCelestialRevelation cannot reject on
//   production props (sync setRuntimeValue mirror writes + the floating .catch'd addEntry
//   legs; the Necrotic Shroud condition leg rides the LENIENT getCombatContext — transport
//   failure reads as null — the internally-caught loadMonsters and the caught log legs),
//   and NO retry face exists (no setError stage; the popup branch's result view is
//   terminal and the setCondition branch unmounts via the host). The landed family idiom
//   for this shape carries NO catch leg (WeaponKindMastery/Teleport/QuiveringPalm/
//   ElementalEpitome precedent), so the flag is closed by adjudication, not by code. The
//   committed latch below closes the real same-tick double-press window; no error/retry
//   test is invented because no retry face exists.
//
// Styling: rows ride the shared .choice-list/.choice-option/.choice-selected classes
// from ../CharSheet.css plus co-located CelestialRevelationModal.css (zero-inline-style
// migration, run AB 2026-12-02); the class-census test below pins that shape.
//
// Conventions: makeProps returns fresh onClose/onSetConditionModal vi.fn per call;
// afterEach mockReset on the module mock (clearAllMocks does NOT strip mockResolvedValue);
// findBy idiom for async result screens; role-scoped queries; exact-arg assertions.

vi.mock('../../../services/automation/handlers/class-sorcerer/celestialRevelationHandler.js', () => ({
    confirmCelestialRevelation: vi.fn(),
}));

import * as celestialRevelationHandler from '../../../services/automation/handlers/class-sorcerer/celestialRevelationHandler.js';

// ── Fixtures ──

const TRANSFORM_OPTIONS = [
    { name: 'Heavenly Wings', damageType: 'Radiant' },
    { name: 'Inner Radiance', damageType: 'Radiant' },
    { name: 'Necrotic Shroud', damageType: 'Necrotic' },
];

// Handler-shaped popup with a handler-voice description that appears nowhere in the
// component, so result-screen assertions prove payload flow, not fixture echo.
function popupResult(chosenOption) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'CLA mock popup',
            description: `Handler confirms ${chosenOption} transformation armed.`,
        },
    };
}

function makeProps(overrides = {}) {
    return {
        action: { name: 'Celestial Revelation', automation: { type: 'celestial_revelation', chooseOne: true } },
        playerStats: { name: 'Sorcerer1', level: 5, proficiency: 3 },
        campaignName: 'test-campaign',
        onClose: vi.fn(),
        onSetConditionModal: vi.fn(),
        ...overrides,
    };
}

function renderModal(overrides = {}) {
    const props = makeProps(overrides);
    return { props, ...render(<CelestialRevelationModal {...props} />) };
}

const optionRadio = (name) => screen.getByRole('radio', { name: new RegExp(name) });
const transformButton = () => screen.getByRole('button', { name: 'Transform' });

afterEach(() => {
    celestialRevelationHandler.confirmCelestialRevelation.mockReset();
});

// ── Chooser rendering ──

describe('CelestialRevelationModal - chooser rendering', () => {
    it('renders header, instruction, three unchecked radios, a dash damage hint, disabled Transform, and Cancel', () => {
        renderModal();
        expect(screen.getByText('Celestial Revelation')).toBeInTheDocument();
        expect(screen.getByText(/Choose a transformation option \(Bonus Action, once per Long Rest\)/)).toBeInTheDocument();
        const radios = screen.getAllByRole('radio');
        expect(radios).toHaveLength(3);
        radios.forEach((radio) => expect(radio).not.toBeChecked());
        expect(screen.getByText(/of — type per turn/)).toBeInTheDocument();
        expect(transformButton()).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('selecting and re-selecting options keeps exactly one checked radio, one selected row, and the matching damage hint', () => {
        const { container } = renderModal();
        TRANSFORM_OPTIONS.forEach(({ name, damageType }) => {
            fireEvent.click(optionRadio(name));
            expect(optionRadio(name)).toBeChecked();
            TRANSFORM_OPTIONS.filter((o) => o.name !== name).forEach((o) => expect(optionRadio(o.name)).not.toBeChecked());
            expect(screen.getByText(new RegExp(`Proficiency Bonus \\(3\\) of ${damageType} type per turn`))).toBeInTheDocument();
            const selectedRows = container.querySelectorAll('.choice-option.choice-selected');
            expect(selectedRows).toHaveLength(1);
            expect(selectedRows[0]).toHaveTextContent(name);
        });
        expect(transformButton()).toBeEnabled();
    });

    it.each([
        ['reads the proficiency from playerStats', { name: 'S1', level: 3, proficiency: 5 }, '5'],
        ['defaults a missing proficiency to 0', {}, '0'],
    ])('%s', (_label, playerStats, shown) => {
        renderModal({ playerStats });
        expect(screen.getByText(new RegExp(`Proficiency Bonus \\(${shown}\\)`))).toBeInTheDocument();
    });
});

// ── Scoped-class census (zero-inline-style migration, run AB 2026-12-02) ──

describe('CelestialRevelationModal - scoped-class styling', () => {
    it('chooser carries zero inline-style attributes and the shared choice-* classes', () => {
        const { container } = renderModal();
        // Grep-equivalent DOM proof: nothing carries a style attribute at all.
        expect(container.querySelectorAll('[style]')).toHaveLength(0);
        expect(container.querySelector('.choice-list')).toBeInTheDocument();
        const rows = container.querySelectorAll('label.choice-option');
        expect(rows).toHaveLength(3);
        rows.forEach((row) => {
            expect(row.querySelector('input.celestial-revelation-radio')).toBeInTheDocument();
            expect(row.querySelector('span.choice-description')).toBeInTheDocument();
        });
        expect(container.querySelector('p.celestial-revelation-hint')).toBeInTheDocument();
    });
});

// ── Gating and inertness ──

describe('CelestialRevelationModal - gating and inert paths', () => {
    it('disabled Transform with no selection never invokes the handler', () => {
        const { props } = renderModal();
        fireEvent.click(transformButton());
        expect(celestialRevelationHandler.confirmCelestialRevelation).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it('Cancel closes once without touching the handler or condition modal', () => {
        const { props } = renderModal();
        fireEvent.click(optionRadio('Heavenly Wings'));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(props.onSetConditionModal).not.toHaveBeenCalled();
        expect(celestialRevelationHandler.confirmCelestialRevelation).not.toHaveBeenCalled();
    });

    it('overlay and modal clicks are inert both before and after transformation', async () => {
        celestialRevelationHandler.confirmCelestialRevelation.mockResolvedValue(popupResult('Inner Radiance'));
        const { props, container } = renderModal();

        fireEvent.click(container.querySelector('.sp-overlay'));
        fireEvent.click(container.querySelector('.sp-modal'));
        expect(props.onClose).not.toHaveBeenCalled();

        fireEvent.click(optionRadio('Inner Radiance'));
        fireEvent.click(transformButton());
        await screen.findByRole('button', { name: 'Done' });

        fireEvent.click(container.querySelector('.sp-overlay'));
        expect(props.onClose).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
});

// ── Transformation flow (popup lane) ──

describe('CelestialRevelationModal - transformation popup flow', () => {
    it('applies the choice with exact handler args, retires the chooser into the result screen, and Done closes', async () => {
        celestialRevelationHandler.confirmCelestialRevelation.mockResolvedValue(popupResult('Inner Radiance'));
        const { props } = renderModal();
        fireEvent.click(optionRadio('Inner Radiance'));
        fireEvent.click(transformButton());

        // Result screen: handler-voice description, chooser fully retired, only Done left.
        expect(await screen.findByText('Handler confirms Inner Radiance transformation armed.')).toBeInTheDocument();
        expect(screen.getAllByRole('button')).toEqual([screen.getByRole('button', { name: 'Done' })]);
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

        // Exact pass-through payload, same playerStats object.
        expect(celestialRevelationHandler.confirmCelestialRevelation).toHaveBeenCalledTimes(1);
        const [stats, chosen, campaign] = celestialRevelationHandler.confirmCelestialRevelation.mock.calls[0];
        expect(stats).toBe(props.playerStats);
        expect(chosen).toBe('Inner Radiance');
        expect(campaign).toBe('test-campaign');

        // The modal stays open until Done, which closes it once.
        expect(props.onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    it('stays on the chooser when the handler resolves with no result', async () => {
        let settled = false;
        celestialRevelationHandler.confirmCelestialRevelation.mockImplementation(async () => {
            settled = true;
            return null;
        });
        const { props } = renderModal();
        fireEvent.click(optionRadio('Inner Radiance'));
        fireEvent.click(transformButton());
        await waitFor(() => expect(settled).toBe(true));
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();
        // Latch holds through the null settle (#519 HOLD): the chooser stays
        // but BOTH faces are inert + the committed-note up — the committed
        // dispatch is terminal truth; no re-arm behind a null anomaly.
        expect(transformButton()).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });

    // ── Escaped-render regression (Wave D1 #25, injection-audit PLAIN-ESCAPE):
    // the result face renders result.payload.description as JSX text — a
    // markup-laden description (chosen option + static TRANSFORMATION_EFFECTS
    // copy, or gate refusals, via celestialRevelationHandler.js — all plain
    // producers) must render LITERALLY, never as injected elements. The old
    // dangerouslySetInnerHTML sink (:40) parsed description markup as raw
    // HTML. Both legs are mutant-discriminating against a sink regression:
    // under the old sink getByText(full literal copy) fails (text split across
    // injected elements) AND the element census bites independently.
    it('result copy escapes markup — literal text, zero element injection', async () => {
        const hostile = 'Handler confirms <b>Inner Radiance</b> transformation armed. <img src=x>';
        celestialRevelationHandler.confirmCelestialRevelation.mockResolvedValue({
            type: 'popup',
            payload: { type: 'automation_info', name: 'CLA mock popup', description: hostile },
        });
        const { container } = renderModal();
        fireEvent.click(optionRadio('Inner Radiance'));
        fireEvent.click(transformButton());

        await screen.findByRole('button', { name: 'Done' });
        // Literal render: the RAW markup string is one text node's content.
        expect(screen.getByText(hostile)).toBeInTheDocument();
        // Escaped bytes present, and NO element was injected into the body.
        const body = container.querySelector('.sp-body');
        expect(body.innerHTML).toContain('&lt;');
        expect(body.querySelector('b, i, img, script')).toBeNull();
    });
});

// ── setCondition routing lane ──

describe('CelestialRevelationModal - setCondition routing', () => {
    it('closes then forwards the identical payload object to onSetConditionModal, skipping the result screen', async () => {
        const payload = {
            type: 'setCondition',
            name: 'Necrotic Shroud',
            automation: {
                type: 'set_condition',
                saveType: 'CHA',
                saveDc: 'ability',
                condition: 'frightened',
                range: '10 ft',
                duration: 'until_end_of_next_turn',
            },
        };
        celestialRevelationHandler.confirmCelestialRevelation.mockResolvedValue({ type: 'setCondition', payload });
        const { props } = renderModal();
        fireEvent.click(optionRadio('Necrotic Shroud'));
        fireEvent.click(transformButton());

        await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
        expect(props.onSetConditionModal).toHaveBeenCalledTimes(1);
        expect(props.onSetConditionModal.mock.calls[0][0].setConditionModal).toBe(payload);
        expect(props.onClose.mock.invocationCallOrder[0]).toBeLessThan(props.onSetConditionModal.mock.invocationCallOrder[0]);
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    });
});

// ── Committed latch (fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A;
// ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom) ──

describe('CelestialRevelationModal - committed latch', () => {
    // handleApply awaits confirmCelestialRevelation INLINE (self-apply — the
    // result face swaps the view only post-resolve), so a same-tick
    // double-press re-fires the transform over the window: the uses gate reads
    // the sync mirror, so a second press with uses exhausted renders a FALSE
    // 'has been used' refusal popup + refusal row over the successful cast
    // (and with uses > 1 it double-decrements). Raw-dispatchEvent shape
    // (#511/#521 mutant-discriminating): jsdom fires onClick on programmatically
    // disabled buttons, so the ref latch is the only guard in the window —
    // WITHOUT it the second press re-enters the handler. The hanging first
    // settle holds the await window open so the committed face is observable
    // mid-window; the post-flush re-click leg proves the held latch survives.
    it('same-tick double-press transforms ONCE — the second press stands down on the latch (committed face inert)', async () => {
        let resolveConfirm;
        celestialRevelationHandler.confirmCelestialRevelation.mockReturnValueOnce(
            new Promise(r => { resolveConfirm = r; })
        );
        const props = makeProps();
        render(<CelestialRevelationModal {...props} />);
        fireEvent.click(optionRadio('Inner Radiance'));

        act(() => {
            transformButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
            transformButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        // ONE dispatch with the exact identity-pinned args.
        expect(celestialRevelationHandler.confirmCelestialRevelation).toHaveBeenCalledTimes(1);
        const [stats, chosen, campaign] = celestialRevelationHandler.confirmCelestialRevelation.mock.calls[0];
        expect(stats).toBe(props.playerStats);
        expect(chosen).toBe('Inner Radiance');
        expect(campaign).toBe('test-campaign');

        // Committed face: both footer faces inert for the whole pending window
        // plus the family committed-note.
        expect(transformButton()).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // User-face re-click during the pending window — still no second dispatch.
        fireEvent.click(transformButton());
        expect(celestialRevelationHandler.confirmCelestialRevelation).toHaveBeenCalledTimes(1);

        // The wait ends: the transform completes EXACTLY ONCE — result screen,
        // one dispatch for the whole cycle, latch still held, no condition routing.
        await act(async () => {
            resolveConfirm(popupResult('Inner Radiance'));
        });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(celestialRevelationHandler.confirmCelestialRevelation).toHaveBeenCalledTimes(1);
        expect(props.onClose).not.toHaveBeenCalled();
        expect(props.onSetConditionModal).not.toHaveBeenCalled();
    });
});