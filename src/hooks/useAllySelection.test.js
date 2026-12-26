// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Behavior contract tests for the ally-selection helpers (useAllySelection.js),
// exercised against the REAL runtime store (server-first pattern) with only the
// network boundary (fetch) stubbed: get/set round trips through the
// `selectedAllies` key, the self-target default, and the persist-to-server
// delegation. Deterministic — no timers, no DOM, no mocking of the helpers.
//
// Scope split: the runtime store's own transport contract (URL/method/body wire
// shape, encoding, missing-campaign diagnostics, per-key store isolation) is
// pinned by runtime/useRuntimeState.core.test.js — the persistence test here
// only asserts that the helper forwards ITS arguments into that lane.
// AllySelectionModal.test.jsx tests the modal UI (props in, callbacks out — it
// never touches the store); consumer suites (savePromptUtils, handlers, auras)
// vi.mock() the helpers for their own isolation and never verify their real
// behavior, so this file is the only direct coverage of the helper behaviour
// every production consumer relies on.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getAllyList, setAllyList, hasExplicitAllyList } from './useAllySelection.js';
import {
  clearRuntimeState,
  getAllStoreKeys,
  getRuntimeValue,
  getStore,
} from './runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';

let fetchMock;

beforeEach(() => {
  for (const key of getAllStoreKeys()) clearRuntimeState(key);
  fetchMock = vi.fn(() => Promise.resolve());
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('selection state', () => {
  it('reads back exactly the allies that were saved and marks them explicit', () => {
    setAllyList('Hero', ['Mia', 'Bran'], CAMPAIGN);

    expect(getAllyList('Hero')).toEqual(['Mia', 'Bran']);
    // Any saved non-empty array is explicit — including the self-only DEFECTION
    // shape the tracker ally editor confirms (the [self] fallback cannot express
    // "trusts no one"); both take the same branch, one probe suffices.
    expect(hasExplicitAllyList('Hero')).toBe(true);
  });

  it('falls back to the creature itself after the selection is cleared', () => {
    setAllyList('Hero', ['Mia'], CAMPAIGN);
    setAllyList('Hero', [], CAMPAIGN);

    // A cleared selection reverts BOTH reads: the [self] fallback and a
    // stored [] is not an explicit list, so override lanes re-arm their
    // type-based defaults.
    expect(getAllyList('Hero')).toEqual(['Hero']);
    expect(hasExplicitAllyList('Hero')).toBe(false);
  });

  it('falls back to the creature itself when nothing has ever been saved', () => {
    expect(getAllyList('Goblin')).toEqual(['Goblin']);
    // Pristine is never explicit — override lanes keep type-based defaults.
    expect(hasExplicitAllyList('Goblin')).toBe(false);
  });

  it('treats stored values that are not a usable array as no selection', () => {
    // Seed the store directly: setAllyList would never write junk like this
    // (server-hydrated state could), and the store's value-equality guard
    // could skip some equal-value writes. The null / empty-array shapes are
    // deliberately not repeated here — they are covered by the never-saved
    // default and the cleared-selection test above.
    const unusable = ['', 'not-an-array', 0, {}, false];
    for (const stored of unusable) {
      const name = `Creature_${typeof stored}_${String(stored)}`;
      getStore(name).set('selectedAllies', stored);

      // Junk never overrides the default AND never counts as explicit —
      // the hasExplicitAllyList non-array branch shares this read.
      expect(getAllyList(name)).toEqual([name]);
      expect(hasExplicitAllyList(name)).toBe(false);
    }
  });
});

describe('selectedAllies key contract', () => {
  it('exposes selections under the key direct store readers use', () => {
    // auraOfLifeHandler.js reads getRuntimeValue(name, 'selectedAllies') and
    // MonsterCardModal.jsx reads/writes the same key directly, bypassing the
    // helpers — the key name is a public contract between these modules.
    setAllyList('Cleric', ['Mia'], CAMPAIGN);

    expect(getRuntimeValue('Cleric', 'selectedAllies')).toEqual(['Mia']);
  });
});

describe('server persistence', () => {
  it('forwards creature + campaign scope and the selection into the persist lane', () => {
    setAllyList('Hero', ['Mia', 'Bran'], CAMPAIGN);

    // The wire shape (URL/method/body envelope) is the store's transport
    // contract, pinned by runtime/useRuntimeState.core.test.js. What only this
    // suite can see: the helper hands its OWN arguments to that lane — campaign
    // and creature in the URL, the selection under the selectedAllies key.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toContain(encodeURIComponent(CAMPAIGN));
    expect(url).toContain(encodeURIComponent('Hero'));
    expect(JSON.parse(opts.body).value.selectedAllies).toEqual(['Mia', 'Bran']);
  });
});
