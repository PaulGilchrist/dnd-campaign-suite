// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Wire-shape lock for the ROLL lane, run against the REAL useRuntimeState
// store behind a fetch spy. Lane split — the component-level faces (batch
// keys per outcome, track rendering, onRollResult, clearDeathSavePrompt, the
// log rows) are pinned with a stand-in store in DeathSavingThrows.test.jsx;
// the store-level slice / self-skip law (a batch ships ONLY its changed
// keys) in useRuntimeState.charBucketWrites.test.js; the clear lane's wire
// face in DeathSavingThrows.clear-single-write.test.jsx. This file owns the
// roll lane's wire face only.
//
// Regression (fix-run 2026-11-19, same family as the resolved
// bug-clear-latch-eviction-resurrects-stamps): rollDeathSave used to fire
// up to FOUR sequential setRuntimeValue calls (currentHitPoints on a NAT 20,
// isDead on the fatal roll, then both tracks), each POSTing a whole-bucket
// snapshot. HTTP/1.1 socket fan-out gives same-origin POSTs no arrival-order
// guarantee, so a stale intermediate — e.g. `isDead:1` still paired with a
// 2/3 failures track, or restored HP with pre-roll tracks — could land LAST
// and leave the server bucket divergent via the SSE echo (live-witnessed on
// the wire pre-fix: the fatal roll shipped an intermediate body carrying
// exactly that stale pairing). Since the 2026-12-06 two-tab field-merge fix
// the merged batch rides the scoped PATCH lane as a changed-field slice —
// still exactly one request per roll, and unchanged mirror siblings never
// re-ship (nothing stale can ride along and revert a fresher server byte).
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

// Mocked so every fetch this test counts belongs to the roll lane itself.
vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

// The real runtime-store module — this test pins the WIRE shape, so no fake.
import { setRuntimeValue, clearRuntimeState } from '../../../hooks/runtime/useRuntimeState.js';
import DeathSavingThrows from './DeathSavingThrows.jsx';
import * as deathSaveRules from '../../../services/combat/conditions/deathSaveRules.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const CHARACTER = 'DoomedCleric';
const EMPTY_TRACK = [false, false, false];
const BUCKET_URL = `/api/campaigns/${CAMPAIGN}/${CHARACTER}`;

let fetchCalls;

function bucketRequests() {
  // Method-blind on purpose (mirrors the clear lane's census): a whole-mirror
  // POST riding alongside the scoped PATCH IS the divergent-snapshot shape
  // the single-write law exists to kill, so it must fail the count too.
  return fetchCalls.filter((c) => c.url === BUCKET_URL);
}

function loggedEntries() {
  return vi.mocked(addEntry).mock.calls.map(([, entry]) => entry);
}

function renderSheet() {
  render(
    <DeathSavingThrows
      playerStats={{ name: CHARACTER }}
      campaignName={CAMPAIGN}
      isLocalhost
      onRollResult={vi.fn()}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchCalls = [];
  vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
    fetchCalls.push({ url, method: opts?.method, body: opts?.body });
    return { ok: true, json: async () => ({}) };
  }));
  clearRuntimeState(CHARACTER);
  deathSaveRules.isStable.mockReturnValue(false);
  deathSaveRules.isDead.mockReturnValue(false);
});

describe('DeathSavingThrows — roll lane is one scoped write per outcome (no bucket divergence)', () => {
  it.each([
    {
      label: 'fatal roll (third failure) lands isDead + the failure track',
      seed: { currentHitPoints: 0, deathSaves: EMPTY_TRACK, deathFailures: [true, true, false] },
      roll: {
        roll: 5, result: 'dead', isNat20: false, isNat1: false,
        newSaves: EMPTY_TRACK, newFailures: [true, true, true], restoredToHp: null,
      },
      // Exact changed slice: a fatal roll never restores HP (RAW), and the
      // unchanged save track self-skips — the pre-fix lane shipped an
      // intermediate pairing `isDead:1` with the stale 2/3 failures track;
      // reordered, the server kept DEAD beside wrong tracks.
      slice: { isDead: 1, deathFailures: [true, true, true] },
      // Log rows keep their order/shape: roll row, then the dead summary row
      // — exactly one roll and one finality row per click (no double-fire).
      logRows: [
        expect.objectContaining({
          type: 'death_save', characterName: CHARACTER, roll: 5, success: false,
          totalSuccesses: 0, totalFailures: 3,
        }),
        expect.objectContaining({
          type: 'death_save', characterName: CHARACTER, result: 'dead',
          totalSuccesses: 0, totalFailures: 3,
        }),
      ],
    },
    {
      label: 'NAT 20 restore lands currentHitPoints + the cleared failure track',
      seed: { currentHitPoints: 0, deathSaves: EMPTY_TRACK, deathFailures: [false, false, true] },
      roll: {
        roll: 20, result: 'nat20', isNat20: true, isNat1: false,
        newSaves: EMPTY_TRACK, newFailures: EMPTY_TRACK, restoredToHp: 1,
      },
      // One body carries the restore AND the cleared track — no intermediate
      // can leave a standing creature still wearing pre-roll failures. The
      // save track was already empty, so it self-skips.
      slice: { currentHitPoints: 1, deathFailures: EMPTY_TRACK },
    },
  ])('$label in exactly ONE scoped bucket PATCH', (tc) => {
    // Replay the traffic that arms the outcome — each legitimate write rides
    // its own request; the census below then counts only the roll click.
    Object.entries(tc.seed).forEach(([key, value]) => {
      setRuntimeValue(CHARACTER, key, value, CAMPAIGN);
    });
    fetchCalls = [];

    deathSaveRules.rollDeathSave.mockReturnValue(tc.roll);
    renderSheet();
    fireEvent.click(screen.getByRole('button', { name: /roll/i }));

    // THE pin: exactly ONE request to the bucket and it is the scoped PATCH —
    // one body ⇒ nothing to interleave.
    const bucketReqs = bucketRequests();
    expect(bucketReqs).toHaveLength(1);
    expect(bucketReqs[0].method).toBe('PATCH');

    // One body carries EVERY mutated field and NOTHING else (exact match:
    // unchanged fields are absent from the slice, HP/isDead appear only when
    // the outcome says so).
    const value = JSON.parse(bucketReqs[0].body).value;
    expect(value).toEqual(tc.slice);

    if (tc.logRows) {
      const rows = loggedEntries().filter((entry) => entry.type === 'death_save');
      expect(rows).toEqual(tc.logRows);
    }
  });
});