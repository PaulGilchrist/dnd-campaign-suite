// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:40:46
// modalMap routing for the HoUoM in-sheet corpse chooser (useCharActionsAutomation.js
// handOfUltimateMercy opener): executeHandler's {type:'modal', modalName:
// 'handOfUltimateMercy'} result must open handOfUltimateMercyModal with the
// producer payload spread through (creatureTargets roster + confirmResurrect
// commit closure) PLUS the host-side wiring — onResolved closes the chooser and
// surfaces the commit's automation_info popup only when one is handed back;
// onClose is the zero-spend dismiss (state clear only). Real modules, no
// vi.mock — same lane as the resource-modals routing family. Siblings own the
// producer (handOfUltimateMercyHandler.test.js) and the modal component
// (HandOfUltimateMercyModal.double-press.test.jsx); this file owns ONLY the
// hook's routing seam.
import { describe, it, expect, vi } from 'vitest';
import useCharActionsAutomation from './useCharActionsAutomation.js';
import { createHooks, setupBeforeEach } from './useCharActionsAutomation.test.setup.js';

const HOUM_ACTION = { name: 'Hand of Ultimate Mercy', automation: {} };

const SUCCESS_POPUP = {
    type: 'automation_info',
    name: 'Hand of Ultimate Mercy',
    description: 'Returns to life with 31 HP. Expended 5 Focus Points.',
};

// Open the chooser through the real hook: executeHandler resolves the modal
// result and the modalMap opener routes it. Pins the route precondition every
// test below reads — exactly one state write — and hands back the written
// state plus the mock handles for the callback legs.
async function openChooser() {
    const hooks = createHooks();
    const confirmResurrect = vi.fn();
    const payload = {
        featureName: HOUM_ACTION.name,
        casterName: 'TestFighter',
        costAmount: 5,
        creatureTargets: [{ name: 'CorpseAlly', type: 'player', currentHp: 0, maxHp: 90 }],
        confirmResurrect,
    };
    hooks.executeHandler.mockResolvedValue({ type: 'modal', modalName: 'handOfUltimateMercy', payload });
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { handleAutomationAction } = useCharActionsAutomation(hooks);
    await handleAutomationAction(HOUM_ACTION);

    expect(hooks.setModalState).toHaveBeenCalledTimes(1);
    return { hooks, payload, confirmResurrect, state: hooks.setModalState.mock.calls[0][0].handOfUltimateMercyModal };
}

describe('useCharActionsAutomation — handOfUltimateMercy chooser routing', () => {
    setupBeforeEach();

    it('opens handOfUltimateMercyModal with the producer payload spread through plus host wiring — silent, zero-spend', async () => {
        const { hooks, payload, confirmResurrect, state } = await openChooser();

        // Exact state shape: every producer field spread through (roster
        // included), plus the two host-side callbacks, and nothing else.
        expect(state).toEqual({
            ...payload,
            onResolved: expect.any(Function),
            onClose: expect.any(Function),
        });
        // Identity, not just shape: the modal commits the resurrect through
        // the producer's exact closure.
        expect(state.confirmResurrect).toBe(confirmResurrect);
        // Opening is silent and spends nothing — the economy charge is
        // deferred to the commit seam (HoUoM is deliberately absent from
        // MONK_KI_FEATURES; the handler commit is the sole FP writer).
        expect(hooks.setPopupHtml).not.toHaveBeenCalled();
        expect(hooks.setRuntimeValue).not.toHaveBeenCalled();
    });

    it.each([
        { label: 'with the commit popup', resolveWith: SUCCESS_POPUP, popupShown: true },
        { label: 'with null', resolveWith: null, popupShown: false },
    ])('onResolved $label closes the chooser exactly once — popup surfaces only when handed one', async ({ resolveWith, popupShown }) => {
        const { hooks, state } = await openChooser();
        hooks.setModalState.mockClear();
        hooks.setPopupHtml.mockClear();

        state.onResolved(resolveWith);

        expect(hooks.setModalState).toHaveBeenCalledTimes(1);
        expect(hooks.setModalState).toHaveBeenCalledWith({ handOfUltimateMercyModal: null });
        if (popupShown) {
            expect(hooks.setPopupHtml).toHaveBeenCalledWith(SUCCESS_POPUP);
        } else {
            expect(hooks.setPopupHtml).not.toHaveBeenCalled();
        }
    });

    it('onClose is a pure zero-spend dismiss: state clear only', async () => {
        const { hooks, state } = await openChooser();
        hooks.setModalState.mockClear();
        hooks.setPopupHtml.mockClear();
        hooks.setRuntimeValue.mockClear();

        state.onClose();

        expect(hooks.setModalState).toHaveBeenCalledTimes(1);
        expect(hooks.setModalState).toHaveBeenCalledWith({ handOfUltimateMercyModal: null });
        expect(hooks.setPopupHtml).not.toHaveBeenCalled();
        expect(hooks.setRuntimeValue).not.toHaveBeenCalled();
    });
});