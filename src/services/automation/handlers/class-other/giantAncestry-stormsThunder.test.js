// @maintained-by-ai 2026-12-19
// Deterministic mocked-seam lane: runtime store, dice, log, damage, findLastAttack
// and expirations are all mocked, so only the Storm's Thunder handler composition
// runs under test.
//
// REAL isWithinRange seam: unlike giantAncestry-stormsThunder.range.test.js (which
// mocks rangeCheck.js), this lane runs the REAL isWithinRange end-to-end. The mocked
// runtime store has no activeMapName, so it exercises the lenient no-grid/no-map
// fallback feeding the success lane.
//
// This lane (direct entry): the total damage-popup contract, the exact-key spend,
// the shared stormsThunderTargetGate wiring pin (zero-spend probe + the logged
// storms_thunder_refused refusal row — the trait stamps no targetEffect and no
// clock), and the direct lane's own log composition (lowercase 'thunder damage').
// (The dispatch-lane tables — happy path incl. the no-clamp 1→0 edge, the four
// stormsThunderTargetGate branches, and the no-uses refusal — retired with their
// dead module: owner ruling 2026-12-19, :648 dead-code-retire.)
import { describe, it, expect, vi, beforeEach } from 'vitest';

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
    // fixpass#649: async contract — the engine is async (applyDamage.js:1286);
    // a sync mock hides the un-awaited shape (the census class).
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 5, newHp: 15, oldHp: 20, damageReduced: false })),
}));

// Not a tested collaborator: the traits module imports applyHealing at
// module scope (Stone's Endurance lane); this factory keeps that deep load out.
vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => ({ actualHeal: 12, oldHp: 10, newHp: 22 })),
}));

// Not a tested collaborator: giantAncestryUtils imports addExpiration at module
// scope for the Frost's Chill / Hill's Tumble clocks. Storm's Thunder stamps no
// clock — the zero-probes below pin that contract against future drift.
vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    // Valid default trigger: Orc hit TestHero for damage — the shared
    // stormsThunderTargetGate passes and the REAL isWithinRange falls through
    // its lenient no-map fallback.
    findLastAttack: vi.fn(async () => ({
        attackEvent: { rollType: 'attack', attackerName: 'Orc' },
        attackerName: 'Orc',
        targetName: 'TestHero',
        totalDamage: 10,
    })),
}));

import {
    handleStormsThunderDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { makePlayerStats } from './giantAncestry.test.setup.js';

// resetAllMocks restores the factory defaults above (incl. the valid Orc→TestHero
// trigger record) after per-test mockResolvedValue overrides, and clears call counts.
beforeEach(() => { vi.resetAllMocks(); });

function makeUsesMock(usesKey, value) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === usesKey) return value;
        return null;
    });
}

describe('giantAncestry Storm\'s Thunder (mocked findLastAttack seam)', () => {
    describe('handleStormsThunderDirect (storms_thunder automation type)', () => {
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

        it('derives formula from action.automation, spends an exact-key use, and logs its own composition (real isWithinRange, lenient no-map fallback)', async () => {
            makeUsesMock('stormsThunderUses', 3);
            const result = await handleStormsThunderDirect(directAction, makePlayerStats(), 'campaign', 'map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'damage',
                    name: "Storm's Thunder",
                    formula: '1d8',
                    rolls: [5],
                    total: 5,
                    finalDamage: 5,
                    damageApplied: true,
                    targetName: 'Orc',
                    targetOldHp: 20,
                    targetCurrentHp: 15,
                    damageType: 'Thunder',
                },
                resolved: true, // ledger #21 Design I — damage applied (committed use); resolution-leg pin
            });
            expect(rollExpression).toHaveBeenCalledTimes(1);
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'stormsThunderUses', 2, 'campaign');
            // Direct owns its damage-roll log — lowercase 'thunder damage'.
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenCalledWith('campaign', {
                type: 'roll',
                rollType: 'damage',
                characterName: 'TestHero',
                name: "Storm's Thunder Damage",
                targetName: 'Orc',
                damageType: 'Thunder',
                total: 5,
                formula: '1d8',
                rolls: [5],
                description: "TestHero used Storm's Thunder to deal 5 thunder damage to Orc.",
            });
        });

        // Single wiring pin: proves the shared stormsThunderTargetGate runs at the
        // direct entry. W13=A part iv-d: the no-attackerName branch logs
        // storms_thunder_refused (no_attacker — minted; rationale in the gate
        // comment of giantAncestryUtils.js).
        it('runs the shared stormsThunderTargetGate at the direct entry with zero spend', async () => {
            makeUsesMock('stormsThunderUses', 3);
            findLastAttack.mockResolvedValue({
                attackEvent: { rollType: 'attack' },
                attackerName: null,
                targetName: 'TestHero',
                totalDamage: 10,
            });

            const result = await handleStormsThunderDirect(directAction, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe("Storm's Thunder");
            expect(result.payload.description).toBe("Storm's Thunder requires a target. No attacker found from the last attack.");
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'storms_thunder_refused',
                name: "Storm's Thunder",
                description: "Storm's Thunder refused — no_attacker: Storm's Thunder requires a target. No attacker found from the last attack.",
            }));
            expect(addExpiration).not.toHaveBeenCalled();
        });

        // fixpass#1252 (B5-13 S207 batch 3 — #1250's N1 follow-on): the
        // retired `damage || '1d8'` / `damageType || 'Thunder'` tails
        // FABRICATED game value for a corrupt automation row — and this
        // handler's uses spend PRECEDED the reads, so a corrupt face spent a
        // use BEFORE the launder. Producer census: the sole live storms_thunder
        // row authors BOTH fields (2024/races.json:640-641 — the book's
        // "1d8 Thunder damage"), so a valueless/garbage field is corrupt-only
        // → the resolver refuses LOUDLY with the defect-popup idiom, ZERO
        // writes (the resolver call now lands ABOVE the spend: no spend, no
        // roll, no damage, no log).
        it('a corrupt damage field refuses loudly — zero roll/spend/damage/log (B5-13, fixpass#1252)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('stormsThunderUses', 3);
            const corruptAction = {
                name: "Storm's Thunder",
                automation: { ...directAction.automation, damage: undefined },
            };

            const result = await handleStormsThunderDirect(corruptAction, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Storm's Thunder could not be used — its automation row authors no valid damage formula or damage type. Nothing was spent.");
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Storm's Thunder automation authors no valid damage formula/damage type — refusing to fabricate the roll (B5-13):",
                corruptAction.automation,
            );
            consoleError.mockRestore();
        });

        it('a corrupt damageType field refuses loudly — zero roll/spend/damage/log (B5-13, fixpass#1252)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('stormsThunderUses', 3);
            const corruptAction = {
                name: "Storm's Thunder",
                automation: { ...directAction.automation, damageType: undefined },
            };

            const result = await handleStormsThunderDirect(corruptAction, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Storm's Thunder could not be used — its automation row authors no valid damage formula or damage type. Nothing was spent.");
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Storm's Thunder automation authors no valid damage formula/damage type — refusing to fabricate the roll (B5-13):",
                corruptAction.automation,
            );
            consoleError.mockRestore();
        });

        // The roll-result gate (the #1247 envenom gate-(b) precedent —
        // attackRiderHandler.js:786-790): a junk formula passes the string
        // field gate, but the #945 honest-null roll (rollExpression → null on
        // junk, diceRoller.js:163-164) must NOT launder into a spent use +
        // 0-damage log through applyAncestryDamage's `?? 0` leg (out of
        // fence — giantAncestryUtils.js:75). Pre-fix this handler spent the
        // use BEFORE the roll, so the junk roll drained a use AND logged 0.
        it('a junk damage formula (honest-null roll) refuses loudly — zero spend/damage/log (B5-13, fixpass#1252)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('stormsThunderUses', 3);
            rollExpression.mockReturnValue(null);
            const corruptAction = {
                name: "Storm's Thunder",
                automation: { ...directAction.automation, damage: 'banana' },
            };

            const result = await handleStormsThunderDirect(corruptAction, makePlayerStats(), 'campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Storm's Thunder could not be used — its damage roll produced no valid total. Nothing was spent.");
            expect(rollExpression).toHaveBeenCalledWith('banana');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Storm's Thunder damage roll produced no valid total — refusing to fabricate damage (B5-13):",
                'banana',
            );
            consoleError.mockRestore();
        });
    });
});