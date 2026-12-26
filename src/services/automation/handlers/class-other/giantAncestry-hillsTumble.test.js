// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// Hill's Tumble (CLA-169): deterministic contract lock over the shared giantAncestry
// lane (resolveAncestryUses → ancestryNoUsesPopup → attackerRollGate → exact-key use
// spend → applyHillsTumbleEffect → logs) at the direct entry: own-composition
// success (hardcoded 'hills_tumble' automationType), one attacker-mismatch wiring
// refusal, and the no-uses shape. Exact-key spend pins ('TestHero','hillsTumbleUses')
// subsume the removed pure-computation pins.
// (The dispatch-lane pin table — exact-string refusal table + zero-side-effect
// guards + te replacement — retired with its dead module: owner ruling 2026-12-19,
// :648 dead-code-retire.)
// Sibling giantAncestry-hillsTumble.regression.test.js owns miss / no-damage /
// 0-uses zero-spend, chip-lane routing, and rounds:2 clock locks — not duplicated here.
import { vi } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn((_expr) => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((_expr) => 5),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 5, newHp: 15, oldHp: 20, damageReduced: false })),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => ({ actualHeal: 12, oldHp: 10, newHp: 22 })),
}));

vi.mock('../../common/damageRollback.js', () => ({
    // CLA-169: attackerRollGate (shared Fire's Burn lane, CLA-141) requires
    // attackEvent.hit===true — the valid trigger is a HIT that dealt damage.
    findLastAttack: vi.fn(async () => ({
        attackEvent: { rollType: 'attack', attackerName: 'TestHero', hit: true },
        attackerName: 'TestHero',
        targetName: 'Goblin',
        primaryDamage: 10,
        secondaryDamage: 0,
        totalDamage: 10,
        damageTypes: ['slashing'],
    })),
}));

beforeEach(() => { vi.resetAllMocks(); });
import { describe, it, expect } from 'vitest';
import {
    handleHillsTumbleDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { makePlayerStats } from './giantAncestry.test.setup.js';

function makeUsesMock(usesKey, value) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === usesKey) return value;
        return null;
    });
}

// Zero-side-effect guard: refusals must never spend a use or write targetEffects
// (CLA-169: refuses on click with ZERO spend).
function expectNoWrites() {
    expect(setRuntimeValue).not.toHaveBeenCalled();
}

describe('giantAncestry Hill\'s Tumble', () => {
    // The direct lane keeps its own-composition success (hardcoded 'hills_tumble'
    // automationType + exact-key spend), one attacker-mismatch wiring refusal over
    // the shared gate, and the no-uses refusal shape.
    describe('handleHillsTumbleDirect', () => {
        const directAction = {
            name: "Hill's Tumble",
            automation: {
                type: 'hills_tumble',
                trigger: 'melee_hit',
                effect: 'disadvantage_next_attack',
                uses: 'proficiency_bonus',
                recharge: 'long_rest',
                casting_time: '1 action',
            },
        };

        it('applies disadvantage_next_attack with own hills_tumble automationType', async () => {
            getRuntimeValue.mockImplementation((_name, key, _campaign) => {
                if (key === 'hillsTumbleUses') return 3;
                return null;
            });
            const result = await handleHillsTumbleDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.name).toBe("Hill's Tumble");
            expect(result.payload.automationType).toBe('hills_tumble');
            expect(result.payload.description).toBe("Hill's Tumble: <strong>Goblin</strong> has Disadvantage on its next attack roll until the end of its next turn.");
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'hillsTumbleUses', 2, 'campaign');
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
                expect.objectContaining({
                    target: 'Goblin',
                    effect: 'disadvantage_next_attack',
                    source: 'TestHero',
                    // CLA-169: RAW duration "before the end of its next turn"
                    duration: 'until_end_of_next_turn',
                }),
            ]), 'campaign', true);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'ability_use',
                abilityName: "Hill's Tumble",
            }));
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'condition',
                targetName: 'Goblin',
                condition: 'Disadvantage on next attack',
                source: "Hill's Tumble",
            }));
        });

        it('wires the shared attackerRollGate: refuses wrong-attacker with zero spend', async () => {
            makeUsesMock('hillsTumbleUses', 3);
            findLastAttack.mockResolvedValue({
                attackEvent: { rollType: 'attack' },
                attackerName: 'Orc',
                targetName: 'Goblin',
            });

            const result = await handleHillsTumbleDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('after you make an attack');
            expectNoWrites();
        });

        it('returns info popup when no uses remaining', async () => {
            makeUsesMock('hillsTumbleUses', 0);
            const result = await handleHillsTumbleDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('no uses remaining');
            expect(result.payload.description).toContain('Long Rest');
            expectNoWrites();
        });
    });
});