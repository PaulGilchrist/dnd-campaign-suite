// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:54:35
// Regression: bug-two-tab-quick-spawn-lost-update-audit-divergence (echo-race
// half) — the guarded join/load/+NPC lanes publish their ACKED board to the sync
// cache and React state AFTER the POST acks, but during a two-tab interleave the
// loser's re-applied commit (a HIGHER boardVersion) can be echoed into the winner
// tab while the winner's ack-resume chain is still running. The blind publish
// then rewound the cache/state to the winner's now-stale clone and the tab kept
// rendering its own board forever — no further echo ever arrives. Witnessed live:
// winner tab 19 cards vs server truth 20. setCombatSummaryCacheIfCurrent is the
// version gate: a board older than the cached truth is refused (returns false,
// cache untouched) so callers skip their paired state write too; boards or caches
// WITHOUT a finite boardVersion (legacy lanes, mocks, fresh campaigns) keep the
// historical publish semantics unchanged.
//
// Cite split (do not duplicate): the gate's OWN logic is pinned ONLY here —
// every consumer test (encounterToInitiative.join-race, createCreatureHandlers.
// quick-spawn / .npc-spawn-race, …) MOCKS this function and pins the caller-side
// wiring (call counts/args, paired state-write gating on false) instead.
import { describe, it, expect, afterEach } from 'vitest';
import * as combatData from './combatData.js';

const CAMPAIGN = 'test-campaign';
// Unversioned boards OMIT boardVersion entirely — Number(null) === 0 is FINITE
// and could block; absence (not null) is the legacy/mocked shape.
const board = (boardVersion, name = 'Goblin') => ({
  round: 1,
  creatures: [{ name, type: 'npc' }],
  ...(boardVersion === null ? {} : { boardVersion }),
});

afterEach(() => {
  combatData.setCombatSummaryCache(null, CAMPAIGN);
});

describe('setCombatSummaryCacheIfCurrent — guarded ack-publish version gate', () => {
  // The finite-vs-finite comparison matrix: only a STRICTLY older board is
  // refused; newer and byte-current boards publish (the idempotent own-echo row).
  it.each([
    ['publishes a board NEWER than the cached truth', 2, 'loser echo', 3, 'winner', true],
    ['a byte-current board (own echo already adopted) publishes — idempotent', 5, 'Kobold 2', 5, 'Kobold 2', true],
    ['REFUSES a board older than the cached truth — returns false, cache untouched', 4, 'Goblin 3', 3, 'Goblin 2', false],
  ])('%s', (_label, cacheVersion, cacheName, incomingVersion, incomingName, expectPublished) => {
    combatData.setCombatSummaryCache(board(cacheVersion, cacheName), CAMPAIGN);
    expect(combatData.setCombatSummaryCacheIfCurrent(board(incomingVersion, incomingName), CAMPAIGN))
      .toBe(expectPublished);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name)
      .toBe(expectPublished ? incomingName : cacheName);
  });

  it('never blocks when either side lacks a finite boardVersion — legacy lanes keep historical semantics', () => {
    // Unversioned INCOMING against a versioned cache: the blind-publish path a
    // legacy writer takes must never be gated by a versioned cache.
    combatData.setCombatSummaryCache(board(9, 'versioned'), CAMPAIGN);
    expect(combatData.setCombatSummaryCacheIfCurrent(board(null, 'legacy writer'), CAMPAIGN)).toBe(true);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name).toBe('legacy writer');

    // Mirror side: versioned incoming against an UNVERSIONED cache. Same
    // NaN-version branch as a FRESH campaign (Map miss → undefined.boardVersion
    // → NaN), so the empty-cache publish is covered by this row, not a separate
    // test — the branch is identical.
    combatData.setCombatSummaryCache(board(null, 'unversioned'), CAMPAIGN);
    expect(combatData.setCombatSummaryCacheIfCurrent(board(1, 'first guarded'), CAMPAIGN)).toBe(true);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name).toBe('first guarded');
  });
});
