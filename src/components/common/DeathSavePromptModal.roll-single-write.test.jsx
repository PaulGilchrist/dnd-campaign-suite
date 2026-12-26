// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Wire-shape lock for the DeathSavePromptModal ROLL lane, run against the REAL
// useRuntimeState store + REAL savePromptService behind a fetch spy. Lane
// split — the modal's component-level faces (outcome display, dispatched-event
// payload, service calls, queue management) live in DeathSavePromptModal.test.jsx
// and the cas-loss/cross-tab siblings; the result-POST and prompt-DELETE
// transport rows in the savePromptService tests; the store-level changed-slice
// / self-skip law in hooks/runtime/useRuntimeState.charBucketWrites.test.js;
// the sheet component's twin roll lane in
// char-summary/DeathSavingThrows.roll-single-write.test.jsx; the CharHitPoints
// listener's hpWritten skip logic in CharHitPoints.death-save-chip.test.jsx.
// This file owns the modal roll lane's WIRE face only.
//
// Regression (fix-run 2026-11-19, bug-death-save-prompt-modal-roll-lane-
// sequential-bucket-posts): handleRoll used to fire up to FOUR sequential
// setRuntimeValue calls (both tracks, isDead when fatal, currentHitPoints on a
// NAT 20 AFTER the prompt clear), each POSTing a whole-bucket snapshot.
// HTTP/1.1 socket fan-out gives same-origin POSTs no arrival-order guarantee,
// so a stale intermediate — isDead:0 beside third-failure tracks, or restored
// HP wearing pre-roll tracks — could land LAST and leave the server bucket
// divergent via the SSE echo (both shapes live-witnessed on the wire pre-fix).
// The NAT 20 leg additionally had a SECOND HP producer: the death-save-result
// window listeners in CharHitPoints.jsx and Initiative.jsx each POSTing their
// own independently-ordered snapshot. The fix mirrors the sheet lane: ONE
// setRuntimeBatch per roll (modal = sole char-bucket writer) and an hpWritten
// flag on the event detail so the listeners skip their own currentHitPoints
// POST. Lane amended 2026-12-06 by the two-tab field-merge fix
// (bug-two-tab-char-bucket-post-reverts-acked-field-edit): the merged batch
// rides the scoped PATCH lane as a changed-field slice — still ONE request per
// roll, unchanged mirror siblings never re-shipped.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import DeathSavePromptModal from './DeathSavePromptModal.jsx';
import CharHitPoints from '../char-sheet/char-summary/CharHitPoints.jsx';
import * as deathSaveRules from '../../services/combat/conditions/deathSaveRules.js';
import {
  getStore,
  setRuntimeObject,
  clearRuntimeState,
} from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/ui/gmHost.js', () => ({ isGmHost: vi.fn(() => false) }));

// Rules boundary — outcomes are forced so each leg is deterministic. The
// real DeathSavingThrows (mounted inside CharHitPoints while HP <= 0) also
// consults the track predicates, same mock shape as the sheet-lane pin.
vi.mock('../../services/combat/conditions/deathSaveRules.js', () => ({
  rollDeathSave: vi.fn(),
  rollDeathSaveWithAdvantage: vi.fn(),
  isStable: vi.fn(() => false),
  isDead: vi.fn(() => false),
}));

// Log lane captured, not fetched (row-shape pins live in
// DeathSavePromptModal.finality-rows.test.jsx).
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// DeathSavingThrows imports (mounted inside CharHitPoints while HP <= 0) —
// isolated exactly like the sheet-lane wire pin.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  hasSaveModifier: vi.fn(() => false),
}));
vi.mock('../../services/combat/conditions/targetEffectDefinitions.js', () => ({
  getActiveTargetEffect: vi.fn(() => null),
}));

// Capture the modal's SSE handler so tests arm prompts exactly as the real
// Subscriber delivers them (sibling-modal-test seam).
let emitEvent = null;
vi.mock('./Subscriber.jsx', () => ({
  default: function MockSubscriber({ handleEvent }) {
    emitEvent = handleEvent;
    return null;
  },
}));

// The REAL runtime store + REAL savePromptService ride the fetch spy below.

const CAMPAIGN = 'test-campaign';
const TARGET = 'DoomedFighter';
const BUCKET_URL = `/api/campaigns/${CAMPAIGN}/${TARGET}`;
const PROMPT_KEY = `deathSavePrompt-${TARGET}`;
const RESULT_KEY = `deathSaveResult-${TARGET}`;
const PROMPT_ID = 'prompt-single-write';
const EMPTY_TRACK = [false, false, false];

let fetchCalls;
let dispatchedResults;
const collectResults = (e) => dispatchedResults.push(e.detail);

function charBucketPosts() {
  // Method-blind on purpose (mirrors the sheet-lane census): a whole-mirror
  // POST riding alongside the scoped PATCH IS the divergent-snapshot shape the
  // single-write law exists to kill, so it must fail the count too. Since the
  // two-tab field-merge fix the legitimate commit is a scoped PATCH carrying
  // only the changed slice — no stale sibling can ride along and stomp.
  return fetchCalls.filter((c) => c.url === BUCKET_URL);
}

function setupEventSource() {
  const MockEventSource = vi.fn();
  MockEventSource.prototype.close = vi.fn();
  Object.defineProperty(globalThis, 'EventSource', {
    value: MockEventSource,
    writable: true,
    configurable: true,
  });
}

// Memory-only materialization (skipSync) of what the live SSE/seed lanes put
// in the mirrors — keeps the wire census to the roll's own traffic.
function seedBucket(fields) {
  setRuntimeObject(TARGET, fields, CAMPAIGN, true);
}

async function openPrompt() {
  render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
  act(() => {
    emitEvent({
      key: `change-${CAMPAIGN}-${PROMPT_KEY}`,
      data: { promptId: PROMPT_ID, targetName: TARGET },
    });
  });
  // Mirror of the armed key — clearDeathSavePrompt's mirror gate.
  setRuntimeObject(PROMPT_KEY, { promptId: PROMPT_ID, targetName: TARGET }, CAMPAIGN, true);
  await screen.findByText(/must make a/i);
}

function clickRoll() {
  fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
}

const okResponse = { ok: true, status: 200, json: () => Promise.resolve({}) };

beforeEach(() => {
  vi.clearAllMocks();
  setupEventSource();
  fetchCalls = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    fetchCalls.push({ url: String(url), method: init?.method, body: init?.body });
    return okResponse;
  });
  dispatchedResults = [];
  window.addEventListener('death-save-result', collectResults);
});

afterEach(() => {
  window.removeEventListener('death-save-result', collectResults);
  getStore('campaign').delete(PROMPT_KEY);
  getStore('campaign').delete(RESULT_KEY);
  clearRuntimeState(TARGET);
  clearRuntimeState(PROMPT_KEY);
  clearRuntimeState(RESULT_KEY);
  globalThis.fetch.mockRestore();
  delete globalThis.EventSource;
});

describe('DeathSavePromptModal roll lane — one merged batch per roll', () => {
  // Non-restore legs: the whole outcome must ride ONE PATCH — pre-fix the
  // fatal leg shipped TWO snapshots (failures-first with isDead still 0, then
  // isDead:1) — reordered, a 3/3-failure corpse stayed alive on the server.
  it.each([
    {
      label: 'a fatal roll',
      seed: { currentHitPoints: 0, deathSaves: EMPTY_TRACK, deathFailures: [true, true, false], isDead: 0 },
      roll: {
        roll: 5, result: 'dead', isNat20: false, isNat1: false,
        newSaves: EMPTY_TRACK, newFailures: [true, true, true], restoredToHp: null,
      },
      face: 'DEAD',
      // Exact changed slice: isDead + the mutated failure track. The unchanged
      // save track self-skips; death never heals, so HP never enters the body.
      slice: { isDead: 1, deathFailures: [true, true, true] },
    },
    {
      label: 'a non-terminal roll',
      seed: { currentHitPoints: 0, deathSaves: EMPTY_TRACK, deathFailures: [true, false, false], isDead: 0 },
      roll: {
        roll: 14, result: 'success', isNat20: false, isNat1: false,
        newSaves: [true, false, false], newFailures: [true, false, false], restoredToHp: null,
      },
      face: 'DEATH SAVE SUCCESS',
      // Literally "mutated tracks only": the unchanged failure track, isDead
      // and HP never enter the slice.
      slice: { deathSaves: [true, false, false] },
    },
  ])('$label lands exactly ONE char-bucket PATCH carrying the whole outcome slice', async ({ seed, roll, face, slice }) => {
    seedBucket(seed);
    deathSaveRules.rollDeathSave.mockReturnValue(roll);
    await openPrompt();
    clickRoll();
    await screen.findByText(face);

    // THE pin: one request to the char bucket, scoped PATCH, one body carrying
    // EVERY mutated field and NOTHING else (exact match — unchanged mirror
    // siblings are absent, so no stale byte can ride along and revert).
    const rollPosts = charBucketPosts();
    expect(rollPosts).toHaveLength(1);
    expect(rollPosts[0].method).toBe('PATCH');
    expect(JSON.parse(rollPosts[0].body).value).toEqual(slice);

    // Exactly ONE result event, and a NON-restoring roll's detail carries NO
    // hpWritten stamp (byte-identical to the pre-fix payload) so other
    // consumers stay blind to the merge-lane change.
    expect(dispatchedResults).toHaveLength(1);
    expect(dispatchedResults[0]).not.toHaveProperty('hpWritten');
  });

  it('a NAT 20 lands HP + both reset tracks in ONE PATCH while the live CharHitPoints listener skips its own HP write', async () => {
    seedBucket({ currentHitPoints: 0, deathSaves: [true, false, false], deathFailures: [true, false, false], isDead: 0 });
    deathSaveRules.rollDeathSave.mockReturnValue({
      roll: 20, result: 'nat20', isNat20: true, isNat1: false,
      newSaves: EMPTY_TRACK, newFailures: EMPTY_TRACK, restoredToHp: 1,
    });

    // CharHitPoints mounts its death-save-result listener next to the modal —
    // pre-fix that listener fired its OWN whole-bucket POST (restored HP
    // beside the pre-roll tracks) on top of the modal's separate HP write.
    render(
      <CharHitPoints playerStats={{ name: TARGET, hitPoints: 112 }} campaignName={CAMPAIGN} />
    );
    await openPrompt();
    clickRoll();
    await screen.findByText('NATURAL 20 — STABILIZED!');

    // HP written EXACTLY ONCE — the modal's merged batch is the sole writer
    // (listener skipped via the hpWritten declaration), and isDead stays an
    // unchanged server-side byte, absent from the slice.
    const rollPosts = charBucketPosts();
    expect(rollPosts).toHaveLength(1);
    expect(rollPosts[0].method).toBe('PATCH');
    expect(JSON.parse(rollPosts[0].body).value).toEqual({
      currentHitPoints: 1,
      deathSaves: EMPTY_TRACK,
      deathFailures: EMPTY_TRACK,
    });

    // The event still carries the restore fields for every other consumer,
    // and declares hpWritten so the listeners stay out of the char bucket.
    expect(dispatchedResults).toHaveLength(1);
    expect(dispatchedResults[0]).toMatchObject({
      targetName: TARGET, roll: 20, isNat20: true, restoredToHp: 1, hpWritten: true,
    });

    // E2E listener seam: the REAL event the modal dispatched still paints the
    // chip in the mounted listener (a dead listener would pass the write
    // census — this proves the listener ran and honored the event).
    expect(document.querySelector('.death-saves-result')).toHaveTextContent('(20)');
  });
});
