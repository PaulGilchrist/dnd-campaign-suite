// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// giantAncestry-cloudsJaunt — Cloud's Jaunt lane seam map (simplest trait:
// no attack gate, no damage, no targetEffects — pure uses-consumption).
//
// This file OWNS:
// - The Cloud's Jaunt direct lane (handleCloudsJauntDirect,
//   giantAncestryTraits.js, hardcoded) as the lane pin table: uses resolution,
//   the spend, the full popup, and the refusal all run through the one live
//   entry point. (The former option-driven dispatch lane retired with its
//   dead module — owner ruling 2026-12-19, :648 dead-code-retire.)
// - uses resolution as ONE table: written counts spend normally (including
//   the LAST use — a gate that over-refuses at 1 fails), and an unwritten key
//   falls back to proficiency max (`?? usesMax` — the lane rides
//   resolveAncestryUses like every other trait; the FENCE M lane-2 inline
//   duplicate read was retired onto the resolver, fixpass#842). The fallback
//   row uses proficiency 4 so a hardcoded 3 cannot pass. The exact key
//   getRuntimeUsesKey("Cloud's Jaunt") === 'cloudsJauntUses' is pinned
//   end-to-end here (read AND the decrement write); the derivation itself
//   lives in src/services/shared/usesKey.test.js.
// - full-string popup composition: success (automationType 'teleport') and
//   the no-uses refusal — W13=A part iv-d: the refusal routes through the
//   shared ancestryNoUsesPopup helper (byte-identical popup + one logged
//   clouds_jaunt_refused row), with a zero-write guard.
// - exactly ONE ability_use log entry with the full teleport description
//   (contrast Hill's Tumble, which logs two).
//
// Owned ELSEWHERE (do not re-pin here):
// - usesKey.test.js — getRuntimeUsesKey derivation itself.
// - targetEffectDefinitions.test.js — registry internals (Cloud's Jaunt
//   creates no targetEffect at all).
//
// Deterministic: pure handler behaviour over an in-memory runtime-store
// mock, no timers, no DOM, no network.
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
    findLastAttack: vi.fn(async () => null),
}));

import {
    handleCloudsJauntDirect,
} from './giantAncestryHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

function makePlayerStats(overrides = {}) {
    return { name: 'TestHero', proficiency: 3, ...overrides };
}

const DIRECT_ACTION = {
    name: "Cloud's Jaunt",
    automation: {
        type: 'clouds_jaunt',
        distance: '30 ft',
        range: '30_ft',
        uses: 'proficiency_bonus',
        recharge: 'long_rest',
        casting_time: '1 bonus action',
    },
};

// The live direct lane, pinned through the lane table.
const LANES = [
    ['handleCloudsJauntDirect (trait lane)', DIRECT_ACTION, (stats) => handleCloudsJauntDirect(DIRECT_ACTION, stats, 'campaign')],
];

// Uses-resolution rows. `written: null` = key absent from the runtime store,
// so the handler falls back to proficiency max. The fallback row carries
// proficiency 4: a hardcoded usesMax of 3 would write 2 instead of 3 and fail.
const USES_ROWS = [
    { label: '3 written uses', written: 3, proficiency: 3, remaining: 2 },
    { label: 'the last written use', written: 1, proficiency: 3, remaining: 0 },
    { label: 'an unwritten key (proficiency fallback)', written: null, proficiency: 4, remaining: 3 },
];

describe("Cloud's Jaunt", () => {
    beforeEach(() => { vi.resetAllMocks(); });

    describe.each(LANES)('%s', (_label, action, invoke) => {
        it.each(USES_ROWS)('resolves $label and spends one: exact-key decrement, full popup, one log', async (row) => {
            getRuntimeValue.mockImplementation((_name, key) => (key === 'cloudsJauntUses' ? row.written : null));

            const result = await invoke(makePlayerStats({ proficiency: row.proficiency }));

            expect(getRuntimeValue).toHaveBeenCalledWith('TestHero', 'cloudsJauntUses', 'campaign');
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'cloudsJauntUses', row.remaining, 'campaign');
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: "Cloud's Jaunt",
                    automationType: 'teleport',
                    description: "Cloud's Jaunt: Teleported up to 30 feet to an unoccupied space they can see.",
                    automation: action.automation,
                },
            });
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', {
                type: 'ability_use',
                characterName: 'TestHero',
                abilityName: "Cloud's Jaunt",
                description: "TestHero used Cloud's Jaunt to teleport up to 30 feet to an unoccupied space they can see.",
            });
        });

        it('refuses at zero uses with the full Long-Rest message, logs clouds_jaunt_refused, zero writes', async () => {
            // Keyed (family idiom, as in USES_ROWS + the corrupt row): the zero
            // face must come from the cloudsJauntUses read — a blanket 0 would
            // pass even if the resolver read the WRONG key (every key → 0 →
            // the same refusal), masking a key-wiring regression.
            getRuntimeValue.mockImplementation((_name, key) => (key === 'cloudsJauntUses' ? 0 : null));

            const result = await invoke(makePlayerStats());

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: "Cloud's Jaunt",
                    description: "Cloud's Jaunt has no uses remaining. Uses will reset on the next Long Rest.",
                    automation: action.automation,
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A part iv-d: the zero-uses refusal routes through the shared
            // ancestryNoUsesPopup helper like every other ancestor — the popup
            // is byte-identical and exactly one refusal row (no_uses_remaining)
            // is logged; game writes stay zero (the row is the only log, before
            // any spend). objectContaining: logFeatureRefusal adds a timestamp.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'clouds_jaunt_refused',
                reason: 'no_uses_remaining',
                characterName: 'TestHero',
                abilityName: "Cloud's Jaunt",
                description: "Cloud's Jaunt refused: no uses remaining (uses will reset on the next Long Rest). Nothing spent.",
            }));
        });

        it('refuses a corrupt stored uses bucket with the defect popup, console.error, zero writes, and no refusal row (FENCE M lanes 1+2)', async () => {
            // fixpass#842 census NaN-GATE TIER-2 FENCE M lanes 1+2: a corrupt
            // cloudsJauntUses coerces to NaN through Number(), and `NaN <= 0`
            // is FALSE — the zero gate would PASS and the spend would write
            // NaN−1 (counter back to "full" = infinite uses). The resolver
            // guard (resolveAncestryUses, lane 1 — Cloud's Jaunt's inline read
            // now rides it, lane 2) refuses FIRST: loud console.error naming
            // the defect + the defect-naming popup, ZERO writes, and no
            // clouds_jaunt_refused row (a corrupt store is NOT a no-uses row).
            getRuntimeValue.mockImplementation((_name, key) => (key === 'cloudsJauntUses' ? 'abc' : null));
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await invoke(makePlayerStats());

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: "Cloud's Jaunt",
                    description: "Cloud's Jaunt could not be used — its stored cloudsJauntUses counter is invalid. Nothing was spent.",
                    automation: action.automation,
                },
            });
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy).toHaveBeenCalledWith(
                "[giantAncestryUtils] Refusing Cloud's Jaunt uses read — stored cloudsJauntUses is not a finite number:",
                'TestHero',
                'abc',
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();

            consoleSpy.mockRestore();
        });
    });
});
