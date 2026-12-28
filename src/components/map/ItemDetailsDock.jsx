// @maintained-by-ai
// Selected-item details dock (backlog 2026-10-25: placed-token delete was
// contextmenu-only). While a placed item is selected (left-click/tap OR the
// right-click menu), this DOM chrome surfaces the actions visibly so the
// delete affordance no longer hides behind a right-click.
//
// Single source of truth: the Delete button invokes the SAME handleDeleteItem
// the context-menu row uses (staged named confirm via the shared
// DeleteFromMapModal + placedItems filter + useMapLoader autosave persist) —
// no duplicated confirm/persist logic here.
// Renders ONLY while `item` is one of the still-placed items (Map.jsx passes
// the resolved item, null on select-none/delete), so no stale control is ever
// left on screen. The ✕ row dismisses the popover by deselecting.
//
// Token art (deferred plan D): creature rows (npc/monster) also get an image
// upload + emoji fallback picker here (HTML chrome — the SVG context menu's
// fixed pixel math stays untouched). The upload reuses the portrait lane's
// shape: FileReader data URL → POST /token-image → the row keeps only the
// returned campaign-relative `imagePath` (map JSON never stores bytes).
import React from 'react';
import { placedItemLabel } from './hooks/usePlacedItems.js';
import ChestLootControls from './ChestLootControls.jsx';
import './ItemDetailsDock.css';

// Curated quick-pick set for placeholder NPCs — one line, readable grid.
const EMOJI_CHOICES = [
    '🧙', '🧝', '🧟', '🐉', '🐺', '👹', '💀', '👻',
    '🧌', '🕷️', '🐍', '🦇', '👑', '🗡️', '🛡️', '🏹',
    '🔮', '🧪', '🪓', '🐴', '🦉', '🔥', '❄️', '⚡',
];

async function uploadTokenImage(campaignName, file) {
    const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result); // event target, not reader.result (test-stub-safe)
        reader.onerror = () => reject(reader.error || new Error('file read failed'));
        reader.readAsDataURL(file);
    });
    const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/token-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl, imageName: file.name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `upload refused (${res.status})`);
    return data.imagePath;
}

function TokenArtControls({ item, campaignName, onPatchItem }) {
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);

    const onFile = async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = ''; // re-picking the same file must re-fire change
        if (!file) return;
        setBusy(true); setError(null);
        try {
            const imagePath = await uploadTokenImage(campaignName, file);
            onPatchItem(item.id, { imagePath });
        } catch (err) {
            console.error('[token-art]', err);
            setError(`Upload failed: ${err.message}`);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="item-details-dock-art">
            <label className="item-details-dock-art-row">
                <span className="item-details-dock-btn">
                    <i className="fa-solid fa-image" aria-hidden="true" /> {busy ? 'Uploading…' : 'Set token art'}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={onFile} />
                </span>
            </label>
            <div className="item-details-dock-emoji" role="group" aria-label="Emoji token art">
                {EMOJI_CHOICES.map(emoji => (
                    <button
                        key={emoji}
                        type="button"
                        className={`item-details-dock-emoji-btn ${item.emoji === emoji ? 'active' : ''}`}
                        onClick={() => onPatchItem(item.id, { emoji })}
                        aria-label={`Set ${emoji} token art`}
                    >
                        {emoji}
                    </button>
                ))}
            </div>
            {(item.imagePath || item.emoji) && (
                <button
                    type="button"
                    className="item-details-dock-btn"
                    onClick={() => onPatchItem(item.id, { imagePath: undefined, emoji: undefined })}
                >
                    <i className="fa-solid fa-eraser" aria-hidden="true" /> Remove art
                </button>
            )}
            {error && <span className="item-details-dock-art-error" role="alert">{error}</span>}
        </div>
    );
}

// GM story notes (dungeons-lane plan Phase 2) — the staged-draft textarea for
// an item's `notes` field (trap mechanics, lore). Chest CONTENTS are no longer
// documented here: a chest's awardable contents live in the structured `loot`
// field edited by ChestLootControls below (story-campaign-commands WS3), so
// this textarea keeps the freeform kinds only. Commits on BLUR (the
// modal-family staged-draft idiom — one patch per edit, not per keystroke);
// the parent keys it by item.id so it re-initializes when the selection moves.
// An empty value commits as `undefined` — useMapLoader's jsonSafeEntry strips
// it, returning the row to its canonical minimal shape (the token-art "Remove
// art" law). GM-only: the dock itself is gated on isLocalhost upstream, so
// these notes never reach a player face.
function ItemNotes({ item, onPatchItem }) {
    const [value, setValue] = React.useState(item.notes || '');
    return (
        <div className="item-details-dock-notes">
            <label htmlFor="item-details-dock-notes-input" className="item-details-dock-notes-label">
                <i className="fa-solid fa-scroll" aria-hidden="true" /> GM Notes
            </label>
            <textarea
                id="item-details-dock-notes-input"
                className="item-details-dock-notes-input"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={() => {
                    const current = item.notes || '';
                    if (value !== current) onPatchItem(item.id, { notes: value || undefined });
                }}
                placeholder="Trap mechanics, lore, story hooks…"
                rows={3}
            />
        </div>
    );
}

function ItemDetailsDock({ item, handleDeleteItem, onDismiss, campaignName, onPatchItem }) {
    if (!item) return null;

    const label = placedItemLabel(item);
    const isCreature = item.type === 'npc' || item.type === 'monster';

    return (
        // Modeless detail panel, NOT a modal: role="dialog" here mis-announced
        // it as modal and kept it in the [role="dialog"] tier (backlog
        // 2026-11-13 CF — probes resolving the dock instead of, or alongside,
        // the real DeleteConfirmModal). role="complementary" + aria-label
        // mirrors the app's labelled-dock pattern (FirstSessionChecklist) and
        // keeps the `Selected item: <label>` name; the shared DeleteFromMapModal
        // is the only dialog tier on this screen.
        <div className="item-details-dock" role="complementary" aria-label={`Selected item: ${label}`}>
            <span className="item-details-dock-name">{label}</span>
            <button
                type="button"
                className="item-details-dock-btn"
                aria-label={`Delete "${label}"`}
                onClick={() => handleDeleteItem(item.id)}
            >
                <i className="fa-solid fa-trash-can" aria-hidden="true" /> Delete
            </button>
            <button
                type="button"
                className="item-details-dock-btn item-details-dock-close"
                aria-label="Dismiss item details"
                onClick={onDismiss}
            >
                <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
            {isCreature && campaignName && onPatchItem && (
                <TokenArtControls item={item} campaignName={campaignName} onPatchItem={onPatchItem} />
            )}
            {/* Structured chest contents + the award-to-party lane
                (story-campaign-commands WS3) — chests only; the dock itself is
                GM-only (selectionChromeFor gates on isLocalhost), so the loot
                editor and the award button never reach a player face. Keyed by
                item.id so the staged draft re-initializes when the selection
                moves to another chest. */}
            {item.type === 'chest' && campaignName && onPatchItem && (
                <ChestLootControls key={`chest-loot-${item.id}`} item={item} campaignName={campaignName} onPatchItem={onPatchItem} />
            )}
            {/* GM story notes (dungeons-lane plan Phase 2) — the dock itself is
                GM-only (selectionChromeFor gates on isLocalhost), so these
                notes never reach a player face. Keyed by item.id so the staged
                draft re-initializes when the selection moves to another item. */}
            {onPatchItem && (
                <ItemNotes key={`notes-${item.id}`} item={item} onPatchItem={onPatchItem} />
            )}
        </div>
    );
}

export default ItemDetailsDock;
