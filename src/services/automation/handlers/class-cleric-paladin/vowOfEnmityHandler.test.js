// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Deterministic: mocks the runtime-state, combat-context, and log seams at
// module boundaries; no timers/DOM/network. Pins the stable handle() entry
// contract: no-charges guard popup + refusal log row, target-selection modal
// (null combat context / null attacker target) with pass-through payload,
// paid activation (charge spend + vowOfEnmityTarget / vowOfEnmityCostPaid /
// target activeBuffs full write census + campaign-log row — pinned with the
// '2' numeric-string fixture so the guard's finiteness-not-typeof coercion
// face rides the same pass), paid transfer, and free reactivation on a
// removed previous target. Corrupt buckets: two representative faces
// ('abc' → NaN coercion, Infinity → catches an isFinite→isNaN regression).
// Authored-0 RESPECTED (channel_divinity ||-chain family fix): the `??` chain
// treats an authored channel_divinity: 0 as a real 0 (refusal), NOT as absent —
// 2024 data (Cleric L1, Paladin L1-2) and 5e Cleric L1 class_specific 0 no
// longer fall through to the default 2. listeners.test.js covers the other
// maxCharges chain shapes.
// Sibling lanes: vowOfEnmityHandler.applyTargetChoice.test.js owns
// applyTargetChoice; vowOfEnmityHandler.listeners.test.js owns
// setupVowTransferListener, the defeated-HP free-reactivation shapes
// (currentHp / hit_points.current / missing-HP), cost-message wording, and
// the absent-authorship loud refusal (the terminal-default-2 fallback was
// RETIRED by B5-13/fixpass#1259 — absent authorship refuses, never fabricates).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './vowOfEnmityHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
    return {
        name: 'Paladin1',
        level: 7,
        class: {
            class_levels: [
                { level: 1 }, { level: 2 }, { level: 3 }, { level: 4 },
                { level: 5 }, { level: 6 }, { level: 7, channel_divinity: 2 },
            ],
        },
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Vow of Enmity',
        automation: { type: 'vow_of_enmity', ...overrides.automation },
        ...(overrides.name ? { name: overrides.name } : {}),
    };
}

function mockRuntimeValues(getters, state = {}) {
    Object.assign(state, getters);
    vi.spyOn(runtimeState, 'getRuntimeValue').mockImplementation((targetName, key, campaign) => {
        const k = `${targetName}:${key}:${campaign}`;
        if (k in state) return state[k];
        if (key in getters) return getters[key];
        return null;
    });
    vi.spyOn(runtimeState, 'setRuntimeValue').mockImplementation(async (targetName, key, value, campaign) => {
        state[`${targetName}:${key}:${campaign}`] = value;
        state[key] = value;
    });
    return state;
}

// ─── handle ───

describe('vowOfEnmityHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns no-charges popup and refusal log row when Channel Divinity is depleted', async () => {
        mockRuntimeValues({ channelDivinityCharges: 0 });

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // W13=A (owner ruling 2026-11-30): table-visible refusal row, zero spend.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'vow_of_enmity_refused',
            reason: 'no_channel_divinity_charges',
            characterName: 'Paladin1',
            abilityName: 'Vow of Enmity',
            description: 'Vow of Enmity refused: no Channel Divinity charges remaining. Nothing spent.',
        }));
    });

    // ── Corrupt channelDivinityCharges bucket (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
    // coercion turns a non-numeric bucket into NaN, `NaN <= 0` is FALSE — pre-fix
    // the gate PASSED and activateVowOfEnmity wrote NaN into the runtime store.
    // Validate-first: loud console.error, the exhaustion popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a W13=A exhaustion row). Finite
    // faces untouched — the numeric-string coercion face is pinned by the '2'
    // fixture in the activation test below. (The applyTargetChoice re-read
    // guard is pinned in vowOfEnmityHandler.applyTargetChoice.test.js.)
    // Two representative faces suffice: a non-numeric string (Number() → NaN)
    // and a finite-type non-finite number (catches an isFinite→isNaN
    // regression); {} and NaN-literal reduce to the same NaN branch as 'abc'.
    // (Same rationale as the applyTargetChoice twin-guard lane.)
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when channelDivinityCharges is %s', async (_label, corrupt) => {
        mockRuntimeValues({ channelDivinityCharges: corrupt });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Vow of Enmity',
                    automationType: 'vow_of_enmity',
                    description: 'No Channel Divinity charges remaining.',
                    automation: makeAction().automation,
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[vowOfEnmity] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
                'Paladin1', corrupt,
            );
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('activates the vow against the combat target: a numeric-string bucket coerces, one charge spent, target/cost/buff writes, log row, silent', async () => {
        // '2' is the strongest single fixture: it rides the guard's
        // FINITENESS-not-typeof contract (a typeof-based guard would over-refuse
        // a numeric string) AND pins the Number() coercion + decrement + the
        // full paid write-set in one pass — same rationale as the
        // applyTargetChoice lane's fixture choice.
        mockRuntimeValues({ channelDivinityCharges: '2', activeBuffs: [] });
        vi.spyOn(damageUtils, 'getCombatContext').mockResolvedValue({
            creatures: [{ name: 'Goblin' }],
        });
        vi.spyOn(damageUtils, 'getTargetFromAttacker').mockReturnValue({ name: 'Goblin' });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('activated against Goblin');
            expect(result.payload.automation).toEqual({ type: 'vow_of_enmity' });
            // Full ordered write census: charge spend ('2' coerced to 1), vow
            // target, cost flag, and the target's activeBuffs entry (exact buff
            // shape read by contextBuilder/badges). No extra writes.
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['Paladin1', 'channelDivinityCharges', 1, campaignName],
                ['Paladin1', 'vowOfEnmityTarget', 'Goblin', campaignName],
                ['Paladin1', 'vowOfEnmityCostPaid', true, campaignName],
                ['Goblin', 'activeBuffs', [{
                    name: 'Vow of Enmity',
                    effect: 'vow_of_enmity',
                    duration: '1_minute',
                    source: 'Paladin1',
                }], campaignName],
            ]);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: 'Paladin1',
                abilityName: 'Vow of Enmity',
                description: expect.stringContaining('Paladin1 used Vow of Enmity against Goblin'),
            }));
            // A finite bucket rides the historical path exactly — no over-refusal.
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('authored channel_divinity: 0 is RESPECTED (?? not ||) — refuses with zero writes and never falls through to class_specific (disk-shaped 2024 Cleric L1 / Paladin L1-2)', async () => {
        // The `||` falsy quirk is FIXED: an authored 0 is no longer treated as
        // absent, so the 3-charge class_specific value does NOT win — the ?? chain
        // respects the authored 0 → max 0 → refusal, zero spend. The fixture is
        // find()-compatible (level-matched entry, no sparse holes).
        mockRuntimeValues({});
        vi.spyOn(damageUtils, 'getCombatContext').mockResolvedValue({
            creatures: [{ name: 'Goblin' }],
        });
        vi.spyOn(damageUtils, 'getTargetFromAttacker').mockReturnValue({ name: 'Goblin' });

        const ps = makePlayerStats({
            level: 3,
            class: {
                class_levels: [
                    { level: 3, channel_divinity: 0, class_specific: { channel_divinity_charges: 3 } },
                ],
            },
        });

        const result = await handle(makeAction(), ps, campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
        // Zero-spend census: authored 0 max → refusal halts before any write.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // W13=A (owner ruling 2026-11-30): table-visible refusal row.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'vow_of_enmity_refused',
            reason: 'no_channel_divinity_charges',
        }));
    });

    it('returns the target-selection modal with pass-through payload when no combat target is available', async () => {
        // null combat context: getTargetFromAttacker is never consulted
        const action = makeAction();
        const playerStats = makePlayerStats();
        mockRuntimeValues({});
        vi.spyOn(damageUtils, 'getCombatContext').mockResolvedValue(null);
        vi.spyOn(damageUtils, 'getTargetFromAttacker').mockReturnValue(null);

        let result = await handle(action, playerStats, campaignName);
        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('vowOfEnmityTarget');
        expect(result.payload).toEqual({ action, playerStats, campaignName });

        // live combat but the attacker has no selected target
        vi.clearAllMocks();
        mockRuntimeValues({});
        vi.spyOn(damageUtils, 'getCombatContext').mockResolvedValue({
            creatures: [{ name: 'Goblin' }],
        });
        vi.spyOn(damageUtils, 'getTargetFromAttacker').mockReturnValue(null);
        result = await handle(action, playerStats, campaignName);
        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('vowOfEnmityTarget');
    });

    it('charges a Channel Divinity charge when transferring to a new live target', async () => {
        mockRuntimeValues({
            channelDivinityCharges: 2,
            activeBuffs: [],
            vowOfEnmityTarget: 'Goblin',
            vowOfEnmityCostPaid: true,
        });
        vi.spyOn(damageUtils, 'getCombatContext').mockResolvedValue({
            creatures: [
                { name: 'Goblin', currentHp: 5 },
                { name: 'Orc', currentHp: 10 },
            ],
        });
        vi.spyOn(damageUtils, 'getTargetFromAttacker').mockReturnValue({ name: 'Orc' });

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
            'Vow of Enmity transferred from Goblin to Orc. (1 Channel Divinity charge remaining).',
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Paladin1',
            'channelDivinityCharges',
            1,
            campaignName,
        );
        // The vow itself moves to the new target.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Paladin1',
            'vowOfEnmityTarget',
            'Orc',
            campaignName,
        );
    });

    it('free reactivation when the previous target is missing from the combat summary', async () => {
        mockRuntimeValues({
            channelDivinityCharges: 2,
            activeBuffs: [],
            vowOfEnmityTarget: 'Goblin',
            vowOfEnmityCostPaid: true,
        });
        vi.spyOn(damageUtils, 'getCombatContext').mockResolvedValue({
            creatures: [
                { name: 'Orc', currentHp: 10 },
            ],
        });
        vi.spyOn(damageUtils, 'getTargetFromAttacker').mockReturnValue({ name: 'Orc' });

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
            'Vow of Enmity reactivated against Orc. Transferred from Goblin. Previous target removed from combat — no Channel Divinity cost.',
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            'Paladin1',
            'channelDivinityCharges',
            expect.any(Number),
            campaignName,
        );
    });
});