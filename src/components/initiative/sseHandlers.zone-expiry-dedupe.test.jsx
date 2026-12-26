// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// bug-turn-start-zone-saves-double-arm-via-echo-mirror — the turn-seam expiry sweep
// (expireStaleEffects, recurring zone saves Phases 3–6: Grease/Sleet Storm/Stinking
// Cloud/Web) ran TWICE per GM Next press: once synchronously in the local Next/Prev
// handler (navigationHandlers) and AGAIN, un-deduped, when the GM tab's own
// activeCreatureName SSE echo re-entered sseHandlers.applyEchoBoundaryPasses. Every
// zone carrier answered the identical save twice per seam (prompt header "(1 of 2)",
// two savePrompt-<T>-<uuid> keys, 2 ability_use prompt rows + 4 save_result rows).
// Fix mirrors the established applyTurnStartPass dedupe: a round-scoped
// `${round}:${creature}` gate stamped SYNCHRONOUSLY by the local handler before its
// sweep and consulted (and stamped) by the echo lane. The gate is page-local (never
// persisted/hydrated), so visitor tabs keep sweeping byte-identically while the
// turn-start pass stays GM-authority. Related lanes pinned here: the provably-dead
// combatSummary-echo expiry branch is DELETED — the activeCreatureName echo lane owns
// echo-side expiry deliberately; second-turn echoes stay inert (CLA-360).
// Lanes owned elsewhere (do NOT restate): Next-seam sweep + exact args —
//   navigationHandlers.test.jsx; unstamped-echo sweep — sseHandlers-main.test.jsx;
//   visitor sweep + GM-authority gating — sseHandlers.turn-start-gm-ownership.test.jsx;
//   nav-side second-turn guard — navigationHandlers.second-turn.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSseEventHandler } from './sseHandlers.js';
import { createNextCreatureHandler, createPreviousCreatureHandler } from './navigationHandlers.js';
import * as combatData from '../../services/encounters/combatData.js';
import * as initiativeService from '../../services/encounters/initiativeService.js';
import * as expirations from '../../services/rules/effects/expirations.js';
import * as combatSuperiority from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js';
import storage from '../../services/ui/storage.js';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    // L5-001 parity: enforcement null ⇒ turn-state pass and the turn-END feature
    // services no-op, keeping this file zero-network like navigationHandlers.test.jsx.
    getRuntimeValue: vi.fn(() => null),
}));
vi.mock('../../services/encounters/combatData.js', () => ({
    getActiveCreatureName: vi.fn(),
    getCombatSummary: vi.fn(),
    setCombatSummaryCache: vi.fn(),
    setCombatSummaryCacheIfCurrent: vi.fn(() => true),
}));
vi.mock('../../services/encounters/initiativeService.js', () => ({
    getNextCreatureName: vi.fn(),
    getPreviousCreatureName: vi.fn(),
}));
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    clearPerRoundMajestyTrackers: vi.fn(),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({
    expireStaleEffects: vi.fn(),
    applyTurnStartEffects: vi.fn(),
    applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js', () => ({
    applyCommanderStrikeTurnEnd: vi.fn(() => Promise.resolve()),
    // S252 F2: navigationHandlers.applyOutgoingTurnEndPasses now also calls
    // the Evasive Footwork turn-end consumer from this module.
    applyEvasiveFootworkTurnEnd: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/ui/storage.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getProperty: vi.fn(),
        setProperty: vi.fn(),
    },
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'test-campaign';
const CHARACTERS = [
    { name: 'Alice', computedStats: { hitPoints: 20 } },
    { name: 'Bob', computedStats: { hitPoints: 15 } },
];

const activeEvent = (name) => ({ key: `change-${campaignName}-activeCreatureName`, data: name });
const summaryEvent = (data) => ({ key: `change-${campaignName}-combatSummary`, data });

const baseSummary = () => ({
    round: 1,
    creatures: [
        { name: 'Alice', type: 'player' },
        { name: 'Bob', type: 'player' },
    ],
});

describe('turn-seam zone-save expiry sweep dedupe (double-arm bug)', () => {
    let refs;
    let mocks;

    const makeSseHandler = (overrides = {}) => createSseEventHandler({
        campaignName,
        characters: CHARACTERS,
        isLocalhost: true, // GM (localhost) client — the visitor leg is owned by sseHandlers.turn-start-gm-ownership.test.jsx
        combatSummaryRef: refs.combatSummaryRef,
        activeCreatureNameRef: refs.activeCreatureNameRef,
        lastAppliedTurnStartCreatureRef: refs.lastAppliedTurnStartCreatureRef,
        lastExpirySweepCreatureRef: refs.lastExpirySweepCreatureRef,
        setCombatSummary: mocks.setCombatSummary,
        setCombatSummaryG: mocks.setCombatSummaryG,
        setActiveCreatureNameG: mocks.setActiveCreatureNameG,
        setRuntimeStateTick: mocks.setRuntimeStateTick,
        setOverlays: mocks.setOverlays,
        handleOverlayEvent: mocks.handleOverlayEvent,
        ...overrides,
    });

    const makeNext = (overrides = {}) => createNextCreatureHandler({
        combatSummaryRef: refs.combatSummaryRef,
        activeCreatureName: 'Alice',
        campaignName,
        characters: CHARACTERS,
        roundRef: refs.roundRef,
        lastAppliedTurnStartCreatureRef: refs.lastAppliedTurnStartCreatureRef,
        lastExpirySweepCreatureRef: refs.lastExpirySweepCreatureRef,
        setCombatSummary: mocks.setCombatSummary,
        setActiveCreatureName: mocks.setActiveCreatureName,
        setRuntimeStateTick: mocks.setRuntimeStateTick,
        ...overrides,
    });

    const makePrevious = (overrides = {}) => createPreviousCreatureHandler({
        combatSummaryRef: refs.combatSummaryRef,
        activeCreatureName: 'Alice',
        campaignName,
        characters: CHARACTERS,
        roundRef: refs.roundRef,
        lastAppliedTurnStartCreatureRef: refs.lastAppliedTurnStartCreatureRef,
        lastExpirySweepCreatureRef: refs.lastExpirySweepCreatureRef,
        setCombatSummary: mocks.setCombatSummary,
        setActiveCreatureName: mocks.setActiveCreatureName,
        setRuntimeStateTick: mocks.setRuntimeStateTick,
        isPreviousDisabled: false,
        ...overrides,
    });

    beforeEach(() => {
        vi.clearAllMocks();
        combatData.getActiveCreatureName.mockReturnValue(null);
        combatData.getCombatSummary.mockReturnValue(null);
        expirations.applyTurnStartEffects.mockResolvedValue(undefined);
        expirations.applyTurnEndConditionRemoval.mockResolvedValue(undefined);
        combatSuperiority.applyCommanderStrikeTurnEnd.mockResolvedValue(undefined);
        refs = {
            combatSummaryRef: { current: baseSummary() },
            activeCreatureNameRef: { current: 'Alice' },
            lastAppliedTurnStartCreatureRef: { current: null },
            lastExpirySweepCreatureRef: { current: null },
            roundRef: { current: 1 },
        };
        mocks = {
            setCombatSummary: vi.fn(),
            setCombatSummaryG: vi.fn(),
            setActiveCreatureNameG: vi.fn(),
            setRuntimeStateTick: vi.fn(),
            setActiveCreatureName: vi.fn(),
            setOverlays: vi.fn(),
            handleOverlayEvent: vi.fn(),
        };
    });

    // ---- local seam (navigationHandlers side) ----
    // The Next seam's sweep + exact args are pinned in navigationHandlers.test.jsx;
    // its gate-stamp leg rides the seam-pair regression pin below.

    it('Prev seam stamps the round-scoped expiry gate synchronously (rewind double-arm too)', async () => {
        initiativeService.getPreviousCreatureName.mockReturnValue({ newActiveName: 'Bob', roundDecrement: false });

        const prevClick = makePrevious()();
        // Unique byte: the dedupe stamp — and it must land in the handler's synchronous
        // prefix, BEFORE its first await, so the rewound name's echo can never slip past
        // mid-flight. Without the stamp the GM tab re-sweeps this seam (the Prev sweep's
        // args are pinned in navigationHandlers.test.jsx).
        expect(refs.lastExpirySweepCreatureRef.current).toBe('1:Bob');
        await prevClick;
    });

    // ---- echo lane (sseHandlers side) ----

    it('round wrap re-arms the gate: the same creature in a new round sweeps again', async () => {
        refs.lastExpirySweepCreatureRef.current = '1:Bob'; // stale round-1 stamp
        refs.lastAppliedTurnStartCreatureRef.current = '1:Bob'; // isolate: turn-start gate
        refs.combatSummaryRef.current = { round: 2, creatures: [{ name: 'Bob', type: 'player' }] };

        await makeSseHandler()(activeEvent('Bob'));

        expect(expirations.expireStaleEffects).toHaveBeenCalledWith(campaignName, 'Bob', CHARACTERS);
        expect(refs.lastExpirySweepCreatureRef.current).toBe('2:Bob');
    });

    it('duplicate echoes of the same seam sweep only once (the echo stamps its own gate)', async () => {
        refs.lastAppliedTurnStartCreatureRef.current = '1:Bob'; // isolate: turn-start gate
        const handler = makeSseHandler();

        await handler(activeEvent('Bob')); // fresh gate: sweeps AND stamps (no under-arming)
        await handler(activeEvent('Bob')); // echo of the echo: gate matched, skips

        expect(expirations.expireStaleEffects).toHaveBeenCalledTimes(1);
        expect(refs.lastExpirySweepCreatureRef.current).toBe('1:Bob');
    });

    it('a (Second Turn) echo never sweeps and never stamps the gate (CLA-360 guard intact)', async () => {
        refs.combatSummaryRef.current = { round: 1, creatures: [{ name: 'Bob', type: 'player', secondTurn: true }] };

        await makeSseHandler()(activeEvent('Bob'));

        expect(mocks.setActiveCreatureNameG).toHaveBeenCalledWith('Bob'); // lane ran — the zeros below are not vacuous
        expect(expirations.expireStaleEffects).not.toHaveBeenCalled();
        expect(refs.lastExpirySweepCreatureRef.current).toBeNull();
    });

    it('the combatSummary echo never runs an expiry sweep (the activeCreatureName lane owns echo-side expiry)', async () => {
        await makeSseHandler()(summaryEvent({
            round: 2,
            creatures: [{ name: 'Bob', type: 'player' }],
            activeCreatureName: 'Bob',
        }));

        expect(mocks.setCombatSummaryG).toHaveBeenCalled(); // board adopted — the zero below is not vacuous
        expect(expirations.expireStaleEffects).not.toHaveBeenCalled();
        expect(refs.lastExpirySweepCreatureRef.current).toBeNull();
    });

    // ---- THE seam-pair regression pin: local handler + own echo, one sweep total ----

    it('seam pair (local Next + GM self-echo mid-flight): ONE expiry sweep and ONE turn-start pass', async () => {
        initiativeService.getNextCreatureName.mockReturnValue({ newActiveName: 'Bob', roundIncrement: false });
        const handler = makeSseHandler(); // shares every ref with the local handler

        // The echo is fired WITHOUT awaiting the local click first: handleNextCreature
        // runs synchronously up to its first await, stamping both gates before any yield —
        // so a mid-flight echo must find them matched. No echo-side dedupe at all, or a
        // stamp that slipped past an await, double-arms the zone save right here.
        const localClick = makeNext()();
        expect(refs.lastExpirySweepCreatureRef.current).toBe('1:Bob'); // stamped before the first yield
        const echo = handler(activeEvent('Bob'));
        await Promise.all([localClick, echo]);

        expect(expirations.expireStaleEffects).toHaveBeenCalledTimes(1);
        expect(expirations.expireStaleEffects).toHaveBeenCalledWith(campaignName, 'Bob', CHARACTERS);
        expect(refs.lastExpirySweepCreatureRef.current).toBe('1:Bob');
        // The adjacent turn-start pass still fires exactly once per seam (not suppressed).
        expect(expirations.applyTurnStartEffects).toHaveBeenCalledTimes(1);
        expect(refs.lastAppliedTurnStartCreatureRef.current).toBe('1:Bob');
        expect(storage.set).toHaveBeenCalledWith('activeCreatureName', 'Bob', campaignName);
        expect(addEntry).not.toHaveBeenCalled(); // legal step stays refusal-log-free
    });
});