// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:37:33
// savePrompt.js — dropPendingSavePrompt unit edges NOT pinned elsewhere:
// the !promptId early return, and the two INDEPENDENT per-bucket guards
// (hasOwnProperty on pendingSavePrompts / Array.includes on
// pendingSaveListenerPrompts) — each bucket is swept only when it actually
// holds the id. The sweep's write shapes are pinned deeper in the sibling
// savePrompt.drain-evict.test.js (real store + fetch: partial-drain POST,
// full-drain DELETE of both keys, inert repeat drain) — not repeated here.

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

const { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } = await import(
    '../../../hooks/runtime/useRuntimeState.js'
);
const { dropPendingSavePrompt } = await import('./savePrompt.js');

const CAMPAIGN = 'test-campaign';

function mockBuckets({ saves, listenerIds }) {
    getRuntimeValue.mockImplementation((characterKey, prop) => {
        if (prop === 'pendingSavePrompts') return saves;
        if (prop === 'pendingSaveListenerPrompts') return listenerIds;
        return null;
    });
}

describe('dropPendingSavePrompt', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('is inert without a promptId (legacy bare-key prompts)', () => {
        mockBuckets({ saves: {}, listenerIds: [] });

        dropPendingSavePrompt(CAMPAIGN, undefined);
        dropPendingSavePrompt(CAMPAIGN, null);

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
    });

    it('sweeps each bucket independently — only the bucket holding the id is written', () => {
        // id in pendingSavePrompts only → exactly ONE broadcast (the pruned
        // saves bucket); the empty listener list is left untouched.
        mockBuckets({
            saves: { 'p-1': { promptId: 'p-1' }, 'p-2': { promptId: 'p-2' } },
            listenerIds: [],
        });

        dropPendingSavePrompt(CAMPAIGN, 'p-1');

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'pendingSavePrompts',
            { 'p-2': { promptId: 'p-2' } },
            CAMPAIGN
        );
        expect(deleteRuntimeKey).not.toHaveBeenCalled();

        vi.clearAllMocks();

        // id in pendingSaveListenerPrompts only → exactly ONE broadcast (the
        // pruned listener list); the saves bucket (no row for the id) untouched.
        mockBuckets({ saves: {}, listenerIds: ['p-1', 'p-2'] });

        dropPendingSavePrompt(CAMPAIGN, 'p-1');

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'pendingSaveListenerPrompts',
            ['p-2'],
            CAMPAIGN
        );
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
    });
});