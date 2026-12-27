// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:36:13
/**
 * THE settlement editor's string-`notableNPCs` face (bug-settlements-editor-
 * corrupts-string-notableNPC-rows, witnessed live 2026-12-02 explore run R):
 * a settlement row the AI lane persisted with plain-string ties opened blank
 * (the editor bound `value={npc.name}` on a string → three `undefined` inputs,
 * plus React's "changing an uncontrolled input to be controlled" error), and
 * the first keystroke + Save spread the string into a character-indexed object
 * (`{0:'O',1:'l',…,name:'Brenna'}`) — silently destroying the stored name.
 *
 * This lane locks the USER-VISIBLE contract as ONE end-to-end journey over a
 * real `useEntityManagement` + real `settlementsService` riding a stubbed
 * fetch (the convergence seam is exercised, not mocked away): the legacy row
 * opens with its NAMES visible and empty (never undefined) role/description
 * fields, the first keystroke fires no React controlled-input error, and Save
 * ships converged clean objects — the edited name plus the untouched tie — to
 * the original-name rename target, never a character-indexed row.
 *
 * Sibling lanes deliberately NOT duplicated here: the pure shape-unit + both
 * read/write seams, INCLUDING object ties passing through by identity ->
 * settlementsService.notableNpcShape.test.js; object-shape row prefill in the
 * editor face -> Settlements.generate.test.jsx (generated-draft seed riding
 * the same editor binding); NPC-row field binding/add/remove — each field
 * round-trips its own edit, no cross-writes -> Settlements.serviceNPCRumor.
 * test.jsx; generic save/rename payloads -> Settlements.saveDelete.test.jsx;
 * the Drafts chip label seam -> CampaignBuilder.test.jsx; the services twin
 * -> Settlements.stringServiceRows.test.jsx.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Settlements from './Settlements.jsx';

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: function PreviewToggle({ value, onChange, placeholder, label, id }) {
    return (
      <div className="preview-toggle-wrapper">
        {label && <label htmlFor={id}>{label}</label>}
        <textarea
          data-testid={`preview-toggle-${id}`}
          value={value || ''}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
        />
      </div>
    );
  },
}));

// The AI-designer shape as it sat on disk pre-ruling: notableNPCs is a string
// list, not the editor's {name, role, description} objects.
const legacyRow = () => ({
  name: 'RunR StrShape',
  size: 'village',
  description: 'probe',
  atmosphere: '',
  government: '',
  population: '',
  services: [],
  notableNPCs: ['Oldhem the Ferryman', 'Mastrun Brennor'],
  rumors: ['x'],
  tags: '',
  notes: '',
  threat: '',
  updatedAt: 1796221152740,
});

// Every character-keyed shape a spread string produces (`{0:'O',1:'l',…}`).
const charKeys = (row) => Object.keys(row || {}).filter(k => /^\d+$/.test(k));

describe('Settlements - string-shape notableNPCs rows (legacy AI drafts)', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens a legacy string row with its names visible, types cleanly, and saves converged clean objects to the original-name target', async () => {
    // One fetch stub for the whole face: the list GET feeds the real service,
    // the PUT captures what the editor persists, descriptions answers the
    // mount fetch.
    const puts = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init = {}) => {
      if (String(url).endsWith('/data/settlement-descriptions.json')) {
        return { ok: true, json: async () => ({}) };
      }
      if (init.method === 'PUT') {
        const body = JSON.parse(init.body);
        puts.push(body);
        return { ok: true, status: 200, json: async () => ({ success: true, settlement: body }) };
      }
      return { ok: true, status: 200, json: async () => ({ settlements: [legacyRow()] }) };
    });

    render(<Settlements campaignName="test-campaign" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit settlement: RunR StrShape' }));

    // DISPLAY — the pre-fix face: `value={npc.name}` on a string rendered
    // blank inputs. The converged names must show, and the row must own empty
    // (never undefined) role/description fields — undefined is what flipped
    // React's uncontrolled→controlled error. (The fixture has no service
    // rows, so both Description… textareas are the two NPC rows.)
    const names = screen.getAllByPlaceholderText('NPC name');
    expect(names.map(el => el.value)).toEqual(['Oldhem the Ferryman', 'Mastrun Brennor']);
    expect(screen.getAllByPlaceholderText('Role (e.g., Innkeeper)').map(el => el.value)).toEqual(['', '']);
    expect(screen.getAllByPlaceholderText('Description…').map(el => el.value)).toEqual(['', '']);

    // EDIT + SAVE — the first keystroke is where the pre-fix React error
    // fired, and keystroke + Save is where the string spread into
    // character-indexed keys.
    fireEvent.change(names[0], { target: { value: 'Brenna' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(puts).toHaveLength(1));
    // The edited row keeps its new name; the untouched string row converges
    // to the canonical object. The exact-shape toEqual also forbids any
    // character-indexed spread keys ({0:'B',1:'r',…}).
    expect(puts[0].notableNPCs).toEqual([
      { name: 'Brenna', role: '', description: '' },
      { name: 'Mastrun Brennor', role: '', description: '' },
    ]);
    puts[0].notableNPCs.forEach(tie => expect(charKeys(tie)).toEqual([]));
    // The name-keyed rename target is the ORIGINAL row name.
    expect(fetch).toHaveBeenCalledWith(
      '/api/campaigns/test-campaign/settlements/RunR%20StrShape',
      expect.objectContaining({ method: 'PUT' })
    );
    // Console-timing law: the pre-fix error fired on keystroke one — census
    // AFTER typing + saving (covers the mount window too).
    expect(consoleErrorSpy.mock.calls.flat().join(' ')).not.toMatch(/uncontrolled input/);
  });
});
