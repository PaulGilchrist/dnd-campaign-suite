// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: usePlacedItems — the hook's own mutation semantics at the setter SEAM (setPlacedItems/
//   setSelectedItem owned by the PlacedItems component; no persistence here — no network, no timers).
//   Render/visibility split (not duplicated here): PlacedItems.test.jsx, PlacedItems-fog.test.jsx and
//   the -localhost-rendering pair own exact rendering; ItemContextMenu.test.jsx owns click→handler
//   wiring with mocked handlers; PlayerContextMenu.light.test.jsx owns the PC-lane live cycle +
//   players[] payloads through the REAL hook; useDeleteRequest.test.js owns arm/cancel/confirm-once/
//   supersede staging mechanics AND pendingDelete's initial null; PlacedItems.delete.test.jsx owns
//   the end-to-end dialog + autosave (and native-confirm absence end-to-end).
//   Kept here because nothing else exercises them: the item-light sequence, the patch lane, the
//   ghost-cycle identity, and the hook-level seam contract. This pass (2026-12-25): shape pin
//   de-brittled (order-independent key set; redundant pendingDelete-null dropped); native-confirm
//   absence consolidated onto the delete-flow test; unknown-id no-op family completed with
//   handleCycleItemLight; players-empty-document edge dropped (LOW VALUE — the {players: []}
//   write shape adds nothing over PlayerContextMenu.light's payload pins).
//   Not pinned: toggling an item with missing `visible` flips it to true — `!undefined` JS-spec
//   quirk, same precedent as the useMapDrops lane's removed quirk pins.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import usePlacedItems, { placedItemLabel } from './usePlacedItems.js';

describe('usePlacedItems', () => {
  // Honest stateful harness (#906): the setter applies updaters to live state, so every
  // assertion observes the exact resulting array literal — no mock-call archaeology.
  // item4 intentionally has no rotation: pins the rotate default (0 -> 90).
  let placedItems;
  let setPlacedItems;
  let setSelectedItem;
  let confirmSpy;

  beforeEach(() => {
    placedItems = [
      { id: 'item1', visible: true, rotation: 0, gridX: 1, gridY: 1 },
      { id: 'item2', visible: false, rotation: 90, gridX: 2, gridY: 2 },
      { id: 'item3', type: 'door', open: false, rotation: 0, gridX: 3, gridY: 3 },
      { id: 'item4', visible: true, gridX: 4, gridY: 4 },
    ];
    setSelectedItem = vi.fn();
    setPlacedItems = vi.fn((fn) => {
      placedItems = fn(placedItems);
      return placedItems;
    });
    // Backlog 2026-11-01 AZ2: delete rides the in-app named modal (pendingDelete
    // descriptor), NEVER window.confirm — this spy proves that absence.
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    confirmSpy.mockRestore();
  });

  const getHook = () => renderHook(() => usePlacedItems(setPlacedItems, setSelectedItem, placedItems)).result;

  it('returns the mutation handlers plus the named-confirm dialog seam', () => {
    // Order-independent EXACT key set — the public seam Map.jsx wires: a dropped or
    // renamed handler fails here. pendingDelete's initial null is owned by
    // useDeleteRequest.test.js (the shared staging hook), not re-pinned.
    const { current } = getHook();
    expect(Object.keys(current).sort()).toEqual([
      'cancelDelete',
      'confirmDelete',
      'handleCycleItemLight',
      'handleCyclePlayerLight',
      'handleDeleteItem',
      'handlePatchItem',
      'handleRotate',
      'handleToggleDoor',
      'handleToggleItemVisibility',
      'pendingDelete',
      'requestDelete',
    ]);
  });

  it('toggles visibility both directions with one write per call and other items byte-identical', () => {
    const result = getHook();
    act(() => result.current.handleToggleItemVisibility('item1'));
    expect(placedItems).toEqual([
      { id: 'item1', visible: false, rotation: 0, gridX: 1, gridY: 1 },
      { id: 'item2', visible: false, rotation: 90, gridX: 2, gridY: 2 },
      { id: 'item3', type: 'door', open: false, rotation: 0, gridX: 3, gridY: 3 },
      { id: 'item4', visible: true, gridX: 4, gridY: 4 },
    ]);
    act(() => result.current.handleToggleItemVisibility('item2'));
    expect(placedItems).toEqual([
      { id: 'item1', visible: false, rotation: 0, gridX: 1, gridY: 1 },
      { id: 'item2', visible: true, rotation: 90, gridX: 2, gridY: 2 },
      { id: 'item3', type: 'door', open: false, rotation: 0, gridX: 3, gridY: 3 },
      { id: 'item4', visible: true, gridX: 4, gridY: 4 },
    ]);
    expect(setPlacedItems).toHaveBeenCalledTimes(2);
    // Visibility toggle is selection-preserving (contrast with delete/door below).
    expect(setSelectedItem).not.toHaveBeenCalled();
  });

  it('deletes exact survivors, always clears selection, and empties to an exact empty array', () => {
    const result = getHook();
    act(() => result.current.handleDeleteItem('item1'));
    expect(result.current.pendingDelete).not.toBeNull();
    act(() => result.current.confirmDelete());
    expect(placedItems).toEqual([
      { id: 'item2', visible: false, rotation: 90, gridX: 2, gridY: 2 },
      { id: 'item3', type: 'door', open: false, rotation: 0, gridX: 3, gridY: 3 },
      { id: 'item4', visible: true, gridX: 4, gridY: 4 },
    ]);
    expect(setSelectedItem).toHaveBeenCalledWith(null);
    expect(confirmSpy).not.toHaveBeenCalled();
    act(() => {
      result.current.handleDeleteItem('item2');
      result.current.confirmDelete();
      result.current.handleDeleteItem('item3');
      result.current.confirmDelete();
      result.current.handleDeleteItem('item4');
      result.current.confirmDelete();
    });
    expect(placedItems).toEqual([]);
    expect(setPlacedItems).toHaveBeenCalledTimes(4);
  });

  it('rotates +90, defaults missing rotation to 0, wraps 270 to 0, others untouched', () => {
    const result = getHook();
    act(() => {
      result.current.handleRotate('item1');
      result.current.handleRotate('item4'); // no rotation property -> 0 + 90
    });
    expect(placedItems).toEqual([
      { id: 'item1', visible: true, rotation: 90, gridX: 1, gridY: 1 },
      { id: 'item2', visible: false, rotation: 90, gridX: 2, gridY: 2 },
      { id: 'item3', type: 'door', open: false, rotation: 0, gridX: 3, gridY: 3 },
      { id: 'item4', visible: true, rotation: 90, gridX: 4, gridY: 4 },
    ]);
    const spins = [];
    for (let i = 0; i < 3; i++) {
      act(() => result.current.handleRotate('item1'));
      spins.push(placedItems[0].rotation);
    }
    expect(spins).toEqual([180, 270, 0]);
    expect(setSelectedItem).not.toHaveBeenCalled();
  });

  it('patches exactly one row and removes keys the JSON save lane must drop', () => {
    const result = getHook();
    const siblingRefs = placedItems.slice(1);
    act(() => result.current.handlePatchItem('item1', { art: 'hero.png', name: 'Crate' }));
    expect(placedItems[0]).toEqual({
      id: 'item1', visible: true, rotation: 0, gridX: 1, gridY: 1, art: 'hero.png', name: 'Crate',
    });
    siblingRefs.forEach((ref, i) => expect(placedItems[i + 1]).toBe(ref));
    // "Remove art" writes a deliberate `undefined`: useMapLoader's jsonSafeEntry
    // strips undefined on save, so the persisted row returns to its minimal shape.
    act(() => result.current.handlePatchItem('item1', { art: undefined }));
    expect(placedItems[0].art).toBeUndefined();
    expect(JSON.stringify(placedItems[0])).not.toContain('"art"');
    // Unknown id: inert re-map, identity preserved, selection untouched.
    const refs = [...placedItems];
    act(() => result.current.handlePatchItem('nonexistent', { art: 'x.png' }));
    placedItems.forEach((item, i) => expect(item).toBe(refs[i]));
    expect(setSelectedItem).not.toHaveBeenCalled();
  });

  it('flips a door open then closed, others byte-identical, clearing selection each time', () => {
    const result = getHook();
    act(() => result.current.handleToggleDoor('item3'));
    expect(placedItems).toEqual([
      { id: 'item1', visible: true, rotation: 0, gridX: 1, gridY: 1 },
      { id: 'item2', visible: false, rotation: 90, gridX: 2, gridY: 2 },
      { id: 'item3', type: 'door', open: true, rotation: 0, gridX: 3, gridY: 3 },
      { id: 'item4', visible: true, gridX: 4, gridY: 4 },
    ]);
    act(() => result.current.handleToggleDoor('item3'));
    expect(placedItems[2].open).toBe(false);
    expect(setPlacedItems).toHaveBeenCalledTimes(2);
    expect(setSelectedItem).toHaveBeenCalledTimes(2);
    expect(setSelectedItem).toHaveBeenCalledWith(null);
  });

  it('is inert for unknown ids and non-door ids but delete and door-toggle still clear selection', () => {
    const result = getHook();
    const refs = [...placedItems];
    act(() => {
      result.current.handleToggleItemVisibility('nonexistent');
      result.current.handleRotate('nonexistent');
      result.current.handleCycleItemLight('nonexistent');
      result.current.handleDeleteItem('nonexistent');
      result.current.confirmDelete(); // accept the armed named confirm
      result.current.handleToggleDoor('nonexistent');
      result.current.handleToggleDoor('item1'); // id matches but type is not door
    });
    // Every survivor keeps reference identity — nothing was rewritten, only re-mapped.
    placedItems.forEach((item, i) => expect(item).toBe(refs[i]));
    expect(placedItems[0].open).toBeUndefined();
    // Honest behavior: the unconditional setSelectedItem(null) in the delete
    // confirm + both door attempts fires even when nothing was found or toggled —
    // 3 calls total, never from visibility/rotate/light-cycle (and never from the
    // mere arm — the dialog decision is what writes).
    expect(setSelectedItem).toHaveBeenCalledTimes(3);
    expect(setSelectedItem).toHaveBeenCalledWith(null);
    expect(setPlacedItems).toHaveBeenCalledTimes(6);
  });

  it('delete arms a named descriptor labelled through placedItemLabel', () => {
    placedItems = [
      { id: 'npc1', type: 'npc', name: 'Marta Copperkettle', gridX: 5, gridY: 5 },
      { id: 'barrel1', type: 'barrel', gridX: 6, gridY: 6 },
    ];
    const result = getHook();
    // Named NPC: its name verbatim. Unnamed furniture: type key cell-anchored
    // (same ambiguity family as the 'NPC' palette default).
    act(() => result.current.handleDeleteItem('npc1'));
    expect(result.current.pendingDelete.label).toBe('Marta Copperkettle');
    act(() => result.current.handleDeleteItem('barrel1'));
    expect(result.current.pendingDelete.label).toBe('barrel (6,6)');
    // Staging mechanics (re-arm supersede, confirm-once, cancel-inert) and
    // pendingDelete's initial null are owned by useDeleteRequest.test.js; the
    // native-confirm-absence pin (backlog AZ2) rides the delete-flow test and
    // the unknown-id arm + inert confirm the inert test above; the 'placed
    // item' fallback bytes live in the placedItemLabel suite.
  });

  it('cycles creature-token light bright → dim → none → bright with explicit writes', () => {
    // The PC-lane (mapData.players) live cycle, row spreads and payloads are
    // owned by PlayerContextMenu.light.test.jsx through this same real hook —
    // here only the creature-row seam and the player-lane unknown-id edge.
    const result = getHook();
    const siblingRefs = placedItems.slice(1);
    const itemSpins = [];
    for (let press = 0; press < 3; press++) {
      act(() => result.current.handleCycleItemLight('item1'));
      itemSpins.push(placedItems[0].light);
    }
    expect(itemSpins).toEqual(['dim', 'none', 'bright']);
    // Every press writes an explicit value — the absent-key bright default is a
    // READ convention, never a second stored shape — and siblings keep identity.
    expect(placedItems[0]).toEqual({ id: 'item1', visible: true, rotation: 0, gridX: 1, gridY: 1, light: 'bright' });
    siblingRefs.forEach((ref, i) => expect(placedItems[i + 1]).toBe(ref));

    let doc = { players: [{ id: 'p1', name: 'Fey', light: 'dim' }] };
    const setMapData = vi.fn((fn) => { doc = fn(doc); });
    const withMap = renderHook(() =>
      usePlacedItems(setPlacedItems, setSelectedItem, placedItems, setMapData)
    ).result;
    // Unknown player id rewrites nothing (row identity preserved — same no-op
    // law as the creature lane's unknown-id family above).
    const before = doc.players[0];
    act(() => withMap.current.handleCyclePlayerLight('ghost'));
    expect(doc.players[0]).toBe(before);
  });
});

// Label semantics (backlog 2026-10-25 pm): every palette NPC token arrives
// named 'NPC', so several unnamed tokens share one ambiguous dock/confirm
// label. Unnamed + numeric cell coords ⇒ `NPC (12,8)`; a real rename wins.
describe('placedItemLabel', () => {
  it('unnamed tokens anchor to their grid cell; a real rename wins without coords', () => {
    expect(placedItemLabel({ id: 'a', type: 'npc', name: 'NPC', gridX: 12, gridY: 8 })).toBe('NPC (12,8)');
    expect(placedItemLabel({ id: 'a', type: 'npc', name: 'NPC', gridX: 0, gridY: 0 })).toBe('NPC (0,0)');
    expect(placedItemLabel({ id: 'a', type: 'barrel', gridX: 6, gridY: 6 })).toBe('barrel (6,6)');
    expect(placedItemLabel({ id: 'a', type: 'npc', name: 'Marta', gridX: 12, gridY: 8 })).toBe('Marta');
  });

  it('cell suffix only for finite numeric coords; generic fallback and nullish are safe', () => {
    // Missing/non-numeric coords never render an `undefined` suffix.
    expect(placedItemLabel({ id: 'a', type: 'npc', name: 'NPC' })).toBe('NPC');
    expect(placedItemLabel({ id: 'a', type: 'npc', name: 'NPC', gridX: 3 })).toBe('NPC');
    expect(placedItemLabel({ id: 'a', type: 'npc', name: 'NPC', gridY: 3 })).toBe('NPC');
    expect(placedItemLabel({ id: 'a', type: 'npc', name: 'NPC', gridX: NaN, gridY: 3 })).toBe('NPC');
    expect(placedItemLabel({ id: 'a', type: 'npc', name: 'NPC', gridX: '3', gridY: '4' })).toBe('NPC');
    // Nameless AND typeless: generic fallback, cell-anchored only when coords exist.
    expect(placedItemLabel({ id: 'a' })).toBe('placed item');
    expect(placedItemLabel({ id: 'a', gridX: 1, gridY: 2 })).toBe('placed item (1,2)');
    expect(placedItemLabel(null)).toBe('placed item');
    expect(placedItemLabel(undefined)).toBe('placed item');
  });
});
