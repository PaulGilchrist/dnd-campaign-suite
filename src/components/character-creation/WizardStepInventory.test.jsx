// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:59:05
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WizardStepInventory from './WizardStepInventory.jsx';

// Hook is mocked to keep this lane deterministic (no equipment.json fetch).
vi.mock('../../hooks/ui/useEquipmentSearch.js', () => {
  return { useEquipmentSearch: vi.fn() };
});

// Minimal stub of EquipmentSearchModal covering ONLY the parent-wiring seam
// this step drives: open/close dispatch, count derivation, only-selected
// routing, and item-select pass-through. Modal internals are covered by
// EquipmentSearchModal.test.jsx (#365/#372 shared-component lane).
vi.mock('./EquipmentSearchModal.jsx', () => ({
  default: function EquipmentSearchModal({
    showSearchModal,
    onClose,
    filteredEquipment,
    showOnlySelected,
    onShowOnlySelectedChange,
    onEquipmentSelect,
    currentItemCount = 0,
  }) {
    if (!showSearchModal) return null;
    return (
      <div data-testid="equipment-search-modal">
        <button onClick={onClose}>✕</button>
        <label>
          <input
            type="checkbox"
            checked={showOnlySelected}
            onChange={(e) => onShowOnlySelectedChange(e.target.checked)}
          />
          Only selected
        </label>
        <span className="modal-item-count">{currentItemCount} selected</span>
        {filteredEquipment.map((item) => (
          <div key={item.index} className="stub-equipment-row" onClick={() => onEquipmentSelect(item)}>
            {item.name}
          </div>
        ))}
      </div>
    );
  },
}));

import { useEquipmentSearch } from '../../hooks/ui/useEquipmentSearch.js';

// Free-text inventory lists are user input, not rules data — plain names.
const createMockHookReturn = (overrides = {}) => ({
  searchQuery: '',
  setSearchQuery: vi.fn(),
  filteredEquipment: [],
  selectedCategory: 'All',
  showOnlySelectedBackpack: false,
  setShowOnlySelectedBackpack: vi.fn(),
  showOnlySelectedEquipped: false,
  setShowOnlySelectedEquipped: vi.fn(),
  searchField: null,
  setSearchField: vi.fn(),
  handleEquipmentSelect: vi.fn(),
  handleAddCustomItem: vi.fn(),
  handleCategoryChange: vi.fn(),
  handleSearchFieldFocus: vi.fn(),
  uniqueCategories: ['All', 'Weapons', 'Armor'],
  ...overrides,
});

const createMockProps = (overrides = {}) => ({
  stepNumber: 16,
  formData: { inventory: { gold: 15 } },
  tempInventory: {
    backpack: ['Rope', 'Torch'],
    equipped: ['Longsword', 'Chain mail'],
  },
  onInventoryChange: vi.fn(),
  onTempInventoryChange: vi.fn(),
  ...overrides,
});

// DOM order: [0] backpack textarea, [1] equipped textarea
// (meta description inputs are <input>, not .inventory-textarea).
const textareaFor = (container, field) =>
  container.querySelectorAll('.inventory-textarea')[field === 'backpack' ? 0 : 1];

const tagTexts = (container) =>
  [...container.querySelectorAll('.inventory-items-preview .item-tag:not(.more-items)')].map((el) => el.textContent);

describe('WizardStepInventory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useEquipmentSearch.mockReturnValue(createMockHookReturn());
  });

  it('renders header, gold with initial value, both inventories, search buttons — no modal until opened', () => {
    const { container } = render(<WizardStepInventory {...createMockProps()} />);
    expect(screen.getByText('Step 16: Inventory')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Gold Pieces/i })).toHaveValue(15);
    expect(screen.getByText('Backpack Items')).toBeInTheDocument();
    expect(screen.getByText('Equipped Items')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Search Equipment/ })).toHaveLength(2);
    expect(container.querySelectorAll('.inventory-textarea')).toHaveLength(2);
    expect(screen.queryByTestId('equipment-search-modal')).not.toBeInTheDocument();
  });

  // Confirm-gated gold commit (item-qty-gate family, owner ruling 2026-12-29
  // same-shape census site 1 — Class-A/C sibling of the A1 quantity fix; mirrors
  // the ItemQuantityField idiom in this file): the retired per-keystroke
  // `parseInt(v) || 0` onChange FABRICATED a committed 0 from a blank/cleared
  // Gold field straight into the durable character JSON (create + edit lanes;
  // the wizard validators skip `inventory`). The typed gold now stays a verbatim
  // draft and only a whole-number ≥ 0 confirm commits — blank never commits.
  // The old pin (`'' → 0`, `'10.5' → 10` per keystroke) is RETIRED with the lane.
  describe('gold confirm gate (no fabricated commit)', () => {
    const confirmName = 'Confirm gold pieces';

    it('a clean field shows no confirm button; typing alone never commits — every invalid draft keeps the input VERBATIM with the confirm gated', () => {
      const props = createMockProps();
      render(<WizardStepInventory {...props} />);
      const gold = screen.getByRole('spinbutton', { name: /^Gold Pieces$/i });
      // Seeded committed display, no draft yet.
      expect(gold.value).toBe('15');
      expect(screen.queryByRole('button', { name: confirmName })).not.toBeInTheDocument();

      for (const bad of ['', '-5', '10.5']) {
        fireEvent.change(gold, { target: { value: bad } });
        // No silent rewrite: the input still shows exactly what was typed (never 0, never clamped).
        expect(gold.value).toBe(bad);
        // A draft is pending → the confirm button exists but stays gated.
        const confirm = screen.getByRole('button', { name: confirmName });
        expect(confirm.disabled).toBe(true);
        // Disabled form controls swallow the click: no fabricated gold commits.
        fireEvent.click(confirm);
        expect(props.onInventoryChange).not.toHaveBeenCalledWith('gold', expect.anything());
      }
    });

    it('a whole number ≥ 0 re-enables confirm and the commit carries the VALIDATED number as a NUMBER; the draft clears and the input reads the committed value', () => {
      const props = createMockProps();
      const { rerender } = render(<WizardStepInventory {...props} />);
      const gold = screen.getByRole('spinbutton', { name: /^Gold Pieces$/i });

      // Typing a VALID number alone still never commits — the draft waits for confirm.
      fireEvent.change(gold, { target: { value: '100' } });
      expect(gold.value).toBe('100');
      expect(props.onInventoryChange).not.toHaveBeenCalledWith('gold', expect.anything());

      // 0 is a VALID explicit gold amount (unlike a blank draft) — confirm enables.
      fireEvent.change(gold, { target: { value: '0' } });
      expect(screen.getByRole('button', { name: confirmName }).disabled).toBe(false);

      fireEvent.change(gold, { target: { value: '250' } });
      const confirm = screen.getByRole('button', { name: confirmName });
      expect(confirm.disabled).toBe(false);
      fireEvent.click(confirm);

      // The committed value carries the NUMBER the gate validated — never the raw
      // string, never a fabricated fallback.
      expect(props.onInventoryChange).toHaveBeenCalledWith('gold', 250);

      // Draft cleared: the input reads the round-tripped committed gold and the
      // confirm affordance is gone until the next keystroke.
      rerender(<WizardStepInventory {...props} formData={{ inventory: { gold: 250 } }} />);
      expect(gold.value).toBe('250');
      expect(screen.queryByRole('button', { name: confirmName })).not.toBeInTheDocument();
    });
  });

  it.each([
    ['backpack', 'Drums, Guitar', ['Drums', 'Guitar']],
    ['backpack', ', Rope, , Torch,', ['Rope', 'Torch']],
    ['backpack', '"Lute, travel-size", Torch', ['Lute, travel-size', 'Torch']],
    ['backpack', '', []],
    ['equipped', 'Longsword, Shield', ['Longsword', 'Shield']],
  ])('blur on %s textarea commits "%s" as %j to both handlers', (field, value, items) => {
    const props = createMockProps();
    const { container } = render(<WizardStepInventory {...props} />);
    const textarea = textareaFor(container, field);
    fireEvent.change(textarea, { target: { value } });
    fireEvent.blur(textarea);
    expect(props.onTempInventoryChange).toHaveBeenCalledWith(field, items);
    expect(props.onInventoryChange).toHaveBeenCalledWith(field, items);
  });

  it('Enter commits the textarea but Shift+Enter does not', () => {
    const props = createMockProps();
    const { container } = render(<WizardStepInventory {...props} />);
    const textarea = textareaFor(container, 'backpack');

    fireEvent.change(textarea, { target: { value: 'Dagger, Arrow' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(props.onTempInventoryChange).toHaveBeenCalledWith('backpack', ['Dagger', 'Arrow']);
    expect(props.onInventoryChange).toHaveBeenCalledWith('backpack', ['Dagger', 'Arrow']);

    props.onInventoryChange.mockClear();
    props.onTempInventoryChange.mockClear();

    fireEvent.change(textarea, { target: { value: 'Sword, Shield' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(props.onInventoryChange).not.toHaveBeenCalled();
    expect(props.onTempInventoryChange).not.toHaveBeenCalled();
  });

  it.each([
    [['Rope'], ['Rope'], '1 item', null],
    [
      ['Rope', 'Torch', 'Rations', 'Dagger', 'Shield', 'Potion', 'Map'],
      ['Rope', 'Torch', 'Rations', 'Dagger', 'Shield'],
      '7 items',
      '+2 more',
    ],
  ])('backpack preview shows count "%s", exact tags %j, overflow %s', (items, visibleTags, countText, moreText) => {
    const { container } = render(
      <WizardStepInventory {...createMockProps({ tempInventory: { backpack: items, equipped: [] } })} />
    );
    expect(screen.getByText(countText)).toBeInTheDocument();
    // equipped is empty in every case, so all tags belong to the backpack preview.
    expect(tagTexts(container)).toEqual(visibleTags);
    if (moreText) {
      expect(screen.getByText(moreText)).toBeInTheDocument();
    } else {
      expect(screen.queryByText(/\+ \d+ more/)).not.toBeInTheDocument();
    }
  });

  it('renders no item previews or item-details section when both inventories are empty', () => {
    const { container } = render(
      <WizardStepInventory {...createMockProps({ tempInventory: { backpack: [], equipped: [] } })} />
    );
    expect(container.querySelector('.inventory-items-preview')).not.toBeInTheDocument();
    expect(screen.queryByText('Item Details (optional)')).not.toBeInTheDocument();
  });

  it('syncs textarea text from tempInventory when items change and no field is focused', () => {
    const props = createMockProps();
    const { container, rerender } = render(<WizardStepInventory {...props} />);
    expect(textareaFor(container, 'backpack')).toHaveValue('Rope, Torch');

    rerender(
      <WizardStepInventory {...createMockProps({ tempInventory: { backpack: ['Rope', 'Torch', 'Potion'], equipped: ['Longsword', 'Chain mail'] } })} />
    );
    expect(textareaFor(container, 'backpack')).toHaveValue('Rope, Torch, Potion');
  });

  it('keeps in-progress typing when an externally changed field has focus', () => {
    const props = createMockProps();
    const { container, rerender } = render(<WizardStepInventory {...props} />);
    const textarea = textareaFor(container, 'backpack');
    fireEvent.focus(textarea);
    fireEvent.change(textarea, { target: { value: 'Custom Item' } });

    rerender(
      <WizardStepInventory {...createMockProps({ tempInventory: { backpack: ['Rope', 'Torch', 'Potion'], equipped: ['Longsword', 'Chain mail'] } })} />
    );
    expect(textarea).toHaveValue('Custom Item');
  });

  it('search buttons dispatch handleSearchFieldFocus with the matching field', () => {
    const handleSearchFieldFocus = vi.fn();
    useEquipmentSearch.mockReturnValue(createMockHookReturn({ handleSearchFieldFocus }));
    render(<WizardStepInventory {...createMockProps()} />);
    const buttons = screen.getAllByRole('button', { name: /Search Equipment/ });
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    expect(handleSearchFieldFocus).toHaveBeenCalledTimes(2);
    expect(handleSearchFieldFocus).toHaveBeenNthCalledWith(1, 'backpack');
    expect(handleSearchFieldFocus).toHaveBeenNthCalledWith(2, 'equipped');
  });

  describe('EquipmentSearchModal wiring', () => {
    it.each([
      ['backpack', ['Rope', 'Torch'], ['Longsword', 'Chain mail', 'Shield'], 2, true],
      ['equipped', ['Rope', 'Torch'], ['Longsword', 'Chain mail', 'Shield'], 3, false],
    ])('opens for %s with its count and routes only-selected flag to that field', (field, backpack, equipped, expectedCount, expectedChecked) => {
      const setSearchField = vi.fn();
      const setSearchQuery = vi.fn();
      const setShowOnlySelectedBackpack = vi.fn();
      const setShowOnlySelectedEquipped = vi.fn();
      const handleEquipmentSelect = vi.fn();
      const club = { index: 'club', name: 'Club' };
      useEquipmentSearch.mockReturnValue(
        createMockHookReturn({
          searchField: field,
          setSearchField,
          setSearchQuery,
          handleEquipmentSelect,
          setShowOnlySelectedBackpack,
          setShowOnlySelectedEquipped,
          showOnlySelectedBackpack: true,
          showOnlySelectedEquipped: false,
          filteredEquipment: [club],
        })
      );
      const props = createMockProps({ tempInventory: { backpack, equipped } });
      render(<WizardStepInventory {...props} />);

      const modal = screen.getByTestId('equipment-search-modal');
      expect(modal).toBeInTheDocument();
      expect(screen.getByText(`${expectedCount} selected`)).toBeInTheDocument();
      // backpack param: checkbox true comes from backpack flag; equipped param:
      // backpack flag is true but equipped flag is false -> unchecked (proves routing).
      const checkbox = screen.getByRole('checkbox');
      if (expectedChecked) {
        expect(checkbox).toBeChecked();
      } else {
        expect(checkbox).not.toBeChecked();
      }

      // Clicking toggles: backpack starts checked -> false, equipped unchecked -> true.
      fireEvent.click(checkbox);
      const expectedSetter = field === 'backpack' ? setShowOnlySelectedBackpack : setShowOnlySelectedEquipped;
      const otherSetter = field === 'backpack' ? setShowOnlySelectedEquipped : setShowOnlySelectedBackpack;
      expect(expectedSetter).toHaveBeenCalledWith(!expectedChecked);
      expect(otherSetter).not.toHaveBeenCalled();

      fireEvent.click(screen.getByText('Club'));
      expect(handleEquipmentSelect).toHaveBeenCalledWith(club);
    });

    it('closing via ✕ clears the search field and query', () => {
      const setSearchField = vi.fn();
      const setSearchQuery = vi.fn();
      useEquipmentSearch.mockReturnValue(
        createMockHookReturn({ searchField: 'backpack', setSearchField, setSearchQuery })
      );
      render(<WizardStepInventory {...createMockProps()} />);
      fireEvent.click(screen.getByText('✕'));
      expect(setSearchField).toHaveBeenCalledWith(null);
      expect(setSearchQuery).toHaveBeenCalledWith('');
    });
  });

  describe('item details (itemMeta)', () => {
    it('reflects existing itemMeta case-insensitively, defaulting missing meta to qty 1 and empty description', () => {
      render(
        <WizardStepInventory
          {...createMockProps({
            formData: { inventory: { gold: 15, itemMeta: { rope: { quantity: 2, description: 'hempen' } } } },
          })}
        />
      );
      expect(screen.getByLabelText('Quantity for Rope')).toHaveValue(2);
      expect(screen.getByLabelText('Description for Rope')).toHaveValue('hempen');
      expect(screen.getByLabelText('Quantity for Torch')).toHaveValue(1);
      expect(screen.getByLabelText('Description for Torch')).toHaveValue('');
    });

    it('writes exact itemMeta patches, merging existing meta and preserving the original key casing', () => {
      const props = createMockProps({
        formData: { inventory: { gold: 15, itemMeta: { rope: { quantity: 2, description: 'hempen' } } } },
      });
      const { rerender } = render(<WizardStepInventory {...props} />);

      // Quantity commits are confirm-gated (item-qty-gate family): typing stages a
      // verbatim draft and the per-row confirm button commits the validated number
      // through the same updateItemMeta patch lane.
      fireEvent.change(screen.getByLabelText('Quantity for Torch'), { target: { value: '4' } });
      fireEvent.click(screen.getByRole('button', { name: 'Confirm quantity of Torch' }));
      // Untouched rope meta is copied through with its lowercase key preserved.
      expect(props.onInventoryChange).toHaveBeenCalledWith('itemMeta', {
        rope: { quantity: 2, description: 'hempen' },
        Torch: { quantity: 4, description: '' },
      });

      // Parent round-trips the new meta back down as props (case-insensitive
      // lookup must find lowercase "rope" when editing "Rope").
      rerender(
        <WizardStepInventory
          {...props}
          formData={{ inventory: { gold: 15, itemMeta: { rope: { quantity: 2, description: 'hempen' }, Torch: { quantity: 4, description: '' } } } }}
        />
      );
      fireEvent.change(screen.getByLabelText('Description for Rope'), { target: { value: '50 feet' } });
      expect(props.onInventoryChange).toHaveBeenLastCalledWith('itemMeta', {
        rope: { quantity: 2, description: '50 feet' },
        Torch: { quantity: 4, description: '' },
      });
    });

    // Confirm-gated quantity commit (item-qty-gate family, owner ruling 2026-12-29
    // RUN8 triage A1 — mirrors the landed PartyInventory ItemQtyCell idiom): the
    // retired per-keystroke `Math.max(1, parseInt || 1)` onChange FABRICATED a
    // committed 1 from blank/0/1.5 straight into the durable character JSON. The
    // typed quantity now stays a verbatim draft and only a whole-number ≥ 1 confirm
    // commits — through the same updateItemMeta patch lane.
    describe('quantity confirm gate (no fabricated commit)', () => {
      const confirmName = 'Confirm quantity of Torch';

      it('a clean row shows no confirm button; every invalid typed qty keeps the input VERBATIM with the confirm gated — the itemMeta lane never arms', () => {
        const props = createMockProps();
        render(<WizardStepInventory {...props} />);
        const qty = screen.getByLabelText('Quantity for Torch');
        // Seeded committed display (no meta entry → the 1 default), no draft yet.
        expect(qty.value).toBe('1');
        expect(screen.queryByRole('button', { name: confirmName })).not.toBeInTheDocument();

        for (const bad of ['0', '-5', '1.5', '']) {
          fireEvent.change(qty, { target: { value: bad } });
          // No silent rewrite: the input still shows exactly what was typed (never 1, never clamped).
          expect(qty.value).toBe(bad);
          // A draft is pending → the confirm button exists but stays gated.
          const confirm = screen.getByRole('button', { name: confirmName });
          expect(confirm.disabled).toBe(true);
          // Disabled form controls swallow the click: no fabricated quantity commits.
          fireEvent.click(confirm);
          expect(props.onInventoryChange).not.toHaveBeenCalledWith('itemMeta', expect.anything());
        }
      });

      it('a whole number ≥ 1 re-enables confirm and the commit carries the VALIDATED number as a NUMBER; the draft clears and the input reads the committed value', () => {
        const props = createMockProps();
        const { rerender } = render(<WizardStepInventory {...props} />);
        const qty = screen.getByLabelText('Quantity for Torch');

        fireEvent.change(qty, { target: { value: '0' } });
        expect(screen.getByRole('button', { name: confirmName }).disabled).toBe(true);

        fireEvent.change(qty, { target: { value: '3' } });
        expect(qty.value).toBe('3');
        const confirm = screen.getByRole('button', { name: confirmName });
        expect(confirm.disabled).toBe(false);
        fireEvent.click(confirm);

        // The committed patch carries the NUMBER the gate validated — never the raw
        // string, never a fabricated fallback.
        expect(props.onInventoryChange).toHaveBeenCalledWith('itemMeta', {
          Torch: { quantity: 3, description: '' },
        });

        // Draft cleared: the input reads the round-tripped committed quantity and the
        // confirm affordance is gone until the next keystroke.
        rerender(
          <WizardStepInventory
            {...props}
            formData={{ inventory: { gold: 15, itemMeta: { Torch: { quantity: 3, description: '' } } } }}
          />
        );
        expect(qty.value).toBe('3');
        expect(screen.queryByRole('button', { name: confirmName })).not.toBeInTheDocument();
      });
    });

    describe('rename preserves itemMeta', () => {
      const metaProps = () =>
        createMockProps({
          formData: {
            inventory: { gold: 15, itemMeta: { Rope: { quantity: 2, description: '50 ft hempen' } } },
          },
        });

      it('renames from an Item Details row, migrating the meta entry and the backpack entry together', () => {
        const props = metaProps();
        render(<WizardStepInventory {...props} />);
        fireEvent.blur(screen.getByLabelText('Rename Rope'), { target: { value: 'Silken Rope' } });
        expect(props.onTempInventoryChange).toHaveBeenCalledWith('backpack', ['Silken Rope', 'Torch']);
        expect(props.onInventoryChange).toHaveBeenCalledWith('backpack', ['Silken Rope', 'Torch']);
        expect(props.onInventoryChange).toHaveBeenCalledWith('itemMeta', {
          'Silken Rope': { quantity: 2, description: '50 ft hempen' },
        });
        // Equipped list has no Rope entry — nothing to rewrite there.
        expect(props.onInventoryChange).not.toHaveBeenCalledWith('equipped', expect.anything());
      });

      it('blocks a details-row rename colliding with another item or matching the current name case-insensitively', () => {
        const props = metaProps();
        render(<WizardStepInventory {...props} />);
        const renameInput = screen.getByLabelText('Rename Rope');

        // Collides with the "Torch" entry (case/whitespace-insensitive match).
        fireEvent.blur(renameInput, { target: { value: ' torch ' } });
        // Same name, different casing — a no-op, must not rewrite the entry.
        fireEvent.blur(renameInput, { target: { value: 'rope' } });
        expect(props.onTempInventoryChange).not.toHaveBeenCalled();
        expect(props.onInventoryChange).not.toHaveBeenCalledWith('backpack', expect.anything());
        expect(props.onInventoryChange).not.toHaveBeenCalledWith('itemMeta', expect.anything());
      });

      it('carries quantity/description across a single-name rename committed in the backpack textarea', () => {
        const props = metaProps();
        const { container } = render(<WizardStepInventory {...props} />);
        const textarea = textareaFor(container, 'backpack');
        fireEvent.change(textarea, { target: { value: 'Silken Rope, Torch' } });
        fireEvent.blur(textarea);
        expect(props.onInventoryChange).toHaveBeenCalledWith('backpack', ['Silken Rope', 'Torch']);
        expect(props.onInventoryChange).toHaveBeenCalledWith('itemMeta', {
          'Silken Rope': { quantity: 2, description: '50 ft hempen' },
        });
      });

      it('does NOT migrate meta for commits that are not a single-position rename (two names changed, or item count changed)', () => {
        const props = metaProps();
        const { container } = render(<WizardStepInventory {...props} />);
        const textarea = textareaFor(container, 'backpack');

        // Two names changed at once — ambiguous, not treated as a rename.
        fireEvent.change(textarea, { target: { value: 'Silken Rope, Hempen Torch' } });
        fireEvent.blur(textarea);
        expect(props.onInventoryChange).toHaveBeenCalledWith('backpack', ['Silken Rope', 'Hempen Torch']);
        expect(props.onInventoryChange).not.toHaveBeenCalledWith('itemMeta', expect.anything());

        // Item count differs from the previous list — an add/remove, not a rename.
        props.onInventoryChange.mockClear();
        fireEvent.change(textarea, { target: { value: 'Silken Rope, Hempen Torch, Rations' } });
        fireEvent.blur(textarea);
        expect(props.onInventoryChange).not.toHaveBeenCalledWith('itemMeta', expect.anything());
      });
    });
  });
});
