// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-337 regression: 60-ft isWithinRange gate wired + ability_use spend log + honest option text.
//
// RANGE SEAM LANE: rangeCheck.js is mocked so the 60-ft trigger gate ITSELF is
// observable —
//   1. gate width sourcing: action.automation.range '60_ft' → 60 (through the
//      real rangeToFeet), consulted attacker→self;
//   2. the out-of-range refusal (stormsThunderRangeRefusal copy +
//      storms_thunder_refused row + zero spend);
//   3. the B5-13 corrupt-range guard (fixpass#1254): loud refusal, zero writes,
//      gate never consulted;
//   4. the GIANT_OPTIONS option-text contract (this file is the sole owner).
// The success lane's COMPOSITION (exact damage popup, exact-key spend, exact
// roll-log row) is pinned stronger in the sibling
// giantAncestry-stormsThunder.test.js (REAL isWithinRange, lenient no-map
// fallback) — not re-pinned here.
// (The dispatch/option-variant lane — rangeFt ← option.range — retired with its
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
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    // fixpass#649: async contract — the engine is async (applyDamage.js:1286);
    // a sync mock hides the un-awaited shape.
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 5, newHp: 15, oldHp: 20, damageReduced: false })),
}));

// Not tested collaborators: giantAncestryTraits imports applyHealing at module
// scope (Stone's Endurance lane) and giantAncestryUtils imports addExpiration
// for the Frost's Chill / Hill's Tumble clocks — these factories keep that deep
// load out of this lane (same pattern as the sibling stormsThunder suite).
vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => ({ actualHeal: 12, oldHp: 10, newHp: 22 })),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// The factory must provide both names the real graph imports from rangeCheck.js:
// isWithinRange (giantAncestryTraits.js:9 — the tested gate) and isDistanceInRange
// (rangeValidation.js:1 — rangeToFeet's home module, loaded for real).
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
    isDistanceInRange: vi.fn(() => true),
}));

vi.mock('../../common/damageRollback.js', () => ({
    // Valid default trigger: Orc hit TestHero for damage — the shared
    // stormsThunderTargetGate passes and the mocked isWithinRange opens the gate.
    findLastAttack: vi.fn(async () => ({
        attackEvent: { rollType: 'attack', attackerName: 'Orc' },
        attackerName: 'Orc',
        targetName: 'TestHero',
        totalDamage: 10,
    })),
}));

beforeEach(() => { vi.resetAllMocks(); });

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

// Own-composition of the stormsThunderRangeRefusal text (giantAncestryUtils.js:259)
// with the 60-ft gate interpolated — pins that rangeFt reaches BOTH the refusal
// popup and its logged row, not just the gate.
const REFUSAL_TEXT = "Storm's Thunder requires the attacker to be within 60 feet of you. Orc is out of range.";

function makeUsesMock(usesKey, value) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === usesKey) return value;
        return null;
    });
}

describe('CLA-337 Storms Thunder 60ft gate + spend log', () => {
    describe('handleStormsThunderDirect', () => {
        it('consults the gate attacker→self at 60ft — width sourced from action.automation.range — and logs the ability_use spend row', async () => {
            makeUsesMock('stormsThunderUses', 3);
            const result = await handleStormsThunderDirect(directAction, makePlayerStats(), 'campaign', 'map');

            // '60_ft' → 60 through the REAL rangeToFeet; the gate is consulted with
            // attacker→self ordering. (Exact-key spend + roll-row composition are
            // pinned in the sibling real-isWithinRange suite.)
            expect(isWithinRange).toHaveBeenCalledWith('Orc', 'TestHero', 60);
            // Gate opened — the success lane ran to a damage popup.
            expect(result.payload.type).toBe('damage');
            // The ability_use row is the sole content pin for this log line
            // (sibling pins the roll row + call count, not this row's content);
            // "2 uses remaining" proves the 3→2 spend arithmetic.
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestHero',
                abilityName: "Storm's Thunder",
                description: expect.stringContaining('2 uses remaining'),
            }));
        });

        it('refuses and logs when the attacker is out of range, consuming no use', async () => {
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
                description: REFUSAL_TEXT,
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
        it('no longer claims a ranged spell attack roll (auto-hit canonical wording)', () => {
            const stormsThunder = GIANT_OPTIONS.find(o => o.name === "Storm's Thunder");
            expect(stormsThunder).toBeDefined();
            expect(stormsThunder.description).not.toMatch(/ranged spell attack/i);
            expect(stormsThunder.description).not.toMatch(/on a hit/i);
            expect(stormsThunder.description).toContain('within 60 feet');
            expect(stormsThunder.description).toContain('Reaction');
        });
    });
});