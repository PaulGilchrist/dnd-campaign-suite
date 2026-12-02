// @maintained-by-ai 2026-12-02
/**
 * ONE canonical `notableNPCs` row shape (bug-settlements-editor-corrupts-
 * string-notableNPC-rows, shape ruling 2026-12-02).
 *
 * The editor binds three inputs (`{name, role, description}`), the generator
 * produces that object (`settlementGenerator.js buildNotableNpc`), and the AI
 * authoring schema now authors it too. Before the ruling the AI lane authored a
 * plain STRING per tie, and the Settlements editor — assuming objects —
 * rendered those rows blank and spread the string on the first keystroke,
 * persisting `{0:'O',1:'l',…,name:'Brenna'}` and destroying the stored name.
 *
 * THIS file owns the convergence seam in the canonical settlement lane:
 *  - `normalizeNotableNpc` / `normalizeSettlementRow` / `notableNpcName` units;
 *  - both READ legs (`loadSettlements`, `loadSettlement`) converge string ties;
 *  - both WRITE legs (`saveSettlement`, `saveSettlements`) PUT/POST canonical
 *    objects — never a string, never a character-indexed object.
 * The face-level proof (names visible in the editor, save payload lossless)
 * rides the component lane in
 * src/components/settlements/Settlements.stringNotableNpcRows.test.jsx; the
 * Drafts chip label seam is pinned in CampaignBuilder.test.jsx.
 *
 * Fetch is spied with the block's fail-loud default (campaign lockdown: an
 * unmocked call throws rather than reaching a live server), and object rows are
 * pinned by IDENTITY (`toBe`) — a row that already carries the canonical shape
 * must survive the read seam as the same untouched reference.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  normalizeNotableNpc,
  normalizeSettlementRow,
  notableNpcName,
  saveSettlement,
  saveSettlements,
  loadSettlements,
  loadSettlement,
} from './settlementsService.js';

// The exact bytes the AI lane used to write (schema entitySchemas.js
// notableNPCs STRING_LIST, pre-ruling) plus one already-corrupted row from the
// editor's `{...npc}` spread, so the seam is pinned against both faces.
const STRING_TIE_ROW = {
  name: 'RunR StrShape',
  size: 'village',
  description: 'probe',
  services: ['blacksmith'],
  notableNPCs: ['Oldhem the Ferryman', 'Mastrun Brennor'],
  rumors: ['x'],
  updatedAt: 1796221152740,
};

const response = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
});

/** Every character-keyed shape a spread string produces (`{0:'O',1:'l',…}`). */
const charKeys = (row) => Object.keys(row || {}).filter(k => /^\d+$/.test(k));

describe('settlementsService — canonical notableNPCs shape', () => {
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

  describe('normalizeNotableNpc / normalizeSettlementRow / notableNpcName', () => {
    it('converts a legacy string tie into the editor object, name verbatim', () => {
      expect(normalizeNotableNpc('Oldhem the Ferryman'))
        .toEqual({ name: 'Oldhem the Ferryman', role: '', description: '' });
    });

    it('passes an object tie through UNCHANGED — same reference, never copied', () => {
      const tie = { name: 'Mayor Aldric', role: 'Mayor', description: 'Old and shrewd' };
      expect(normalizeNotableNpc(tie)).toBe(tie);
    });

    it('labels either stored shape with the name (the chip seam never sees an object)', () => {
      expect(notableNpcName('Mastrun Brennor')).toBe('Mastrun Brennor');
      expect(notableNpcName({ name: 'Mastrun Brennor', role: 'Smith' })).toBe('Mastrun Brennor');
    });

    it('row seam converges only the ties — every other field survives byte-exact', () => {
      const converged = normalizeSettlementRow(STRING_TIE_ROW);
      expect(converged.notableNPCs).toEqual([
        { name: 'Oldhem the Ferryman', role: '', description: '' },
        { name: 'Mastrun Brennor', role: '', description: '' },
      ]);
      expect(converged).toMatchObject({
        name: 'RunR StrShape',
        size: 'village',
        description: 'probe',
        // services strings converge too (twin ruling, see
        // settlementsService.serviceShape.test.js) — this pin carries the
        // CONVERGED row, not the raw string.
        services: [{ type: 'blacksmith', name: '', description: '' }],
        rumors: ['x'],
        updatedAt: 1796221152740,
      });
      expect(charKeys(converged.notableNPCs[0])).toEqual([]);
    });

    it('returns an already-canonical row as the SAME reference (no re-stamp churn)', () => {
      const canonical = {
        name: 'Ironhaven',
        notableNPCs: [{ name: 'Marta', role: 'Shopkeeper', description: '' }],
      };
      expect(normalizeSettlementRow(canonical)).toBe(canonical);
      // …and a row with no ties key at all is untouched too (never invent one).
      const noTies = { name: 'Bravor' };
      expect(normalizeSettlementRow(noTies)).toBe(noTies);
    });
  });

  describe('loadSettlements — read seam', () => {
    it('converges string ties so the editor face sees names, keeping the envelope', async () => {
      fetchSpy.mockResolvedValue(response({ settlements: [STRING_TIE_ROW] }));

      const body = await loadSettlements('test-campaign');

      expect(Object.keys(body)).toEqual(['settlements']);
      expect(body.settlements[0].notableNPCs).toEqual([
        { name: 'Oldhem the Ferryman', role: '', description: '' },
        { name: 'Mastrun Brennor', role: '', description: '' },
      ]);
      expect(body.settlements[0].updatedAt).toBe(1796221152740);
    });

    it('leaves a canonical list byte-identical (same row references, zero churn)', async () => {
      const canonical = { name: 'Ironhaven', notableNPCs: [{ name: 'Marta', role: '', description: '' }] };
      fetchSpy.mockResolvedValue(response({ settlements: [canonical] }));

      const body = await loadSettlements('test-campaign');

      expect(body.settlements[0]).toBe(canonical);
    });
  });

  describe('loadSettlement — single-row read seam', () => {
    it('converges the item envelope too (the starter-seed reroll lane)', async () => {
      fetchSpy.mockResolvedValue(response({ settlement: STRING_TIE_ROW }));

      const body = await loadSettlement('test-campaign', 'RunR StrShape');

      expect(body.settlement.notableNPCs[0]).toEqual({ name: 'Oldhem the Ferryman', role: '', description: '' });
      expect(body.settlement.name).toBe('RunR StrShape');
    });
  });

  describe('saveSettlement — write seam', () => {
    it('PUTs the edited tie as a clean object — the original text survives losslessly', async () => {
      // Exactly what the editor holds after the GM retypes the first row's name
      // on a row loaded from legacy string bytes.
      const edited = {
        ...STRING_TIE_ROW,
        notableNPCs: [{ name: 'Brenna', role: '', description: '' }, 'Mastrun Brennor'],
      };
      fetchSpy.mockResolvedValue(response({ success: true, settlement: edited }));

      await saveSettlement('test-campaign', edited, 'RunR StrShape');

      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('/api/campaigns/test-campaign/settlements/RunR%20StrShape');
      expect(init.method).toBe('PUT');
      const sent = JSON.parse(init.body);
      expect(sent.notableNPCs).toEqual([
        { name: 'Brenna', role: '', description: '' },
        { name: 'Mastrun Brennor', role: '', description: '' },
      ]);
      sent.notableNPCs.forEach(tie => expect(charKeys(tie)).toEqual([]));
    });

    it('never PUTs a bare string tie, even when the caller hands one over', async () => {
      fetchSpy.mockResolvedValue(response({ success: true, settlement: STRING_TIE_ROW }));

      await saveSettlement('test-campaign', STRING_TIE_ROW);

      const sent = JSON.parse(fetchSpy.mock.calls[0][1].body);
      expect(sent.notableNPCs.every(tie => typeof tie === 'object')).toBe(true);
      expect(sent.notableNPCs[0].name).toBe('Oldhem the Ferryman');
    });

    it('addresses the rename leg by oldName while the body carries the canonical row', async () => {
      fetchSpy.mockResolvedValue(response({ success: true, settlement: {} }));

      await saveSettlement('c/1', { name: 'New Name', notableNPCs: ['Oldhem'] }, 'Old/Name');

      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('/api/campaigns/c%2F1/settlements/Old%2FName');
      expect(JSON.parse(init.body).notableNPCs).toEqual([{ name: 'Oldhem', role: '', description: '' }]);
    });
  });

  describe('saveSettlements — whole-array write seam', () => {
    it('POSTs every row converged, leaving canonical rows untouched', async () => {
      const canonical = { name: 'Ironhaven', notableNPCs: [{ name: 'Marta', role: '', description: '' }] };
      fetchSpy.mockResolvedValue(response({ success: true }));

      await saveSettlements('test-campaign', [STRING_TIE_ROW, canonical]);

      const sent = JSON.parse(fetchSpy.mock.calls[0][1].body);
      expect(sent.settlements[0].notableNPCs).toEqual([
        { name: 'Oldhem the Ferryman', role: '', description: '' },
        { name: 'Mastrun Brennor', role: '', description: '' },
      ]);
      expect(sent.settlements[1]).toEqual(canonical);
    });
  });
});
