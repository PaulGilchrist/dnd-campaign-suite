// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// MN-013 lane: '_Parry_usedRound' reaction round latch — PLAYER_ROUND_LATCH_KEYS family
// round-wrap re-arm. Owned here — ticket-distinct seams only, mapped from source faces
// (function names, not lines):
//   register: PLAYER_ROUND_LATCH_KEYS lists '_Parry_usedRound' (navigationHandlers.js)
//   clear:    clearPlayerRoundLatches() nulls every family key (plus '_cunningStrikeCostUsed'
//             → 0); runRoundWrapHousekeeping() calls it ONLY under the `creature.type ===
//             'player'` guard — that player-only guard is pinned here (unique: base-file wrap
//             fixtures are all-player, wm008's campaign write is unconditional).
//   set:      executeActionManeuvers.js PARRY_USED_ROUND_KEY stamps gate.currentRound —
//             consume/refuse bytes owned by
//             services/automation/handlers/class-fighter-rogue/executeActionManeuvers.parry.mn013.test.js
//             ('accepted parry: die spent, _Parry_usedRound latched…'); do not re-test here.
// Seam table vs siblings (name-keyed cites — navigationHandlers.test.jsx maintains a
// NAME-KEYED cited-face map, refresh 2026-11-28 run2#2226; old numeric :163/:191/:211 retired):
//   stamp/lockstep bytes + round-wrap re-arm  → navigationHandlers.active-creature-stamp.test.jsx (#2254)
//   base dispatch canonicals                  → navigationHandlers.test.jsx (#2226):
//       'should increment round when moving from last creature to first' (wrap positives:
//       clearPerRoundMajestyTrackers, '_cunningStrikeCostUsed' player write, __initiative__ gate)
//       'BUG CLA-198: applies round-scoped turn start effects on NON-wrap steps, once per
//       creature' (non-wrap '_cunningStrikeCostUsed' negative)
//       'BUG CLA-170' / 'BUG CLA-307' seam gates; '#868 FLIP: refuses loudly at the round-1
//       floor' rewind refusal
//   _Vex_appliedTarget wrap re-arm            → navigationHandlers.wm008-vex-latch.test.js (WM-008 twin)
//   rewind-is-not-a-wrap-seam negative        → wm008 owns it FOR THE FAMILY: the parry clear
//       lives inside runRoundWrapHousekeeping, the same call the wm008 rewind test proves the
//       handler never enters (a campaign-latch write before this latch's loop) — re-testing the
//       identical path modulo key here would be a mirror, not a lane.
// Turn-based mandate: the latch re-arms ONLY at the forward round-wrap seam — never a clock.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNextCreatureHandler } from './navigationHandlers.js';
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

describe('MN-013 _Parry_usedRound round-wrap re-arm (one Parry per round)', () => {
    const campaignName = 'test-campaign';
    let combatSummaryRef, roundRef, lastAppliedTurnStartCreatureRef;

    // Player holder + a monster row: the monster shares the wrap loop but must never
    // reach clearPlayerRoundLatches (player-only guard).
    const baseCombatSummary = {
        round: 1,
        creatures: [
            { name: 'EvasiveFighter', type: 'player' },
            { name: 'GoblinSentinel', type: 'monster' },
        ],
    };

    // Byte-level filters over ALL store writes: any stray write (any creature, any
    // value, any count) fails — the exact-byte equality pins the clear byte null,
    // falsifiably distinct from the numeric stamp byte the parry trigger writes.
    const latchWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === '_Parry_usedRound');
    const cunningWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === '_cunningStrikeCostUsed');

    beforeEach(() => {
        vi.clearAllMocks();
        // Fresh default each test (determinism #827). Strict read fake (#2254 template,
        // argument-keyed, 2-param quirk: callers pass (owner, key) only). The whole
        // off-enforcement seam reads exactly two keys: the L5-001 enforcement flag
        // (null ⇒ off ⇒ zero turnState writes) and 'pendingOAs' (the turn-seam OA drop
        // guard, off-lane — null ⇒ empty bucket ⇒ zero writes). Anything else throws:
        // the latch re-arm must be an unconditional seam write, never a read-then-decide
        // on the latch key itself.
        runtimeState.getRuntimeValue.mockImplementation((owner, key) => {
            if (owner === 'campaign' && (key === 'enforcement' || key === 'pendingOAs')) return null;
            throw new Error(`unexpected getRuntimeValue(${owner}, ${key})`);
        });
        combatSummaryRef = { current: { ...baseCombatSummary } };
        roundRef = { current: 1 };
        lastAppliedTurnStartCreatureRef = { current: null };
    });

    function makeHandler() {
        return createNextCreatureHandler({
            combatSummaryRef,
            activeCreatureName: 'EvasiveFighter',
            campaignName,
            characters: [{ name: 'EvasiveFighter', computedStats: { hitPoints: 112 } }],
            roundRef,
            lastAppliedTurnStartCreatureRef,
            setCombatSummary: vi.fn(),
            setActiveCreatureName: vi.fn(),
            setRuntimeStateTick: vi.fn(),
        });
    }

    it('round-wrap: re-arms the stamped latch for the player with exactly one null write; the monster row is skipped', async () => {
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'EvasiveFighter', roundIncrement: true });

        await makeHandler()();

        // Exact bytes + exact count (#786/#744): the holder's latch is re-armed once,
        // to null, campaign-scoped — and the monster never receives the same-key write.
        expect(latchWrites()).toEqual([['EvasiveFighter', '_Parry_usedRound', null, campaignName]]);
        // Whole-function guard, not just this key: the companion reset of
        // clearPlayerRoundLatches targets the player alone.
        expect(cunningWrites()).toEqual([['EvasiveFighter', '_cunningStrikeCostUsed', 0, campaignName]]);
    });

    it('non-wrap step: writes the latch key for no creature (latch persists to the wrap)', async () => {
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'GoblinSentinel', roundIncrement: false });

        await makeHandler()();

        // Byte-level filter over ALL creatures: a stray clear aimed at the incoming
        // creature fails here too, not just one aimed at the holder.
        expect(latchWrites()).toEqual([]);
    });
});
