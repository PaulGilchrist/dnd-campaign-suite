// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Wire-shape lock for the "Clear death state" lane, run against the REAL
// useRuntimeState store behind a fetch spy. Lane split — the component-level
// faces (batch keys, panel restore, the removal log row) are pinned with a
// stand-in store in DeathSavingThrows.test.jsx; the ROLL lane's wire shape in
// DeathSavingThrows.roll-single-write.test.jsx; the store-level slice /
// self-skip law (a later single-field write ships only its own key) in
// useRuntimeState.charBucketWrites.test.js. This file owns the clear lane's
// wire face only.
//
// Regression (improve-run 2026-11-19, same family as the resolved
// bug-clear-latch-eviction-resurrects-stamps): handleRemoveDead used to fire
// THREE sequential setRuntimeValue calls, each POSTing a whole-bucket
// snapshot. HTTP/1.1 socket fan-out gives same-origin requests no
// arrival-order guarantee, so an earlier body still carrying `isDead:1`
// could land LAST and RESURRECT the DEAD badge via the SSE echo while the
// panel already showed the cleared face (live-witnessed divergence). Since
// the 2026-12-06 two-tab field-merge fix the merged batch rides the scoped
// PATCH lane as a changed-field slice — still exactly one request per click,
// and a whole-bucket snapshot (the resurrectable shape) is structurally gone.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
  clearDeathSavePrompt: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/deathSaveRules.js', () => ({
  isStable: vi.fn(() => false),
  isDead: vi.fn(() => false),
  rollDeathSave: vi.fn(),
  rollDeathSaveWithAdvantage: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/conditionEffects.js', () => ({
  hasSaveModifier: vi.fn(() => false),
}));

vi.mock('../../../services/combat/conditions/targetEffectDefinitions.js', () => ({
  getActiveTargetEffect: vi.fn(() => null),
}));

// Mocked so every fetch this test counts belongs to the clear lane itself.
vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

// The real runtime-store module — this test pins the WIRE shape, so no fake.
import { setRuntimeValue, clearRuntimeState } from '../../../hooks/runtime/useRuntimeState.js';
import DeathSavingThrows from './DeathSavingThrows.jsx';

const CAMPAIGN = 'test-campaign';
const CHARACTER = 'DoomedCleric';
const EMPTY_TRACK = [false, false, false];
const BUCKET_URL = `/api/campaigns/${CAMPAIGN}/${CHARACTER}`;

let fetchCalls;

beforeEach(() => {
  vi.clearAllMocks();
  fetchCalls = [];
  vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
    fetchCalls.push({ url, method: opts?.method, body: opts?.body });
    return { ok: true, json: async () => ({}) };
  }));
  clearRuntimeState(CHARACTER);
});

describe('DeathSavingThrows — clear death state is one scoped write (no badge resurrection)', () => {
  it('one click = exactly ONE bucket PATCH carrying every changed key — no resurrectable snapshot, HP untouched, Roll area re-arms', () => {
    // Replay the traffic that kills the character (each legitimate roll write
    // rides its own request) — including the 0-HP bucket field the clear must
    // not touch and the already-clean save track the slice must self-skip.
    setRuntimeValue(CHARACTER, 'currentHitPoints', 0, CAMPAIGN);
    setRuntimeValue(CHARACTER, 'deathSaves', EMPTY_TRACK, CAMPAIGN);
    setRuntimeValue(CHARACTER, 'deathFailures', [true, true, true], CAMPAIGN);
    setRuntimeValue(CHARACTER, 'isDead', 1, CAMPAIGN);
    fetchCalls = [];

    render(
      <DeathSavingThrows
        playerStats={{ name: CHARACTER }}
        campaignName={CAMPAIGN}
        isLocalhost
        onRollResult={vi.fn()}
      />
    );
    expect(screen.getByText(/DEAD/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear death state', exact: true }));

    // THE pin: exactly ONE request to the bucket and it is the scoped PATCH.
    // The pre-fix lane shipped THREE whole-bucket snapshots (clearing keys one
    // at a time) whose arrival order could leave a stale `isDead:1` body as
    // the final server state. The census is method-blind on purpose: a
    // whole-mirror POST riding along IS the resurrectable snapshot shape, so
    // it must fail the count too.
    const bucketReqs = fetchCalls.filter((c) => c.url === BUCKET_URL);
    expect(bucketReqs).toHaveLength(1);
    expect(bucketReqs[0].method).toBe('PATCH');

    // One body carries EVERY changed (cleared) key — nothing to interleave.
    const value = JSON.parse(bucketReqs[0].body).value;
    expect(value.isDead).toBe(0);
    expect(value.deathFailures).toEqual(EMPTY_TRACK);
    // deathSaves already read [false,false,false] — unchanged, so the slice
    // self-skips it (store law pinned in useRuntimeState.charBucketWrites).
    expect(value).not.toHaveProperty('deathSaves');
    // HP stays server-side byte-untouched: the clear never resurrects.
    expect(value).not.toHaveProperty('currentHitPoints');

    // The cleared face: badge gone and the Roll area re-arms — with HP still
    // 0 server-side, the character stays unconscious and rollable.
    expect(screen.queryByText(/DEAD/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /roll/i })).toBeInTheDocument();
  });
});