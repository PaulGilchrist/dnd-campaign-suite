// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import Settlements from './Settlements.jsx';

// Lane: NEW-DRAFT form fields — the size auto-population matrix (all four
// population ranges + every missing-data branch), the typed name surviving the
// procedural refill, and blank/whitespace-name save gating.
// Intentionally NOT duplicated here:
//   - size-change preserve/refill of EDITED prose -> size-change-preserves-prose
//   - threat-field edits -> formChanges; save/delete -> saveDelete

// Module-level mock store captured by vi.mock closure.
const settlementMockStore = {
  items: [],
  loading: false,
  loadItems: vi.fn(),
  deleteItem: vi.fn(),
};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: vi.fn(() => settlementMockStore),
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

const campaignName = 'test-campaign';

// Mock description data mirroring public/data/settlement-descriptions.json
// (per-size descriptions/atmospheres/governments/threats arrays; the component
// does not consume `features`). Math.random is pinned to 0 so `pick` always
// selects index 0, making expected values exact.
const descriptionsData = {
  village: {
    descriptions: ['A quiet village', 'A small farming village'],
    atmospheres: ['Peaceful', 'Rustic'],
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

// Choosing a size in the NEW-settlement modal fills population from the
// component's built-in per-size ranges and description/atmosphere/government/
// threat from the fetched data. The rows collectively pin all four size→
// population ranges plus every data-availability branch: complete data shows
// and fills the threat field; a missing threats array or a wholly missing
// size key leaves text fields empty and keeps the threat field hidden.
const SIZE_FILL_CASES = [
  { label: 'complete village data', data: descriptionsData, size: 'village', population: '50-100 souls', description: 'A quiet village', atmosphere: 'Peaceful', government: 'Village council', threat: 'Wild animals' },
  { label: 'complete metropolis data', data: descriptionsData, size: 'metropolis', population: '50,000-100,000 souls', description: 'A vast metropolis', atmosphere: 'Diverse', government: 'Duke', threat: 'Political intrigue' },
  { label: 'town data missing only threats', data: { town: { descriptions: ['A bustling town'], atmospheres: ['Lively'], governments: ['Mayor'] } }, size: 'town', population: '800-1,500 souls', description: 'A bustling town', atmosphere: 'Lively', government: 'Mayor', threat: null },
  { label: 'no data for city', data: {}, size: 'city', population: '5,000-12,000 souls', description: '', atmosphere: '', government: '', threat: null },
];

const THREAT_PLACEHOLDER = /current dangers or tensions/i;
const changeSize = (size) =>
  fireEvent.change(screen.getByRole('combobox', { name: /size/i }), { target: { value: size } });

// Render, flush the descriptions fetch so descDataRef is populated (the ref
// is only read on size change), then open the New Settlement modal.
const openNewModal = async (data = descriptionsData) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: () => Promise.resolve(data) });
  render(<Settlements campaignName={campaignName} />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: /new settlement/i }));
};

describe('Settlements - form fields (behavioral)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    settlementMockStore.items = [];
    settlementMockStore.loading = false;
    settlementMockStore.loadItems.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Size auto-population', () => {
    it.each(SIZE_FILL_CASES)(
      'fills population and available text fields for $label',
      async ({ data, size, population, description, atmosphere, government, threat }) => {
        await openNewModal(data);
        changeSize(size);

        // The size selection itself commits to the draft (controlled select),
        // not just the refill it triggers.
        expect(screen.getByRole('combobox', { name: /size/i })).toHaveValue(size);
        expect(screen.getByLabelText('Population')).toHaveValue(population);
        expect(screen.getByPlaceholderText(/describe what the settlement looks/i)).toHaveValue(description);
        expect(screen.getByPlaceholderText(/mood and ambiance/i)).toHaveValue(atmosphere);
        expect(screen.getByPlaceholderText(/how is this settlement governed/i)).toHaveValue(government);

        if (threat === null) {
          expect(screen.queryByPlaceholderText(THREAT_PLACEHOLDER)).not.toBeInTheDocument();
        } else {
          expect(screen.getByPlaceholderText(THREAT_PLACEHOLDER)).toHaveValue(threat);
        }
      },
    );

    it('keeps the typed name out of the procedural refill when the size changes', async () => {
      await openNewModal();

      fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'My Village' } });
      changeSize('town');

      // The refill ran for the blank draft fields (town population proves it),
      // and the name the GM typed is untouched — the size branch only ever
      // writes the five procedural keys. Preservation of hand-written prose in
      // the OTHER fields is pinned in size-change-preserves-prose.test.jsx.
      expect(screen.getByLabelText('Population')).toHaveValue('800-1,500 souls');
      expect(screen.getByLabelText(/name/i)).toHaveValue('My Village');
    });
  });

  describe('Name field validation', () => {
    it('enables Save only for a non-blank name, re-disabling on blank or whitespace-only input', async () => {
      await openNewModal();

      const saveBtn = screen.getByRole('button', { name: /save/i });
      expect(saveBtn).toBeDisabled();

      const nameInput = screen.getByLabelText(/name/i);
      fireEvent.change(nameInput, { target: { value: 'My Settlement' } });
      expect(saveBtn).toBeEnabled();

      // Trimmed: whitespace-only names do not count as content.
      fireEvent.change(nameInput, { target: { value: '   ' } });
      expect(saveBtn).toBeDisabled();

      fireEvent.change(nameInput, { target: { value: 'My Settlement' } });
      expect(saveBtn).toBeEnabled();
    });
  });
});
