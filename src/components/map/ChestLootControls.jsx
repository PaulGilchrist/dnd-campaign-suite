// @maintained-by-ai
// ChestLootControls — the structured contents editor + award lane for a
// chest-type placedItem (story-campaign-commands Workstream 3). Renders inside
// ItemDetailsDock when `item.type === 'chest'`; the dock itself is GM-gated
// upstream (selectionChromeFor), so this lane never reaches a player face.
//
// EDIT LAW (the ItemNotes staged-draft idiom, extended to rows): one local
// draft mirrors the chest's `loot`; text fields commit on BLUR (one patch per
// edit, not per keystroke), row removal / quantity / currency commit on blur
// or immediately. Every commit goes through normalizeChestLoot, so disk only
// ever holds the canonical shape — and an EMPTY draft commits as
// `loot: undefined` (useMapLoader's jsonSafeEntry strips it; absence IS the
// canonical empty chest). An unnamed row being typed stays draft-only — it is
// never persisted (and never silently dropped: the award lane refuses loudly).
//
// AWARD LAW (mirrors the Initiative loot lane, useLootHandlers — same
// ownership split, chest flavour): items land in the party inventory through
// applyItemIntent (server-atomic adds, server-minted row ids), coin through
// adjustCurrency (server ledger delta), then ONE `loot` audit row owns the
// item lines and ONE `inventory_transfer` row owns the currency deposit. The
// phases are failure-honest: a mid-item failure keeps the UNAWARDED rows in
// the chest (never a duplicate re-award on retry), a failed coin deposit keeps
// the coin in the chest after the items landed, and every failure is a loud
// banner + console.error — never a silent partial. On full success the chest
// is EMPTIED (a discovered chest cannot be awarded twice).
//
// ADD-ITEM LAW (owner ruling 2026-12-28): the "Add item" button opens the
// shared CatalogItemPickerModal (search over equipment.json + magic-items.json,
// with the built-in custom-item path for homebrew) instead of appending a
// blank row — picked rows arrive NAMED and commit through the same
// normalizeChestLoot lane as typed rows. The picker portals to document.body
// (z-1100), which also escapes the dock's `translateX(-50%)` — a transformed
// ancestor would otherwise trap a fixed-position overlay.
import React from 'react';
import { applyItemIntent, adjustCurrency } from '../../services/campaign/inventoryService.js';
import * as logService from '../../services/ui/logService.js';
import CatalogItemPickerModal from '../common/CatalogItemPickerModal.jsx';
import {
    CHEST_LOOT_CURRENCY_KEYS,
    emptyChestLoot,
    normalizeChestLoot,
    isChestLootEmpty,
    buildChestAwardPlan,
} from '../../services/items/chestLoot.js';
import './ChestLootControls.css';

// Read the stored loot once per mount (the parent keys this component by
// item.id, so a selection change re-initializes — the ItemNotes law). A
// malformed stored row surfaces as a recoverable banner, never a crash.
function readStoredLoot(loot) {
    try {
        return { value: normalizeChestLoot(loot) || emptyChestLoot(), error: null };
    } catch (err) {
        console.error('[chest-loot] stored loot is malformed:', err);
        return { value: emptyChestLoot(), error: err.message };
    }
}

export default function ChestLootControls({ item, campaignName, onPatchItem }) {
    const [stored] = React.useState(() => readStoredLoot(item.loot));
    const [draft, setDraft] = React.useState(stored.value);
    const [initError, setInitError] = React.useState(stored.error);
    const [error, setError] = React.useState(null);
    const [confirmingAward, setConfirmingAward] = React.useState(false);
    const [awarding, setAwarding] = React.useState(false);
    // The catalog picker door (ADD-ITEM LAW above) — mount-gated so the
    // catalogs load only while the picker is actually open.
    const [pickerOpen, setPickerOpen] = React.useState(false);

    // Persist the draft (canonical-normalized) — an empty draft removes the
    // `loot` key entirely (absence is the empty chest).
    const commit = (nextDraft) => {
        const normalized = normalizeChestLoot(nextDraft) || emptyChestLoot();
        setDraft(normalized);
        setError(null);
        onPatchItem(item.id, { loot: isChestLootEmpty(normalized) ? undefined : normalized });
    };

    const editRowField = (index, field, value) => {
        setDraft((d) => ({
            ...d,
            items: d.items.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
        }));
    };

    // Text blur: an unnamed row stays draft-only (a blank name is mid-typing,
    // not a persistable row — and never a silently-dropped one).
    const handleTextBlur = (index) => {
        const row = draft.items[index];
        if (row && row.name.trim() === '') return;
        try {
            commit(draft);
        } catch (err) {
            console.error('[chest-loot] commit failed:', err);
            setError(err.message);
        }
    };

    // Quantity blur: clamp to the canonical ≥1 whole number (a row IS one item
    // unless it says otherwise; a typed 0/blank/garbage reads as 1 — the known
    // rules value, applied at the editor seam where the GM can see it happen).
    const handleQuantityBlur = (index) => {
        const row = draft.items[index];
        if (!row) return;
        if (row.name.trim() === '') return; // unnamed row: draft-only
        const parsed = Number.parseInt(row.quantity, 10);
        const quantity = Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
        commit({ ...draft, items: draft.items.map((r, i) => (i === index ? { ...r, quantity } : r)) });
    };

    // ADD-ITEM LAW: the button opens the catalog picker — no more blank rows.
    // A picked (or custom-named) row arrives NAMED, so it commits at once
    // through the same normalizeChestLoot lane as typed rows; an unnamed draft
    // row can no longer exist, and handleTextBlur's unnamed guard stays as the
    // backstop for a name later cleared by hand.
    const handleAddRow = () => {
        setError(null);
        setPickerOpen(true);
    };

    const handleCatalogPick = (pick) => {
        setPickerOpen(false);
        try {
            commit({
                ...draft,
                items: [...draft.items, { name: pick.name, quantity: 1, description: pick.description }],
            });
        } catch (err) {
            console.error('[chest-loot] commit failed:', err);
            setError(err.message);
        }
    };

    const handleRemoveRow = (index) => {
        const next = { ...draft, items: draft.items.filter((_, i) => i !== index) };
        setDraft(next);
        // Only persist when something named was on disk — dropping an unnamed
        // draft row needs no write (nothing was ever committed for it).
        if (draft.items[index] && draft.items[index].name.trim() !== '') {
            try {
                commit(next);
            } catch (err) {
                console.error('[chest-loot] commit failed:', err);
                setError(err.message);
            }
        }
    };

    const handleCurrencyBlur = (key) => {
        const raw = draft.currency[key];
        const parsed = Number.parseInt(raw, 10);
        const amount = Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
        commit({ ...draft, currency: { ...draft.currency, [key]: amount } });
    };

    const handleClearInvalidLoot = () => {
        onPatchItem(item.id, { loot: undefined });
        setDraft(emptyChestLoot());
        setInitError(null);
        setError(null);
    };

    const handleAward = async () => {
        setAwarding(true);
        setError(null);
        try {
            // The plan builder is the law: malformed loot or an empty chest
            // throws here — before ANY write lands.
            const plan = buildChestAwardPlan(draft);

            // Phase 1 — items, sequentially. A mid-loop failure keeps the
            // UNAWARDED rows in the chest, so a retry can never double-grant.
            let awardedCount = 0;
            try {
                for (; awardedCount < plan.itemIntents.length; awardedCount += 1) {
                    await applyItemIntent(campaignName, plan.itemIntents[awardedCount]);
                }
            } catch (err) {
                console.error('[chest-loot] item award failed:', err);
                const remaining = { items: draft.items.slice(awardedCount), currency: draft.currency };
                const remainingNormalized = normalizeChestLoot(remaining) || emptyChestLoot();
                setDraft(remainingNormalized);
                onPatchItem(item.id, { loot: isChestLootEmpty(remainingNormalized) ? undefined : remainingNormalized });
                setError(
                    `Awarded ${awardedCount} of ${plan.itemIntents.length} item(s) before the failure: ${err.message}. ` +
                    'The chest keeps the rest — retry, or fix Party Inventory by hand.'
                );
                return;
            }

            // Phase 2 — coin (the initiative lane's doctrine: a failed deposit
            // never blocks the award, but lands loud for the GM to retry). The
            // coin STAYS in the chest on failure so a retry re-deposits only
            // the coin — the items are already in the inventory.
            let coinFailed = false;
            if (plan.currency) {
                try {
                    await adjustCurrency(campaignName, plan.currency);
                    await logService.addEntry(campaignName, {
                        type: 'inventory_transfer',
                        message: plan.currencyLogLine,
                        timestamp: Date.now(),
                    });
                } catch (err) {
                    coinFailed = true;
                    console.error('[chest-loot] currency deposit failed:', err);
                }
            }

            // Phase 3 — the audit rows (best-effort, the initiative lane's
            // ignore-catch: the writes already landed, the log must not block).
            if (plan.itemLogLines.length > 0) {
                try {
                    await logService.addEntry(campaignName, {
                        type: 'loot',
                        lootItems: plan.itemLogLines,
                    });
                } catch (err) {
                    console.error('[chest-loot] loot log row failed:', err);
                }
            }

            // Phase 4 — rewrite the chest: awarded items always leave; coin
            // leaves only when it deposited (a failed deposit stays retryable).
            const nextLoot = {
                items: [],
                currency: coinFailed ? draft.currency : { pp: 0, gp: 0, sp: 0, cp: 0 },
            };
            const nextNormalized = normalizeChestLoot(nextLoot) || emptyChestLoot();
            setDraft(nextNormalized);
            onPatchItem(item.id, { loot: isChestLootEmpty(nextNormalized) ? undefined : nextNormalized });
            setConfirmingAward(false);

            if (coinFailed) {
                const coinText = CHEST_LOOT_CURRENCY_KEYS
                    .filter((key) => draft.currency[key] > 0)
                    .map((key) => `${draft.currency[key]} ${key}`)
                    .join(', ');
                setError(`Items awarded to Party Inventory, but the coin deposit failed (${coinText}). The chest keeps the coin — retry Award, or deposit it by hand.`);
            }
        } catch (err) {
            console.error('[chest-loot] award failed:', err);
            setError(err.message);
        } finally {
            setAwarding(false);
        }
    };

    if (initError) {
        return (
            <div className="chest-loot">
                <div className="chest-loot-head">
                    <i className="fa-solid fa-box-open" aria-hidden="true" /> Chest contents
                </div>
                <span className="chest-loot-error" role="alert">
                    Stored loot could not be read: {initError}
                </span>
                <button type="button" className="chest-loot-btn" onClick={handleClearInvalidLoot}>
                    <i className="fa-solid fa-eraser" aria-hidden="true" /> Clear invalid loot
                </button>
            </div>
        );
    }

    const hasContents = !isChestLootEmpty(draft);

    return (
        <div className="chest-loot">
            <div className="chest-loot-head">
                <i className="fa-solid fa-box-open" aria-hidden="true" /> Chest contents
                {confirmingAward && (
                    <span className="chest-loot-confirm-hint">Award everything to the party?</span>
                )}
            </div>

            {error && <span className="chest-loot-error" role="alert">{error}</span>}

            {draft.items.map((row, index) => (
                <div className="chest-loot-row" key={`chest-loot-row-${index}`}>
                    <input
                        type="text"
                        className="chest-loot-input chest-loot-item-name"
                        value={row.name}
                        onChange={(e) => editRowField(index, 'name', e.target.value)}
                        onBlur={() => handleTextBlur(index)}
                        placeholder="Item name"
                        aria-label={`Item ${index + 1} name`}
                    />
                    <input
                        type="number"
                        className="chest-loot-input chest-loot-item-qty"
                        value={row.quantity}
                        min={1}
                        onChange={(e) => editRowField(index, 'quantity', e.target.value)}
                        onBlur={() => handleQuantityBlur(index)}
                        aria-label={`Item ${index + 1} quantity`}
                    />
                    <input
                        type="text"
                        className="chest-loot-input chest-loot-item-desc"
                        value={row.description}
                        onChange={(e) => editRowField(index, 'description', e.target.value)}
                        onBlur={() => handleTextBlur(index)}
                        placeholder="Description (optional)"
                        aria-label={`Item ${index + 1} description`}
                    />
                    <button
                        type="button"
                        className="chest-loot-btn chest-loot-row-remove"
                        onClick={() => handleRemoveRow(index)}
                        aria-label={`Remove item ${index + 1}`}
                        title="Remove item"
                    >
                        <i className="fa-solid fa-trash-can" aria-hidden="true" />
                    </button>
                </div>
            ))}

            <div className="chest-loot-currency" role="group" aria-label="Chest currency">
                {CHEST_LOOT_CURRENCY_KEYS.map((key) => (
                    <label className="chest-loot-coin" key={key}>
                        <input
                            type="number"
                            className="chest-loot-input chest-loot-coin-input"
                            value={draft.currency[key]}
                            min={0}
                            onChange={(e) => setDraft((d) => ({ ...d, currency: { ...d.currency, [key]: e.target.value } }))}
                            onBlur={() => handleCurrencyBlur(key)}
                            aria-label={`Coin — ${key}`}
                        />
                        <span className="chest-loot-coin-key">{key}</span>
                    </label>
                ))}
            </div>

            <div className="chest-loot-actions">
                <button
                    type="button"
                    className="chest-loot-btn"
                    onClick={handleAddRow}
                    title="Search the equipment and magic-item catalogs, or add a custom item"
                >
                    <i className="fa-solid fa-plus" aria-hidden="true" /> Add item
                </button>
                {!confirmingAward ? (
                    <button
                        type="button"
                        className="chest-loot-btn chest-loot-award"
                        disabled={!hasContents || awarding}
                        onClick={() => setConfirmingAward(true)}
                        title={hasContents ? 'Award every item and coin to the party inventory' : 'This chest is empty'}
                    >
                        <i className="fa-solid fa-gift" aria-hidden="true" /> Award to Party
                    </button>
                ) : (
                    <>
                        <button
                            type="button"
                            className="chest-loot-btn chest-loot-award-confirm"
                            disabled={awarding}
                            onClick={handleAward}
                        >
                            <i className="fa-solid fa-check" aria-hidden="true" /> {awarding ? 'Awarding…' : 'Confirm award'}
                        </button>
                        <button
                            type="button"
                            className="chest-loot-btn"
                            disabled={awarding}
                            onClick={() => setConfirmingAward(false)}
                        >
                            Cancel
                        </button>
                    </>
                )}
            </div>

            {!hasContents && !confirmingAward && (
                <span className="chest-loot-empty-hint">
                    Empty chest — add items or coin, or leave it for the players to discover.
                </span>
            )}

            {pickerOpen && (
                <CatalogItemPickerModal
                    title="Add Item to Chest"
                    onClose={() => setPickerOpen(false)}
                    onPick={handleCatalogPick}
                />
            )}
        </div>
    );
}
