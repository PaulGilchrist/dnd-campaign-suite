// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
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
 * This lane locks the USER-VISIBLE contract, end to end: a real
 * `useEntityManagement` + real `settlementsService` ride a stubbed fetch, so
 * the convergence seam is exercised rather than mocked away. Types are visible
 * on the face (including an out-of-vocabulary string rendered verbatim so the
 * select never lies); the PUT ships clean objects; no React controlled-input
 * error.
 *
 * Sibling lanes deliberately NOT duplicated here: row binding/add/remove on
 * object rows -> Settlements.serviceNPCRumor.test.jsx; save/rename payloads ->
 * Settlements.saveDelete.test.jsx; the pure shape-unit + both read/write seams
 * -> settlementsService.serviceShape.test.js; the notableNPCs twin ->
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

describe('Settlements - string-shape services rows (legacy AI drafts)', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const openEditor = async (row = legacyRow()) => {
    const puts = stubFetch([row]);
    const { container } = render(<Settlements campaignName="test-campaign" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit settlement: RunS StrSvc' }));
    return { puts, container };
  };

  const selectValues = (container) =>
    Array.from(container.querySelectorAll('.settlements-svc-type')).map(el => el.value);

  it('shows the stored TYPES in the select (string = TYPE, owner ruling) instead of a blank defaulted row, with no React controlled-input error', async () => {
    const { container } = await openEditor();

    // The pre-fix face: both selects silently defaulted to the first option
    // ('inn') and the strings were invisible.
    expect(selectValues(container)).toEqual(['blacksmith', 'innkeep']);
    // An out-of-vocabulary type renders verbatim — the select never lies.
    const innkeepSelect = container.querySelectorAll('.settlements-svc-type')[1];
    expect(Array.from(innkeepSelect.options).map(o => o.value)).toContain('innkeep');
    // The converged row owns empty (never undefined) name/description fields —
    // undefined here is what flipped React's uncontrolled→controlled error.
    expect(screen.getAllByPlaceholderText('Business name').map(el => el.value)).toEqual(['', '']);
    expect(screen.getAllByPlaceholderText('Description…').map(el => el.value)).toEqual(['', '']);
    // Console-timing law: census AFTER typing, the error fires on keystroke one.
    fireEvent.change(screen.getAllByPlaceholderText('Business name')[0], { target: { value: 'Iron' } });
    expect(consoleErrorSpy.mock.calls.flat().join(' ')).not.toMatch(/uncontrolled input/);
  });

  it('saves an edited name as a clean object and converges the untouched string row — never a character-indexed row', async () => {
    const { puts } = await openEditor();

    fireEvent.change(screen.getAllByPlaceholderText('Business name')[0], { target: { value: 'Iron Anvil' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].services).toEqual([
      { type: 'blacksmith', name: 'Iron Anvil', description: '' },
      { type: 'innkeep', name: '', description: '' },
    ]);
    puts[0].services.forEach(svc => expect(charKeys(svc)).toEqual([]));
    // The name-keyed rename target is the ORIGINAL row name.
    expect(fetch).toHaveBeenCalledWith(
      '/api/campaigns/test-campaign/settlements/RunS%20StrSvc',
      expect.objectContaining({ method: 'PUT' })
    );
    expect(consoleErrorSpy.mock.calls.flat().join(' ')).not.toMatch(/uncontrolled input/);
  });

  it('edits an object-shape row exactly as cleanly (the canonical shape still round-trips)', async () => {
    const row = {
      ...legacyRow(),
      services: [{ type: 'inn', name: 'The Rusty Anchor', description: 'A fine inn' }],
    };
    const { puts, container } = await openEditor(row);

    expect(selectValues(container)).toEqual(['inn']);
    expect(screen.getByPlaceholderText('Business name')).toHaveValue('The Rusty Anchor');
    fireEvent.change(screen.getByPlaceholderText('Description…'), { target: { value: 'A great inn' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].services).toEqual([{ type: 'inn', name: 'The Rusty Anchor', description: 'A great inn' }]);
  });
});
