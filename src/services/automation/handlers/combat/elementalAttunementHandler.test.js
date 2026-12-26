// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle } from './elementalAttunementHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

const { getRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');

const campaignName = 'TestCampaign';
const mapName = 'TestMap';

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestSorcerer',
        level: 1,
        class: {
            class_levels: [
                { level: 1, focus_points: 2 },
            ],
        },
        _trackedResources: {
            focusPoints: { current: 2 },
        },
        ...overrides,
    };
}

// Merge overrides (never replace the automation block wholesale).
function makeAction(overrides = {}) {
    const { automation = {}, ...rest } = overrides;
    return {
        name: 'Elemental Attunement',
        ...rest,
        automation: { type: 'elemental_attunement', ...automation },
    };
}

// Key-router over runtime — never positional chains. The canonical values of
// elementalAttunementActive are true (stamped by the activation modal) or
// null/undefined (swept by Initiative/rest rules) — the default null matches
// the production cleared shape. Activation-state canon belongs to the attunement
// modal lane; this file pins only this handler's reads of the canonical keys.
function mockRuntime({ active = null, focusPoints = undefined } = {}) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'elementalAttunementActive') return active;
        if (key === 'focusPoints') return focusPoints;
        return undefined;
    });
}

function stubFetchOverlays(overlays) {
    const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ overlays }),
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

beforeEach(() => {
    vi.clearAllMocks();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

// ── already-active gate ──

describe('elementalAttunementHandler - already active', () => {
    it('returns the automation_info popup and short-circuits without reading focus points', async () => {
        mockRuntime({ active: true });

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Elemental Attunement',
                description: 'Elemental Attunement is already active.',
                automation: { type: 'elemental_attunement' },
            },
        });
        // no-side-effect guard: the early return reads only the gate key
        expect(getRuntimeValue).toHaveBeenCalledTimes(1);
    });
});

// ── focus points gate (open-time only; the spend is the modal's commit-time write) ──

describe('elementalAttunementHandler - focus points gate', () => {
    it.each([[2], ['5']])(
        'opens the elementalAttunement modal with the exact activation payload for stored FP %p',
        async (fp) => {
            mockRuntime({ focusPoints: fp });

            const action = makeAction();
            const playerStats = makePlayerStats();
            const result = await handle(action, playerStats, campaignName, mapName);

            // fixpass#1058 (ledger #26 — BOOK-TRUE completion): the payload is exactly
            // what the self-imbue activation face consumes — no mapName, no activeOverlay
            // (the fabricated manifestation's area-enumeration inputs are gone).
            expect(result).toEqual({
                type: 'modal',
                modalName: 'elementalAttunement',
                payload: {
                    action,
                    playerStats,
                    campaignName,
                },
            });
            // exact-key pins for both canonical runtime reads (character + campaign identity)
            expect(getRuntimeValue).toHaveBeenCalledWith(
                'TestSorcerer', 'elementalAttunementActive', campaignName,
            );
            expect(getRuntimeValue).toHaveBeenCalledWith(
                'TestSorcerer', 'focusPoints', campaignName,
            );
        },
    );

    it.each([
        [0, 'Elemental Attunement'],
        ['0', 'Elemental Attunement'],
        [-1, 'Custom Surge'],
    ])(
        'blocks stored FP %p with the action name (%p) interpolated into the popup',
        async (fp, name) => {
            mockRuntime({ focusPoints: fp });

            const result = await handle(makeAction({ name }), makePlayerStats(), campaignName, mapName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name,
                    description: `${name}: No Focus Points remaining.`,
                    automation: { type: 'elemental_attunement' },
                },
            });
        },
    );
});

// ── focus points fallback chain (stored null → tracked → class max) ──

describe('elementalAttunementHandler - focus points fallback chain', () => {
    it('falls back to tracked resources when stored FP is null, beating a zero class max', async () => {
        mockRuntime({ focusPoints: null });

        const ps = makePlayerStats({
            class: { class_levels: [{ level: 1, focus_points: 0 }] },
            _trackedResources: { focusPoints: { current: 4 } },
        });

        const result = await handle(makeAction(), ps, campaignName, mapName);

        expect(result.type).toBe('modal');
    });

    it('blocks when tracked focus points are 0 and stored FP is null', async () => {
        mockRuntime({ focusPoints: null });

        const ps = makePlayerStats({
            _trackedResources: { focusPoints: { current: 0 } },
        });

        const result = await handle(makeAction(), ps, campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
            'Elemental Attunement: No Focus Points remaining.',
        );
    });

    it('resolves max FP from the class level exactly matching the character level when tracked resources are missing', async () => {
        mockRuntime({ focusPoints: null });

        // level-1 has 0 FP; only the level-3 entry can unblock — and the missing
        // _trackedResources must fall through to that class max, never to 0.
        const ps = makePlayerStats({
            level: 3,
            class: {
                class_levels: [
                    { level: 1, focus_points: 0 },
                    { level: 3, focus_points: 3 },
                ],
            },
            _trackedResources: undefined,
        });

        const result = await handle(makeAction(), ps, campaignName, mapName);

        expect(result.type).toBe('modal');
    });

    it.each([
        ['empty class_levels', { class: { class_levels: [] } }],
        ['undefined class', { class: undefined }],
    ])('blocks with no focus points when class data has %s', async (_label, overrides) => {
        mockRuntime({ focusPoints: null });

        const ps = makePlayerStats({ ...overrides, _trackedResources: {} });

        const result = await handle(makeAction(), ps, campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
            'Elemental Attunement: No Focus Points remaining.',
        );
    });
});

// ── overlay lane stays dead (fixpass#1058, ledger #26 — BOOK-TRUE completion) ──
// The fabricated manifestation enumerated a spell-overlay area and injected
// activeOverlay into the modal payload. The book-true Elemental Attunement is a
// SELF-IMBUE (no targets, no area, no saves), so the handler fetches NOTHING —
// this pin holds that dead lane dead. The historical trigger shape was an
// overlay- target name; the handler never reads targetName at all, so one case
// pins the regression for every input.

describe('elementalAttunementHandler - overlay lane stays dead', () => {
    it('never fetches spell overlays, even for the historical overlay- target name', async () => {
        mockRuntime({ focusPoints: 2 });
        const fetchMock = stubFetchOverlays([
            { id: 'abc123', name: 'Fire Overlay' },
        ]);

        const action = makeAction({ targetName: 'overlay-abc123' });
        const playerStats = makePlayerStats();
        const result = await handle(action, playerStats, campaignName, mapName);

        expect(fetchMock).not.toHaveBeenCalled();
        expect(result).toEqual({
            type: 'modal',
            modalName: 'elementalAttunement',
            payload: { action, playerStats, campaignName },
        });
    });
});