// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// autoRerollHandler — attack-roll reroll seam (numeric-bonus lane).
//
// 5-way seam map for autoRerollHandler.test.js quint:
//   autoRerollHandler.test.js           — router dispatch, Guarded Mind, resource costs,
//                                           bardic/psionic die lanes, ally-range routing
//   autoRerollHandler.attackRoll.test.js (this file) — handleAttackRoll popup verdict
//                                           full-string pins (parameterized over the
//                                           three reachable verdict faces: miss→hit
//                                           formula-missing bail, still-miss, null-AC
//                                           N/A) + rerollAttackLeg delegation (exactly-
//                                           once miss→hit damage + own ability_use log)
//   autoRerollHandler.damagePaths.test.js — applyMissTurnedHitDamage payload content
//                                           (own + ally: roll, context, apply, log entry)
//                                           and live-formula verdict gating
//   autoRerollHandler.miscPaths.test.js   — handleAbilityCheck / handleSaveRoll /
//                                           consumeResourceCost / findAllyMissedAttack /
//                                           getBardicDieSize internals
//   autoRerollHandler.soul-blades.test.js — Homing Strikes (CLA-320) gates and economy
//
// Production traffic: numeric-bonus auto_reroll rows in classes/races/feats JSON
// (e.g. Lucky-style flat bonus features) dispatched via automation/index.js.
// Deterministic by construction: this lane never touches Math.random die lanes
// (bardic/psionic) — bonus is a fixed authored number. Turn-based only: no timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './autoRerollHandler.js';

// Re-import after mocking
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
    rangeToFeet: vi.fn((r) => {
        const m = String(r).match(/^(\d+)_?ft$/i);
        return m ? parseInt(m[1], 10) : null;
    }),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

function makeAction(overrides = {}) {
    return {
        name: 'Test Auto Reroll',
        description: 'Reroll ability.',
        automation: {
            type: 'auto_reroll',
            bonus: 2,
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestHero',
        proficiency: 3,
        class: { class_levels: [{ level: 1 }] },
        level: 1,
        resources: {},
        ...overrides,
    };
}

function mockLastAttack(attack) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'lastAttack') return attack;
        return null;
    });
}

describe('autoRerollHandler - attack reroll seam (handleAttackRoll popup via rerollAttackLeg)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockLastAttack(null);
    });

    // The three verdict faces reachable through the numeric-bonus router, each a
    // distinct describeAttackRerollOutcome branch. The full-string toBe pin owns
    // the popup composition (order, labels, arithmetic); the zero-side-effect
    // assertions own the damage-gate faces here — the miss→hit case is the
    // formula-MISSING bail (this lane's canonical owner of that guard; the
    // live-formula verdict gating is pinned in damagePaths).
    it.each([
        {
            label: 'own miss turned into a hit with no damage formula (formula-missing bail)',
            lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false },
            bonus: 10,
            description:
                '<b>Test Auto Reroll</b><br/>' +
                'Bonus: +10<br/>' +
                'Attack roll: d20(5) + 5 = 10 vs AC 15 → <b>MISS</b><br/>' +
                'Modified: d20(15) + 5 = 20 vs AC 15 → <b>HIT</b><br/>' +
                '<br/><i>Miss turned into a hit!</i>',
        },
        {
            label: 'bonus total still a miss',
            lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 2, bonus: 5, targetAc: 20, hit: false },
            bonus: 2,
            description:
                '<b>Test Auto Reroll</b><br/>' +
                'Bonus: +2<br/>' +
                'Attack roll: d20(2) + 5 = 7 vs AC 20 → <b>MISS</b><br/>' +
                'Modified: d20(4) + 5 = 9 vs AC 20 → <b>MISS</b><br/>' +
                '<br/><i>Still a miss.</i>',
        },
        {
            // With no AC, rerollAttackLeg falls back to attackEvent.hit (false)
            // for the damage gate, while handleAttackRoll displays the N/A label.
            label: 'null AC (N/A verdict, em-dash label)',
            lastAttack: { rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, hit: false },
            bonus: 10,
            description:
                '<b>Test Auto Reroll</b><br/>' +
                'Bonus: +10<br/>' +
                'Attack roll: d20(5) + 5 = 10 vs AC — → <b>MISS</b><br/>' +
                'Modified: d20(15) + 5 = 20 vs AC — → <b>N/A</b><br/>'
        },
    ])('pins the full popup description for $label — zero damage side-effects', async ({ lastAttack, bonus, description }) => {
        mockLastAttack(lastAttack);

        const action = makeAction({ automation: { type: 'auto_reroll', bonus } });
        const result = await handle(action, makePlayerStats(), 'test-campaign', 'map');

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Test Auto Reroll');
        expect(result.payload.description).toBe(description);
        // No face here enters the damage lane: miss→hit bails on the missing
        // damageFormula before any dice; still-miss and null-AC never reach the
        // miss→hit gate at all.
        expect(rollExpression).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });

    // Item #15 unification (effectiveAc-precedence): the reroll verdict faces the
    // EFFECTIVE AC the attack faced (cover/slow/warding folded), targetAc as base
    // fallback. Cover-differing fixture: base 12, effective 18 — the modified
    // total 15 beats the base but LOSES to the effective AC, so the verdict is
    // STILL a miss (the retired targetAc-only read claimed "Miss turned into a
    // hit!" against 12). Full-string pin owns the AC on BOTH the original and
    // modified faces; the zero-side-effect assertions own the damage gate (the
    // miss→hit damage leg never fires — modifiedHit is false).
    it('adjudicates against the effective AC — cover-differing base 12 / effective 18 keeps the miss', async () => {
        mockLastAttack({ rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 12, effectiveAc: 18, hit: false });

        const action = makeAction({ automation: { type: 'auto_reroll', bonus: 5 } });
        const result = await handle(action, makePlayerStats(), 'test-campaign', 'map');

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Test Auto Reroll');
        expect(result.payload.description).toBe(
            '<b>Test Auto Reroll</b><br/>' +
            'Bonus: +5<br/>' +
            'Attack roll: d20(5) + 5 = 10 vs AC 18 → <b>MISS</b><br/>' +
            'Modified: d20(10) + 5 = 15 vs AC 18 → <b>MISS</b><br/>' +
            '<br/><i>Still a miss.</i>'
        );
        expect(rollExpression).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });

    it('delegates miss→hit damage exactly once through rerollAttackLeg (skipDamageRoll guard)', async () => {
        vi.mocked(rollExpression).mockReturnValue({ total: 8, rolls: [6, 2], modifier: 0 });
        vi.mocked(getCombatContext).mockResolvedValue({ creatures: [] });
        vi.mocked(applyDamageToTarget).mockReturnValue({ finalDamage: 8 });

        mockLastAttack({ rollType: 'attack', attackerName: 'TestHero', d20: 5, bonus: 5, targetAc: 15, hit: false, damageFormula: '2d6', damageType: 'slashing', targetName: 'Goblin' });

        const action = makeAction({ automation: { type: 'auto_reroll', bonus: 10 } });
        const result = await handle(action, makePlayerStats(), 'test-campaign', 'map');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Miss turned into a hit');
        // rerollAttackLeg applies damage itself, then calls handleAttackRoll with
        // skipDamageRoll:true — if that flag were dropped, each of these would fire twice.
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(rollExpression).toHaveBeenCalledWith('2d6');
        expect(getCombatContext).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        // Own-target ability_use log composition (rerollAttackLeg owns this string;
        // ally variants carry targetName and live in the damagePaths/main lanes).
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestHero',
                abilityName: 'Test Auto Reroll',
                description: 'TestHero used Test Auto Reroll: +10 to own failed attack roll.',
            })
        );
    });
});