// @maintained-by-ai 2026-11-28
// LANE: sseHandlers-main — the dispatch table behind the app's ONE shared SSE connection (#app mandate:
// Initiative.jsx registers a single <Subscriber>; this module owns only event→dataKey routing + the
// SSE-mirrored turn seam). No EventSource mock here — the unit is a pure handler factory fed synthetic
// events, so the shared-connection law is pinned upstream (container Subscriber lane).
// Other owners (do NOT restate here):
//   subscriber registration + combat-summary-updated adoption — container lane (Initiative.jsx);
//   initiative-rolled window seam — init-rolled-handler; local click-driven turn navigation —
//   navigationHandlers.* tests (the mirror of what is pinned here);
//   createOverlayHandler BODY (add/update/remove/clear semantics, own-campaign gate, malformed
//   payloads) — sseHandlers-overlay.test.jsx;
//   cleared-key combatSummary null retirement AND "every OTHER null echo stays dropped at the
//   dispatch door" — sseHandlers.cleared-board-retire.test.jsx;
//   malformed non-string activeCreatureName echo — sseHandlers.malformed-active-echo.test.jsx;
//   visitor leg of the GM-authority guard AND the GM self-echo gate-match ("fires-once-not-twice")
//   — sseHandlers.turn-start-gm-ownership.test.jsx;
//   round-scoped expiry-sweep dedupe + (Second Turn) ST-seam guard — sseHandlers.zone-expiry-dedupe.test.jsx;
//   sortCreaturesForBoard adoption order == mount-merge == walk order — sseHandlers.board-order.test.js.
//
// Event → owner (this module, sseHandlers.js):
//   spell-overlay-*                          → dispatch → handleOverlayEvent(event, setOverlays) — setter
//                                              threaded (a 1-arg delegate call once threw on the add/clear
//                                              branches, hidden by sseClient's try/catch as "[SSE] handler
//                                              error:" — pinned end-to-end in the wired lane below)
//   change-{campaign}-combatSummary          → handleCombatSummaryChange: enrich missing activeCreatureName,
//                                              round-regression guard, adopt exact bytes into ref + cache +
//                                              guarded setter
//   change-{campaign}-lastAttack             → dispatch-table noop, zero writes (root-level key)
//   change-{campaign}-activeCreatureName     → handleActiveCreatureNameChange + applyEchoBoundaryPasses +
//                                              applyTurnStartPass: name mirror, CLA-307/MN-003 skipSync
//                                              turn-end mirrors, round-scoped turn-start gate
//   change-{campaign}-<other key>            → setRuntimeStateTick catch-all; 'log'/'spell-overlay' excluded
//
// Old→new map (16→14, 2026-11-28 improve): overlay add-leg + clear-leg → one wired dispatcher→real-
// handler lane · T2 null-data legs dropped (cleared-board-retire / malformed-active-echo siblings own
// them; null-key/foreign/lastAttack legs stay) · gate-match leg dropped (turn-start-gm-ownership
// "fires-once-not-twice") · persist-gate lane + CLA-170 lane → one two-phase round-seam lane ·
// undefined-computedStats lane dropped (no-combatSummary lane pins the identical byte).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSseEventHandler, createOverlayHandler } from './sseHandlers.js';
import * as combatData from '../../services/encounters/combatData.js';
import * as expirations from '../../services/rules/effects/expirations.js';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import * as combatSuperiority from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(),
}));
vi.mock('../../services/encounters/combatData.js', () => ({
    getActiveCreatureName: vi.fn(),
    getCombatSummary: vi.fn(),
    setCombatSummaryCache: vi.fn(),
    setCombatSummaryCacheIfCurrent: vi.fn(() => true),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({
    expireStaleEffects: vi.fn(),
    applyTurnStartEffects: vi.fn(),
    applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()),
}));
// Stub the MN-003 mirror so its real dependency chain (dice, log, damage) never runs here
// and the skipSync=true call can be asserted (zero-network).
vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js', () => ({
    applyCommanderStrikeTurnEnd: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'test-campaign';
const CHARACTERS = [
    { name: 'Alice', computedStats: { hitPoints: 20 } },
    { name: 'Bob', computedStats: { hitPoints: 15 } },
];

describe('createSseEventHandler', () => {
    let handler;
    let refs;
    let mocks;

    const summaryEvent = (data) => ({ key: `change-${campaignName}-combatSummary`, data });
    const activeEvent = (name) => ({ key: `change-${campaignName}-activeCreatureName`, data: name });

    beforeEach(() => {
        vi.clearAllMocks();
        // Explicit per-test defaults (determinism — no reliance on clearAllMocks impl retention).
        combatData.getActiveCreatureName.mockReturnValue(null);
        combatData.getCombatSummary.mockReturnValue(null);
        expirations.applyTurnStartEffects.mockResolvedValue(undefined);
        expirations.applyTurnEndConditionRemoval.mockResolvedValue(undefined);
        combatSuperiority.applyCommanderStrikeTurnEnd.mockResolvedValue(undefined);

        refs = {
            combatSummaryRef: { current: { round: 1, creatures: [{ name: 'Alice', type: 'player' }] } },
            activeCreatureNameRef: { current: 'Alice' },
            lastAppliedTurnStartCreatureRef: { current: null },
        };
        mocks = {
            setCombatSummary: vi.fn(),
            setCombatSummaryG: vi.fn(),
            setActiveCreatureNameG: vi.fn(),
            setRuntimeStateTick: vi.fn(),
            setOverlays: vi.fn(),
            handleOverlayEvent: vi.fn(),
        };
        handler = createSseEventHandler({
            campaignName,
            characters: CHARACTERS,
            // GM (localhost) client — the turn-start pass is GM-authority (see
            // sseHandlers.turn-start-gm-ownership.test.jsx for the visitor leg).
            isLocalhost: true,
            combatSummaryRef: refs.combatSummaryRef,
            activeCreatureNameRef: refs.activeCreatureNameRef,
            lastAppliedTurnStartCreatureRef: refs.lastAppliedTurnStartCreatureRef,
            setCombatSummary: mocks.setCombatSummary,
            setCombatSummaryG: mocks.setCombatSummaryG,
            setActiveCreatureNameG: mocks.setActiveCreatureNameG,
            setRuntimeStateTick: mocks.setRuntimeStateTick,
            setOverlays: mocks.setOverlays,
            handleOverlayEvent: mocks.handleOverlayEvent,
        });
    });

    // ---- Routing ----

    it('routes spell-overlay events to handleOverlayEvent WITH the owner setter and nothing else', async () => {
        const overlayEvent = { key: `spell-overlay-${campaignName}`, data: { action: 'clear' } };
        await handler(overlayEvent);
        expect(mocks.handleOverlayEvent).toHaveBeenCalledWith(overlayEvent, mocks.setOverlays);
        expect(mocks.setCombatSummaryG).not.toHaveBeenCalled();
        expect(mocks.setActiveCreatureNameG).not.toHaveBeenCalled();
        expect(mocks.setRuntimeStateTick).not.toHaveBeenCalled();
    });

    // Dispatcher ↔ REAL overlay-handler wiring (backlog 2026-11-02 improve): the 1-arg delegate
    // call threw "setOverlays is not a function" on the add/clear branches — sseClient's try/catch
    // hid it as "[SSE] handler error:" — so Initiative-lane overlays never synced. Running the
    // real createOverlayHandler through the dispatcher against a stateful setter proves the two
    // halves composed in the same file stay compatible (body semantics: sseHandlers-overlay).
    it('dispatcher → REAL createOverlayHandler: add appends the payload rows, clear empties (setter threaded, no swallowed throw)', async () => {
        const sphere = { id: 'qa-sphere', shape: 'sphere', startGridX: 2, startGridY: 3, angle: 0, radiusFt: 20, coneAngle: 0, widthFt: 0, distanceFt: 0, sizeFt: 0, color: 'rgba(255,80,60,0.07)' };
        let overlayState = [];
        const realSetOverlays = vi.fn((update) => {
            overlayState = typeof update === 'function' ? update(overlayState) : update;
        });
        const wiredHandler = createSseEventHandler({
            campaignName,
            characters: CHARACTERS,
            isLocalhost: true,
            combatSummaryRef: refs.combatSummaryRef,
            activeCreatureNameRef: refs.activeCreatureNameRef,
            lastAppliedTurnStartCreatureRef: refs.lastAppliedTurnStartCreatureRef,
            setCombatSummary: mocks.setCombatSummary,
            setCombatSummaryG: mocks.setCombatSummaryG,
            setActiveCreatureNameG: mocks.setActiveCreatureNameG,
            setRuntimeStateTick: mocks.setRuntimeStateTick,
            setOverlays: realSetOverlays,
            handleOverlayEvent: createOverlayHandler(campaignName),
        });

        await wiredHandler({ key: `spell-overlay-${campaignName}`, data: { action: 'add', overlays: [sphere] } });
        expect(realSetOverlays).toHaveBeenCalledTimes(1);
        expect(overlayState).toEqual([sphere]);

        await wiredHandler({ key: `spell-overlay-${campaignName}`, data: { action: 'clear' } });
        expect(realSetOverlays).toHaveBeenLastCalledWith([]);
        expect(overlayState).toEqual([]);
    });

    // Null-data echoes stay dropped at the dispatch door for every key except the combatSummary
    // cleared-key lane (which RETIRES — sseHandlers.cleared-board-retire.test.jsx, including its
    // "every OTHER null echo stays dropped" leg; malformed echo: sseHandlers.malformed-active-echo).
    it('writes nothing for a nullish key, a foreign campaign, and the lastAttack echo', async () => {
        await handler({ key: null, data: { creatures: [] } });
        await handler({ key: undefined, data: { creatures: [] } });
        await handler({ key: 'change-other-campaign-combatSummary', data: { round: 2, creatures: [] } });
        await handler({ key: `change-${campaignName}-lastAttack`, data: { attackerName: 'Goblin' } });
        expect(mocks.setCombatSummary).not.toHaveBeenCalled();
        expect(mocks.setCombatSummaryG).not.toHaveBeenCalled();
        expect(mocks.setActiveCreatureNameG).not.toHaveBeenCalled();
        expect(mocks.setRuntimeStateTick).not.toHaveBeenCalled();
        expect(combatData.setCombatSummaryCache).not.toHaveBeenCalled();
    });

    it('ticks a re-render for unrecognised character dataKeys, never for log or spell-overlay', async () => {
        await handler({ key: `change-${campaignName}-someCharacterKey`, data: { foo: 'bar' } });
        expect(mocks.setRuntimeStateTick).toHaveBeenCalledTimes(1);
        expect(mocks.setRuntimeStateTick.mock.calls[0][0](0)).toBe(1); // functional t => t + 1 update

        await handler({ key: `change-${campaignName}-log`, data: [] });
        await handler({ key: `change-${campaignName}-spell-overlay`, data: {} });
        expect(mocks.setRuntimeStateTick).toHaveBeenCalledTimes(1);
    });

    // ---- combatSummary adoption (handleCombatSummaryChange) ----

    it('adopts a valid combatSummary with exact bytes into ref, cache, and state', async () => {
        await handler(summaryEvent({ round: 2, creatures: [{ name: 'Alice', type: 'player' }] }));
        expect(mocks.setCombatSummaryG).toHaveBeenCalledWith({ round: 2, creatures: [{ name: 'Alice', type: 'player' }] });
        expect(combatData.setCombatSummaryCache).toHaveBeenCalledWith({ round: 2, creatures: [{ name: 'Alice', type: 'player' }] }, campaignName);
        expect(refs.combatSummaryRef.current).toEqual({ round: 2, creatures: [{ name: 'Alice', type: 'player' }] });
    });

    it('fills a missing activeCreatureName from getActiveCreatureName but preserves the provided one', async () => {
        combatData.getActiveCreatureName.mockReturnValue('Bob');
        await handler(summaryEvent({ round: 2, creatures: [{ name: 'Alice', type: 'player' }] }));
        expect(combatData.getActiveCreatureName).toHaveBeenCalledWith(campaignName);
        expect(mocks.setCombatSummaryG).toHaveBeenCalledWith({ round: 2, creatures: [{ name: 'Alice', type: 'player' }], activeCreatureName: 'Bob' });

        combatData.getActiveCreatureName.mockClear();
        mocks.setCombatSummaryG.mockClear();
        await handler(summaryEvent({ round: 2, creatures: [{ name: 'Alice', type: 'player' }], activeCreatureName: 'Alice' }));
        expect(mocks.setCombatSummaryG).toHaveBeenCalledWith({ round: 2, creatures: [{ name: 'Alice', type: 'player' }], activeCreatureName: 'Alice' });
        expect(combatData.getActiveCreatureName).not.toHaveBeenCalled();
    });

    it('skips combatSummary payloads without a creatures array but adopts an empty roster', async () => {
        for (const data of [{ round: 2 }, { round: 2, creatures: undefined }]) {
            await handler(summaryEvent(data));
            expect(mocks.setCombatSummaryG).not.toHaveBeenCalled();
            expect(combatData.setCombatSummaryCache).not.toHaveBeenCalled();
        }
        await handler(summaryEvent({ round: 2, creatures: [] }));
        expect(mocks.setCombatSummaryG).toHaveBeenCalledWith({ round: 2, creatures: [] });
    });

    it('rejects round regressions (default prev round 1) and adopts same-or-later rounds', async () => {
        refs.combatSummaryRef.current = { round: 5, creatures: [] };
        await handler(summaryEvent({ round: 3, creatures: [] }));
        expect(mocks.setCombatSummaryG).not.toHaveBeenCalled();

        for (const empty of [undefined, null]) {
            refs.combatSummaryRef.current = empty;
            await handler(summaryEvent({ round: 0, creatures: [] }));
        }
        expect(mocks.setCombatSummaryG).not.toHaveBeenCalled();

        refs.combatSummaryRef.current = { round: 2, creatures: [{ name: 'Alice', type: 'player' }] };
        await handler(summaryEvent({ round: 2, creatures: [] }));
        expect(mocks.setCombatSummaryG).toHaveBeenCalledWith({ round: 2, creatures: [] });
    });

    // ---- activeCreatureName (SSE-mirrored turn seam) ----

    it('applies an active-creature change: ref, state setter, stale-effect expiry, cache update', async () => {
        refs.lastAppliedTurnStartCreatureRef.current = '1:Bob'; // isolate: gate off, no turn-start stamp
        await handler(activeEvent('Bob'));
        expect(refs.activeCreatureNameRef.current).toBe('Bob');
        expect(mocks.setActiveCreatureNameG).toHaveBeenCalledWith('Bob');
        expect(expirations.expireStaleEffects).toHaveBeenCalledWith(campaignName, 'Bob', CHARACTERS);
        expect(combatData.setCombatSummaryCache).toHaveBeenCalledWith(
            { round: 1, creatures: [{ name: 'Alice', type: 'player' }], activeCreatureName: 'Bob' }, campaignName,
        );
    });

    // Gate-match self-echo (fires-once-not-twice) is owned by the GM-ownership lane; the leg here
    // pins the OTHER no-movement face: prev === new must not fire the outgoing turn-end mirrors
    // either (CLA-307 requires prevActive !== newActive).
    it('does nothing at the turn boundary when the echoed creature is unchanged', async () => {
        await handler(activeEvent('Alice')); // prev === new: no turn movement at all
        expect(expirations.applyTurnStartEffects).not.toHaveBeenCalled();
        expect(expirations.applyTurnEndConditionRemoval).not.toHaveBeenCalled();
        expect(combatSuperiority.applyCommanderStrikeTurnEnd).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    // Two-phase round-seam lane (fresh turn + CLA-170): the dedupe key is round-scoped, so a stale
    // '1:Bob' stamp never blocks a '2:Bob' seam — effects re-apply every new round.
    it('stamps a fresh turn with exact bytes and re-applies on the same creature in a new round (CLA-170)', async () => {
        // Phase A — fresh boundary at round 1: gate stamp to ref + store, keyed summary write.
        await handler(activeEvent('Bob'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('__initiative__', 'lastAppliedTurnStartCreature', '1:Bob', campaignName);
        expect(refs.lastAppliedTurnStartCreatureRef.current).toBe('1:Bob');
        expect(mocks.setCombatSummary).toHaveBeenCalledWith({
            round: 1, creatures: [{ name: 'Alice', type: 'player' }], activeCreatureName: 'Bob', lastAppliedTurnStartCreature: '1:Bob',
        });
        expect(expirations.applyTurnStartEffects).toHaveBeenCalledWith('Bob', { hitPoints: 15 }, campaignName, CHARACTERS);
        expect(mocks.setRuntimeStateTick).toHaveBeenCalledTimes(1);

        // Phase B — round 2, stale round-1 stamp for the same creature: gate differs → re-applies.
        vi.clearAllMocks();
        refs.lastAppliedTurnStartCreatureRef.current = '1:Bob';
        refs.activeCreatureNameRef.current = 'Alice';
        refs.combatSummaryRef.current = { round: 2, creatures: [{ name: 'Bob', type: 'npc' }] };
        await handler(activeEvent('Bob'));
        expect(expirations.applyTurnStartEffects).toHaveBeenCalledWith('Bob', { hitPoints: 15 }, campaignName, CHARACTERS);
        expect(refs.lastAppliedTurnStartCreatureRef.current).toBe('2:Bob');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('__initiative__', 'lastAppliedTurnStartCreature', '2:Bob', campaignName);
        expect(mocks.setRuntimeStateTick).toHaveBeenCalledTimes(1);
    });

    it('CLA-307/MN-003: mirrors the outgoing creature turn-end pass with skipSync=true (no SSE echo loop)', async () => {
        refs.lastAppliedTurnStartCreatureRef.current = '1:Bob'; // isolate: gate matched, turn-start pass skipped
        await handler(activeEvent('Bob'));
        expect(expirations.applyTurnEndConditionRemoval).toHaveBeenCalledWith('Alice', { hitPoints: 20 }, campaignName, true);
        expect(combatSuperiority.applyCommanderStrikeTurnEnd).toHaveBeenCalledWith(campaignName, 'Alice', true);
        expect(expirations.applyTurnStartEffects).not.toHaveBeenCalled();
    });

    it('resolves combatSummary via the cache when the ref is null and adopts the post-effects copy so damage reaches the UI', async () => {
        refs.combatSummaryRef.current = null;
        const fallback = { round: 1, creatures: [], activeCreatureName: 'Alice' };
        const damaged = { round: 1, creatures: [{ name: 'Bob', type: 'player', currentHp: 12 }] };
        combatData.getCombatSummary.mockReturnValueOnce(fallback).mockReturnValue(damaged);

        await handler(activeEvent('Bob'));

        expect(combatData.getCombatSummary).toHaveBeenCalledWith(campaignName);
        expect(combatData.setCombatSummaryCache).toHaveBeenCalledWith({ round: 1, creatures: [], activeCreatureName: 'Bob' }, campaignName);
        expect(mocks.setCombatSummary).toHaveBeenCalledWith(damaged);
        expect(refs.combatSummaryRef.current).toBe(damaged);
        expect(mocks.setRuntimeStateTick).toHaveBeenCalledTimes(1);
    });

    // The turn change still applies with no board anywhere: zero cache/summary writes, and an
    // unmatched character resolves undefined computedStats into the turn-start pass.
    it('still applies the turn change with zero cache writes when no combatSummary exists anywhere', async () => {
        refs.combatSummaryRef.current = null;
        await handler(activeEvent('Zed'));
        expect(refs.activeCreatureNameRef.current).toBe('Zed');
        expect(mocks.setActiveCreatureNameG).toHaveBeenCalledWith('Zed');
        expect(expirations.expireStaleEffects).toHaveBeenCalledWith(campaignName, 'Zed', CHARACTERS);
        expect(combatData.setCombatSummaryCache).not.toHaveBeenCalled();
        expect(mocks.setCombatSummary).not.toHaveBeenCalled();
        expect(expirations.applyTurnStartEffects).toHaveBeenCalledWith('Zed', undefined, campaignName, CHARACTERS);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('__initiative__', 'lastAppliedTurnStartCreature', '1:Zed', campaignName);
    });
});
