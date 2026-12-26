// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Use Magic Device (CLA-374, Rogue Thief 2024): passive toggle handler — owns
// activation/deactivation of the 'use_magic_device' buff on activeBuffs, the
// popup + campaign-log composition (full-string pins below are canonical for
// THIS handler's copy), and input guards. Upstream coverage lives elsewhere:
// automationCollector (categorization), automationService.isInteractiveAutomation,
// automationInfoBuilder defaults, and turnStartEffects each have their own
// suites; CharSpecialActions.useMagicDevice.test.jsx owns row UI + dispatch and
// explicitly delegates handler internals here. One test per behavior path
// (activate / deactivate / custom params / null guards / missing automation);
// the activation/deactivation tests pin BOTH the buff write and the log entry
// of the same path. Deterministic over mocked runtime/log boundaries — pin
// stable contract, update only if the rules change.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './useMagicDeviceHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const { getRuntimeValue, setRuntimeValue } = await import(
    '../../../../hooks/runtime/useRuntimeState.js'
);
const { addEntry } = await import('../../../../services/ui/logService.js');

function makeAction(overrides = {}) {
    return {
        name: 'Use Magic Device',
        automation: {
            type: 'use_magic_device',
            attunementLimit: 4,
            chargeReroll: '1d6',
            chargeRerollSuccess: 6,
            scrollAbility: 'INT',
            scrollCheckDC: '10 + spell_level',
            scrollDisintegratesOnFail: true,
            casting_time: 'passive',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestRogue',
        level: 13,
        ...overrides,
    };
}

function makeGetRuntime(activeBuffs) {
    return vi.fn((_, key) =>
        key === 'activeBuffs' ? activeBuffs : undefined
    );
}

// Canonical popup/log copy owned by this handler (full-string pins).
const ACTIVATE_POPUP =
    'Use Magic Device activated. Attune to up to 4 magic items. Charges: roll 1d6, on 6 use without expending. Scrolls: Intelligence as spellcasting ability. Cantrips/Level 1 cast reliably. Higher levels: Arcana check DC 10 + spell level; on fail, scroll disintegrates.';
const DEACTIVATE_POPUP =
    'Use Magic Device ended. Attunement limit returns to normal.';
const ACTIVATE_LOG =
    'TestRogue activates Use Magic Device: attune up to 4 magic items; charges reroll 1d6 on 6; scrolls cast with INT (Arcana DC 10 + spell level, disintegrates on fail). Charges/scroll clauses GM-adjudicated.';
const DEACTIVATE_LOG =
    'TestRogue deactivates Use Magic Device. Attunement limit returns to normal.';

describe('useMagicDeviceHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('activation: appends the buff after existing buffs, logs the full clause entry, and returns the info popup', async () => {
        // Starts with an existing buff so the exact-write pin also proves
        // preservation + append order (not just the empty-list case).
        getRuntimeValue.mockImplementation(makeGetRuntime([
            { name: 'Other Buff', effect: 'other' },
        ]));
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), 'test-campaign');

        // Popup: the full automation_info payload.
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Use Magic Device',
                automationType: 'use_magic_device',
                description: ACTIVATE_POPUP,
                automation: action.automation,
            },
        });

        // Buff write. NO duration claim: both disk rows (classes.json +
        // 2024/classes.json) author no duration for this persistent toggle —
        // the pre-#631 `|| '1_minute'` fallback fabricated a timed claim.
        // Any fabricated duration is a DEFINED extra key → this exact pin
        // goes RED (undefined-valued keys are ignored by the equality).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestRogue',
            'activeBuffs',
            [
                { name: 'Other Buff', effect: 'other' },
                {
                    name: 'Use Magic Device',
                    effect: 'use_magic_device',
                    hasAutomation: true,
                },
            ],
            'test-campaign'
        );

        // Log: ability_use entry with the full clause detail.
        expect(addEntry).toHaveBeenCalledTimes(1);
        const [campaign, entry] = addEntry.mock.calls[0];
        expect(campaign).toBe('test-campaign');
        expect(entry).toEqual({
            type: 'ability_use',
            characterName: 'TestRogue',
            abilityName: 'Use Magic Device',
            description: ACTIVATE_LOG,
            timestamp: expect.any(Number),
        });
    });

    it('deactivation: removes only this buff preserving others and order, logs deactivation, and returns the info popup', async () => {
        getRuntimeValue.mockImplementation(makeGetRuntime([
            { name: 'Buff A', effect: 'buff_a' },
            { name: 'Use Magic Device', effect: 'use_magic_device' },
            { name: 'Buff B', effect: 'buff_b' },
        ]));
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), 'test-campaign');

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Use Magic Device',
                automationType: 'use_magic_device',
                description: DEACTIVATE_POPUP,
                automation: action.automation,
            },
        });

        // Only the UMD row is filtered out; neighbors and order survive.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestRogue',
            'activeBuffs',
            [
                { name: 'Buff A', effect: 'buff_a' },
                { name: 'Buff B', effect: 'buff_b' },
            ],
            'test-campaign'
        );

        expect(addEntry).toHaveBeenCalledTimes(1);
        const [, entry] = addEntry.mock.calls[0];
        expect(entry.type).toBe('ability_use');
        expect(entry.description).toBe(DEACTIVATE_LOG);
    });

    it('custom parameters: duration rides the authored row and limit/threshold interpolate into buff, popup, and log', async () => {
        getRuntimeValue.mockImplementation(makeGetRuntime([]));

        const result = await handle(
            makeAction({
                automation: {
                    duration: '10_minutes',
                    attunementLimit: 6,
                    chargeReroll: '1d8',
                    chargeRerollSuccess: 5,
                },
            }),
            makePlayerStats(),
            'test-campaign'
        );

        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestRogue',
            'activeBuffs',
            [{
                name: 'Use Magic Device',
                effect: 'use_magic_device',
                duration: '10_minutes',
                hasAutomation: true,
            }],
            'test-campaign'
        );
        // Popup interpolates the limit and success threshold; its
        // "roll 1d6" wording is hardcoded in the handler's composition.
        expect(result.payload.description).toContain('6 magic items');
        expect(result.payload.description).toContain('roll 1d6, on 5 use without expending');
        // Log interpolates all three config values.
        const [, entry] = addEntry.mock.calls[0];
        expect(entry.description).toContain('attune up to 6 magic items');
        expect(entry.description).toContain('charges reroll 1d8 on 5');
    });

    it('activation with null activeBuffs treats it as empty and writes the buff', async () => {
        getRuntimeValue.mockReturnValue(null);

        const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

        expect(result.type).toBe('popup');
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestRogue',
            'activeBuffs',
            [{
                name: 'Use Magic Device',
                effect: 'use_magic_device',
                hasAutomation: true,
            }],
            'test-campaign'
        );
    });

    it('action without automation falls back to the rule-default copy, echoes an empty automation, and fabricates no duration', async () => {
        getRuntimeValue.mockImplementation(makeGetRuntime([]));

        const result = await handle(
            { name: 'Use Magic Device' },
            makePlayerStats(),
            'test-campaign'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.automationType).toBeUndefined();
        expect(result.payload.automation).toEqual({});
        expect(result.payload.description).toBe(ACTIVATE_POPUP);
        // Exact write: defaults match the authored rule copy, and the missing
        // automation fabricates NO duration (#482 idiom: absent → NO claim).
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestRogue',
            'activeBuffs',
            [{
                name: 'Use Magic Device',
                effect: 'use_magic_device',
                hasAutomation: true,
            }],
            'test-campaign'
        );
    });
});
