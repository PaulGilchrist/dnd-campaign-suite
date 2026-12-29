// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:32:30
/**
 * sessionsService — client-side fetch contract for the GM sessions family.
 *
 * Family convention (notesService.test.js / factionsService.test.js lane):
 * per-test fetch-spied, fail-loud default (unmocked fetch throws — never
 * live, per campaign lockdown), exact request shapes, server-truth response
 * envelopes, and assertion-identical failure faces run as an errorFaces()
 * it.each table per function — every failure path pins exactly ONE console
 * line (non-silent doctrine). Console lane split (improve 2026-10-27-H):
 * a HANDLED 409 concurrent-edit conflict (server body { conflict: true },
 * jsonEntityCrud conflictErrorBody, noun 'Session' from routes/sessions.js)
 * logs at console.warn — the editor banner + "Reload list" affordance own
 * user feedback — while genuine failures (non-conflict 4xx/5xx, network
 * rejection) stay on console.error.
 *
 * Server-truth envelopes (server/routes/sessions.js + jsonEntityCrud):
 *  - GET list    → { sessions: [...] } (responseWrapper passthrough); a read
 *                  failure 500s with { error: 'Failed to read sessions' }
 *                  (jsonEntityCrud collection leg).
 *  - PUT /:name  → { success: true, session: stampedSession }
 *                  400 { error: 'A session with that name already exists' }
 *                  409 { error: conflict copy, conflict: true } (stale stamp
 *                  OR resurrected-after-delete 'created or deleted' leg).
 *  - POST        → { success: true } only (full-array overwrite; the factory
 *                  findConcurrentWrite can also 409); 400 'Expected an array…'.
 *  - DELETE /:name → { success: true } only; 404 { error: 'Session not found' }
 *                  No headers on DELETE (family convention).
 *  - POST /ai/recap (requestSessionRecap, routes/campaigns-ai.js) → 200
 *    { ok: true, entry: postedLogRow }; refusals carry plain-English { error }
 *    copy the planner banner shows verbatim. The client's HTTP-status generic
 *    and !body.ok leg are defensive client-only strings (the server always
 *    answers { ok: true, entry } on 2xx) — pinned as such.
 *
 * Scope vs siblings: Sessions.save-error-single-log.test.jsx runs the REAL
 * service over a stubbed fetch for the end-to-end console census (transport
 * failures on save/delete); this file owns the per-function request/response
 * contract in isolation. requestSessionRecap is mocked by EVERY component
 * rig — its fetch contract lives only here.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  loadSessions,
  saveSession,
  saveSessions,
  deleteSession,
  requestSessionRecap,
} from './sessionsService.js';

// conflictErrorBody bytes verbatim shape (jsonEntityCrud.js).
const CONFLICT_MESSAGE =
  'Session "Session 7" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

/**
 * Assertion-identical failure faces shared by every CRUD function:
 *  1. non-2xx WITH a server { error } body — the message surfaces verbatim;
 *  2. non-2xx WITHOUT an error field — the client's generic fallback string;
 *  3. network rejection — the original error propagates unchanged.
 * Each face must land exactly one console.error with the function's prefix.
 */
const errorFaces = ({ generic, serverStatus = 500, serverMessage = 'Server-side failure' }) => [
  {
    title: 'non-2xx with a server { error } body surfaces the server message',
    respond: () => ({
      ok: false,
      status: serverStatus,
      statusText: 'Internal Server Error',
      json: () => Promise.resolve({ error: serverMessage }),
    }),
    expected: serverMessage,
  },
  {
    title: 'non-2xx body without an error field falls back to the generic client message',
    respond: () => ({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: () => Promise.resolve({}),
    }),
    expected: generic,
  },
  {
    title: 'network rejection propagates the original error',
    respond: () => Promise.reject(new Error('ENOTFOUND')),
    expected: 'ENOTFOUND',
  },
];

describe('sessionsService', () => {
  let fetchSpy;
  let consoleErrorSpy;
  let consoleWarnSpy;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    // Fail-loud default: any fetch a test forgets to mock rejects instead of
    // reaching a live server (campaign lockdown — never real /api here).
    fetchSpy.mockImplementation((url) => {
      throw new Error(`unmocked fetch in sessionsService test: ${url}`);
    });
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Warn channel is assertable: a handled 409 conflict must land HERE
    // (improve 2026-10-27-H) while genuine failures stay on console.error.
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('loadSessions', () => {
    it('GETs the collection with the campaign name URL-encoded and passes the server envelope through', async () => {
      const envelope = { sessions: [{ name: 'Session 7', date: '2026-10-27' }] };
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(envelope),
      });

      const result = await loadSessions('my campaign/1');

      expect(result).toEqual(envelope);
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/my%20campaign%2F1/sessions', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });
    });

    it.each(
      errorFaces({ generic: 'Failed to load sessions', serverMessage: 'Failed to read sessions' })
    )('$title', async ({ respond, expected }) => {
      fetchSpy.mockImplementation(() => respond());

      await expect(loadSessions('test-campaign')).rejects.toThrow(expected);
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      // the logged error is the surfaced one — not a different failure
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error loading sessions:',
        expect.objectContaining({ message: expected })
      );
      expect(consoleWarnSpy).not.toHaveBeenCalled();
    });
  });

  describe('saveSession (PUT lane)', () => {
    const session = { name: 'Session 7', date: '2026-10-27', summary: 'Recap' };

    it('PUTs the exact body at the encoded old-name URL and returns the server PUT envelope', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true, session }),
      });

      // oldName routes the rename: the URL carries the PRE-rename name.
      const result = await saveSession('my campaign/1', session, 'Session 6/7');

      expect(result).toEqual({ success: true, session });
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/campaigns/my%20campaign%2F1/sessions/Session%206%2F7',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(session),
        }
      );
    });

    it('routes a handled 409 conflict to console.warn — never a red ERROR (improve 2026-10-27-H)', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: CONFLICT_MESSAGE, conflict: true }),
      });

      const thrown = await saveSession('test-campaign', session).catch((e) => e);

      expect(thrown).toBeInstanceOf(Error);
      expect(thrown.message).toBe(CONFLICT_MESSAGE);
      expect(thrown.conflict).toBe(true); // banner's Reload-list discriminator
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Concurrent-edit conflict saving session:',
        CONFLICT_MESSAGE
      );
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1); // single warn per rejected save
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it.each(
      errorFaces({
        generic: 'Failed to save session',
        serverStatus: 400,
        serverMessage: 'A session with that name already exists', // duplicate-name 400 copy
      })
    )('$title', async ({ respond, expected }) => {
      fetchSpy.mockImplementation(() => respond());

      await expect(saveSession('test-campaign', session)).rejects.toThrow(expected);
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error saving session:',
        expect.objectContaining({ message: expected })
      );
      expect(consoleWarnSpy).not.toHaveBeenCalled(); // only sanctioned 409s reach warn
    });
  });

  describe('saveSessions (POST lane)', () => {
    it('POSTs the exact full-array overwrite body and returns { success: true } only', async () => {
      const sessions = [{ name: 'Session 7' }];
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true }),
      });

      const result = await saveSessions('test-campaign', sessions);

      expect(result).toEqual({ success: true });
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/test-campaign/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessions }),
      });
    });

    it('routes a handled 409 conflict to console.warn — never a red ERROR (improve 2026-10-27-H)', async () => {
      // factory findConcurrentWrite leg (jsonEntityCrud POST)
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: CONFLICT_MESSAGE, conflict: true }),
      });

      const thrown = await saveSessions('test-campaign', []).catch((e) => e);

      expect(thrown).toBeInstanceOf(Error);
      expect(thrown.message).toBe(CONFLICT_MESSAGE);
      expect(thrown.conflict).toBe(true);
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Concurrent-edit conflict saving sessions:',
        CONFLICT_MESSAGE
      );
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1); // single warn per rejected save
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it.each(
      errorFaces({
        generic: 'Failed to save sessions',
        serverStatus: 400,
        serverMessage: 'Expected an array for sessions', // non-array body rejection
      })
    )('$title', async ({ respond, expected }) => {
      fetchSpy.mockImplementation(() => respond());

      await expect(saveSessions('test-campaign', 'not an array')).rejects.toThrow(expected);
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error saving sessions:',
        expect.objectContaining({ message: expected })
      );
      expect(consoleWarnSpy).not.toHaveBeenCalled();
    });
  });

  describe('deleteSession', () => {
    it('sends DELETE with no headers, campaign and session name URL-encoded, and returns { success: true }', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true }),
      });

      const result = await deleteSession('my campaign/1', 'Session 7');

      expect(result).toEqual({ success: true });
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/campaigns/my%20campaign%2F1/sessions/Session%207',
        { method: 'DELETE' }
      );
    });

    it.each(
      errorFaces({
        generic: 'Failed to delete session',
        serverStatus: 404,
        serverMessage: 'Session not found', // jsonEntityCrud singularDisplayName
      })
    )('$title', async ({ respond, expected }) => {
      fetchSpy.mockImplementation(() => respond());

      await expect(deleteSession('test-campaign', 'Missing')).rejects.toThrow(expected);
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error deleting session:',
        expect.objectContaining({ message: expected })
      );
      expect(consoleWarnSpy).not.toHaveBeenCalled();
    });
  });

  describe('requestSessionRecap (AI recap lane)', () => {
    it('POSTs the session name and resolves with the posted log entry', async () => {
      const entry = { type: 'session_recap', name: 'Session Recap', recapSession: 'Session 7' };
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ ok: true, entry }),
      });

      const result = await requestSessionRecap('my campaign/1', 'Session 7');

      expect(result).toEqual(entry);
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/my%20campaign%2F1/ai/recap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: 'Session 7' }),
      });
    });

    it.each([
      {
        title: 'a server refusal surfaces its plain-English copy verbatim',
        respond: () => ({
          ok: false,
          status: 403,
          statusText: 'Forbidden',
          json: () =>
            Promise.resolve({
              error: 'AI is not enabled for this campaign — configure it in the Admin console first',
            }),
        }),
        expected: 'AI is not enabled for this campaign — configure it in the Admin console first',
      },
      {
        title: 'a non-ok body without an error field falls back to the HTTP-status generic',
        respond: () => ({
          ok: false,
          status: 502,
          statusText: 'Bad Gateway',
          json: () => Promise.resolve({}),
        }),
        expected: 'Recap request failed (HTTP 502)',
      },
      {
        title: 'a 2xx body lacking ok:true is still a refusal (defensive client leg)',
        respond: () => ({
          ok: true,
          status: 200,
          json: () => Promise.resolve({}),
        }),
        expected: 'Recap request failed (HTTP 200)',
      },
      {
        title: 'network rejection propagates the original error',
        respond: () => Promise.reject(new Error('ENOTFOUND')),
        expected: 'ENOTFOUND',
      },
    ])('$title', async ({ respond, expected }) => {
      fetchSpy.mockImplementation(() => respond());

      await expect(requestSessionRecap('test-campaign', 'Session 7')).rejects.toThrow(expected);
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error writing session recap:',
        expect.objectContaining({ message: expected })
      );
      expect(consoleWarnSpy).not.toHaveBeenCalled();
    });
  });
});