// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
/**
 * THE settlement editor's string-`notableNPCs` face (bug-settlements-editor-
 * corrupts-string-notableNPC-rows, witnessed live 2026-12-02 explore run R):
 * a settlement row the AI lane persisted with plain-string ties opened blank
 * (the editor bound `value={npc.name}` on a string → three `undefined` inputs,
 * plus React's "changing an uncontrolled input to be controlled" error), and
 * the first keystroke + Save spread the string into a character-indexed object
 * (`{0:'O',1:'l',…,name:'Brenna'}`) — silently destroying the stored name.
 *
 * This lane locks the USER-VISIBLE contract, end to end: a real
 * `useEntityManagement` + real `settlementsService` ride a stubbed fetch, so
 * the convergence seam is exercised rather than mocked away. Names are visible
 * on the face; the PUT ships clean objects; no React controlled-input error.
 *
 * Sibling lanes deliberately NOT duplicated here: row binding/add/remove on
 * object rows -> Settlements.serviceNPCRumor.test.jsx; save/rename payloads ->
 * Settlements.saveDelete.test.jsx; the pure shape-unit + both read/write seams
 * -> settlementsService.notableNpcShape.test.js; the Drafts chip label seam ->
 * CampaignBuilder.test.jsx.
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

const charKeys = (row) => Object.keys(row || {}).filter(k => /^\d+$/.test(k));

// One fetch stub for the whole face: the list GET feeds the real service, the
// PUT captures what the editor persists, descriptions answers the mount fetch.
const stubFetch = (settlements) => {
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
    return { ok: true, status: 200, json: async () => ({ settlements: settlements.map(r => ({ ...r })) }) };
  });
  return puts;
};

describe('Settlements - string-shape notableNPCs rows (legacy AI drafts)', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const openEditor = async () => {
    const puts = stubFetch([legacyRow()]);
    render(<Settlements campaignName="test-campaign" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit settlement: RunR StrShape' }));
    return puts;
  };

  it('shows the stored names instead of blank inputs, with no React controlled-input error', async () => {
    await openEditor();

    const names = screen.getAllByPlaceholderText('NPC name');
    expect(names.map(el => el.value)).toEqual(['Oldhem the Ferryman', 'Mastrun Brennor']);
    // The converged row owns empty (never undefined) role/description fields —
    // undefined here is what flipped React's uncontrolled→controlled error.
    // (The fixture has no service rows, so both Description… textareas are the
    // two NPC rows.)
    expect(screen.getAllByPlaceholderText('Role (e.g., Innkeeper)').map(el => el.value)).toEqual(['', '']);
    expect(screen.getAllByPlaceholderText('Description…').map(el => el.value)).toEqual(['', '']);
    expect(consoleErrorSpy.mock.calls.flat().join(' ')).not.toMatch(/uncontrolled input/);
  });

  it('saves an edited name as a clean object and leaves the untouched tie intact — never a character-indexed row', async () => {
    const puts = await openEditor();

    fireEvent.change(screen.getAllByPlaceholderText('NPC name')[0], { target: { value: 'Brenna' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(puts).toHaveLength(1));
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
    expect(consoleErrorSpy.mock.calls.flat().join(' ')).not.toMatch(/uncontrolled input/);
  });

  it('edits an object-shape row exactly as cleanly (the canonical shape still round-trips)', async () => {
    const row = {
      ...legacyRow(),
      notableNPCs: [{ name: 'Mayor Aldric', role: 'Mayor', description: 'Old and shrewd' }],
    };
    const puts = stubFetch([row]);
    render(<Settlements campaignName="test-campaign" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit settlement: RunR StrShape' }));

    expect(screen.getByPlaceholderText('NPC name')).toHaveValue('Mayor Aldric');
    fireEvent.change(screen.getByPlaceholderText('Role (e.g., Innkeeper)'), { target: { value: 'Councilor' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].notableNPCs).toEqual([{ name: 'Mayor Aldric', role: 'Councilor', description: 'Old and shrewd' }]);
  });
});
