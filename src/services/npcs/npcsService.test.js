// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: npcsService.js — the ONLY verifier of /api/campaigns/:c/npcs CRUD transport (exact-if-fetch #1010).
// Split (owner #1180): npcGenerator.test.js owns /data/* transport; npcFormUtils.test.js owns form
// defaults (#1179); npcCombatService.test.js owns initiative (#1178); every consumer mocks this
// module — real transport is pinned here and nowhere else.
// Every fetch pins method+URL+body bytes; every mock loud-decoys on extra calls (#1166).
// Server-envelope citations (real bytes from server/routes/npcs.js + server/utils/jsonEntityCrud.js,
// anchored by function name — line refs drift):
//   PUT    /npcs/:name  200 { success:true, npc } (PUT upsert handler) | 400 guards: name
//                       required / name collision / bestiaryNameError (custom-NPC invariant, @app)
//   GET    /npcs        200 { npcs:[...] } (responseWrapper — NOT a bare array)
//   POST   /npcs        200 { success:true } | 400 'Expected an array for npcs' | 400 validateList
//   DELETE /npcs/:id    200 { success:true } | 404 { error:'NPC not found' } (missing file/row)
//   GET    /npcs/:id    — client export loadNPC DELETED #1181: zero prod callers (fresh census).
//   GET    /npcs/board  200 { npcs:[...] } whitelisted chip rows; the client UNWRAPS to a bare
//                       array (Array.isArray guard → []) — the ONE export that does not pass the
//                       envelope through (usePoiStoryData sets lanes.npcs from the resolved value).
// Custom-NPC invariant: the service has NO bestiary-specific code — the server's plain-English
// bestiaryNameError 400 rides the generic !response.ok relay pinned in the error table; the
// template bytes themselves are owned by bestiaryNameGuard.test.js (byte-identical pin).
// Pass-through honesty: loadNPCs/saveNPCs/deleteNPC resolve the FULL wrapped envelope (consumers
// unpack .npcs in Initiative/Sessions; NPCs.jsx unwraps saveNPC's PUT .npc) — pinned here.
// Console lane split: a flagged 409 conflict is a benign rejected edit (the editor banner +
// "Reload list" affordance own user feedback) -> console.warn, NEVER console.error; genuine
// failures stay red. No wall-clock (#app): zero timers. Source console.error in catches silenced,
// not asserted (#app).
// 2026-12-11 pass: added the loadNpcBoard lane (only untested export); folded the guard lane +
// standalone unflagged-conflict + network-console rows into their tables (same code branch);
// citations re-anchored by function name.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadNPCs, loadNpcBoard, saveNPCs, deleteNPC, saveNPC } from './npcsService.js';

// ─── Fixtures (plausible editor body — cleanNPCData shape, npcFormUtils.js) ──

const CUSTOM_NPC = {
  name: 'Bram Ironhand', race: 'Dwarf', classRole: 'Warrior', attitude: 'Friendly',
  appearance: 'Stocky', personality: 'Brave', goals: 'Wealth', secrets: 'None',
  tags: 'smith', notes: '', armorClass: 16, hitPoints: '20', hitDice: '',
  speed: { walk: '25 ft.' }, imagePath: '',
};

// ─── Helpers ────────────────────────────────────────────────────────────────

const CT = { 'Content-Type': 'application/json' };

// Mock consumed-in-order; extra calls throw loudly (decoy — no silent over-fetch, #1166).
function fetchQueue(...responses) {
  const mock = vi.fn(() => {
    throw new Error('UNEXPECTED extra fetch — more transport calls than pinned');
  });
  responses.forEach((r) => mock.mockResolvedValueOnce(r));
  return mock;
}

const ok = (body) => ({ ok: true, json: async () => body });
const err = (body) => ({ ok: false, json: async () => body });

beforeEach(() => {
  // Source console.errors in every catch — silenced diagnostics, messages pinned via re-throws (#app).
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  // Intact-state teardown (#1007/#1161): unstubAllGlobals also clears the fetch stub
  // (restoreAllMocks alone leaks the global fetch override — fixed here).
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('exact fetch transport + real server envelopes', () => {
  // `result` defaults to the envelope (pass-through exports); loadNpcBoard is the sole unwrapper.
  it.each([
    {
      label: 'saveNPC: PUT full URL bytes, resolves wrapped PUT envelope',
      invoke: (c) => saveNPC(c, CUSTOM_NPC),
      url: '/api/campaigns/test-campaign/npcs/Bram%20Ironhand',
      opts: { method: 'PUT', headers: CT, body: JSON.stringify(CUSTOM_NPC) },
      envelope: { success: true, npc: CUSTOM_NPC },
    },
    {
      label: 'saveNPC rename: URL pins oldName, body byte-pins newName, %20/%26 encoded',
      invoke: (c) => saveNPC(c, { ...CUSTOM_NPC, name: 'Bram & Sons' }, 'Bram Ironhand'),
      url: '/api/campaigns/test-campaign/npcs/Bram%20Ironhand',
      opts: { method: 'PUT', headers: CT, body: JSON.stringify({ ...CUSTOM_NPC, name: 'Bram & Sons' }) },
      envelope: { success: true, npc: { ...CUSTOM_NPC, name: 'Bram & Sons' } },
    },
    {
      label: 'loadNPCs: GET collection, resolves WRAPPED { npcs:[...] } (not a bare array)',
      invoke: (c) => loadNPCs(c),
      url: '/api/campaigns/test-campaign/npcs',
      opts: { method: 'GET', headers: CT },
      envelope: { npcs: [CUSTOM_NPC] },
    },
    {
      label: 'loadNpcBoard: GET /npcs/board UNWRAPS to the bare array (chip-board contract)',
      invoke: (c) => loadNpcBoard(c),
      url: '/api/campaigns/test-campaign/npcs/board',
      opts: { method: 'GET', headers: CT },
      envelope: { npcs: [CUSTOM_NPC] },
      result: [CUSTOM_NPC],
    },
    {
      label: 'loadNpcBoard: non-array body degrades to [] (popover lanes never crash)',
      invoke: (c) => loadNpcBoard(c),
      url: '/api/campaigns/test-campaign/npcs/board',
      opts: { method: 'GET', headers: CT },
      envelope: {},
      result: [],
    },
    {
      label: 'saveNPCs: POST exact { npcs } body bytes, resolves { success:true }',
      invoke: (c) => saveNPCs(c, [CUSTOM_NPC]),
      url: '/api/campaigns/test-campaign/npcs',
      opts: { method: 'POST', headers: CT, body: JSON.stringify({ npcs: [CUSTOM_NPC] }) },
      envelope: { success: true },
    },
    {
      label: 'deleteNPC: DELETE exact opts — no headers, no body',
      invoke: (c) => deleteNPC(c, 'Bram Ironhand'),
      url: '/api/campaigns/test-campaign/npcs/Bram%20Ironhand',
      opts: { method: 'DELETE' },
      envelope: { success: true },
    },
  ])('$label', async ({ invoke, url, opts, envelope, result }) => {
    const fetchMock = fetchQueue(ok(envelope));
    vi.stubGlobal('fetch', fetchMock);

    const resolved = await invoke('test-campaign');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(url, opts);
    expect(resolved).toEqual(result ?? envelope);
  });
});

describe('error lane: server bytes verbatim, then || fallback, per export', () => {
  // Two pinned failed fetches per row: the server error field surfaces verbatim,
  // error-less JSON lands on the client's generic fallback string (#959). The
  // custom-NPC bestiary 400 rides this same generic relay (the service has no
  // bestiary code); its template bytes are pinned in bestiaryNameGuard.test.js.
  it.each([
    {
      label: 'saveNPC',
      invoke: (c) => saveNPC(c, CUSTOM_NPC),
      serverError: { error: 'Failed to update NPC' }, // PUT handler -> asyncHandler 500
      fallback: 'Failed to save NPC',
    },
    {
      label: 'loadNPCs',
      invoke: (c) => loadNPCs(c),
      serverError: { error: 'Failed to read NPCs' }, // list GET catch
      fallback: 'Failed to load NPCs',
    },
    {
      label: 'loadNpcBoard',
      invoke: (c) => loadNpcBoard(c),
      serverError: { error: 'Internal server error' }, // asyncHandler 500 fallback copy
      fallback: 'Failed to load NPC board',
    },
    {
      label: 'saveNPCs',
      invoke: (c) => saveNPCs(c, []),
      serverError: { error: 'Expected an array for npcs' }, // POST array guard
      fallback: 'Failed to save NPCs',
    },
    {
      label: 'deleteNPC',
      invoke: (c) => deleteNPC(c, 'Bram Ironhand'),
      serverError: { error: 'NPC not found' }, // 404 (missing file/row)
      fallback: 'Failed to delete NPC',
    },
  ])('$label: error field verbatim, error-less JSON -> generic fallback', async ({ invoke, serverError, fallback }) => {
    const fetchMock = fetchQueue(err(serverError), err({}));
    vi.stubGlobal('fetch', fetchMock);

    await expect(invoke('test-campaign')).rejects.toThrow(serverError.error);
    await expect(invoke('test-campaign')).rejects.toThrow(fallback);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('every export propagates a network rejection unmodified', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('ENOTFOUND'))));

    await Promise.all([
      expect(saveNPC('test-campaign', CUSTOM_NPC)).rejects.toThrow('ENOTFOUND'),
      expect(loadNPCs('test-campaign')).rejects.toThrow('ENOTFOUND'),
      expect(loadNpcBoard('test-campaign')).rejects.toThrow('ENOTFOUND'),
      expect(saveNPCs('test-campaign', [])).rejects.toThrow('ENOTFOUND'),
      expect(deleteNPC('test-campaign', 'Bram Ironhand')).rejects.toThrow('ENOTFOUND'),
    ]);
  });
});

// ─── Console lane split ─────────────────────────────────────────────────────
// A handled 409 concurrent-edit conflict is a benign rejected edit — the
// editor banner + "Reload list" affordance owns user feedback, so it must
// land on console.warn, NEVER the red console.error channel. Genuine save
// failures (5xx, network rejection) keep logging at error. Network rejections
// take the same falsy-conflict else-branch pinned below (propagation is pinned
// in the error lane), so no separate network console row is needed.
describe('409 console lane split: conflict -> warn, genuine failure -> error', () => {
  // conflictErrorBody() bytes — PUT lane's noun 'NPC' + the decoded row name.
  const CONFLICT_MESSAGE =
    'NPC "Bram Ironhand" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';
  const conflictBody = { error: CONFLICT_MESSAGE, conflict: true };

  it.each([
    { label: 'saveNPC (PUT lane)', invoke: (c) => saveNPC(c, CUSTOM_NPC) },
    { label: 'saveNPCs (POST lane)', invoke: (c) => saveNPCs(c, [CUSTOM_NPC]) },
  ])('$label: flagged 409 conflict -> warn only, err.conflict=true', async ({ invoke }) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', fetchQueue(err(conflictBody)));

    const thrown = await invoke('test-campaign').catch((e) => e);

    expect(thrown).toBeInstanceOf(Error);
    expect(thrown.message).toBe(CONFLICT_MESSAGE);
    expect(thrown.conflict).toBe(true); // banner's Reload-list discriminator
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Concurrent-edit conflict saving NPC'),
      CONFLICT_MESSAGE
    );
    expect(warnSpy).toHaveBeenCalledTimes(1); // single warn per rejected save
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'saveNPC', invoke: (c) => saveNPC(c, CUSTOM_NPC), errorBody: { error: 'Failed to update NPC' } },
    { label: 'saveNPCs', invoke: (c) => saveNPCs(c, [CUSTOM_NPC]), errorBody: { error: 'Failed to save NPCs' } },
    // Only the sanctioned `conflict === true` byte routes to warn — an
    // explicit false (conflict-shaped message or not) stays red.
    { label: 'saveNPC unflagged', invoke: (c) => saveNPC(c, CUSTOM_NPC), errorBody: { error: 'Conflict-ish but unflagged', conflict: false } },
  ])('$label: unflagged failure -> error only, no warn, err.conflict=false', async ({ invoke, errorBody }) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', fetchQueue(err(errorBody)));

    const thrown = await invoke('test-campaign').catch((e) => e);

    expect(thrown).toBeInstanceOf(Error);
    expect(thrown.message).toBe(errorBody.error);
    expect(thrown.conflict).toBe(false);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Error saving NPC'), thrown);
    expect(warnSpy).not.toHaveBeenCalled();
  });
});