// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
//
// Overlay lane of AOEConditionModal.jsx: the render switch (targetName starts with
// 'overlay-' AND activeOverlay set → AreaEffectTargetModalBase, else the selection
// UI) and the three override seams — handleApplyOverride / handleSaveResultOverride /
// handleSaveDismissedOverride — which write the BASE ctx instead of local state so
// the base's all-resolved gate still drains (two-homes-of-state). This lane is the
// ONLY executable coverage of those seams; adjacent overlay faces live in siblings
// (results-face.test.jsx — processing-face equations via the same stub harness;
// retire-echo.test.jsx — real-base cleared-face drain; the selection-lane dismiss
// leg is save-dismissed.test.jsx). Determinism: no Math.random spies (save-flow
// doctrine — React internals consume randomness during clicks); NPC failure is
// engineered via an always-fail DC. The save-resolution business semantics the
// seams delegate to are pinned by save-flow.test.jsx, not re-asserted here.
//
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AOEConditionModal from './AOEConditionModal.jsx';

// ── Mocked modules ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

// Keep the real expirationQueue (needs getCurrentCombatRound) inert — clock CONTENT is
// asserted by AOEConditionModal.expiry.test.jsx, not here.
vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

// The base renders inside a map/selection context far too heavy for this lane.
// Stub it as the contract it is: forwarded display props plus the Apply button that
// feeds the modal its selection context (exactly what the real base does on click).
// The modal's own eligibleTargets gate imports the shared trap core
// (TRAP_BLOCKING_EFFECTS / trapEffectBlocksAttack) from this module, so keep the
// real exports via importOriginal and stub ONLY the component.
const { overlayHarness } = vi.hoisted(() => ({
    overlayHarness: { props: null, ctx: null },
}));

vi.mock('./AreaEffectTargetModalBase.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        default: function MockAreaEffectTargetModalBase(props) {
            overlayHarness.props = props;
            return (
                <div data-testid="area-effect-target-modal-base">
                    <div data-testid="feature-name">{props.featureName}</div>
                    <div data-testid="save-type">{props.saveType}</div>
                    <div data-testid="save-dc">{props.saveDc}</div>
                    <button
                        data-testid="apply-btn"
                        onClick={() => props.handleApplyOverride(overlayHarness.ctx)}
                        type="button"
                    >
                        Apply
                    </button>
                </div>
            );
        },
    };
});

// Re-import mocked modules
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';

// ── Test fixtures ──

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = {
    name: 'Blinding Darkness',
};

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { con: 0 } },
        { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 22, saveBonuses: { con: 2 } },
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { con: 1 } },
    ],
};

const baseEffects = [{ type: 'blinded', condition: 'blinded' }];

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName,
        saveType: 'CON',
        saveDc: 12,
        effects: baseEffects,
        conditionLabel: 'Blinded',
        onClose: vi.fn(),
        ...overrides,
    };
}

function overlayProps(overrides = {}) {
    return makeProps({
        playerStats: { ...basePlayerStats, targetName: 'overlay-123' },
        activeOverlay: { name: 'TestOverlay' },
        ...overrides,
    });
}

// Minimal stand-in for the base's selection context (the ctx the real base builds and
// passes into handleApplyOverride / handleSaveResultOverride / handleSaveDismissedOverride).
function makeCtx(selectedNames) {
    const ctx = {
        selected: new Set(selectedNames),
        pendingPrompts: [],
        results: [],
        setProcessing: vi.fn(),
        setResults: update => { ctx.results = typeof update === 'function' ? update(ctx.results) : update; },
        setPendingPrompts: update => { ctx.pendingPrompts = typeof update === 'function' ? update(ctx.pendingPrompts) : update; },
    };
    return ctx;
}

// ── Tests ──

describe('AOEConditionModal Overlay', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        overlayHarness.props = null;
        overlayHarness.ctx = null;
        getCombatSummary.mockReturnValue(baseCombatSummary);
        getRuntimeValue.mockReturnValue([]);
        setRuntimeValue.mockReturnValue(undefined);
        addEntry.mockResolvedValue(undefined);
        getAllyList.mockReturnValue(null);
    });

    it('renders AreaEffectTargetModalBase only for overlay targets with an active overlay, forwarding feature name, save type and DC', () => {
        const { unmount } = render(<AOEConditionModal {...overlayProps()} />);
        expect(screen.getByTestId('area-effect-target-modal-base')).toBeInTheDocument();
        expect(screen.getByTestId('feature-name')).toHaveTextContent('Blinding Darkness');
        expect(screen.getByTestId('save-type')).toHaveTextContent('CON');
        expect(screen.getByTestId('save-dc')).toHaveTextContent('12');
        unmount();

        // 'overlay-' target WITHOUT an active overlay must fall back to the standard
        // selection UI (second half of the && guard — the non-overlay default is
        // test.jsx's lane, this half is unique here).
        render(<AOEConditionModal {...makeProps({ playerStats: { ...basePlayerStats, targetName: 'overlay-123' } })} />);
        expect(screen.queryByTestId('area-effect-target-modal-base')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Blinding Darkness/ })).toBeInTheDocument();
    });

    it('refuses an empty selection, then routes Apply and the save-result round trip through the override seams into the base context', async () => {
        // DC 21 fails ANY d20 (+0 CON) — the NPC failure is engineered by DC,
        // not by a Math.random spy (save-flow.test.jsx determinism doctrine).
        render(<AOEConditionModal {...overlayProps({ saveDc: 21 })} />);

        // Empty-selection guard (AOEConditionModal.jsx:738): the base gates
        // busy, NOT emptiness — this early return is the only refusal, so a
        // direct empty apply must not fabricate an ability_use row or flip
        // processing (the guard's absence would log a cast that never happened).
        const emptyCtx = makeCtx([]);
        overlayHarness.props.handleApplyOverride(emptyCtx);
        expect(addEntry).not.toHaveBeenCalled();
        expect(emptyCtx.setProcessing).not.toHaveBeenCalled();
        expect(sendSavePrompt).not.toHaveBeenCalled();

        const ctx = makeCtx(['Goblin', 'PlayerAlly']);
        overlayHarness.ctx = ctx;

        await act(async () => {
            fireEvent.click(screen.getByTestId('apply-btn'));
        });

        // Ability use logged once for the overlay lane...
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'Wizard1',
            abilityName: 'Blinding Darkness',
            description: expect.stringContaining('Selecting 2 target'),
        }));
        expect(ctx.setProcessing).toHaveBeenCalledWith(true);

        // ...NPC save auto-resolved into the base ctx (failed → blinded applied)...
        expect(ctx.results.map(r => r.targetName)).toEqual(['Goblin']);
        expect(ctx.results[0].success).toBe(false);
        const goblinWrites = setRuntimeValue.mock.calls.filter(
            call => call[0] === 'Goblin' && call[1] === 'activeConditions'
        );
        expect(goblinWrites).toHaveLength(1);
        expect(goblinWrites[0][2]).toEqual(['blinded']);

        // ...player target prompted and tracked in the base ctx, not resolved locally.
        expect(sendSavePrompt).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            targetName: 'PlayerAlly',
            saveType: 'CON',
            saveDc: 21,
        }));
        expect(ctx.pendingPrompts.map(p => p.targetName)).toEqual(['PlayerAlly']);

        const promptId = ctx.pendingPrompts[0].promptId;

        // Non-matching promptId is ignored (the shared core's membership guard,
        // exercised through the override wiring): nothing written, prompt stays.
        await act(async () => {
            overlayHarness.props.handleSaveResultOverride(
                { detail: { promptId: 'someone-elses-prompt', success: false, roll: 1, total: 1 } },
                ctx
            );
        });
        expect(setRuntimeValue.mock.calls.filter(
            call => call[0] === 'PlayerAlly' && call[1] === 'activeConditions'
        )).toHaveLength(0);
        expect(ctx.pendingPrompts).toHaveLength(1);

        // Matching promptId: condition applied to the ally, save_result logged,
        // and the result record + drained prompt round-trip into the base ctx.
        await act(async () => {
            overlayHarness.props.handleSaveResultOverride(
                { detail: { promptId, success: false, roll: 3, total: 4, saveBonus: 1 } },
                ctx
            );
        });
        const allyWrites = setRuntimeValue.mock.calls.filter(
            call => call[0] === 'PlayerAlly' && call[1] === 'activeConditions'
        );
        expect(allyWrites).toHaveLength(1);
        expect(allyWrites[0][2]).toEqual(['blinded']);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'save_result',
            targetName: 'PlayerAlly',
            success: false,
        }));
        expect(ctx.results.map(r => r.targetName)).toEqual(['Goblin', 'PlayerAlly']);
        expect(ctx.pendingPrompts).toHaveLength(0);
    });

    it('handleSaveDismissedOverride drains the BASE ctx queue with an honest neutral row — no condition, no fabricated save_result (overlay lane never strands)', async () => {
        // The overlay lane's leg of the dismiss-softlock family (2026-11-05
        // sweep): the GM's un-rolled Dismiss never dispatches save-result, so
        // the wrapper must drain the BASE ctx (two-homes-of-state) — wiring it
        // to local useState instead would strand the base's all-resolved gate.
        render(<AOEConditionModal {...overlayProps()} />);
        const ctx = makeCtx(['PlayerAlly']);
        overlayHarness.ctx = ctx;

        await act(async () => {
            fireEvent.click(screen.getByTestId('apply-btn'));
        });
        expect(ctx.pendingPrompts).toHaveLength(1);
        const promptId = ctx.pendingPrompts[0].promptId;

        await act(async () => {
            overlayHarness.props.handleSaveDismissedOverride({ detail: { promptId } }, ctx);
        });

        // Queue drained through the BASE ctx setters...
        expect(ctx.pendingPrompts).toHaveLength(0);
        // ...with the honest neutral row — never a fabricated save verdict.
        expect(ctx.results).toEqual([expect.objectContaining({
            targetName: 'PlayerAlly',
            dismissed: true,
            success: true,
            conditionApplied: false,
        })]);
        // No condition applied; no save_result row; one save_dismissed log row.
        expect(setRuntimeValue.mock.calls.filter(
            call => call[0] === 'PlayerAlly' && call[1] === 'activeConditions'
        )).toHaveLength(0);
        const logged = addEntry.mock.calls.map(c => c[1]);
        expect(logged.some(e => e && e.type === 'save_result')).toBe(false);
        expect(logged.some(e => e && e.type === 'automation' && e.automationType === 'save_dismissed')).toBe(true);
    });

    it('resolved note renders via scoped classes only — no inline style (no-inline-styles convention)', () => {
        // fix#313 recipe pin: the former style={{ marginTop: '8px' }} static on
        // renderBody's allResolved arm is now .aoe-condition-resolved-note in
        // AOEConditionModal.css; the base reuses sp-* family tokens unchanged.
        // Drives the arm through the harness-captured renderBody prop — the only
        // executable route to it in this lane (the real base is stubbed here).
        render(<AOEConditionModal {...overlayProps()} />);
        const { renderBody } = overlayHarness.props;
        const ctx = makeCtx([]);
        Object.assign(ctx, {
            processing: true,
            allResolved: true,
            selected: new Set(),
            eligibleTargets: [],
            toggleTarget: vi.fn(),
        });
        const positive = render(<div>{renderBody(ctx)}</div>);

        const note = screen.getByText('All targets resolved.');
        expect(note.classList.contains('sp-note')).toBe(true);
        expect(note.classList.contains('aoe-condition-resolved-note')).toBe(true);
        expect(note.getAttribute('style')).toBeNull();
        positive.unmount();

        // Negative: on the still-pending arm (processing, not allResolved) the
        // note must stay conditional — never render unconditionally.
        render(<div>{renderBody({ ...ctx, allResolved: false })}</div>);
        expect(screen.queryByText('All targets resolved.')).not.toBeInTheDocument();
    });
});
