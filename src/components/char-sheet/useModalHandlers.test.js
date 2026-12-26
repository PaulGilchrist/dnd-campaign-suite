// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Base lane for useModalHandlers: owns the returned-handler registry contract and
// handleMasteryClose — the only handler not owned by a slice lane. Sibling owners:
//   useModalHandlers-damage.test.js  — divine fury / generic / modifier / enhanced-unarmed
//                                        choice-skip handlers + no-pending gate table (#357)
//   useModalHandlers-features.test.js— feature-choice confirm/skip + constellation routing (#358)
//   useModalHandlers-flurry.test.js  — flurry confirm/skip + open-hand-from-flurry queue (#359)
//   useModalHandlers-simple.test.js  — weaponMasteryChoice + weaponKindMasteryClose clears (#360)
// This file also owns the open-hand-from-flurry SKIP-DURING-CONFIRM-AWAIT interleave
// (fixpass#488R Face 2 / #492): the slice file's confirm/skip suites exercise the
// faces standalone and the host latch, never the interleave, so the regression
// pins live here.
// Deps note (runtime-probed: suite green with minimal deps): handleMasteryClose
// touches only setModalState/pendingDamage/proceedWithDamage/setPendingDamage, so
// its hook call stays minimal (no playerStats/campaignName/modalState).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import useModalHandlers from './useModalHandlers.js';

// The open-hand lane's dispatch callee — the interleave tests below need a
// deferred. `handle` kept for the same registry-destructure reason as
// useModalHandlers-flurry.test.js (automation/index.js destructures it at load).
vi.mock('../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js', () => ({
    handle: vi.fn(),
    applyOpenHandTechnique: vi.fn(),
}));

import { applyOpenHandTechnique } from '../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js';

describe('useModalHandlers', () => {
    it('returns exactly the 22 handlers consumers wire into CharActionModals', () => {
        const handlers = useModalHandlers({});

        expect(Object.keys(handlers).sort()).toEqual([
            'handleConstellationSelect',
            'handleDamageTypeModifierChoice',
            'handleDamageTypeModifierSkip',
            'handleDivineFuryDamageType',
            'handleDivineFurySkip',
            'handleElementalStrikesChoice',
            'handleElementalStrikesSkip',
            'handleEnhancedUnarmedChoice',
            'handleEnhancedUnarmedSkip',
            'handleFeatureChoiceConfirm',
            'handleFeatureChoiceSkip',
            'handleFlurryElementalStrikesChoice',
            'handleFlurryElementalStrikesSkip',
            'handleFlurryOfBlowsConfirm',
            'handleFlurryOfBlowsSkip',
            'handleGenericDamageTypeChoice',
            'handleGenericDamageTypeSkip',
            'handleMasteryClose',
            'handleOpenHandFromFlurryConfirm',
            'handleOpenHandFromFlurrySkip',
            'handleWeaponKindMasteryClose',
            'handleWeaponMasteryChoice',
        ]);
        // Key presence alone would pass with an undefined value — every slot
        // must actually hold a callable.
        for (const [key, fn] of Object.entries(handlers)) {
            expect(fn, key).toBeTypeOf('function');
        }
    });

    describe('handleMasteryClose', () => {
        it('closes the mastery modal, proceeds with the exact pending payload by reference, then resets pending damage', async () => {
            const attack = { name: 'Longsword' };
            const pendingDamage = {
                attack,
                formula: '1d8+3',
                total: 10,
                rolls: [5, 5],
                modifier: 3,
            };
            const setModalState = vi.fn();
            const proceedWithDamage = vi.fn();
            const setPendingDamage = vi.fn();
            const { handleMasteryClose } = useModalHandlers({
                setModalState, pendingDamage, proceedWithDamage, setPendingDamage,
            });

            await handleMasteryClose();

            expect(setModalState.mock.calls).toEqual([[{ weaponMasteryModal: null }]]);
            expect(proceedWithDamage.mock.calls).toEqual([[{
                attack,
                formula: '1d8+3',
                total: 10,
                rolls: [5, 5],
                modifier: 3,
            }]]);
            // Downstream consumers mutate attack in place (e.g. damage-type
            // modifier rewrites), so the same reference must reach proceedWithDamage.
            expect(proceedWithDamage.mock.calls[0][0].attack).toBe(attack);
            expect(setPendingDamage.mock.calls).toEqual([[null]]);
        });

        it('closes the mastery modal and never touches the damage pipeline when nothing is pending', async () => {
            const setModalState = vi.fn();
            const proceedWithDamage = vi.fn();
            const setPendingDamage = vi.fn();
            const { handleMasteryClose } = useModalHandlers({
                setModalState, pendingDamage: null, proceedWithDamage, setPendingDamage,
            });

            await handleMasteryClose();

            expect(setModalState.mock.calls).toEqual([[{ weaponMasteryModal: null }]]);
            expect(proceedWithDamage).not.toHaveBeenCalled();
            expect(setPendingDamage).not.toHaveBeenCalled();
        });
    });
});

// ── fixpass#488R Face 2 — SKIP-DURING-CONFIRM-AWAIT interleave ──
// A skip that fires while the host's applyOpenHandTechnique await is in flight
// reads the SAME lane state object (setModalState has not re-rendered yet) and
// advances the index; the confirm's late resolve must NOT write its stale-
// closure nextIndex over that fresh advance. The supersede mark
// (openHandFromFlurryInFlight's entry value) retires the late resolve entirely.
// Harness mirrors useModalHandlers-flurry.test.js — the mock setModalState does
// not re-render, so each "generation" gets fresh deps with the post-write
// state, exactly as the slice file's latch-release tests do.
describe('useModalHandlers - open hand from flurry: skip during confirm await', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const OH_ACTION = { name: 'Open Hand Technique' };

    const queue = (overrides = {}) => ({
        targets: [
            { action: OH_ACTION, targetName: 'Goblin', playerStats: { name: 'TestMonk' }, campaignName: 'test-campaign' },
            { action: OH_ACTION, targetName: 'Orc', playerStats: { name: 'TestMonk' }, campaignName: 'test-campaign' },
        ],
        saveDc: 15,
        currentIndex: 0,
        popupHtml: 'Flurry result',
        ...overrides,
    });

    const createDeps = (modalState = {}) => ({
        campaignName: 'test-campaign',
        modalState,
        setModalState: vi.fn(),
        setPopupHtml: vi.fn(),
    });

    const deferred = () => {
        let resolve;
        const promise = new Promise(r => { resolve = r; });
        return { promise, resolve };
    };

    it('skip(s) during the await: the late resolve stays silent — it cannot REGRESS the index (double skip) nor rewrite the advance (single skip)', async () => {
        const d = deferred();
        applyOpenHandTechnique.mockReturnValue(d.promise);
        // THREE targets: two skips land on the LIVE index 2 — the stale
        // resolve's index-1 write would drag a live lane backwards. (Skip #1
        // below is the single-skip face: the stale write would be a second
        // identical-value lane write from the stale closure.)
        const hobgoblin = { action: OH_ACTION, targetName: 'Hobgoblin', playerStats: { name: 'TestMonk' }, campaignName: 'test-campaign' };
        const state = queue({ targets: [...queue().targets, hobgoblin] });
        const deps = createDeps({ openHandFromFlurry: state });
        const { handleOpenHandFromFlurryConfirm, handleOpenHandFromFlurrySkip } = useModalHandlers(deps);

        const pending = handleOpenHandFromFlurryConfirm({ optionName: 'Push' });

        // Skip #1 — same generation: the mock setModalState has not re-rendered
        // anything, so this reads the SAME state object the confirm captured.
        handleOpenHandFromFlurrySkip();
        expect(deps.setModalState).toHaveBeenCalledWith({ openHandFromFlurry: { ...state, currentIndex: 1 } });

        // The re-render: the next generation reads the advanced lane and skips
        // AGAIN while the first confirm is still awaiting.
        const gen2 = { ...state, currentIndex: 1 };
        const gen2Deps = createDeps({ openHandFromFlurry: gen2 });
        const { handleOpenHandFromFlurrySkip: skip2 } = useModalHandlers(gen2Deps);
        skip2();
        expect(gen2Deps.setModalState).toHaveBeenCalledWith({ openHandFromFlurry: { ...gen2, currentIndex: 2 } });

        // The confirm's late resolve lands on an already double-advanced lane.
        d.resolve({ type: 'popup', payload: 'Open Hand pushed!' });
        await pending;

        // Mutant-discriminating against the pre-fix stale write: it would land
        // setModalState({ ...state, currentIndex: 1 }) on gen-1 deps — dragging
        // the lane from index 2 BACK to 1. Both generations stay at one write.
        expect(deps.setModalState).toHaveBeenCalledTimes(1);
        expect(gen2Deps.setModalState).toHaveBeenCalledTimes(1);
        expect(gen2Deps.setModalState.mock.calls[0][0].openHandFromFlurry.currentIndex).toBe(2);
        expect(deps.setPopupHtml).not.toHaveBeenCalled();
        expect(gen2Deps.setPopupHtml).not.toHaveBeenCalled();
    });

    it('skip during the await on the LAST target: the late resolve neither re-opens the lane nor steals the carried popup', async () => {
        const d = deferred();
        applyOpenHandTechnique.mockReturnValue(d.promise);
        const state = queue({ targets: [queue().targets[0]] });
        const deps = createDeps({ openHandFromFlurry: state });
        const { handleOpenHandFromFlurryConfirm, handleOpenHandFromFlurrySkip } = useModalHandlers(deps);

        const pending = handleOpenHandFromFlurryConfirm({ optionName: 'Push' });
        // Last target: the skip closes the lane and carries the flurry popup.
        handleOpenHandFromFlurrySkip();
        expect(deps.setModalState).toHaveBeenCalledWith({ openHandFromFlurry: null });
        expect(deps.setPopupHtml).toHaveBeenCalledWith('Flurry result');

        d.resolve({ type: 'popup', payload: 'Open Hand pushed!' });
        await pending;

        // Mutant-discriminating against the pre-fix stale write: the else
        // branch would re-close the lane (a second setModalState) AND overwrite
        // the carried popup with the per-target result. The retire is total.
        expect(deps.setModalState).toHaveBeenCalledTimes(1);
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
    });
});
