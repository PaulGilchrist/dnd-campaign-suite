// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:33:48
/**
 * backToMapLabel.test.js — unit pin for the shared dynamic Back-button label
 * source (backlog 2026-11-11 JV). Both board toolbars (indoor MapToolbar.jsx,
 * outdoor HexMapToolbar.jsx) title/aria the back button with this helper: an
 * armed map-history top names the map the press will actually pop open; an
 * empty stack keeps the byte-identical "Back to maps" chrome. Entry shape
 * mirrors the App.jsx history-stack entry { mapName, mapDisplayName }.
 *
 * Lane split: THIS file owns the label logic (guard, display-name preference,
 * slug fallback). The toolbar test files own only that the helper's output
 * lands on the button's title/aria-label (see the split notes in
 * MapToolbar.test.jsx and HexMapToolbar.test.jsx) — do not duplicate wiring
 * coverage here.
 */
import { describe, it, expect } from 'vitest';
import { backToMapLabel } from './backToMapLabel.js';

describe('backToMapLabel (dynamic back-button label)', () => {
  it('byte-identical "Back to maps" for an empty stack / legacy hosts', () => {
    // both guard clauses: no target at all, and a target without a usable
    // mapName — a displayName alone does NOT arm the label (the press could
    // not pop a named map, so naming one would lie like the static label did)
    for (const target of [
      undefined, null, {},
      { mapName: '' }, { mapName: null },
      { mapName: null, mapDisplayName: 'Ghost Map' },
    ]) {
      expect(backToMapLabel(target)).toBe('Back to maps');
    }
  });

  it('prefers the stack entry display name over the slug', () => {
    // 'QA Hex 2' is deliberately NOT the title-cased slug ('Qa Hex 2') — the
    // fixture must stay discriminating or this test would pass on a broken
    // display-name branch that always fell through to formatMapName.
    expect(backToMapLabel({ mapName: 'qa-hex-2', mapDisplayName: 'QA Hex 2' }))
      .toBe('Back to QA Hex 2');
  });

  it('falls back to the title-cased slug when the display name is absent or blank', () => {
    expect(backToMapLabel({ mapName: 'dungeon-1' })).toBe('Back to Dungeon 1');
    // .json bytes are stripped exactly like the board-header fallback
    expect(backToMapLabel({ mapName: 'inner-cave.json' })).toBe('Back to Inner Cave');
    // blank displayName is falsy, not merely missing — still falls back
    expect(backToMapLabel({ mapName: 'mysterious-swamp', mapDisplayName: '' }))
      .toBe('Back to Mysterious Swamp');
  });
});
