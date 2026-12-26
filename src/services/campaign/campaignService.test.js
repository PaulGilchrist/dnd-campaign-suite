// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * campaignService — client-side fetch contract for campaign/character CRUD.
 *
 * OPENER of the services/campaign/ block (test_maintain_queue lines 2002-2012).
 * This file owns the HTTP semantics at the fetch() boundary: URL encoding,
 * request methods/bodies, response-shape passthrough, error extraction, and
 * the log-once-and-rethrow contract (fixpass#430 retired the old
 * silent-swallow-vs-rethrow split — failures never masquerade as healthy
 * empties). Consumers (CampaignSelection.jsx,
 * useCharacterWizard.js, useCharacterManagement.js) wire these results into
 * React state — their behavior is NOT re-tested here.
 *
 * Canonical seam (this lane owns): raw `/api/campaigns`, `/api/campaigns/:campaign`,
 * and `/api/campaigns/:campaign/:file` (character JSON) — fetch-spied per-test,
 * never live. Mock shapes pinned against server/routes/campaigns-basic.js
 * ({ folders } / { files }) and campaigns-character.js ({ error } on 4xx,
 * { message, character, fileName } on create); consumer use of
 * `result.character` (useCharacterWizard) preserved in the create mock.
 *
 * BLOCK seam map (services/campaign/ siblings, queue order):
 *  - campaignService (THIS file): campaign listing + character-file CRUD.
 *  - factionsService, notesService, questsService, settlementsService,
 *    sessionsService: sub-collection CRUD under `/api/campaigns/:campaign/<coll>`
 *    — same fetch-spy idiom, own endpoints; do not re-pin /api/campaigns roots here.
 *  - inventoryService: transfer seam under .../transfer.
 *  - settlementGenerator: static `/data/*.json` name-bank generator — no
 *    /api surface; own mock family.
 *  - travelService, weatherService, randomEventService, sessionPlannerUtils:
 *    no direct fetch — runtime-store / pure-utility lanes (server-first via
 *    the runtime store per AGENTS.md), not fetch-contract lanes.
 *  - Server-side ownership lives in server/routes/campaigns-*.test.js
 *    (out of this queue's scope — noted, not duplicated here).
 *
 * Campaign lockdown: fetch is spied with a fail-loud default (any unmocked
 * call rejects), so fixture campaign names never reach a live server or
 * mutate anything; only 'test-campaign' appears in sanctioned-write fixtures.
 *
 * Consolidated 2026-11-27: success + URL-encode pairs share one full-shape
 * RequestInit census per function; non-2xx/network-reject error paths are
 * assertion-identical and run as it.each tables; every error path pins its
 * single console.error (non-silent doctrine).
 * 2026-12-13: success + missing-key fallback legs consolidated into one
 * table per lister; loadCharacters success census now pins the per-FILE
 * URL-encode leg (space-bearing file names) too.
 * 2026-12-25: per-function error tables trimmed to legs that pin DISTINCT
 * branches — the fetch-reject shape is pinned once file-wide in the
 * getCharacterFolders table (this file's own convention), so the mirror
 * network legs in loadCharacters/delete/create/update were dropped;
 * updateCharacter's unflagged-409 leg folded into its error table;
 * "console warning" test names corrected to console.error (only the
 * flagged-409 leg warns).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getCharacterFolders,
  getCharacterFiles,
  loadCharacters,
  deleteCharacter,
  createCharacter,
  updateCharacter
} from './campaignService.js';

describe('campaignService', () => {
  let fetchSpy;
  let consoleErrorSpy;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    // Fail-loud default: any fetch a test forgets to mock rejects instead of
    // reaching a live server (campaign lockdown — never real /api here).
    fetchSpy.mockImplementation((url) => {
      throw new Error(`unmocked fetch in campaignService test: ${url}`);
    });
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getCharacterFolders', () => {
    // Success + healthy-but-malformed fallback share one table: both legs are
    // the ok:true unwrap (`data.folders || []`), differing only in body shape.
    it.each([
      ['returns the folders array', { folders: ['Campaign 1', 'Campaign 2', 'test-campaign'] }, ['Campaign 1', 'Campaign 2', 'test-campaign']],
      ['resolves to [] when the folders key is missing', {}, []]
    ])('GETs /api/campaigns (no request body) and %s', async (_label, body, expected) => {
      fetchSpy.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(body)
      });

      const result = await getCharacterFolders();

      expect(result).toEqual(expected);
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns');
    });

    // Rethrow contract (2026-11-02 BG): callers must distinguish an outage
    // from a healthy-but-empty folder list to show the retry path. Both
    // failure triggers (non-2xx, network reject) land in the same
    // log-and-rethrow branch — assertion-identical, so one it.each table.
    it.each([
      ['API error', () => Promise.resolve({ ok: false, statusText: 'Not Found' }), 'Failed to fetch character folders'],
      ['network error', () => Promise.reject(new Error('Network error')), 'Network error']
    ])('rethrows on %s and logs (failure ≠ healthy empty list)', async (_label, impl, message) => {
      fetchSpy.mockImplementation(impl);

      await expect(getCharacterFolders()).rejects.toThrow(message);
      // Failure stays non-silent (AGENTS.md: console.error, not silence).
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error fetching character folders:',
        expect.any(Error)
      );
    });
  });

  describe('getCharacterFiles', () => {
    // Success + healthy-but-malformed fallback share one table; the campaign
    // segment is URL-encoded (raw 'My Campaign' → 'My%20Campaign').
    it.each([
      [
        'returns the files array',
        'My Campaign',
        { files: ['char1.json', 'char2.json'] },
        '/api/campaigns/My%20Campaign',
        ['char1.json', 'char2.json']
      ],
      [
        'resolves to [] when the files key is missing',
        'campaign1',
        {},
        '/api/campaigns/campaign1',
        []
      ]
    ])('GETs the URL-encoded campaign and %s', async (_label, campaign, body, url, expected) => {
      fetchSpy.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(body)
      });

      const result = await getCharacterFiles(campaign);

      expect(result).toEqual(expected);
      expect(fetchSpy).toHaveBeenCalledWith(url);
    });

    // Rethrow contract (fixpass#430, mirroring the getCharacterFolders
    // table): callers must distinguish an outage from a healthy-but-empty
    // file list — CampaignSelection's select lane routes a rejection to its
    // "Failed to load campaign" error screen (pinned in its own lane).
    // One leg suffices: both triggers land in the same catch; the network-
    // reject shape is pinned once file-wide in the getCharacterFolders table.
    it('rethrows an API error and logs (failure ≠ healthy empty list)', async () => {
      fetchSpy.mockResolvedValue({ ok: false, statusText: 'Not Found' });

      await expect(getCharacterFiles('campaign1')).rejects.toThrow('Failed to fetch character files');
      // Failure stays non-silent (AGENTS.md: console.error, not silence).
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error fetching character files:',
        expect.any(Error)
      );
    });
  });

  describe('loadCharacters', () => {
    it('fetches every URL-encoded per-file URL in order and returns parsed characters', async () => {
      // File names carry spaces so BOTH encodeURIComponent legs are pinned:
      // the campaign segment and the per-file segment.
      const bodies = {
        '/api/campaigns/My%20Campaign/hero%20sheet.json': { name: 'Hero' },
        '/api/campaigns/My%20Campaign/villain%20roster.json': { name: 'Villain' }
      };
      // URL-keyed impl (not an order-dependent *Once chain): each response is
      // pinned to its exact encoded URL, so a wrong URL yields an undefined
      // body and fails the result census below.
      fetchSpy.mockImplementation((url) =>
        Promise.resolve({ ok: true, json: () => Promise.resolve(bodies[url]) })
      );

      const result = await loadCharacters('My Campaign', ['hero sheet.json', 'villain roster.json']);

      expect(result).toEqual([{ name: 'Hero' }, { name: 'Villain' }]);
      expect(fetchSpy.mock.calls.map(call => call[0])).toEqual([
        '/api/campaigns/My%20Campaign/hero%20sheet.json',
        '/api/campaigns/My%20Campaign/villain%20roster.json'
      ]);
    });

    // Rethrow contract (fixpass#430): all-or-nothing is preserved — one
    // non-2xx file REJECTS the whole batch instead of resolving [], so an
    // outage or one corrupt file never masquerades as "no characters".
    // The fetch-reject shape is pinned once file-wide in the
    // getCharacterFolders table (same catch); this leg pins the per-file
    // !ok throw AND the batch-wide rejection.
    it('rejects the whole batch when one file fails and logs', async () => {
      fetchSpy.mockImplementation((url) =>
        url.endsWith('char2.json')
          ? Promise.resolve({ ok: false, statusText: 'Not Found' })
          : Promise.resolve({ ok: true, json: () => Promise.resolve({ name: 'Character 1' }) })
      );

      await expect(
        loadCharacters('campaign1', ['char1.json', 'char2.json'])
      ).rejects.toThrow('Failed to load character: Not Found');
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error loading characters:',
        expect.any(Error)
      );
    });

    it('returns empty array without calling fetch for empty file list', async () => {
      const result = await loadCharacters('campaign1', []);

      expect(result).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('deleteCharacter', () => {
    it('sends DELETE with method-only RequestInit to the encoded URL and resolves undefined', async () => {
      fetchSpy.mockResolvedValue({ ok: true });

      await expect(
        deleteCharacter('My Campaign', 'char 1.json')
      ).resolves.toBeUndefined();
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/campaigns/My%20Campaign/char%201.json',
        { method: 'DELETE' }
      );
    });

    // This layer owns the single console.error line for character-delete
    // failures (App.jsx wrapper alerts only — single-warn doctrine); every
    // failure trigger shares the log-and-rethrow branch. The {error}-body
    // row pins the server's explanatory copy verbatim (campaigns-character.js
    // DELETE 404 — 'Character file not found'; the caller's underscored
    // filename form keeps characterFileDeletePointer's clause empty). The
    // fetch-reject shape is pinned once file-wide in the getCharacterFolders
    // table (same catch).
    it.each([
      [
        'statusText fallback when the 4xx carries no JSON body',
        () => Promise.resolve({ ok: false, status: 404, statusText: 'Not Found' }),
        'Failed to delete character: Not Found'
      ],
      [
        'server { error } body over statusText',
        () => Promise.resolve({
          ok: false,
          status: 404,
          statusText: 'Not Found',
          json: () => Promise.resolve({ error: 'Character file not found' })
        }),
        'Character file not found'
      ]
    ])('rethrows on %s with exactly one console.error', async (_label, impl, message) => {
      fetchSpy.mockImplementation(impl);

      await expect(
        deleteCharacter('campaign1', 'char1.json')
      ).rejects.toThrow(message);

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error deleting character:',
        expect.any(Error)
      );
    });
  });

  describe('createCharacter', () => {
    it('POSTs full-shape RequestInit to the encoded URL and returns the parsed response', async () => {
      // Response shape pinned to campaigns-character.js create success:
      // { message, character, fileName }; useCharacterWizard reads .character.
      const characterData = { name: 'New Character', level: 1 };
      const responseData = {
        message: 'Character created',
        character: { ...characterData, id: '123' },
        fileName: 'new-character.json'
      };

      fetchSpy.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(responseData)
      });

      const result = await createCharacter('My Campaign', characterData);

      expect(result).toEqual(responseData);
      // Raw name in body, encoded name in URL.
      expect(fetchSpy).toHaveBeenCalledWith('/api/campaigns/My%20Campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignName: 'My Campaign', character: characterData })
      });
    });

    // Mirror of the deleteCharacter error table: statusText fallback vs
    // server { error } body are the two extraction branches. The fetch-reject
    // shape is pinned once file-wide in the getCharacterFolders table.
    it.each([
      [
        'statusText fallback when the 4xx carries no JSON body',
        () => Promise.resolve({ ok: false, status: 400, statusText: 'Bad Request' }),
        'Failed to create character: Bad Request'
      ],
      [
        'server { error } body over statusText',
        () => Promise.resolve({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          json: () => Promise.resolve({ error: 'A character with that name already exists' })
        }),
        'A character with that name already exists'
      ]
    ])('rethrows on %s with exactly one console.error', async (_label, impl, message) => {
      fetchSpy.mockImplementation(impl);

      await expect(
        createCharacter('test-campaign', { name: 'Test' })
      ).rejects.toThrow(message);

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error creating character:',
        expect.any(Error)
      );
    });
  });

  describe('updateCharacter', () => {
    // PUT success census: full-shape RequestInit both for plain overwrite and
    // rename. JSON.stringify drops the undefined originalFileName key, so
    // same-name PUTs carry no rename hint; renames encode campaign + file.
    // The load-time `updatedAt` echo rides the body verbatim (server guard:
    // campaigns-character.js PUT) — the service never invents or strips it.
    it.each([
      [
        'same name',
        ['campaign1', 'char1.json', { name: 'Updated Character', level: 5, updatedAt: 1234567890 }, undefined],
        '/api/campaigns/campaign1/char1.json',
        JSON.stringify({ name: 'Updated Character', level: 5, updatedAt: 1234567890 })
      ],
      [
        'rename',
        ['My Campaign', 'new name.json', { name: 'New Name', level: 5, updatedAt: 42 }, 'old name.json'],
        '/api/campaigns/My%20Campaign/new%20name.json',
        JSON.stringify({ name: 'New Name', level: 5, updatedAt: 42, originalFileName: 'old name.json' })
      ]
    ])('PUTs full-shape RequestInit on %s and returns the parsed response', async (_label, args, url, body) => {
      const responseData = { character: args[2] };

      fetchSpy.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(responseData)
      });

      const result = await updateCharacter(...args);

      expect(result).toEqual(responseData);
      expect(fetchSpy).toHaveBeenCalledWith(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body
      });
    });

    // Non-2xx legs: the no-JSON-body statusText fallback, and a 409 WITHOUT
    // the conflict flag — a genuine failure that must stay on the red error
    // channel (the flagged-409 test below owns the warn channel + the
    // `conflict` discriminator the wizard's Reload-list recovery keys off).
    // The fetch-reject shape is pinned once file-wide in the
    // getCharacterFolders table (same catch).
    it.each([
      [
        'statusText fallback when the 4xx carries no JSON body',
        () => Promise.resolve({ ok: false, statusText: 'Conflict' }),
        'Failed to update character: Conflict'
      ],
      [
        'a 409 without the conflict flag stays a genuine failure',
        () => Promise.resolve({
          ok: false,
          status: 409,
          statusText: 'Conflict',
          json: () => Promise.resolve({ error: 'Something else went wrong' })
        }),
        'Something else went wrong'
      ]
    ])('rethrows on %s with exactly one console.error', async (_label, impl, message) => {
      fetchSpy.mockImplementation(impl);

      await expect(
        updateCharacter('campaign1', 'char1.json', { name: 'Test' })
      ).rejects.toThrow(message);

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error updating character:',
        expect.any(Error)
      );
    });

    // 409 concurrent-edit conflict (npcsService family pattern): reject with
    // the server's plain-English copy verbatim + the `conflict` flag the
    // wizard's Reload list recovery keys off — and keep the console census:
    // ONE warn, ZERO red lines (the conflict face owns user feedback).
    it('a flagged 409 rejects with the server copy + conflict flag and logs exactly one console.warn, zero console.error', async () => {
      const CONFLICT_COPY = 'Character "Thorin" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: CONFLICT_COPY, conflict: true }),
      });

      await expect(
        updateCharacter('campaign1', 'Thorin.json', { name: 'Thorin', updatedAt: 1 })
      ).rejects.toMatchObject({ message: CONFLICT_COPY, conflict: true });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        'Concurrent-edit conflict saving character:',
        CONFLICT_COPY
      );
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });
  });
});
