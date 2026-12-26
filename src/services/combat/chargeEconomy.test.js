// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * LANE: chargeEconomy.js — the L5-002 STORE BRIDGE (cloneDeep + persist on the
 * campaign turnState key) plus its read-only G8a=B FORECAST (chargeSlotState,
 * owner ruling 2026-11-30). Not gate decisions, not budget math (charge-trio
 * split discipline #927):
 *  - canTakeAction.test.js (#988): pure gate truth-table canon — gate-decision
 *    faces live THERE only; its header explicitly excludes charge legs
 *    (.charge/chargeEconomy), so this file stays the sole bridge owner.
 *  - assertCanAct.charge.test.js (#984/#2068): assertCanAct charge-on-allow
 *    semantics — bucket classification is classifyBucket.test.js's (#984);
 *    this file never re-classifies buckets, it feeds bucket strings in.
 *  - turnState.test.js: spend/refund/spendMovement math incl. per-creature
 *    isolation and junk-input clamping — the bridge pins ONE creature and
 *    cites it rather than duplicating multi-actor math.
 * Pinned HERE: off-switch zero-writes (L1–4 guarantee — for the boolean fns
 * AND the forecast's 'inactive'), exact persisted bytes (#829), consume-exact-
 * once + no phantom refund (#744), and forecast purity: 'available'/'exhausted'
 * tracks the SAME spend seam chargeSlot uses and never spends (G8a=B — the
 * shake modals' confirm-time deny needs that distinction, which chargeSlot's
 * boolean false cannot carry: off no-op and exhausted deny both return false).
 * State-only seams, no timers, no wall-clock (#app no-timers CANON).
 * Runtime-store boundary mocked (sibling convention — the real hook owns
 * network/SSE); turnState.js unmocked (#791).
 *
 * Structure: one scenario per store state — each test asserts EVERY exported
 * fn's behavior for that state (bridge no-op + forecast 'inactive' where the
 * state is off), so the boolean API and the forecast can never drift apart
 * un-pinned.
 * OLD → NEW MAP (9 → 7): the 3-test chargeSlotState describe folded into the
 * scenario tests (off-switches → 1/2/4, free/special → 3); the seam-tracking
 * test survives on its own — it is the forecast's only unique behavior.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { chargeSlot, refundSlot, chargeMovement, chargeSlotState } from './chargeEconomy.js';
import { emptyTurnEntry } from './turnState.js';

const CAMPAIGN = 'test-campaign';
const ON = { mode: 'on', actionEconomy: true, movementBudget: true };
const OFF = { mode: 'off' };
const SLOT = { creatureName: 'Rakan', bucket: 'action', campaignName: CAMPAIGN };
const MOVE = { creatureName: 'Rakan', feet: 15, campaignName: CAMPAIGN };

/** Faithful in-memory store: reads serve from the map, persists write back. */
function bridgeStore(map) {
    getRuntimeValue.mockImplementation((characterKey, key) => map[`${characterKey}.${key}`] ?? null);
    setRuntimeValue.mockImplementation((characterKey, key, value) => {
        map[`${characterKey}.${key}`] = value;
    });
}

beforeEach(() => vi.clearAllMocks());

describe('chargeEconomy store bridge + forecast (L5-002, G8a=B)', () => {
    it('enforcement OFF (or absent) ⇒ every fn no-ops / forecasts "inactive", zero writes', () => {
        bridgeStore({
            'campaign.enforcement': OFF,
            // spent state present, yet off-mode must not even un-charge it —
            // and the forecast must say "inactive", never "exhausted"
            'campaign.turnState': { Rakan: { ...emptyTurnEntry(), actionsUsed: 1 } },
        });
        expect(chargeSlot(SLOT)).toBe(false);
        expect(refundSlot(SLOT)).toBe(false);
        expect(chargeMovement(MOVE)).toBe(0);
        expect(chargeSlotState(SLOT)).toBe('inactive');

        // absent enforcement key entirely ⇒ same off leg, still zero writes
        bridgeStore({ 'campaign.turnState': { Rakan: { ...emptyTurnEntry(), actionsUsed: 1 } } });
        expect(chargeSlot(SLOT)).toBe(false);
        expect(chargeSlotState(SLOT)).toBe('inactive');
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('sub-flags gate independently: actionEconomy off no-ops slot fns; movementBudget off no-ops movement', () => {
        bridgeStore({
            'campaign.enforcement': { mode: 'on', actionEconomy: false, movementBudget: true },
            'campaign.turnState': { Rakan: { ...emptyTurnEntry(), actionsUsed: 1 } },
        });
        expect(chargeSlot(SLOT)).toBe(false);
        expect(refundSlot(SLOT)).toBe(false);
        expect(chargeSlotState(SLOT)).toBe('inactive'); // off is "inactive", not a deny signal

        bridgeStore({ 'campaign.enforcement': { mode: 'on', actionEconomy: true, movementBudget: false } });
        expect(chargeMovement(MOVE)).toBe(0);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('free/special buckets succeed / forecast "available" WITHOUT writing (charge and refund)', () => {
        bridgeStore({ 'campaign.enforcement': ON, 'campaign.turnState': {} });
        for (const bucket of ['free', 'special']) {
            expect(chargeSlot({ ...SLOT, bucket })).toBe(true);
            expect(refundSlot({ ...SLOT, bucket })).toBe(true);
            expect(chargeSlotState({ ...SLOT, bucket })).toBe('available');
        }
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('missing creature or campaign ⇒ all refuse / forecast "inactive", zero writes', () => {
        bridgeStore({ 'campaign.enforcement': ON, 'campaign.turnState': {} });
        expect(chargeSlot({ ...SLOT, creatureName: null })).toBe(false);
        expect(chargeSlot({ ...SLOT, campaignName: null })).toBe(false);
        expect(refundSlot({ ...SLOT, creatureName: null })).toBe(false);
        expect(chargeMovement({ ...MOVE, creatureName: null })).toBe(0);
        expect(chargeSlotState({ ...SLOT, creatureName: null })).toBe('inactive');
        expect(chargeSlotState({ ...SLOT, campaignName: null })).toBe('inactive');
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('action slot seams: charge once, refuse exhausted, refund, refuse phantom — exact bytes (#744)', () => {
        const map = { 'campaign.enforcement': ON, 'campaign.turnState': null }; // null-store must freshen
        bridgeStore(map);

        expect(chargeSlot(SLOT)).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'turnState',
            { Rakan: { ...emptyTurnEntry(), actionsUsed: 1 } }, CAMPAIGN);

        // consume-exact-once / double-click race backstop: refusals, zero extra writes
        expect(chargeSlot(SLOT)).toBe(false);
        expect(chargeSlot(SLOT)).toBe(false);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(map['campaign.turnState']).toEqual({ Rakan: { ...emptyTurnEntry(), actionsUsed: 1 } });

        expect(refundSlot(SLOT)).toBe(true);
        expect(setRuntimeValue).toHaveBeenLastCalledWith(
            'campaign', 'turnState',
            { Rakan: { ...emptyTurnEntry(), actionsUsed: 0 } }, CAMPAIGN);

        // no phantom credit when nothing is spent
        expect(refundSlot(SLOT)).toBe(false);
        expect(setRuntimeValue).toHaveBeenCalledTimes(2);
    });

    it('chargeMovement persists feet + hasMoved exact bytes; junk feet charge nothing', () => {
        bridgeStore({ 'campaign.enforcement': ON, 'campaign.turnState': null });
        expect(chargeMovement(MOVE)).toBe(15);
        expect(setRuntimeValue).toHaveBeenLastCalledWith(
            'campaign', 'turnState',
            { Rakan: { ...emptyTurnEntry(), movementUsedFeet: 15, hasMoved: true } }, CAMPAIGN);

        // spendMovement clamps junk to feetCharged 0 — the bridge must not
        // persist a no-op write for it
        expect(chargeMovement({ ...MOVE, feet: 0 })).toBe(0);
        expect(chargeMovement({ ...MOVE, feet: -20 })).toBe(0);
        expect(chargeMovement({ ...MOVE, feet: 'x' })).toBe(0);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    });

    it('forecast tracks the SAME spend seam chargeSlot uses: available → exhausted, and never spends (G8a=B)', () => {
        const map = { 'campaign.enforcement': ON, 'campaign.turnState': null };
        bridgeStore(map);
        expect(chargeSlotState(SLOT)).toBe('available');
        expect(setRuntimeValue).not.toHaveBeenCalled(); // forecast wrote nothing

        expect(chargeSlot(SLOT)).toBe(true); // spend once (1 write)
        expect(chargeSlotState(SLOT)).toBe('exhausted');
        expect(chargeSlotState(SLOT)).toBe('exhausted'); // repeat forecasts, still zero extra writes
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(map['campaign.turnState']).toEqual({ Rakan: { ...emptyTurnEntry(), actionsUsed: 1 } });
    });
});