// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import BlindnessDeafnessModal from './BlindnessDeafnessModal.jsx';
import { dismissedNoEffectResult } from './shared/AreaEffectSaveFlow.utils.js';

// Ownership: this lane covers the PURE display-state edges of
// renderBody/renderActions — result-row formatting (wording, roll
// arithmetic, dismissed rows), the rangeFeet/featureName prop
// interpolation, the processing-gate button states, and the action-button
// lifecycle. Cancel/overlay close → base lane; Back write-inertness and all
// apply flows → handlers lane; save-result/dismissed seams → saveResult /
// save-dismissed lanes; real-base end-to-end flows (pending rows, resolved
// note, Done) → .multi-target lane. No service-mock resets are needed: no
// test here touches the mocked write surface — the vi.mock factories below
// exist purely to keep the component's import graph light and deterministic.

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin1', type: 'npc', saveBonuses: { con: 2 } },
        { name: 'Orc Warrior', type: 'npc', saveBonuses: { con: 4 } },
        { name: 'Elf Mage', type: 'player', saveBonuses: { con: 1 } },
    ],
};

const BLENDED = { key: 'blinded', label: 'Blinded', condition: 'blinded' };

// The base mock renders the real featureName header and wires onClose, then
// hands the captured renderBody/renderActions to tests via direct invocation.
// ctx.selectedEffect mirrors the component's extraState exactly like the real
// base (AreaEffectTargetModalBase spreads ...extraState into ctx), so tests
// that need a non-empty effect label drive a real click first.
vi.mock('./shared/AreaEffectTargetModalBase.jsx', () => ({
    default: vi.fn(({ renderBody, renderActions, featureName, icon, onClose, extraState, combatSummary }) => {
        const ctx = {
            selected: new Set(),
            processing: false,
            results: [],
            pendingPrompts: [],
            eligibleTargets: [],
            toggleTarget: vi.fn(),
            handleApply: vi.fn(),
            selectedEffect: extraState?.selectedEffect ?? null,
            allResolved: false,
            setProcessing: vi.fn(),
            setResults: vi.fn(),
            setPendingPrompts: vi.fn(),
            combatSummary: combatSummary || baseCombatSummary,
        };

        return (
            <div data-testid="area-effect-modal-base" className="sp-overlay" onClick={onClose}>
                <div className="sp-modal" onClick={(e) => e.stopPropagation()}>
                    <div className="sp-header">
                        <i className={icon}></i> {featureName}
                    </div>
                    <div className="sp-body">
                        {renderBody ? renderBody(ctx) : null}
                    </div>
                    <div className="sp-actions" data-testid="sp-actions">
                        {renderActions ? renderActions(ctx) : null}
                    </div>
                </div>
            </div>
        );
    }),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => 'test-guid-123'),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/spells/blindnessDeafnessHandler.js', () => ({
    handle: vi.fn(),
    getEffectOptions: vi.fn(() => [
        BLENDED,
        { key: 'deafened', label: 'Deafened', condition: 'deafened' },
    ]),
}));

import AreaEffectTargetModalBase from './shared/AreaEffectTargetModalBase.jsx';

// Fresh props (and fresh onClose) per call — never a shared frozen fixture.
function makeProps(overrides = {}) {
    return {
        combatSummary: baseCombatSummary,
        attackerName: 'Witch1',
        attackerPos: { gridX: 10, gridY: 10 },
        saveDc: 14,
        campaignName: 'test-campaign',
        mapData: null,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Blindness/Deafness',
        rangeFeet: 120,
        ...overrides,
    };
}

// Mounts the modal once and returns the render functions the component passed
// to the base, together with the props (for the onClose spy).
function capture(props = makeProps()) {
    render(<BlindnessDeafnessModal {...props} />);
    const passed = AreaEffectTargetModalBase.mock.calls.at(-1)[0];
    return { props, renderBody: passed.renderBody, renderActions: passed.renderActions };
}

// Like capture(), but first selects Blinded through a REAL click so the
// component's effectLabel state matches ctx (the faithful production flow —
// renderBody interpolates the effect label from component state, never from
// ctx). Returns the LATEST render functions: the click re-rendered the base.
function captureAfterEffectSelection(props = makeProps()) {
    render(<BlindnessDeafnessModal {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Blinded/ }));
    const passed = AreaEffectTargetModalBase.mock.calls.at(-1)[0];
    return { renderBody: passed.renderBody, renderActions: passed.renderActions };
}

function makeProcessingCtx(overrides = {}) {
    return {
        selectedEffect: BLENDED,
        processing: true,
        results: [],
        pendingPrompts: [],
        allResolved: false,
        selected: new Set(),
        eligibleTargets: [],
        toggleTarget: vi.fn(),
        handleApply: vi.fn(),
        setProcessing: vi.fn(),
        setResults: vi.fn(),
        setPendingPrompts: vi.fn(),
        combatSummary: baseCombatSummary,
        ...overrides,
    };
}

describe('BlindnessDeafnessModal edge cases', () => {
    // ── renderBody — processing result row formatting ──

    it('formats result rows — Failed/Saved wording, roll arithmetic, bonus segment only when nonzero', () => {
        const { renderBody } = captureAfterEffectSelection();
        const { container } = render(
            <div>{renderBody(makeProcessingCtx({
                results: [
                    { targetName: 'Goblin1', success: false, roll: 1, total: 3, saveBonus: 2 },
                    { targetName: 'Orc Warrior', success: true, roll: 15, total: 19, saveBonus: 4 },
                    { targetName: 'Elf Mage', success: true, roll: 15, total: 15, saveBonus: 0 },
                ],
            }))}</div>
        );

        expect(container).toHaveTextContent('Resolving CON saving throws (DC 14) for Blinded');
        expect(container).toHaveTextContent('Goblin1: Failed — Blinded! (Roll: 1 +2 = 3)');
        expect(container).toHaveTextContent('Orc Warrior: Saved — unaffected (Roll: 15 +4 = 19)');
        // The +bonus segment is omitted entirely at zero — never "+0".
        expect(container).toHaveTextContent('Elf Mage: Saved — unaffected (Roll: 15 = 15)');
    });

    it('renders a dismissed result as "Save dismissed — unaffected" with no roll arithmetic', () => {
        const { renderBody } = capture();
        // The dismissed row is the only production path whose roll is not a
        // number (dismissedNoEffectResult ships roll: null) — the renderer
        // must show the honest neutral line with no "(Roll: …)" segment.
        const { container } = render(
            <div>{renderBody(makeProcessingCtx({
                results: [dismissedNoEffectResult('Elf Mage')],
            }))}</div>
        );

        expect(container).toHaveTextContent('Elf Mage: Save dismissed — unaffected');
        expect(container.textContent).not.toContain('Roll:');
    });

    // ── renderBody — target selection copy (custom rangeFeet) ──

    it('interpolates the rangeFeet prop into the target-selection instruction', () => {
        // A non-default rangeFeet: a hardcoded 120 would not pass.
        const { renderBody } = captureAfterEffectSelection(makeProps({ rangeFeet: 60 }));
        const { container } = render(
            <div>{renderBody(makeProcessingCtx({
                processing: false,
                selected: new Set(['Goblin1']),
                eligibleTargets: baseCombatSummary.creatures,
            }))}</div>
        );

        expect(container).toHaveTextContent(
            'Select a creature within 60 feet. It must make a CON saving throw (DC 14) or be affected.'
        );
    });

    // ── renderActions — terminal and disabled states ──

    it('processing gate: no action buttons while prompts are pending; exactly one enabled Done once all resolved, and Done closes', () => {
        const { props, renderActions } = capture();

        const pending = render(
            <div>{renderActions(makeProcessingCtx({
                pendingPrompts: [{ promptId: 'prompt-1', targetName: 'Elf Mage' }],
                allResolved: false,
            }))}</div>
        );
        expect(pending.container.querySelectorAll('button').length).toBe(0);

        const resolved = render(<div>{renderActions(makeProcessingCtx({ allResolved: true }))}</div>);
        const buttons = within(resolved.container).queryAllByRole('button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]).toHaveTextContent('Done');
        expect(buttons[0]).toBeEnabled();

        fireEvent.click(buttons[0]);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    it('disables the roll button with zero targets selected and it stays inert', () => {
        const handleApply = vi.fn();
        const { renderActions } = capture();
        const { container } = render(
            <div>{renderActions(makeProcessingCtx({ processing: false, selected: new Set(), handleApply }))}</div>
        );

        const rollBtn = within(container).getByRole('button', { name: 'Blindness/Deafness (0 targets)' });
        expect(rollBtn).toBeDisabled();
        fireEvent.click(rollBtn);
        expect(handleApply).not.toHaveBeenCalled();
    });

    it('action buttons follow the selection lifecycle: Cancel only, then Roll/Back/Cancel, and Back returns to Cancel only', () => {
        capture();
        const actionLabels = () =>
            within(screen.getByTestId('sp-actions')).queryAllByRole('button').map(b => b.textContent.trim());

        expect(actionLabels()).toEqual(['Cancel']);

        // Button accessible name is "Blinded Target is blinded" (strong + span).
        fireEvent.click(screen.getByRole('button', { name: /Blinded/ }));
        expect(actionLabels()).toEqual(['Blindness/Deafness (0 targets)', 'Back', 'Cancel']);

        fireEvent.click(within(screen.getByTestId('sp-actions')).getByRole('button', { name: 'Back' }));
        expect(screen.getByText('Choose an effect for the target:')).toBeInTheDocument();
        expect(actionLabels()).toEqual(['Cancel']);
    });

    // ── custom featureName passthrough ──

    it('uses the featureName prop in the roll button label', () => {
        render(<BlindnessDeafnessModal {...makeProps({ featureName: 'Custom Effect' })} />);
        fireEvent.click(screen.getByRole('button', { name: /Deafened/ }));

        expect(within(screen.getByTestId('sp-actions')).getByRole('button', {
            name: 'Custom Effect (0 targets)',
        })).toBeInTheDocument();
    });
});
