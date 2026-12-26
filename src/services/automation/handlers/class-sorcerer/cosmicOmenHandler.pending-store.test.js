// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-065 integration regression: the producer (cosmicOmenHandler) and the
// d20RollComputation consumer lanes must share ONE canonical runtime store —
// characterKey 'cosmicOmen', propertyName 'cosmicOmenPendingBonus', JSON shape
// {value:number, type:'Weal'|'Woe'}. The old defect wrote the pending under the
// druid's own name key; every consumer read the literal 'cosmicOmen' store, so
// the ±1d6 never folded. The producer's unit mocks (cosmicOmenHandler.test.js —
// which pins the exact popup, the ordered write census incl. the empty legacy
// per-name key, the gate refusals, and the uses fences) are call-args lenses
// and hid this; these tests run the REAL handler + REAL consumer over the REAL
// runtime store (a Map keyed [characterKey][propertyName], fetch inert), so a
// key mismatch fails loudly in either direction.
import { describe, it, expect, beforeEach } from 'vitest';
import { handle } from './cosmicOmenHandler.js';
import { computeD20Roll } from '../../../../hooks/combat/d20RollComputation.js';
import { getRuntimeValue, setRuntimeValue, clearRuntimeState } from '../../../../hooks/runtime/useRuntimeState.js';
import { getLongRestResources } from '../../../rules/effects/restRules-constants.js';

const CAMPAIGN = 'test-campaign';
const DRUID = 'Wild_Sage_Druid';

function readPending() {
    return getRuntimeValue('cosmicOmen', 'cosmicOmenPendingBonus', CAMPAIGN);
}

// Arms the omen through the REAL handler and returns the pending as the
// consumers parse it. A refusal or a wrong-key write leaves the canonical
// store empty, so the truthiness check fails here with a clear message
// instead of a JSON.parse TypeError deep in a fold assertion.
async function armOmen(omen) {
    await setRuntimeValue(DRUID, 'cosmicOmenEffect', JSON.stringify(omen), CAMPAIGN);
    await handle(
        { name: 'Cosmic Omen', automation: { type: 'cosmic_omen', usesMax: 3 } },
        { name: DRUID },
        CAMPAIGN,
    );
    const raw = readPending();
    expect(raw).toBeTruthy();
    return JSON.parse(raw);
}

describe('CLA-065 cosmic omen canonical pending store', () => {
    beforeEach(() => {
        clearRuntimeState(DRUID);
        clearRuntimeState('cosmicOmen');
    });

    // applyCosmicOmen folds for every non-save lane through ONE code path
    // (d20RollComputation.js:26-40 — the only rollType branch is the save
    // exclusion), so the lanes are rows of one contract: the armed ±1d6 folds
    // with the omen's sign into effectiveBonus, is consumed one-shot, and a
    // second roll folds zero.
    it.each([
        {
            label: 'Weal folds +1d6 into initiative',
            omen: { type: 'Weal', isEven: true, starMapRoll: 14 },
            roll: { name: 'Initiative', rollType: 'initiative', context: {}, bonus: -1 },
            sign: 1,
            detail: (v) => `(+${v} from Weal)`,
        },
        {
            label: 'Weal folds +1d6 into attack',
            omen: { type: 'Weal', isEven: true, starMapRoll: 2 },
            roll: { name: 'Mace', rollType: 'attack', context: { targetName: 'Bandit' }, bonus: 9 },
            sign: 1,
            detail: (v) => `(+${v} from Weal)`,
        },
        {
            label: 'Woe folds −1d6 into initiative',
            omen: { type: 'Woe', isEven: false, starMapRoll: 7 },
            roll: { name: 'Initiative', rollType: 'initiative', context: {}, bonus: -1 },
            sign: -1,
            detail: (v) => `(-${v} from Woe)`,
        },
    ])('$label and consumes it one-shot — a second roll folds zero', async (c) => {
        const armed = await armOmen(c.omen);
        expect(armed.type).toBe(c.omen.type);
        expect(armed.value).toBeGreaterThan(0);

        const rollArgs = {
            characterName: DRUID,
            campaignName: CAMPAIGN,
            ...c.roll,
            isResilientSphereActive: () => false,
        };
        const r = computeD20Roll(rollArgs);
        const applied = c.sign * armed.value;
        expect(r.cosmicOmenAppliedBonus).toBe(applied);
        expect(r.effectiveBonus).toBe(c.roll.bonus + applied);
        expect(r.cosmicOmenDetail).toBe(c.detail(armed.value));

        // one-shot: the first fold consumes the pending; nothing re-folds after
        expect(readPending()).toBeNull();
        const second = computeD20Roll({ ...rollArgs, bonus: 0 });
        expect(second.cosmicOmenAppliedBonus).toBe(0);
        expect(second.effectiveBonus).toBe(0);
    });

    it('save lane stays inert — the save fold belongs to saveProcessing/SavePromptModal', async () => {
        const armed = await armOmen({ type: 'Weal', isEven: true, starMapRoll: 4 });
        const r = computeD20Roll({
            characterName: DRUID, campaignName: CAMPAIGN, name: 'Death',
            rollType: 'save', context: {}, bonus: 2, isResilientSphereActive: () => false,
        });
        expect(r.cosmicOmenAppliedBonus).toBe(0);
        expect(r.cosmicOmenDetail).toBeNull();
        // the save roll must NOT consume the pending — the save-lane consumers
        // (saveProcessing.js:167 / SavePromptModal) own the fold AND the clear
        const pending = JSON.parse(readPending());
        expect(pending.value).toBe(armed.value);
        expect(pending.type).toBe('Weal');
    });

    it('registers cosmicOmenPendingBonus in LONG_REST_RESOURCES so a pending cannot leak through a Long Rest', () => {
        expect(getLongRestResources()).toContain('cosmicOmenPendingBonus');
    });
});