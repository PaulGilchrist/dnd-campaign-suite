// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * questsService — client-side fetch contract for the campaign-quests family.
 *
 * Lane of the services/campaign/ block (campaignService opener #1857,
 * factionsService precedent #1860, notesService precedent #1862): per-test
 * fetch-spied, fail-loud default (unmocked fetch throws — never live, per
 * campaign lockdown), full-shape RequestInit censuses via toEqual (no masked
 * objectContaining bodies), every error path pins exactly ONE console.error
 * (non-silent doctrine), 409 conflicts route to console.warn as a distinct
 * no-error pair.
 *
 * THIS file owns `/api/campaigns/:campaign/quests` (GET list, POST full-array
 * overwrite), `/api/campaigns/:campaign/quests/board` (GET, player-facing) and
 * `/api/campaigns/:campaign/quests/:id` (DELETE). It is the ONLY file pinning
 * this wire contract — every consumer test vi.mock()s questsService; the
 * component rigs that run the real service over a stubbed fetch (Quests.
 * save-error-single-log, QuestBoard.test) pin their OWN lane (console census,
 * endpoint usage), not the service contract.
 *
 * FAILURE FACES — one consolidated parameterized table ('failure faces'
 * describe below), per function:
 *  1. non-2xx WITH a server { error } body — the message surfaces verbatim;
 *  2. network rejection — the original error propagates unchanged.
 * The generic-fallback face (non-2xx WITHOUT an error field) is pinned ONCE,
 * on saveQuests: the server contract (jsonEntityCrud + asyncHandler always
 * send { error }) makes that branch unreachable in production on the other
 * legs, and saveQuests' fallback face doubles as the pin that a non-409
 * failure leaves err.conflict falsy — the editor banner's discriminator stays
 * quiet. Every face lands exactly one console.error with the function's
 * prefix and NEVER a console.warn (only the sanctioned 409 reaches warn).
 *
 * Response shapes pinned against the server, NOT canned JSON:
 * server/routes/quests.js delegates CRUD to server/utils/jsonEntityCrud.js
 * (createJsonEntityRouter('quests')) — pure CRUD, NO custom legs (no status
 * transition / completion / assign-to-session routes; quest `status` is a
 * client form field persisted through the full-array POST):
 *  - GET list  → { quests: [...] } (responseWrapper envelope). UNLIKE the
 *    notes/factions siblings, the client UNWRAPS here: loadQuests resolves to
 *    the ARRAY (data.quests || []). Quests.jsx consumes it via
 *    useEntityManagement with NO responseKey (array contract);
 *    AiWorldConsole/Sessions pickers, applyWorldProposal.js, draftActions.js
 *    and seededCampaign.js all rely on the bare-array contract. Collection
 *    routes loadEntityList() the file (missing file → seeded []), so this leg
 *    never 404s 'Campaign not found'.
 *  - GET board (quests.js, mounted BEFORE the GM gate — the ONLY
 *    visitor-open door on this path) → { quests: whitelisted rows }; the
 *    field-whitelist (GM `notes` never leave the server) and draft-drop are
 *    SERVER-side behavior (pinned by server route tests) — this lane pins
 *    only the client's unwrap-to-array and its `|| []` missing-key fallback,
 *    pinned SEPARATELY from the GM CRUD unwraps (player quest-board lane:
 *    QuestBoard.jsx, FirstSessionChecklist.jsx; read-only, never paired
 *    with a write).
 *  - POST      → { success: true } only; the client returns UNDEFINED
 *    (unlike notesService.saveNotes' envelope passthrough). 400 { error:
 *    'A quest with that name already exists' } via
 *    validateList → findDuplicateNameError(quests, 'quest'); 409
 *    concurrent-edit body carries { conflict: true } — the editor banner
 *    keys its one-click "Reload list" recovery off this flag.
 *  - DELETE    → { success: true } only (no deleted-id key); client returns
 *    UNDEFINED; DELETE is sent with NO headers (exact-request census below).
 *  - GM-only lane gate: refuseUnlessGm wraps the whole factory lane (reads
 *    AND writes) — non-localhost origins get 403 { error: 'Access denied:
 *    GM-only feature' } before any CRUD leg runs. Client-side this is just
 *    another { error } body surfaced verbatim by the serverMessage face.
 *  - Id encoding: the client encodeURIComponent()s raw campaign names AND
 *    quest ids (production callers pass raw crypto.randomUUID() ids;
 *    Quests.jsx deletes by raw quest.id, server decodeURIComponent
 *    round-trips), so every happy-path census below uses 'my campaign/1' /
 *    'quest/1' and pins the single-encoded wire form per leg-type.
 *  - The client's `error || 'Failed to …'` generics are defensive,
 *    client-only strings (server always sends { error }) — pinned once, see
 *    FAILURE FACES above.
 *
 * SSE: routes/quests.js DOES pass jsonEntityCrud a `broadcast` option
 * (broadcastQuestsList → `quests-list-<campaign>` events) — that is a
 * consumer re-fetch concern pinned by Quests.sse-sync.test.jsx, not part of
 * this fetch-boundary lane.
 *
 * No timers, no localStorage game state — pure fetch boundary; quests live
 * server-side in public/campaigns/:campaign/data/quests.json.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadQuests, saveQuests, loadQuestBoard, deleteQuest } from './questsService.js';

/**
 * Failure-face rows for one service function (doctrine: FAILURE FACES above).
 * `fallback` (the generic client message) is passed ONLY for saveQuests —
 * its face additionally pins err.conflict falsy via `falsyConflict`.
 */
const failureFaces = ({ name, call, prefix, serverStatus = 500, serverMessage = 'Server-side failure', fallback }) => {
  const faces = [
    {
      title: `${name} surfaces a non-2xx server { error } body verbatim`,
      respond: () => ({
        ok: false,
        status: serverStatus,
        statusText: 'Internal Server Error',
        json: () => Promise.resolve({ error: serverMessage }),
      }),
      expected: serverMessage,
    },
    {
      title: `${name} propagates a network rejection unchanged`,
      respond: () => Promise.reject(new Error('ENOTFOUND')),
      expected: 'ENOTFOUND',
    },
  ];
  if (fallback) {
    faces.push({
      title: `${name} falls back to the generic client message on an error-less body, leaving err.conflict falsy`,
      respond: () => ({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: () => Promise.resolve({}),
      }),
      expected: fallback,
      falsyConflict: true,
    });
  }
  return faces.map((face) => ({ ...face, call, prefix }));
};

const failureRows = [
  ...failureFaces({
    name: 'loadQuests',
    call: () => loadQuests('test-campaign'),
    prefix: 'Error loading quests:',
    serverMessage: 'Failed to read quests', // asyncHandler on the collection GET leg
  }),
  ...failureFaces({
    name: 'saveQuests',
    call: () => saveQuests('test-campaign', [{ name: 'QA Dup' }]),
    prefix: 'Error saving quests:',
    serverStatus: 400,
    serverMessage: 'A quest with that name already exists', // validateList → findDuplicateNameError
    fallback: 'Failed to save quests',
  }),
  ...failureFaces({
    name: 'loadQuestBoard',
    call: () => loadQuestBoard('test-campaign'),
    prefix: 'Error loading quest board:',
  }),
  ...failureFaces({
    name: 'deleteQuest',
    call: () => deleteQuest('test-campaign', 'quest-1'),
    prefix: 'Error deleting quest:',
    serverStatus: 404,
    serverMessage: 'Quest not found',
  }),
];

describe('questsService', () => {
  let fetchSpy;
  let consoleErrorSpy;
  let consoleWarnSpy;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    // Fail-loud default: any fetch a test forgets to mock rejects instead of
    // reaching a live server (campaign lockdown — never real /api here).
    fetchSpy.mockImplementation((url) => {
      throw new Error(`unmocked fetch in questsService test: ${url}`);
    });
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Warn channel is assertable: a handled 409 conflict must land HERE while
    // genuine failures stay on console.error.
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('loadQuests', () => {
    it('unwraps the server list envelope to an array and pins the exact GET request', async () => {
      // server truth: jsonEntityCrud responseWrapper 'quests'; the client
      // UNWRAPS to the array Quests.jsx/useEntityManagement (no responseKey),
      // AiWorldConsole/Sessions pickers and applyWorldProposal/draftActions/
      // seededCampaign consume. GET is fetch(url) — no init, no headers.
      const envelope = {
        quests: [
          { id: '3f9a1c2e-0000-4a7b-9d3e-000000000001', name: 'The Lost Artifact', status: 'active', description: 'Recover the artifact', rewards: '100 gp', notes: '' },
          { id: '3f9a1c2e-0000-4a7b-9d3e-000000000002', name: 'Defeat the Giant Eagle', status: 'completed', description: '', rewards: '', notes: 'done' },
        ],
      };
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(envelope),
      });

      const result = await loadQuests('test-campaign');

      expect(result).toEqual(envelope.quests);
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/test-campaign/quests');
    });

    it('URL-encodes the campaign name; defensively returns [] when the success body omits the quests key (server always sends { quests })', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({}),
      });

      const result = await loadQuests('my campaign/1');

      expect(result).toEqual([]);
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/my%20campaign%2F1/quests');
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });
  });

  describe('saveQuests', () => {
    it('POSTs the exact full-array overwrite body (campaign name URL-encoded) and returns undefined (server answers { success: true } only)', async () => {
      const quests = [
        { id: '3f9a1c2e-0000-4a7b-9d3e-000000000001', name: 'The Lost Artifact', status: 'active', description: 'Recover the artifact', rewards: '100 gp', notes: '' },
      ];

      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true }),
      });

      const result = await saveQuests('my campaign/1', quests);

      // full-array overwrite, GUID-keyed — no per-entity PUT (Quests.jsx /
      // applyWorldProposal.js / draftActions.js lane); client resolves
      // undefined, not the envelope
      expect(result).toBeUndefined();
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/my%20campaign%2F1/quests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quests }),
      });
    });

    it('routes a handled 409 conflict to console.warn — never a red ERROR (improve 2026-10-27-H)', async () => {
      // server truth: conflictErrorBody (jsonEntityCrud.js) — the banner +
      // "Reload list" affordance owns user feedback; console stays amber.
      const conflictMessage =
        'Quest "The Lost Artifact" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: conflictMessage, conflict: true }),
      });

      const thrown = await saveQuests('test-campaign', []).catch((e) => e);

      expect(thrown).toBeInstanceOf(Error);
      expect(thrown.message).toBe(conflictMessage);
      expect(thrown.conflict).toBe(true); // banner's Reload-list discriminator
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Concurrent-edit conflict saving quests:',
        conflictMessage
      );
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1); // single warn per rejected save
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });
  });

  describe('loadQuestBoard', () => {
    // Player quest-board lane (QuestBoard.jsx, FirstSessionChecklist.jsx) —
    // the ONLY visitor-open door on /quests; the field whitelist / draft-drop
    // is server-side, pinned by server route tests. Pinned separately from
    // the GM CRUD lanes: this unwrap must survive even if the GM legs move.
    it('GETs the board lane and unwraps the envelope to a plain array (campaign name URL-encoded)', async () => {
      const rows = [
        { id: 'q-1', name: 'The Lost Artifact', status: 'active', description: 'Recover it', rewards: '100 gp' },
        { id: 'q-2', name: 'Defeat the Giant Eagle', status: 'completed', description: '', rewards: '' },
      ];
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ quests: rows }),
      });

      const result = await loadQuestBoard('my campaign/1');

      expect(result).toEqual(rows); // array, NOT the { quests } envelope
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/my%20campaign%2F1/quests/board');
    });

    it('returns [] when a success body omits the quests key', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({}),
      });

      await expect(loadQuestBoard('test-campaign')).resolves.toEqual([]);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });
  });

  describe('deleteQuest', () => {
    it('sends DELETE with no headers, encoded raw id, and returns undefined', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true }),
      });

      const result = await deleteQuest('my campaign/1', 'quest/1');

      // raw quest.id (crypto.randomUUID) → single-encoded; server answers
      // { success: true } only — no deleted-id key; client resolves undefined
      expect(result).toBeUndefined();
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/campaigns/my%20campaign%2F1/quests/quest%2F1',
        { method: 'DELETE' }
      );
    });
  });

  describe('failure faces (all functions)', () => {
    it.each(failureRows)('$title', async ({ call, prefix, respond, expected, falsyConflict }) => {
      fetchSpy.mockImplementation(() => respond());

      const thrown = await call().catch((e) => e);

      expect(thrown).toBeInstanceOf(Error);
      expect(thrown.message).toBe(expected);
      if (falsyConflict) {
        // saveQuests only: a non-409 failure must NOT arm the editor banner's
        // Reload-list discriminator (server sets conflict:true on 409 only)
        expect(thrown.conflict).toBeFalsy();
      }
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(prefix, expect.any(Error));
      expect(consoleWarnSpy).not.toHaveBeenCalled(); // only sanctioned 409s reach warn
    });
  });
});
