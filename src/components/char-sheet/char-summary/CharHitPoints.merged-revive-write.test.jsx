// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Network-shape lock for the merged sheet-revive write (backlog 2026-11-14 MM):
// a value>0 HP commit used to fire FOUR full-bucket POSTs per action
// (currentHitPoints, deathSaves, deathFailures, isDead — one SSE echo each).
// This test rides the REAL useRuntimeState/store + savePromptService modules
// against a capture-only fetch so the request census is the assertion, not a
// mock-call census: exactly ONE PATCH /<Char> carrying only the CHANGED keys
// (the two-tab field-merge slice, lane amended 2026-12-06), plus the unchanged
// mirror-gated deathSavePrompt DELETE lane.
// Lane split: the component-side commit faces (which keys enter the batch,
// hp_change ledger bytes, empty-edit cancel) are pinned in CharHitPoints.test.jsx;
// the store-level slice/self-skip law in useRuntimeState.charBucketWrites.test.js;
// the prompt mirror gate + eviction in savePromptService.death-save-evict-mirror.test.js.
// This file owns the component → real store → real savePromptService → wire face.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import CharHitPoints from './CharHitPoints.jsx';
import {
  clearRuntimeState,
  getStore,
  setRuntimeObject,
} from '../../../hooks/runtime/useRuntimeState.js';

// logService and the unconscious-pane child are separate lanes; mock them so
// every fetch this test counts belongs to the char-bucket / prompt surface.
vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('./DeathSavingThrows.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div>Death Saving Throws for {playerStats.name}</div>
  )),
}));

import { addEntry } from '../../../services/ui/logService.js';

const NAME = 'TestCharacter';
const CAMPAIGN = 'test-campaign';
const CHAR_URL = `/api/campaigns/${CAMPAIGN}/${NAME}`;
const PROMPT_KEY = `deathSavePrompt-${NAME}`;
const PROMPT_URL = `/api/campaigns/${CAMPAIGN}/${PROMPT_KEY}`;

let requests;

function mockFetch() {
  requests = [];
  vi.stubGlobal('fetch', vi.fn((url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body ? JSON.parse(options.body) : null,
    });
    return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
  }));
}

// Seeded directly into the runtime store via setRuntimeObject WITHOUT a
// campaignName — memory-only, zero fetches (the pre-commit mount state).
function seedCharStore(seed) {
  setRuntimeObject(NAME, seed);
}

function renderSheet() {
  // max set high enough (50) that every commit value below (25, 12, 0, 50)
  // is IN-RANGE: this file is a network-shape lock for the merged revive
  // PATCH, not an over-max test. The sheet clamp (backlog 2026-12-06 BG)
  // would otherwise rewrite an over-max commit to max, which is not the
  // one-PATCH census behaviour pinned here — over-max clamp behaviour is
  // owned by CharHitPoints.over-max-clamp.test.jsx.
  return render(
    <CharHitPoints playerStats={{ name: NAME, hitPoints: 50 }} campaignName={CAMPAIGN} />
  );
}

// Real user path: open the HiddenInput editor, type, blur-commit.
// Requests recorded BEFORE this point are dropped so only the commit's
// own network traffic is counted.
function commitHp(newValue) {
  fireEvent.click(screen.getByText(/Hit Points:/).parentElement);
  const input = screen.getByRole('spinbutton');
  fireEvent.change(input, { target: { value: String(newValue) } });
  requests.length = 0;
  fireEvent.blur(input);
}

const charPatches = () =>
  // Lane amended 2026-12-06 (two-tab field-merge fix): a char-bucket commit
  // ships ONE scoped PATCH with just the changed keys — unchanged mirror
  // siblings (tempHp, clean death tracks) are never re-shipped, so they can
  // never revert a fresher server byte. "Survives untouched" now means
  // "absent from the slice"; the server merge keeps it.
  requests.filter((r) => r.method === 'PATCH' && r.url === CHAR_URL);
const promptRequests = () =>
  requests.filter((r) => r.url === PROMPT_URL);

describe('CharHitPoints — merged revive write (one PATCH per commit)', () => {
  beforeEach(() => {
    mockFetch();
    addEntry.mockClear();
    clearRuntimeState(NAME);
    clearRuntimeState('campaign');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('revive (0→25 with armed death buckets) PATCHes the char bucket exactly once with all four changed keys', () => {
    seedCharStore({
      currentHitPoints: 0,
      deathSaves: [true, true, false],
      deathFailures: [true, false, false],
      isDead: 1,
      tempHp: 3, // unchanged sibling: absent from the slice AND alive in the mirror
    });
    renderSheet();
    commitHp(25);

    const patches = charPatches();
    expect(patches).toHaveLength(1);
    expect(patches[0].body.value).toEqual({
      currentHitPoints: 25,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
    });

    // One PATCH → the ONLY requests this commit makes are the single
    // char-bucket PATCH (no prompt mirror ⇒ zero deathSavePrompt traffic,
    // the 3a99fd08a evict law).
    expect(requests).toHaveLength(1);

    // Audit row unchanged (AC5 unit face): exactly one hp_change, sheet stamp.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'hp_change',
      targetName: NAME,
      sourceName: 'sheet editor',
      delta: 25,
      currentHp: 25,
      maxHp: 50,
      isHealing: true,
    }));

    // Store updated immediately (UI reflects the merge without a reload),
    // and the untouched sibling survives the merge lane in the mirror too.
    expect(screen.getByText(/Hit Points:/).parentElement).toHaveTextContent('25/50');
    expect(screen.getByText(/Temp HP:/)).toHaveTextContent('Temp HP: 3');
  });

  it('revive with an armed prompt mirror still DELETEs the prompt key (still one char PATCH)', () => {
    seedCharStore({
      currentHitPoints: 0,
      deathSaves: [true, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
    });
    // Arm the mirror the way the campaign-select seed lane does.
    getStore('campaign').set(PROMPT_KEY, { targetName: NAME });
    renderSheet();
    commitHp(12);

    // Only the CHANGED keys ride the slice: the already-clean failure track
    // and isDead:0 are unchanged — self-skipped, absent, untouched
    // server-side (two-tab field-merge law).
    const patches = charPatches();
    expect(patches).toHaveLength(1);
    expect(patches[0].body.value).toEqual({
      currentHitPoints: 12,
      deathSaves: [false, false, false],
    });

    // The armed mirror still evicts: exactly one DELETE on the exact key.
    const promptReqs = promptRequests();
    expect(promptReqs).toHaveLength(1);
    expect(promptReqs[0].method).toBe('DELETE');
    expect(promptReqs[0].url).toBe(PROMPT_URL);

    // Full census for the commit: char PATCH + prompt DELETE, nothing else.
    expect(requests).toHaveLength(2);
  });

  it.each([
    // [label, seed, commitTo] — the two non-revive faces that must still be
    // a single HP-only PATCH. The down face seeds NO death tracks, so a stray
    // death-bucket write could not hide behind the self-skip; the clean-track
    // heal seeds them already-clean, proving the store's valuesEqual trim
    // drops the component's unchanged reset keys from the slice.
    ['the down face (>0→0) writes no death-bucket keys', { currentHitPoints: 30 }, 0],
    ['the clean-track heal (30→50) self-skips the unchanged death keys', {
      currentHitPoints: 30,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
    }, 50],
  ])('non-revive commit — %s — ships exactly one PATCH with an HP-only slice and zero prompt traffic',
    (_label, seed, newValue) => {
      seedCharStore(seed);
      renderSheet();
      commitHp(newValue);

      // HP is the only changed field on the wire — one request, one PATCH.
      const patches = charPatches();
      expect(patches).toHaveLength(1);
      expect(patches[0].body.value).toEqual({ currentHitPoints: newValue });
      expect(requests).toHaveLength(1);
      expect(promptRequests()).toHaveLength(0);
    });
});
