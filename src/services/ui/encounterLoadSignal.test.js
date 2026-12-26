// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/* Lane: encounter-load signal (backlog 2026-11-11 KW) — single-shot pending
 * request + synchronous window event, the two seams the builder consumes.
 * Backlog 2026-12-05 (run AT): the request carries the deep-linked wave name
 * so the builder can pre-highlight the matching row; a nameless request still
 * opens the modal with no highlight. Consumer-side behavior (auto-open,
 * builder-level single-shot, highlight DOM) is covered by
 * EncounterBuilder.auto-open-load.test.jsx — this file owns the bus units. */
import { describe, it, expect, vi } from 'vitest';
import {
  requestEncounterLoad,
  consumePendingEncounterLoad,
  subscribeToEncounterLoad,
} from './encounterLoadSignal.js';

describe('encounterLoadSignal', () => {
  it('a request is pending until consumed exactly once, carrying its wave name', () => {
    expect(consumePendingEncounterLoad()).toBeNull();
    requestEncounterLoad('Dungeon Wave 1');
    expect(consumePendingEncounterLoad()).toEqual({ targetName: 'Dungeon Wave 1' });
    expect(consumePendingEncounterLoad()).toBeNull();
  });

  it('nameless and blank targets degrade to the no-highlight face', () => {
    requestEncounterLoad();
    expect(consumePendingEncounterLoad()).toEqual({ targetName: null });
    requestEncounterLoad('   ');
    expect(consumePendingEncounterLoad()).toEqual({ targetName: null });
  });

  it('subscribers fire synchronously and unsubscribe cleanly', () => {
    const handler = vi.fn();
    const unsubscribe = subscribeToEncounterLoad(handler);
    requestEncounterLoad();
    expect(handler).toHaveBeenCalledTimes(1);
    unsubscribe();
    requestEncounterLoad();
    expect(handler).toHaveBeenCalledTimes(1);
    consumePendingEncounterLoad(); // drain the request the last click armed
  });
});
