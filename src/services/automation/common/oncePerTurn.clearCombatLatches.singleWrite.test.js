// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Wire-shape integration pin for bug-clear-latch-eviction-resurrects-stamps:
// the Clear-seam eviction (oncePerTurn.clearCombatLatches) must reach the
// server as ONE scoped PATCH per creature whose SINGLE body nulls EVERY
// matched latch key. The pre-fix lane wrote one whole-bucket POST per key,
// back-to-back; HTTP/1.1 socket fan-out gave same-origin POSTs no arrival-
// order guarantee, so an earlier body still carrying the freshest {round:N}
// stamp could land LAST and RESURRECT it while the audit row counted intent —
// the new combat's round-1 rider then silently dropped again (live
// fingerprint: a "3 evicted" row whose store kept
// `_Shield_Bash_usedRound={round:1}`). This pin runs the REAL useRuntimeState
// module against a fetch spy and locks the fix end-to-end.
// Logic-level pins (census family, case-insensitivity, non-round keys, audit
// row, zero-write path, invalid rosters) live in
// oncePerTurn.clearCombatLatches.test.js; setRuntimeBatch's own wire laws
// (local mirror, changed-slice body, no-op on no change) live in
// hooks/runtime/useRuntimeState.{core,charBucketWrites}.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({ round: 1 })),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
}));

// The real runtime-store module — this test pins the WIRE shape, so no fake.
import { setRuntimeValue, clearRuntimeState } from '../../../hooks/runtime/useRuntimeState.js';
import { clearCombatLatches } from './oncePerTurn.js';

const CAMPAIGN = 'test-campaign';
let fetchCalls;

function patchesTo(creatureName) {
    // The per-creature eviction rides the scoped PATCH lane
    // (/api/campaigns/:c/<Name>) whose changed-slice body nulls every
    // matched key — still one request, still nothing to interleave.
    return fetchCalls.filter((c) => c.url === `/api/campaigns/${CAMPAIGN}/${creatureName}` && c.method === 'PATCH');
}

beforeEach(() => {
    vi.clearAllMocks();
    fetchCalls = [];
    vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
        fetchCalls.push({ url, method: opts?.method, body: opts?.body });
        return { ok: true, json: async () => ({}) };
    }));
    clearRuntimeState('EvasiveFighter');
    clearRuntimeState('Goblin');
});

describe('clearCombatLatches — one wire write per creature (no latch resurrection)', () => {
    it('ships ONE scoped PATCH per creature whose single body nulls every matched latch — never one request per key, never a cross-creature body', () => {
        // Replay the live repro traffic (each stamping write legitimately
        // rides its own request): EvasiveFighter holds the full closing-bucket
        // (attack-action + Charge skip + Shield Bash stamps), a re-joined
        // same-named monster holds one.
        setRuntimeValue('EvasiveFighter', '_attackActionTakenRound', { round: 1, activeCreature: 'EvasiveFighter' }, CAMPAIGN);
        setRuntimeValue('EvasiveFighter', '_Charge_Attack_skippedRound', { round: 1, activeCreature: 'EvasiveFighter' }, CAMPAIGN);
        setRuntimeValue('EvasiveFighter', '_Shield_Bash_usedRound', { round: 1, activeCreature: 'EvasiveFighter' }, CAMPAIGN);
        setRuntimeValue('Goblin', '_Shield_Bash_usedRound', { round: 1, activeCreature: 'Goblin' }, CAMPAIGN);
        fetchCalls = [];

        expect(clearCombatLatches(CAMPAIGN, ['EvasiveFighter', 'Goblin'])).toBe(4);

        // THE pin: exactly one request per creature ⇒ nothing to interleave.
        // The pre-fix per-key lane shipped FOUR whole-bucket snapshots (one
        // per stamp); their arrival order could leave a body still carrying
        // the freshest {round:1} stamp as the final server state.
        expect(fetchCalls.length).toBe(2);
        expect(patchesTo('EvasiveFighter').length).toBe(1);
        expect(patchesTo('Goblin').length).toBe(1);

        // Each single body carries exactly that creature's evicted nulls —
        // no resurrectable stamp, no unrelated sibling, no cross-creature key.
        expect(JSON.parse(patchesTo('EvasiveFighter')[0].body).value).toEqual({
            _attackActionTakenRound: null,
            _Charge_Attack_skippedRound: null,
            _Shield_Bash_usedRound: null,
        });
        expect(JSON.parse(patchesTo('Goblin')[0].body).value).toEqual({
            _Shield_Bash_usedRound: null,
        });
    });
});