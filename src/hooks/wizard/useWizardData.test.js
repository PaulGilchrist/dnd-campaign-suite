// @maintained-by-ai 2026-11-26
// Stable data-loading contract for the character wizard: deterministic mocked
// fetch of static JSON paths with pure mapping to hook state. Update only if
// the hook's URLs, output shape, or ruleset branches change. The return shape
// is EXACTLY the data slice — the isDataLoading flag was deleted as dead
// (#321/PP91 audit: zero consumers; the perpetual-loading defect class that
// motivated its counter lane, owner ruling 2026-12-17 backlog run2#1717,
// died with it). Ruleset-switch settles are CANCELLATION-GUARDED (backlog
// DATA RACE, fixpass#817 follow-on; owner ruling 2026-12-19 BATCH 1): a
// fetch from the ruleset we LEFT that settles after the switch is discarded
// — its payload never reaches the slice.
import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useWizardData from './useWizardData.js';

// Full data slice of the hook's output shape — CharacterCreationWizard
// destructures exactly these keys, and nothing else.
const DATA_KEYS = [
  'backgrounds',
  'racesData',
  'allRacesData',
  'classSubtypes',
  'allClassesData',
  'feats',
  'magicItems',
];

// The hook returns EXACTLY the data slice: the dead isDataLoading flag
// (#321/PP91 audit) is absent, and no extra field may creep back in.
function expectExactDataShape(shape) {
  expect(Object.keys(shape).sort()).toEqual([...DATA_KEYS].sort());
}

function createMockFetch(responses) {
  return vi.fn().mockImplementation((url) => {
    const handler = responses[url];
    if (handler) {
      return Promise.resolve(handler);
    }
    return Promise.resolve({ ok: false });
  });
}

function createJsonResponse(data) {
  return { ok: true, json: () => Promise.resolve(data) };
}

function create5eResponses(races, classes, feats, magicItems) {
  return {
    '/data/races.json': createJsonResponse(races),
    '/data/classes.json': createJsonResponse(classes),
    '/data/feats.json': createJsonResponse(feats),
    '/data/magic-items.json': createJsonResponse(magicItems),
  };
}

function create2024Responses(backgrounds, races, classes, feats, magicItems) {
  return {
    '/data/2024/backgrounds.json': createJsonResponse(backgrounds),
    '/data/2024/races.json': createJsonResponse(races),
    '/data/2024/classes.json': createJsonResponse(classes),
    '/data/2024/feats.json': createJsonResponse(feats),
    '/data/magic-items.json': createJsonResponse(magicItems),
  };
}

// Static rule-data GETs carry no SSE semantics, so counting one URL's calls
// pins traffic, not state (2026-11-24 fetch census: the races lane
// double-fetched the identical URL until the coalesce; both race views now
// share one GET, which no state assertion can distinguish).
function fetchCountFor(fetchMock, url) {
  return fetchMock.mock.calls.filter(([calledUrl]) => calledUrl === url).length;
}

describe('useWizardData', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('5e: starts empty, loads /data/ URLs, maps subclasses, clears backgrounds, one races GET', async () => {
    const races = [{ name: 'Human' }, { name: 'Elf' }];
    const classes = [
      { name: 'Fighter', subclasses: ['Battle Master', 'Champion'] },
      { name: 'Wizard', subclasses: ['School of Evocation'] },
      { name: 'Barbarian' },
    ];
    const feats = [{ name: 'Actor' }, { name: 'Crusher' }];
    const magicItems = [{ name: '+1 Longsword' }];

    const fetchMock = createMockFetch(
      create5eResponses(races, classes, feats, magicItems)
    );
    global.fetch = fetchMock;

    const { result } = renderHook(() => useWizardData('5e'));

    // Contract before any fetch resolves: the return shape is EXACTLY the
    // data slice (the dead isDataLoading flag is absent — #321/PP91 audit)
    // and every slice starts empty.
    expectExactDataShape(result.current);
    for (const key of DATA_KEYS) {
      expect(result.current[key]).toEqual([]);
    }

    // All-settled gate — every fetch's payload has landed before the
    // contract assertions below (was: isDataLoading settles false).
    await waitFor(() => {
      expect(result.current.racesData).toEqual(races);
      expect(result.current.allClassesData).toEqual(classes);
      expect(result.current.feats).toEqual(feats);
      expect(result.current.magicItems).toEqual(magicItems);
    });

    expect(result.current.allRacesData).toEqual(races);
    expect(result.current.classSubtypes).toEqual([
      { className: 'Fighter', subtypes: ['Battle Master', 'Champion'] },
      { className: 'Wizard', subtypes: ['School of Evocation'] },
      { className: 'Barbarian', subtypes: [] },
    ]);
    // 5e has no backgrounds — the hook explicitly clears them
    expect(result.current.backgrounds).toEqual([]);
    // One GET feeds both race views; magic items come from the shared
    // /data/ lane (an off-path URL would leave magicItems empty above).
    expect(fetchCountFor(fetchMock, '/data/races.json')).toBe(1);
  });

  it('2024: loads /data/2024/ URLs with shared magic items, majors map to subtypes with subclass precedence, one races GET', async () => {
    const backgrounds = [{ name: 'Acolyte' }, { name: 'Soldier' }];
    const races = [{ name: 'Human 2024' }];
    const classes = [
      { name: 'Rogue', majors: ['Thief', 'Assassin'] },
      { name: 'Wizard', subclasses: ['Transmutation'], majors: ['Arcana'] },
    ];
    const feats = [{ name: 'Alert' }];
    const magicItems = [{ name: 'Leather Armor' }];

    const fetchMock = createMockFetch(
      create2024Responses(backgrounds, races, classes, feats, magicItems)
    );
    global.fetch = fetchMock;

    const { result } = renderHook(() => useWizardData('2024'));

    // All-settled gate (was: isDataLoading settles false).
    await waitFor(() => {
      expect(result.current.backgrounds).toEqual(backgrounds);
      expect(result.current.racesData).toEqual(races);
      expect(result.current.allClassesData).toEqual(classes);
      expect(result.current.feats).toEqual(feats);
      expect(result.current.magicItems).toEqual(magicItems);
    });

    expect(result.current.allRacesData).toEqual(races);
    // majors fill the gap; subclasses win when both keys are present
    expect(result.current.classSubtypes).toEqual([
      { className: 'Rogue', subtypes: ['Thief', 'Assassin'] },
      { className: 'Wizard', subtypes: ['Transmutation'] },
    ]);
    expect(fetchCountFor(fetchMock, '/data/2024/races.json')).toBe(1);
  });

  it('logs each failed URL and leaves the data slice empty without throwing', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));
    const consoleSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const { result } = renderHook(() => useWizardData('5e'));

    await waitFor(() => {
      expect(consoleSpy).toHaveBeenCalled();
    });

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('/data/races.json'),
      expect.anything()
    );
    for (const key of DATA_KEYS) {
      expect(result.current[key]).toEqual([]);
    }
    // Terminal by construction: the hook carries no loading flag at all
    // (isDataLoading deleted — #321/PP91 audit, zero consumers), so a fully
    // failed load cannot be "stuck loading" the way the old length-derived
    // flag did (owner ruling 2026-12-17, backlog run2#1717). The return
    // shape is EXACTLY the data slice.
    expectExactDataShape(result.current);
    consoleSpy.mockRestore();
  });

  it('leaves the data slice empty when every URL resolves with an empty array', async () => {
    // "Loaded but empty" is just another settled load — the hook carries no
    // loading flag to be terminal about (isDataLoading deleted — #321/PP91
    // audit; the run2#1717 perpetual-loading defect class died with it), so
    // empty payloads simply map to empty slices.
    const fetchMock = createMockFetch({
      '/data/races.json': createJsonResponse([]),
      '/data/classes.json': createJsonResponse([]),
      '/data/feats.json': createJsonResponse([]),
      '/data/magic-items.json': createJsonResponse([]),
    });
    global.fetch = fetchMock;

    const { result } = renderHook(() => useWizardData('5e'));

    // Flush the fetch chains so the empty payloads are fully processed.
    await act(async () => {});

    expectExactDataShape(result.current);
    for (const key of DATA_KEYS) {
      expect(result.current[key]).toEqual([]);
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('reloads and swaps data when the ruleset changes from 5e to 2024', async () => {
    const responses = {
      '/data/races.json': createJsonResponse([{ name: '5e Race' }]),
      '/data/classes.json': createJsonResponse([
        { name: 'Fighter', subclasses: ['Battle Master'] },
      ]),
      '/data/feats.json': createJsonResponse([{ name: '5e Feat' }]),
      '/data/magic-items.json': createJsonResponse([]),
      '/data/2024/backgrounds.json': createJsonResponse([{ name: 'Acolyte' }]),
      '/data/2024/races.json': createJsonResponse([{ name: '2024 Race' }]),
      '/data/2024/classes.json': createJsonResponse([
        { name: 'Rogue', majors: ['Thief'] },
      ]),
      '/data/2024/feats.json': createJsonResponse([{ name: '2024 Feat' }]),
    };
    global.fetch = createMockFetch(responses);

    const { result, rerender } = renderHook(
      ({ ruleset }) => useWizardData(ruleset),
      { initialProps: { ruleset: '5e' } }
    );

    await waitFor(() => {
      expect(result.current.racesData[0]?.name).toBe('5e Race');
    });
    expect(result.current.classSubtypes).toEqual([
      { className: 'Fighter', subtypes: ['Battle Master'] },
    ]);
    expect(result.current.backgrounds).toEqual([]);

    rerender({ ruleset: '2024' });

    await waitFor(() => {
      expect(result.current.backgrounds.length).toBeGreaterThan(0);
    });

    expect(result.current.racesData[0]?.name).toBe('2024 Race');
    expect(result.current.feats).toEqual([{ name: '2024 Feat' }]);
    // majors mapping carries across the switch
    expect(result.current.classSubtypes).toEqual([
      { className: 'Rogue', subtypes: ['Thief'] },
    ]);
  });

  // Ruleset-switch DATA RACE regression (backlog useWizardData DATA RACE,
  // fixpass#817 follow-on; owner ruling 2026-12-19 BATCH 1): the #321 stamp
  // sketched a cancellation guard that was never built, so an old-ruleset
  // fetch settling AFTER the switch overwrote the fresh slice with
  // stale-ruleset content — the DATA was the hazard.
  // Deterministic: every GET stays pending until this test resolves it, so
  // the settle order is pinned — the NEW ruleset's fetches land first, the
  // cancelled run's fetches land LAST, with one rejecting to cover the
  // failure branch's [] write as well as the success branch's overwrite.
  it('discards old-ruleset fetches that settle after the switch — no stale-slice overwrite', async () => {
    const consoleSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const pending = [];
    global.fetch = vi.fn((url) =>
      new Promise((resolve, reject) => {
        pending.push({ url, resolve, reject });
      })
    );

    const { result, rerender } = renderHook(
      ({ ruleset }) => useWizardData(ruleset),
      { initialProps: { ruleset: '5e' } }
    );

    // The 5e run issued its fetches in effect order; all still pending.
    const fiveeFetches = [...pending];
    expect(fiveeFetches.map(({ url }) => url)).toEqual([
      '/data/races.json',
      '/data/classes.json',
      '/data/feats.json',
      '/data/magic-items.json',
    ]);

    // Switch mid-flight: cleanup cancels the 5e run and the 2024 run issues
    // its own fetches — the 5e ones are STILL in flight.
    rerender({ ruleset: '2024' });
    const y2024Fetches = pending.slice(fiveeFetches.length);
    expect(y2024Fetches.map(({ url }) => url)).toEqual([
      '/data/2024/backgrounds.json',
      '/data/2024/races.json',
      '/data/2024/classes.json',
      '/data/2024/feats.json',
      '/data/magic-items.json',
    ]);

    // The NEW ruleset's fetches settle first and apply.
    await act(async () => {
      y2024Fetches.forEach(({ url, resolve }) => {
        const payload =
          url === '/data/2024/backgrounds.json' ? [{ name: 'Acolyte 2024' }]
          : url === '/data/2024/races.json' ? [{ name: 'Human 2024' }]
          : url === '/data/2024/classes.json'
            ? [{ name: 'Rogue 2024', majors: ['Thief 2024'] }]
          : url === '/data/2024/feats.json' ? [{ name: 'Alert 2024' }]
          : [{ name: 'Leather Armor 2024' }];
        resolve(createJsonResponse(payload));
      });
    });
    await waitFor(() => {
      expect(result.current.racesData[0]?.name).toBe('Human 2024');
    });

    // The OLD ruleset's fetches settle LAST — one rejects (the failure
    // branch's [] write) and the rest resolve with 5e content (the success
    // branch's overwrite). The guard must discard every one of them.
    const [staleRaces, staleClasses, staleFeats, staleMagicItems] = fiveeFetches;
    await act(async () => {
      staleRaces.reject(new Error('stale 5e load'));
      staleClasses.resolve(
        createJsonResponse([{ name: 'Fighter 5e', subclasses: ['Champion 5e'] }])
      );
      staleFeats.resolve(createJsonResponse([{ name: 'Actor 5e' }]));
      staleMagicItems.resolve(createJsonResponse([{ name: '+1 Longsword 5e' }]));
    });

    // The stale settles ARE processed and DISCARDED by the guard — they
    // produce zero state writes (the counter lane that used to make this
    // observable is gone with the dead flag, #321/PP91 audit), so the
    // slice assertions below run straight off the act() flush above.
    expectExactDataShape(result.current);

    // No stale content landed anywhere in the slice.
    expect(result.current.backgrounds).toEqual([{ name: 'Acolyte 2024' }]);
    expect(result.current.racesData).toEqual([{ name: 'Human 2024' }]);
    expect(result.current.allRacesData).toEqual([{ name: 'Human 2024' }]);
    expect(result.current.classSubtypes).toEqual([
      { className: 'Rogue 2024', subtypes: ['Thief 2024'] },
    ]);
    expect(result.current.allClassesData).toEqual([
      { name: 'Rogue 2024', majors: ['Thief 2024'] },
    ]);
    expect(result.current.feats).toEqual([{ name: 'Alert 2024' }]);
    expect(result.current.magicItems).toEqual([{ name: 'Leather Armor 2024' }]);
    // The stale failure was logged (it did happen) but never applied.
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('Failed to load /data/races.json:'),
      expect.any(Error)
    );
    consoleSpy.mockRestore();
  });

  // Mirror direction (same guard, same mechanism): the 5e branch clears
  // backgrounds synchronously on entry, so a 2024 backgrounds fetch still
  // in flight when the player switches back would repaint 2024 content
  // over the cleared slice when it settles late.
  it('discards a stale 2024 backgrounds fetch when switching back to 5e — the cleared slice stays cleared', async () => {
    const pending = [];
    global.fetch = vi.fn((url) =>
      new Promise((resolve) => {
        pending.push({ url, resolve });
      })
    );

    const { result, rerender } = renderHook(
      ({ ruleset }) => useWizardData(ruleset),
      { initialProps: { ruleset: '2024' } }
    );

    const y2024Fetches = [...pending];
    rerender({ ruleset: '5e' });

    // The 5e run's fetches settle first…
    await act(async () => {
      pending.slice(y2024Fetches.length).forEach(({ resolve }) => {
        resolve(createJsonResponse([]));
      });
    });
    // …then the cancelled 2024 run's fetches land LAST — the stale
    // backgrounds payload must never reach the slice.
    await act(async () => {
      y2024Fetches.forEach(({ url, resolve }) => {
        resolve(
          createJsonResponse(
            url === '/data/2024/backgrounds.json' ? [{ name: 'Acolyte' }] : []
          )
        );
      });
    });
    // Stale 2024 settles processed and discarded — zero state writes.
    expectExactDataShape(result.current);

    expect(result.current.backgrounds).toEqual([]);
  });
});
