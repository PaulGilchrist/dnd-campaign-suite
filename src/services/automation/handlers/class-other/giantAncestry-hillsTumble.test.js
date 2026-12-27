// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:05:19
// Hill's Tumble (CLA-169): deterministic contract lock over the shared giantAncestry
// lane at the direct entry, over a MOCKED findLastAttack. This lane owns: the
// own-composition success popup (hardcoded 'hills_tumble' automationType + exact
// copy), the exact-key spend pin ('TestHero','hillsTumbleUses'), the
// attacker-mismatch wiring refusal, and the no-uses shape — each refusal pinned
// with its logged `<opt>_refused` row (CLA-141) and zero-write guards.
// The te write (until_end_of_next_turn), the ONE rounds:2 clock, and the log-row
// fan are owned by the sibling giantAncestry-hillsTumble.regression.test.js,
// which runs the REAL findLastAttack parser — not re-pinned here.
// (The dispatch-lane pin table — exact-string refusal table + zero-side-effect
// guards + te replacement — retired with its dead module: owner ruling 2026-12-19,
// :648 dead-code-retire.)
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../common/damageRollback.js', () => ({
    // CLA-169: attackerRollGate (shared Fire's Burn lane, CLA-141) requires
    // attackEvent.hit===true — the valid trigger is a HIT that dealt damage.
    findLastAttack: vi.fn(async () => ({
        attackEvent: { rollType: 'attack', attackerName: 'TestHero', hit: true },
        attackerName: 'TestHero',
        targetName: 'Goblin',
        totalDamage: 10,
    })),
}));

import { handleHillsTumbleDirect } from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { makePlayerStats } from './giantAncestry.test.setup.js';

beforeEach(() => { vi.resetAllMocks(); });

function makeUsesMock(usesKey, value) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === usesKey) return value;
        return null;
    });
}

// Zero-side-effect guard: refusals must never spend a use or write targetEffects.
function expectNoWrites() {
    expect(setRuntimeValue).not.toHaveBeenCalled();
}

describe('giantAncestry Hill\'s Tumble', () => {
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

        it('success: pops the hills_tumble composition and spends the exact uses key', async () => {
            makeUsesMock('hillsTumbleUses', 3);
            const result = await handleHillsTumbleDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe("Hill's Tumble");
            expect(result.payload.automationType).toBe('hills_tumble');
            expect(result.payload.description).toBe("Hill's Tumble: <strong>Goblin</strong> has Disadvantage on its next attack roll until the end of its next turn.");
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'hillsTumbleUses', 2, 'campaign');
        });

        it('wires the shared attackerRollGate: refuses wrong-attacker, logs hills_tumble_refused (not_your_attack), zero spend', async () => {
            makeUsesMock('hillsTumbleUses', 3);
            findLastAttack.mockResolvedValue({
                attackEvent: { rollType: 'attack' },
                attackerName: 'Orc',
                targetName: 'Goblin',
                totalDamage: 10,
            });

            const result = await handleHillsTumbleDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('after you make an attack');
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'hills_tumble_refused',
                characterName: 'TestHero',
                description: expect.stringContaining('not_your_attack'),
            }));
            expectNoWrites();
        });

        it('no uses remaining: refuses, logs hills_tumble_refused (no_uses_remaining), zero spend', async () => {
            makeUsesMock('hillsTumbleUses', 0);
            const result = await handleHillsTumbleDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('no uses remaining');
            expect(result.payload.description).toContain('Long Rest');
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'hills_tumble_refused',
                reason: 'no_uses_remaining',
                description: expect.stringContaining('Nothing spent.'),
            }));
            expectNoWrites();
        });
    });
});