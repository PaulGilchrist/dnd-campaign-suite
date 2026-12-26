// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// bug-turn-start-automation-double-fires-with-second-client — GM-ownership guard
// on the SSE-mirrored turn START pass. With a GM (localhost) tab and a LAN visitor
// tab both on Initiative, every Next click POSTs the new activeCreatureName BEFORE
// the executor's stamped combatSummary lands, so the visitor's echo passed its own
// (stale) round gate and ran applyTurnStartPass: duplicate automation rows 6 ms
// apart and the visitor POSTing GM-authority keys (__initiative__ gate stamps,
// character buckets, log rows). The pass must execute ONLY on the GM-authoritative
// (localhost) client; visitors keep every mirror/adopt read.
// Lanes owned here (structure mirrors sseHandlers-main.test.jsx, same mocks):
//   visitor leg — zero GM-authority writes, mirrors NOT over-gated · GM self-echo
//   fires-once-not-twice · fail-closed default (isLocalhost omitted ⇒ visitor leg).
// Owned elsewhere (do NOT restate): GM fresh-boundary exact-bytes stamp + gate-match
//   skip on a moved boundary — sseHandlers-main.test.jsx; zone-sweep dedupe —
//   sseHandlers.zone-expiry-dedupe.test.jsx; malformed echoes — …malformed-active-echo.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSseEventHandler } from './sseHandlers.js';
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
vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js', () => ({
    applyCommanderStrikeTurnEnd: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'test-campaign';
const CHARACTERS = [
    { name: 'Alice', computedStats: { hitPoints: 20 } },
    { name: 'Bob', computedStats: { hitPoints: 15 } },
];

describe('turn-start SSE pass — GM-ownership guard', () => {
    let refs;
    let mocks;

    const activeEvent = (name) => ({ key: `change-${campaignName}-activeCreatureName`, data: name });

    const build = (isLocalhost) => createSseEventHandler({
        campaignName,
        characters: CHARACTERS,
        isLocalhost,
        combatSummaryRef: refs.combatSummaryRef,
        activeCreatureNameRef: refs.activeCreatureNameRef,
        lastAppliedTurnStartCreatureRef: refs.lastAppliedTurnStartCreatureRef,
        setCombatSummary: mocks.setCombatSummary,
        setCombatSummaryG: mocks.setCombatSummaryG,
        setActiveCreatureNameG: mocks.setActiveCreatureNameG,
        setRuntimeStateTick: mocks.setRuntimeStateTick,
        setOverlays: vi.fn(),
        handleOverlayEvent: vi.fn(),
    });

    beforeEach(() => {
        vi.clearAllMocks();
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
        };
    });

    // One contract, two faces of the SAME fresh-seam execution: the guard is minimally
    // scoped — the visitor loses ONLY the GM-authority pass and keeps every mirror/adopt
    // read (the positive assertions also prove the event was processed, not dropped).
    it('visitor (isLocalhost:false): zero GM-authority writes on a fresh turn boundary, all mirror reads intact', async () => {
        await build(false)(activeEvent('Bob')); // fresh seam — the executor's stamped cs has NOT arrived
        // GM-authority lane stays dark: no effects, no gate POST, no stamped-summary write, no tick.
        expect(expirations.applyTurnStartEffects).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(mocks.setCombatSummary).not.toHaveBeenCalled();
        expect(refs.lastAppliedTurnStartCreatureRef.current).toBeNull();
        expect(mocks.setRuntimeStateTick).not.toHaveBeenCalled();
        // Mirror/adopt lane NOT over-gated: name ref, state setter, boundary cache write,
        // expiry sweep, CLA-307/MN-003 skipSync turn-end mirrors.
        expect(refs.activeCreatureNameRef.current).toBe('Bob');
        expect(mocks.setActiveCreatureNameG).toHaveBeenCalledWith('Bob');
        expect(combatData.setCombatSummaryCache).toHaveBeenCalledWith(
            { round: 1, creatures: [{ name: 'Alice', type: 'player' }], activeCreatureName: 'Bob' }, campaignName,
        );
        expect(expirations.expireStaleEffects).toHaveBeenCalledWith(campaignName, 'Bob', CHARACTERS);
        expect(expirations.applyTurnEndConditionRemoval).toHaveBeenCalledWith('Alice', { hitPoints: 20 }, campaignName, true);
        expect(combatSuperiority.applyCommanderStrikeTurnEnd).toHaveBeenCalledWith(campaignName, 'Alice', true);
    });

    // GM fresh-boundary exact-bytes stamp is owned by sseHandlers-main.test.jsx; what stays
    // here is the once-only face: the GM's own echo of the seam it just applied adds nothing.
    it('GM (isLocalhost:true): self-echo of an already-applied seam stays gated (fires-once-not-twice)', async () => {
        const handler = build(true);
        await handler(activeEvent('Bob'));
        await handler(activeEvent('Bob')); // echo of the GM's own POST
        expect(expirations.applyTurnStartEffects).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
    });

    it('fail-closed: an omitted isLocalhost option never executes the GM-authority pass', async () => {
        const handler = createSseEventHandler({
            campaignName,
            characters: CHARACTERS,
            combatSummaryRef: refs.combatSummaryRef,
            activeCreatureNameRef: refs.activeCreatureNameRef,
            lastAppliedTurnStartCreatureRef: refs.lastAppliedTurnStartCreatureRef,
            setCombatSummary: mocks.setCombatSummary,
            setCombatSummaryG: mocks.setCombatSummaryG,
            setActiveCreatureNameG: mocks.setActiveCreatureNameG,
            setRuntimeStateTick: mocks.setRuntimeStateTick,
            setOverlays: vi.fn(),
            handleOverlayEvent: vi.fn(),
        });
        await handler(activeEvent('Bob'));
        expect(expirations.applyTurnStartEffects).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(mocks.setActiveCreatureNameG).toHaveBeenCalledWith('Bob'); // lane ran — the zeros above are not vacuous
    });
});
