// @maintained-by-ai 2026-12-19
// CLA-337 regression: 60-ft isWithinRange gate wired + ability_use spend log + honest option text
//
// RANGE SEAM LANE. This lane calls the direct sub-handler — the range gate is
// sourced from action.automation.range ('60_ft' → 60). These pins must stay green.
// (The dispatch/option-variant lane — rangeFt ← option.range — retired with its
// dead module: owner ruling 2026-12-19, :648 dead-code-retire.)
// Refusal coverage (storms_thunder_refused, zero-spend) is pinned by the direct
// lane's out-of-range test below.
//
// The GIANT_OPTIONS fixture pin (option text) is the live option-fixture contract.
import { vi } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn((_expr) => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 5, newHp: 15, oldHp: 20, damageReduced: false })),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
    isWithinRangeOf: vi.fn(async () => true),
    isDistanceInRange: vi.fn(() => true),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(async () => ({
        attackEvent: { rollType: 'attack', attackerName: 'Orc' },
        attackerName: 'Orc',
        targetName: 'TestHero',
        totalDamage: 10,
    })),
}));

beforeEach(() => { vi.resetAllMocks(); });
import { describe, it, expect } from 'vitest';
import {
    handleStormsThunderDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { GIANT_OPTIONS } from './giantAncestryOptions.js';
import { makePlayerStats } from './giantAncestry.test.setup.js';

const directAction = {
    name: "Storm's Thunder",
    automation: {
        type: 'storms_thunder',
        damage: '1d8',
        damageType: 'Thunder',
        range: '60_ft',
        trigger: 'damage_received_within_range',
        uses: 'proficiency_bonus',
        recharge: 'long_rest',
        casting_time: '1 reaction',
    },
};

// Own-composition of stormsThunderRangeRefusal text (giantAncestryUtils.js) with the
// 60-ft gate interpolated — pins that rangeFt reaches the refusal, not just the gate.
const REFUSAL_TEXT = "Storm's Thunder requires the attacker to be within 60 feet of you. Orc is out of range.";

function makeUsesMock(usesKey, value) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === usesKey) return value;
        return null;
    });
}

describe('CLA-337 Storms Thunder 60ft gate + spend log', () => {
    describe('handleStormsThunderDirect', () => {
        it('consults isWithinRange with attacker→self and 60ft, and logs ability_use spend on activation', async () => {
            makeUsesMock('stormsThunderUses', 3);
            const result = await handleStormsThunderDirect(directAction, makePlayerStats(), 'campaign', 'map');

            // rangeFt sourced from action.automation.range ('60_ft' → 60).
            expect(isWithinRange).toHaveBeenCalledWith('Orc', 'TestHero', 60);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('damage');
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'stormsThunderUses', 2, 'campaign');
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestHero',
                abilityName: "Storm's Thunder",
                description: expect.stringContaining('2 uses remaining'),
            }));
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'roll',
                rollType: 'damage',
                targetName: 'Orc',
                damageType: 'Thunder',
            }));
        });

        it('refuses and logs when attacker is out of range, consuming no use', async () => {
            makeUsesMock('stormsThunderUses', 3);
            isWithinRange.mockResolvedValueOnce(false);
            const result = await handleStormsThunderDirect(directAction, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(REFUSAL_TEXT);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'storms_thunder_refused',
                characterName: 'TestHero',
            }));
            const loggedTypes = addEntry.mock.calls.map(c => c[1]?.type);
            expect(loggedTypes).not.toContain('ability_use');
            expect(loggedTypes).not.toContain('roll');
        });

        // fixpass#1254 (B5-13 S207 batch 4 — #1252's N5 follow-on): the
        // retired `?? 60` tail FABRICATED the 60-ft gate width on a corrupt
        // automation row instead of refusing. Producer census: the sole live
        // storms_thunder row authors range "60_ft" (2024/races.json:642 — the
        // book's "within 60 feet"), so a valueless/garbage range is
        // corrupt-only. The guard refuses LOUDLY with the defect-popup idiom
        // BEFORE the range gate + the spend — ZERO writes (no spend, no damage,
        // no log; isWithinRange never consulted). Falsifier: reverting the
        // guard laundries 60 → the gate is consulted + a use may spend.
        it('a corrupt range refuses loudly — zero spend/damage/log, gate never consulted (B5-13, fixpass#1254)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('stormsThunderUses', 3);
            const corruptAction = {
                name: "Storm's Thunder",
                automation: { ...directAction.automation, range: undefined },
            };

            const result = await handleStormsThunderDirect(corruptAction, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Storm's Thunder could not be used — its automation row authors no valid range. Nothing was spent.");
            expect(isWithinRange).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Storm's Thunder automation authors no valid range — refusing to fabricate the trigger gate (B5-13):",
                undefined,
            );
            consoleError.mockRestore();
        });
    });

    describe('option text', () => {
        it('no longer claims a ranged spell attack roll (auto-hit canonical wording)', async () => {
            const stormsThunder = GIANT_OPTIONS.find(o => o.name === "Storm's Thunder");
            expect(stormsThunder).toBeDefined();
            expect(stormsThunder.description).not.toMatch(/ranged spell attack/i);
            expect(stormsThunder.description).not.toMatch(/on a hit/i);
            expect(stormsThunder.description).toContain('within 60 feet');
            expect(stormsThunder.description).toContain('Reaction');
        });
    });
});