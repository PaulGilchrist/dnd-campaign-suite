// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Nature's Veil handler tests. Fully deterministic: the runtime store,
// expiration queue, log service and combat summary are mocked; assertions pin
// the handler's observable contract (resource accounting, Invisible condition,
// _activeInvisibility_ latch, expire-on-next-creature resolution, popup copy,
// campaign-log rows). Table-driven where several input shapes share one
// behavior. Lanes owned elsewhere: _activeInvisibility_ CONSUMPTION by
// hostile-action end-of-invisibility (invisibilityService.test.js), tracked-
// resource max DEFINITION (trackedResourcesSubclass.test.js), sanctuary keys
// (naturesSanctuaryHandler.test.js), expiration queue internals
// (expirations_expireStaleEffects.test.js). Duration is combat-scoped:
// addExpiration is called with rounds: undefined and expireOnCreatureName
// resolved from initiative order — no wall-clock/minutes×rounds timer.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './naturesVeilHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { addExpiration } = await import('../../../rules/effects/expirations.js');
const { getCombatSummary } = await import('../../../encounters/combatData.js');

const CAMPAIGN = 'test-campaign';
const NAME = "Nature's Veil";
const FULL_POPUP_DESC = `<b>${NAME}</b><br/><br/>You invoke spirits of nature to magically hide yourself. You gain the <b>Invisible</b> condition until the end of your next turn.<br/><br/>Uses remaining: 2`;

function makePlayerStats(overrides = {}) {
    return {
        name: 'RangerGirl',
        abilities: [{ name: 'Wisdom', bonus: 3 }],
        level: 14,
        class: { name: 'Ranger' },
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: NAME,
        automation: {
            type: 'natures_veil',
            resourceKey: 'naturesVeilUses',
            recharge: 'long_rest',
            ...overrides.automation,
        },
        ...overrides,
    };
}

// Runtime-store router: only the keys the handler reads return values.
function mockStore({ uses = 3, conditions = [], buffs, usesKey = 'naturesVeilUses' } = {}) {
    getRuntimeValue.mockImplementation((_playerName, key) => {
        if (key === usesKey) return uses;
        if (key === 'activeConditions') return conditions;
        if (key === 'activeBuffs') return buffs;
        return undefined;
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    mockStore();
    getCombatSummary.mockReturnValue(null);
});

describe('naturesVeilHandler', () => {
    it.each([0, -1])('returns the exhaustion popup and writes nothing when uses are %i', async (uses) => {
        mockStore({ uses });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: NAME,
                description: `${NAME} has been used and cannot be used again until a Long Rest.`,
                automation: makeAction().automation,
            },
        });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        // Refusal lane (W13=A): exactly one campaign-log row, popup unchanged.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'natures_veil_refused',
            reason: 'no_uses_remaining',
            characterName: 'RangerGirl',
            abilityName: NAME,
            description: `${NAME} refused: no uses remaining (recharges on a Long Rest). Nothing spent.`,
        }));
    });

    // ── Corrupt uses bucket (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
    // coercion turns a non-numeric bucket into NaN, `NaN <= 0` is FALSE — pre-fix
    // the gate PASSED and the decrement wrote NaN into the runtime store.
    // Validate-first: loud console.error, the exhaustion popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a W13 row). Finite faces untouched.
    // Two post-coercion faces only: 'abc' is the canonical non-numeric (and
    // Number({}) / Number(NaN) collapse to the SAME NaN gate input), while
    // Infinity is the finite-check's other face — together they pin the whole
    // !Number.isFinite branch.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when naturesVeilUses is %s', async (_label, corrupt) => {
        mockStore({ uses: corrupt });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: NAME,
                    description: `${NAME} has been used and cannot be used again until a Long Rest.`,
                    automation: makeAction().automation,
                },
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[naturesVeilHandler] Refusing uses spend — stored uses bucket is not a finite number:',
                'RangerGirl', 'naturesVeilUses', corrupt,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            // A corrupt store is NOT a W13 refusal row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('finite coercion faces are untouched: a numeric-string bucket still decrements, silently', async () => {
        // The guard checks FINITENESS, not typeof — '3' coerces finite and must
        // ride the historical path exactly (no over-refusal).
        mockStore({ uses: '3' });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

            expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'naturesVeilUses', 2, CAMPAIGN);
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('spends a use, applies the Invisible condition and latch, returns the popup, and logs the use', async () => {
        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        // Resource decrement, Invisible condition, hostile-action latch.
        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'naturesVeilUses', 2, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'activeConditions', ['invisible'], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', '_activeInvisibility_RangerGirl', 'RangerGirl', CAMPAIGN);

        // User-facing popup, fully composed.
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: NAME,
                description: FULL_POPUP_DESC,
                automation: makeAction().automation,
            },
        });

        // Project law: every automation logs — exactly one row.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
            type: 'ability_use',
            characterName: 'RangerGirl',
            abilityName: NAME,
            description: `RangerGirl used ${NAME} — Bonus Action, gained Invisible condition until end of next turn. Uses remaining: 2.`,
        });
    });

    it.each([
        ['existing conditions are preserved', ['fatigued'], ['fatigued', 'invisible']],
        ['null is coerced to an empty list', null, ['invisible']],
        ['non-array is coerced to an empty list', 'invisible', ['invisible']],
    ])('activeConditions: %s', async (_label, stored, expected) => {
        mockStore({ conditions: stored });

        await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'activeConditions', expected, CAMPAIGN);
    });

    // Mixed-case face only: 'Invisible' subsumes the lowercase row (it
    // discriminates BOTH the skip-write check and the toLowerCase() branch).
    it('skips the condition write when Invisible is already active in any case, but still spends the use', async () => {
        mockStore({ conditions: ['Invisible'] });

        await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'naturesVeilUses', 2, CAMPAIGN);
        const conditionCalls = vi.mocked(setRuntimeValue).mock.calls.filter(c => c[1] === 'activeConditions');
        expect(conditionCalls).toHaveLength(0);
    });

    it.each([
        ['a custom feature name', 'Veil of Shadows'],
        ['the default name when the action has none', undefined],
    ])('popup uses %s', async (_label, actionName) => {
        const expected = actionName || NAME;

        const result = await handle(makeAction({ name: actionName }), makePlayerStats(), CAMPAIGN, null);

        expect(result.payload.name).toBe(expected);
        expect(result.payload.description).toContain(`<b>${expected}</b>`);
    });

    const creature = (name) => ({ name });
    it.each([
        ['no combat summary → null', null, null],
        ['a creature follows the player → Goblin1', [creature('RangerGirl'), creature('Goblin1'), creature('Goblin2')], 'Goblin1'],
        ['the player is last and wraps to first → Goblin1', [creature('Goblin1'), creature('RangerGirl')], 'Goblin1'],
        ['the player is not in the summary → null', [creature('Goblin1'), creature('Goblin2')], null],
    ])('expiration: %s', async (_label, creatures, expected) => {
        getCombatSummary.mockReturnValue(creatures ? { creatures } : null);

        await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'RangerGirl',
            targetName: 'RangerGirl',
            effects: [{ type: 'condition', condition: 'invisible' }],
            campaignName: CAMPAIGN,
            rounds: undefined,
            expireOnCreatureName: expected,
        });
    });

    it.each([
        ['tracked-resource max wins → decrements to 4', null, { _trackedResources: { naturesVeilUses: { current: 5 } } }, 4],
        ['Wisdom bonus is the fallback max → decrements to 2', null, {}, 2],
        ['no Wisdom ability floors the fallback at 1 use → decrements to 0', null, { abilities: [], _trackedResources: null }, 0],
        // (The '3' string-coercion face lives in the dedicated
        // "finite coercion faces are untouched" test — strictly stronger there:
        // it also pins the ABSENCE of the loud refusal.)
    ])('max uses: %s', async (_label, storedUses, statsOverrides, expected) => {
        mockStore({ uses: storedUses });

        await handle(makeAction(), makePlayerStats(statsOverrides), CAMPAIGN, null);

        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'naturesVeilUses', expected, CAMPAIGN);
    });

    it('a custom resourceKey is honored', async () => {
        mockStore({ usesKey: 'customVeilUses' });
        const action = { name: NAME, automation: { type: 'natures_veil', recharge: 'long_rest', resourceKey: 'customVeilUses' } };

        await handle(action, makePlayerStats(), CAMPAIGN, null);

        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'customVeilUses', 2, CAMPAIGN);
    });

    // #17 W-RESKEY (owner ruling 2026-12-20, sub-question (a)): the
    // `|| 'naturesVeilUses'` default is RETIRED — it mirrored the disk-declared
    // key exactly (dead correct-key launder; 2024/classes.json Ranger lv14
    // declares resourceKey: "naturesVeilUses"). Validate-first LOUD refusal:
    // console.error + honest popup, ZERO writes, no refusal-log row (a data
    // defect is NOT a W13 exhaustion row), no expiration.
    it('refuses loudly with zero writes when the row declares no resourceKey', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const action = { name: NAME, automation: { type: 'natures_veil', recharge: 'long_rest' } };
            const result = await handle(action, makePlayerStats(), CAMPAIGN, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe(NAME);
            expect(result.payload.description).toBe(`${NAME} could not be used — its automation declares no resource key. Nothing was spent.`);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[naturesVeilHandler] Refusing uses spend — automation declares no resourceKey:',
                'RangerGirl', NAME,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            // A data defect is NOT a W13 refusal row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // ── S314 — the Hide reveal marker release (the S311 grant-side shape,
    // mirrored from invisibilityShared.js resolveGrantBuffs) ──
    // A creature that Hid FIRST carries the reveal marker; Nature's Veil
    // landing on it LATER must retire the marker so hiddenRevealService leg 2
    // can never fire on the grant's condition (a damage-taken Hide terminator
    // must not cut "until end of your next turn" short — the feature's own
    // text carries no damage terminator). The grant stamps NO buff row of its
    // own, so the release is the whole ownership transfer.
    const HIDE_MARKER = { name: 'Hide', effect: 'advantage_on_stealth' };

    it('S314 marker-first: the Hide marker is released in one write and the release logs its own honest row', async () => {
        mockStore({ buffs: [HIDE_MARKER, { name: 'Other Buff', effect: 'other' }] });

        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        // ONE activeBuffs write: the marker is filtered out, the sibling buff survives.
        const buffCalls = setRuntimeValue.mock.calls.filter(
            call => call[1] === 'activeBuffs' && call[0] === 'RangerGirl',
        );
        expect(buffCalls).toHaveLength(1);
        expect(buffCalls[0][2]).toEqual([{ name: 'Other Buff', effect: 'other' }]);

        // The grant still lands whole: use spent, condition stamped, latch armed,
        // expiration registered, popup unchanged.
        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'naturesVeilUses', 2, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'activeConditions', ['invisible'], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', '_activeInvisibility_RangerGirl', 'RangerGirl', CAMPAIGN);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(result.payload.description).toBe(FULL_POPUP_DESC);

        // TWO rows: the grant + the marker release (release-only-on-actual-release).
        expect(addEntry).toHaveBeenCalledTimes(2);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'ability_use',
            characterName: 'RangerGirl',
            abilityName: NAME,
            description: expect.stringContaining('Hide reveal marker was released'),
        }));
    });

    it('S314 inert control: no marker → no activeBuffs write and no release row (the grant row stays byte-unchanged)', async () => {
        mockStore({ buffs: [{ name: 'Other Buff', effect: 'other' }] });

        await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        const buffCalls = setRuntimeValue.mock.calls.filter(call => call[1] === 'activeBuffs');
        expect(buffCalls).toHaveLength(0);
        // The grant's own row is the only log row (project law: every
        // automation logs — the inert release never fabricates a second one).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            description: expect.stringContaining(`used ${NAME}`),
        }));
    });

    it('S314 marker identity is exact: a differently-named advantage_on_stealth row is NOT the marker (no release)', async () => {
        // hiddenRevealService.js:42 keys on BOTH name AND effect — a
        // Trickster's-Blessing-style row must never be released by this grant.
        mockStore({ buffs: [{ name: 'Blessing of the Trickster', effect: 'advantage_on_stealth' }] });

        await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        const buffCalls = setRuntimeValue.mock.calls.filter(call => call[1] === 'activeBuffs');
        expect(buffCalls).toHaveLength(0);
        expect(addEntry).toHaveBeenCalledTimes(1);
    });
});
