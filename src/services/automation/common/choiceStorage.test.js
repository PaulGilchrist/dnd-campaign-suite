// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// choiceStorage.js is a thin, stable wrapper: key mangling plus delegation to the
// in-memory runtime store (fetch is inert in tests via src/test/setup.js).
// This suite pins the public contract — round-trip fidelity, key isolation, and
// campaign routing of writes — and should need no churn as the app changes.
// NOTE: the PATCH wire lane and 404-fallback behavior belong to useRuntimeState
// (pinned in hooks/runtime/useRuntimeState.charBucketWrites.test.js); only the
// resolved campaign URL is asserted here.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { clearRuntimeState } from '../../../hooks/runtime/useRuntimeState.js';
import { getChosenRuntimeValue, setChosenRuntimeValue } from './choiceStorage.js';

function resetRuntime() {
    clearRuntimeState('alice');
    clearRuntimeState('bob');
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'alice',
        campaignName: 'TestCampaign',
        ...overrides,
    };
}

beforeEach(() => {
    resetRuntime();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('getChosenRuntimeValue / setChosenRuntimeValue', () => {
    it('round-trips stored values including falsy ones', () => {
        const stats = makePlayerStats();
        const cases = [
            ['string', 'Fire'],
            ['boolean false', false],
            ['zero', 0],
            ['empty string', ''],
            ['null', null],
            ['object', { key: 'val' }],
        ];

        for (const [label, value] of cases) {
            setChosenRuntimeValue(stats, 'Round Trip', value, label);
        }
        for (const [label, value] of cases) {
            const got = getChosenRuntimeValue(stats, 'Round Trip', label);
            expect(got, `round-trip of ${label}`).toEqual(value);
        }
    });

    it('isolates values by feature name, suffix, and player', () => {
        const stats = makePlayerStats();
        const otherPlayer = makePlayerStats({ name: 'bob' });

        setChosenRuntimeValue(stats, 'Fire Shield', 'Fire', 'chosenType');
        setChosenRuntimeValue(stats, 'Cold Shield', 'Ice', 'chosenType');
        setChosenRuntimeValue(stats, 'Fire Shield', 'Fire2', 'chosenType2');
        setChosenRuntimeValue(otherPlayer, 'Fire Shield', 'Cold', 'chosenType');

        expect(getChosenRuntimeValue(stats, 'Fire Shield', 'chosenType')).toBe('Fire');
        expect(getChosenRuntimeValue(stats, 'Cold Shield', 'chosenType')).toBe('Ice');
        expect(getChosenRuntimeValue(stats, 'Fire Shield', 'chosenType2')).toBe('Fire2');
        expect(getChosenRuntimeValue(otherPlayer, 'Fire Shield', 'chosenType')).toBe('Cold');
    });

    it('treats a missing suffix as part of the key contract (unsuffixed key is distinct)', () => {
        const stats = makePlayerStats();

        setChosenRuntimeValue(stats, 'Fire Shield', 'Base');
        setChosenRuntimeValue(stats, 'Fire Shield', 'Typed', 'chosenType');

        expect(getChosenRuntimeValue(stats, 'Fire Shield')).toBe('Base');
        expect(getChosenRuntimeValue(stats, 'Fire Shield', 'chosenType')).toBe('Typed');
    });

    it('reads back null for keys that were never written', () => {
        const stats = makePlayerStats();

        // The runtime store returns null (not undefined) for missing keys;
        // pin this so consumers relying on falsy checks keep working.
        expect(getChosenRuntimeValue(stats, 'Never Set', 'chosenType')).toBeNull();
    });

    it('routes each write to the resolved campaign — stats default or explicit override', () => {
        const stats = makePlayerStats();
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true });

        setChosenRuntimeValue(stats, 'Fire Shield', 'Fire', 'chosenType');
        setChosenRuntimeValue(stats, 'Ice Shield', 'Cold', 'chosenType', 'OverrideCampaign');

        expect(fetchSpy).toHaveBeenCalledTimes(2);
        const [defaultUrl] = fetchSpy.mock.calls[0];
        const [overrideUrl] = fetchSpy.mock.calls[1];
        expect(defaultUrl).toContain('/api/campaigns/TestCampaign/alice');
        expect(overrideUrl).toContain('/api/campaigns/OverrideCampaign/alice');
        expect(overrideUrl).not.toContain('TestCampaign');
    });
});