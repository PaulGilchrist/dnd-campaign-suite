// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:18:47
// Lane: useMapDrops — EXTERNAL drop-target contract (side-panel palette → map SVG, Map.jsx onDrop).
//   Drag/drop split (do not duplicate here): useItemDragging.test.js owns placedItems pointer-drag
//   (#905, onTokenMoveLanded commit); usePlayerDragging.test.js owns mapData.players pointer-drag;
//   Map-tool-handlers.test.jsx owns the DOM onDrop→handleDrop wiring. This hook receives text/plain
//   payloads only — no file/upload transport lives here (no FileReader/fetch in src/components/map).
// old->new map (21->16->13->10, 2026-12-28 pass): 21->16 collapsed the
//   early-return/payload/snap/guid fan-out; 16->13 merged the presence gate and
//   the clamp fan-out. This pass: furniture exact-payload + rotation-matrix +
//   fresh-guid tests merged into ONE furniture-branch contract test (one code
//   path, three assertion facets); edge-cell no-log test merged into the clamp
//   boundary law (one board-geometry test, clamped + edge legs — furniture is
//   not a movement obstacle, so the leg order is interference-free).
//   Law pins kept: whitespace-only dragData REFUSED (strict-presence fix#39 — no phantom type:'   ' item),
//   non-finite grid coords REFUSED loud (numeric law fix#121 — no NaN cells persisted), nameless
//   'character:' REFUSED (same-class). Unknown non-empty types stay lawful ("treat unknown types
//   as furniture" contract, ItemsPanel has no exported manifest to validate against).
// Bounds law (backlog 2026-11-03 CK): out-of-grid drops CLAMP to the nearest edge cell (matching
//   the usePlayerDragging/useItemDragging relocation pattern) and log loudly; broken gridSize
//   cannot define bounds so coords pass through unclamped rather than poisoned to NaN.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapDrops from './useMapDrops.js';

// vi.hoisted so the guid fake exists when vi.mock evaluates, and stays mutable per-test.
const { guidFn, safeUuidFn } = vi.hoisted(() => ({
  guidFn: vi.fn(() => 'mock-guid-001'),
  safeUuidFn: vi.fn(),
}));

vi.mock('../../../services/ui/utils.js', () => ({
  default: { guid: guidFn, safeUuid: safeUuidFn },
}));

// Encounter deploy leg (encounter-map-bindings Phase 3): loadEncounter is the
// only I/O in the branch — formatEncounterName stays REAL (pure display).
const { loadEncounterFn } = vi.hoisted(() => ({ loadEncounterFn: vi.fn() }));
vi.mock('../../../services/encounters/encountersService.js', async () => {
  const actual = await vi.importActual('../../../services/encounters/encountersService.js');
  return { ...actual, loadEncounter: loadEncounterFn };
});

describe('useMapDrops', () => {
  // Honest stateful harness: the setters behave like real updaters (apply fn to live state),
  // so assertions observe resulting state bytes instead of digging through mock calls.
  let mapData;
  let placedItems;
  let getGridFromEvent;
  let setMapData;
  let setPlacedItems;
  let isLocalhost;

  beforeEach(() => {
    mapData = { name: 'test-map', players: [], walls: new Set() };
    placedItems = [];
    getGridFromEvent = vi.fn();
    setMapData = vi.fn((fn) => {
      mapData = fn(mapData);
      return mapData;
    });
    setPlacedItems = vi.fn((fn) => {
      placedItems = fn(placedItems);
      return placedItems;
    });
    isLocalhost = true;
    guidFn.mockReturnValue('mock-guid-001');
  });

  const getHook = (overrides = {}) => {
    const { result } = renderHook(() =>
      useMapDrops({
        isLocalhost,
        getGridFromEvent,
        setMapData,
        setPlacedItems,
        placedItems,
        gridSize: 30,
        ...overrides,
      })
    );
    return result;
  };

  const dropAt = (result, payload, grid = { gridX: 5, gridY: 3 }) => {
    getGridFromEvent.mockReturnValue(grid);
    const event = { preventDefault: vi.fn(), dataTransfer: { getData: () => payload } };
    act(() => result.current.handleDrop(event));
    return event;
  };

  // One presence gate covers all of these: preventDefault is unconditional,
  // nothing else is written (strict-presence fix#39 — a whitespace-only payload
  // '   ' is truthy but must never persist a phantom type:"   " item; nameless
  // 'character:' is same-class garbage; null grid = drop outside the map).
  it('inert drops: always preventDefault, write nothing for empty/whitespace/nameless-character payloads or off-grid cells', () => {
    const result = getHook();
    const empty = dropAt(result, '');
    const offGrid = dropAt(result, 'table', null);
    const spaces = dropAt(result, '   ');
    const tabsNewlines = dropAt(result, ' \t\n ');
    const nameless = dropAt(result, 'character:');
    const namelessSpaces = dropAt(result, 'character:   ');
    for (const event of [empty, offGrid, spaces, tabsNewlines, nameless, namelessSpaces]) {
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
    }
    expect(setMapData).not.toHaveBeenCalled();
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(mapData.players).toHaveLength(0);
    expect(placedItems).toHaveLength(0);
  });

  it('#1348 refuses non-finite drop coords loud with no write (numeric law fix#121)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = getHook();
    dropAt(result, 'table', { gridX: NaN, gridY: 3 });
    dropAt(result, 'npc', { gridX: 2, gridY: NaN });
    dropAt(result, 'table', { gridX: Infinity, gridY: 1 });
    dropAt(result, 'character:Aria', { gridX: 4, gridY: -Infinity });
    expect(errSpy).toHaveBeenCalledTimes(4);
    expect(errSpy.mock.calls[0][0]).toContain('non-finite grid coords (NaN, 3)');
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(setMapData).not.toHaveBeenCalled();
    expect(placedItems).toHaveLength(0);
    expect(mapData.players).toHaveLength(0);
    errSpy.mockRestore();
  });

  // (former "valid drops intact past the tightened guards" leg retired as
  // redundant: fractional-floor character ≡ exact-payload test below,
  // fractional-floor table ≡ furniture-payload test, zero/edge coords with no
  // log ≡ edge-cell test.)

  it('drops a character at the floored cell with the exact payload and preserves other map data', () => {
    mapData.walls = new Set(['0,0']);
    const result = getHook();
    dropAt(result, 'character:Lord Elrond', { gridX: 7.9, gridY: 2.1 });
    expect(setMapData).toHaveBeenCalledTimes(1);
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(mapData.players).toEqual([
      { id: 'lord-elrond', name: 'Lord Elrond', gridX: 7, gridY: 2 },
    ]);
    expect(mapData.name).toBe('test-map');
  });

  it('snaps character drops on walls and closed doors to the nearest passable cell, passable cells unchanged', () => {
    mapData.walls = new Set(['5,3']);
    placedItems = [{ type: 'door', open: false, gridX: 7, gridY: 7 }];
    const result = getHook();
    dropAt(result, 'character:A', { gridX: 5, gridY: 3 }); // wall cell
    dropAt(result, 'character:B', { gridX: 7, gridY: 7 }); // closed-door cell
    dropAt(result, 'character:C', { gridX: 5, gridY: 4 }); // passable cell
    expect(mapData.players).toEqual([
      { id: 'a', name: 'A', gridX: 6, gridY: 3 },
      { id: 'b', name: 'B', gridX: 8, gridY: 7 },
      { id: 'c', name: 'C', gridX: 5, gridY: 4 },
    ]);
  });

  it('rejects a duplicate character name and leaves the existing player untouched', () => {
    mapData.players = [{ id: 'gandalf', name: 'Gandalf', gridX: 1, gridY: 1 }];
    const result = getHook();
    dropAt(result, 'character:Gandalf', { gridX: 5, gridY: 3 });
    expect(mapData.players).toEqual([
      { id: 'gandalf', name: 'Gandalf', gridX: 1, gridY: 1 },
    ]);
  });

  it('drops an NPC with the exact payload, appended to existing placed items', () => {
    placedItems = [{ id: 'existing', type: 'table', gridX: 0, gridY: 0 }];
    const result = getHook();
    dropAt(result, 'npc', { gridX: 3, gridY: 6 });
    expect(setMapData).not.toHaveBeenCalled();
    expect(setPlacedItems).toHaveBeenCalledTimes(1);
    expect(placedItems).toHaveLength(2);
    expect(placedItems[1]).toEqual({
      id: 'mock-guid-001',
      type: 'npc',
      gridX: 3,
      gridY: 6,
      visible: true,
      name: 'NPC',
    });
  });

  it('places NPC and furniture drops hidden for non-localhost clients', () => {
    isLocalhost = false;
    const result = getHook();
    dropAt(result, 'npc', { gridX: 1, gridY: 1 });
    dropAt(result, 'table', { gridX: 2, gridY: 2 });
    expect(placedItems).toHaveLength(2);
    expect(placedItems.map((i) => i.visible)).toEqual([false, false]);
  });

  // Furniture branch contract (the lane's fallback branch — unknown non-empty
  // types stay lawful furniture; ItemsPanel has no exported manifest to
  // validate against): floored cells, exact payload, rotation 0 ONLY for the
  // rotatable palette types, a fresh guid re-read per drop, visible per
  // isLocalhost (the hidden leg is the non-localhost test above).
  it('drops furniture: floored cell, exact payload, rotation 0 for rotatable types only, fresh guid per item, unknown types as furniture', () => {
    const rotatable = ['table', 'bed', 'stairs', 'altar', 'bookshelf', 'torch', 'chair', 'arrowSlitWall'];
    guidFn.mockReturnValueOnce('guid-a').mockReturnValueOnce('guid-b');
    const result = getHook();
    dropAt(result, 'table', { gridX: 7.4, gridY: 2.9 }); // rotatable + fractional cell
    expect(placedItems[0]).toEqual({
      id: 'guid-a',
      type: 'table',
      gridX: 7,
      gridY: 2,
      visible: true,
      rotation: 0,
    });
    for (const type of rotatable.slice(1)) dropAt(result, type);
    dropAt(result, 'wall'); // palette type outside the rotatable set
    dropAt(result, 'unknown-thing', { gridX: 2, gridY: 4 }); // unknown => furniture
    expect(placedItems[1].id).toBe('guid-b'); // guid re-read per drop, never cached
    expect(placedItems.map((i) => i.rotation)).toEqual([...rotatable.map(() => 0), undefined, undefined]);
    expect(placedItems.at(-1)).toMatchObject({ type: 'unknown-thing', gridX: 2, gridY: 4, visible: true });
  });

  // Grid-bounds law (backlog 2026-11-03 CK): out-of-grid drops CLAMP to the
  // nearest edge cell — the relocation pattern the pointer-drag seams already
  // use (usePlayerDragging.js clampToGrid, useItemDragging.js:93-94) — and the
  // clamp is loud (console.error, fix#121 family). Never persist negative or
  // ≥gridSize cells. The boundary half of the same law: cells 0 and
  // gridSize-1 (and the fractional floor onto them) pass through BYTE-
  // UNCHANGED and SILENT. Clamp math runs once, before the type dispatch, so
  // one test covers all payload kinds: exact log bytes pinned on the
  // character legs (the CK repro), clamped cells pinned on the npc/furniture
  // legs. Furniture is not a movement obstacle (computeMovementObstacles =
  // effective walls + closed doors only), so the edge-cell character legs
  // placed after npc/furniture cannot be snapped by them.
  it('clamps out-of-grid drops of every kind to the nearest edge cell (loud) while edge-cell and in-grid floors pass silent', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = getHook();
    dropAt(result, 'character:ElderPaladin', { gridX: -3.4, gridY: 10.9 }); // left of canvas (the CK repro)
    dropAt(result, 'character:Aria', { gridX: 42, gridY: -1 });
    dropAt(result, 'npc', { gridX: -1, gridY: 29.5 });
    dropAt(result, 'table', { gridX: 30, gridY: 100.9 });
    dropAt(result, 'character:Zero', { gridX: 0.5, gridY: 0.5 }); // floor onto the 0,0 edge — must NOT log
    dropAt(result, 'character:Max', { gridX: 29.9, gridY: 29 }); // floor onto the 29,29 edge — must NOT log
    expect(errSpy).toHaveBeenCalledTimes(4); // only the four clamped drops logged
    expect(errSpy.mock.calls[0][0]).toContain('clamped out-of-grid drop (-4, 10) to (0, 10)');
    expect(errSpy.mock.calls[1][0]).toContain('clamped out-of-grid drop (42, -1) to (29, 0)');
    expect(mapData.players).toEqual([
      { id: 'elderpaladin', name: 'ElderPaladin', gridX: 0, gridY: 10 },
      { id: 'aria', name: 'Aria', gridX: 29, gridY: 0 },
      { id: 'zero', name: 'Zero', gridX: 0, gridY: 0 },
      { id: 'max', name: 'Max', gridX: 29, gridY: 29 },
    ]);
    expect(placedItems.map((i) => [i.type, i.gridX, i.gridY])).toEqual([
      ['npc', 0, 29],
      ['table', 29, 29],
    ]);
    errSpy.mockRestore();
  });

  it('quirk pin: a broken (non-finite/<1) gridSize cannot define bounds — coords pass through unclamped, never poisoned to NaN', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = getHook({ gridSize: undefined });
    dropAt(result, 'table', { gridX: -3.2, gridY: 41 });
    expect(errSpy).not.toHaveBeenCalled();
    expect(placedItems).toHaveLength(1);
    expect([placedItems[0].gridX, placedItems[0].gridY]).toEqual([-4, 41]);
    errSpy.mockRestore();
  });
});

// ── encounter: deploy branch (encounter-map-bindings Phase 3) ─────────────
// The lane's ONE async branch: 'encounter:<name>' → load the saved roster →
// plan rows through the REAL pure builder → ONE setPlacedItems append. Every
// refusal is VISIBLE (sticky map-notice toast) with ZERO writes; the failing
// layers (loadEncounter / the builder) own their one console.error line, so
// the hook legs below must never stack one.
describe('useMapDrops — encounter: deploy branch', () => {
  let placedItems;
  let getGridFromEvent;
  let setPlacedItems;
  let showMapNotice;
  let errSpy;

  beforeEach(() => {
    placedItems = [];
    getGridFromEvent = vi.fn();
    setPlacedItems = vi.fn((fn) => {
      placedItems = fn(placedItems);
      return placedItems;
    });
    showMapNotice = vi.fn();
    loadEncounterFn.mockReset();
    let n = 0;
    safeUuidFn.mockImplementation(() => `encounter-id-${++n}`);
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errSpy.mockRestore();
  });

  const getEncounterHook = (overrides = {}) => {
    const { result } = renderHook(() =>
      useMapDrops({
        isLocalhost: true,
        getGridFromEvent,
        setMapData: vi.fn(),
        setPlacedItems,
        placedItems,
        gridSize: 30,
        campaignName: 'test-campaign',
        showMapNotice,
        ...overrides,
      })
    );
    return result;
  };

  // The deploy leg is async — act's async flush lets loadEncounter/build/settle
  // resolve inside the test before assertions run.
  const dropEncounter = async (result, payload, grid = { gridX: 5, gridY: 3 }) => {
    getGridFromEvent.mockReturnValue(grid);
    const event = { preventDefault: vi.fn(), dataTransfer: { getData: () => payload } };
    await act(async () => { result.current.handleDrop(event); });
    return event;
  };

  it('deploys the saved roster as stamped monster tokens in ONE write, clustered at the drop cell', async () => {
    loadEncounterFn.mockResolvedValue({ selectedMonsters: [{ name: 'Goblin', qty: 2 }] });
    placedItems = [{ id: 'existing', type: 'table', gridX: 0, gridY: 0 }];
    const result = getEncounterHook();
    await dropEncounter(result, 'encounter:goblin-ambush');
    expect(loadEncounterFn).toHaveBeenCalledTimes(1);
    expect(loadEncounterFn).toHaveBeenCalledWith('test-campaign', 'goblin-ambush');
    expect(setPlacedItems).toHaveBeenCalledTimes(1);
    expect(placedItems).toHaveLength(3);
    expect(placedItems[0]).toEqual({ id: 'existing', type: 'table', gridX: 0, gridY: 0 });
    for (const row of placedItems.slice(1)) {
      expect(row).toMatchObject({ type: 'monster', visible: true, fromEncounter: 'goblin-ambush' });
    }
    expect(placedItems.slice(1).map(r => r.name)).toEqual(['Goblin', 'Goblin 2']);
    expect(placedItems.slice(1).map(r => `${r.gridX},${r.gridY}`)).toEqual(['5,3', '6,3']);
    expect(errSpy).not.toHaveBeenCalled();
  });

  it('refuses a nameless encounter: payload silent (same class as character:), zero load, zero write', async () => {
    const result = getEncounterHook();
    await dropEncounter(result, 'encounter:');
    await dropEncounter(result, 'encounter:   ');
    expect(loadEncounterFn).not.toHaveBeenCalled();
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(showMapNotice).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
  });

  it('refuses loud + sticky notice with zero writes when campaignName is missing', async () => {
    const result = getEncounterHook({ campaignName: undefined });
    await dropEncounter(result, 'encounter:goblin-ambush');
    expect(loadEncounterFn).not.toHaveBeenCalled();
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0][0]).toContain('campaignName is required');
    expect(showMapNotice).toHaveBeenCalledWith(expect.stringContaining('campaign name is missing'), { sticky: true });
  });

  it('a failed load toasts visibly sticky — the hook stacks NO console line (loadEncounter owns it)', async () => {
    loadEncounterFn.mockRejectedValue(new Error('Failed to load encounter'));
    const result = getEncounterHook();
    await dropEncounter(result, 'encounter:goblin-ambush');
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
    expect(showMapNotice).toHaveBeenCalledWith('Could not load encounter "Goblin Ambush" — nothing deployed', { sticky: true });
  });

  it.each([
    ['missing selectedMonsters', {}],
    ['empty roster', { selectedMonsters: [] }],
  ])('refuses loud + sticky when the saved row has %s — zero writes', async (_label, saved) => {
    loadEncounterFn.mockResolvedValue(saved);
    const result = getEncounterHook();
    await dropEncounter(result, 'encounter:goblin-ambush');
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0][0]).toContain('no monster roster');
    expect(showMapNotice).toHaveBeenCalledWith('"Goblin Ambush" has no monster roster — nothing deployed', { sticky: true });
  });

  it('a builder refusal (board full) toasts its honest copy sticky with zero partial writes', async () => {
    loadEncounterFn.mockResolvedValue({ selectedMonsters: [{ name: 'Goblin', qty: 2 }] });
    // A 1×1 board whose only cell is taken: the builder cannot host either unit.
    placedItems = [{ id: 't', type: 'table', gridX: 0, gridY: 0 }];
    const result = getEncounterHook({ gridSize: 1 });
    await dropEncounter(result, 'encounter:goblin-ambush', { gridX: 0, gridY: 0 });
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(showMapNotice).toHaveBeenCalledWith(expect.stringContaining('the board cannot host'), { sticky: true });
  });
});
