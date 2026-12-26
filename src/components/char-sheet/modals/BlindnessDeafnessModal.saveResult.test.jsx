// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import BlindnessDeafnessModal from './BlindnessDeafnessModal.jsx';

// Ownership: this lane owns the handleSaveResultOverride seam ONLY — the
// promptId guards, condition application on a failed player save (full write
// contract incl. the repeat-save marker merge), the ?? 0 zero-fill for
// missing roll fields, the landed-guard on the marker write (no marker
// without a landed condition), the same-flush claim guard, and exact ctx
// results/prompt bookkeeping (including removing only the matching pending
// prompt).
// Base render/click → base .test.jsx lane; renderBody/renderActions display
// edges + Cancel-exclusivity → .edge-cases.test.jsx lane; handleApplyOverride
// roll/apply/back deep write contracts (sendSaveResult full payload,
// persistAndNotify event, Cancel/Back write-inertness) → .handlers.test.jsx
// lane.
// (This lane formerly carried the full mockState backfill and a dead
// `export { mockState }` — stripped per the handlers-lane recommendation.
// Selection is driven through a real click on the Blinded/Deafened button so
// the component's own setSelectedEffect updates extraState: unlike the apply
// seam, handleSaveResultOverride closes over the component's selectedEffect
// STATE (not ctx.selectedEffect), so arming the seam legitimately requires a
// re-render with the selection in place. Nothing else is shared cross-mock.)
// 2026-12-11 trim: the [BLENDED, DEAFENED] pair at the resolve seam is ONE
// run — the seam passes selectedEffect opaquely into the shared, data-driven
// applyConditionConsequence/logSaveEntry (no effect-dependent branch exists),
// so the pair exercised identical code (handlers lane verified the same and
// trimmed its pair). The two success-lane runs merged into one exact-shape
// run: bonus: 0 pins zero pass-through here, bonus: 1 is pinned by the failed-
// save contract below. All inert cases arm an effect so a guard-reordering
// bug that applies a condition before the pending check is caught.
// 2026-12-25 pass: the missing-fields test re-scoped to its UNIQUE contract
// (?? 0 zero-fill + the landed-guard-OFF marker branch); the apply/drain/
// no-formula pins it repeated are carried by the failed-save contract above.

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin1', type: 'npc', saveBonuses: { con: 2 } },
        { name: 'Orc Warrior', type: 'npc', saveBonuses: { con: 4 } },
        { name: 'Elf Mage', type: 'player', saveBonuses: { con: 1 } },
    ],
};

const BLENDED = { key: 'blinded', label: 'Blinded', condition: 'blinded' };
const DEAFENED = { key: 'deafened', label: 'Deafened', condition: 'deafened' };

// Base mock mirrors the real base: selection lives in the component's
// extraState, and the seam props (handleSaveResultOverride) are captured
// from the props object the component passes down.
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
    getEffectOptions: vi.fn(() => [BLENDED, DEAFENED]),
}));

import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as conditionSaveService from '../../../services/combat/conditions/conditionSaveService.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import utils from '../../../services/ui/utils.js';
import AreaEffectTargetModalBase from './shared/AreaEffectTargetModalBase.jsx';

// Dead-lane resurrection guard (2026-12-03): the `blindnessDeafness_<cond>`
// victim flag had ZERO readers app-wide, so the modal's apply write (and the
// listener's null follow-up) were deleted. No resolve path may write it.
function expectNoDeadFlagWrites() {
    expect(runtimeState.setRuntimeValue.mock.calls
        .filter(([, key]) => String(key).startsWith('blindnessDeafness_')))
        .toEqual([]);
}

// Fresh props (and fresh onClose) per call — never a shared fixture.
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

function getSaveResultFn() {
    const seam = AreaEffectTargetModalBase.mock.calls.at(-1)[0].handleSaveResultOverride;
    expect(seam).toBeTypeOf('function');
    return seam;
}

// Mounts and arms the seam by clicking the effect button — the component's
// setSelectedEffect then flows through extraState into the seam's closure
// (handleSaveResultOverride reads selectedEffect STATE, not ctx).
function mountWithEffectSelected(effect) {
    render(<BlindnessDeafnessModal {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(effect.label, 'i') }));
    return getSaveResultFn();
}

// ctx for direct seam invocation. The component calls the ctx setters with
// updater functions, so the mock applies them to a live state object the
// tests assert against exactly.
function makeCtx(overrides = {}) {
    // Seed the live state from the SAME arrays the ctx exposes, so updater
    // calls run against what the component actually sees.
    const initialResults = overrides.results ?? [];
    const initialPending = overrides.pendingPrompts ?? [{ promptId: 'test-guid-123', targetName: 'Elf Mage' }];
    const state = {
        results: initialResults,
        pendingPrompts: initialPending,
    };
    const ctx = {
        selectedEffect: BLENDED,
        processing: true,
        combatSummary: baseCombatSummary,
        results: initialResults,
        pendingPrompts: initialPending,
        allResolved: false,
        selected: new Set(),
        eligibleTargets: [],
        toggleTarget: vi.fn(),
        handleApply: vi.fn(),
        setProcessing: vi.fn(),
        setResults: vi.fn((fn) => { state.results = fn(state.results); }),
        setPendingPrompts: vi.fn((fn) => { state.pendingPrompts = fn(state.pendingPrompts); }),
        ...overrides,
    };
    return { ctx, state };
}

function saveResultEvent(detail) {
    return { detail };
}

// The full write surface this seam can touch — used to prove inertness.
function expectNoSeamWrites(ctx) {
    expect(ctx.setProcessing).not.toHaveBeenCalled();
    expect(ctx.setResults).not.toHaveBeenCalled();
    expect(ctx.setPendingPrompts).not.toHaveBeenCalled();
    expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();
    expect(diceRoller.rollD20).not.toHaveBeenCalled();
}

describe('BlindnessDeafnessModal handleSaveResultOverride seam', () => {
    beforeEach(() => {
        diceRoller.rollD20.mockReturnValue(15);
        utils.guid.mockReturnValue('test-guid-123');
        runtimeState.getRuntimeValue.mockReturnValue(null);
    });

    afterEach(() => {
        // mockReset (not clearAllMocks) so return stubs cannot leak across
        // tests. AreaEffectTargetModalBase and getEffectOptions are
        // deliberately NOT reset — their mock rendering/stubs live in the
        // vi.mock factories and must survive.
        diceRoller.rollD20.mockReset();
        utils.guid.mockReset();
        runtimeState.getRuntimeValue.mockReset();
        runtimeState.setRuntimeValue.mockReset();
        expirations.addExpiration.mockReset();
        conditionSaveService.addCondition.mockReset();
        logService.addEntry.mockReset();
        savePromptService.sendSavePrompt.mockReset();
        savePromptService.sendSaveResult.mockReset();
    });

    // ── failed player save — full write contract ──

    // One run for both effects: the shared apply/log lane is data-driven —
    // conditionDef/effect flow through opaquely, so blinded and deafened hit
    // byte-identical code (verified 2026-12-11; DEAFENED would add nothing).
    it('applies the exact blinded write contract and resolves only the matching prompt when the player save fails', () => {
        const effect = BLENDED;
        const saveResultFn = mountWithEffectSelected(effect);
        // A distinct summary object proves the seam forwards the ctx's
        // combatSummary by identity, not a deep-equal copy.
        const combatSummary = { creatures: [...baseCombatSummary.creatures] };
        const otherPrompt = { promptId: 'other-prompt', targetName: 'Goblin1' };
        const { ctx, state } = makeCtx({
            combatSummary,
            pendingPrompts: [{ promptId: 'test-guid-123', targetName: 'Elf Mage' }, otherPrompt],
        });
        // The condition-commit lane (mocked addCondition below) lands the
        // condition + {dc, ability} meta in production; seed the store so
        // the B/D repeat-save marker merge (owner ruling 2026-12-18) sees
        // the landed condition and merges beside the existing meta.
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'Elf Mage' && key === 'activeConditions') return ['blinded'];
            if (name === 'Elf Mage' && key === 'activeConditionMeta') return { blinded: { dc: 14, ability: 'CON' } };
            return null;
        });

        act(() => {
            saveResultFn(saveResultEvent({
                promptId: 'test-guid-123',
                success: false,
                roll: 3,
                total: 4,
                saveBonus: 1,
            }), ctx);
        });

        expect(conditionSaveService.addCondition).toHaveBeenCalledWith({
            combatSummary,
            creatureName: 'Elf Mage',
            conditionDef: effect,
            dc: 14,
            ability: 'CON',
            getRuntimeValue: runtimeState.getRuntimeValue,
            setRuntimeValue: runtimeState.setRuntimeValue,
            campaignName: 'test-campaign',
            playerStats: undefined,
        });
        // Same-object identity through the seam, not structural copies.
        expect(conditionSaveService.addCondition.mock.calls[0][0].combatSummary).toBe(combatSummary);
        expect(conditionSaveService.addCondition.mock.calls[0][0].conditionDef).toBe(effect);
        // B/D repeat-save marker (owner ruling 2026-12-18): the FLIP of the
        // old "resolve seam makes NO direct runtime write" pin — that pin
        // guarded the DEAD victim-flag lane (zero readers, deleted
        // 2026-12-03). This marker is NOT dead: the turn-end consumer
        // (blindnessDeafnessService) + both gated badge-click faces read it.
        // The meta merge preserves the {dc, ability} stamp the condition-
        // commit lane wrote.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Elf Mage', 'activeConditionMeta', {
            blinded: { dc: 14, ability: 'CON', repeatSave: { source: 'Witch1', featureName: 'Blindness/Deafness' } },
        }, 'test-campaign');
        expectNoDeadFlagWrites();
        // LANE G1 (owner ruling D4=A 2026-11-29): '1 minute' disk row,
        // c:false ⇒ rounds:10 + DERIVED until:'combat' (see handlers lane
        // for the full drain matrix).
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'Witch1',
            targetName: 'Elf Mage',
            effects: [{ type: 'condition', condition: effect.condition }],
            campaignName: 'test-campaign',
            rounds: 10,
            until: 'combat',
        });
        expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'condition',
            action: 'applied',
            characterName: 'Elf Mage',
            condition: effect.label,
            dc: 14,
            ability: 'CON',
            sourceName: 'Witch1',
            timestamp: expect.any(Number),
        });
        expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'roll',
            name: 'Blindness/Deafness',
            characterName: 'Elf Mage',
            rollType: 'save',
            attackerName: 'Witch1',
            targetName: 'Elf Mage',
            saveDc: 14,
            saveType: 'CON',
            saveResult: 'failure',
            total: 4,
            rolls: [3],
            bonus: 1,
            timestamp: expect.any(Number),
        });
        // Exactly the two log entries — condition application + roll.
        expect(logService.addEntry).toHaveBeenCalledTimes(2);
        expect(state.results).toEqual([
            { targetName: 'Elf Mage', success: false, roll: 3, total: 4, saveBonus: 1 },
        ]);
        // Only the matching prompt is removed; others survive untouched.
        expect(state.pendingPrompts).toEqual([otherPrompt]);
    });

    // ── successful player save ──

    it('logs the successful save exactly once on the honest lane — zero bonus passes through, no condition writes', () => {
        const saveResultFn = mountWithEffectSelected(BLENDED);
        const { ctx, state } = makeCtx();

        act(() => {
            saveResultFn(saveResultEvent({
                promptId: 'test-guid-123',
                success: true,
                roll: 14,
                total: 14,
                saveBonus: 0,
            }), ctx);
        });

        expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // The player already rolled — the seam never re-rolls or re-sends.
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
        expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();
        // The exact-shape match pins the honest save-lane row (saving target
        // as actor, rollType 'save', NO formula string — the relabel in
        // bug-setconditionmodal-saves-logged-as-caster-damage-rolls) AND the
        // zero-bonus pass-through. (bonus: 1 pass-through is pinned by the
        // failed-save contract above.)
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'roll',
            name: 'Blindness/Deafness',
            characterName: 'Elf Mage',
            rollType: 'save',
            attackerName: 'Witch1',
            targetName: 'Elf Mage',
            saveDc: 14,
            saveType: 'CON',
            saveResult: 'success',
            total: 14,
            rolls: [14],
            bonus: 0,
            timestamp: expect.any(Number),
        });
        expect(state.results).toEqual([
            { targetName: 'Elf Mage', success: true, roll: 14, total: 14, saveBonus: 0 },
        ]);
        expect(state.pendingPrompts).toEqual([]);
    });

    // ── guard returns: invalid events are fully inert ──

    const inertEventCases = [
        { title: 'detail is missing', detail: null },
        { title: 'detail lacks a promptId', detail: { success: false, roll: 3, total: 4, saveBonus: 1 } },
        { title: 'promptId matches no pending prompt', detail: { promptId: 'unknown-prompt', success: false, roll: 3, total: 4, saveBonus: 1 } },
    ];

    inertEventCases.forEach(({ title, detail }) => {
        it(`is completely inert when ${title}`, () => {
            // Armed with an effect selected: proves the guards fire BEFORE any
            // condition apply — inertness is not an artifact of a null effect.
            const saveResultFn = mountWithEffectSelected(BLENDED);
            const { ctx, state } = makeCtx();

            act(() => {
                saveResultFn(saveResultEvent(detail), ctx);
            });

            expectNoSeamWrites(ctx);
            // The seeded pending prompt survives unresolved.
            expect(state.pendingPrompts).toEqual([{ promptId: 'test-guid-123', targetName: 'Elf Mage' }]);
            expect(state.results).toEqual([]);
        });
    });

    // ── fallbacks and honest save-row attribution ──

    it('zero-fills missing roll fields on the failed-save path and stamps no repeat-save marker when the condition did not land', () => {
        const saveResultFn = mountWithEffectSelected(BLENDED);
        const { ctx, state } = makeCtx();

        act(() => {
            saveResultFn(saveResultEvent({
                promptId: 'test-guid-123',
                success: false,
            }), ctx);
        });

        // ?? 0 zero-fill into the result row. The failure-commit/drain half
        // of this path (addCondition, expiration, condition+roll rows, prompt
        // drain, no-formula relabel) is pinned in exact shape by the failed-
        // save contract above — the same code path with fuller detail.
        expect(state.results).toEqual([
            { targetName: 'Elf Mage', success: false, roll: 0, total: 0, saveBonus: 0 },
        ]);
        // Landed guard (owner ruling 2026-12-18): the repeat-save marker is
        // stamped ONLY when the condition actually landed. getRuntimeValue
        // is stubbed to return no landed condition here (the immunity/aura-
        // suppression shape), so the marker merge must stay OFF — a marker
        // without a landed condition would be fabricated state. (The landed
        // half is pinned by the failed-save contract above, which also
        // carries the dead blindnessDeafness_* victim-flag fence.)
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // The ?? 0 zero-fill reaches the honest save row too (actor/rollType
        // shape is pinned by the failed-save contract above).
        const row = logService.addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'roll');
        expect(row).toEqual(expect.objectContaining({
            rollType: 'save',
            characterName: 'Elf Mage',
            attackerName: 'Witch1',
            saveResult: 'failure',
            total: 0,
            rolls: [0],
            bonus: 0,
        }));
    });

    it('two matching save-results in ONE flush resolve ONCE (fixpass#515 FACE-1): the duplicate dies at the claim guard before any write', () => {
        const effect = BLENDED;
        const saveResultFn = mountWithEffectSelected(effect);
        const { ctx, state } = makeCtx();

        const event = saveResultEvent({
            promptId: 'test-guid-123',
            success: false,
            roll: 3,
            total: 4,
            saveBonus: 1,
        });

        act(() => {
            saveResultFn(event, ctx);
            // The second dispatch of the ONE flush shares the SAME stale ctx
            // snapshot (React has not re-rendered) — without the claim guard
            // it passes the same findIndex and double-resolves. This is the
            // exact production same-flush shape (fixpass#507 idiom).
            saveResultFn(event, ctx);
        });

        // Resolved EXACTLY once: one apply, one expiration clock, one log
        // pair, one result row, one drain.
        expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(1);
        expect(conditionSaveService.addCondition.mock.calls[0][0].conditionDef).toBe(effect);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(logService.addEntry.mock.calls.filter(c => c[1]?.type === 'condition')).toHaveLength(1);
        expect(logService.addEntry.mock.calls.filter(c => c[1]?.type === 'roll')).toHaveLength(1);
        expect(state.results).toHaveLength(1);
        expect(state.pendingPrompts).toHaveLength(0);
    });
});
