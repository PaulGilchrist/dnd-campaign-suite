// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:36:09
// Drain-to-evict for the save-prompt buckets (backlog 2026-11-03 CJ: after
// a full sweep the change-data store kept `pendingSavePrompts:{}` and
// `pendingSaveListenerPrompts:[]` as special keys — cosmetic dust until
// Admin Clear). Mirrors the concentration lane, where the last answered
// prompt DELETEs its key outright. This file pins the ASSEMBLED chain
// through the REAL useRuntimeState store — the mock-boundary branches of
// dropPendingSavePrompt live in savePrompt.drop-pending.test.js, and
// deleteRuntimeKey's own DELETE / mirror-eviction / has()-guard mechanics
// live in hooks/runtime/useRuntimeState.deleteRuntimeKey.test.js. Locks:
//  • the LAST row drained from either bucket DELETEs the key server-side
//    and evicts it from the local campaign store immediately (null echo
//    then re-removes on every tab via App.jsx applyStoreUpdate — a REMOVE,
//    never a resurrection), and a REPEAT drain of the evicted buckets is
//    wholly inert — no second DELETE, no honest-404 churn;
//  • partial drains keep the bucket with the remaining rows (per-promptId
//    object / id array, 38382ce16) in the local store AND broadcast the
//    exact `{ value: … }` body via POST;
//  • never a POST whose body is `{}` / `[]` for these keys;
//  • the double-sweep lane (createSaveListener's save-result handler + its
//    finally) issues exactly ONE DELETE on the last row, and a partial
//    resolve persists the sibling row with exactly ONE broadcast — the
//    handler's spread-before-delete keeps the sibling (an in-place mutation
//    would make valuesEqual skip the POST, playbook §41) while the finally
//    sweep's identical re-write stays silent.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
    default: { guid: vi.fn(() => 'g-1') },
}));

vi.mock('../../shared/abilityLookup.js', () => ({
    getAbilityModifier: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import {
    getRuntimeValue,
    hasRuntimeValue,
    setRuntimeValue,
    clearRuntimeState,
    getAllStoreKeys,
    listeners,
} from '../../../hooks/runtime/useRuntimeState.js';
import { dropPendingSavePrompt, createSaveListener } from './savePrompt.js';

const CAMPAIGN = 'test-campaign';
const SAVES_URL = `/api/campaigns/${CAMPAIGN}/pendingSavePrompts`;
const LISTENERS_URL = `/api/campaigns/${CAMPAIGN}/pendingSaveListenerPrompts`;

// Bounded microtask flush only — the resolve chain (.then → logSaveOutcome
// → .finally) settles within a few microtask turns, no wall-clock wait (No
// Game Timers doctrine applies to test observation too; sibling convention
// to savePrompt.dismiss-detach.test.js).
async function flush(microtasks = 6) {
    for (let i = 0; i < microtasks; i++) await Promise.resolve();
}

let fetchSpy;

function clearAllStores() {
    for (const key of getAllStoreKeys()) clearRuntimeState(key);
    listeners.clear();
}

function fetchCallsFor(url, method) {
    return fetchSpy.mock.calls.filter(([u, opts]) => u === url && opts?.method === method);
}

function seedBuckets(rows, ids) {
    setRuntimeValue('campaign', 'pendingSavePrompts', rows, CAMPAIGN);
    setRuntimeValue('campaign', 'pendingSaveListenerPrompts', ids, CAMPAIGN);
    fetchSpy.mockClear();
}

beforeEach(() => {
    clearAllStores();
    vi.clearAllMocks();
    fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(undefined);
});

describe('save-prompt buckets — drain-to-evict (last row fully evicts the key)', () => {
    it('full drain DELETEs BOTH bucket keys, never persists {} / [] dust, and a repeat drain is inert', () => {
        seedBuckets(
            { 'g-1': { promptId: 'g-1', campaignName: CAMPAIGN, targetName: 'Goblin' } },
            ['g-1']
        );

        dropPendingSavePrompt(CAMPAIGN, 'g-1');

        expect(fetchCallsFor(SAVES_URL, 'DELETE')).toHaveLength(1);
        expect(fetchCallsFor(LISTENERS_URL, 'DELETE')).toHaveLength(1);
        expect(fetchCallsFor(SAVES_URL, 'POST')).toHaveLength(0);
        expect(fetchCallsFor(LISTENERS_URL, 'POST')).toHaveLength(0);
        // Local campaign store evicts immediately (readers fall back to
        // defaults; the server null echo re-removes on every other tab).
        expect(hasRuntimeValue('campaign', 'pendingSavePrompts')).toBe(false);
        expect(hasRuntimeValue('campaign', 'pendingSaveListenerPrompts')).toBe(false);

        // Repeat drain of the already-evicted buckets: wholly inert — the
        // membership guards refuse the write before deleteRuntimeKey's
        // has()-guard is ever reached, so not even a second DELETE goes out
        // (no honest-404 churn).
        dropPendingSavePrompt(CAMPAIGN, 'g-1');

        expect(fetchCallsFor(SAVES_URL, 'DELETE')).toHaveLength(1);
        expect(fetchCallsFor(LISTENERS_URL, 'DELETE')).toHaveLength(1);
        expect(fetchCallsFor(SAVES_URL, 'POST')).toHaveLength(0);
        expect(fetchCallsFor(LISTENERS_URL, 'POST')).toHaveLength(0);
    });

    it('partial drain keeps both buckets with their surviving rows, broadcast via POST (38382ce16 shape)', () => {
        const survivor = { promptId: 'g-2', campaignName: CAMPAIGN, targetName: 'Goblin' };
        seedBuckets(
            { 'g-1': { promptId: 'g-1', campaignName: CAMPAIGN }, 'g-2': survivor },
            ['g-1', 'g-2']
        );

        dropPendingSavePrompt(CAMPAIGN, 'g-1');

        expect(fetchCallsFor(SAVES_URL, 'DELETE')).toHaveLength(0);
        expect(fetchCallsFor(LISTENERS_URL, 'DELETE')).toHaveLength(0);
        // The local store keeps the surviving rows (every reader still sees
        // them) …
        expect(getRuntimeValue('campaign', 'pendingSavePrompts')).toEqual({ 'g-2': survivor });
        expect(getRuntimeValue('campaign', 'pendingSaveListenerPrompts')).toEqual(['g-2']);
        // … and the broadcast carries exactly the surviving shape.
        const savesPost = fetchCallsFor(SAVES_URL, 'POST').at(-1);
        expect(JSON.parse(savesPost[1].body)).toEqual({ value: { 'g-2': survivor } });
        const listenersPost = fetchCallsFor(LISTENERS_URL, 'POST').at(-1);
        expect(JSON.parse(listenersPost[1].body)).toEqual({ value: ['g-2'] });
    });

    it('createSaveListener resolve lane evicts on the last row — handler + finally sweep delete the key ONCE', async () => {
        const { promptId } = createSaveListener(CAMPAIGN, {
            targetName: 'Goblin', saveType: 'DEX', saveDc: 12,
        });
        expect(hasRuntimeValue('campaign', 'pendingSavePrompts')).toBe(true);
        fetchSpy.mockClear();

        window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, success: true } }));
        await flush();

        // save-result handler drains the last row → DELETE; the finally-lane
        // re-read finds the key gone and writes/DELETes nothing.
        expect(fetchCallsFor(SAVES_URL, 'DELETE')).toHaveLength(1);
        expect(fetchCallsFor(SAVES_URL, 'POST')).toHaveLength(0);
        expect(hasRuntimeValue('campaign', 'pendingSavePrompts')).toBe(false);
    });

    it('createSaveListener partial resolve persists the sibling row with exactly ONE broadcast (no eviction mid-queue, no re-send churn)', async () => {
        const sibling = { promptId: 'g-2', campaignName: CAMPAIGN, targetName: 'Orc' };
        setRuntimeValue('campaign', 'pendingSavePrompts', { 'g-2': sibling }, CAMPAIGN);
        fetchSpy.mockClear();

        const { promptId } = createSaveListener(CAMPAIGN, {
            targetName: 'Goblin', saveType: 'DEX', saveDc: 12,
        });
        fetchSpy.mockClear();
        window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, success: false } }));
        await flush();

        expect(fetchCallsFor(SAVES_URL, 'DELETE')).toHaveLength(0);
        expect(hasRuntimeValue('campaign', 'pendingSavePrompts')).toBe(true);
        // The handler's spread-before-delete keeps the sibling AND still
        // broadcasts it (an in-place mutation would make valuesEqual skip
        // the POST, leaving a stale server row — playbook §41); the finally
        // sweep's identical re-write stays silent: exactly one POST.
        const posts = fetchCallsFor(SAVES_URL, 'POST');
        expect(posts).toHaveLength(1);
        expect(JSON.parse(posts[0][1].body)).toEqual({ value: { 'g-2': sibling } });
    });
});