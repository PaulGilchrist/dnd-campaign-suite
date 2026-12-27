// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:36:17
// fixpass#647 / #495 family: the SOLE attackContext saveDc write-side pin
// (attackPostProcessing.js storeRollContextAndSuperiorityPrompt, `saveDc ?? null`;
// the attack.js site-8 sibling owns its own writer). Discriminator: an authored
// numeric 0 must ride through — a `||` writer collapses it to null and renders
// the #629 consumer leg (combatSuperiorityQueries.js handleAttackRiderPrompt's
// `attackContext?.saveDc ?? spec`, pinned by combatSuperiorityQueries.mn020
// .test.js) behavior-inert; absent stays the honest null the consumer resolves
// from the character's own spec. MUTANT NOTE: reverting to `||` reddens the 0
// leg; dropping the `?? null` coercion reddens the absent leg.
// Lane scope: .superiorityGate.test.js owns the holder gate + the full-payload
// leg — never re-litigated here. Harness mirrors .superiorityGate.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
    // battleMaster.js (the real, un-mocked holder check) imports this binding.
    addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(async () => null),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 0, newHp: 0 })),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    hasPotentCantrip: vi.fn(() => false),
    applyMinDamageAdjustment: vi.fn((t) => t),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { processAttackAfterResult } from './attackPostProcessing.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const TARGET = 'EvasiveFighter';
const HOLDER = 'TestFighter';
const SELECTION_KEY = 'BattleMasterManeuvers_selection';

let store;

function makeContext(saveDc) {
    return {
        rollType: 'attack',
        name: 'Scimitar',
        damageType: 'Slashing',
        autoDamageFormula: '1d6+2',
        ...(saveDc === undefined ? {} : { saveDc }),
    };
}

function runAttack(context) {
    return processAttackAfterResult({
        hit: true,
        targetName: TARGET,
        characterName: HOLDER,
        campaignName: CAMPAIGN,
        context,
        combatSummary: null,
        characters: [],
        logEntry: vi.fn(),
        setPopupHtml: vi.fn(),
        state: {
            effectiveD20: 17, r1: 17, r2: 17, bonus: 4, effectiveD20Roll: 17,
            isCrit: false, targetAc: 16, effectiveAc: 16,
            homingStrikesUsed: false, homingStrikesBonus: 0,
            hit: true, isAutoMiss: false,
        },
    });
}

function promptWrite() {
    const writes = setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingCombatSuperiorityPrompt');
    expect(writes).toHaveLength(1);
    return writes[0][2];
}

describe('processAttackAfterResult — attackContext saveDc writer (fixpass#647)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        store = { [HOLDER]: { [SELECTION_KEY]: ['Precision Attack'] }, [TARGET]: {} };
        getRuntimeValue.mockImplementation((key, prop) => store[key]?.[prop] ?? null);
        setRuntimeValue.mockImplementation((key, prop, value) => {
            store[key] = { ...store[key], [prop]: value };
        });
    });

    // One writer, the two legs of the same `saveDc ?? null` expression — one
    // parameterized pair (the mn020 consumer-side idiom), not duplicated tests.
    it.each([
        ['an authored numeric saveDc: 0', 0, 0],
        ['an absent saveDc', undefined, null],
    ])('rides %s into the pendingCombatSuperiorityPrompt attackContext write', async (_label, saveDc, expected) => {
        await runAttack(makeContext(saveDc));

        expect(promptWrite().attackContext.saveDc).toBe(expected);
    });
});
