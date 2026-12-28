// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 17:41:37
// attackRiderHandler #21 no-target refusal lane (fixpass#1096 S7 + #1100 item 1):
// a null-target commit is a REFUSAL — ledger #21's ratified law "REFUSALS DO NOT
// CHARGE". Three refusal faces are pinned with the zero-charge census: the
// oncePerTurn latch SURVIVES, no "used"/spend row stamps (Class D: #925 canon,
// #1017), and the Cunning Strike Sneak-dice cost does not spend — this file's
// own FT-106 refusal contract verbatim ("zero spend, latch left unmarked so the
// rider can be re-offered"). (1) handle()'s single-option auto-apply face;
// (2) applyRiderOption's modal commit face; (3) the MULTI-OPTION
// refusal-summary face (buildRiderApplySummary's composed claim — #1100: a
// null-target multi-option commit claims nothing applied and stamps no
// Forgoing-Nd6 note that didn't occur). One parameterized control pins the
// cost-bearing COMMIT faces so the refusal censuses cannot pass vacuously: the
// alias latch burns EXACTLY once + the Forgoing spend row + the cost key stamp
// (the only handler-level pin of the cost wiring). Owned elsewhere: the
// no-target notice's full payload shape, the handle()-face commit control
// (latch alias args + the use row), and the multi-option no-stash rule by
// attackRiderHandler.test.js; the size/requires refusals by
// attackRiderHandler.charger-size-gate.test.js; the applyCunningStrikeCost
// accumulator unit by cunningStrikeUtils.test.js.
// Deterministic, fully mocked, turn-based.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, applyRiderOption } from './attackRiderHandler.js';

// ── Mocks (same set as the core attackRiderHandler.test.js harness) ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 14),
    createSaveListener: vi.fn(() => ({
        promptId: 'test-prompt',
        promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
    })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({
        creatures: [{ name: 'Goblin', size: 'Medium', position: { x: 1, y: 1 } }],
        round: 1,
        activeCreatureName: 'TestHero',
    })),
    getTargetFromAttacker: vi.fn(() => ({ name: 'Goblin' })),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../common/oncePerTurn.js', () => ({
    checkOncePerTurn: vi.fn().mockResolvedValue(null),
    checkOncePerTurnWithSkip: vi.fn().mockResolvedValue(null),
    markOncePerTurn: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// Mass fear resolution internals are owned by massFearHandler*.test.js — this
// lane never exercises the delegation (no-target refusals fire ahead of it).
vi.mock('./massFearHandler.js', () => ({
    resolveMassFear: vi.fn(async () => ({
        type: 'popup',
        payload: { type: 'automation_info', description: 'Mass Fear resolved — 2 affected.' },
    })),
}));

// #1064-fu1 idiom (core harness): importOriginal-spread keeps every other
// export real; the false default keeps the immunity gate inert here (the
// no-target refusal fires ahead of the gate, and the committed controls use a
// condition-less Trip option that never consults the oracle).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
    ...(await importOriginal()),
    isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// ── Re-import after mocking ────────────────────────────────────

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { markOncePerTurn } from '../../common/oncePerTurn.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// ── Helpers ────────────────────────────────────────────────────

// The family no-target refusal notice (byte-identical to the face pinned in the
// core lane — telekineticThrustHandler applyTelekineticThrust / openHandTechnique
// / sentinelGuardian / relentlessAvenger / hurlThroughHell family idiom).
const NO_TARGET_NOTICE = 'Trip: prone<br/><br/><i>No target selected — effect noted for manual application.</i>';

function makeSingleOptionAction() {
    return {
        name: 'Cunning Strike',
        description: 'Apply a rider effect on a hit.',
        automation: {
            type: 'attack_rider',
            oncePerTurn: true,
            options: [{ name: 'Trip', effect: 'prone' }],
        },
    };
}

// Canonical cost-bearing Trip shape — the Sneak-dice spend is part of the
// refusal's charge class (#21: refusals do not charge).
function makeCostTripAction() {
    return {
        name: 'Cunning Strike',
        description: 'Apply a rider effect on a hit.',
        automation: {
            type: 'attack_rider',
            oncePerTurn: true,
            options: [{ name: 'Trip', effect: 'prone', cost: '1d6' }],
        },
    };
}

// Multi-option cost-bearing shape — TWO options force buildRiderApplySummary's
// own-composition (results.length > 1), and the cost rides the charge class
// this lane exists for (#21 pairs the spend with the Forgoing-Nd6 summary note).
function makeMultiCostAction() {
    return {
        name: 'Cunning Strike',
        description: 'Apply a rider effect on a hit.',
        automation: {
            type: 'attack_rider',
            oncePerTurn: true,
            maxEffects: 2,
            options: [
                { name: 'Trip', effect: 'prone', cost: '1d6' },
                { name: 'Daze', effect: 'daze' },
            ],
        },
    };
}

function makePlayerStats() {
    return {
        name: 'TestHero',
        proficiency: 3,
        abilities: [{ name: 'Dexterity', bonus: 2 }],
        toolProficiencies: [],
        automation: { passives: [] },
    };
}

function mockTargetEffects() {
    getRuntimeValue.mockImplementation((_scope, key) => {
        if (key === 'targetEffects') return [];
        return null;
    });
}

function teWrites() {
    return setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects');
}

// ── Tests ──────────────────────────────────────────────────────

describe('attackRiderHandler — #21 no-target refusal does not charge', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Re-arm every default here so a per-test override never leaks forward
        // (the core lane's isConditionImmune2024 re-arm idiom).
        vi.mocked(isConditionImmune2024).mockResolvedValue(false);
        vi.mocked(getTargetFromAttacker).mockReturnValue({ name: 'Goblin' });
    });

    describe('handle() single-option face — null-target refusal', () => {
        it('null target: the latch SURVIVES the refusal — no markOncePerTurn, no "used" row, nothing written', async () => {
            mockTargetEffects();
            vi.mocked(getTargetFromAttacker).mockReturnValue(null);

            const result = await handle(makeSingleOptionAction(), makePlayerStats(), 'campaign', 'map');

            // The refusal face is applyRiderEffect's family notice (the notice
            // bytes are pinned in the core lane — asserted here only to prove
            // the face taken).
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(NO_TARGET_NOTICE);
            // #21: refusals do not charge — the oncePerTurn latch is untouched.
            expect(markOncePerTurn).not.toHaveBeenCalled();
            // Class D (#925 canon, #1017): a refusal never claims a use — no
            // "used" row on this face.
            expect(addEntry).not.toHaveBeenCalled();
            // Nothing applied.
            expect(teWrites()).toHaveLength(0);
        });
    });

    describe('applyRiderOption modal face — null-target refusal', () => {
        it('null target: the latch SURVIVES + the Sneak-dice cost does NOT spend — zero charge rows', async () => {
            mockTargetEffects();

            const result = await applyRiderOption(makeCostTripAction(), makePlayerStats(), 'campaign', null, ['Trip']);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(NO_TARGET_NOTICE);
            // #21: refusals do not charge — the oncePerTurn latch is untouched.
            expect(markOncePerTurn).not.toHaveBeenCalled();
            // The FT-106 refusal contract ("zero spend"): no "Forgoing …" spend
            // row, no cost-key write, and no log row of any kind on this face.
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue.mock.calls.some(c => c[1] === '_cunningStrikeCostUsed')).toBe(false);
            expect(teWrites()).toHaveLength(0);
        });
    });

    // fixpass#1100 item 1 (Class D follow-on to #1096): the multi-option
    // refusal-summary honesty face. With ≥2 options chosen and a null target,
    // every applyRiderEffect leg refuses ("No target selected — effect noted
    // for manual application") and #1096 skips the Sneak-dice spend — but
    // applyRiderOption composes buildRiderApplySummary, which used to claim
    // "Applied to target: …" AND stamp the "(Forgoing Nd6 …)" note that never
    // occurred. Same face class → same honest claim as the per-leg refusal.
    describe('multi-option refusal-summary honesty (Class D follow-on to #1096)', () => {
        it('null target, ≥2 options: the composed summary claims NOTHING applied and stamps NO spend note — zero charge rows', async () => {
            mockTargetEffects();

            const result = await applyRiderOption(makeMultiCostAction(), makePlayerStats(), 'campaign', null, ['Trip', 'Daze']);

            expect(result.type).toBe('popup');
            // The refusal-summary claim: what was NOTED, never what was applied.
            expect(result.payload.description).toBe('No target selected — effects noted for manual application:<br/>• Trip — target has Prone condition<br/>• Daze — target on next turn can only do one of: move, action, or Bonus Action');
            // #21: refusals do not charge — latch untouched, zero spend, zero writes.
            expect(markOncePerTurn).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue.mock.calls.some(c => c[1] === '_cunningStrikeCostUsed')).toBe(false);
            expect(teWrites()).toHaveLength(0);
        });
    });

    // Anti-vacuity control for BOTH cost-bearing refusal faces above: on a REAL
    // commit the charges DO occur — the alias latch burns EXACTLY once, the
    // Forgoing spend row stamps, and the cost key writes. Without this the
    // zero-spend refusal censuses would pass vacuously against a handler that
    // never charges. Single-option returns the leg popup; the two-option face
    // composes the summary whose Forgoing note is honest because the spend DID
    // occur (#1100's committed-face counterpart). The only handler-level pin of
    // the cost wiring (the accumulator unit is cunningStrikeUtils.test.js; the
    // handle()-face commit control lives in the core lane).
    describe('cost-bearing commit face (control: the charges DO occur)', () => {
        it.each([
            {
                label: 'single cost option',
                makeAction: makeCostTripAction,
                chosen: ['Trip'],
                description: 'Trip applied to Goblin — target must make a Dexterity save or gain the Prone condition',
                teOptions: ['Trip'],
            },
            {
                label: 'two options (composed summary)',
                makeAction: makeMultiCostAction,
                chosen: ['Trip', 'Daze'],
                description: 'Applied to Goblin:<br/>• Trip — target has Prone condition<br/>• Daze — target on next turn can only do one of: move, action, or Bonus Action<br/><em>(Forgoing 1d6 Sneak Attack damage dice)</em>',
                teOptions: ['Trip', 'Daze'],
            },
        ])('$label: latch charged EXACTLY once + the Forgoing spend row + the cost key stamped', async ({ makeAction, chosen, description, teOptions }) => {
            mockTargetEffects();

            const result = await applyRiderOption(makeAction(), makePlayerStats(), 'campaign', 'Goblin', chosen);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(description);
            // The alias latch burns exactly once on the commitment.
            expect(markOncePerTurn).toHaveBeenCalledTimes(1);
            expect(markOncePerTurn).toHaveBeenCalledWith('Cunning Strike', '_CunningStrike_usedRound', expect.objectContaining({ name: 'TestHero' }), 'campaign');
            // The spend row + cost key (exact census — the save-less legs stamp
            // no effect row of their own).
            expect(addEntry.mock.calls).toEqual([
                ['campaign', {
                    type: 'ability_use',
                    characterName: 'TestHero',
                    abilityName: 'Cunning Strike',
                    description: 'Forgoing 1d6 Sneak Attack damage dice for Cunning Strike cost.',
                }],
            ]);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', '_cunningStrikeCostUsed', 1, 'campaign');
            // Each leg writes its own te row in choice order.
            expect(teWrites().map(w => w[2][0].option)).toEqual(teOptions);
        });
    });
});