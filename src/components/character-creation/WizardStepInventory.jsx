import React, { useState, useEffect } from 'react';
// No component-specific CSS needed - uses shared wizard styles
import { useEquipmentSearch } from '../../hooks/ui/useEquipmentSearch.js';
import EquipmentSearchModal from './EquipmentSearchModal.jsx';

// The item-qty-gate family's whole-number check — mirrored locally from
// PartyInventory.jsx's isWholeQuantity (module-scoped there, not exported; that
// file is the read-only precedent for this lane). Whole integer ≥ 1, or not a
// quantity.
function isWholeQuantity(value) {
  const qty = Number(value);
  return Number.isInteger(qty) && qty >= 1;
}

// The item-qty-gate family's gold check — the isWholeQuantity idiom with the gold
// floor (whole ≥ 0, the field's min="0"). A blank/whitespace draft NEVER
// validates: Number('') === 0 would otherwise sneak a fabricated 0 past the
// floor — the retired per-keystroke `parseInt(v) || 0` onChange committed exactly
// that fabrication on every clear — so the blank guard comes first.
function isWholeGold(value) {
  const text = String(value).trim();
  if (text === '') return false;
  const gold = Number(text);
  return Number.isInteger(gold) && gold >= 0;
}

// Confirm-gated per-row quantity editor (owner ruling 2026-12-29 RUN8 triage A1 —
// the landed ItemQtyCell idiom from PartyInventory.jsx, mirrored into the wizard's
// itemMeta lane): the typed quantity stays a VERBATIM draft (null = no pending
// draft; the input mirrors the committed quantity); the confirm button — rendered
// only while a draft is pending — is gated on isWholeQuantity (whole ≥ 1, the
// canSave/canMove idiom) and is the ONLY committer, through the existing
// updateItemMeta patch lane. The retired per-keystroke onChange
// (`Math.max(1, parseInt(v, 10) || 1)`) FABRICATED a committed 1 from blank/0/1.5
// straight into the durable character JSON (consumers: the ×N sheet display,
// spell-component consumption, rations counting) — invalid input never commits.
// Draft state is per-row, per-client and ephemeral (working input); the committed
// quantity remains the wizard form's value.
function ItemQuantityField({ itemName, committedQuantity, onCommit }) {
  const [draft, setDraft] = useState(null);
  return (
    <>
      <input
        type="number"
        min="1"
        className="wizard-item-meta-qty"
        aria-label={`Quantity for ${itemName}`}
        value={draft ?? committedQuantity}
        onChange={(e) => setDraft(e.target.value)}
      />
      {draft !== null && (
        <button
          type="button"
          title={`Confirm quantity of ${itemName}`}
          aria-label={`Confirm quantity of ${itemName}`}
          disabled={!isWholeQuantity(draft)}
          onClick={() => {
            // The disabled gate already refuses invalid drafts; this guard keeps the
            // commit lane honest if it is ever invoked programmatically.
            if (!isWholeQuantity(draft)) return;
            setDraft(null);
            // Number() is a coercion of the VALIDATED draft (ItemQtyCell idiom) — the
            // committed meta is never the raw string, never a fabricated fallback.
            onCommit(Number(draft));
          }}
        >
          <i className="fa-solid fa-check" />
        </button>
      )}
    </>
  );
}

// Confirm-gated gold editor (owner ruling 2026-12-29 same-shape census site 1 —
// Class-A/C sibling of the A1 quantity fix): mirrors the ItemQuantityField idiom
// in this file. The retired per-keystroke onChange (`parseInt(v) || 0`)
// FABRICATED a committed 0 from a blank/cleared Gold field straight into the
// durable character JSON on the create AND edit lanes — the wizard validators
// (src/config/utils.js) explicitly skip `inventory`, and the controlled input
// snapped blank→0 instantly, so an empty draft was impossible and an accidental
// clear silently zeroed persisted gold. Now the typed gold stays a VERBATIM
// draft (null = no pending draft; the input mirrors the committed gold); the
// confirm button — rendered only while a draft is pending — is gated on
// isWholeGold (whole ≥ 0) and is the ONLY committer, through the existing
// onInventoryChange('gold', n) lane. Blank never commits; an explicit 0 is a
// valid confirmed choice. Draft state is per-client and ephemeral (working
// input); the committed gold remains the wizard form's value.
function GoldPiecesField({ committedGold, onCommit }) {
  const [draft, setDraft] = useState(null);
  return (
    <>
      <input
        type="number"
        min="0"
        aria-label="Gold Pieces"
        value={draft ?? committedGold}
        onChange={(e) => setDraft(e.target.value)}
      />
      {draft !== null && (
        <button
          type="button"
          title="Confirm gold pieces"
          aria-label="Confirm gold pieces"
          disabled={!isWholeGold(draft)}
          onClick={() => {
            // The disabled gate already refuses invalid drafts; this guard keeps the
            // commit lane honest if it is ever invoked programmatically.
            if (!isWholeGold(draft)) return;
            setDraft(null);
            // Number() is a coercion of the VALIDATED draft (ItemQuantityField idiom) —
            // the committed gold is never the raw string, never a fabricated fallback.
            onCommit(Number(draft));
          }}
        >
          <i className="fa-solid fa-check" />
        </button>
      )}
    </>
  );
}

const WizardStepInventory = React.memo(function WizardStepInventory({ stepNumber, formData, tempInventory, onInventoryChange, onTempInventoryChange }) {
  const {
    searchQuery,
    setSearchQuery,
    filteredEquipment,
    selectedCategory,
    showOnlySelectedBackpack,
    setShowOnlySelectedBackpack,
    showOnlySelectedEquipped,
    setShowOnlySelectedEquipped,
    searchField,
    setSearchField,
    handleEquipmentSelect,
    handleAddCustomItem,
    handleCategoryChange,
    handleSearchFieldFocus,
    uniqueCategories,
  } = useEquipmentSearch(tempInventory, onTempInventoryChange, onInventoryChange);

  // Raw text state for each textarea field - allows free typing including commas
  const [rawTexts, setRawTexts] = useState({ backpack: '', equipped: '' });
  // Track which field's textarea currently has focus
  const [focusedField, setFocusedField] = useState(null);

  // Sync raw text from items array when items change AND the field is NOT focused
  // This ensures the textarea updates when the search modal adds an item
  useEffect(() => {
    if (!focusedField) {
      setRawTexts({
        backpack: (tempInventory.backpack || []).join(', '),
        equipped: (tempInventory.equipped || []).join(', '),
      });
    }
  }, [tempInventory.backpack, tempInventory.equipped, focusedField]);

  const commitRawText = (fieldName) => {
    const raw = rawTexts[fieldName] || '';
    handleManualInputChange(fieldName, raw);
  };

  // Optional per-item quantity/description metadata — backpack itself stays
  // a comma-separated string list so all existing equipment checks work.
  const itemMeta = formData.inventory.itemMeta || {};

  const updateItemMeta = (itemName, patch) => {
    const meta = { ...itemMeta };
    const existingKey = Object.keys(meta).find(k => k.toLowerCase() === itemName.toLowerCase()) || itemName;
    meta[existingKey] = { quantity: 1, description: '', ...meta[existingKey], ...patch };
    onInventoryChange('itemMeta', meta);
  };

  // itemMeta is keyed by item NAME, so a rename must move the entry with it —
  // otherwise the quantity/description is orphaned under the old key and the
  // renamed item shows no description on the sheet.
  const metaKeyFor = (meta, name) =>
    Object.keys(meta).find(k => k.toLowerCase() === name.toLowerCase());

  const migrateMetaKey = (meta, oldName, newName) => {
    const oldKey = metaKeyFor(meta, oldName);
    if (!oldKey || oldKey === newName) return null;
    if (metaKeyFor(meta, newName)) return null; // collision with another entry — never merge blindly
    const next = { ...meta, [newName]: meta[oldKey] };
    delete next[oldKey];
    return next;
  };

  const handleManualInputChange = (field, value) => {
    const previous = tempInventory[field] || [];
    const items = value.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(item =>
      item.trim().replace(/^"|"$/g, '')
    ).filter(item => item.length > 0);

    onTempInventoryChange(field, items);
    onInventoryChange(field, items);

    // Rename detection on textarea commit: same item count and exactly one
    // name changed at the same position → treat as a rename and carry that
    // item's quantity/description over to the new name.
    if (items.length === previous.length) {
      const changedIndices = [];
      items.forEach((name, i) => {
        if (name !== previous[i]) changedIndices.push(i);
      });
      if (changedIndices.length === 1) {
        const i = changedIndices[0];
        const migrated = migrateMetaKey(itemMeta, previous[i], items[i]);
        if (migrated) onInventoryChange('itemMeta', migrated);
      }
    }
  };

  // Explicit rename from an Item Details row: migrate the meta entry and the
  // backpack/equipped array entries together so every consumer sees one name.
  const handleRenameItem = (oldName, newRaw) => {
    const newName = newRaw.trim();
    if (!newName || newName.toLowerCase() === oldName.toLowerCase()) return;
    const allNames = [...(tempInventory.backpack || []), ...(tempInventory.equipped || [])];
    if (allNames.some(name => name.toLowerCase() === newName.toLowerCase())) return;
    ['backpack', 'equipped'].forEach(field => {
      const current = tempInventory[field] || [];
      const next = current.map(name => (name === oldName ? newName : name));
      if (next.some((name, i) => name !== current[i])) {
        onTempInventoryChange(field, next);
        onInventoryChange(field, next);
      }
    });
    const migrated = migrateMetaKey(itemMeta, oldName, newName);
    if (migrated) onInventoryChange('itemMeta', migrated);
  };

  const renderItemDetails = () => {
    const items = [...new Set(tempInventory.backpack || [])];
    if (items.length === 0) return null;
    return (
      <div className="form-group">
        <label>Item Details (optional)</label>
        {items.map(itemName => {
          const meta = itemMeta[itemName]
            || Object.entries(itemMeta).find(([key]) => key.toLowerCase() === itemName.toLowerCase())?.[1]
            || {};
          return (
            <div key={itemName} className="wizard-item-meta-row">
              <input
                type="text"
                className="wizard-item-meta-name"
                aria-label={`Rename ${itemName}`}
                title="Rename item — quantity and description follow the new name"
                defaultValue={itemName}
                onBlur={(e) => handleRenameItem(itemName, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
              <ItemQuantityField
                itemName={itemName}
                committedQuantity={meta.quantity ?? 1}
                onCommit={(quantity) => updateItemMeta(itemName, { quantity })}
              />
              <input
                type="text"
                className="wizard-item-meta-desc"
                placeholder={`Description for ${itemName} (optional)`}
                aria-label={`Description for ${itemName}`}
                value={meta.description || ''}
                onChange={(e) => updateItemMeta(itemName, { description: e.target.value })}
              />
            </div>
          );
        })}
        <p className="field-description">Quantities and descriptions are stored alongside the item names — quantities show as ×N on the sheet, descriptions as a popup. Renaming an item here (or in the backpack list) keeps its quantity and description.</p>
      </div>
    );
  };

  const renderInputWithSearch = (label, fieldValue, fieldName, placeholder) => {
    const items = fieldValue;

    // Initialize raw text from items if empty (first render)
    const currentRaw = rawTexts[fieldName] !== undefined ? rawTexts[fieldName] : items.join(', ');

    const handleRawChange = (e) => {
      setRawTexts(prev => ({
        ...prev,
        [fieldName]: e.target.value,
      }));
    };

    const handleBlur = () => {
      commitRawText(fieldName);
      setFocusedField(null);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        commitRawText(fieldName);
      }
    };

    const handleFocus = () => {
      setFocusedField(fieldName);
    };

    return (
      <div className="form-group">
        <label>{label}</label>
        <div className="searchable-input-container">
          <textarea
            value={currentRaw}
            onChange={handleRawChange}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
            placeholder={placeholder}
            rows={3}
            className="inventory-textarea"
          />
          <div className="searchable-input-controls">
            <button
              type="button"
              className="search-equipment-btn"
              onClick={() => handleSearchFieldFocus(fieldName)}
            >
              🔍 Search Equipment
            </button>
          </div>
          {items.length > 0 && (
            <div className="inventory-items-preview">
              <span className="items-count">{items.length} item{items.length > 1 ? 's' : ''}</span>
              <div className="items-list">
                {items.slice(0, 5).map((item, idx) => (
                  <span key={idx} className="item-tag">{item}</span>
                ))}
                {items.length > 5 && (
                  <span className="item-tag more-items">+{items.length - 5} more</span>
                )}
              </div>
            </div>
          )}
        </div>
        <p className="field-description">{placeholder}</p>
      </div>
    );
  };

  return (
    <div className="wizard-step">
      <h2>Step {stepNumber}: Inventory</h2>

      <div className="form-group">
        <label>Gold Pieces *</label>
        <GoldPiecesField
          committedGold={formData.inventory.gold}
          onCommit={(gold) => onInventoryChange('gold', gold)}
        />
      </div>

      {renderInputWithSearch(
        'Backpack Items',
        tempInventory.backpack,
        'backpack',
        'Enter items separated by commas (e.g., Rope, Hempen, Torch, rations) or use Search Equipment'
      )}

      {renderItemDetails()}

      {renderInputWithSearch(
        'Equipped Items',
        tempInventory.equipped,
        'equipped',
        'Enter items separated by commas (e.g., Longsword, Chain mail, Shield) or use Search Equipment. First weapon will be in main hand, and second weapon will be in offhand.'
      )}

      <EquipmentSearchModal
        showSearchModal={searchField !== null}
        onClose={() => {
          setFocusedField(null);
          setSearchField(null);
          setSearchQuery('');
        }}
        filteredEquipment={filteredEquipment}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedCategory={selectedCategory}
        onCategoryChange={handleCategoryChange}
        showOnlySelected={searchField === 'backpack' ? showOnlySelectedBackpack : showOnlySelectedEquipped}
        onShowOnlySelectedChange={(checked) => {
          if (searchField === 'backpack') {
            setShowOnlySelectedBackpack(checked);
          } else if (searchField === 'equipped') {
            setShowOnlySelectedEquipped(checked);
          }
        }}
        onEquipmentSelect={handleEquipmentSelect}
        onAddCustomItem={handleAddCustomItem}
        currentItemCount={searchField === 'backpack' ? (tempInventory.backpack || []).length : (tempInventory.equipped || []).length}
        searchField={searchField}
        uniqueCategories={uniqueCategories}
      />
    </div>
  );
});

export default WizardStepInventory;
