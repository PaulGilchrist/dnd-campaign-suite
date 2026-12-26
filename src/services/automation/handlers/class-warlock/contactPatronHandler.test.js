// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Producer-lane unit tests for contactPatronHandler (Contact Patron free-cast latch).
// The stored-count bucket is the single authority: when present it is consumed and
// decremented (Number()-coerced, finite-checked); when absent the latch initializes
// from automation.uses (|| 1 default). Read/write keys are pinned to the exact
// runtime key (_<FeatureName>_freeCastCount, spaces → underscores) via a keyed mock
// router, and popup copy is pinned as full-string own-composition.
// Pure functions over a keyed mock runtime — deterministic, no DOM, no timers, turn-based only.
// The contact_patron_auto_save passive is covered in useLoggedDiceRollDamage.auto-save.test.js;
// automation-object construction is owned by automationInfoBuilder/spell.test.js and the type
// list by automationCollector.types.test.js. This handler never touches pactMagicUtils.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './contactPatronHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

const campaignName = 'campaign';
const PLAYER = 'TestWarlock';
const KEY = '_Contact_Patron_freeCastCount';

const DEPLETED_DESCRIPTION = 'No free casts remaining. Finish a Long Rest to regain them.';

function makeAction(overrides = {}) {
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Contact Patron',
        automation: { type: 'contact_patron', ...automationOverrides },
        ...rest,
    };
}

// Keyed router: only the exact (player, key, campaign) triple resolves — a
// mis-derived read key yields null, so every stored count is provably consumed
// from the pinned latch key.
function mockStoredCount(value, key = KEY) {
    runtimeState.getRuntimeValue.mockImplementation(
        (name, k, campaign) => (name === PLAYER && k === key && campaign === campaignName ? value : null)
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
});

describe('contactPatronHandler', () => {
    describe('depleted latch', () => {
        it.each([[0], [-3]])('returns info popup and never writes when stored count is %i', async (stored) => {
            mockStoredCount(stored);

            const action = makeAction();
            const result = await handle(action, { name: PLAYER }, campaignName);

            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, campaignName);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Contact Patron',
                    description: DEPLETED_DESCRIPTION,
                    automation: action.automation,
                },
            });
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('successful activation', () => {
        it('decrements stored count 1 to 0 and returns full success popup', async () => {
            mockStoredCount(1);

            const action = makeAction();
            const result = await handle(action, { name: PLAYER }, campaignName);

            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, campaignName);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Contact Patron',
                    description: "Contact Patron: Contact Other Plane is prepared and ready to cast without expending a spell slot. You automatically succeed on the spell's saving throw. (0 remaining).",
                    automation: action.automation,
                },
            });
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, 0, campaignName);
        });

        it('decrements the stored latch, not the automation.uses default', async () => {
            // stored 3 with uses absent (usesMax defaults to 1): a usesMax-driven
            // spend would write 0 — only the consumed STORED count writes 2.
            mockStoredCount(3);

            const action = makeAction();
            const result = await handle(action, { name: PLAYER }, campaignName);

            expect(result.payload.description).toContain('(2 remaining)');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, 2, campaignName);
        });

        it('coerces a stringified stored count to a number before decrementing', async () => {
            mockStoredCount('2');

            const result = await handle(makeAction(), { name: PLAYER }, campaignName);

            expect(result.payload.description).toContain('(1 remaining)');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, 1, campaignName);
        });

        it.each([
            ['honors automation.uses', { uses: 3 }, 2],
            ['defaults uses to 1 when automation.uses is missing', {}, 0],
        ])('no stored count: %s', async (_label, automationOverrides, expectedRemaining) => {
            mockStoredCount(null);

            const action = makeAction({ automation: automationOverrides });
            const result = await handle(action, { name: PLAYER }, campaignName);

            expect(result.payload.description).toContain(`(${expectedRemaining} remaining)`);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, expectedRemaining, campaignName);
        });

        it('uses a custom action name in the popup and derives the runtime key from it', async () => {
            mockStoredCount(1, '_My_Patron_Contact_freeCastCount');

            const action = makeAction({ name: 'My Patron Contact' });
            const result = await handle(action, { name: PLAYER }, campaignName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'My Patron Contact',
                    description: "My Patron Contact: Contact Other Plane is prepared and ready to cast without expending a spell slot. You automatically succeed on the spell's saving throw. (0 remaining).",
                    automation: action.automation,
                },
            });
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, '_My_Patron_Contact_freeCastCount', 0, campaignName);
        });

        it('falls back to the default feature name when action.name is missing', async () => {
            mockStoredCount(1);

            const action = { automation: { type: 'contact_patron' } };
            const result = await handle(action, { name: PLAYER }, campaignName);

            expect(result.payload.name).toBe('Contact Patron');
            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, campaignName);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER, KEY, 0, campaignName);
        });
    });

    // ── Corrupt latch (validate-first, NaN-GATE family face) ───────────────
    // fixpass#842 census FENCE W lane 3: 'abc' coerces to NaN through Number(),
    // `NaN <= 0` is FALSE — pre-fix the zero gate PASSED and the spend wrote
    // NaN−1 (counter back to "full" = infinite uses). The Infinity row pins the
    // same guard's FINITNESS contract: typeof Infinity === 'number', so an
    // isNaN-shaped gate would wave it through to the identical infinite-uses
    // spend. The unset baseline is pinned above (auto.uses / 1 default legs);
    // the corrupt faces refuse loudly with zero writes.
    describe('corrupt latch', () => {
        it.each([['abc'], [Infinity]])('refuses with a full-shape popup, one console.error, and zero writes when the stored count is non-finite (%s)', async (stored) => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                mockStoredCount(stored);
                const action = makeAction();

                const result = await handle(action, { name: PLAYER }, campaignName);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Contact Patron',
                        description: 'Contact Patron could not be used — its stored _Contact_Patron_freeCastCount counter is invalid. Nothing was spent.',
                        automation: action.automation,
                    },
                });
                expect(consoleError).toHaveBeenCalledTimes(1);
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            } finally {
                consoleError.mockRestore();
            }
        });
    });
});
