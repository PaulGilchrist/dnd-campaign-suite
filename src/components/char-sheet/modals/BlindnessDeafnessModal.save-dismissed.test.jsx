// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:13:30
// BlindnessDeafnessModal — handleSaveDismissedOverride seam (save-dismissed
// sweep family, 2026-11-05). The base's processing view has NO buttons until
// allResolved (results.length >= selected), and resolution ran solely off
// save-result — a GM Dismiss on the un-rolled prompt stranded that buttonless
// freeze forever. The consumer now drains the broadcast with a neutral
// "dismissed — unaffected" row + save_dismissed log row (no condition ever
// applied — the real condition-write path, applyConditionConsequence, is
// mocked and asserted inert; the retired conditionSaveService/expirations
// mock pair guarded modules this component no longer imports). The base's
// own event forwarding/lifetime is pinned in
// AreaEffectTargetModalBase.save-dismissed.test.jsx; this lane owns the
// consumer's drain semantics. Harness idiom mirrors
// BlindnessDeafnessModal.saveResult.test.jsx (mocked base, live-state seam).
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import BlindnessDeafnessModal from './BlindnessDeafnessModal.jsx';

const baseCombatSummary = {
    creatures: [
        { name: 'Elf Mage', type: 'player', saveBonuses: { con: 1 } },
    ],
};

const BLENDED = { key: 'blinded', label: 'Blinded', condition: 'blinded' };
const DEAFENED = { key: 'deafened', label: 'Deafened', condition: 'deafened' };
const PROMPT_ID = 'bd-dismiss-prompt-1';

vi.mock('./shared/AreaEffectTargetModalBase.jsx', () => ({
    default: vi.fn(() => <div data-testid="area-effect-modal-base" />),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

// The component's ONLY condition-write path (applyConditionConsequence) —
// mocking the module it actually imports is what makes the "no condition
// applied" assertions below load-bearing.
vi.mock('../../../services/automation/common/savePromptConsequence.js', () => ({
    buildConditionConsequence: vi.fn(),
    applyConditionConsequence: vi.fn(),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => PROMPT_ID),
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
import * as logService from '../../../services/ui/logService.js';
import { applyConditionConsequence } from '../../../services/automation/common/savePromptConsequence.js';
import AreaEffectTargetModalBase from './shared/AreaEffectTargetModalBase.jsx';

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

function getDismissSeam() {
    render(<BlindnessDeafnessModal {...makeProps()} />);
    const seam = AreaEffectTargetModalBase.mock.calls.at(-1)[0].handleSaveDismissedOverride;
    expect(seam).toBeTypeOf('function');
    return seam;
}

function makeLiveCtx(initialPending = [{ promptId: PROMPT_ID, targetName: 'Elf Mage' }]) {
    const state = { results: [], pendingPrompts: initialPending };
    const ctx = {
        processing: true,
        combatSummary: baseCombatSummary,
        get results() { return state.results; },
        get pendingPrompts() { return state.pendingPrompts; },
        setProcessing: vi.fn(),
        setResults: vi.fn((fn) => { state.results = fn(state.results); }),
        setPendingPrompts: vi.fn((fn) => { state.pendingPrompts = fn(state.pendingPrompts); }),
    };
    return { ctx, state };
}

describe('BlindnessDeafnessModal handleSaveDismissedOverride seam', () => {
    beforeEach(() => {
        runtimeState.getRuntimeValue.mockReturnValue(null);
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('a matching promptId drains neutral: no condition, save_dismissed row, dismissed result row appended, pending emptied', () => {
        const seam = getDismissSeam();
        const { ctx, state } = makeLiveCtx();

        seam({ detail: { promptId: PROMPT_ID, targetName: 'Elf Mage' } }, ctx);

        // The drain must never touch the condition-write path or runtime state.
        expect(applyConditionConsequence).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'save_dismissed',
            automationDetail: 'save_dismissed',
            characterName: 'Witch1',
            abilityName: 'Blindness/Deafness',
            targetName: 'Elf Mage',
        }));
        expect(state.pendingPrompts).toHaveLength(0);
        expect(state.results).toHaveLength(1);
        expect(state.results[0]).toMatchObject({ targetName: 'Elf Mage', success: true, dismissed: true });
    });

    it('an unmatched dismissed event is inert — wrong promptId or already-drained queue: no writes, no log row, pending untouched', () => {
        const seam = getDismissSeam();
        const { ctx, state } = makeLiveCtx();

        // Wrong promptId against a live pending row…
        seam({ detail: { promptId: 'not-my-prompt' } }, ctx);
        // …and the right promptId against an empty (already-drained) queue.
        seam({ detail: { promptId: PROMPT_ID } }, { ...ctx, pendingPrompts: [] });

        expect(ctx.setResults).not.toHaveBeenCalled();
        expect(ctx.setPendingPrompts).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(state.pendingPrompts).toHaveLength(1);
    });
});