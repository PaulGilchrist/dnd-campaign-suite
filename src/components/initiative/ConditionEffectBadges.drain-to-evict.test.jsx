// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:44:49
// Drain-to-evict contract of the targetEffects bucket (backlog 2026-12-01 run
// G): removing the LAST row via a badge × must DELETE the campaign key
// (deleteRuntimeKey → server DELETE + null echo) instead of POSTing an empty
// `[]` ghost bucket that survives until an Admin Clear. Mirrors
// setSavePromptBucket (services/automation/common/savePrompt.js). THIS file
// owns the component-level DRAINED half of the empty-vs-non-empty write
// routing for BOTH representative removal arms — the audit-logged
// target_effect arm and the audit-silent remove_derived arm (each: exactly
// one deleteRuntimeKey('campaign','targetEffects') and NO setRuntimeValue
// for that key). The NON-EMPTY half (survivors ⇒ whole-bucket POST, zero
// deleteRuntimeKey churn) is owned by targetEffectsBucket.test.js (the
// canonical writer, both halves) plus the removal-dispatch siblings whose
// runtime-store mocks structurally exclude deleteRuntimeKey:
// .target-effect-removal.test.jsx (byte-exact survivor payloads via decoys
// + the audit row) and .effect-removal.test.jsx (derived/composite arms).
// The hp-max-reduce leaf's drain is pinned in hpMaxReduceManualEnd.test.js.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({})),
}));

vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));

const CREATURE = 'Alice';
const CAMPAIGN = 'test-campaign';

function renderWithEffects(targetEffects, computeOverrides = {}) {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'targetEffects') return targetEffects;
        return null;
    });
    computeConditionEffects.mockReturnValue({ ...computeOverrides });
    render(
        <ConditionEffectBadges
            conditions={[]}
            targetEffects={targetEffects}
            creatureName={CREATURE}
            campaignName={CAMPAIGN}
            isLocalhost={true}
        />
    );
}

describe('ConditionEffectBadges - targetEffects drain-to-evict', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('removing the LAST row via the target_effect arm DELETEs the key, never POSTs []', () => {
        const last = { target: CREATURE, effect: 'sanctuary', source: 'Cleric' };
        renderWithEffects([last]);

        const removeBtns = screen.getAllByTitle('Remove effect');
        expect(removeBtns).toHaveLength(1);
        fireEvent.click(removeBtns[0]);

        expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledTimes(1);
        expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        // Drain must not ALSO write the bucket — no `[]`, no second write.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // The audit row stays byte-identical on the evict branch.
        expect(logConditionEvent).toHaveBeenCalledTimes(1);
        expect(logConditionEvent).toHaveBeenCalledWith({
            campaignName: CAMPAIGN,
            action: 'target-effect-removed',
            creatureName: CREATURE,
            conditionLabel: 'Sanctuary',
        });
    });

    it('remove_derived draining the bucket evicts the key (and stays audit-silent)', () => {
        renderWithEffects(
            [{ target: CREATURE, effect: 'blur', source: 'Mage' }],
            { noAdvantageAgainst: true }
        );

        const removeBtns = screen.getAllByTitle('Remove effect');
        expect(removeBtns).toHaveLength(1);
        fireEvent.click(removeBtns[0]);

        expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledTimes(1);
        expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // Derived lanes keep their audit-silence contract on the evict branch.
        expect(logConditionEvent).not.toHaveBeenCalled();
    });
});