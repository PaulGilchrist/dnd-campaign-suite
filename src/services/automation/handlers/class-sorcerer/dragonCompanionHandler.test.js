// @maintained-by-ai 2026-12-11
// Producer-lane unit tests for dragonCompanionHandler (Summon Dragon free cast):
// handle's uses-gate (depleted popup vs dragonCompanion modal), confirm decrement
// pinned to the exact runtime key (_<FeatureName>_freeCastCount, spaces → underscores),
// and popup copy pinned as full-string own-composition. The keyed runtime mock (same
// pattern as class-warlock/contactPatronHandler.test.js) makes a mis-derived READ key
// resolve to null → usesMax fallback, so the depleted gates provably consume the pinned
// latch key. The direct imports pin that both exports exist — DragonCompanionModal.test.jsx
// mocks this module, and the 2026-11-29 dead-token purge deleted the confirmType/
// 'dragon_companion_confirm' alias + HANDLER_MAP key and the modalName alias export
// (zero importers; do not re-pin them). Automation-object construction is owned by
// automationInfoBuilder/spell.test.js. Pure functions — deterministic, no DOM, no timers.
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
                description: `Dragon Companion: Free cast of Summon Dragon (0 remaining).<br/><br/><em>Open your spell sheet and cast Summon Dragon ${SUCCESS_TAIL}`,
                key: KEY,
            },
            {
                label: 'no-concentration cast',
                action: makeAction(),
                noConcentration: true,
                description: `Dragon Companion: Free cast of Summon Dragon (0 remaining). Does not require Concentration. Duration: 1 minute.<br/><br/><em>Open your spell sheet and cast Summon Dragon ${SUCCESS_TAIL}`,
                key: KEY,
            },
            {
                label: 'custom feature and spell names',
                action: makeAction({ name: 'Custom Dragon', automation: { spell: 'Call Wyrm' } }),
                noConcentration: false,
                description: `Custom Dragon: Free cast of Call Wyrm (0 remaining).<br/><br/><em>Open your spell sheet and cast Call Wyrm ${SUCCESS_TAIL}`,
                key: '_Custom_Dragon_freeCastCount',
            },
        ])('decrements the latch to 0 and pins the full success popup — $label', async ({ action, noConcentration, description, key }) => {
            mockStoredCount(1, key);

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
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, key, 0, campaignName);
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

        it('seeds from usesMax when the latch was never written (null)', async () => {
            mockStoredCount(null);

            const action = makeAction({ automation: { usesMax: 3 } });
            const result = await confirmDragonCompanion(action, { name: PLAYER }, campaignName, false);

            expect(result.payload.description).toBe(
                `Dragon Companion: Free cast of Summon Dragon (2 remaining).<br/><br/><em>Open your spell sheet and cast Summon Dragon ${SUCCESS_TAIL}`
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, 2, campaignName);
        });
    });

    // Digest #25 corrupt-max family (SESSION 29 wave-77 absent-stored ruling) —
    // the dragonCompanion sibling face. The depleted gates' `NaN <= 0` is
    // FALSE, so a corrupt pool fails OPEN: the handle leg would open the modal
    // and the confirm leg would write NaN−1 (counter back to "full" = infinite
    // casts). The two-operand presence pins do NOT cover the ABSENT-stored leg:
    // stored absent → the corrupt automation-data usesMax ('abc' survives the
    // `??`) flows into currentCount RAW. The single-operand guard (shared
    // readDragonCompanionCount, both legs) validates the resolved counter's
    // finitude REGARDLESS of stored presence — loud console.error, ZERO writes,
    // no depletion popup (a corrupt pool is NOT an exhaustion face).
    describe('corrupt free-cast counter — absent-stored divergent face', () => {
        it('confirm leg: corrupt automation usesMax + ABSENT stored refuses — loud console.error, zero writes, no depletion popup (wave-77 absent-stored ruling, digest #25)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockStoredCount(null); // stored ABSENT

            const action = makeAction({ automation: { usesMax: 'abc' } });
            const result = await confirmDragonCompanion(action, { name: PLAYER }, campaignName, false);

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
            expect(consoleError).toHaveBeenCalledWith(
                expect.stringContaining('_Dragon_Companion_freeCastCount is not a finite number'),
                PLAYER,
                { stored: null, usesMax: 'abc' },
            );
            // ZERO writes: no NaN−1 spend, no latch write.
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            consoleError.mockRestore();
        });

        it('handle leg: corrupt automation usesMax + ABSENT stored refuses — no modal opens, zero writes (wave-77 absent-stored ruling, digest #25)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockStoredCount(null); // stored ABSENT

            const action = makeAction({ automation: { usesMax: 'abc' } });
            const result = await handle(action, { name: PLAYER }, campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('could not be used');
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            consoleError.mockRestore();
        });

        it('confirm leg: corrupt STORED count with a finite usesMax refuses too — the family-consistent face (NaN resolved counter)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockStoredCount('abc'); // stored corrupt, usesMax finite (1)

            const result = await confirmDragonCompanion(makeAction(), { name: PLAYER }, campaignName, false);

            expect(result.payload.description).toContain('could not be used');
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            consoleError.mockRestore();
        });

        it('numeric-string usesMax ("3") passes the guard — behavior preserved (finiteness, not typeof; seeds to 2)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockStoredCount(null); // stored ABSENT

            const action = makeAction({ automation: { usesMax: '3' } });
            const result = await confirmDragonCompanion(action, { name: PLAYER }, campaignName, false);

            expect(result.payload.description).toContain('(2 remaining)');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, 2, campaignName);
            expect(consoleError).not.toHaveBeenCalled();
            consoleError.mockRestore();
        });
    });
});
