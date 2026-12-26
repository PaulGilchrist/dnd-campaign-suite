// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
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
 * THIS file owns the notableNPCs half of the convergence seam in the canonical
 * settlement lane:
 *  - `normalizeNotableNpc` / `normalizeSettlementRow` / `notableNpcName` units;
 *  - both READ legs (`loadSettlements`, `loadSettlement`) converge string ties;
 *  - the WRITE leg (`saveSettlement`) PUTs canonical objects — never a string,
 *    never a character-indexed object (the charKeys census on the PUT body).
 * Lane boundaries: the `services` twin — including both-halves-in-one-row — is
 * pinned in settlementsService.serviceShape.test.js, so this fixture keeps
 * `services: []` and the seams stay disjoint; the pure fetch contract (URL
 * encoding, error faces, rename oldName addressing) in settlementsService.test.js;
 * the face-level proof in Settlements.stringNotableNpcRows.test.jsx; the Drafts
 * chip label seam in CampaignBuilder.test.jsx.
 *
 * Fetch is spied with the block's fail-loud default (campaign lockdown: an
 * unmocked call throws rather than reaching a live server), and canonical rows
 * are pinned by IDENTITY (`toBe`) — a row that already carries the canonical
 * shape must survive the seams as the same untouched reference (no re-stamp
 * churn).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  normalizeNotableNpc,
  normalizeSettlementRow,
  notableNpcName,
  saveSettlement,
  loadSettlements,
  loadSettlement,
} from './settlementsService.js';

// The exact bytes the AI lane used to write (schema entitySchemas.js
// notableNPCs STRING_LIST, pre-ruling).
const STRING_TIE_ROW = {
  name: 'RunR StrShape',
  size: 'village',
  description: 'probe',
  services: [],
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
    it('converts a legacy string tie into the editor object — and passes an object tie through by IDENTITY', () => {
      expect(normalizeNotableNpc('Oldhem the Ferryman'))
        .toEqual({ name: 'Oldhem the Ferryman', role: '', description: '' });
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
        services: [],
        rumors: ['x'],
        updatedAt: 1796221152740,
      });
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
    it.each([
      {
        title: 'converges string ties so the editor face sees names, keeping the envelope',
        makeBody: () => ({
          body: { settlements: [STRING_TIE_ROW] },
          check: (settled) => {
            expect(Object.keys(settled)).toEqual(['settlements']);
            expect(settled.settlements[0].notableNPCs).toEqual([
              { name: 'Oldhem the Ferryman', role: '', description: '' },
              { name: 'Mastrun Brennor', role: '', description: '' },
            ]);
            expect(settled.settlements[0].updatedAt).toBe(1796221152740);
          },
        }),
      },
      {
        title: 'leaves a canonical list byte-identical (same row references, zero churn)',
        makeBody: () => {
          const canonical = { name: 'Ironhaven', notableNPCs: [{ name: 'Marta', role: '', description: '' }] };
          return {
            body: { settlements: [canonical] },
            check: (settled) => { expect(settled.settlements[0]).toBe(canonical); },
          };
        },
      },
    ])('$title', async ({ makeBody }) => {
      const { body, check } = makeBody();
      fetchSpy.mockResolvedValue(response(body));

      check(await loadSettlements('test-campaign'));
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
      // on a row loaded from legacy string bytes (second row still a string).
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
  });
});