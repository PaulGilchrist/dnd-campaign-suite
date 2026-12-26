// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// MA-1966 infra lane: the persisted combatSummary.activeCreatureName MIRROR must move on
// EVERY tracker step — Next and Previous — in lockstep with the top-level storage key.
// Pre-fix, the handlers persisted a cloneDeep of the summary whose activeCreatureName
// never moved (only the top-level key did), freezing the boundary stamp the legendary
// gate reads via getCombatContext. This lane owns the exact PERSISTED PAYLOAD BYTES:
// live stamp + the round-scoped lastAppliedTurnStartCreature seed riding the summary
// (the remount-seed copy Initiative.jsx adopts; the __initiative__ bucket is the
// authoritative gate and its writes are pinned by navigationHandlers.test.jsx).
// It also owns the cache-copy ADOPTION face: applyTurnStartGate adopts
// getCombatSummary(campaignName) when non-null, and that adopted copy must be
// re-stamped before the POST — a stale baked mirror must never ship.
//
// Seam distinctness (cite by test name, don't clone):
//   - navigationHandlers.test.jsx → turn-end/turn-start seam law:
//       "should increment round when moving from last creature to first" /
//       "should decrement round when moving from first to last creature" (round bytes),
//       "BUG CLA-198: ..." / "BUG CLA-170: ..." / "BUG CLA-307: ..." (gate passes),
//       __initiative__ lastAppliedTurnStartCreature persistence, the top-level
//       activeCreatureName key alone, null-summary/disabled/#868-floor early returns.
//   - navigationHandlers.wm008-vex-latch.test.js → campaign _Vex_appliedTarget at round wrap.
//   - navigationHandlers.mn013-parry-latch.test.js → _Parry_usedRound round-wrap re-arm.
//   - navigationHandlers.second-turn.test.js → CLA-360 twin-row seam guards.
//   - initiative-init-rolled-handler.test.jsx → round-flag clears at the initiative-rolled seam.
// Old → new map (this sweep):
//   "mid-round step persists the exact summary with the LIVE stamp"  → kept, strengthened
//                                        (lockstep top-level key; strict argument-keyed fakes)
//   "stamp survives cache-copy adoption"                             → kept, strengthened
//                                        (campaign-keyed getCombatSummary strict fake)
//   "rewind step persists the exact summary with the rewound stamp"  → kept, strengthened
//                                        (lockstep top-level key)
//   "round-wrap step persists round 2 AND the wrap creature"         → REDUNDANT: the round:2
//                                        byte is navigationHandlers.test.jsx's
//                                        "should increment round..." face; the stamp byte is
//                                        written by the SAME single statement
//                                        (finalSummary.activeCreatureName = newActiveName)
//                                        the mid-round leg already pins byte-exact.
//   "rewind across round wrap persists decremented round + stamp"    → REDUNDANT: round:1 byte
//                                        owned by "should decrement round..."; stamp statement
//                                        shared with the kept rewind leg.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNextCreatureHandler, createPreviousCreatureHandler } from './navigationHandlers.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import storage from '../../services/ui/storage.js';

const CAMPAIGN = 'test-campaign';

vi.mock('../../services/encounters/initiativeService.js', () => {
    // Initiative-walk seam oracle for this fixture roster: the canonical order, as
    // bytes. Unknown owners/summaries/arity THROW, so a handler mis-wiring the seam
    // can never pass silently. (Table lives inside the hoisted factory — no
    // module-scope TDZ reference.)
    const TURN_ORDER = ['Alice', 'Bob', 'Charlie'];
    const walk = (fnName, flagKey, step) => (...args) => {
        if (args.length !== 2) {
            throw new Error(`${fnName}: expected exactly (summary, activeCreatureName), got ${args.length} args`);
        }
        const [cs, activeName] = args;
        if (!cs || !Array.isArray(cs.creatures)) {
            throw new Error(`${fnName}: unexpected summary ${JSON.stringify(cs)}`);
        }
        const idx = TURN_ORDER.indexOf(activeName);
        if (idx === -1) {
            throw new Error(`${fnName}: unknown active creature ${JSON.stringify(activeName)}`);
        }
        const nextIdx = (idx + step + TURN_ORDER.length) % TURN_ORDER.length;
        // The round flips only when the walk passes the list edge: forward off the
        // last creature, backward off the first.
        const wrapped = step > 0 ? idx === TURN_ORDER.length - 1 : idx === 0;
        return {
            newActiveName: TURN_ORDER[nextIdx],
            [flagKey]: wrapped,
        };
    };
    return {
        getNextCreatureName: vi.fn(walk('getNextCreatureName', 'roundIncrement', 1)),
        getPreviousCreatureName: vi.fn(walk('getPreviousCreatureName', 'roundDecrement', -1)),
    };
});

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    clearPerRoundMajestyTrackers: vi.fn(),
}));

vi.mock('../../services/rules/effects/expirations.js', () => ({
    expireStaleEffects: vi.fn(),
    applyTurnStartEffects: vi.fn(),
    applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()),
}));

// Argument-keyed strict fakes: they return the observed values for the OBSERVED read
// tuples only (enforcement off ⇒ every downstream pass no-ops; note the two-argument
// getRuntimeValue quirk for the enforcement/pendingOAs reads vs the three-argument
// reads from the turn-end fan-out) and THROW on any unknown owner/key/campaign, so new
// fan-out reads surface here explicitly instead of silently widening the fixture.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => {
    const key = (...args) => args.join('\u0000');
    const OBSERVED_READS = new Map([
        [key('campaign', 'enforcement'), null],                    // navigationHandlers L5-001 gate (2-arg quirk)
        [key('campaign', 'pendingOAs'), null],                     // pendingOpportunityAttacks prune (2-arg quirk)
        [key('campaign', 'targetEffects', 'test-campaign'), null], // OA prune bucket read
        [key('campaign', 'enforcement', 'test-campaign'), null],   // turn-end fan-out enforcement gates
        [key('Alice', 'commanderStrikeBonus', 'test-campaign'), null], // MN-003 turn-end lapse (outgoing = Alice)
    ]);
    return {
        getRuntimeValue: vi.fn((...args) => {
            if (!OBSERVED_READS.has(key(...args))) {
                throw new Error(`unexpected getRuntimeValue(${JSON.stringify(args)}) — seed this read in the stamp lane's OBSERVED_READS`);
            }
            return OBSERVED_READS.get(key(...args));
        }),
        setRuntimeValue: vi.fn((owner, gateKey, value, campaign) => {
            // Retained lanes write ONLY the round-scoped turn-start gate here; the
            // assertion face is navigationHandlers.test.jsx (single-home law). Round-wrap
            // latch writes live in that file's wrap tests, not these legs.
            if (!(owner === '__initiative__' && gateKey === 'lastAppliedTurnStartCreature' && campaign === 'test-campaign')) {
                throw new Error(`unexpected setRuntimeValue(${JSON.stringify([owner, gateKey, campaign])}) in the stamp lane`);
            }
        }),
    };
});

vi.mock('../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

// storage.set is reachable in this lane with exactly two keys on one campaign; the
// read/write helpers are never touched by navigationHandlers — calling them throws.
vi.mock('../../services/ui/storage.js', () => ({
    default: {
        set: vi.fn((key, value, campaign) => {
            if (campaign !== 'test-campaign') {
                throw new Error(`storage.set: unknown campaign ${JSON.stringify(campaign)}`);
            }
            if (key !== 'combatSummary' && key !== 'activeCreatureName') {
                throw new Error(`storage.set: unknown key ${JSON.stringify(key)} in the stamp lane`);
            }
        }),
        get: vi.fn((...args) => { throw new Error(`unexpected storage.get(${JSON.stringify(args)})`); }),
        getProperty: vi.fn((...args) => { throw new Error(`unexpected storage.getProperty(${JSON.stringify(args)})`); }),
        setProperty: vi.fn((...args) => { throw new Error(`unexpected storage.setProperty(${JSON.stringify(args)})`); }),
    },
}));

describe('navigationHandlers active-creature boundary stamp (MA-1966 infra)', () => {
    // cs carries a BAKED activeCreatureName — pre-fix every persist re-baked it stale.
    const baseCombatSummary = {
        round: 1,
        activeCreatureName: 'Alice',
        creatures: [
            { name: 'Alice', type: 'player' },
            { name: 'Bob', type: 'player' },
            { name: 'Charlie', type: 'player' },
        ],
    };

    const baseCharacters = [
        { name: 'Alice', computedStats: { hitPoints: 20 } },
        { name: 'Bob', computedStats: { hitPoints: 15 } },
        { name: 'Charlie', computedStats: { hitPoints: 18 } },
    ];

    let combatSummaryRef;
    let roundRef;
    let lastAppliedTurnStartCreatureRef;
    let setCombatSummary;
    let setActiveCreatureName;
    let setRuntimeStateTick;
    // Disk-cache mirror handed back by getCombatSummary (adoption source); null = no copy.
    let cacheCopy;

    const nextArgs = (activeCreatureName) => ({
        combatSummaryRef,
        activeCreatureName,
        campaignName: CAMPAIGN,
        characters: baseCharacters,
        roundRef,
        lastAppliedTurnStartCreatureRef,
        setCombatSummary,
        setActiveCreatureName,
        setRuntimeStateTick,
    });

    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks does NOT undo mockReturnValue/mockImplementation — re-seed
        // every implementation here so no per-test override can leak forward.
        cacheCopy = null;
        getCombatSummary.mockImplementation((campaign) => {
            if (campaign !== CAMPAIGN) {
                throw new Error(`getCombatSummary: unknown campaign ${JSON.stringify(campaign)}`);
            }
            return cacheCopy;
        });
        combatSummaryRef = { current: { ...baseCombatSummary } };
        roundRef = { current: 1 };
        lastAppliedTurnStartCreatureRef = { current: null };
        setCombatSummary = vi.fn();
        setActiveCreatureName = vi.fn();
        setRuntimeStateTick = vi.fn();
    });

    describe('createNextCreatureHandler', () => {
        it('mid-round step persists the byte-exact mirror with the LIVE stamp, in lockstep with the top-level key', async () => {
            await createNextCreatureHandler(nextArgs('Alice'))();

            // Full persisted payload, byte-exact: a pre-fix cloneDeep would re-bake
            // activeCreatureName 'Alice' — the gate must see 'Bob', round 1. The
            // round-scoped gate seed rides the summary as the remount-seed copy.
            const persisted = {
                round: 1,
                activeCreatureName: 'Bob',
                lastAppliedTurnStartCreature: '1:Bob',
                creatures: [
                    { name: 'Alice', type: 'player' },
                    { name: 'Bob', type: 'player' },
                    { name: 'Charlie', type: 'player' },
                ],
            };
            expect(storage.set).toHaveBeenCalledWith('combatSummary', persisted, CAMPAIGN);
            // Lockstep law (the pre-fix defect): the top-level key and the mirror must
            // carry the same live name in the same step — key-only movement is the bug.
            expect(storage.set).toHaveBeenCalledWith('activeCreatureName', 'Bob', CAMPAIGN);
            expect(setCombatSummary).toHaveBeenCalledWith(persisted);
        });

        it('stamp survives cache-copy adoption — a stale getCombatSummary mirror is re-stamped before persist', async () => {
            // applyTurnStartGate adopts getCombatSummary(CAMPAIGN) when non-null;
            // pre-fix the adopted copy's baked boundary shipped straight to the POST.
            // The stale baked name is the discriminator: skip the re-stamp and the
            // payload ships 'StaleCopyCreature'.
            cacheCopy = {
                round: 1,
                activeCreatureName: 'StaleCopyCreature',
                creatures: [
                    { name: 'Alice', type: 'player' },
                    { name: 'Bob', type: 'player' },
                    { name: 'Charlie', type: 'player' },
                ],
            };

            await createNextCreatureHandler(nextArgs('Alice'))();

            // Exact payload: the adopted copy verbatim EXCEPT the re-stamped boundary.
            // Observed shape: the gate seed does NOT ride an adopted copy — applyTurnStartGate
            // stamps it onto updatedSummary, which the adopted cache copy replaces.
            expect(storage.set).toHaveBeenCalledWith('combatSummary', {
                round: 1,
                activeCreatureName: 'Bob',
                creatures: [
                    { name: 'Alice', type: 'player' },
                    { name: 'Bob', type: 'player' },
                    { name: 'Charlie', type: 'player' },
                ],
            }, CAMPAIGN);
            expect(setCombatSummary).toHaveBeenCalledWith({
                round: 1,
                activeCreatureName: 'Bob',
                creatures: [
                    { name: 'Alice', type: 'player' },
                    { name: 'Bob', type: 'player' },
                    { name: 'Charlie', type: 'player' },
                ],
            });
        });
    });

    describe('createPreviousCreatureHandler', () => {
        it('rewind step persists the byte-exact mirror with the rewound stamp, in lockstep with the top-level key', async () => {
            await createPreviousCreatureHandler({
                ...nextArgs('Bob'),
                isPreviousDisabled: false,
            })();

            const persisted = {
                round: 1,
                activeCreatureName: 'Alice',
                lastAppliedTurnStartCreature: '1:Alice',
                creatures: [
                    { name: 'Alice', type: 'player' },
                    { name: 'Bob', type: 'player' },
                    { name: 'Charlie', type: 'player' },
                ],
            };
            expect(storage.set).toHaveBeenCalledWith('combatSummary', persisted, CAMPAIGN);
            expect(storage.set).toHaveBeenCalledWith('activeCreatureName', 'Alice', CAMPAIGN);
            expect(setCombatSummary).toHaveBeenCalledWith(persisted);
        });
    });
});
