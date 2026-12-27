// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:51:43
// Handler law (backlog run AV 2026-12-05): a size change in the settlement
// editor must keep every NON-EMPTY field (name/population/description/
// atmosphere/government/threat/notes) byte-identical — hand-written GM prose
// can never be silently overwritten by procedural picks. Fields that are
// BLANK at the moment of the change (missing, empty, or whitespace-only) get
// the procedural refill FOR THE NEW SIZE. Re-selecting a size runs the same
// branch (the handler has no same-size special case), so it cannot wipe
// anything this test already proves.
// Intentionally NOT duplicated here:
//   - new-draft auto-population matrix + name-out-of-refill -> Settlements.formFields.test.jsx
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
// Town and city values are deliberately distinct so the assertions prove the
// refill read the NEW size. Math.random is pinned to 0 below so `pick` always
// selects index 0, making the procedural refill values exact.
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

  it('keeps every non-empty field byte-identical and refills only the blanks with the new size\'s picks', async () => {
    await openEditor({
      name: 'Ironhaven',
      size: 'town',
      population: '1,234 souls',
      description: 'Hand-written lore about the forge district.',
      atmosphere: '  Ash on every rooftop  ',
      government: '   ', // whitespace-only counts as blank
      // threat is absent from the row entirely — also blank
      notes: 'GM-only notes must survive too',
    });

    changeSize('city');

    // The size selection itself commits to the draft.
    expect(screen.getByRole('combobox', { name: /size/i })).toHaveValue('city');
    // The size branch only ever writes the five procedural keys: name and the
    // GM-only notes field are untouched, and hand-written prose survives
    // byte-identical (padding and all).
    expect(screen.getByLabelText(/name/i)).toHaveValue('Ironhaven');
    expect(screen.getByLabelText('Population')).toHaveValue('1,234 souls');
    expect(screen.getByPlaceholderText(DESCRIPTION_PLACEHOLDER)).toHaveValue(
      'Hand-written lore about the forge district.'
    );
    expect(screen.getByPlaceholderText(ATMOSPHERE_PLACEHOLDER)).toHaveValue(
      '  Ash on every rooftop  '
    );
    expect(screen.getByPlaceholderText(/additional gm notes/i)).toHaveValue(
      'GM-only notes must survive too'
    );
    // Blank-class fields (whitespace-only, missing) get the NEW size's picks —
    // 'City council'/'Crime' (not town's 'Mayor'/'Bandits') prove the refill
    // read the new size's data.
    expect(screen.getByPlaceholderText(GOVERNMENT_PLACEHOLDER)).toHaveValue('City council');
    expect(screen.getByPlaceholderText(THREAT_PLACEHOLDER)).toHaveValue('Crime');
  });
});
