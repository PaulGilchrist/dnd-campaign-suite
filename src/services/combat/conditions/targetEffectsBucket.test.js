// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Canonical-home contract tests for writeTargetEffectsBucket — the ONE shared
// writer for the campaign `targetEffects` bucket (backlog 2026-12-01 run H,
// owner ruling 2026-12-01). Pins the drain-to-evict law: non-empty rows →
// whole-bucket POST via setRuntimeValue with the call site's EXACT argument
// shape (skipSync never dropped — dropping it would re-POST SSE echoes);
// empty/absent rows → deleteRuntimeKey eviction, NEVER an `[]` POST. Also
// pins the write-seam targetName→target normalization, the canonical
// resolveTeTarget ladder, and the content-keyed ghost-warn dedupe. Mirrors
// the setSavePromptBucket pinning convention in savePrompt.drop-pending.test.js.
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

    it('POSTs the whole bucket byte-faithfully: plain lanes stay 4-arg, skipSync lanes forward the flag verbatim', () => {
        const rows = [{ target: 'Orc', effect: 'prone', source: 'Hero' }];
        writeTargetEffectsBucket(rows, CAMPAIGN);
        // Plain synced lane: byte-identical 4-arg POST (no skipSync dust).
        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'campaign', 'targetEffects', rows, CAMPAIGN);
        // SSE-echoed lane: the tolerated flag is forwarded, never dropped
        // (dropping it would re-POST the echo and loop the render lane).
        writeTargetEffectsBucket(rows, CAMPAIGN, true);
        expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects', rows, CAMPAIGN, true);
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
    });

    it('evicts the key via deleteRuntimeKey when the bucket drains or is absent — never an [] POST', () => {
        writeTargetEffectsBucket([], CAMPAIGN);
        writeTargetEffectsBucket(null, CAMPAIGN);
        expect(deleteRuntimeKey).toHaveBeenCalledTimes(2);
        expect(deleteRuntimeKey).toHaveBeenNthCalledWith(1, 'campaign', 'targetEffects', CAMPAIGN);
        expect(deleteRuntimeKey).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects', CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // Write-seam normalization (backlog 2026-12-01 run H silent-badge-filter):
    // hand/edge producers writing `targetName` instead of `target` used to
    // persist unrenderable ghost rows. The canonical writer fills `target`
    // from a non-empty `targetName` on every row missing a usable target
    // (missing key, null, or empty string) so every reader sees one shape.
    it('fills target from targetName on every row missing a usable target — shallow copy, caller rows never mutated', () => {
        const noKeyRow = { targetName: 'C', effect: 'prone' };
        const rows = [
            { target: null, targetName: 'A', effect: 'prone' },
            { target: '', targetName: 'B', effect: 'prone' },
            noKeyRow,
        ];
        writeTargetEffectsBucket(rows, CAMPAIGN);
        const posted = setRuntimeValue.mock.calls[0][2];
        expect(posted.map(row => row.target)).toEqual(['A', 'B', 'C']);
        // The caller's row objects are NEVER mutated in place.
        expect(rows[0].target).toBeNull();
        expect(rows[1].target).toBe('');
        expect(noKeyRow.target).toBeUndefined();
    });

    it('passes already-canonical rows through unchanged — scalar target, legacy array target, and neither-key ghosts', () => {
        const scalar = { target: 'Orc', effect: 'prone' };
        const arrayRow = { target: ['Orc', 'Troll'], effect: 'bane_penalty' };
        // A row carrying NEITHER key passes through so the read side still
        // sees (and warns about) the ghost — the writer never drops rows.
        const ghost = { effect: 'prone' };
        writeTargetEffectsBucket([scalar, arrayRow, ghost], CAMPAIGN);
        expect(setRuntimeValue.mock.calls[0][2]).toEqual([scalar, arrayRow, ghost]);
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

    it('warns exactly once per unique ghost content — echo re-parses stay silent, distinct ghosts each warn', () => {
        const ghostA = { effect: 'hp_max_reduce', targetName: '', source: 'Vampire' };
        const ghostB = { effect: 'silenced', source: 'Bard' };
        warnUnresolvedTeRow(ghostA);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith('targetEffects row missing target:', ghostA);

        // Successive SSE echoes hand over freshly parsed objects with the
        // same content (JSON round-trip) — none may re-warn.
        for (let burst = 0; burst < 5; burst++) {
            warnUnresolvedTeRow(JSON.parse(JSON.stringify(ghostA)));
        }

        // A distinct ghost warns exactly once on its own content.
        warnUnresolvedTeRow(ghostB);
        warnUnresolvedTeRow({ ...ghostB });
        expect(warnSpy).toHaveBeenCalledTimes(2);
        expect(warnSpy).toHaveBeenNthCalledWith(2, 'targetEffects row missing target:', ghostB);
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
