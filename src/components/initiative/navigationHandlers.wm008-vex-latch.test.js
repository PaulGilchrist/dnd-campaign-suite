// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// WM-008 lane: campaign-scope '_Vex_appliedTarget' auto-apply latch at the ROUND-WRAP seam
// of navigationHandlers. #867 header: "wm008 owns _Vex_appliedTarget" — this file is the
// owner. Never mock the latch logic; only its collaborators (#791).
//
// Owned contract (source bytes: navigationHandlers.js, inside runRoundWrapHousekeeping):
//   next + roundIncrement:true            → exactly ONE null clear per wrap — master can
//                                           re-grant Vex this round; the one-per-round dedupe
//                                           itself lives on the consume side (below)
//   next + roundIncrement:false           → ZERO latch writes (grant persists to the wrap)
//   previous (rewind, even roundDecrement)→ ZERO latch writes — rewind is not a real wrap
//                                           seam (CLA-307 philosophy; the only authored clear
//                                           is the null byte at the forward wrap, #842-style
//                                           armed-vs-null falsifiability). wm008 owns this
//                                           negative FOR THE FAMILY (mn013 header): the parry
//                                           clear lives inside the same runRoundWrapHousekeeping
//                                           call this test proves the handler never enters.
//
// Seam table vs siblings (distinct triggers — adjudicated, do NOT duplicate):
//   initiative-rolled clear (Initiative.jsx — new-initiative event, different trigger)
//                                    → #864 initiative-init-rolled-handler.test.jsx
//   _Parry_usedRound wrap re-arm   → #867 navigationHandlers.mn013-parry-latch.test.js (exemplar)
//   combatSummary stamp bytes      → #866 navigationHandlers.active-creature-stamp.test.jsx
//   base dispatch / canonicals     → navigationHandlers.test.jsx
//   latch SET + one-per-round consume → services/automation/contextBuilder-sync.wm008-vex-consume.test.js
//
// Turn-based mandate: the latch matures only at these initiative seams — no wall-clock here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNextCreatureHandler, createPreviousCreatureHandler } from './navigationHandlers.js';
import * as initiativeService from '../../services/encounters/initiativeService.js';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/encounters/initiativeService.js', () => ({
    getNextCreatureName: vi.fn(),
    getPreviousCreatureName: vi.fn(),
}));
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    clearPerRoundMajestyTrackers: vi.fn(),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({
    expireStaleEffects: vi.fn(),
    applyTurnStartEffects: vi.fn(() => Promise.resolve()),
    applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));

describe('WM-008 round-wrap clears _Vex_appliedTarget latch', () => {
    const campaignName = 'test-campaign';
    let combatSummaryRef, roundRef, lastAppliedTurnStartCreatureRef, setActiveCreatureName;

    const baseCombatSummary = { round: 1, creatures: [{ name: 'Alice', type: 'player' }] };

    // Byte-filter over ALL store writes for this key — any stray write (any scope,
    // any value) fails the negatives, not just one aimed at the exact null byte.
    const latchWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === '_Vex_appliedTarget');

    beforeEach(() => {
        vi.clearAllMocks();
        // Fresh default each test: enforcement off (determinism #827). Strict read fake
        // (#2254 template, argument-keyed): the whole off-enforcement seam reads exactly
        // two keys — the L5-001 enforcement flag (null ⇒ off ⇒ zero turnState writes) and
        // 'pendingOAs' (turn-seam OA drop guard, null ⇒ empty bucket ⇒ zero writes).
        // Anything else throws: the latch clear must be an UNCONDITIONAL seam write, never
        // a read-then-decide on the latch key itself.
        runtimeState.getRuntimeValue.mockImplementation((owner, key) => {
            if (owner === 'campaign' && (key === 'enforcement' || key === 'pendingOAs')) return null;
            throw new Error(`unexpected getRuntimeValue(${owner}, ${key})`);
        });
        combatSummaryRef = { current: { ...baseCombatSummary } };
        roundRef = { current: 1 };
        lastAppliedTurnStartCreatureRef = { current: null };
        setActiveCreatureName = vi.fn();
    });

    function makeNextHandler() {
        return createNextCreatureHandler({
            combatSummaryRef,
            activeCreatureName: 'Alice',
            campaignName,
            characters: [{ name: 'Alice', computedStats: { hitPoints: 20 } }],
            roundRef,
            lastAppliedTurnStartCreatureRef,
            setCombatSummary: vi.fn(),
            setActiveCreatureName,
            setRuntimeStateTick: vi.fn(),
        });
    }

    function makePrevHandler() {
        return createPreviousCreatureHandler({
            combatSummaryRef,
            activeCreatureName: 'Alice',
            campaignName,
            characters: [{ name: 'Alice', computedStats: { hitPoints: 20 } }],
            roundRef,
            lastAppliedTurnStartCreatureRef,
            setCombatSummary: vi.fn(),
            setActiveCreatureName,
            setRuntimeStateTick: vi.fn(),
            isPreviousDisabled: false,
        });
    }

    it('round-wrap: re-arms the latch with exactly one exact-byte null write', async () => {
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'Alice', roundIncrement: true });

        await makeNextHandler()();

        // Exact bytes + exact count (#786/#744): one clear per wrap, to null, campaign-scoped.
        expect(latchWrites()).toEqual([['campaign', '_Vex_appliedTarget', null, campaignName]]);
    });

    it('non-wrap step: zero latch writes (one grant per round persists to the wrap)', async () => {
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'Alice', roundIncrement: false });

        await makeNextHandler()();

        // Liveness first: the step must EXECUTE past the wrap decision — otherwise
        // "zero writes" would pass vacuously on any early return.
        expect(setActiveCreatureName).toHaveBeenCalledWith('Alice');
        expect(latchWrites()).toEqual([]);
    });

    it('rewind across a round boundary: zero latch writes (rewind is not a wrap seam)', async () => {
        roundRef.current = 2;
        initiativeService.getPreviousCreatureName.mockReturnValue({ newActiveName: 'Alice', roundDecrement: true });

        await makePrevHandler()();

        // Liveness first: the rewind must EXECUTE — the round-1 floor refusal (#868)
        // returns before the seam and would also show zero latch writes.
        expect(setActiveCreatureName).toHaveBeenCalledWith('Alice');
        expect(latchWrites()).toEqual([]);
    });
});