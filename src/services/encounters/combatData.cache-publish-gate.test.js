// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
// Regression: bug-two-tab-quick-spawn-lost-update-audit-divergence (echo-race
// half) — the guarded join/load/+NPC lanes publish their ACKED board to the sync
// cache and React state AFTER the POST acks, but during a two-tab interleave the
// loser's re-applied commit (a HIGHER boardVersion) can be echoed into the winner
// tab while the winner's ack-resume chain is still running. The blind publish
// then rewound the cache/state to the winner's now-stale clone and the tab kept
// rendering its own board forever — no further echo ever arrives. Witnessed live:
// winner tab 19 cards vs server truth 20. setCombatSummaryCacheIfCurrent is the
// version gate: a board older than the cached truth is refused (returns false,
// cache untouched) so callers skip their paired state write too; unversioned
// boards (legacy lanes, mocks) keep the historical publish semantics unchanged.
import { describe, it, expect, afterEach } from 'vitest';
import * as combatData from './combatData.js';

const CAMPAIGN = 'test-campaign';
const board = (boardVersion, name = 'Goblin') => ({
  round: 1,
  creatures: [{ name, type: 'npc' }],
  ...(boardVersion === null ? {} : { boardVersion }),
});

afterEach(() => {
  combatData.setCombatSummaryCache(null, CAMPAIGN);
});

describe('setCombatSummaryCacheIfCurrent — guarded ack-publish version gate', () => {
  it('publishes a board NEWER than the cache and returns true', () => {
    combatData.setCombatSummaryCache(board(2, 'loser echo'), CAMPAIGN);
    // note: cache holds v2; the ACKING writer here holds v3 (it won) — publishes.
    expect(combatData.setCombatSummaryCacheIfCurrent(board(3, 'winner'), CAMPAIGN)).toBe(true);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name).toBe('winner');
  });

  it('REFUSES a board older than the cached truth — returns false, cache untouched', () => {
    combatData.setCombatSummaryCache(board(4, 'Goblin 3'), CAMPAIGN);
    expect(combatData.setCombatSummaryCacheIfCurrent(board(3, 'Goblin 2'), CAMPAIGN)).toBe(false);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name).toBe('Goblin 3');
  });

  it('a byte-current board (own echo already adopted) publishes and returns true (idempotent)', () => {
    combatData.setCombatSummaryCache(board(5, 'Kobold 2'), CAMPAIGN);
    expect(combatData.setCombatSummaryCacheIfCurrent(board(5, 'Kobold 2'), CAMPAIGN)).toBe(true);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name).toBe('Kobold 2');
  });

  it('unversioned boards NEVER block — legacy lanes keep historical semantics', () => {
    combatData.setCombatSummaryCache(board(9, 'versioned'), CAMPAIGN);
    expect(combatData.setCombatSummaryCacheIfCurrent(board(null, 'legacy writer'), CAMPAIGN)).toBe(true);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name).toBe('legacy writer');

    combatData.setCombatSummaryCache(board(null, 'unversioned'), CAMPAIGN);
    expect(combatData.setCombatSummaryCacheIfCurrent(board(1, 'first guarded'), CAMPAIGN)).toBe(true);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name).toBe('first guarded');
  });

  it('an empty cache (fresh campaign, no prior echo) always accepts the publish', () => {
    expect(combatData.setCombatSummaryCacheIfCurrent(board(1, 'Goblin'), CAMPAIGN)).toBe(true);
    expect(combatData.getCombatSummary(CAMPAIGN).creatures[0].name).toBe('Goblin');
  });
});
