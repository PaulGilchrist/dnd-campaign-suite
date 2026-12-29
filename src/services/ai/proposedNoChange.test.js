// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:51:10
// Shared refine echo-detection (backlog echo-no-op-audit): the client's
// no-change notice (AiRefineButton) and the server's no-op audit row
// (authoring/refine.js) must agree — this predicate is their single source
// of truth. Component UX is pinned in AiRefineButton.test.jsx and the server
// audit row in the server refine tests; the predicate's truth table lives here.
import { describe, it, expect } from 'vitest';
import { proposedNoChange } from './proposedNoChange.js';

describe('proposedNoChange — refine echo predicate (shared client/server)', () => {
  it('a verbatim echo is no change; a real edit — changed or added field — is a change', () => {
    expect(proposedNoChange(
      { name: 'Marta', description: 'Innkeeper' },
      { name: 'Marta', description: 'Innkeeper' },
    )).toBe(true);
    expect(proposedNoChange(
      { name: 'Marta', description: 'Innkeeper' },
      { name: 'Marta', description: 'Retired cult spy' },
    )).toBe(false);
    // A field the proposal ADDS would also alter the form — not a no-op.
    expect(proposedNoChange({ name: 'Marta' }, { name: 'Marta', nickname: 'Sparks' })).toBe(false);
  });

  it('ignores server-owned stamps on the current row (never round-trip)', () => {
    // A stamp-free verbatim echo of a stamped row is still no change: the
    // stamps must not read as "dropped fields". (Corrupting the stamp list
    // in either direction breaks this or the echo test above — the list's
    // exact contents are config, not behavior.)
    expect(proposedNoChange(
      { id: 'n1', updatedAt: 7, savedAt: 8, draft: true, name: 'Marta' },
      { name: 'Marta' },
    )).toBe(true);
  });

  it('nested structures compare deeply, not by reference', () => {
    const links = { encounters: ['e1'], notes: ['a'] };
    expect(proposedNoChange({ name: 'S', links }, { name: 'S', links: { encounters: ['e1'], notes: ['a'] } })).toBe(true);
    expect(proposedNoChange({ name: 'S', links }, { name: 'S', links: { encounters: ['e2'], notes: ['a'] } })).toBe(false);
  });

  it('dropping a field: one the GM filled in is a change; an empty one is not', () => {
    expect(proposedNoChange(
      { name: 'Marta', description: 'Innkeeper' },
      { name: 'Marta' },
    )).toBe(false);
    expect(proposedNoChange(
      { name: 'Marta', description: '', secret: null, mood: undefined },
      { name: 'Marta' },
    )).toBe(true);
  });

  it('garbage replacements are never no-change', () => {
    expect(proposedNoChange({ name: 'Marta' }, null)).toBe(false);
    expect(proposedNoChange({ name: 'Marta' }, 'Marta')).toBe(false);
  });
});
