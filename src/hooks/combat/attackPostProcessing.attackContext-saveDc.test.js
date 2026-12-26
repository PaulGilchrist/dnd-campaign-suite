// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// fixpass#647 lane: the SOLE attackContext saveDc writer
// (attackPostProcessing.js storeRollContextAndSuperiorityPrompt) — an authored
// numeric saveDc: 0 must ride into pendingCombatSuperiorityPrompt.attackContext.
// The #629 consumer leg (combatSuperiorityQueries.js handleAttackRiderPrompt —
// `attackContext?.saveDc ?? spec`, pinned by combatSuperiorityQueries.mn020.test.js
// 'an authored numeric attackContext saveDc: 0 rides through') is behavior-inert
// while the WRITE side collapses 0 → null; this file is the write-side half of
// the #495 family (the attack.js site-8 sibling: `?? null`, null stays the
// honest 'no save authored' value). Harness mirrors .superiorityGate.test.js —
// that lane owns the holder gate and the absent→null record leg; this file pins
// ONLY the authored-0 transport plus the byte-identical absent control.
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

    it('an authored saveDc: 0 rides through the attackContext write — never collapses to null (#495 — fixpass#647)', async () => {
        // MUTANT NOTE: reverting the writer to `saveDc || null` reddens this pin
        // (null) — the #629 consumer ?? leg stays behavior-inert against a
        // collapsing writer.
        await runAttack(makeContext(0));

        expect(promptWrite().attackContext.saveDc).toBe(0);
    });

    it('absent saveDc renders the honest null — byte-identical to the pre-#647 writer', async () => {
        await runAttack(makeContext(undefined));

        expect(promptWrite().attackContext.saveDc).toBeNull();
    });
});