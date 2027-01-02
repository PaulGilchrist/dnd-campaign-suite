// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:12:21
/**
 * Skeleton-row HP re-bake at the campaign ENTER seam and at stats hydration
 * (backlog 2026-12-04 heal descent, owner ruling "re-bake route").
 *
 * The enter-seam fallback bake runs against the RAW roster files (no
 * computedStats yet), so it used to persist `1/1` skeleton player rows that
 * never moved: GET /:c/combatSummary showed currentHp 1 on every player row
 * while every sheet/picker showed true bucket HP — the fuel of the
 * interleave family filed as bug-heal-picker-interleaved-hp-pair. Laws
 * pinned here:
 *  - the enter-seam fallback bake re-bakes bucket-first: adopted server
 *    buckets beat roster stats beat the `|| 1` last resort (one POST);
 *  - a stored skeleton board is re-baked from the adopted buckets when the
 *    bucket truth is already server-side at select;
 *  - the stats-hydration effect re-bakes a persisted skeleton ONCE when
 *    computedCharacters land, riding the storage.set bake lane, with zero
 *    character-bucket writes;
 *  - no truth at all ⇒ the skeleton stands and NOTHING re-POSTs (one-shot
 *    write census);
 *  - the hydration re-bake is GM-origin only (Initiative authoring law).
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import App from './App.jsx';

import { mockState } from './test/appTestState.js';
import { clearRuntimeState } from './hooks/runtime/useRuntimeState.js';
import storage from './services/ui/storage.js';
import { getCombatSummary, loadCombatSummary, setCombatSummaryCache } from './services/encounters/combatData.js';

// --- Core mocks (harness parity with App.enter-seam-bucket-adopt.test.jsx) ---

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
    patch: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock('./services/encounters/combatData.js', async () => ({
  loadCombatSummary: vi.fn(() => Promise.resolve(null)),
  setCombatSummaryCache: vi.fn(),
  getCombatSummary: vi.fn(() => null),
  getActiveCreatureName: vi.fn(() => null),
  loadActiveCreatureName: vi.fn(async () => null),
  getCurrentCombatRound: vi.fn(() => 1),
}));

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

// Hydration seam: the rules engine resolves AFTER the enter-seam bake, so
// the raw roster the select callback carries has no computedStats — the
// enriched characters appear only when this mock's promise settles.
const STATS = { hitPoints: 143, currentHitPoints: 90 };
const _statsRef = { impl: async () => STATS, calls: 0 };

vi.mock('./services/rules/rulesFactory.js', () => ({
  default: {
    getPlayerStats: async (args) => {
      _statsRef.calls += 1;
      return _statsRef.impl(args);
    },
  },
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
vi.mock('./components/sound/SoundPlayer.jsx', async () => {
  const { MockSoundPlayer } = await import('./test/mockComponents.jsx');
  return { default: MockSoundPlayer };
});
vi.mock('./components/campaign-admin/CampaignAdmin.jsx', async () => {
  const { MockCampaignAdmin } = await import('./test/mockComponents.jsx');
  return { default: MockCampaignAdmin };
});

vi.mock('./components/common/Subscriber.jsx', () => ({
  default: () => null,
}));

// --- Helpers ---

const appDataRef = { value: null };
vi.mock('./hooks/runtime/useAppData.js', () => ({
  default: vi.fn(() => appDataRef.value),
}));

let SNAPSHOTS;
let posts; // every /api call captured per test: { url, method, body }

function jsonResponse(body) {
  return { ok: true, json: () => Promise.resolve(body) };
}

async function flushEffects() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function settle() {
  for (let i = 0; i < 6; i++) await flushEffects();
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

const boardWrites = () =>
  storage.set.mock.calls.filter(([key]) => key === 'combatSummary');

describe('App — skeleton HP re-bake (enter seam + stats hydration)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    SNAPSHOTS = { 'test-campaign': {} };
    posts = [];
    _statsRef.calls = 0;
    _statsRef.impl = async () => STATS;
    clearRuntimeState('campaign');
    clearRuntimeState('AasimarTest');

    // The enter seam and the hydration hook share the ONE combatData cache
    // lane: mirror every setCombatSummaryCache into getCombatSummary so the
    // hook re-bakes exactly what the seam baked.
    let cache = null;
    setCombatSummaryCache.mockImplementation((summary) => { cache = summary; });
    getCombatSummary.mockImplementation(() => cache);
    loadCombatSummary.mockResolvedValue(null);

    _appData();

    mockState.campaignName = 'test-campaign';
    // RAW roster file shape: no computedStats, no hp — the fingerprint of the
    // select-baked 1/1 skeleton.
    mockState.characters = [{ name: 'AasimarTest', level: 20, rules: '5e' }];

    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);

    Object.defineProperty(window, 'location', {
      value: { hostname: 'localhost', reload: vi.fn() },
      writable: true,
      configurable: true,
    });

    global.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      posts.push({ url: String(url), method, body: init.body });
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

  it('fresh boot with no HP truth: the select bake persists the 1/1 skeleton and NOTHING re-POSTs (one-shot)', async () => {
    _statsRef.impl = async () => { throw new Error('no stats'); };
    await renderAndSelect();

    // Seam lane: skeleton baked once (|| 1 last resort — no truth exists).
    expect(boardWrites()).toHaveLength(1);
    expect(boardWrites()[0][1].creatures).toEqual([
      { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 },
    ]);

    // Hydration failed ⇒ no truth ⇒ the hook must NOT re-POST a fake fix.
    // (The lane genuinely RAN — stats were attempted — so the silence below
    // is an honest no-truth refusal, not a lane that never fired.)
    await settle();
    expect(_statsRef.calls).toBeGreaterThan(0);
    expect(boardWrites()).toHaveLength(1);
    // And no character bucket is ever authored by this lane.
    expect(posts.filter((p) => p.method === 'POST' && /\/AasimarTest$/.test(p.url))).toHaveLength(0);
  });

  it('stats hydrate: the persisted skeleton is re-baked ONCE to the true HP through the storage.set lane', async () => {
    await renderAndSelect();

    // Write 1 = the select-baked 1/1 skeleton (no truth yet); write 2 = the
    // one-shot hydration re-bake carrying the computedStats.
    await waitFor(() => {
      expect(boardWrites().length).toBeGreaterThanOrEqual(2);
    });
    expect(boardWrites()[0][1].creatures).toEqual([
      { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 },
    ]);
    const rebaked = boardWrites()[boardWrites().length - 1][1];
    expect(rebaked.creatures).toEqual([
      { name: 'AasimarTest', type: 'player', currentHp: 90, maxHp: 143 },
    ]);
    // The local mirror adopts the same bytes (skipSync law — no re-POST loop).
    expect(getCombatSummary('test-campaign')).toBe(rebaked);

    // One-shot: exactly one hydration re-bake, further settling adds nothing.
    await settle();
    expect(boardWrites()).toHaveLength(2);
    expect(posts.filter((p) => p.method === 'POST' && /\/AasimarTest$/.test(p.url))).toHaveLength(0);
  });

  it('adopted buckets beat roster stats on a stored skeleton board (cs branch, one POST)', async () => {
    loadCombatSummary.mockResolvedValue({
      round: 1,
      activeCreatureName: 'AasimarTest',
      creatures: [{ name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 }],
    });
    SNAPSHOTS['test-campaign'] = {
      AasimarTest: { currentHitPoints: 41, hitPoints: 143 },
    };
    await renderAndSelect();

    // The enter seam adopts the bucket BEFORE the board lanes and re-bakes
    // the stored skeleton in ONE POST; the hydration hook then finds no
    // skeleton and stays silent (no double-POST).
    const writes = boardWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0][1].creatures).toEqual([
      { name: 'AasimarTest', type: 'player', currentHp: 41, maxHp: 143 },
    ]);
    // Turn state rides unchanged (row-only rewrite).
    expect(writes[0][1].round).toBe(1);
    expect(writes[0][1].activeCreatureName).toBe('AasimarTest');
    await settle();
    expect(boardWrites()).toHaveLength(1);
  });

  it('fresh boot over an existing bucket: the select bake writes the truth, never the skeleton', async () => {
    SNAPSHOTS['test-campaign'] = { AasimarTest: { hitPoints: 143 } };
    await renderAndSelect();

    // Adoption precedes the board lanes (ordering law) → the fallback bake
    // bakes 143/143 directly (thin bucket: hitPoints resolves BOTH halves).
    const writes = boardWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0][1].creatures).toEqual([
      { name: 'AasimarTest', type: 'player', currentHp: 143, maxHp: 143 },
    ]);
    await settle();
    expect(boardWrites()).toHaveLength(1);
  });

  it('a visitor-origin tab mirrors but never authors: the hydration re-bake is GM-only', async () => {
    Object.defineProperty(window, 'location', {
      value: { hostname: '10.0.0.7', reload: vi.fn() },
      writable: true,
      configurable: true,
    });
    await renderAndSelect();

    // The enter-seam skeleton bake is status-quo on every tab; the hydration
    // re-bake lane stays silent on a visitor tab (authoring law). Truth WAS
    // available (stats hydrated) — the silence is the origin gate, not a
    // missing-truth no-op.
    expect(boardWrites()).toHaveLength(1);
    await settle();
    expect(_statsRef.calls).toBeGreaterThan(0);
    expect(boardWrites()).toHaveLength(1);
    expect(boardWrites()[0][1].creatures[0]).toMatchObject({ currentHp: 1, maxHp: 1 });
  });
});

async function renderAndSelect() {
  render(<App />);
  await selectCampaign();
}

function _appData() {
  // useAppData double (harness parity).
  appDataRef.value = {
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
}
