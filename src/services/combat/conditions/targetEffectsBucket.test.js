// Canonical-home contract tests for writeTargetEffectsBucket — the ONE shared
// writer for the campaign `targetEffects` bucket (backlog 2026-12-01 run H,
// owner ruling 2026-12-01). Pins the drain-to-evict law: non-empty rows →
// whole-bucket POST via setRuntimeValue (skipSync forwarded); empty/absent
// rows → deleteRuntimeKey eviction, NEVER an `[]` POST. Mirrors the
// setSavePromptBucket pinning convention in savePrompt.drop-pending.test.js.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

import { setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { writeTargetEffectsBucket, resolveTeTarget, warnUnresolvedTeRow } from './targetEffectsBucket.js';

const CAMPAIGN = 'test-campaign';

describe('writeTargetEffectsBucket — campaign targetEffects bucket writer', () => {
    beforeEach(() => vi.clearAllMocks());

    it('POSTs the whole bucket via setRuntimeValue when rows survive', () => {
        const rows = [{ target: 'Orc', effect: 'prone', source: 'Hero' }];
        writeTargetEffectsBucket(rows, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        // Plain synced lane: byte-identical 4-arg POST (no skipSync dust).
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', rows, CAMPAIGN);
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
    });

    it('forwards the skipSync flag verbatim on the POST lane', () => {
        const rows = [{ target: 'Orc', effect: 'prone', source: 'Hero' }];
        writeTargetEffectsBucket(rows, CAMPAIGN, true);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', rows, CAMPAIGN, true);
    });

    it('evicts the key via deleteRuntimeKey when the last row drains', () => {
        writeTargetEffectsBucket([], CAMPAIGN);
        expect(deleteRuntimeKey).toHaveBeenCalledTimes(1);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('evicts (never POSTs) when rows are absent', () => {
        writeTargetEffectsBucket(null, CAMPAIGN);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // Write-seam normalization (backlog 2026-12-01 run H silent-badge-filter):
    // hand/edge producers writing `targetName` instead of `target` used to
    // persist unrenderable ghost rows. The canonical writer now fills
    // `target` from a non-empty `targetName` so every reader sees one shape.
    describe('targetName → target normalization', () => {
        it('fills target from targetName on a target-missing row (shallow copy, no mutation)', () => {
            const ghost = { targetName: 'Orc', effect: 'prone' };
            writeTargetEffectsBucket([ghost], CAMPAIGN);
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                { targetName: 'Orc', target: 'Orc', effect: 'prone' },
            ], CAMPAIGN);
            // Caller's row object is NEVER mutated in place.
            expect(ghost.target).toBeUndefined();
        });

        it('treats null/undefined/empty-string target as missing and still normalizes', () => {
            const rows = [
                { target: null, targetName: 'A', effect: 'prone' },
                { target: '', targetName: 'B', effect: 'prone' },
                { targetName: 'C', effect: 'prone' },
            ];
            writeTargetEffectsBucket(rows, CAMPAIGN);
            const posted = setRuntimeValue.mock.calls[0][2];
            expect(posted.map(resolveTeTarget)).toEqual(['A', 'B', 'C']);
        });

        it('leaves target-bearing rows byte-unchanged (same object reference) — including array targets', () => {
            const scalar = { target: 'Orc', effect: 'prone' };
            const arrayRow = { target: ['Orc', 'Troll'], effect: 'bane_penalty' };
            writeTargetEffectsBucket([scalar, arrayRow], CAMPAIGN);
            const posted = setRuntimeValue.mock.calls[0][2];
            expect(posted[0]).toBe(scalar);
            expect(posted[1]).toBe(arrayRow);
        });

        it('passes rows missing BOTH keys through unchanged (read side warns)', () => {
            const hopeless = { effect: 'prone' };
            writeTargetEffectsBucket([hopeless], CAMPAIGN);
            const posted = setRuntimeValue.mock.calls[0][2];
            expect(posted[0]).toBe(hopeless);
        });
    });
});

describe('resolveTeTarget — canonical te-row subject resolution', () => {
    it('resolves scalar target, first array entry, then the targetName fallback', () => {
        expect(resolveTeTarget({ target: 'Orc' })).toBe('Orc');
        expect(resolveTeTarget({ target: ['Orc', 'Troll'] })).toBe('Orc');
        expect(resolveTeTarget({ targetName: 'Orc' })).toBe('Orc');
        expect(resolveTeTarget({ target: '', targetName: 'Orc' })).toBe('Orc');
        expect(resolveTeTarget({ target: null, targetName: 'Orc' })).toBe('Orc');
        expect(resolveTeTarget({ target: [], targetName: 'Orc' })).toBe('Orc');
        // target wins when both are present.
        expect(resolveTeTarget({ target: 'Real', targetName: 'Ghost' })).toBe('Real');
    });

    it('returns undefined only for rows carrying neither key', () => {
        expect(resolveTeTarget({ effect: 'prone' })).toBeUndefined();
        expect(resolveTeTarget({ target: '', targetName: '' })).toBeUndefined();
        expect(resolveTeTarget({ target: [], targetName: [] })).toBeUndefined();
        expect(resolveTeTarget(null)).toBeUndefined();
    });
});

// Ghost warn dedupe (backlog 2026-12-01 run I): the old WeakSet keyed on row
// OBJECT identity, but every change-data/SSE echo re-parses the bucket into
// fresh objects, so one lingering ghost re-warned once per echo burst per
// tab. Dedupe now keys on serialized row CONTENT: at most one warning per
// page per unique ghost, repeated parses of the same content stay silent,
// distinct ghosts each warn once, resolvable rows never warn.
describe('warnUnresolvedTeRow — content-keyed dedupe', () => {
    let warnSpy;

    beforeEach(() => {
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        warnSpy.mockRestore();
    });

    it('warns once for a ghost, then stays silent across echo-style re-parses of the same content', () => {
        const ghost = { effect: 'hp_max_reduce', targetName: '', source: 'Vampire' };
        warnUnresolvedTeRow(ghost);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith('targetEffects row missing target:', ghost);

        // Successive SSE echoes hand over freshly parsed objects with the
        // same content (JSON round-trip) — none may re-warn.
        for (let burst = 0; burst < 5; burst++) {
            warnUnresolvedTeRow(JSON.parse(JSON.stringify(ghost)));
        }
        expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it('two different ghost contents each warn exactly once', () => {
        const ghostA = { effect: 'silenced', source: 'Bard' };
        const ghostB = { effect: 'prone', source: 'Bard' };
        warnUnresolvedTeRow(ghostA);
        warnUnresolvedTeRow(ghostB);
        warnUnresolvedTeRow({ ...ghostA });
        warnUnresolvedTeRow({ ...ghostB });
        expect(warnSpy).toHaveBeenCalledTimes(2);
        expect(warnSpy.mock.calls[0][1]).toEqual(ghostA);
        expect(warnSpy.mock.calls[1][1]).toEqual(ghostB);
    });

    it('never warns for resolvable rows or absent values', () => {
        warnUnresolvedTeRow({ target: 'Orc', effect: 'prone' });
        warnUnresolvedTeRow({ target: ['Orc'], effect: 'prone' });
        warnUnresolvedTeRow({ targetName: 'Orc', effect: 'prone' });
        warnUnresolvedTeRow(null);
        warnUnresolvedTeRow(undefined);
        expect(warnSpy).not.toHaveBeenCalled();
    });

    it('caps dedupe memory: displacement past the FIFO bound is the only re-warn path', () => {
        const first = { effect: 'dedupe-cap-first', source: 'Cap' };
        warnUnresolvedTeRow(first);
        expect(warnSpy).toHaveBeenCalledTimes(1);

        // Flood 200 DISTINCT ghost contents (the cap) to displace `first`.
        for (let i = 0; i < 200; i++) {
            warnUnresolvedTeRow({ effect: `dedupe-cap-flood-${i}`, source: 'Cap' });
        }
        expect(warnSpy).toHaveBeenCalledTimes(201);

        // The displaced ghost may warn again; a still-held flood key may not.
        warnUnresolvedTeRow({ ...first });
        expect(warnSpy).toHaveBeenCalledTimes(202);
        warnUnresolvedTeRow({ effect: 'dedupe-cap-flood-199', source: 'Cap' });
        expect(warnSpy).toHaveBeenCalledTimes(202);
    });
});
