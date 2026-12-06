// @maintained-by-ai 2026-11-11
/* Lane: encounter-load signal (backlog 2026-11-11 KW) — single-shot pending
 * request + synchronous window event, the two seams the builder consumes.
 * Backlog 2026-12-05 (run AT): the request carries the deep-linked wave name
 * so the builder can pre-highlight the matching row; a nameless request still
 * opens the modal with no highlight. */
import { describe, it, expect, vi } from 'vitest';
import {
  requestEncounterLoad,
  consumePendingEncounterLoad,
  subscribeToEncounterLoad,
} from './encounterLoadSignal.js';

describe('encounterLoadSignal', () => {
  it('a request is pending until consumed exactly once', () => {
    expect(consumePendingEncounterLoad()).toBeNull();
    requestEncounterLoad();
    expect(consumePendingEncounterLoad()).toEqual({ targetName: null });
    expect(consumePendingEncounterLoad()).toBeNull();
  });

  it('a named request carries the target wave name (single-shot)', () => {
    requestEncounterLoad('Dungeon Wave 1');
    expect(consumePendingEncounterLoad()).toEqual({ targetName: 'Dungeon Wave 1' });
    expect(consumePendingEncounterLoad()).toBeNull();
  });

  it('blank/non-string targets degrade to the nameless (no-highlight) face', () => {
    requestEncounterLoad('   ');
    expect(consumePendingEncounterLoad()).toEqual({ targetName: null });
    requestEncounterLoad(undefined);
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
