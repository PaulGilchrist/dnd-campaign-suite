// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Regression: bug-reload-sheet-mount-seed-wipes-auto-mounted-chars-runtime-bucket.
 *
 * After a reload + re-select, the auto-mounted sheet's mount seed
 * (CharSheet's setRuntimeValue(name, 'hitPoints', max)) serialized
 * Object.fromEntries(store) from a FRESHLY-EVICTED, never-hydrated character
 * store — a one-key body the server treated as a WHOLE-BUCKET REPLACE,
 * silently evicting every parked runtime key (currentHitPoints, gold,
 * death-saves) from the SERVER bucket.
 *
 * The fix is the enter-seam ORDERING LAW: runEnter adopts every roster
 * character's server bucket from the ONE entry snapshot (adoptCharBuckets-
 * FromEntry → seedCharServerKeys, memory-only set-if-absent, zero extra GETs)
 * BEFORE the gate opens, so no sheet-mount seed can ever flush a partially-
 * hydrated store. The same walk feeds the entry-bucket census (known-absent
 * keys skip the doomed PATCH probe) and adopts every board-creature bucket
 * (second describe below).
 *
 * Pins (App-level wiring only — the wire shapes themselves are pinned in
 * hooks/runtime/useRuntimeState.charBucketWrites.test.js):
 *  - after the enter seam the store holds EVERY parked server key byte-intact
 *    (the adoption precedes any sheet mount), POST-free, on exactly ONE
 *    change-data GET;
 *  - the sheet-mount seed on the adopted store is a valuesEqual NO-OP (the
 *    bucket-wiping wire is never issued); a legitimately different value
 *    PATCHes only the changed field;
 *  - a snapshot without a character bucket seeds nothing (no phantom store)
 *    and the first seed rides ONE creation POST with zero probe traffic;
 *  - the census is fed by the snapshot: mid-session creations for keys the
 *    census never saw skip the probe; census-listed keys keep the PATCH lane.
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

const CAMPAIGN = 'test-campaign';

let SNAPSHOTS;
let requests; // EVERY fetch captured per test: { url, method, body }

function jsonResponse(body) {
  return { ok: true, json: () => Promise.resolve(body) };
}

const bucketReqs = (name) =>
  requests.filter((r) => r.url === `/api/campaigns/${CAMPAIGN}/${encodeURIComponent(name)}`);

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

// Exactly what CharSheet.jsx's mount effect does once its stats compute.
async function sheetSeed(key, value) {
  await act(async () => {
    setRuntimeValue('AasimarTest', key, value, CAMPAIGN);
    await flushEffects();
  });
}

// --- Shared harness (both describes enter through this ONE lane) ---

beforeEach(() => {
  vi.clearAllMocks();
  SNAPSHOTS = { [CAMPAIGN]: JSON.parse(JSON.stringify(DEFAULT_SNAPSHOT)) };
  requests = [];

  for (const name of ['campaign', 'AasimarTest', 'FeyRanger', 'Goblin', 'AasimarTest (Second Turn)', 'Thug 1', '__initiative__']) {
    clearRuntimeState(name);
  }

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

  mockState.campaignName = CAMPAIGN;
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
    requests.push({ url: String(url), method, body: init.body });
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

// --- Test suite ---

describe('App — enter-seam character-bucket adoption (reload must never mutate the bucket)', () => {
  it('the enter seam adopts the parked bucket BEFORE any sheet can flush — every key survives byte-intact, POST-free, on exactly ONE change-data GET', async () => {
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

    // The adoption is memory-only (skipSync law) and JOINS the settled entry
    // read: the seam issues exactly ONE change-data GET and never POSTs the
    // character bucket it merely read.
    expect(requests.filter((r) => r.url.includes('/change-data'))).toHaveLength(1);
    expect(bucketReqs('AasimarTest').filter((r) => r.method !== 'GET')).toHaveLength(0);
  });

  it('the sheet-mount seed on the adopted store is a valuesEqual NO-OP; a legitimately different value PATCHes only the changed field — parked siblings stay', async () => {
    render(<App />);
    await selectCampaign();

    // Pre-fix this POSTed {"value":{"hitPoints":143}} — a whole-bucket
    // REPLACE that evicted currentHitPoints/deathSaves/deathFailures/isDead
    // server-side. Post-fix the adopted value matches the seed, so the
    // valuesEqual short-circuit means zero writes, bucket intact.
    await sheetSeed('hitPoints', 143);
    expect(bucketReqs('AasimarTest')).toHaveLength(0);
    expect(getStore('AasimarTest').get('deathFailures')).toEqual([true, true, false]);
    expect(getStore('AasimarTest').get('currentHitPoints')).toBe(0);

    // Level-up face: the recomputed max DIFFERS from the stored one, so the
    // write DOES flush — as the scoped changed-field PATCH (server merges the
    // slice; the thin-bucket eviction this file regresses stays structurally
    // impossible) and the local mirror keeps every parked sibling.
    await sheetSeed('hitPoints', 150);
    const bucket = bucketReqs('AasimarTest');
    expect(bucket.map((r) => r.method)).toEqual(['PATCH']);
    expect(JSON.parse(bucket[0].body)).toEqual({ value: { hitPoints: 150 } });
    const store = getStore('AasimarTest');
    expect(store.get('hitPoints')).toBe(150);
    expect(store.get('currentHitPoints')).toBe(0);
    expect(store.get('deathSaves')).toEqual([false, true, false]);
    expect(store.get('deathFailures')).toEqual([true, true, false]);
    expect(store.get('isDead')).toBe(0);
  });

  it('a snapshot that holds no character bucket seeds nothing — no phantom store, and the first seed rides ONE creation POST with zero probe GETs/PATCHes', async () => {
    // Benign-404-noise improve (2026-12-06): cold-enter census witness — the
    // auto-mounted sheet's first bucket commit used to PATCH the absent
    // bucket, eat the server's honest 404, then fall back to the whole-
    // mirror POST. The enter snapshot carries the existence truth
    // (single-GET law), so the adopt marks it and the write lane skips the
    // probe entirely.
    SNAPSHOTS[CAMPAIGN] = {};
    render(<App />);
    await selectCampaign();

    // Store absent (never created) — the sheet's own seed still owns the key.
    expect(getStore('AasimarTest').has('currentHitPoints')).toBe(false);
    expect(getStore('AasimarTest').has('hitPoints')).toBe(false);

    await sheetSeed('hitPoints', 143);

    expect(bucketReqs('AasimarTest').map((r) => r.method)).toEqual(['POST']);
    // The creation body is the byte-identical whole-mirror POST the 404
    // fallback always shipped — creation semantics unchanged, only the probe
    // is gone.
    expect(JSON.parse(requests.find((r) => r.method === 'POST' && r.url.endsWith('/AasimarTest')).body))
      .toEqual({ value: { hitPoints: 143 } });
  });

  it('the entry census is fed by the snapshot — mid-session creations for never-seen keys (monster sweep, gate stamp) skip the probe; a census-listed key keeps the PATCH lane', async () => {
    // Snapshot carries AasimarTest + combatSummary as objects; 'Thug 1' and
    // '__initiative__' were never created. Pre-fix these first writes each
    // ate the PATCH probe's honest-404 console line (one red per new key).
    render(<App />);
    await selectCampaign();
    requests.length = 0;

    // Monster first turn-start expiration sweep + first gate stamp + a
    // census-listed roster write, all mid-session.
    await act(async () => {
      setRuntimeValue('Thug 1', 'pendingExpirations', [], CAMPAIGN);
      setRuntimeValue('__initiative__', 'lastAppliedTurnStartCreature', '1:Thug 1', CAMPAIGN);
      setRuntimeValue('AasimarTest', 'gold', 42, CAMPAIGN);
      await flushEffects();
    });

    // Census-absent keys: creations landed exactly once each, no probe.
    expect(bucketReqs('Thug 1').map((r) => r.method)).toEqual(['POST']);
    expect(bucketReqs('__initiative__').map((r) => r.method)).toEqual(['POST']);
    // Census-proven-present roster char stays on the merge lane.
    expect(bucketReqs('AasimarTest').map((r) => r.method)).toEqual(['PATCH']);
  });
});

/**
 * Regression: bug-visitor-delegated-runner-skips-friendly-fire-confirm.
 *
 * An EB-joined monster (no character file) was absent from runEnter's
 * `loaded`, so its per-creature change-data bucket — the GM-authored
 * `selectedAllies` list — never entered the runtime mirror at the enter
 * seam. The SSE CONNECT replay that does carry it is dispatched while the
 * enter gate still holds the root mirror Subscriber unmounted, so a fresh
 * delegated-runner (LAN) tab read getAllyList(monster) as self-only: arming
 * a LISTED ally bypassed the Friendly Fire confirm fail-open. The fix adopts
 * every present board row's server bucket through the same enter-seam lane
 * as the roster. Second-Twin synthetic rows are skipped (they keep no bucket
 * of their own — the ST candidate-list law).
 */
describe('App — enter-seam board-creature bucket adoption (delegated runner sees the ally list)', () => {
  const GOBLIN_ALLIES = ['Goblin', 'AasimarTest', 'FeyRanger', 'ElderPaladin'];

  beforeEach(() => {
    SNAPSHOTS[CAMPAIGN] = {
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

  it('a fresh entering tab adopts the monster’s selectedAllies bucket before the gate opens — the FF gate premise holds on the runner lane', async () => {
    render(<App />);
    await selectCampaign();

    // getAllyList (src/hooks/useAllySelection.js, the isFriendlyFireTarget
    // predicate's ONLY data source) now resolves the stored list instead of
    // the [creatureName] self-only fallback: arming AasimarTest on any tab
    // routes through the friendly-fire confirm gate.
    expect(hasRuntimeValue('Goblin', 'selectedAllies')).toBe(true);
    expect(getRuntimeValue('Goblin', 'selectedAllies')).toEqual(GOBLIN_ALLIES);
    expect(getAllyList('Goblin')).toEqual(GOBLIN_ALLIES);

    // Adoption is memory-only (skipSync law): the runner tab never re-POSTs
    // the bucket it merely read.
    expect(bucketReqs('Goblin')).toHaveLength(0);
  });

  it('a board row the server holds no bucket for AND Second-Twin synthetic rows materialize nothing — no phantom stores; the holder’s own lane is untouched', async () => {
    // The Goblin row is present but its server bucket is absent (unconfigured
    // monster); the Second-Twin row is synthetic (state lives under the
    // holder). Neither may materialize a store.
    delete SNAPSHOTS[CAMPAIGN].Goblin;
    SNAPSHOTS[CAMPAIGN].combatSummary.creatures.push({
      name: 'AasimarTest (Second Turn)',
      type: 'player',
      secondTurn: true,
      holderName: 'AasimarTest',
    });
    render(<App />);
    await selectCampaign();

    // The unconfigured monster keeps getAllyList's honest self-only default.
    expect(hasRuntimeValue('Goblin', 'selectedAllies')).toBe(false);
    expect(getAllyList('Goblin')).toEqual(['Goblin']);
    expect(getAllStoreKeys()).not.toContain('AasimarTest (Second Turn)');
    // The holder's own bucket lane (roster + normal row) is adopted normally.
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
    setRuntimeValue('Goblin', 'selectedAllies', ['Goblin'], CAMPAIGN);
    fireEvent.click(screen.getByTestId('back-to-campaigns-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('campaign-selection')).toBeInTheDocument();
    });
    await selectCampaign();

    expect(getRuntimeValue('Goblin', 'selectedAllies')).toEqual(['Goblin']);
  });
});
