// @maintained-by-ai 2026-12-13
// Lane: Initiative.jsx 'initiative-rolled' window-event listener (Initiative.jsx:934-974 —
// fixpass#340 refresh; was :915-955) —
// the GM-side initiative seam. Owned contract (per-creature seam law, owner
// ruling 2026-11-10 — a roll signals new combat ONLY for the creature that
// rolled; detail-less join dispatches clear nobody):
//   1. null-summary guard → zero store/log/expiry writes
//   2. WM-008 campaign latch '_Vex_appliedTarget' + pendingOAs drop clear once
//      per event (campaign-level seam laws, unconditional)
//   3. ONLY the ROLLING PLAYER's per-round latch resets (exact bytes); every
//      other creature, NPCs and thief's-reflex second-turn entries get ZERO
//      writes; a detail-less dispatch (EB Join / Add-to-Initiative join seam),
//      a roller absent from the board, and a roll by an ON-BOARD NON-PLAYER
//      (the player type guard — NPCs hold no player latches) all clear nobody
//   4. Hunter's Mark concentration cleared + persisted byte-exactly ONLY for
//      the roller; a roll by a non-HM concentrator preserves the spell and
//      persists NOTHING (no storage write rides that roll)
//   5. dominated pendingExpirations cleared via clearExpirationEffects with exact
//      args ONLY in the roller's queue; non-dominated entries survive in the
//      filtered write; non-empty all-non-dominated list → zero rewrite
//      (#864 only-if-changed guard); empty/null list → no-op (pinned by the
//      expireAfter-zero assertions on the guard tests, which mount with
//      getRuntimeValue → null)
// Delegated (do NOT duplicate here):
//   - concentration-result / death-save-result inline listeners →
//     initiative-callbacks.test.jsx (#863)
//   - round-wrap Vex latch reset (navigation seam) → navigationHandlers.wm008-vex-latch.test.js
//   - char-sheet per-character initiative resets → src/components/char-sheet/useInitiativeEffects.*.test.js
//   - dispatch side of the event → initiativeProcessing.test.js, encounterToInitiative.test.js
//   - combat-summary-updated adoption roster semantics → initiative.test.jsx (#2199)
// 2026-12-13 pass: 7 → 7, two guards strengthened in place (no new mounts):
// the "clears nobody" test also dispatches a roll by an ON-BOARD NPC (third
// early-exit: the player type guard at Initiative.jsx:940), and the
// Hunter's-Mark test also dispatches a second roll by the Shield concentrator
// (a non-HM roll neither clears nor persists — proven by the single-write
// payload equality). Dead-mock purge (live-proved by initiative.test.jsx
// mounting this same component without them): conditionUtils,
// npcStatBlockUtils, unbreakableMajesty, conditionSaveService,
// concentrationService, combatLoggingService, logService — never called or
// asserted on this lane. The clearAllPendingOas lane runs the REAL
// pendingOpportunityAttacks module (never mocked here): null pendingOAs from
// the seeded store must yield zero deleteRuntimeKey writes on guard tests, and
// the combat-summary-updated test's eviction arm pins the seeded-bucket delete
// exactly.
// Determinism: vi.clearAllMocks() does NOT undo mid-test mockImplementation /
// mockReturnValue on getRuntimeValue/getCombatSummary — every test re-seeds
// these cold in beforeEach and mountAndBaseline re-pins the event-time summary.
// 2026-12-16 pass (fixpass#340): 7 → 8 — one cross-combat same-round collision
// pin added (contract 3 extension): interceptionUsedRound (the Interception
// reaction spend marker) and _extraAttackGrantedTurn (the Extra Attack
// once-per-turn grant) joined clearPlayerRoundFlags — a combat-A survivor
// stamp {round:1} EQUALS combat B's round 1 and read as SPENT pre-fix. The
// wrap-lane twin of the belt-and-suspenders pair is pinned in
// navigationHandlers.crosscombat-same-round-latch.test.js.
// 2026-12-17 pass (fixpass#402 follow-on 1): 8 → 8 — extended IN PLACE (no
// new mounts): _Guardian_usedRound (the #402 gate's landed Guardian latch,
// registered at the latch's own dispatch — the #340/#400/#401 belt-and-
// suspenders pair extended) joined the cross-combat pin; the per-key
// roll-lane pin is the follow-on #400's header note deferred.
import { render, screen, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Initiative from './Initiative.jsx';
import { loadCombatSummary, getCombatSummary } from '../../services/encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../hooks/runtime/useRuntimeState.js';
import storage from '../../services/ui/storage.js';
import { clearExpirationEffects } from '../../services/rules/effects/expirations.js';

vi.mock('../../hooks/runtime/useSSEEqualityGuard.js', () => ({ default: (setter) => setter }));
vi.mock('../../services/ui/utils.js', () => ({ default: { getName: (name) => name } }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getStore: vi.fn(() => new Map()),
    // L5-001: TurnEconomyStrip subscribes via useRuntimeValue; null ⇒ enforcement off.
    useRuntimeValue: vi.fn(() => null),
    // useLootHandlers subscribes to cross-tab loot-draft echoes via addStorageChangeListener.
    addStorageChangeListener: vi.fn(() => () => {}),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
vi.mock('../../services/npcs/monsterUtils.js', () => ({ getMonsterImageUrl: vi.fn(() => Promise.resolve(null)), getMonsterData: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn(() => Promise.resolve({ npcs: [] })) }));
vi.mock('../../services/rules/effects/expirations.js', () => ({
    expireStaleEffects: vi.fn(),
    applyTurnStartEffects: vi.fn(),
    applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()),
    clearExpirationEffects: vi.fn(),
}));
vi.mock('../../services/encounters/combatData.js', () => {
    const mock = {
        loadCombatSummary: vi.fn(() => Promise.resolve(null)),
        getCombatSummary: vi.fn(() => null),
        getActiveCreatureName: vi.fn(() => null),
        setCombatSummaryCache: vi.fn(),
        setCombatSummaryCacheIfCurrent: vi.fn(() => true),
    };
    return mock;
});
vi.mock('../../services/encounters/initiativeService.js', () => ({
    setupCreatures: vi.fn((characters) => characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }))),
    addNpc: vi.fn((cs) => { cs.creatures.push({ name: 'NPC 1', type: 'npc', initiative: '', targetName: null, ac: 10, resistances: [], immunities: [], conditions: [], concentration: null, maxHp: 10, currentHp: 10, saveBonuses: {} }); return 1; }),
    removeNpc: vi.fn(),
    getNextCreatureName: vi.fn((cs, active) => { const idx = cs.creatures.findIndex((c) => c.name === active); if (idx < cs.creatures.length - 1) return { newActiveName: cs.creatures[idx + 1].name, roundIncrement: false }; return { newActiveName: cs.creatures[0].name, roundIncrement: true }; }),
    getPreviousCreatureName: vi.fn((cs, active) => { const idx = cs.creatures.findIndex((c) => c.name === active); if (idx > 0) return { newActiveName: cs.creatures[idx - 1].name, roundDecrement: false }; return { newActiveName: cs.creatures[cs.creatures.length - 1].name, roundDecrement: true }; }),
    isPreviousDisabled: vi.fn(() => false),
    setInitiative: vi.fn(),
    rollNpcInitiative: vi.fn(() => ({ roll: 15, bonus: 2, total: 17 })),
    renameNpc: vi.fn(() => Promise.resolve()),
    setTarget: vi.fn(),
    clearCombat: vi.fn((characters) => ({ round: 1, creatures: characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null })) })),
    mergeCombatSummaryWithCharacters: vi.fn((initialSummary, characters) => {
        const names = new Set((initialSummary?.creatures ?? []).map(c => c.name));
        const newCreatures = characters.filter(ch => !names.has(ch.name)).map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }));
        return { round: initialSummary?.round ?? 1, creatures: [...(initialSummary?.creatures ?? []), ...newCreatures] };
    }),
}));
vi.mock('../encounter/MonsterCardModal.jsx', () => ({ default: () => <div data-testid="monster-card-modal" /> }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));
vi.mock('../common/Popup.jsx', () => ({ default: ({ children, onClickOrKeyDown }) => (<div data-testid="popup-overlay" onClick={onClickOrKeyDown}><div data-testid="popup-modal">{children}</div></div>) }));
vi.mock('../char-sheet/DiceRollResult.jsx', () => ({ default: ({ name }) => <div data-testid="dice-roll-result">{name}</div> }));
vi.mock('./CreatureCard.jsx', () => ({ default: ({ creature }) => (<div data-testid={`creature-card-${creature.name}`} className={`creature-card ${creature.type}`}><span>{creature.name}</span></div>) }));
vi.mock('./EffectAdder.jsx', () => ({ default: ({ targetName }) => (<div data-testid="effect-adder"><span>{targetName}</span></div>) }));

describe('Initiative - initiative-rolled seam', () => {
    let props;

    beforeEach(async () => {
        vi.clearAllMocks();
        // clearAllMocks does NOT undo mockReturnValue/mockImplementation set
        // mid-test by siblings — explicit cold re-seed per test (REC determinism).
        vi.mocked(loadCombatSummary).mockResolvedValue(null);
        vi.mocked(getCombatSummary).mockReturnValue(null);
        vi.mocked(getRuntimeValue).mockReset().mockReturnValue(null);
        Element.prototype.scrollIntoView = vi.fn();
        props = {
            characters: [
                { name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 20, armorClass: 15 } },
                { name: 'Bob', computedStats: { hitPoints: 15, currentHitPoints: 15, armorClass: 14 } },
            ],
            campaignName: 'test-campaign',
            onNpcsChange: vi.fn(),
            isLocalhost: true,
            mapName: 'test-map',
        };
    });

    // Fresh mount → cards live → freeze post-mount call baselines so every
    // assertion below measures ONLY what the dispatched events wrote. One mount
    // may fire several dispatches (per-creature seam guards share one outcome).
    // opts.dispatches: roller names to dispatch as detail-carrying rolls; null
    // entry = detail-less JOIN dispatch. opts.seedRuntime is applied AFTER
    // mount so mount-time store reads can never pollute the fixtures.
    async function mountAndBaseline(eventSummary, opts = {}) {
        const { mountSummary = eventSummary, dispatches = ['Alice'], seedRuntime } = opts;
        vi.mocked(loadCombatSummary).mockResolvedValue(mountSummary);
        await act(async () => { render(<Initiative {...props} />); });
        await waitFor(() => { expect(screen.getByTestId('creature-card-Alice')).toBeInTheDocument(); });
        if (seedRuntime) vi.mocked(getRuntimeValue).mockImplementation(seedRuntime);
        const baseline = {
            runtime: setRuntimeValue.mock.calls.length,
            deleteKey: deleteRuntimeKey.mock.calls.length,
            storage: storage.set.mock.calls.length,
            expire: clearExpirationEffects.mock.calls.length,
        };
        vi.mocked(getCombatSummary).mockReturnValue(eventSummary);
        for (const rollerName of dispatches) {
            await act(async () => { window.dispatchEvent(new CustomEvent('initiative-rolled', {
                detail: rollerName ? { characterName: rollerName, roll: 12 } : undefined,
            })); });
        }
        return {
            runtimeAfter: setRuntimeValue.mock.calls.slice(baseline.runtime),
            deleteAfter: deleteRuntimeKey.mock.calls.slice(baseline.deleteKey),
            storageAfter: storage.set.mock.calls.slice(baseline.storage),
            expireAfter: clearExpirationEffects.mock.calls.slice(baseline.expire),
        };
    }

    it('resets the ROLLING player\'s per-round latches only — other players, NPCs and second-turn entries untouched (per-creature seam law)', async () => {
        const { runtimeAfter, deleteAfter, storageAfter, expireAfter } = await mountAndBaseline({
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player' },
                { name: 'Bob', type: 'player' },
                { name: 'Goblin', type: 'npc' },
                { name: 'Alice (Second Turn)', type: 'player', secondTurn: true },
            ],
        });

        // Exact bytes across latch categories for the ROLLER only: []-reset,
        // null-latch reset, and the CLA-100 Dread Ambush once-per-combat
        // re-arm (regression-pinned key).
        expect(runtimeAfter).toEqual(expect.arrayContaining([
            ['Alice', 'activeBuffs', [], 'test-campaign'],
            ['Alice', '_Nick_UsedRound', null, 'test-campaign'],
            ['Alice', '_assassinate_usedRound', null, 'test-campaign'],
            ['Alice', 'actionSurgeUsedThisRound', null, 'test-campaign'],
            ['Alice', 'dreadAmbushSpeedActive', null, 'test-campaign'],
            // EA lane (owner ruling 2026-11-29 Q1, KEPT verdict): the attunement
            // clock is a finite-100 + 'combat' entry whose release effects fire
            // at THIS seam via clearAllExpirationEffects (initiativeProcessing.js:71,
            // dispatch precedes this listener); these nulls are the same keys'
            // belt-and-braces flag clear. Seam is initiative-ROLL-only (single
            // call site, this listener) — round wrap never runs clearPlayerRoundFlags.
            ['Alice', 'elementalAttunementActive', null, 'test-campaign'],
            ['Alice', 'elementalAttunementElement', null, 'test-campaign'],
        ]));
        // WM-008: campaign-level auto-apply latch re-arms exactly once per event.
        expect(runtimeAfter.filter(c => c[1] === '_Vex_appliedTarget')).toEqual([
            ['campaign', '_Vex_appliedTarget', null, 'test-campaign'],
        ]);
        // Zero-write negatives: a NON-rolling player (Bob) is never reset —
        // owner ruling 2026-11-10; NPCs never get player resets; thief's-reflex
        // duplicate entries are skipped entirely; nothing pending → no OA-key
        // deletes, no expiry clears, no summary persisted.
        expect(runtimeAfter.filter(c => c[0] === 'Bob')).toEqual([]);
        expect(runtimeAfter.filter(c => c[0] === 'Goblin')).toEqual([]);
        expect(runtimeAfter.filter(c => c[0] === 'Alice (Second Turn)')).toEqual([]);
        expect(deleteAfter).toEqual([]);
        expect(storageAfter).toEqual([]);
        expect(expireAfter).toEqual([]);
    });

    // fixpass#340 cross-combat same-round collision pin (contract 3 extension):
    // a reset-miss survivor whose round EQUALS the new combat's round — e.g.
    // interceptionUsedRound {round:1} stamped in combat A — read as SPENT at
    // round 1 of combat B (the === leg of isReactionSpent; the Extra Attack
    // grant latch's (round, activeCreature) identity collides the same way).
    // Both keys now ride clearPlayerRoundFlags: the initiative roll must null
    // them for the ROLLER only, exact bytes (fails pre-fix: the filters see
    // zero writes). The FRESH consumer reads of the post-reset null are pinned
    // UNMODIFIED in interceptionHandler.consumption.test.js and
    // useExtraAttackChain.test.jsx.
    // fixpass#402 follow-on 1: _Guardian_usedRound (the #402 gate's landed
    // Guardian latch — the IDENTICAL collision through the === leg of
    // gateGuardianAllyDefense) joined the same batch; the per-key roll-lane
    // pin is the follow-on #400's header note deferred, landed HERE with the
    // latch's own dispatch (the wrap-lane twin is pinned in
    // navigationHandlers.crosscombat-same-round-latch.test.js).
    it('re-arms the Interception reaction + Extra Attack turn + Guardian reaction latches for the rolling player only (cross-combat same-round survivor)', async () => {
        const { runtimeAfter } = await mountAndBaseline({
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player' },
                { name: 'Bob', type: 'player' },
                { name: 'Goblin', type: 'npc' },
            ],
        });

        expect(runtimeAfter.filter(c => c[1] === 'interceptionUsedRound')).toEqual([
            ['Alice', 'interceptionUsedRound', null, 'test-campaign'],
        ]);
        expect(runtimeAfter.filter(c => c[1] === '_extraAttackGrantedTurn')).toEqual([
            ['Alice', '_extraAttackGrantedTurn', null, 'test-campaign'],
        ]);
        expect(runtimeAfter.filter(c => c[1] === '_Guardian_usedRound')).toEqual([
            ['Alice', '_Guardian_usedRound', null, 'test-campaign'],
        ]);
        // Per-creature seam law (owner ruling 2026-11-10): the non-rolling
        // player and the NPC never ride the new keys.
        expect(runtimeAfter.filter(c => c[0] === 'Bob')).toEqual([]);
        expect(runtimeAfter.filter(c => c[0] === 'Goblin')).toEqual([]);
    });

    it('clears NO creature on a detail-less JOIN, an off-board roller, or an on-board NON-PLAYER roller (all three early-exit guards)', async () => {
        // One mount, all three early exits of the per-creature lane: join seam
        // (no detail), a name absent from the board, and a roll by the ON-BOARD
        // NPC — found as roller but refused by the player type guard, so NPCs
        // never ride the player-latch batch. Identical observable law —
        // campaign-level seam fires once per event, ZERO per-creature clears
        // ever rides these.
        const { runtimeAfter, deleteAfter, storageAfter, expireAfter } = await mountAndBaseline({
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player', concentration: { spell: "Hunter's Mark", dc: 10 } },
                { name: 'Bob', type: 'player' },
                { name: 'Goblin', type: 'npc' },
            ],
        }, { dispatches: [null, 'Stranger', 'Goblin'] });

        // Exactly one campaign Vex write per event (3 events), nothing else:
        // Alice's Hunter's Mark and every latch survive the NPC roll; no
        // summary persisted; null pendingOAs → zero deletes.
        expect(runtimeAfter).toEqual([
            ['campaign', '_Vex_appliedTarget', null, 'test-campaign'],
            ['campaign', '_Vex_appliedTarget', null, 'test-campaign'],
            ['campaign', '_Vex_appliedTarget', null, 'test-campaign'],
        ]);
        expect(deleteAfter).toEqual([]);
        expect(storageAfter).toEqual([]);
        expect(expireAfter).toEqual([]);
    });

    it('clears the ROLLER\'s Hunter\'s Mark and persists byte-exactly; a second roll by a non-HM concentrator clears nothing and persists nothing', async () => {
        const { storageAfter, runtimeAfter } = await mountAndBaseline({
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player', concentration: { spell: "Hunter's Mark", dc: 10 } },
                { name: 'Bob', type: 'player', concentration: { spell: 'Shield', dc: 10 } },
                { name: 'Goblin', type: 'npc' },
            ],
        }, { dispatches: ['Alice', 'Bob'] });

        // ONE persistence write across BOTH rolls, whole payload exact: Alice's
        // HM nulled, Shield and the concentration-less NPC preserved
        // byte-for-byte. Bob's roll is the negative half of the HM law: a
        // non-HM concentration is neither cleared nor re-persisted — the
        // single-write equality IS the assertion (a second write would mean
        // the HM lane fired for Shield).
        expect(storageAfter).toEqual([
            ['combatSummary', {
                round: 1,
                creatures: [
                    { name: 'Alice', type: 'player', concentration: null },
                    { name: 'Bob', type: 'player', concentration: { spell: 'Shield', dc: 10 } },
                    { name: 'Goblin', type: 'npc' },
                ],
            }, 'test-campaign'],
        ]);
        // Both rolls ran the per-round reset lane (non-vacuous dispatches):
        // HM clearing must not hijack it for the roller, and the second
        // roller gets his own resets.
        expect(runtimeAfter).toEqual(expect.arrayContaining([
            ['Alice', 'activeBuffs', [], 'test-campaign'],
            ['Bob', 'activeBuffs', [], 'test-campaign'],
        ]));
    });

    it('clears dominated expirations with exact args in the ROLLER\'s queue only, preserving non-dominated entries and the non-roller\'s queue', async () => {
        const ALICE_ENTRY = { target: 'Enemy1', effects: [{ type: 'dominated', effect: 'dominated', duration: '1 round' }] };
        const { runtimeAfter, expireAfter } = await mountAndBaseline(
            { round: 1, creatures: [{ name: 'Alice', type: 'player' }, { name: 'Bob', type: 'player' }] },
            { seedRuntime: (key, prop) => {
                if (prop !== 'pendingExpirations') return null;
                if (key === 'Alice') return [
                    ALICE_ENTRY,
                    { target: 'Enemy2', effects: [{ type: 'charmed', effect: 'charmed', duration: '1 turn' }] },
                ];
                // Bob is NOT the roller: even his dominated queue must survive
                // Alice's roll untouched (per-creature seam law, owner 2026-11-10).
                return [
                    { target: 'Enemy3', effects: [{ type: 'dominated', effect: 'dominated', duration: '1 round' }] },
                ];
            } },
        );

        expect(expireAfter).toEqual([
            // The owning queue entry rides along as the 5th arg (clock
            // provenance for the condition-expiry log row).
            [[{ type: 'dominated', effect: 'dominated', duration: '1 round' }], 'Enemy1', 'Alice', 'test-campaign', ALICE_ENTRY],
        ]);
        // The filtered write keeps the charmed entry byte-exactly; Bob's
        // dominated queue is never rewritten.
        expect(runtimeAfter).toEqual(expect.arrayContaining([
            ['Alice', 'pendingExpirations', [
                { target: 'Enemy2', effects: [{ type: 'charmed', effect: 'charmed', duration: '1 turn' }] },
            ], 'test-campaign'],
        ]));
        expect(runtimeAfter.filter(c => c[0] === 'Bob' && c[1] === 'pendingExpirations')).toEqual([]);
    });

    // #864 churn pin (fix#170 only-if-changed guard law): a non-empty
    // pendingExpirations list with NO dominated entries must produce ZERO
    // rewrites of the identical array (was: unconditional write per invocation).
    it('does not rewrite pendingExpirations when nothing dominated was cleared', async () => {
        const unchangedList = [
            { target: 'Enemy1', effects: [{ type: 'charmed', effect: 'charmed', duration: '1 turn' }] },
            { target: 'Enemy2', effects: [{ type: 'frightened', effect: 'frightened', duration: '1 minute' }] },
        ];
        const { runtimeAfter, expireAfter } = await mountAndBaseline(
            { round: 1, creatures: [{ name: 'Alice', type: 'player' }] },
            { seedRuntime: (key, prop) => (prop === 'pendingExpirations' ? unchangedList : null) },
        );

        // Nothing dominated: no expiry clears AND no identical-array rewrite.
        expect(expireAfter).toEqual([]);
        expect(runtimeAfter.filter(c => c[1] === 'pendingExpirations')).toEqual([]);
    });

    it('writes nothing when the combat summary cache is empty at the seam', async () => {
        const { runtimeAfter, deleteAfter, storageAfter, expireAfter } = await mountAndBaseline(
            null, // event-time cache empty
            { mountSummary: { round: 1, creatures: [{ name: 'Alice', type: 'player', concentration: { spell: "Hunter's Mark", dc: 10 } }] } } // mounted fine
        );

        expect(runtimeAfter).toEqual([]);
        expect(deleteAfter).toEqual([]);
        expect(storageAfter).toEqual([]);
        expect(expireAfter).toEqual([]);
    });

    // Owner decision 2026-11-10 (bug-summon-lanes-initiative-rolled-board-refresh):
    // summon lanes now dispatch `combat-summary-updated` (adoption-only) instead
    // of `initiative-rolled`. With the same view mounted and the same seeded
    // state, the refresh event must wipe NOTHING — while the mounted
    // initiative-rolled listener keeps its new-roll drop law (b570aa359).
    it('combat-summary-updated adopts the board with ZERO new-combat clears — seeded OA marker/Vex latch/round flags/Hunter\'s Mark survive; initiative-rolled still evicts (non-vacuous)', async () => {
        const SEEDED = {
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player', concentration: { spell: "Hunter's Mark", dc: 10 } },
                { name: 'Bob', type: 'player' },
                { name: 'Goblin Summon 1', type: 'npc' },
            ],
        };
        vi.mocked(loadCombatSummary).mockResolvedValue({ round: 1, creatures: [] });
        await act(async () => { render(<Initiative {...props} />); });
        await waitFor(() => { expect(screen.getByTestId('creature-card-Alice')).toBeInTheDocument(); });
        // The npc row is ONLY on the event-time board: it renders after adoption.
        expect(screen.queryByTestId('creature-card-Goblin Summon 1')).not.toBeInTheDocument();

        // Seed the markers the mounted listener would retire: campaign-level
        // pendingOAs bucket + (writes below are measured per key).
        vi.mocked(getRuntimeValue).mockImplementation((name, key) =>
            key === 'pendingOAs'
                ? { SeedDefender: { defender: 'SeedDefender', mover: 'Alice', promptId: 'seam-survivor' } }
                : null);
        vi.mocked(getCombatSummary).mockReturnValue(SEEDED);

        const baseline = {
            runtime: setRuntimeValue.mock.calls.length,
            deleteKey: deleteRuntimeKey.mock.calls.length,
            storage: storage.set.mock.calls.length,
            expire: clearExpirationEffects.mock.calls.length,
        };

        await act(async () => { window.dispatchEvent(new Event('combat-summary-updated')); });

        // Zero clears from the refresh event — none of the new-combat writes fire.
        expect(setRuntimeValue.mock.calls.slice(baseline.runtime)).toEqual([]);
        expect(deleteRuntimeKey.mock.calls.slice(baseline.deleteKey)).toEqual([]);
        expect(storage.set.mock.calls.slice(baseline.storage)).toEqual([]);
        expect(clearExpirationEffects.mock.calls.slice(baseline.expire)).toEqual([]);
        // Adoption still happened (this is how a summon's new cards land):
        // the npc row only exists on the event-time board.
        expect(screen.getByTestId('creature-card-Goblin Summon 1')).toBeInTheDocument();

        // Non-vacuous contrast: the SAME mounted listener DOES evict on a real
        // new roll (b570aa359 law stays intact).
        await act(async () => { window.dispatchEvent(new Event('initiative-rolled')); });
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'pendingOAs', 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', '_Vex_appliedTarget', null, 'test-campaign');
    });
});
