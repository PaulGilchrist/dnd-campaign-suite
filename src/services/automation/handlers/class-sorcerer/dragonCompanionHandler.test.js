// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Producer-lane unit tests for dragonCompanionHandler (Summon Dragon free cast):
// handle's uses-gate (depleted popup vs dragonCompanion modal), the confirm
// decrement + usesMax seeding, both pinned to the exact runtime key
// (_<FeatureName>_freeCastCount, spaces → underscores) via a keyed runtime mock
// (same pattern as class-warlock/contactPatronHandler.test.js) that makes a
// mis-derived READ key resolve to null → usesMax fallback, and the corrupt-counter
// refusal family (non-finite resolved count → loud console.error, zero writes,
// no fail-open NaN spend, no depletion popup). Popup copy is pinned as
// full-string own-composition on every row. Direct imports pin that both exports
// exist — DragonCompanionModal.test.jsx mocks this module, and the 2026-11-29
// dead-token purge deleted the confirmType/'dragon_companion_confirm' alias +
// HANDLER_MAP key and the modalName alias export (zero importers; do not re-pin
// them). Automation-object construction is owned by automationInfoBuilder/spell.test.js.
// Pure functions — deterministic, no DOM, no timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, confirmDragonCompanion } from './dragonCompanionHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

const campaignName = 'test-campaign';
const PLAYER = 'SorcererBoy';
const KEY = '_Dragon_Companion_freeCastCount';

const DEPLETED_DESCRIPTION = 'No free casts remaining. Finish a Long Rest to regain them.';
const SUCCESS_TAIL = 'normally — no spell slot or material components will be consumed.</em>';

function makeAction(overrides = {}) {
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Dragon Companion',
        automation: {
            type: 'dragon_companion', action: 'action', spell: 'Summon Dragon',
            usesMax: 1, recharge: 'long_rest', ...automationOverrides,
        },
        ...rest,
    };
}

// Keyed router: only the exact (player, key, campaign) triple resolves — a
// mis-derived read key yields null (→ usesMax fallback), so every stored count
// is provably consumed from the pinned latch key.
function mockStoredCount(value, key = KEY) {
    runtimeState.getRuntimeValue.mockImplementation(
        (name, k, campaign) => (name === PLAYER && k === key && campaign === campaignName ? value : null)
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
});

describe('dragonCompanionHandler', () => {
    describe('handle (uses gate)', () => {
        it('returns the depleted popup when the stored count is 0', async () => {
            mockStoredCount(0);

            const action = makeAction();
            const result = await handle(action, { name: PLAYER }, campaignName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Dragon Companion',
                    description: DEPLETED_DESCRIPTION,
                    automation: action.automation,
                },
            });
        });

        it('routes to the dragonCompanion modal when uses remain', async () => {
            mockStoredCount(1);

            const action = makeAction();
            const playerStats = { name: PLAYER };
            const result = await handle(action, playerStats, campaignName);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('dragonCompanion');
            expect(result.payload.noConcentrationOption).toBe(true);
            expect(result.payload.action).toBe(action);
            expect(result.payload.playerStats).toBe(playerStats);
            expect(result.payload.campaignName).toBe(campaignName);
        });
    });

    describe('confirmDragonCompanion', () => {
        it.each([
            {
                label: 'standard cast',
                action: makeAction(),
                noConcentration: false,
                stored: 1,
                newCount: 0,
                description: `Dragon Companion: Free cast of Summon Dragon (0 remaining).<br/><br/><em>Open your spell sheet and cast Summon Dragon ${SUCCESS_TAIL}`,
                key: KEY,
            },
            {
                label: 'no-concentration cast',
                action: makeAction(),
                noConcentration: true,
                stored: 1,
                newCount: 0,
                description: `Dragon Companion: Free cast of Summon Dragon (0 remaining). Does not require Concentration. Duration: 1 minute.<br/><br/><em>Open your spell sheet and cast Summon Dragon ${SUCCESS_TAIL}`,
                key: KEY,
            },
            {
                label: 'custom feature and spell names',
                action: makeAction({ name: 'Custom Dragon', automation: { spell: 'Call Wyrm' } }),
                noConcentration: false,
                stored: 1,
                newCount: 0,
                description: `Custom Dragon: Free cast of Call Wyrm (0 remaining).<br/><br/><em>Open your spell sheet and cast Call Wyrm ${SUCCESS_TAIL}`,
                key: '_Custom_Dragon_freeCastCount',
            },
            {
                label: 'absent latch seeds from usesMax',
                action: makeAction({ automation: { usesMax: 3 } }),
                noConcentration: false,
                stored: null,
                newCount: 2,
                description: `Dragon Companion: Free cast of Summon Dragon (2 remaining).<br/><br/><em>Open your spell sheet and cast Summon Dragon ${SUCCESS_TAIL}`,
                key: KEY,
            },
            {
                label: 'numeric-string usesMax coerces (finiteness, not typeof)',
                action: makeAction({ automation: { usesMax: '3' } }),
                noConcentration: false,
                stored: null,
                newCount: 2,
                description: `Dragon Companion: Free cast of Summon Dragon (2 remaining).<br/><br/><em>Open your spell sheet and cast Summon Dragon ${SUCCESS_TAIL}`,
                key: KEY,
            },
        ])('decrements the latch and pins the full success popup — $label', async ({ action, noConcentration, stored, newCount, description, key }) => {
            mockStoredCount(stored, key);

            const result = await confirmDragonCompanion(action, { name: PLAYER }, campaignName, noConcentration);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description,
                    automation: { ...action.automation, noConcentration },
                },
            });
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, key, newCount, campaignName);
        });

        it('returns the depleted popup and never writes when the stored count is 0', async () => {
            mockStoredCount(0);

            const action = makeAction();
            const result = await confirmDragonCompanion(action, { name: PLAYER }, campaignName, false);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Dragon Companion',
                    description: DEPLETED_DESCRIPTION,
                    automation: action.automation,
                },
            });
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    // Corrupt-counter refusal family: a non-finite resolved counter — corrupt
    // stored bucket, OR corrupt automation usesMax flowing through the `??`
    // when the stored latch is absent (digest #25 / SESSION 29 wave-77
    // absent-stored ruling) — must refuse loudly. `NaN <= 0` is FALSE, so
    // without the guard a corrupt pool fails OPEN: the handle leg would open
    // the modal and the confirm leg would write NaN−1 (counter back to "full"
    // = infinite casts). A corrupt pool is a data defect, NOT an exhaustion
    // face: loud console.error naming the key, ZERO writes, no depletion popup.
    describe('corrupt free-cast counter refusal', () => {
        it.each([
            { label: 'handle leg — corrupt automation usesMax, absent stored', leg: 'handle', stored: null, usesMax: 'abc' },
            { label: 'confirm leg — corrupt automation usesMax, absent stored', leg: 'confirm', stored: null, usesMax: 'abc' },
            { label: 'confirm leg — corrupt stored count with finite usesMax', leg: 'confirm', stored: 'abc', usesMax: 1 },
        ])('refuses with a loud console.error and zero writes — $label', async ({ leg, stored, usesMax }) => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockStoredCount(stored);

            const action = makeAction({ automation: { usesMax } });
            const result = leg === 'handle'
                ? await handle(action, { name: PLAYER }, campaignName)
                : await confirmDragonCompanion(action, { name: PLAYER }, campaignName, false);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Dragon Companion',
                    description: 'Dragon Companion could not be used — its stored _Dragon_Companion_freeCastCount counter is invalid. Nothing was spent.',
                    automation: action.automation,
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(consoleError.mock.calls[0][0]).toContain('_Dragon_Companion_freeCastCount is not a finite number');
            // ZERO writes: no NaN−1 spend, no latch write.
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            consoleError.mockRestore();
        });
    });
});