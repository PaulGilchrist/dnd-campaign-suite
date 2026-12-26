// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
// Handler law (backlog run AV 2026-12-05): a size change in the settlement
// editor must keep every NON-EMPTY field (population/description/atmosphere/
// government/threat) byte-identical — hand-written GM prose can never be
// silently overwritten by procedural picks. Fields that are BLANK at the
// moment of the change still get the procedural refill. Re-selecting the same
// size must not wipe non-empty fields either.
// Intentionally NOT duplicated here:
//   - new-draft auto-population matrix -> Settlements.formFields.test.jsx
//   - plain field edits / threat reveal -> Settlements.formChanges.test.jsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import Settlements from './Settlements.jsx';

// Module-level mock store captured by vi.mock by reference; tests mutate
// `items` before rendering so the component reads fresh state.
const settlementMockStore = {
  items: [],
  loading: false,
  loadItems: vi.fn(),
  deleteItem: vi.fn(),
};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => settlementMockStore,
}));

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

// Mock description data mirroring public/data/settlement-descriptions.json.
// Math.random is pinned to 0 below so `pick` always selects index 0, making
// the procedural refill values exact.
const descriptionsData = {
  village: {
    descriptions: ['A quiet village'],
    atmospheres: ['Peaceful'],
    governments: ['Village council'],
    threats: ['Wild animals'],
  },
  town: {
    descriptions: ['A bustling town'],
    atmospheres: ['Lively'],
    governments: ['Mayor'],
    threats: ['Bandits'],
  },
  city: {
    descriptions: ['A great city'],
    atmospheres: ['Cosmopolitan'],
    governments: ['City council'],
    threats: ['Crime'],
  },
  metropolis: {
    descriptions: ['A vast metropolis'],
    atmospheres: ['Diverse'],
    governments: ['Duke'],
    threats: ['Political intrigue'],
  },
};

const DESCRIPTION_PLACEHOLDER = /describe what the settlement looks/i;
const ATMOSPHERE_PLACEHOLDER = /mood and ambiance/i;
const GOVERNMENT_PLACEHOLDER = /how is this settlement governed/i;
const THREAT_PLACEHOLDER = /current dangers or tensions/i;

// Render, flush the descriptions fetch so descDataRef is populated, then open
// the editor for the single mock settlement.
const openEditor = async (settlement) => {
  settlementMockStore.items = [settlement];
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: () => Promise.resolve(descriptionsData),
  });
  render(<Settlements campaignName="test" />);
  await act(async () => {});
  fireEvent.click(
    screen.getByRole('button', { name: new RegExp(`edit settlement: ${settlement.name}`, 'i') }),
  );
};

const changeSize = (size) =>
  fireEvent.change(screen.getByRole('combobox', { name: /size/i }), { target: { value: size } });

describe('Settlements - size change preserves typed prose', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    settlementMockStore.items = [];
    settlementMockStore.loading = false;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps every non-empty field byte-identical when the size changes', async () => {
    await openEditor({
      name: 'Ironhaven',
      size: 'town',
      population: '1,234 souls',
      description: 'Hand-written lore about the forge district.',
      atmosphere: '  Ash on every rooftop  ',
      government: 'Elected masters of the five guilds',
      threat: 'A sleeping fire elemental under the mountain',
      notes: 'GM-only notes must survive too',
    });

    changeSize('city');

    expect(screen.getByRole('combobox', { name: /size/i })).toHaveValue('city');
    expect(screen.getByLabelText('Population')).toHaveValue('1,234 souls');
    expect(screen.getByPlaceholderText(DESCRIPTION_PLACEHOLDER)).toHaveValue(
      'Hand-written lore about the forge district.'
    );
    expect(screen.getByPlaceholderText(ATMOSPHERE_PLACEHOLDER)).toHaveValue(
      '  Ash on every rooftop  '
    );
    expect(screen.getByPlaceholderText(GOVERNMENT_PLACEHOLDER)).toHaveValue(
      'Elected masters of the five guilds'
    );
    expect(screen.getByPlaceholderText(THREAT_PLACEHOLDER)).toHaveValue(
      'A sleeping fire elemental under the mountain'
    );
    expect(screen.getByPlaceholderText(/additional gm notes/i)).toHaveValue(
      'GM-only notes must survive too'
    );
  });

  it('fills only the blank fields with procedural picks for the new size', async () => {
    await openEditor({
      name: 'Half-Filled Hamlet',
      size: 'village',
      population: '93 souls',
      description: '',
      atmosphere: '   ',
      government: undefined,
      // no threat on the row at all
    });

    changeSize('town');

    expect(screen.getByRole('combobox', { name: /size/i })).toHaveValue('town');
    // Non-empty survives verbatim.
    expect(screen.getByLabelText('Population')).toHaveValue('93 souls');
    // Blank (missing, empty, whitespace-only) fields get the procedural pick.
    expect(screen.getByPlaceholderText(DESCRIPTION_PLACEHOLDER)).toHaveValue('A bustling town');
    expect(screen.getByPlaceholderText(ATMOSPHERE_PLACEHOLDER)).toHaveValue('Lively');
    expect(screen.getByPlaceholderText(GOVERNMENT_PLACEHOLDER)).toHaveValue('Mayor');
    expect(screen.getByPlaceholderText(THREAT_PLACEHOLDER)).toHaveValue('Bandits');
  });

  it('re-selecting the same size never wipes non-empty fields', async () => {
    await openEditor({
      name: 'Steady Town',
      size: 'town',
      population: '800-1,500 souls',
      description: 'Typed description',
      atmosphere: 'Typed atmosphere',
      government: 'Typed government',
      threat: 'Typed threat',
    });

    changeSize('town');

    expect(screen.getByLabelText('Population')).toHaveValue('800-1,500 souls');
    expect(screen.getByPlaceholderText(DESCRIPTION_PLACEHOLDER)).toHaveValue('Typed description');
    expect(screen.getByPlaceholderText(ATMOSPHERE_PLACEHOLDER)).toHaveValue('Typed atmosphere');
    expect(screen.getByPlaceholderText(GOVERNMENT_PLACEHOLDER)).toHaveValue('Typed government');
    expect(screen.getByPlaceholderText(THREAT_PLACEHOLDER)).toHaveValue('Typed threat');
  });
});
