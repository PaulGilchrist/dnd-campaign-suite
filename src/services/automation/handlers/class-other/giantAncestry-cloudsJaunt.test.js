// @maintained-by-ai 2026-12-15
// giantAncestry-cloudsJaunt — Cloud's Jaunt lane seam map (simplest trait:
// no attack gate, no damage, no targetEffects — pure uses-consumption).
//
// This file OWNS:
// - Both Cloud's Jaunt lanes as ONE pin table: handleCloudsJaunt
//   (giantAncestryDispatch.js, option-driven) and handleCloudsJauntDirect
//   (giantAncestryTraits.js, hardcoded). For the same uses state they emit
//   byte-identical results, so each case runs over both lanes — a lane that
//   drifts from the other fails here, naming itself.
// - uses resolution as ONE table: written counts spend normally (including
//   the LAST use — a gate that over-refuses at 1 fails), and an unwritten key
//   falls back to proficiency max (`?? usesMax`, inline here — other traits
//   ride resolveAncestryUses). The fallback row uses proficiency 4 so a
//   hardcoded 3 cannot pass. The exact key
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
// - giantAncestry-selection.test.js — handle()/handleDirectType() routing,
//   confirmGiantAncestry, option list, getters.
// - usesKey.test.js — getRuntimeUsesKey derivation itself.
// - targetEffectDefinitions.test.js — registry internals (Cloud's Jaunt
//   creates no targetEffect at all).
//
// Deterministic: pure handler behaviour over an in-memory runtime-store
// mock, no timers, no DOM, no network. The OPTION row mirrors
// giantAncestryOptions.GIANT_OPTIONS so rule-data edits fail here on purpose.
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
    handleCloudsJaunt,
    handleCloudsJauntDirect,
} from './giantAncestryHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

function makePlayerStats(overrides = {}) {
    return { name: 'TestHero', proficiency: 3, ...overrides };
}

// Mirrors the GIANT_OPTIONS "Cloud's Jaunt" row — edits to the rule data
// must fail this suite.
const CLOUDS_OPTION = { name: "Cloud's Jaunt", type: 'teleport', range: '30_ft' };

const RESOURCE_POOL_ACTION = {
    name: 'Giant Ancestry',
    description: 'Choose a giant ancestry benefit.',
    automation: { type: 'resource_pool', options: [], recharge: 'short_rest', casting_time: '1 action' },
};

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

// Both lanes produce byte-identical popups/logs for the same uses state —
// pin them through one table so a lane drift names itself on failure.
const LANES = [
    ['handleCloudsJaunt (option lane)', RESOURCE_POOL_ACTION, (stats) => handleCloudsJaunt(RESOURCE_POOL_ACTION, stats, 'campaign', CLOUDS_OPTION)],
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
            getRuntimeValue.mockReturnValue(0);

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
    });
});
