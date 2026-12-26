// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * ONE canonical `services` row shape (bug-settlements-editor-corrupts-string-
 * services-rows, twin of settlementsService.notableNpcShape.test.js, owner
 * ruling Paul 2026-12-02).
 *
 * The editor binds three inputs (`{type, name, description}` — a type select
 * from SERVICE_TYPE_LABELS, a business name, a description), the generator
 * produces that object (`settlementGenerator.js SERVICE_TYPES_BY_SIZE`), and
 * the AI authoring schema now authors it too. Before the ruling the AI lane
 * authored a plain STRING per service, and the Settlements editor — assuming
 * objects — rendered those rows blank (defaulted `inn` select) and spread the
 * string on the first keystroke, persisting
 * `{0:'b',1:'l',…,name:'Iron'}` and destroying the stored text.
 *
 * OWNER RULING (2026-12-02): a bare AI-authored string is a service TYPE, not
 * a business name — "blacksmith" converges to
 * `{type: 'blacksmith', name: '', description: ''}`.
 *
 * THIS file owns the services half of the convergence seam:
 *  - `normalizeService` unit + the `normalizeSettlementRow` both-halves pass;
 *  - both READ legs (`loadSettlements`, `loadSettlement`) converge string rows;
 *  - the WRITE leg (`saveSettlement`) PUTs canonical objects — never a string,
 *    never a character-indexed object.
 * Not re-pinned here (already owned elsewhere): the `normalizeSettlementRow`
 * identity/no-key pass-through (sibling notableNpcShape file), rename URL
 * encoding and the pure fetch contract (settlementsService.test.js).
 * The face-level proof (types visible in the editor, save payload lossless)
 * rides the component lane in
 * src/components/settlements/Settlements.stringServiceRows.test.jsx; the AI
 * producer side is pinned in server/services/ai/authoring/entitySchemas.test.js.
 *
 * Fetch is spied with the block's fail-loud default (campaign lockdown: an
 * unmocked call throws rather than reaching a live server), and object rows are
 * pinned by IDENTITY (`toBe`) — a row that already carries the canonical shape
 * must survive the read seam as the same untouched reference.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  normalizeService,
  normalizeSettlementRow,
  saveSettlement,
  loadSettlements,
  loadSettlement,
} from './settlementsService.js';

// The exact bytes the AI lane used to write (schema entitySchemas.js
// services STRING_LIST, pre-ruling): one TYPE the editor's select knows, one
// out-of-vocabulary string, so the seam is pinned against both faces.
const STRING_SERVICE_ROW = {
  name: 'RunS StrSvc',
  size: 'village',
  description: 'probe',
  services: ['blacksmith', 'innkeep'],
  notableNPCs: [],
  rumors: [],
  draft: true,
  updatedAt: 1796224219105,
};

const response = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
});

/** Every character-keyed shape a spread string produces (`{0:'b',1:'l',…}`). */
const charKeys = (row) => Object.keys(row || {}).filter(k => /^\d+$/.test(k));

describe('settlementsService — canonical services shape', () => {
  let fetchSpy;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockImplementation((url) => {
      throw new Error(`unmocked fetch in settlementsService shape test: ${url}`);
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('normalizeService / normalizeSettlementRow', () => {
    it('converts a legacy string service into the editor object — the string is the TYPE (owner ruling)', () => {
      expect(normalizeService('blacksmith'))
        .toEqual({ type: 'blacksmith', name: '', description: '' });
      // The ruling says TYPE, not business name: `name` stays empty and the
      // raw text rides verbatim in `type`, even when it names a business.
      expect(normalizeService('innkeep')).toEqual({ type: 'innkeep', name: '', description: '' });
    });

    it('passes an object service through UNCHANGED — same reference, never copied', () => {
      const svc = { type: 'inn', name: 'The Rusty Anchor', description: 'A fine inn' };
      expect(normalizeService(svc)).toBe(svc);
    });

    it('row seam converges BOTH string lists in one pass, every other field survives byte-exact', () => {
      const converged = normalizeSettlementRow({
        ...STRING_SERVICE_ROW,
        notableNPCs: ['Oldhem the Ferryman'],
      });
      expect(converged.services).toEqual([
        { type: 'blacksmith', name: '', description: '' },
        { type: 'innkeep', name: '', description: '' },
      ]);
      expect(converged.notableNPCs).toEqual([{ name: 'Oldhem the Ferryman', role: '', description: '' }]);
      expect(converged).toMatchObject({
        name: 'RunS StrSvc',
        size: 'village',
        description: 'probe',
        rumors: [],
        draft: true,
        updatedAt: 1796224219105,
      });
      expect(charKeys(converged.services[0])).toEqual([]);
    });
  });

  describe('loadSettlements — read seam', () => {
    it('converges string services so the editor face sees the type, keeping the envelope', async () => {
      fetchSpy.mockResolvedValue(response({ settlements: [STRING_SERVICE_ROW] }));

      const body = await loadSettlements('test-campaign');

      expect(Object.keys(body)).toEqual(['settlements']);
      expect(body.settlements[0].services).toEqual([
        { type: 'blacksmith', name: '', description: '' },
        { type: 'innkeep', name: '', description: '' },
      ]);
      expect(body.settlements[0].updatedAt).toBe(1796224219105);
    });

    it('leaves a canonical list byte-identical (same row references, zero churn)', async () => {
      const canonical = { name: 'Ironhaven', services: [{ type: 'inn', name: 'The Rusty Anchor', description: '' }] };
      fetchSpy.mockResolvedValue(response({ settlements: [canonical] }));

      const body = await loadSettlements('test-campaign');

      expect(body.settlements[0]).toBe(canonical);
    });
  });

  describe('loadSettlement — single-row read seam', () => {
    it('converges the item envelope too (the starter-seed reroll lane)', async () => {
      fetchSpy.mockResolvedValue(response({ settlement: STRING_SERVICE_ROW }));

      const body = await loadSettlement('test-campaign', 'RunS StrSvc');

      expect(body.settlement.services[0]).toEqual({ type: 'blacksmith', name: '', description: '' });
      expect(body.settlement.name).toBe('RunS StrSvc');
    });
  });

  describe('saveSettlement — write seam', () => {
    it('PUTs the edited service as a clean object — the stored type survives losslessly', async () => {
      // Exactly what the editor holds after the GM types the first row's name
      // on a row loaded from legacy string bytes (the second row untouched).
      const edited = {
        ...STRING_SERVICE_ROW,
        services: [{ type: 'blacksmith', name: 'Iron Anvil', description: '' }, 'innkeep'],
      };
      fetchSpy.mockResolvedValue(response({ success: true, settlement: edited }));

      await saveSettlement('test-campaign', edited, 'RunS StrSvc');

      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('/api/campaigns/test-campaign/settlements/RunS%20StrSvc');
      expect(init.method).toBe('PUT');
      const sent = JSON.parse(init.body);
      expect(sent.services).toEqual([
        { type: 'blacksmith', name: 'Iron Anvil', description: '' },
        { type: 'innkeep', name: '', description: '' },
      ]);
      sent.services.forEach(svc => expect(charKeys(svc)).toEqual([]));
    });
  });
});
