// @maintained-by-ai
// CatalogItemPickerModal — the shared search-and-select door over the TWO
// item catalogs (equipment.json + magic-items.json, both cached loaders in
// dataLoader.js). Built for the faces that used to demand perfect spelling:
// the chest-loot editor's "Add item" button (indoor chest dock + hex/settlement
// POI loot modal, which share ChestLootControls) and the party-inventory item
// editor. The two wizards keep their own surfaces (EquipmentSearchModal /
// SelectableList — wizard-shaped props and .character-creation-wizard-scoped
// CSS); what this picker REUSES is the substance: the same cached loaders, the
// wizards' search predicate (case-insensitive name/index substring, pinned in
// services/items/catalogItems.js), and the "no match → add as custom item"
// homebrew idiom from EquipmentSearchModal.
//
// CONTRACT: onPick({ name, description, source }) fires with the catalog's
// normalized plain-text description (equipment arrays joined, magic-item HTML
// flattened via sanitize.js htmlToPlainText), then the picker CLOSES itself
// (onClose) — picking is terminal. source is 'equipment' | 'magic' | 'custom'.
//
// STACKING (AiInstructionModal precedent, the sanctioned modal-over-modal
// shell): portal to document.body at z-index 1100 so the picker escapes both
// the host DOM subtree (PartyInventory's inert veil, the hex board's absolute
// overlay) and any transformed ancestor. Escape ownership is TWO lanes, both
// stopPropagation so a host's window-level lane (PoiLootModal's keydown
// listener, useModalDismiss's window rescue) can NEVER double-answer:
//   1. the overlay's React keydown lane — focus inside the picker;
//   2. a document native lane — the stranded-focus face (target <body>),
//      which also blocks window lanes (document precedes window in the chain).
// Backdrop click closes with the useModalDismiss drag guard (mousedown must
// start outside the panel). No timers anywhere (no-timers law).
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAsyncData } from '../../hooks/useAsyncData.js';
import { loadEquipment, loadMagicItems } from '../../services/ui/dataLoader.js';
import {
    buildCatalogEntries,
    filterCatalogEntries,
    catalogCategoryOptions,
    CATALOG_SOURCE_MAGIC,
    CATALOG_SOURCE_CUSTOM,
} from '../../services/items/catalogItems.js';
import './CatalogItemPickerModal.css';

const RESULT_CAP = 50;

const SOURCE_TABS = [
    { id: 'all', label: 'All' },
    { id: 'equipment', label: 'Equipment' },
    { id: 'magic', label: 'Magic items' },
];

function CatalogItemPickerModal({ onClose, onPick, title = 'Add Item' }) {
    const [query, setQuery] = useState('');
    const [source, setSource] = useState('all');
    const [category, setCategory] = useState('all');
    // FOCUS LAW (live-caught 2026-12-28): the search box takes focus on mount
    // EXPLICITLY — the bare autoFocus attribute does not reliably steal focus
    // for a dynamically inserted element, and focus left on the host's
    // "Browse catalog" button let the host's own Escape lane double-answer
    // (live: Escape closed the picker AND the item modal beneath it). With
    // focus inside the picker, both stop-propagation lanes own the key: the
    // React overlay lane blocks host React ancestors, the document lane
    // blocks window-level host listeners.
    const searchInputRef = useRef(null);
    useEffect(() => {
        if (searchInputRef.current) searchInputRef.current.focus();
    }, []);
    // Both loaders are module-cached (dataLoader sharedDataCache) — reopening
    // the picker is instant after the first load. Neither loader rejects (it
    // logs and returns [] on failure), so the empty face doubles as the
    // failure face and the custom-add path keeps the door open.
    const { data, loading } = useAsyncData(
        () => Promise.all([loadEquipment(), loadMagicItems()]),
        [],
        null,
    );
    const entries = useMemo(() => {
        if (!data) return [];
        return buildCatalogEntries(data[0], data[1]);
    }, [data]);
    const filtered = useMemo(
        () => filterCatalogEntries(entries, { query, source, category }),
        [entries, query, source, category],
    );
    const categoryOptions = useMemo(() => catalogCategoryOptions(entries, source), [entries, source]);
    const visible = filtered.slice(0, RESULT_CAP);
    const trimmedQuery = query.trim();
    // An exact (case-insensitive) match makes Enter SELECT it instead of
    // minting a custom duplicate of a catalog row.
    const exactMatch = trimmedQuery
        ? filtered.find(entry => entry.name.toLowerCase() === trimmedQuery.toLowerCase()) || null
        : null;

    // Escape lane 2 (document): the stranded-focus face AND the host-blocking
    // lane — stopPropagation here keeps the event from reaching any window
    // listener beneath (PoiLootModal's Escape close, useModalDismiss's
    // window rescue). AiInstructionModal precedent, verbatim posture.
    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    // Escape lane 1 (overlay React): focus inside the picker. The native stop
    // also prevents lane 2 from double-answering the same dispatch.
    const handleOverlayKeyDown = (e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
    };

    // Backdrop click with the drag guard (useModalDismiss idiom): a selection
    // dragged out of the panel and released on the backdrop must not dismiss.
    //
    // STOP-PROPAGATION LAW: the picker is a modal rendered INSIDE a host
    // modal's React subtree (ItemEditModal's overlay carries useModalDismiss
    // backdrop/mousedown lanes) — and React portal events propagate through
    // the REACT tree, not the DOM tree. Without these stops, a click on a
    // picker result would bubble to the host overlay's handleOverlayClick,
    // whose `closest('.pi-modal')` drag/panel check fails for portaled DOM —
    // closing the item modal underneath the picker. Every pointer dispatch
    // that reaches the picker overlay dies here.
    const panelMouseDownRef = useRef(false);
    const handleOverlayMouseDown = (e) => {
        e.stopPropagation();
        panelMouseDownRef.current = Boolean(e.target.closest('.catalog-picker-modal'));
    };
    const handleOverlayClick = (e) => {
        e.stopPropagation();
        const insidePanel = Boolean(e.target.closest('.catalog-picker-modal'));
        const dragStartedInPanel = panelMouseDownRef.current;
        panelMouseDownRef.current = false;
        if (insidePanel || dragStartedInPanel) return;
        onClose();
    };

    const handleSourceChange = (next) => {
        setSource(next);
        // The category option set is source-scoped — a stale pick could empty
        // the list with no visible cause, so the scope change resets it.
        setCategory('all');
    };

    const handlePick = (entry) => {
        onPick({ name: entry.name, description: entry.description, source: entry.source });
        onClose();
    };

    const handleCustomAdd = () => {
        if (!trimmedQuery) return;
        onPick({ name: trimmedQuery, description: '', source: CATALOG_SOURCE_CUSTOM });
        onClose();
    };

    const handleSearchKeyDown = (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (exactMatch) {
            handlePick(exactMatch);
            return;
        }
        handleCustomAdd();
    };

    return createPortal(
        <div
            className="catalog-picker-overlay"
            onKeyDown={handleOverlayKeyDown}
            onMouseDown={handleOverlayMouseDown}
            onClick={handleOverlayClick}
        >
            <div
                className="catalog-picker-modal"
                role="dialog"
                aria-modal="true"
                aria-label={title}
                data-testid="catalog-picker-modal"
            >
                <div className="catalog-picker-header">
                    <h3>{title}</h3>
                    <button
                        type="button"
                        className="catalog-picker-close"
                        onClick={onClose}
                        aria-label="Close"
                        title="Close"
                        data-testid="catalog-picker-close"
                    >
                        &times;
                    </button>
                </div>
                <div className="catalog-picker-body">
                    <input
                        ref={searchInputRef}
                        type="text"
                        className="catalog-picker-search"
                        placeholder="Search equipment and magic items…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        autoFocus
                        aria-label="Search items"
                        data-testid="catalog-picker-search"
                    />
                    <div className="catalog-picker-filters">
                        <div className="catalog-picker-sources" role="group" aria-label="Item source">
                            {SOURCE_TABS.map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    className={`catalog-picker-source-btn${source === tab.id ? ' active' : ''}`}
                                    aria-pressed={source === tab.id}
                                    onClick={() => handleSourceChange(tab.id)}
                                    data-testid={`catalog-picker-source-${tab.id}`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                        {categoryOptions.length > 0 && (
                            <select
                                className="catalog-picker-category"
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                                aria-label="Category"
                                data-testid="catalog-picker-category"
                            >
                                <option value="all">All categories</option>
                                {categoryOptions.map(option => (
                                    <option key={option} value={option}>{option}</option>
                                ))}
                            </select>
                        )}
                    </div>
                    <div className="catalog-picker-results" data-testid="catalog-picker-results">
                        {loading ? (
                            <p className="catalog-picker-note">Loading item catalog…</p>
                        ) : filtered.length === 0 ? (
                            <p className="catalog-picker-note" data-testid="catalog-picker-empty">
                                {trimmedQuery ? 'No matches found.' : 'Nothing to show for this filter.'}
                            </p>
                        ) : (
                            visible.map(entry => (
                                <button
                                    key={entry.key}
                                    type="button"
                                    className="catalog-picker-result"
                                    onClick={() => handlePick(entry)}
                                    data-testid="catalog-picker-result"
                                >
                                    <span className="catalog-picker-result-name">{entry.name}</span>
                                    <span className="catalog-picker-result-source">
                                        {entry.source === CATALOG_SOURCE_MAGIC ? 'Magic item' : 'Equipment'}
                                    </span>
                                    {entry.chips.length > 0 && (
                                        <span className="catalog-picker-result-chips">
                                            {entry.chips.map((chip, chipIndex) => (
                                                <span key={chipIndex} className="catalog-picker-chip">{chip}</span>
                                            ))}
                                        </span>
                                    )}
                                </button>
                            ))
                        )}
                        {!loading && filtered.length > RESULT_CAP && (
                            <p className="catalog-picker-note" data-testid="catalog-picker-overflow">
                                Showing first {RESULT_CAP} of {filtered.length} — keep typing to narrow.
                            </p>
                        )}
                    </div>
                    {trimmedQuery && !exactMatch && (
                        <button
                            type="button"
                            className="catalog-picker-custom"
                            onClick={handleCustomAdd}
                            data-testid="catalog-picker-custom"
                        >
                            <i className="fa-solid fa-plus" aria-hidden="true" />
                            Add “{trimmedQuery}” as custom item
                        </button>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}

export default CatalogItemPickerModal;
