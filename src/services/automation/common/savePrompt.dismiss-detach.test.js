// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// savePrompt.js — createSaveListener dismissal lanes (divine-spark
// dismiss-softlock family 2026-11-05 + GT-d=B opt-in channel 2026-11-30).
// Doctrine: a DISMISSED save NEVER resolves the `.promise` (~40
// fire-and-forget consumers read a falsy `success` as "save failed → apply
// damage"), but the dismissal must DETACH the internal `save-result` handler
// so a stray late echo can never resurrect a phantom resolution. The single
// exception: config.resolveOnDismiss === true (Forcecage teleport-attempt
// gate) resolves explicitly with { dismissed: true, promptId } and NEVER
// writes a fabricated roll byte. Normal save-result resolution is pinned by
// savePrompt.test.js; save_result row attribution by
// savePrompt.save-result-attribution.test.js — not re-pinned here.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
    default: { guid: vi.fn() },
}));

vi.mock('../../shared/abilityLookup.js', () => ({
    getAbilityModifier: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const { default: utils } = await import('../../ui/utils.js');
const { getRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../ui/logService.js');
const { createSaveListener } = await import('./savePrompt.js');

const CAMPAIGN = 'test-campaign';

// Microtask flush only — a resolving `.then` chain settles within a few
// microtask turns, no wall-clock wait (No Game Timers doctrine applies to
// test observation too).
async function flush(microtasks = 6) {
    for (let i = 0; i < microtasks; i++) await Promise.resolve();
}

function dispatch(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
}

function armListener(opts = {}) {
    utils.guid.mockReturnValue('p-1');
    getRuntimeValue.mockImplementation((characterKey, prop) => {
        if (prop === 'pendingSavePrompts') return { 'p-1': { promptId: 'p-1', campaignName: CAMPAIGN } };
        if (prop === 'pendingSaveListenerPrompts') return ['p-1'];
        return null;
    });
    const { promptId, promise } = createSaveListener(CAMPAIGN, {
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 15,
        ...opts,
    });
    let settled;
    // Attached BEFORE any test await, so `settled` is visible when the
    // awaited continuation resumes.
    promise.then((detail) => { settled = detail; });
    return { promptId, promise, isSettled: () => settled !== undefined, settled: () => settled };
}

describe('createSaveListener — save-dismissed detach', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('a matching save-dismissed never resolves the promise and a late save-result echo is inert', async () => {
        const { promptId, isSettled } = armListener();

        dispatch('save-dismissed', { promptId, targetName: 'Goblin' });
        await flush();
        expect(isSettled()).toBe(false);
        expect(addEntry).not.toHaveBeenCalled();

        // The dismissal detached the save-result handler: a stray late echo
        // for the swept promptId cannot resurrect a phantom resolution or a
        // save_result log row.
        dispatch('save-result', { promptId, success: false, roll: 3, total: 5, saveBonus: 2 });
        await flush();
        expect(isSettled()).toBe(false);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a save-dismissed for a different promptId leaves the listener armed — a matching save-result still resolves and logs once', async () => {
        const { promptId, promise } = armListener();

        dispatch('save-dismissed', { promptId: 'someone-else' });
        await flush();

        dispatch('save-result', { promptId, success: true, roll: 18, total: 20, saveBonus: 2 });
        await promise;
        expect(addEntry).toHaveBeenCalledTimes(1);
    });

    it('opt-in resolveOnDismiss: a matching save-dismissed resolves { dismissed: true, promptId } with NO save_result row, and a late rolled echo stays inert', async () => {
        const { promptId, promise, settled } = armListener({ resolveOnDismiss: true });

        dispatch('save-dismissed', { promptId, targetName: 'Goblin' });
        await promise;
        expect(settled()).toEqual({ dismissed: true, promptId });
        expect(addEntry).not.toHaveBeenCalled();

        // Detached on dismissal: a late rolled echo must never overwrite the
        // dismissal outcome nor fabricate a roll byte row (GT-d=B — an
        // un-rolled save writes ZERO generic save_result rows; the lane
        // stamps its own refusal row).
        dispatch('save-result', { promptId, success: true, roll: 20, total: 24, saveBonus: 4 });
        await flush();
        expect(settled()).toEqual({ dismissed: true, promptId });
        expect(addEntry).not.toHaveBeenCalled();
    });
});