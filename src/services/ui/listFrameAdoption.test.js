// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Unit contract for the `<kind>-list` frame merge (improve 2026-12-07
// drafts-approve-payload-adoption) — the ONE adoption path every mounted
// planner view and the Drafts panel runs. Producer-bug frames (missing
// payload) log and leave state untouched: no fetch fallback exists.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { applyListFrame, applyDraftListFrame } from './listFrameAdoption.js';

const byName = { idOf: r => r.name };
const byId = { idOf: r => r.id };

describe('applyListFrame', () => {
  afterEach(() => vi.restoreAllMocks());

  it('upsert merges row mutations: created appends, updated replaces in place, renamed adopts at the old position, self-echo reuses the array', () => {
    const rows = [{ name: 'a' }, { name: 'b' }];
    // created: new row lands at the end
    expect(applyListFrame(rows, { action: 'created', id: 'c', row: { name: 'c' } }, byName))
      .toEqual([{ name: 'a' }, { name: 'b' }, { name: 'c' }]);
    // updated: in-place replace keeps order and never duplicates
    expect(applyListFrame(rows, { action: 'updated', id: 'a', row: { name: 'a', size: 'city' } }, byName))
      .toEqual([{ name: 'a', size: 'city' }, { name: 'b' }]);
    // renamed: the OLD identity is replaced by the incoming row
    expect(applyListFrame(rows, { action: 'renamed', id: 'a', row: { name: 'z' } }, byName))
      .toEqual([{ name: 'z' }, { name: 'b' }]);
    // self-echoed frame (same row reference) returns the SAME array — no pointless re-render
    const row = { name: 'a' };
    const echoed = [row];
    expect(applyListFrame(echoed, { action: 'updated', id: 'a', row }, byName)).toBe(echoed);
  });

  it('deleted retires by id', () => {
    const rows = [{ name: 'a' }, { name: 'b' }];
    expect(applyListFrame(rows, { action: 'deleted', id: 'a' }, byName)).toEqual([{ name: 'b' }]);
  });

  it('replaced adopts the whole rows payload', () => {
    expect(applyListFrame([{ name: 'a' }], { action: 'replaced', rows: [{ id: 'x' }, { id: 'y' }] }, byId))
      .toEqual([{ id: 'x' }, { id: 'y' }]);
  });

  it('row-set-neutral actions pass through untouched', () => {
    const rows = [{ name: 'a' }];
    expect(applyListFrame(rows, { action: 'activated', activeMap: 'a', map: 'a' }, byName)).toBe(rows);
  });

  it('payload-less mutation frames log once and leave the list untouched', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const rows = [{ name: 'a' }];
    expect(applyListFrame(rows, { action: 'created' }, byName)).toBe(rows);
    expect(applyListFrame(rows, { action: 'deleted' }, byName)).toBe(rows);
    expect(applyListFrame(rows, { action: 'replaced' }, byName)).toBe(rows);
    expect(spy).toHaveBeenCalledTimes(3);
  });
});

describe('applyDraftListFrame', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lands draft rows and retires promoted (non-draft) rows by adoption', () => {
    const drafts = [{ name: 'a', draft: true }];
    expect(applyDraftListFrame(drafts, { action: 'updated', id: 'a', row: { name: 'a' } }, byName))
      .toEqual([]);
    expect(applyDraftListFrame(drafts, { action: 'created', id: 'b', row: { name: 'b', draft: true } }, byName))
      .toEqual([{ name: 'a', draft: true }, { name: 'b', draft: true }]);
  });

  it('replaced filters the incoming array down to the draft rows', () => {
    const next = applyDraftListFrame(
      [],
      { action: 'replaced', rows: [{ id: 'q1' }, { id: 'q2', draft: true }] },
      byId
    );
    expect(next).toEqual([{ id: 'q2', draft: true }]);
  });
});