// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:22:09
/**
 * THE settlement editor's string-`services` face (bug-settlements-editor-
 * corrupts-string-services-rows, twin of Settlements.stringNotableNpcRows.
 * test.jsx, witnessed live 2026-12-02): a settlement row the AI lane persisted
 * with plain-string services opened BLANK (the editor bound `value={svc.type}`
 * etc. on strings → defaulted `inn` select plus two `undefined` inputs, and
 * React's "changing an uncontrolled input to be controlled" error fired on the
 * FIRST keystroke), and the first keystroke + Save spread the string into a
 * character-indexed object (`{0:'b',1:'l',…,name:'Iron'}`) — silently
 * destroying the stored text.
 *
 * Owner ruling (Paul 2026-12-02): a bare string is a service TYPE — the editor
 * shows it in the type select, never as a business name.
 *
 * This lane locks the USER-VISIBLE contract as ONE end-to-end journey over a
 * real `useEntityManagement` + real `settlementsService` riding a stubbed
 * fetch (the convergence seam is exercised, not mocked away): the legacy row
 * opens with its TYPES visible — an out-of-vocabulary string verbatim so the
 * select never lies — the name/description fields own empty (never undefined)
 * values, the first keystroke fires no React controlled-input error, and Save
 * ships converged clean objects to the original-name rename target — never a
 * character-indexed row.
 *
 * Sibling lanes deliberately NOT duplicated here: the pure shape-unit + both
 * read/write seams, INCLUDING canonical object rows surviving untouched
 * (identity-pinned) -> settlementsService.serviceShape.test.js; object-row
 * face prefill binding -> Settlements.generate.test.jsx (same
 * `getDefaultFormData` seed + render); row binding/add/remove on object rows
 * -> Settlements.serviceNPCRumor.test.jsx; generic save/rename payloads ->
 * Settlements.saveDelete.test.jsx; the notableNPCs twin ->
 * Settlements.stringNotableNpcRows.test.jsx.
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

// The AI-designer shape as it sat on disk pre-ruling: services is a string
// list, not the editor's {type, name, description} objects. "innkeep" is
// deliberately OUT of the SERVICE_TYPE_LABELS vocabulary — the select must
// render it verbatim instead of defaulting and lying.
const legacyRow = () => ({
  name: 'RunS StrSvc',
  size: 'village',
  description: 'probe',
  atmosphere: '',
  government: '',
  population: '',
  services: ['blacksmith', 'innkeep'],
  notableNPCs: [],
  rumors: [],
  tags: '',
  notes: '',
  threat: '',
  updatedAt: 1796224219105,
});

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

describe('Settlements - string-shape services rows (legacy AI drafts)', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens a legacy string row with its TYPES visible, types cleanly, and saves converged clean objects to the original-name target', async () => {
    const puts = stubFetch([legacyRow()]);
    const { container } = render(<Settlements campaignName="test-campaign" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit settlement: RunS StrSvc' }));

    // DISPLAY — the pre-fix face: both selects silently defaulted to the first
    // option ('inn') and the strings were invisible. The converged types must
    // show verbatim; 'innkeep' is out-of-vocabulary, and in jsdom a select can
    // only hold a value that matches one of its options — so this assertion
    // also proves the verbatim option exists (the select never lies).
    const typeSelects = Array.from(container.querySelectorAll('.settlements-svc-type'));
    expect(typeSelects.map(el => el.value)).toEqual(['blacksmith', 'innkeep']);

    // The converged row owns empty (never undefined) name/description fields —
    // undefined here is what flipped React's uncontrolled→controlled error.
    expect(screen.getAllByPlaceholderText('Business name').map(el => el.value)).toEqual(['', '']);
    expect(screen.getAllByPlaceholderText('Description…').map(el => el.value)).toEqual(['', '']);

    // EDIT + SAVE — the first keystroke is where the pre-fix React error
    // fired, and keystroke + Save is where the string spread into
    // character-indexed keys.
    fireEvent.change(screen.getAllByPlaceholderText('Business name')[0], { target: { value: 'Iron Anvil' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(puts).toHaveLength(1));
    // The edited row keeps its type and gains the name; the untouched string
    // row converges to the canonical object. The exact-shape toEqual also
    // forbids any character-indexed spread keys ({0:'b',1:'l',…}).
    expect(puts[0].services).toEqual([
      { type: 'blacksmith', name: 'Iron Anvil', description: '' },
      { type: 'innkeep', name: '', description: '' },
    ]);
    // The name-keyed rename target is the ORIGINAL row name.
    expect(fetch).toHaveBeenCalledWith(
      '/api/campaigns/test-campaign/settlements/RunS%20StrSvc',
      expect.objectContaining({ method: 'PUT' })
    );
    // Console-timing law: the pre-fix error fired on keystroke one — census
    // AFTER typing + saving.
    expect(consoleErrorSpy.mock.calls.flat().join(' ')).not.toMatch(/uncontrolled input/);
  });
});