import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { subscribeToSSE } from '../../services/ui/sseClient.js';
import utils from '../../services/ui/utils.js';
import { addEntry } from '../../services/ui/logService.js';
import { loadEquipment, loadMagicItems } from '../../services/ui/dataLoader.js';
import { loadInventory, applyItemIntent, adjustCurrency, transferInventory, normalizeInventory } from '../../services/campaign/inventoryService.js';
import { characterCurrency } from '../../services/campaign/characterCurrency.js';
import { CATALOG_SOURCE_CUSTOM, equipmentDescriptionText, findMagicItemByName, magicItemDescriptionText } from '../../services/items/catalogItems.js';
import { isWholeQuantity } from '../../services/shared/quantityUtils.js';
import Popup from '../common/Popup.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import CatalogItemPickerModal from '../common/CatalogItemPickerModal.jsx';
import useDeleteRequest from '../common/useDeleteRequest.js';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import './PartyInventory.css';

const CURRENCIES = [
  { key: 'pp', label: 'Platinum', icon: 'fa-solid fa-coins' },
  { key: 'gp', label: 'Gold', icon: 'fa-solid fa-circle-dollar-to-slot' },
  { key: 'sp', label: 'Silver', icon: 'fa-solid fa-medal' },
  { key: 'cp', label: 'Copper', icon: 'fa-solid fa-hand-holding-dollar' },
];

const AMOUNT_CHIPS = [1, 10, 100];

const CURRENCY_KEYS = CURRENCIES.map(({ key }) => key);

// Trailing debounce for currency chip writes (backlog 2026-10-24): a click-burst
// collapses to ONE flush ~400 ms after the last click. Each click still updates the
// optimistic local balance instantly; the burst flushes as the summed signed per-coin
// DELTA posted to the atomic server adjust lane — never a document snapshot, so a
// second GM window pressing within the same window lands additively instead of being
// clobbered (cross-tab full-doc clobber fix). Benign network/save debounce
// (no-timers guard).
const CURRENCY_PERSIST_DEBOUNCE_MS = 400;

const EMPTY_FORM = { id: '', name: '', quantity: 1, description: '' };

// QA backlog 2026-11-24: an invalid Quantity in the Add/Edit modal (0, −3, 1.5, blank)
// used to be silently rewritten to 1 — once at the keystroke (Math.max clamp in the
// input's onChange) and again before the POST. The field now holds the raw input and
// Save is gated on a whole number ≥ 1 by the SAME disabled-button idiom as the blank
// name: an honest refusal instead of a quiet fix. The ROW stepper's auto-save lane
// joined this gate on owner ruling 2026-12-29 (RUN8 triage A1): it keeps the typed
// quantity VERBATIM as a draft and commits through a confirm button gated on this same
// whole-number ≥ 1 check — the `parseInt || 1` fabrication is retired everywhere.
// The predicate itself lives in the shared util (src/services/shared/
// quantityUtils.js — owner-ruled tidy 2026-12-29, item 6b: this file's
// canonical body was extracted there byte-identically and the three mirrors
// now import it).

// Move-modal draft stepping (Class C extension of the item-qty-gate family, owner
// ruling B4-1): the move draft holds raw typed input — the field is never rewritten
// (the CTA gate is the feedback) — so a ± click re-parses the draft and clamps into
// [1, party stack]. A stepper click is an explicit numeric command, so normalizing
// there is honest; a blank/non-numeric draft steps from 0.
function stepMoveQuantity(draft, delta, stack) {
  const parsed = Number(draft);
  const base = Number.isFinite(parsed) ? Math.round(parsed) : 0;
  return Math.max(1, Math.min(stack, base + delta));
}

// Row label for the 409 conflict alert — mirrors the server's itemConflict fallback
// (trimmed name, row id when no name is known). setQty/delete intents carry `name`;
// modal update intents carry the row under `item`.
function conflictItemLabel(intent) {
  const name = intent.name || intent.item?.name;
  const label = typeof name === 'string' && name.trim() ? name.trim() : (intent.id || intent.item?.id);
  return `"${label}"`;
}

// Intent-failure copy (QA backlog 2026-11-24 native-dialog sweep): the
// module-sentence builder stays byte-identical to the retired alert copy —
// 409s speak the trimmed "deleted elsewhere… current list" sentences (no dead
// "reload the list" advice, adoption is live), non-409s quote the server.
function intentFailureCopy(intent, merged, error) {
  if (intent.action === 'delete') {
    return merged
      ? `Party item ${conflictItemLabel(intent)} was already deleted elsewhere — this window now shows the current list.`
      : `Delete failed: ${error.message}`;
  }
  return merged
    ? `Party item ${conflictItemLabel(intent)} was deleted elsewhere — this window now shows the current list; your edit was NOT saved.`
    : `Save failed: ${error.message}`;
}

// Stale-save (409) intents against a modal-carried row reopen the EDITOR with
// the honest copy in-modal (Quests-planner banner idiom); everything else —
// setQty/add drift, delete races, currency/transfer/move failures — rides the
// root action-error strip. Extracted so flushPersist's catch stays inside the
// complexity cap (one options param keeps max-params honest too).
function routeIntentFailure({ copy, intent, merged, editFormOpen, openEditWith, showActionError }) {
  if (merged && intent.item && !editFormOpen) {
    openEditWith({ ...intent.item }, copy);
    return;
  }
  showActionError(copy);
}

// Named destructive/transfer confirm over the shared DeleteConfirmModal
// role="dialog" tier (QA backlog 2026-11-24: retires the lane's five native
// window.confirms — Give, party→player Move, From-Players item/currency
// To Party, Delete item — onto the same chrome the Notes/Sessions/EB rows ride).
// The staged descriptor carries the retired native copy VERBATIM as the
// question body; Cancel/Escape/backdrop are fully inert (zero POST), and
// `confirm` is the ONLY writer, executing the SAME single /adjust|/transfer|
// /inventory/item POST and the same exactly-one log row as before.
function PartyInventoryConfirmModal({ pending, onCancel, onConfirm }) {
  if (!pending) return null;
  return (
    <DeleteConfirmModal
      titleId="pi-confirm-title"
      title={pending.title}
      confirmLabel={pending.confirmLabel}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {pending.message}
    </DeleteConfirmModal>
  );
}

const sortByName = (items) => [...items].sort((a, b) => a.name.localeCompare(b.name));

// Equipment-name matching normalization (backlog 2026-10-24): lowercase, trim, collapse
// whitespace, and PHB sort-order inversion — "Rope, Hempen" ≡ "Hempen Rope" via a single
// comma split, but only when the comma sits outside parentheses so thousands separators
// ("Agate (1,000 gp)") stay verbatim. Deliberately conservative: no substring or
// edit-distance fuzzy matching — "Rope" alone must NOT match "Hempen Rope". When several
// entries normalize to the same key, Array#find resolves to the first in data order
// (deterministic; pinned by tests).
function normalizeEquipmentName(name) {
  const text = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const comma = text.indexOf(',');
  if (comma === -1 || text.slice(0, comma).includes('(')) return text;
  const head = text.slice(0, comma).trim();
  const tail = text.slice(comma + 1).trim();
  return head && tail ? `${tail} ${head}` : text;
}

function findEquipmentByName(equipmentData, name) {
  const query = normalizeEquipmentName(name);
  return equipmentData.find(eq => normalizeEquipmentName(eq.name) === query) || null;
}

function normalizeBackpack(backpack) {
  if (!Array.isArray(backpack)) return [];
  return backpack
    .map(item => (typeof item === 'string' ? item.trim() : (item && typeof item.name === 'string' ? item.name.trim() : '')))
    .filter(name => name.length > 0);
}

function playerItemQuantity(character, name) {
  const backpack = normalizeBackpack(character.inventory?.backpack);
  const present = backpack.filter(n => n.toLowerCase() === name.toLowerCase()).length;
  const meta = (character.inventory?.itemMeta || {})[name]
    || Object.entries(character.inventory?.itemMeta || {}).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
  const metaQty = meta && Number.isFinite(Number(meta.quantity)) ? Math.floor(Number(meta.quantity)) : 1;
  return Math.max(present, metaQty);
}

function playerItemDescription(character, name) {
  const meta = (character.inventory?.itemMeta || {})[name]
    || Object.entries(character.inventory?.itemMeta || {}).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
  return (meta && meta.description) || '';
}

// Exact-catalog row for the typeahead (QA backlog 2026-12-30): the Browse
// picker keeps its exact-match result row visible, but the typeahead used to
// EXCLUDE exact matches — an exact catalog name rendered zero rows, hiding
// that the typed name IS a catalog row. Equipment before magic mirrors
// handleNameChange's autofill priority, so the shared-name face ("Potion of
// Healing" sits in both catalogs) tags the row the way autofill resolves it.
// The partial pass keeps its own `!== query` exclusion, so this pinned row
// renders exactly once.
function findExactCatalogSuggestion(equipmentData, magicItemData, query) {
  const equipment = equipmentData.find(eq => eq.name.toLowerCase() === query);
  if (equipment) return { key: `exact:${equipment.index || equipment.name}`, name: equipment.name, source: 'Equipment' };
  const magic = (magicItemData || []).find(mi => mi.name.toLowerCase() === query);
  if (magic) return { key: `exact:${magic.index || magic.name}`, name: magic.name, source: 'Magic item' };
  return null;
}

// Typeahead over BOTH catalogs (owner ask 2026-12-28): equipment rows and
// magic-item rows share one suggestion list, each tagged with its source so a
// GM can tell "Longsword" (Equipment) from "Longsword +1" (Magic item) at a
// glance. Picking a suggestion only fills the NAME — the description autofill
// stays the single lane it always was (handleNameChange, below), which now
// also resolves magic-item names through findMagicItemByName. The exact-match
// row is pinned FIRST (parity with the picker's visible exact-match result
// row); this input has NO Enter handler — suggestions are picked by mousedown,
// and the visible row is the affordance (no keyboard architecture added).
function EquipmentNameInput({ value, onChange, equipmentData, magicItemData, id }) {
  const [showSuggestions, setShowSuggestions] = useState(false);

  const suggestions = useMemo(() => {
    const query = value.trim().toLowerCase();
    if (!query) return [];
    const exact = findExactCatalogSuggestion(equipmentData, magicItemData, query);
    const equipment = equipmentData
      .filter(eq => eq.name.toLowerCase().includes(query) && eq.name.toLowerCase() !== query)
      .slice(0, 6)
      .map(eq => ({ key: `equipment:${eq.index || eq.name}`, name: eq.name, source: 'Equipment' }));
    const magic = (magicItemData || [])
      .filter(mi => mi.name.toLowerCase().includes(query) && mi.name.toLowerCase() !== query)
      .slice(0, 6)
      .map(mi => ({ key: `magic:${mi.index || mi.name}`, name: mi.name, source: 'Magic item' }));
    return [...(exact ? [exact] : []), ...equipment, ...magic].slice(0, 8);
  }, [value, equipmentData, magicItemData]);

  return (
    <div className="pi-name-input-wrap">
      <input
        id={id}
        type="text"
        className="ct-input"
        value={value}
        placeholder="Item name (free text allowed)…"
        autoComplete="off"
        autoFocus
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setShowSuggestions(true)}
        onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
      />
      {showSuggestions && suggestions.length > 0 && (
        <ul className="pi-suggestions">
          {suggestions.map(s => (
            <li key={s.key}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(s.name);
                  setShowSuggestions(false);
                }}
              >
                {s.name}
                <span className="pi-suggestion-source">{s.source}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Row-scoped step labels (backlog 2026-11-17 CD): the generic "Increase quantity" pair
// was indistinguishable between rows and shared its class with the currency chips, so
// an accessible-name locator could not resolve one row's stepper. The label names the
// item — same title+aria-label idiom as the Edit/Move/Delete action buttons.
function QuantityStepper({ quantity, itemLabel, onStep, onSet }) {
  const decreaseLabel = `Decrease quantity of ${itemLabel}`;
  const increaseLabel = `Increase quantity of ${itemLabel}`;
  return (
    <span className="pi-qty-stepper">
      <button
        type="button"
        className="pi-step-btn"
        title={decreaseLabel}
        aria-label={decreaseLabel}
        onClick={() => onStep(-1)}
        disabled={quantity <= 1}
      >
        <i className="fa-solid fa-minus" />
      </button>
      {/* Raw-emit contract: the input emits the RAW typed value — no parse/`|| 1`
          rewrite lives in this shared component (the old one silently turned
          blank/zero/non-numeric into 1). Each lane owns its quantity contract: BOTH
          consumer lanes keep the draft verbatim and gate the commit on
          isWholeQuantity (owner ruling 2026-12-29, RUN8 triage A1) — the ROW stepper
          via its per-row confirm button (whole ≥ 1), the move modal via its CTA
          (whole within [1, stack]); the landed item-qty-gate shape. */}
      <input
        type="number"
        className="pi-qty-input"
        min="1"
        value={quantity}
        aria-label="Quantity"
        onChange={(e) => onSet(e.target.value)}
      />
      <button
        type="button"
        className="pi-step-btn"
        title={increaseLabel}
        aria-label={increaseLabel}
        onClick={() => onStep(1)}
      >
        <i className="fa-solid fa-plus" />
      </button>
    </span>
  );
}

// Row quantity cell (owner ruling 2026-12-29, RUN8 triage A1): the confirm-gated
// conversion of the row stepper's auto-save lane — the same draft-state + gated-commit
// shape the Edit/Move modals landed. The typed quantity stays a VERBATIM draft (null =
// no pending draft, the input mirrors the committed quantity); the per-row confirm
// button is gated on isWholeQuantity (whole ≥ 1, the canSave/canMove idiom) and is the
// ONLY committer — the retired `parseInt(v, 10) || 1` auto-save fabrication (blank/0/1.5
// → a manufactured 1 on every keystroke) is gone, and the 2026-11-24 carve-out that
// excluded this lane from gating is superseded. The ± press lane is unchanged: an
// explicit numeric command commits from the committed stack immediately and discards a
// pending draft (the input snaps back to the new committed value). Draft state is
// per-row, per-client and ephemeral (working input, same category as the modal drafts);
// the committed quantity remains the server-owned ledger value. GM-only (isLocalhost)
// gating is preserved — network clients keep the read-only count.
function ItemQtyCell({ item, isLocalhost, onStep, onCommit }) {
  const [draft, setDraft] = useState(null);
  if (!isLocalhost) return <span>{item.quantity}</span>;
  return (
    <>
      <QuantityStepper
        itemLabel={item.name}
        quantity={draft ?? item.quantity}
        onStep={(delta) => { setDraft(null); onStep(item, delta); }}
        onSet={(v) => setDraft(v)}
      />
      {draft !== null && (
        <button
          type="button"
          className="pi-step-btn ct-btn"
          title={`Confirm quantity of ${item.name}`}
          aria-label={`Confirm quantity of ${item.name}`}
          disabled={!isWholeQuantity(draft)}
          onClick={() => {
            // The disabled gate already refuses invalid drafts; this guard keeps the
            // commit lane honest if it is ever invoked programmatically.
            if (!isWholeQuantity(draft)) return;
            setDraft(null);
            // Number() is a coercion of the VALIDATED draft (handleSaveItem idiom) —
            // the wire payload is never the raw string, never a fabricated fallback.
            onCommit(item, Number(draft));
          }}
        >
          <i className="fa-solid fa-check" />
        </button>
      )}
    </>
  );
}

// The hint line (improve 2026-11-16) states the two mental models explicitly: stepper
// changes save to the party pool automatically (debounced), while Give opens a transfer
// modal. Background sections go `inert` (see PartyInventory) while any .pi-modal-overlay
// is open, so a dwelling user sees the view is parked rather than having clicks eaten.
function CurrencyCard({ currency, onAdjust, onGiveOpen, disabled, isLocalhost, inert }) {
  return (
    <div className="pi-currency-card" inert={inert}>
      <h3><i className="fa-solid fa-sack-dollar" /> Party Currency</h3>
      <p className="pi-move-note">
        <i className="fa-solid fa-circle-info" /> Amount buttons save to the party pool
        automatically; Give opens a transfer to a player.
      </p>
      {CURRENCIES.map(({ key, label, icon }) => (
        <div key={key} className="pi-currency-row">
          <span className="pi-currency-label"><i className={icon} /> {label}</span>
          <span className="pi-currency-amount">{currency[key]}</span>
          {/* Adjust/Give chips are GM-only writes to the durable treasury — hidden on
              network (player) views; the server refuses them too (inventory.js refuseUnlessGm). */}
          {isLocalhost && (
          <span className="pi-currency-chips">
            {AMOUNT_CHIPS.map(amount => (
              <span key={amount} className="pi-chip-pair">
                {/* aria-label mirrors the title so the chip's accessible name is the
                    intent ("Add 1 cp"), never the bare "+1" glyph (backlog 2026-11-17 CD:
                    name queries must not have to guess between chips and steppers). */}
                <button
                  type="button"
                  className="pi-step-btn ct-btn"
                  title={`Add ${amount} ${key}`}
                  aria-label={`Add ${amount} ${key}`}
                  disabled={disabled}
                  onClick={() => onAdjust(key, amount)}
                >
                  +{amount}
                </button>
                <button
                  type="button"
                  className="pi-step-btn ct-btn"
                  title={`Remove ${amount} ${key}`}
                  aria-label={`Remove ${amount} ${key}`}
                  disabled={disabled || currency[key] < amount}
                  onClick={() => onAdjust(key, -amount)}
                >
                  −{amount}
                </button>
              </span>
            ))}
            {/* Same title→aria mirror as the amount chips above (backlog 2026-11-17 CE):
                without it the accessible name is the bare "Give" ×4 — identical across
                the coin rows, the exact ambiguity dc1bf7b29 set out to kill. */}
            <button
              type="button"
              className="ct-btn pi-give-btn"
              title={`Give ${label} to a player`}
              aria-label={`Give ${label} to a player`}
              disabled={disabled || currency[key] <= 0}
              onClick={onGiveOpen}
            >
              <i className="fa-solid fa-hand-holding-heart" /> Give
            </button>
          </span>
          )}
        </div>
      ))}
    </div>
  );
}

// The Give transfer modal. Positive whole-number amounts entered here, in CURRENCIES
// order (all 0 → submit disabled, no accidental transfer on Enter); the native confirm
// names the player + exact sums BEFORE the /inventory/transfer POST. Escape and a pure
// backdrop click route to the same close lane as Cancel (useModalDismiss family law);
// the player select autoFocuses so those lanes answer before the first click too.
function GiveCurrencyModal({ currency, characters, giveState, onChange, onClose, onTransfer }) {
  const giveEntries = CURRENCIES
    .map(({ key }) => [key, Math.floor(Number(giveState.amounts[key]))])
    .filter(([, n]) => Number.isFinite(n) && n > 0);

  const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } =
    useModalDismiss(onClose, { panelSelector: '.pi-modal' });

  const applyGive = () => {
    if (giveEntries.length === 0) return;
    // The retired native confirm is now staged by the host as the in-app
    // PartyInventoryConfirmModal (QA backlog 2026-11-24): this click only
    // asks, Cancel/Escape/backdrop keep the Give draft and this modal fully
    // open and inert, and `Yes, Give` runs the SAME atomic /transfer POST
    // and then closes this modal.
    onTransfer(giveState.playerName, Object.fromEntries(giveEntries));
  };

  return (
    <div
      className="pi-modal-overlay"
      role="presentation"
      onMouseDown={handleOverlayMouseDown}
      onClick={handleOverlayClick}
      onKeyDown={handleKeyDown}
    >
      <div className="ct-modal pi-modal" role="dialog" aria-modal="true" aria-labelledby="pi-give-title">
        <div className="ct-modal-header">
          <h3 id="pi-give-title">Give Currency to Player</h3>
          <button className="ct-modal-close" onClick={onClose} aria-label="Close">&times;</button>
        </div>
        <div className="ct-modal-body">
          <label className="ct-label" htmlFor="pi-give-player">Player</label>
          <select
            id="pi-give-player"
            className="ct-select"
            value={giveState.playerName}
            autoFocus
            onChange={(e) => onChange(prev => ({ ...prev, playerName: e.target.value }))}
          >
            {/* Same empty-value placeholder idiom as the sibling From-Players picker
                (QA backlog 2026-12-05): the Give CTA stays disabled until an
                explicit pick, mirroring the existing amount gate. */}
            <option value="">Choose a player…</option>
            {characters.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          {CURRENCIES.map(({ key, label }) => (
            <div key={key} className="pi-currency-give-row">
              <span className="pi-currency-label">{label} (party has {currency[key]})</span>
              <input
                type="number"
                className="ct-input pi-qty-input"
                min="0"
                max={currency[key]}
                value={giveState.amounts[key] ?? 0}
                onChange={(e) => onChange(prev => ({
                  ...prev,
                  amounts: { ...prev.amounts, [key]: Math.max(0, Math.min(currency[key], parseInt(e.target.value, 10) || 0)) },
                }))}
              />
            </div>
          ))}
        </div>
        <div className="ct-modal-footer">
          <div className="ct-modal-buttons">
            <button className="ct-btn" onClick={onClose}>Cancel</button>
            <button
              className="ct-btn ct-btn-primary"
              onClick={applyGive}
              disabled={!giveState.playerName || giveEntries.length === 0}
            >
              <i className="fa-solid fa-hand-holding-heart" /> Give
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// The From Players currency return modal (improve 2026-12-05 run BD): the exact
// mirror of GiveCurrencyModal in the player→party direction — one amount input
// per coin defaulting to 0, clamped to the CHARACTER's purse by the same
// max + Math.min idiom the Give modal applies to the PARTY balance (over-balance
// is therefore un-enterable — the server-side "has only N <coin>" 409 stays a
// backstop, never a face). The CTA stays disabled until any amount > 0, and its
// click only ARMS the shared Move-to-Party confirm; Escape/backdrop/Cancel ride
// useModalDismiss with zero writes. Mounted persistently (renders null while the
// draft is closed, dismiss lanes `disabled` meanwhile) per the CampaignSelection
// persistent-host precedent — hooks must not sit behind an early return, and it
// keeps the host mount a single expression inside the complexity cap.
function MoveCurrencyToPartyModal({ characters, moveState, onChange, onClose, onTransfer }) {
  const character = moveState ? characters.find(c => c.name === moveState.playerName) : null;

  const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } =
    useModalDismiss(onClose, { disabled: !moveState || !character, panelSelector: '.pi-modal' });

  if (!moveState || !character) return null;
  const purse = characterCurrency(character);
  const entries = CURRENCIES
    .map(({ key }) => [key, Math.floor(Number(moveState.amounts[key]))])
    .filter(([, n]) => Number.isFinite(n) && n > 0);

  return (
    <div
      className="pi-modal-overlay"
      role="presentation"
      onMouseDown={handleOverlayMouseDown}
      onClick={handleOverlayClick}
      onKeyDown={handleKeyDown}
    >
      <div className="ct-modal pi-modal" role="dialog" aria-modal="true" aria-labelledby="pi-move-currency-title">
        <div className="ct-modal-header">
          <h3 id="pi-move-currency-title">Move Currency to Party</h3>
          <button className="ct-modal-close" onClick={onClose} aria-label="Close">&times;</button>
        </div>
        <div className="ct-modal-body">
          {CURRENCIES.map(({ key, label }) => (
            <div key={key} className="pi-currency-give-row">
              <span className="pi-currency-label">{label} ({character.name} has {purse[key]})</span>
              <input
                type="number"
                className="ct-input pi-qty-input"
                min="0"
                max={purse[key]}
                value={moveState.amounts[key] ?? 0}
                onChange={(e) => onChange(prev => ({
                  ...prev,
                  amounts: { ...prev.amounts, [key]: Math.max(0, Math.min(purse[key], parseInt(e.target.value, 10) || 0)) },
                }))}
              />
            </div>
          ))}
        </div>
        <div className="ct-modal-footer">
          <div className="ct-modal-buttons">
            <button className="ct-btn" onClick={onClose}>Cancel</button>
            <button
              className="ct-btn ct-btn-primary"
              onClick={() => entries.length > 0 && onTransfer(moveState.playerName, Object.fromEntries(entries))}
              disabled={entries.length === 0}
            >
              <i className="fa-solid fa-box-open" /> Move to Party
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ItemEditModal({ form, equipmentData, magicItemData, isNew, saving, error, onChange, onClose, onSave }) {
  const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } =
    useModalDismiss(onClose, { disabled: saving, panelSelector: '.pi-modal' });
  // One gate for both required fields (blank name, non-whole/non-positive qty):
  // the button's disabled state IS the feedback, mirroring the currency chips'
  // honest disable rather than rewriting what the user typed.
  const canSave = Boolean(form.name.trim()) && isWholeQuantity(form.quantity);
  // The catalog picker door (owner ask 2026-12-28): search the equipment +
  // magic-item catalogs instead of spelling names by hand. A pick ONLY sets
  // the name — the description autofill stays the ONE lane it always was
  // (handleNameChange in the parent, extended with the magic fallback), so a
  // picked magic item flattens its HTML description exactly like a typed one
  // does, and the existing-item-with-description rule is untouched.
  const [pickerOpen, setPickerOpen] = useState(false);
  const handleCatalogPick = (pick) => {
    // Custom-add on a NEW draft clears the description (QA backlog 2026-12-30 —
    // the stale-autofill trap): the picker's custom row means "this name is NOT
    // a catalog item", so a description autofilled from a DIFFERENT catalog item
    // must not ride along under the custom name into Save (a mislabeled-content
    // trap if the item is later awarded). The new-draft lane is catalog-driven
    // by design — autofill REPLACES there (handleNameChange's `form.id === ''`
    // guard) — so a blank slate is the consistent face; the GM can still type a
    // description before saving. The EDIT lane is UNCHANGED: a custom-add there
    // is a rename, and the documented no-clobber law keeps the authored
    // description ("name swaps, desc stays"). Catalog-source picks are untouched
    // in both lanes — the parent's handleNameChange autofill lane owns the
    // description from here (a custom name that still normalizes to a catalog
    // match re-autofills there, per the no-clobber law).
    const description = form.id === '' && pick.source === CATALOG_SOURCE_CUSTOM ? '' : form.description;
    onChange({ ...form, name: pick.name, description });
    setPickerOpen(false);
  };
  return (
    <div
      className="pi-modal-overlay"
      role="presentation"
      onMouseDown={handleOverlayMouseDown}
      onClick={handleOverlayClick}
      onKeyDown={handleKeyDown}
    >
      <div className="ct-modal pi-modal" role="dialog" aria-modal="true" aria-labelledby="pi-item-title">
        <div className="ct-modal-header">
          <h3 id="pi-item-title">{isNew ? 'Add Item' : `Edit ${form.name}`}</h3>
          <button className="ct-modal-close" onClick={onClose} disabled={saving} aria-label="Close">&times;</button>
        </div>
        <div className="ct-modal-body">
          {/* Stale-save (409) face riding the Quests-planner banner idiom
              (QA backlog 2026-11-24, retires the native alert): the row this
              editor was saved against vanished in another window — the copy
              says the edit was NOT saved and the list below ALREADY shows the
              current truth (merged-doc adoption), so no "reload" button. */}
          {error && (
            <div className="pi-form-error" role="alert">{error}</div>
          )}
          <div className="pi-name-label-row">
            <label className="ct-label" htmlFor="pi-item-name">Name <span className="ct-required">*</span></label>
            <button
              type="button"
              className="ct-btn ct-btn-sm pi-browse-btn"
              onClick={() => setPickerOpen(true)}
              data-testid="pi-browse-catalog"
              title="Search the equipment and magic-item catalogs, or add a custom item"
            >
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true" /> Browse catalog…
            </button>
          </div>
          <EquipmentNameInput
            id="pi-item-name"
            value={form.name}
            onChange={(name) => onChange({ ...form, name })}
            equipmentData={equipmentData}
            magicItemData={magicItemData}
          />
          <label className="ct-label" htmlFor="pi-item-qty">Quantity</label>
          <input
            id="pi-item-qty"
            type="number"
            className="ct-input"
            min="1"
            value={form.quantity}
            onChange={(e) => onChange({ ...form, quantity: e.target.value })}
          />
          <label className="ct-label" htmlFor="pi-item-desc">Description</label>
          <textarea
            id="pi-item-desc"
            className="ct-input pi-desc-textarea"
            rows={4}
            value={form.description}
            placeholder="Description… picked from equipment.json when the name matches, editable here"
            onChange={(e) => onChange({ ...form, description: e.target.value })}
          />
        </div>
        <div className="ct-modal-footer">
          <div className="ct-modal-buttons">
            <button className="ct-btn" onClick={onClose} disabled={saving}>Cancel</button>
            <button
              className="ct-btn ct-btn-primary"
              onClick={onSave}
              disabled={saving || !canSave}
            >
              <i className="fa-solid fa-floppy-disk" /> {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
      {pickerOpen && (
        <CatalogItemPickerModal
          title="Browse Item Catalog"
          onClose={() => setPickerOpen(false)}
          onPick={handleCatalogPick}
        />
      )}
    </div>
  );
}

function MoveToPlayerModal({ item, characters, quantity, onQuantityChange, player, onPlayerChange, saving, onClose, onConfirm }) {
  const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } =
    useModalDismiss(onClose, { disabled: saving, panelSelector: '.pi-modal' });
  // Class C extension of the landed item-qty-gate shape (owner ruling B4-1): the draft
  // keeps the typed value VERBATIM and the Move CTA stays disabled until the quantity is
  // a whole number within [1, party stack] — the edit form's canSave idiom, so a
  // blank/zero/non-numeric/over-stack draft can never silently become 1.
  const canMove = isWholeQuantity(quantity) && Number(quantity) <= item.quantity;
  return (
    <div
      className="pi-modal-overlay"
      role="presentation"
      onMouseDown={handleOverlayMouseDown}
      onClick={handleOverlayClick}
      onKeyDown={handleKeyDown}
    >
      <div className="ct-modal pi-modal" role="dialog" aria-modal="true" aria-labelledby="pi-move-title">
        <div className="ct-modal-header">
          <h3 id="pi-move-title">Move “{item.name}” to Player</h3>
          <button className="ct-modal-close" onClick={onClose} disabled={saving} aria-label="Close">&times;</button>
        </div>
        <div className="ct-modal-body">
          <label className="ct-label" htmlFor="pi-move-player">Player</label>
          <select id="pi-move-player" className="ct-select" value={player} autoFocus onChange={(e) => onPlayerChange(e.target.value)}>
            {/* Same empty-value placeholder idiom as the sibling Give-currency picker
                (QA backlog 2026-12-06 run BJ): the Move CTA stays disabled until an
                explicit pick, so an accidental Enter can never commit to the
                top-of-roster character. */}
            <option value="">Choose a player…</option>
            {characters.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          <label className="ct-label">Quantity (party has {item.quantity})</label>
          <QuantityStepper
            itemLabel={item.name}
            quantity={quantity}
            onStep={(delta) => onQuantityChange(stepMoveQuantity(quantity, delta, item.quantity))}
            onSet={onQuantityChange}
          />
          <p className="pi-move-note">Item is added to {player || 'the player'}&rsquo;s backpack.</p>
        </div>
        <div className="ct-modal-footer">
          <div className="ct-modal-buttons">
            <button className="ct-btn" onClick={onClose} disabled={saving}>Cancel</button>
            <button
              className="ct-btn ct-btn-primary"
              onClick={onConfirm}
              disabled={saving || !player || !canMove}
            >
              <i className="fa-solid fa-right-to-bracket" /> Move to Player
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Move-copy builders (backlog 2026-11-17 CD): the From Players `To Party` buttons used
// to be undifferentiated `.pi-move-btn`s — the row was identifiable only by ancestor
// text. Each button now carries the exact copy its native confirm computes (minus the
// "?") as title/aria-label, and the confirm reuses these builders so label and dialog
// copy can never drift apart.
// QA backlog 2026-12-05 (run BD): the currency `To Party` button no longer
// force-moves the ENTIRE purse — it opens an amount modal mirroring the sibling
// Give modal, so the row-scoped label names coin + source + destination WITHOUT
// the purse amount (the amount lives in the draft; the confirm names the entered
// sum verbatim). Item rows keep their exact-quantity copy.
function currencyMoveCopy(coin, characterName) {
  return `Move ${coin.label} from ${characterName} to party inventory`;
}

// Shared by BOTH atomic /transfer confirm lanes (Give party→player and the
// From-Players move player→party): positive whole-coin entries in CURRENCIES
// order → "50 gp, 20 sp". The confirm sentence and the POST payload are built
// from the same draft in the same order, so dialog copy and wire shape can
// never drift apart.
function currencyTransferParts(amounts) {
  return CURRENCIES
    .map(({ key }) => [key, Math.floor(Number(amounts?.[key]))])
    .filter(([, n]) => Number.isFinite(n) && n > 0)
    .map(([key, n]) => `${n} ${key}`)
    .join(', ');
}

function playerItemMoveCopy(entry, characterName) {
  return `Move ${entry.quantity} × ${entry.name} from ${characterName} to party inventory`;
}

// Item-row action copy builders (QA backlog 2026-11-24): the row's Edit/Move/Delete
// buttons shared the generic names "Edit item"/"Move to player"/"Delete item" across
// EVERY row (icon-led buttons whose title-only accessible name rides the title
// fallback), so an aria-keyed locator could not address one row's control. Each now
// carries intent + the row's live item name as title AND mirrored aria-label — the
// same idiom as the row steppers (`Increase quantity of <name>`), the currency chips
// (`Add 10 gp`) and the Maps-manager row controls (`Delete "X"`). The Delete confirm
// reuses its builder so button label and dialog copy can never drift apart.
function itemEditCopy(item) {
  return `Edit "${item.name}"`;
}

function itemMoveToPlayerCopy(item) {
  return `Move "${item.name}" to player`;
}

function itemDeleteCopy(item) {
  return `Delete "${item.name}" from party inventory`;
}

function PlayersPanel({ characters, campaignName, onMoved, beforeTransfer, requestConfirm, onCurrencyOpen, onActionError }) {
  const [selected, setSelected] = useState(null);
  const [moving, setMoving] = useState(null);

  const character = useMemo(
    () => characters.find(c => c.name === selected) || null,
    [characters, selected]
  );

  const backpack = useMemo(() => {
    if (!character) return [];
    const names = [...new Set(normalizeBackpack(character.inventory?.backpack))];
    return sortByName(names.map(name => ({
      name,
      quantity: playerItemQuantity(character, name),
      description: playerItemDescription(character, name),
    })));
  }, [character]);

  // Currency rows (bug-player-currency-give-is-one-way-invisible): the Give lane
  // writes into the character file, so the same player fetch that lists backpack
  // items must surface the purse with a matching `To Party` return. One row per
  // non-zero coin, CURRENCIES order — mirrors the party CurrencyCard layout.
  // Purse resolution lives in the shared services/campaign/characterCurrency.js
  // (single client mirror of the server rule, also used by the sheet's Purse row).
  const purse = useMemo(() => {
    if (!character) return [];
    const currency = characterCurrency(character);
    return CURRENCIES
      .map(({ key, label, icon }) => ({ key, label, icon, amount: currency[key] }))
      .filter(row => row.amount > 0);
  }, [character]);

  // From Players `To Party` lanes (QA backlog 2026-11-24): the native confirms
  // are retired — the button arms the shared in-app PartyInventoryConfirmModal
  // via the host's requestConfirm, naming qty + item + source player + party
  // destination (the exact retired copy). Cancel = zero writes; the staged
  // confirm executes the SAME single atomic /transfer POST and one log row.
  const handleMove = (entry) => {
    if (!character) return;
    requestConfirm({
      title: 'Move to Party',
      confirmLabel: 'Yes, Move',
      message: `${playerItemMoveCopy(entry, character.name)}?`,
      confirm: () => runPlayerItemMove(entry),
    });
  };

  const runPlayerItemMove = async (entry) => {
    if (!character) return;
    // Drain any debounced currency-chip deltas first (handleConfirmMove idiom) so the
    // pool credits in click order and the transfer lands on top of the pending batch.
    if (beforeTransfer) beforeTransfer();
    setMoving(entry.name);
    try {
      // The server appends the `N × X moved from <char> to party inventory` audit
      // row on every accepted /transfer — no client-side addEntry here (dedup: a UI
      // transfer must land exactly one row, direct-API drains stay traceable too).
      await transferInventory(campaignName, {
        direction: 'player-to-party',
        playerName: character.name,
        itemName: entry.name,
        quantity: entry.quantity,
      });
      await onMoved();
    } catch (error) {
      console.error('[PartyInventory] player-to-party move failed:', error);
      onActionError(`Move failed: ${error.message}`);
    } finally {
      setMoving(null);
    }
  };

  // Currency return lane (improve 2026-12-05 run BD): the fixed-amount whole-purse
  // move is retired — the `To Party` button now opens the host-mounted
  // MoveCurrencyToPartyModal (sibling of the Give modal) where the GM enters a
  // per-coin amount clamped to this character's purse. The commit rides the SAME
  // atomic player-to-party /transfer lane as before.

  return (
    <div className="pi-players-panel">
      <h3><i className="fa-solid fa-user-injured" /> From Players</h3>
      <select
        className="ct-select"
        value={selected || ''}
        onChange={(e) => setSelected(e.target.value || null)}
        aria-label="Choose player"
      >
        <option value="">Choose a player…</option>
        {characters.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
      </select>
      {character && backpack.length === 0 && purse.length === 0 && (
        <p className="pi-empty">Nothing in {character.name}&rsquo;s backpack.</p>
      )}
      <ul className="pi-player-items">
        {purse.map(coin => (
          <li key={`currency-${coin.key}`}>
            <span className="pi-player-item-name"><i className={coin.icon} /> {coin.label}</span>
            <span className="pi-player-item-qty">{coin.amount} {coin.key}</span>
            <button
              type="button"
              className="ct-btn ct-btn-primary pi-move-btn"
              title={currencyMoveCopy(coin, character.name)}
              aria-label={currencyMoveCopy(coin, character.name)}
              disabled={moving !== null}
              onClick={() => onCurrencyOpen(character)}
            >
              <i className="fa-solid fa-box-open" /> To Party
            </button>
          </li>
        ))}
        {backpack.map(entry => (
          <li key={entry.name}>
            <span className="pi-player-item-name">{entry.name}</span>
            <span className="pi-player-item-qty">×{entry.quantity}</span>
            <button
              type="button"
              className="ct-btn ct-btn-primary pi-move-btn"
              title={playerItemMoveCopy(entry, character.name)}
              aria-label={playerItemMoveCopy(entry, character.name)}
              disabled={moving !== null}
              onClick={() => handleMove(entry)}
            >
              <i className="fa-solid fa-box-open" /> {moving === entry.name ? 'Moving…' : 'To Party'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PartyInventory({ campaignName, characters = [], isLocalhost }) {
  const [inventory, setInventory] = useState({ currency: { pp: 0, gp: 0, sp: 0, cp: 0 }, items: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState(null);
  const [moveTarget, setMoveTarget] = useState(null);
  const [moveQuantity, setMoveQuantity] = useState(1);
  const [movePlayer, setMovePlayer] = useState('');
  const [equipmentData, setEquipmentData] = useState([]);
  // Magic-item catalog (owner ask 2026-12-28): feeds the typeahead's magic
  // suggestions and the handleNameChange magic autofill fallback. Same
  // module-cached loader the picker uses, so the catalogs load once per app.
  const [magicItemData, setMagicItemData] = useState([]);
  const [popupHtml, setPopupHtml] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  // Give-transfer modal state, lifted from CurrencyCard (improve 2026-11-16) so ONE
  // flag owns "a Party-Inventory modal is open" — that flag drives both the real
  // `disabled` on the currency chips and the `inert` veil on every background section,
  // making the open modal obvious instead of silently swallowing clicks.
  const [giveState, setGiveState] = useState(null);
  // From-Players currency amount draft (improve 2026-12-05 run BD), same shape as
  // giveState — one flag owns the MoveCurrencyToPartyModal mount and feeds the
  // shared modal-open inert veil below.
  const [moveCurrency, setMoveCurrency] = useState(null);
  // Shared pendingDelete staging for the five in-app confirms (Give, Move to
  // player, To Party item/currency, Delete item) — QA backlog 2026-11-24
  // retires the lane's native window.confirms onto the shared
  // DeleteConfirmModal tier (Notes/Sessions/EB precedent). The staged
  // descriptor's confirm is the ONLY writer.
  const { pendingDelete, requestDelete, cancelDelete, confirmDelete } = useDeleteRequest();
  // Failure face pair (QA backlog 2026-11-24: every native alert retired):
  // the root strip quotes lane failures verbatim; a stale-save (409) on an
  // item-carried intent instead REOPENS the editor with the honest sentence
  // in-modal (the Quests-planner banner idiom) while the merged list converges
  // underneath (serverSnapshotRef adoption, unchanged).
  const [actionError, setActionError] = useState(null);
  const [editConflict, setEditConflict] = useState(null);
  // Mirror of "the item editor is mounted" readable from the async intent
  // queue's catch (stale closures) — guards the 409 re-open against stomping
  // a form the GM already opened meanwhile.
  const editFormRef = useRef(null);

  // Serialize the ITEM lane as atomic per-row intents (bug-inventory-item-save-concurrent-
  // snapshot-last-writer-wins): writes used to POST the tab's whole item list, so a second
  // GM window's stale snapshot silently erased a concurrent add/edit/step/delete. Each
  // write now queues ONE add/update/setQty/delete intent keyed by row id (FIFO, one
  // in-flight POST per endpoint) which the server applies onto ITS freshly re-read ledger
  // — concurrent windows merge additively. A revision stamp still drops stale acks so
  // out-of-order responses can never wipe landed edits (playbook §39).
  // Currency chips no longer ride this queue at all: they accumulate signed
  // per-coin deltas behind the trailing debounce and flush through the atomic
  // server-side /adjust lane (cross-tab full-doc clobber fix — the server clamps and
  // adds onto ITS ledger, so two GM windows both land).
  const inventoryRef = useRef(inventory);
  const persistQueueRef = useRef({ saving: false, pending: [] });
  const currencyQueueRef = useRef({ saving: false, delta: { pp: 0, gp: 0, sp: 0, cp: 0 } });
  const localRevRef = useRef(0);
  const currencyDebounceRef = useRef(null);
  // Last doc the SERVER showed us (load, ack, SSE echo, 409 adoption, transfer result —
  // never an optimistic local edit). A failed non-409 save means the server kept the
  // previous truth, so the drifted row reconciles back from here instead of waiting for
  // a reload (backlog FH: a failed stepper press used to leave the row at the optimistic
  // qty, and the next absolute setQty silently adopted the drift as new truth).
  const serverSnapshotRef = useRef(null);

  const applyInventory = useCallback((next, { ack = false } = {}) => {
    if (!ack) localRevRef.current += 1;
    inventoryRef.current = next;
    setInventory(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await loadInventory(campaignName);
      serverSnapshotRef.current = data;
      applyInventory(data);
    } catch (error) {
      console.error('[PartyInventory] load failed:', error);
    } finally {
      setLoading(false);
    }
  }, [campaignName, applyInventory]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    loadEquipment().then(setEquipmentData).catch(err => console.error('[PartyInventory] equipment load failed:', err));
    loadMagicItems().then(setMagicItemData).catch(err => console.error('[PartyInventory] magic item load failed:', err));
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToSSE(campaignName, (event) => {
      if (event.key === `inventory-${campaignName}`) {
        const echoed = normalizeInventory(event.data);
        serverSnapshotRef.current = echoed;
        applyInventory(echoed);
      }
    });
    return unsubscribe;
  }, [campaignName, applyInventory]);

  // Reconcile the row one failed non-409 intent was optimistically editing back to the
  // last known server snapshot (mirrors the delete rollback's intent.previous, but reads
  // the snapshot ref so no intent carries the whole doc on the wire). A row the snapshot
  // never learned (a failed add) is a phantom — drop it. Only the affected row moves;
  // rows other windows or successful intents already converged stay untouched.
  const reconcileIntentRow = useCallback((intent) => {
    const snapshot = serverSnapshotRef.current;
    const id = intent.item?.id || intent.id;
    if (!snapshot || !id) return;
    const inv = inventoryRef.current;
    if (!inv.items.some(i => i.id === id)) return;
    const serverRow = snapshot.items.find(i => i.id === id);
    const items = serverRow
      ? inv.items.map(i => i.id === id ? { ...serverRow } : i)
      : inv.items.filter(i => i.id !== id);
    applyInventory({ ...inv, items });
  }, [applyInventory]);

  // Item-editor open/close funnel: keeps editFormRef (the async intent queue's
  // 409 re-open guard) and the in-modal conflict banner in lockstep with the
  // form state, and clears any previous root failure on every open.
  // useCallback([]) — they only touch refs and stable state setters, so the
  // long-lived flushPersist closure can hold them safely.
  const openEditForm = useCallback((form) => {
    editFormRef.current = form;
    setEditConflict(null);
    setActionError(null);
    setEditForm(form);
  }, []);

  const closeEditForm = useCallback(() => {
    editFormRef.current = null;
    setEditForm(null);
    setEditConflict(null);
  }, []);

  // Stale-save 409 face: re-seed the editor with the submitted row and show
  // the honest sentence in-modal (Quests-planner idiom, minus its Reload
  // button — merged-doc adoption here means this window ALREADY shows the
  // current list; the copy says so).
  const reopenEditWithConflict = useCallback((form, message) => {
    editFormRef.current = form;
    setEditForm(form);
    setEditConflict(message);
  }, []);

  // Items lane: one intent POST in flight at a time, FIFO; each POST carries a single
  // add/update/setQty/delete the server applies onto ITS re-read ledger (currency is
  // server-owned — see flushCurrencyDelta). The delete audit row is written ONLY after
  // the server acked the removal (delete-item-log idiom).
  const flushPersist = useCallback(function flushPersistQueue() {
    const queue = persistQueueRef.current;
    if (queue.saving || queue.pending.length === 0) return;
    const intent = queue.pending.shift();
    const rev = localRevRef.current;
    queue.saving = true;
    setSaving(true);
    applyItemIntent(campaignName, intent)
      .then(saved => {
        // Post-ack only: the Removed row can never claim a deletion the ledger refused.
        // It lands even when a newer local edit already owns the display (whose ack the
        // revision guard below drops) — the server write itself succeeded.
        if (intent.action === 'delete') {
          addEntry(campaignName, {
            type: 'inventory_transfer',
            message: `Removed "${intent.name}" from party inventory`,
            timestamp: Date.now(),
          }).catch(err => console.error('[PartyInventory] log error:', err));
        }
        // Stale-response guard: a newer local edit superseded this intent's ack.
        // The ack IS the server truth, so the snapshot ref takes it even when the
        // display is already owned by a newer local edit.
        serverSnapshotRef.current = saved;
        if (localRevRef.current !== rev) return;
        applyInventory(saved, { ack: true });
      })
      .catch(error => {
        // A 409 conflict carries the server's current merged doc — adopt it: the row
        // vanished in another window, so neither the write nor its optimistic echo
        // survives (409s stay loud: this window's view just lost to a concurrent write).
        // Adoption makes the server sentence's "reload the list" advice dead here —
        // this window shows the current list WITHOUT a reload, so the 409 branch
        // speaks for itself; only non-409 failures quote the server verbatim.
        const merged = error.status === 409 && error.inventory ? error.inventory : null;
        if (merged) {
          serverSnapshotRef.current = merged;
          applyInventory(merged);
        }
        if (intent.action === 'delete') {
          console.error('[PartyInventory] delete failed:', error);
          // Roll the optimistic delete back so the row re-appears in the open view
          // (server kept the item). The stale guard mirrors the ack above: a newer
          // local edit made while this write was in flight owns the display.
          if (!merged && localRevRef.current === rev) applyInventory(intent.previous);
        } else {
          console.error('[PartyInventory] save failed:', error);
          // Non-409: the server never absorbed the write, so the optimistic row is
          // pure drift — converge it back to the snapshot (same stale guard as the
          // delete rollback). Without this the row shows the uncommitted value until
          // reload, and the next absolute setQty adopts the drift as new truth.
          if (!merged && localRevRef.current === rev) reconcileIntentRow(intent);
        }
        // Failure face (QA backlog 2026-11-24: native alerts retired, copy
        // byte-identical): an item-carried stale-save (update/add 409) reopens
        // the editor with the honest sentence in-modal; everything else rides
        // the root action-error strip.
        routeIntentFailure({
          copy: intentFailureCopy(intent, merged, error),
          intent,
          merged,
          editFormOpen: Boolean(editFormRef.current),
          openEditWith: reopenEditWithConflict,
          showActionError: setActionError,
        });
      })
      .finally(() => {
        queue.saving = false;
        setSaving(false);
        flushPersistQueue();
      });
  }, [campaignName, applyInventory, reconcileIntentRow, reopenEditWithConflict]);

  // Currency lane: the burst's summed signed per-coin delta goes to the atomic
  // server adjust lane, which clamps-and-adds onto ITS ledger — concurrent presses
  // from other GM sessions merge additively, a snapshot can never clobber one
  // (cross-tab full-doc clobber fix). Every accepted batch writes an audit row:
  // a treasury mint is never silent.
  const flushCurrencyDelta = useCallback(function flushCurrencyQueue() {
    const queue = currencyQueueRef.current;
    if (queue.saving) return;
    const amount = { ...queue.delta };
    if (!CURRENCY_KEYS.some(key => amount[key] !== 0)) return;
    for (const key of CURRENCY_KEYS) queue.delta[key] = 0;
    const rev = localRevRef.current;
    queue.saving = true;
    setSaving(true);
    adjustCurrency(campaignName, amount)
      .then(saved => {
        const parts = CURRENCY_KEYS
          .filter(key => amount[key] !== 0)
          .map(key => `${amount[key] > 0 ? `+${amount[key]}` : amount[key]} ${key}`)
          .join(', ');
        addEntry(campaignName, {
          type: 'inventory_transfer',
          message: `Party currency adjusted: ${parts}`,
          timestamp: Date.now(),
        }).catch(err => console.error('[PartyInventory] log error:', err));
        // Stale-response guard mirrors flushPersist. The ack is server truth, but the
        // currency lane runs concurrently with the item lane, so only bank it as the
        // reconcile snapshot while no item intent is mid-flight (its response can be
        // generated before that write lands and would regress the snapshot).
        if (!persistQueueRef.current.saving) serverSnapshotRef.current = saved;
        if (localRevRef.current !== rev) return;
        applyInventory(saved, { ack: true });
      })
      .catch(error => {
        console.error('[PartyInventory] currency adjustment failed:', error);
        setActionError(`Currency save failed: ${error.message}`);
      })
      .finally(() => {
        queue.saving = false;
        setSaving(false);
        flushCurrencyQueue();
      });
  }, [campaignName, applyInventory]);

  // Trailing debounce (network/save debounce — permitted by no-timers guard): each chip
  // click resets the timer, so a burst flushes once, ~CURRENCY_PERSIST_DEBOUNCE_MS after
  // the last click. If a flush is already in flight the pending deltas ride the
  // existing finally-refill; the expired timer then harmlessly no-ops.
  const scheduleCurrencyFlush = useCallback(() => {
    if (currencyDebounceRef.current) clearTimeout(currencyDebounceRef.current);
    currencyDebounceRef.current = setTimeout(() => {
      currencyDebounceRef.current = null;
      flushCurrencyDelta();
    }, CURRENCY_PERSIST_DEBOUNCE_MS);
  }, [flushCurrencyDelta]);

  // Cancel any scheduled burst flush and POST the pending deltas now — used by atomic
  // transfer/move/delete so the chip batch lands on the server ledger in click order
  // ahead of the transfer's own delta.
  const flushCurrencyPersist = useCallback(() => {
    if (currencyDebounceRef.current) {
      clearTimeout(currencyDebounceRef.current);
      currencyDebounceRef.current = null;
    }
    flushCurrencyDelta();
  }, [flushCurrencyDelta]);

  // Never leave a debounced burst stranded by navigation away from the page.
  useEffect(() => {
    const pendingRef = currencyDebounceRef;
    const flush = flushCurrencyPersist;
    return () => {
      if (pendingRef.current) clearTimeout(pendingRef.current);
      flush();
    };
  }, [flushCurrencyPersist]);

  const queueItemIntent = useCallback((intent) => {
    persistQueueRef.current.pending.push(intent);
    flushPersist();
  }, [flushPersist]);

  // Currency chip path: optimistic display is instant, and the click contributes its
  // optimistic difference to the pending signed delta (a press that the zero floor
  // swallows contributes nothing — no phantom POST). The burst flushes as ONE /adjust
  // delta POST after the quiet window.
  const handleCurrencyAdjust = (key, delta) => {
    const prev = inventoryRef.current;
    const current = prev.currency[key] || 0;
    const nextAmount = Math.max(0, current + delta);
    if (nextAmount === current) return;
    applyInventory({ ...prev, currency: { ...prev.currency, [key]: nextAmount } });
    currencyQueueRef.current.delta[key] += nextAmount - current;
    scheduleCurrencyFlush();
  };

  const handleCurrencyTransfer = (playerName, amounts) => {
    flushCurrencyPersist();
    setSaving(true);
    transferInventory(campaignName, { direction: 'party-to-player', playerName, currency: amounts })
      .then(result => {
        // The server's accepted /transfer POST already appended the
        // `<parts> moved from party inventory to <player>` audit row — no client
        // duplicate (exactly one row per transfer, either lane face).
        if (!persistQueueRef.current.saving) serverSnapshotRef.current = result.inventory;
        applyInventory(result.inventory);
      })
      .catch(error => {
        console.error('[PartyInventory] currency transfer failed:', error);
        setActionError(`Transfer failed: ${error.message}`);
      })
      .finally(() => setSaving(false));
  };

  // Shared confirm-staging gate for both currency /transfer lanes: the sentence is
  // built from the SAME positive whole-coin entries the POST will carry (an empty
  // draft arms nothing — the modals' CTAs are already disabled, this is the belt).
  const requestTransferConfirm = ({ title, confirmLabel, message, amounts, run, close }) => {
    const parts = currencyTransferParts(amounts);
    if (!parts) return;
    requestDelete({
      title,
      confirmLabel,
      message: message(parts),
      confirm: () => {
        run();
        close();
      },
    });
  };

  // Give to player (QA backlog 2026-11-24): the Give modal's submit click now
  // ARMS the shared in-app PartyInventoryConfirmModal with the exact retired
  // native copy (parts named in CURRENCIES order, same as before). Cancel =
  // zero POST and the Give draft stays open behind the dialog; `Yes, Give`
  // executes the SAME atomic party-to-player /transfer and closes the modal.
  const requestGiveConfirm = (playerName, amounts) => requestTransferConfirm({
    // Title differs from the Give modal's own dialog name ('Give Currency
    // to Player') so role queries never match two dialogs at once.
    title: 'Give Currency',
    confirmLabel: 'Yes, Give',
    message: parts => `Give ${parts} to ${playerName}?`,
    amounts,
    run: () => handleCurrencyTransfer(playerName, amounts),
    close: () => setGiveState(null),
  });

  // From Players currency move (improve 2026-12-05 run BD): the exact reverse
  // lane of Give — same confirm tier, same atomic player-to-party /transfer
  // shape, same server-stamped audit row (contributedBy sanitization law lives
  // server-side, untouched). The message names the ENTERED sum verbatim —
  // never the whole purse.
  const requestMoveCurrencyConfirm = (playerName, amounts) => requestTransferConfirm({
    // The confirm tier's existing To Party name/label (QA backlog 2026-11-24),
    // distinct from the amount modal's own 'Move Currency to Party' dialog name.
    title: 'Move to Party',
    confirmLabel: 'Yes, Move',
    message: parts => `Move ${parts} from ${playerName} to party inventory?`,
    amounts,
    run: () => runCurrencyMoveToParty(playerName, amounts),
    close: () => setMoveCurrency(null),
  });

  const runCurrencyMoveToParty = (playerName, amounts) => {
    // Drain any debounced currency-chip deltas first (handleConfirmMove idiom) so
    // the pool credits in click order and the transfer lands on top of the batch.
    flushCurrencyPersist();
    setSaving(true);
    transferInventory(campaignName, { direction: 'player-to-party', playerName, currency: amounts })
      .then(result => {
        // The accepted /transfer appended the `<parts> moved from <player> to
        // party inventory` audit row server-side — no client duplicate.
        if (!persistQueueRef.current.saving) serverSnapshotRef.current = result.inventory;
        applyInventory(result.inventory);
      })
      .catch(error => {
        console.error('[PartyInventory] player-to-party currency move failed:', error);
        setActionError(`Move failed: ${error.message}`);
      })
      .finally(() => setSaving(false));
  };

  const openMoveCurrencyModal = (character) => setMoveCurrency({ playerName: character.name, amounts: {} });

  const handleAddItem = () => openEditForm({ ...EMPTY_FORM });

  // The ONE autofill lane (owner ask 2026-12-28 extension): an equipment
  // match joins its description array as before; when NOTHING matches, a
  // magic-item exact name (findMagicItemByName — trimmed, case-insensitive,
  // whole-name only, the conservative no-substring law) flattens its HTML
  // description. The guard is unchanged: autofill only for a new row (id '')
  // or an empty description — an authored description is never clobbered.
  const handleNameChange = (form, name) => {
    const match = findEquipmentByName(equipmentData, name);
    let description = form.description;
    if (match && (form.id === '' || !description)) {
      description = equipmentDescriptionText(match.description);
    } else if (!match && (form.id === '' || !description)) {
      const magic = findMagicItemByName(magicItemData, name);
      if (magic) description = magicItemDescriptionText(magic);
    }
    return { ...form, name, description };
  };

  const handleSaveItem = () => {
    const name = editForm.name.trim();
    if (!name) return;
    const inv = inventoryRef.current;
    // Resolve the target row before sending: an edit carries its id; a new add matching a
    // stored row's name (case-insensitive) rewrites that row — the historic modal
    // behaviour. A genuinely new row keeps a locally minted id so later stepper/delete
    // intents resolve the same key before the ack lands. No id → server-side 'add'
    // appends onto ITS ledger (never a whole-list replace).
    const targetId = editForm.id
      || inv.items.find(i => i.name.toLowerCase() === name.toLowerCase())?.id
      || null;
    // The modal's Save gate (canSave) already refuses non-whole/non-positive input,
    // so this is a type coercion of a validated value — never the retired silent
    // Math.max clamp that rewrote 0/−3/1.5 to 1 before the POST.
    const row = { name, quantity: Number(editForm.quantity), description: editForm.description };
    const items = [...inv.items];
    const existingIndex = targetId ? items.findIndex(i => i.id === targetId) : -1;
    let id = targetId;
    if (existingIndex === -1) {
      id = targetId || utils.safeUuid();
      items.push({ id, ...row });
    } else {
      items[existingIndex] = { ...items[existingIndex], ...row };
    }
    closeEditForm();
    applyInventory({ ...inv, items });
    queueItemIntent(targetId
      ? { action: 'update', item: { id: targetId, ...row } }
      : { action: 'add', item: { id, ...row } });
  };

  // Stepper/qty-set path: ONE server-owned absolute quantity for one row — concurrent
  // windows stepping other rows merge instead of replacing each other's lists.
  const setItemQuantity = (item, quantity) => {
    const inv = inventoryRef.current;
    const current = inv.items.find(i => i.id === item.id);
    if (!current || current.quantity === quantity) return;
    applyInventory({ ...inv, items: inv.items.map(i => i.id === item.id ? { ...i, quantity } : i) });
    queueItemIntent({ action: 'setQty', id: item.id, quantity, name: current.name });
  };

  const handleItemStep = (item, delta) => {
    const current = inventoryRef.current.items.find(i => i.id === item.id);
    if (current) setItemQuantity(item, Math.max(1, current.quantity + delta));
  };

  // Delete is an atomic destructive lane on the serialized intent queue (handleConfirmMove
  // idiom): the row button now ARMS the shared in-app PartyInventoryConfirmModal (QA
  // backlog 2026-11-24: retired the native `Delete "X" from party inventory?`
  // window.confirm; Cancel/Escape/backdrop = zero writes, zero mutation). The staged
  // confirm drains the debounced currency deltas, queues the single-row delete, and
  // writes the `Removed "X" from party inventory` row ONLY after the server acked it
  // (pre-await audit law, backlog 2026-10-29-AB) — a rejected or conflicted delete
  // writes zero rows. Rejection = console.error + the root action-error strip
  // (alert retired, copy byte-identical) + optimistic-delete rollback, and a 409
  // adopts the server's merged truth instead.
  const handleDeleteItem = (item) => {
    requestDelete({
      title: 'Delete Party Item',
      confirmLabel: 'Yes, Delete',
      message: `${itemDeleteCopy(item)}?`,
      confirm: () => {
        flushCurrencyPersist();
        const inv = inventoryRef.current;
        applyInventory({ ...inv, items: inv.items.filter(i => i.id !== item.id) });
        queueItemIntent({ action: 'delete', id: item.id, name: item.name, previous: inv });
      },
    });
  };

  // Move to player (QA backlog 2026-11-24): the Move modal's final click now
  // ARMS the shared in-app PartyInventoryConfirmModal with the exact retired
  // native copy ("Move 2 × Hempen Rope to War Cleric?"), composed from the
  // modal's live qty/item/player state — it fires only on this final click,
  // never on modal open or input changes. Cancel/Escape/backdrop = zero
  // writes (the move modal stays open behind, draft intact); the staged
  // confirm runs the SAME single atomic /transfer POST.
  const handleConfirmMove = () => {
    if (!moveTarget || !movePlayer) return;
    requestDelete({
      title: 'Move to Player',
      confirmLabel: 'Yes, Move',
      message: `Move ${moveQuantity} × ${moveTarget.name} to ${movePlayer}?`,
      confirm: runMoveTransfer,
    });
  };

  const runMoveTransfer = () => {
    if (!moveTarget || !movePlayer) return;
    flushCurrencyPersist();
    setSaving(true);
    transferInventory(campaignName, {
      direction: 'party-to-player',
      playerName: movePlayer,
      itemName: moveTarget.name,
      // The modal's CTA gate (canMove) already refuses non-whole/out-of-range drafts,
      // so this is a type coercion of a validated value (handleSaveItem idiom) — the
      // typed draft may be a string ("2"); the wire payload is the number it validated.
      quantity: Number(moveQuantity),
    })
      .then(result => {
        // Server-side audit on the accepted /transfer — the row reads
        // `N × <item> moved from party inventory to <player>`; no client duplicate.
        if (!persistQueueRef.current.saving) serverSnapshotRef.current = result.inventory;
        applyInventory(result.inventory);
      })
      .catch(error => {
        console.error('[PartyInventory] move failed:', error);
        setActionError(`Move failed: ${error.message}`);
      })
      .finally(() => {
        setSaving(false);
        setMoveTarget(null);
      });
  };

  const openMoveModal = (item) => {
    setMoveTarget(item);
    setMoveQuantity(item.quantity);
    // Open on the `Choose a player…` placeholder, NOT the first roster character
    // (QA backlog 2026-12-06 run BJ — mirrors the Give modal's posture from run BD).
    setMovePlayer('');
  };

  const showItemPopup = async (item) => {
    if (item.description) {
      setPopupHtml(`<b>${item.name}</b><br/><br/>${item.description}`);
      return;
    }
    // Same inversion-tolerant matcher as the Add Item autofill (shared helper above);
    // the dash-fold comparison it replaces was semantically identical (both sides were
    // transformed), so only trim/collapse/inversion behavior is added.
    const eq = findEquipmentByName(equipmentData, item.name)
      || (item.name.endsWith('s') ? findEquipmentByName(equipmentData, item.name.slice(0, -1)) : findEquipmentByName(equipmentData, `${item.name}s`));
    const desc = eq
      ? (Array.isArray(eq.description) ? eq.description.join('<br/><br/>') : (eq.description || ''))
      : '';
    // A found-but-textless catalog row (e.g. Longsword carries no `description` key)
    // is the same no-description face as an out-of-catalog name — one fallback branch.
    if (eq && desc.trim()) {
      setPopupHtml(`<b>${eq.name}</b><br/>${desc}`);
    } else {
      setPopupHtml(`<b>${item.name}</b><br/><br/>No description recorded.`);
    }
  };

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const items = sortByName(inventory.items);
    if (!query) return items;
    return items.filter(i => i.name.toLowerCase().includes(query));
  }, [inventory.items, searchQuery]);

  if (loading) return <div className="ct-container pi-container"><p>Loading party inventory…</p></div>;

  // One flag owns "a Party-Inventory modal is open" (branch-free to stay inside the
  // complexity cap): drives the `inert` veil on every background section. The
  // shared confirm dialog (QA backlog 2026-11-24) counts as one too.
  const modalOpen = [giveState, moveCurrency, editForm, moveTarget, pendingDelete].some(Boolean);

  return (
    <div className="ct-container pi-container">
      <div className="ct-header" inert={modalOpen}>
        <h2 className="ct-title">
          <i className="fa-solid fa-boxes-stacked" /> Party Inventory
        </h2>
        {isLocalhost && (
          <button className="ct-new-btn" onClick={handleAddItem}>
            <i className="fa-solid fa-plus" /> Add Item
          </button>
        )}
      </div>

      {/* Root failure strip (QA backlog 2026-11-24: retires the lane's native
          alerts verbatim — "Save failed: …", "Delete failed: …", the
          already-deleted 409 sentence, "Currency save failed: …",
          "Transfer failed: …", "Move failed: …"). Persistent until an
          explicit dismiss or replaced by the next failure — a queued
          success behind a rejected intent must NOT silently erase the
          honest report (a wipe-then-reconcile already converged the data;
          the sentence stays true of what happened). */}
      {actionError && (
        <div className="pi-action-error" role="alert">
          <span>{actionError}</span>
          <button
            type="button"
            className="pi-action-error-dismiss"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
      )}

      <CurrencyCard
        currency={inventory.currency}
        onAdjust={handleCurrencyAdjust}
        // QA backlog 2026-12-05 (run BD): no pre-selected destination — opening Give
        // defaults to the placeholder option below, so a type-amount-and-confirm
        // keystroke can never silently move coins to the first roster character.
        onGiveOpen={() => setGiveState({ playerName: '', amounts: {} })}
        disabled={saving || modalOpen}
        isLocalhost={isLocalhost}
        inert={modalOpen}
      />

      <div className="pi-main" inert={modalOpen}>
        <div className="pi-items-panel">
          <div className="ct-search-row">
            <i className="fa-solid fa-magnifying-glass ct-search-icon" />
            <input
              type="text"
              className="ct-search-input"
              placeholder="Search party items…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search party items"
            />
            {searchQuery && (
              <button className="ct-search-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                <i className="fa-solid fa-circle-xmark" />
              </button>
            )}
          </div>
          {filteredItems.length === 0 ? (
            <div className="ct-empty-state">
              <i className="fa-solid fa-boxes-stacked" />
              {searchQuery
                ? `No party items matching “${searchQuery}”`
                : isLocalhost
                  ? 'No shared items yet. Click “Add Item” to record loot.'
                  : 'No shared items yet.'}
            </div>
          ) : (
            <table className="pi-items-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Qty</th>
                  {isLocalhost && <th className="pi-actions-col no-print">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredItems.map(item => (
                  <tr key={item.id}>
                    <td>
                      <span
                        className="clickable pi-item-name"
                        tabIndex={0}
                        role="button"
                        onClick={() => showItemPopup(item)}
                        onKeyDown={(e) => { if (e.key === 'Enter') showItemPopup(item); }}
                      >
                        {item.name}
                      </span>
                    </td>
                    <td>
                      {/* Owner ruling 2026-12-29 (RUN8 triage A1): the row lane is
                          CONFIRM-GATED inside ItemQtyCell — the typed value stays a
                          VERBATIM draft (the `parseInt || 1` auto-save fabrication is
                          retired) and only its gated confirm button commits, matching
                          the Edit/Move modal shape. This supersedes the 2026-11-24
                          carve-out that excluded this lane from gating. GM-only
                          (isLocalhost) gating is unchanged — only HOW it commits. */}
                      <ItemQtyCell
                        item={item}
                        isLocalhost={isLocalhost}
                        onStep={handleItemStep}
                        onCommit={setItemQuantity}
                      />
                    </td>
                    {isLocalhost && (
                    <td className="pi-actions-cell no-print">
                      <button
                        type="button"
                        className="ct-btn"
                        title={itemEditCopy(item)}
                        aria-label={itemEditCopy(item)}
                        onClick={() => openEditForm({ ...item })}
                      >
                        <i className="fa-solid fa-pen" />
                      </button>
                      <button
                        type="button"
                        className="ct-btn ct-btn-primary"
                        title={itemMoveToPlayerCopy(item)}
                        aria-label={itemMoveToPlayerCopy(item)}
                        disabled={characters.length === 0}
                        onClick={() => openMoveModal(item)}
                      >
                        <i className="fa-solid fa-right-to-bracket" /> Move
                      </button>
                      <button
                        type="button"
                        className="ct-btn ct-btn-danger"
                        title={itemDeleteCopy(item)}
                        aria-label={itemDeleteCopy(item)}
                        onClick={() => handleDeleteItem(item)}
                      >
                        <i className="fa-solid fa-trash-can" />
                      </button>
                    </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <PlayersPanel
          characters={characters}
          campaignName={campaignName}
          onMoved={refresh}
          beforeTransfer={flushCurrencyPersist}
          requestConfirm={requestDelete}
          onCurrencyOpen={openMoveCurrencyModal}
          onActionError={setActionError}
        />
      </div>

      {popupHtml && <Popup html={popupHtml} onClickOrKeyDown={() => setPopupHtml(null)} />}

      {giveState && (
        <GiveCurrencyModal
          currency={inventory.currency}
          characters={characters}
          giveState={giveState}
          onChange={setGiveState}
          onClose={() => setGiveState(null)}
          onTransfer={requestGiveConfirm}
        />
      )}

      {/* Persistent host mount (see the component's comment): renders null while the
          draft is closed, so no `&&` branch is spent in the already cap-bound host. */}
      <MoveCurrencyToPartyModal
        characters={characters}
        moveState={moveCurrency}
        onChange={setMoveCurrency}
        onClose={() => setMoveCurrency(null)}
        onTransfer={requestMoveCurrencyConfirm}
      />

      {editForm && (
        <ItemEditModal
          form={editForm}
          isNew={!editForm.id}
          equipmentData={equipmentData}
          magicItemData={magicItemData}
          saving={saving}
          error={editConflict}
          onChange={(form) => setEditForm(handleNameChange(form, form.name))}
          onClose={closeEditForm}
          onSave={handleSaveItem}
        />
      )}

      {moveTarget && (
        <MoveToPlayerModal
          item={moveTarget}
          characters={characters}
          quantity={moveQuantity}
          player={movePlayer}
          saving={saving}
          onQuantityChange={setMoveQuantity}
          onPlayerChange={setMovePlayer}
          onClose={() => setMoveTarget(null)}
          onConfirm={handleConfirmMove}
        />
      )}

      {/* Shared role="dialog" confirm tier (five migrated lanes) mounted as a
          SIBLING after every .pi-modal-overlay: its own backdrop dismisses only
          the confirm, never the Give/Move editor underneath (EncounterModal
          fragment-sibling law). */}
      <PartyInventoryConfirmModal
        pending={pendingDelete}
        onCancel={cancelDelete}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

export default PartyInventory;
