// @maintained-by-ai 2026-12-01
/**
 * Regression: bug-reload-sheet-mount-seed-wipes-auto-mounted-chars-runtime-bucket.
 *
 * After a reload + re-select, the auto-mounted sheet's mount seed
 * (CharSheet's setRuntimeValue(name, 'hitPoints', max)) serialized
 * Object.fromEntries(store) from a FRESHLY-EVICTED, never-hydrated character
 * store — a one-key body ({hitPoints:143}) the server treats as a WHOLE-BUCKET
 * REPLACE — silently evicting every parked runtime key (currentHitPoints,
 * gold, deathSaves/deathFailures/isDead) from the SERVER bucket. The parked
 * death-save ladder re-appeared as nothing, so the next Roll Death Save logged
 * totalFailures:1 instead of finality.
 *
 * The fix is the enter-seam ORDERING LAW: runEnter adopts every roster
 * character's server bucket from the ONE entry snapshot (adoptCharBuckets-
 * FromEntry → seedCharServerKeys, memory-only set-if-absent, zero extra GETs)
 * BEFORE the gate opens, so no sheet-mount seed can ever flush a partially-
 * hydrated store.
 *
 * Pins:
 *  - after the enter seam, the character store holds EVERY parked server key
 *    byte-intact (the adoption precedes any sheet mount — the gate is the
 *    ordering barrier), and the adoption itself is POST-free (skipSync law);
 *  - a CharSheet-style hitPoints seed with the server-matching value is a
 *    valuesEqual NO-OP — the bucket-wiping wire is never issued at all;
 *  - a seed whose value legitimately DIFFERS (level-up max) PATCHes the one
 *    changed field — parked siblings are never evicted (the server merge keeps
 *    them; lane amended by the two-tab field-merge fix 2026-12-06);
 *  - the enter seam still issues exactly ONE change-data GET (single-GET law
 *    unchanged by the adoption);
 *  - a snapshot without a character bucket seeds nothing (no phantom store).
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import App from './App.jsx';

import { mockState } from './test/appTestState.js';
import {
  clearRuntimeState,
  getAllStoreKeys,
  getRuntimeValue,
  getStore,
  hasRuntimeValue,
  setRuntimeValue,
} from './hooks/runtime/useRuntimeState.js';
import { getAllyList } from './hooks/useAllySelection.js';

// --- Core mocks (harness parity with App.campaign-store-rescope.test.jsx) ---

vi.mock('./services/ui/dataLoader.js', async () => {
  const { dataLoaderMocks } = await import('./test/appTestState.js');
  return dataLoaderMocks;
});

vi.mock('./services/ui/utils.js', () => ({
  default: { getName: vi.fn((name) => name || '') },
}));

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

vi.mock('./services/maps/mapsService.js', () => ({
  loadMaps: vi.fn(),
}));

vi.mock('./services/ui/storage.js', () => ({
  __esModule: true,
  default: {
    get: vi.fn(() => Promise.resolve(null)),
    set: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock('./services/encounters/combatData.js', async () => ({
  loadCombatSummary: vi.fn(() => Promise.resolve(null)),
  setCombatSummaryCache: vi.fn(),
  getCombatSummary: vi.fn(() => null),
}));

// useRuntimeState stays REAL (importActual): the ordering law must be proven
// on the production store + valuesEqual short-circuit, not a double.
vi.mock('./hooks/runtime/useRuntimeState.js', async () => {
  const actual = await vi.importActual('./hooks/runtime/useRuntimeState.js');
  return { ...actual };
});

vi.mock('./services/campaign/campaignService.js', () => ({
  getCharacterFolders: vi.fn(async () => []),
  getCharacterFiles: vi.fn(async () => []),
  loadCharacters: vi.fn(async () => []),
  deleteCharacter: vi.fn(async () => {}),
  createCharacter: vi.fn(async (_campaign, characterData) => ({ character: characterData })),
  updateCharacter: vi.fn(async () => {}),
}));

const _appDataRef = { value: null };

vi.mock('./hooks/runtime/useAppData.js', () => ({
  default: vi.fn(() => _appDataRef.value),
}));

// --- Component mocks (shared doubles) ---

vi.mock('./components/char-sheet/CharSheet.jsx', async () => {
  const { MockCharSheet } = await import('./test/mockComponents.jsx');
  return { default: MockCharSheet };
});
vi.mock('./components/initiative/Initiative.jsx', async () => {
  const { MockInitiative } = await import('./test/mockComponents.jsx');
  return { default: MockInitiative };
});
vi.mock('./components/campaign-selection/CampaignSelection.jsx', async () => {
  const { MockCampaignSelection } = await import('./test/mockComponents.jsx');
  return { default: MockCampaignSelection };
});
vi.mock('./components/character-creation/CharacterCreationWizard.jsx', async () => {
  const { MockWizard } = await import('./test/mockComponents.jsx');
  return { default: MockWizard };
});
vi.mock('./components/sidebar/Sidebar.jsx', async () => {
  const { MockSidebar } = await import('./test/mockComponents.jsx');
  return { default: MockSidebar };
});
vi.mock('./components/maps-manager/MapsManager.jsx', async () => {
  const { MockMapsManager } = await import('./test/mockComponents.jsx');
  return { default: MockMapsManager };
});
vi.mock('./components/map/Map.jsx', async () => {
  const { MockMap } = await import('./test/mockComponents.jsx');
  return { default: MockMap };
});
vi.mock('./components/encounter/EncounterBuilder.jsx', async () => {
  const { MockEncounterBuilder } = await import('./test/mockComponents.jsx');
  return { default: MockEncounterBuilder };
});
vi.mock('./components/notes/Notes.jsx', async () => {
  const { MockNotes } = await import('./test/mockComponents.jsx');
  return { default: MockNotes };
});
vi.mock('./components/quests/Quests.jsx', async () => {
  const { MockQuests } = await import('./test/mockComponents.jsx');
  return { default: MockQuests };
});
vi.mock('./components/npcs/NPCs.jsx', async () => {
  const { MockNPCs } = await import('./test/mockComponents.jsx');
  return { default: MockNPCs };
});
vi.mock('./components/factions/Factions.jsx', async () => {
  const { MockFactions } = await import('./test/mockComponents.jsx');
  return { default: MockFactions };
});
vi.mock('./components/settlements/Settlements.jsx', async () => {
  const { MockSettlements } = await import('./test/mockComponents.jsx');
  return { default: MockSettlements };
});
vi.mock('./components/log/Log.jsx', async () => {
  const { MockLog } = await import('./test/mockComponents.jsx');
  return { default: MockLog };
});
vi.mock('./components/music/MusicPlayer.jsx', async () => {
  const { MockMusicPlayer } = await import('./test/mockComponents.jsx');
  return { default: MockMusicPlayer };
});
vi.mock('./components/campaign-admin/CampaignAdmin.jsx', async () => {
  const { MockCampaignAdmin } = await import('./test/mockComponents.jsx');
  return { default: MockCampaignAdmin };
});

vi.mock('./components/common/Subscriber.jsx', () => ({
  default: () => null,
}));

// --- Helpers ---

// The combat-critical fixture (bug steps 2/5): a parked death-save ladder —
// 2 failures + 1 success matured at the moment the GM reloaded.
const PARKED_BUCKET = {
  hitPoints: 143,
  currentHitPoints: 0,
  deathSaves: [false, true, false],
  deathFailures: [true, true, false],
  isDead: 0,
};

const DEFAULT_SNAPSHOT = {
  combatSummary: { round: 1, creatures: [] },
  AasimarTest: { ...PARKED_BUCKET },
};

let SNAPSHOTS;
let posts; // non-GET /api calls captured per test: { url, body }

function jsonResponse(body) {
  return { ok: true, json: () => Promise.resolve(body) };
}

async function flushEffects() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function settle() {
  for (let i = 0; i < 5; i++) await flushEffects();
}

async function selectCampaign() {
  await waitFor(() => {
    expect(screen.getByTestId('campaign-selection')).toBeInTheDocument();
  });
  await act(async () => {
    fireEvent.click(screen.getByTestId('select-campaign-btn'));
  });
  await waitFor(() => {
    expect(screen.queryByTestId('campaign-selection')).not.toBeInTheDocument();
  });
  await settle();
}

// --- Test suite ---

describe('App — enter-seam character-bucket adoption (reload must never mutate the bucket)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    SNAPSHOTS = { 'test-campaign': JSON.parse(JSON.stringify(DEFAULT_SNAPSHOT)) };
    posts = [];
    clearRuntimeState('campaign');
    clearRuntimeState('AasimarTest');
    clearRuntimeState('FeyRanger');

    _appDataRef.value = {
      abilityScores: [{ full_name: 'Strength' }],
      classes: [{ name: 'Fighter' }],
      classes2024: [{ name: 'Fighter 2024' }],
      equipment: [{ name: 'Longsword' }],
      magicItems: [{ name: 'Wand' }],
      magicItems2024: [{ name: 'Wand 2024' }],
      monsters: [],
      races: [{ name: 'Human' }],
      races2024: [{ name: 'Human 2024' }],
      spells: [{ name: 'Fireball' }],
      spells2024: [{ name: 'Fireball 2024' }],
      isLoading: false,
    };

    mockState.campaignName = 'test-campaign';
    // The roster the enter seam adopts buckets FOR (runEnter's `loaded`).
    mockState.characters = [{ name: 'AasimarTest', level: 20 }];

    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);

    Object.defineProperty(window, 'location', {
      value: { hostname: 'localhost', reload: vi.fn() },
      writable: true,
      configurable: true,
    });

    global.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (method !== 'GET') {
        posts.push({ url: String(url), body: init.body });
      }
      const match = String(url).match(/\/api\/campaigns\/([^/]+)\/change-data/);
      if (match) {
        const snap = SNAPSHOTS[decodeURIComponent(match[1])];
        return Promise.resolve(jsonResponse(snap ?? {}));
      }
      return Promise.resolve(jsonResponse({}));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('the enter seam adopts the parked character bucket into the store BEFORE any sheet can flush — every parked key survives byte-intact, POST-free', async () => {
    render(<App />);
    await selectCampaign();

    // Ordering law: the gate only opens after adoption, so by the time this
    // assertion runs (sheet mounted), the store already carries the FULL
    // parked bucket — the pre-fix window where it held nothing but the
    // just-seeded hitPoints no longer exists.
    const store = getStore('AasimarTest');
    expect(store.get('currentHitPoints')).toBe(0);
    expect(store.get('deathSaves')).toEqual([false, true, false]);
    expect(store.get('deathFailures')).toEqual([true, true, false]);
    expect(store.get('isDead')).toBe(0);
    expect(store.get('hitPoints')).toBe(143);

    // The adoption is memory-only (skipSync law): the enter seam POSTs no
    // character bucket at all.
    expect(posts.filter((p) => p.url.endsWith('/AasimarTest'))).toHaveLength(0);
  });

  it('the sheet-mount hitPoints seed on the hydrated store is a valuesEqual NO-OP — the bucket-wiping wire is never issued', async () => {
    render(<App />);
    await selectCampaign();

    // Exactly what CharSheet.jsx's mount effect does once its stats compute.
    await act(async () => {
      setRuntimeValue('AasimarTest', 'hitPoints', 143, 'test-campaign');
      await flushEffects();
    });

    // Pre-fix this POSTed {"value":{"hitPoints":143}} — a whole-bucket
    // REPLACE that evicted currentHitPoints/deathSaves/deathFailures/isDead
    // server-side. Post-fix: zero writes, bucket intact.
    expect(posts.filter((p) => p.url.endsWith('/AasimarTest'))).toHaveLength(0);
    const store = getStore('AasimarTest');
    expect(store.get('deathFailures')).toEqual([true, true, false]);
    expect(store.get('currentHitPoints')).toBe(0);
  });

  it('a seed whose value legitimately differs PATCHes the changed field — parked siblings stay server-side via the merge, nothing evicted', async () => {
    render(<App />);
    await selectCampaign();

    // Level-up face: the recomputed max differs from the stored one, so the
    // write DOES flush. Lane amended 2026-12-06 (two-tab field-merge fix,
    // bug-two-tab-char-bucket-post-reverts-acked-field-edit): it rides the
    // scoped PATCH lane as a changed-field slice — parked siblings no longer
    // need to ride the wire, because the SERVER merges the slice into its own
    // bucket and can never be evicted by an absent key (server half pinned in
    // campaigns-changedata.char-bucket-concurrent-merge.test.js). The thin-
    // bucket eviction this file regresses stays structurally impossible.
    await act(async () => {
      setRuntimeValue('AasimarTest', 'hitPoints', 150, 'test-campaign');
      await flushEffects();
    });

    const bucketPosts = posts.filter((p) => p.url.endsWith('/AasimarTest'));
    expect(bucketPosts).toHaveLength(1);
    expect(JSON.parse(bucketPosts[0].body)).toEqual({ value: { hitPoints: 150 } });
    // The local mirror still carries every parked sibling byte-intact.
    const store = getStore('AasimarTest');
    expect(store.get('hitPoints')).toBe(150);
    expect(store.get('currentHitPoints')).toBe(0);
    expect(store.get('deathSaves')).toEqual([false, true, false]);
    expect(store.get('deathFailures')).toEqual([true, true, false]);
    expect(store.get('isDead')).toBe(0);
  });

  it('the adoption JOINs the settled entry read — the seam still issues exactly ONE change-data GET', async () => {
    render(<App />);
    let changeDataGets = 0;
    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, init) => {
      const method = (init && init.method) || 'GET';
      if (String(url).includes('/change-data') && method === 'GET') changeDataGets += 1;
      return baseFetch(url, init);
    });
    await selectCampaign();

    expect(changeDataGets).toBe(1);
  });

  it('a snapshot without a character bucket seeds nothing — no phantom store is created', async () => {
    SNAPSHOTS['test-campaign'] = {};
    render(<App />);
    await selectCampaign();

    // Store absent (never created) — the sheet's own seed still owns the key.
    expect(getStore('AasimarTest').has('currentHitPoints')).toBe(false);
    expect(getStore('AasimarTest').has('hitPoints')).toBe(false);
  });

  it('the adopt marks a snapshot-absent bucket ABSENT — the mount lane issues ZERO bare-<Name> GETs and ZERO doomed PATCH probes, one creation POST instead', async () => {
    // Benign-404-noise improve (2026-12-06): cold-enter census witness — the
    // auto-mounted sheet's first bucket commit used to PATCH the absent bucket,
    // eat the server's honest 404 (red console line every QA run), then fall
    // back to the whole-mirror POST. The enter snapshot already carries the
    // existence truth (single-GET law), so the adopt marks it and the write
    // lane skips the probe entirely.
    SNAPSHOTS['test-campaign'] = {};
    const requests = [];
    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, init = {}) => {
      requests.push({ url: String(url), method: (init && init.method) || 'GET' });
      return baseFetch(url, init);
    });
    render(<App />);
    await selectCampaign();

    // Exactly what CharSheet.jsx's mount effect does once its stats compute.
    await act(async () => {
      setRuntimeValue('AasimarTest', 'hitPoints', 143, 'test-campaign');
      await flushEffects();
    });

    const bare = requests.filter((r) => r.url === '/api/campaigns/test-campaign/AasimarTest');
    expect(bare.filter((r) => r.method === 'GET')).toHaveLength(0);
    expect(bare.filter((r) => r.method === 'PATCH')).toHaveLength(0);
    expect(bare.map((r) => r.method)).toEqual(['POST']);
    // The creation body is the byte-identical whole-mirror POST the 404
    // fallback always shipped — creation semantics unchanged, only the probe
    // is gone.
    const created = posts.find((p) => p.url.endsWith('/AasimarTest'));
    expect(JSON.parse(created.body)).toEqual({ value: { hitPoints: 143 } });
  });

  it('the enter snapshot also feeds the campaign ENTRY CENSUS — a mid-session creation for an un-named key (monster sweep, __initiative__ stamp) skips the probe too (run BK)', async () => {
    // Snapshot carries AasimarTest + combatSummary as objects; 'Thug 1' and
    // '__initiative__' were never created. Pre-fix these two first writes each
    // ate the PATCH probe's honest-404 console line (one red per new key).
    SNAPSHOTS['test-campaign'] = DEFAULT_SNAPSHOT;
    clearRuntimeState('Thug 1');
    clearRuntimeState('__initiative__');
    const bucketReqs = [];
    const baseFetch = global.fetch;
    global.fetch = vi.fn((url, init = {}) => {
      bucketReqs.push({ url: String(url), method: (init && init.method) || 'GET' });
      return baseFetch(url, init);
    });
    render(<App />);
    await selectCampaign();
    bucketReqs.length = 0;

    // Monster first turn-start expiration sweep + first gate stamp + a
    // census-listed roster write, all mid-session.
    await act(async () => {
      setRuntimeValue('Thug 1', 'pendingExpirations', [], 'test-campaign');
      setRuntimeValue('__initiative__', 'lastAppliedTurnStartCreature', '1:Thug 1', 'test-campaign');
      setRuntimeValue('AasimarTest', 'gold', 42, 'test-campaign');
      await flushEffects();
    });

    const thug = bucketReqs.filter((r) => r.url === '/api/campaigns/test-campaign/Thug%201');
    expect(thug.map((r) => r.method)).toEqual(['POST']);
    const gate = bucketReqs.filter((r) => r.url === '/api/campaigns/test-campaign/__initiative__');
    expect(gate.map((r) => r.method)).toEqual(['POST']);
    // Census-proven-present roster char stays on the merge lane.
    const roster = bucketReqs.filter((r) => r.url === '/api/campaigns/test-campaign/AasimarTest');
    expect(roster.map((r) => r.method)).toEqual(['PATCH']);
    // The creations landed exactly once each, whole-mirror bytes.
    const thugPost = posts.find((p) => p.url.endsWith('/Thug%201'));
    expect(JSON.parse(thugPost.body)).toEqual({ value: { pendingExpirations: [] } });
    const gatePost = posts.find((p) => p.url.endsWith('/__initiative__'));
    expect(JSON.parse(gatePost.body)).toEqual({ value: { lastAppliedTurnStartCreature: '1:Thug 1' } });
  });
});

/**
 * Regression: bug-visitor-delegated-runner-skips-friendly-fire-confirm.
 *
 * An EB-joined monster (no character file) was absent from runEnter's
 * `loaded`, so its per-creature change-data bucket — the GM-authored
 * `selectedAllies` list — never entered the runtime mirror at the enter
 * seam. The SSE CONNECT replay that does carry it is dispatched while the
 * enter gate still holds the root mirror Subscriber unmounted (sseClient
 * keeps no late-subscriber buffer — the save-prompt replay-miss family,
 * 56d2db595), so a fresh delegated-runner (LAN) tab read
 * getAllyList(monster) as self-only: arming a LISTED ally bypassed the
 * Friendly Fire confirm fail-open (witnessed live 2026-12-02 run P: the
 * GM tab raises #friendly-fire-confirm-title, the runner tab writes
 * combatSummary.targetName on the first shot), and the monster stat modal
 * showed "Allies (1)" against the server's 16-name list. The GM tab only
 * looked correct because its OWN editor write hydrated its mirror.
 *
 * The fix adopts every present board row's server bucket through the same
 * enter-seam lane as the roster (memory-only set-if-absent, zero extra
 * GETs) so the FF gate, the Allies badge, and the allegiance lanes read
 * one truth on EVERY tab. Second-Twin synthetic rows are skipped (they
 * keep no bucket of their own — the ST candidate-list law).
 */
describe('App — enter-seam board-creature bucket adoption (delegated runner sees the ally list)', () => {
  const GOBLIN_ALLIES = ['Goblin', 'AasimarTest', 'FeyRanger', 'ElderPaladin'];

  beforeEach(() => {
    // Goblin + twin stores are outside the outer harness's clear list.
    clearRuntimeState('Goblin');
    clearRuntimeState('AasimarTest (Second Turn)');
    SNAPSHOTS['test-campaign'] = {
      combatSummary: {
        round: 1,
        creatures: [
          { name: 'AasimarTest', type: 'player' },
          { name: 'Goblin', type: 'npc', controller: 'AasimarTest' },
        ],
      },
      AasimarTest: { hitPoints: 50 },
      Goblin: { selectedAllies: [...GOBLIN_ALLIES] },
    };
  });

  it('a fresh entering tab adopts the monster\u2019s selectedAllies bucket before the gate opens — the FF gate premise holds on the runner lane', async () => {
    render(<App />);
    await selectCampaign();

    // getAllyList (src/hooks/useAllySelection.js, the isFriendlyFireTarget
    // predicate's ONLY data source) now resolves the stored 16-style list
    // instead of the [creatureName] self-only fallback: arming AasimarTest
    // on any tab routes through the friendly-fire confirm gate.
    expect(hasRuntimeValue('Goblin', 'selectedAllies')).toBe(true);
    expect(getRuntimeValue('Goblin', 'selectedAllies')).toEqual(GOBLIN_ALLIES);
    expect(getAllyList('Goblin')).toEqual(GOBLIN_ALLIES);
    expect(getAllyList('Goblin')).toContain('AasimarTest');

    // Adoption is memory-only (skipSync law): the runner tab never re-POSTs
    // the bucket it merely read.
    expect(posts.filter((p) => p.url.endsWith('/Goblin'))).toHaveLength(0);
  });

  it('a board row whose bucket the server does not hold materializes nothing — no phantom monster store', async () => {
    delete SNAPSHOTS['test-campaign'].Goblin;
    render(<App />);
    await selectCampaign();

    // The unconfigured monster keeps getAllyList's honest self-only default
    // (no editor-confirmed list exists yet — arming any target is silent by
    // design until the GM confirms allies).
    expect(hasRuntimeValue('Goblin', 'selectedAllies')).toBe(false);
    expect(getAllyList('Goblin')).toEqual(['Goblin']);
  });

  it('Second-Twin synthetic rows are skipped — the adoption never materializes a phantom (Second Turn) store', async () => {
    SNAPSHOTS['test-campaign'].combatSummary.creatures.push({
      name: 'AasimarTest (Second Turn)',
      type: 'player',
      secondTurn: true,
      holderName: 'AasimarTest',
    });
    render(<App />);
    await selectCampaign();

    expect(getAllStoreKeys()).not.toContain('AasimarTest (Second Turn)');
    // The holder's own bucket lane (roster + normal row) is untouched.
    expect(getStore('AasimarTest').has('hitPoints')).toBe(true);
  });

  it('adoption is set-if-absent — a locally-authored ally list is never clobbered by a re-select', async () => {
    render(<App />);
    await selectCampaign();
    expect(getRuntimeValue('Goblin', 'selectedAllies')).toEqual(GOBLIN_ALLIES);

    // The GM edits allies on this very tab (the write that hydrates the
    // author's mirror); a same-campaign re-select must keep the local bytes
    // — the same mirror law the roster lane follows (re-select keeps live
    // character bytes).
    setRuntimeValue('Goblin', 'selectedAllies', ['Goblin'], 'test-campaign');
    fireEvent.click(screen.getByTestId('back-to-campaigns-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('campaign-selection')).toBeInTheDocument();
    });
    await selectCampaign();

    expect(getRuntimeValue('Goblin', 'selectedAllies')).toEqual(['Goblin']);
  });
});
