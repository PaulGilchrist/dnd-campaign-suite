// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Deterministic behavioural contract for tirelessHandler: all boundaries
// (runtime store, dice, log) are mocked; pins are exact strings/values.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './tirelessHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
    resolveDiceExpression: vi.fn((expr) => expr),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { resolveDiceExpression } = await import('../../../combat/automation/automationExpressions.js');
const { rollExpression } = await import('../../../dice/diceRoller.js');

function makePlayerStats(overrides = {}) {
    return {
        name: 'RangerGirl',
        abilities: [{ name: 'Wisdom', bonus: 3 }],
        ...overrides,
    };
}

// Fixture factory: defaults + overrides. The automation override MERGES into
// the default automation (the old `...overrides` tail spread REPLACED it,
// silently dropping the declared resourceKey — masked while the handler's
// `|| 'tirelessUses'` fallback lived; #17 W-RESKEY retired that fallback, so
// the fixture must carry the production shape: the disk row DECLARES its key).
function makeAction(overrides = {}) {
    const { automation: autoOverrides, ...rest } = overrides;
    return {
        name: 'Tireless',
        ...rest,
        automation: {
            type: 'tireless',
            resourceKey: 'tirelessUses',
            ...autoOverrides,
        },
    };
}

// Mutable store backing getRuntimeValue so each case only sets the keys it cares about.
let usesStore = {};

beforeEach(() => {
    vi.clearAllMocks();
    usesStore = { tirelessUses: 3 };
    getRuntimeValue.mockImplementation((_playerName, key) => (
        key in usesStore ? usesStore[key] : undefined
    ));
    rollExpression.mockReturnValue({ total: 5, rolls: [4, 1] });
    resolveDiceExpression.mockImplementation((expr) => expr);
});

describe('tirelessHandler', () => {
    it('refuses with a popup and one refusal log row when no uses remain, spending nothing', async () => {
        usesStore = { tirelessUses: 0 };

        const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Tireless');
        expect(result.payload.description).toBe('Tireless has no uses remaining. Regains all on a Long Rest.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        // W13=G12c promotion: refusal row logged exactly once, zero game writes.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'tireless_refused',
            reason: 'no_uses_remaining',
            description: 'Tireless refused: no uses remaining (regains all on a Long Rest). Nothing spent.',
        }));
    });

    // ── Corrupt uses bucket (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
    // coercion turns a non-numeric bucket into NaN, `NaN <= 0` is FALSE — pre-fix
    // the gate PASSED and the decrement wrote NaN into the runtime store.
    // Validate-first: loud console.error, the exhaustion popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a W13 row). Finite faces untouched.
    // Two faces cover both guard branches: Number() coercion to NaN ('abc';
    // objects/NaN literals take the same path) and a finite-typed but infinite number.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when tirelessUses is %s', async (_label, corrupt) => {
        usesStore = { tirelessUses: corrupt };
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Tireless has no uses remaining. Regains all on a Long Rest.');
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[tirelessHandler] Refusing uses spend — stored uses bucket is not a finite number:',
                'RangerGirl', 'tirelessUses', corrupt,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            // A corrupt store is NOT a W13 refusal row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // ── Missing declared resourceKey (#17 W-RESKEY, owner ruling 2026-12-20 (a)) ───
    // The `|| 'tirelessUses'` default is RETIRED — it mirrored the disk-declared
    // key exactly (dead correct-key launder; 2024/classes.json Ranger lv10
    // declares resourceKey: "tirelessUses"). Validate-first LOUD refusal:
    // console.error + honest popup, ZERO writes, no refusal-log row (a data
    // defect is NOT a W13 exhaustion row).
    it('refuses loudly with zero writes when the row declares no resourceKey', async () => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const action = { name: 'Tireless', automation: { type: 'tireless' } };
            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Tireless');
            expect(result.payload.description).toBe('Tireless could not be used — its automation declares no resource key. Nothing was spent.');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[tirelessHandler] Refusing uses spend — automation declares no resourceKey:',
                'RangerGirl', 'Tireless',
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            // A data defect is NOT a W13 refusal row — no campaign-log row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    describe('uses ladder', () => {
        // Covers the stored/tracked/Wisdom resolution AND campaign-name propagation
        // (every write and read is asserted with 'test-campaign').
        const cases = [
            {
                label: 'stored count decrements under the default key',
                store: { tirelessUses: 2 },
                stats: makePlayerStats(),
                action: makeAction(),
                key: 'tirelessUses',
                next: 1,
            },
            {
                label: 'null stored count falls back to the Wisdom bonus',
                store: { tirelessUses: null },
                stats: makePlayerStats(),
                action: makeAction(),
                key: 'tirelessUses',
                next: 2,
            },
            {
                label: 'tracked resource current wins over the Wisdom bonus',
                store: {},
                stats: makePlayerStats({ _trackedResources: { tirelessUses: { current: 2 } } }),
                action: makeAction(),
                key: 'tirelessUses',
                next: 1,
            },
            {
                label: 'Wisdom 0 floors max uses at 1',
                store: {},
                stats: makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 0 }] }),
                action: makeAction(),
                key: 'tirelessUses',
                next: 0,
            },
            {
                label: 'custom resourceKey from automation is honoured',
                store: { customTirelessUses: 4 },
                stats: makePlayerStats(),
                action: makeAction({ automation: { resourceKey: 'customTirelessUses' } }),
                key: 'customTirelessUses',
                next: 3,
            },
        ];

        it.each(cases)('$label', async ({ store, stats, action, key, next }) => {
            usesStore = store;

            await handle(action, stats, 'test-campaign', null);

            expect(getRuntimeValue).toHaveBeenCalledWith('RangerGirl', key, 'test-campaign');
            expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', key, next, 'test-campaign');
        });
    });

    it('rolls the RESOLVED custom tempHpExpression and stores the rolled total as tempHp', async () => {
        resolveDiceExpression.mockImplementation((expr) => `${expr} [resolved]`);
        rollExpression.mockReturnValue({ total: 7, rolls: [6, 1] });

        await handle(
            makeAction({ automation: { tempHpExpression: '2d6 + WIS modifier' } }),
            makePlayerStats(),
            'test-campaign',
            null
        );

        expect(rollExpression).toHaveBeenCalledWith('2d6 + WIS modifier [resolved]');
        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'tempHp', 7, 'test-campaign');
    });

    describe('invalid roll', () => {
        it.each([
            ['null', null],
            ['a result without a total', { rolls: [1] }],
            ['a zero total', { total: 0, rolls: [0] }],
        ])('popups without writing tempHp or logging when the roll returns %s', async (_label, roll) => {
            rollExpression.mockReturnValue(roll);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('Tireless: Could not calculate temp HP (1d8 + WIS modifier).');
            expect(setRuntimeValue.mock.calls.filter(([ , key]) => key === 'tempHp')).toHaveLength(0);
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    it('success: rolls the default expression, stores tempHp, logs a temp_hp row (#7 family), and returns the composed popup', async () => {
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), 'test-campaign', null);

        expect(rollExpression).toHaveBeenCalledWith('1d8 + WIS modifier');
        expect(setRuntimeValue).toHaveBeenCalledWith('RangerGirl', 'tempHp', 5, 'test-campaign');
        // #7 (owner ruling 2026-12-20 W-LOGFAMILY): the temp-HP grant rides the
        // dedicated temp_hp row class — canonical stamps targetName/amount/
        // sourceName (temp HP is neither the heal hp_change family nor a bare
        // ability_use); the uses-remaining detail rides the description.
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'temp_hp',
            targetName: 'RangerGirl',
            amount: 5,
            sourceName: 'Tireless',
            description: 'RangerGirl used Tireless — gained 5 temporary hit points. Uses remaining: 2.',
        });
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Tireless');
        expect(result.payload.description).toBe(
            '<b>Tireless</b><br/><br/>You push beyond your limits, gaining 5 temporary hit points.<br/><br/>Uses remaining: 2'
        );
        expect(result.payload.automation).toEqual(action.automation);
    });

    it('flows a custom feature name through the popup and the log row', async () => {
        const result = await handle(makeAction({ name: 'Enduring Stride' }), makePlayerStats(), 'test-campaign', null);

        expect(result.payload.name).toBe('Enduring Stride');
        expect(result.payload.description).toBe(
            '<b>Enduring Stride</b><br/><br/>You push beyond your limits, gaining 5 temporary hit points.<br/><br/>Uses remaining: 2'
        );
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            sourceName: 'Enduring Stride',
        }));
    });
});