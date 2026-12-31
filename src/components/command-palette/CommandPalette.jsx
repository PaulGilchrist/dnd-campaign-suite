// Command palette (visual-enhancement plan P4-01) — Ctrl/Cmd+K search-and-jump
// from anywhere. SELF-CONTAINED by design: it owns its open state and the
// global keybind, so App mounts it once with existing props and gains ZERO
// new statements in its component body (App is at the max-statements ceiling
// — the helpOpen multi-declarator comment is the evidence).
//
// WHAT is searchable and for WHOM is the service's law (services/ui/
// commandPalette.js — the owner's gating: monsters and GM-owned lanes are
// GM-only, a player must never read monster details mid-combat; spells and
// characters ride for everyone). This component owns presentation and
// activation:
//   • view / entity hits → the SAME view-level doors the Chronicle prose
//     links open (the Atlas v1 door law; P4-02 extends into editors);
//   • character hits → App's handleCharacterClick lane (select + sheet);
//   • monster hits → the read-only paper card (MonsterStatCard inside the
//     HandoutPreview chrome — the owner approved "the print card shown on
//     screen"; the card component stays untouched, print-safe);
//   • spell hits → SpellCard (the shared reference card; the character
//     sheet's click-a-spell lane adopts it next).
//   • monster card → spell card chain (owner 2027-01-01): the paper card's
//     Spellcasting prose wraps spell names in <em> (the 5e data's own
//     encoding); a click on an <em> whose text matches a loaded spell name
//     (case-insensitive exact) opens the SpellCard ON TOP (a stack — Escape
//     peels back to the monster). The P3-03 Chronicle delegation pattern:
//     unmatched <em> emphasis stays plain ink, never a dead door.
//
// Keyboard: Ctrl/Cmd+K toggles from anywhere; arrows + Enter + Esc inside;
// input focused on open, focus restored on close (the app modal law). Pure
// UI — no game timers, no writes, no SSE subscription (opens fetch fresh;
// the planner precedent).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import MonsterStatCard from '../handouts/MonsterStatCard.jsx';
import SpellCard from '../common/SpellCard.jsx';
import {
    buildPaletteSources,
    loadPaletteData,
    searchPalette,
} from '../../services/ui/commandPalette.js';
// The paper sheet's tokens + card styles ride WITH the card they style —
// imported explicitly so the overlay never depends on which handout screen
// the bundler happened to load (Vite dedupes against HandoutPreview's own
// imports).
import '../handouts/HandoutPreview.css';
import '../handouts/HandoutCards.css';
import './CommandPalette.css';

// The ruleset resolution mirrors spellNameNormalization.js's precedent:
// the active character's `rules` field picks the ONE canonical spell roster
// (the 5e/2024 overlap carries different text per index — merging both would
// be a dual-shape reading). No active character → the '5e' default.
function resolveRuleset(activeCharacter) {
    return activeCharacter?.rules === '2024' ? '2024' : '5e';
}

// The reference-card overlay chrome: the HandoutPreview portal pattern
// (".ct-container wrapper so the kit-tier ct-modal styles apply from ANY
// host") with the paper sheet inside for monsters. Escape is document
// CAPTURE + stopPropagation — the house law for overlays that can stack
// (HandoutPreview): the keystroke answers ONLY the topmost card.
function ReferenceCardOverlay({ entry, spellByName, onPop, onOpenSpell }) {
    useEffect(() => {
        const handleKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            onPop();
        };
        document.addEventListener('keydown', handleKey, true);
        return () => document.removeEventListener('keydown', handleKey, true);
    }, [onPop]);

    // The monster card → spell card chain (owner 2027-01-01): delegation over
    // the paper sheet's rendered prose. <em> spans are the 5e data's own
    // spell-name encoding inside a Spellcasting description; only an <em>
    // whose trimmed text matches a loaded spell name (case-insensitive) is a
    // door — other emphasis stays plain ink (the P3-03 honest-match law).
    const handleMonsterCardClick = (event) => {
        const em = event.target.closest('em');
        if (!em) return;
        const name = em.textContent.trim().toLowerCase();
        if (!name) return;
        const spell = spellByName.get(name);
        if (!spell) return;
        onOpenSpell(spell);
    };

    const isMonster = entry.kind === 'monster';
    const title = entry.row.name;

    return createPortal(
        <div className="ct-container palette-card-portal">
            <div
                className="ct-modal-overlay palette-card-overlay"
                onClick={onPop}
            >
                <div
                    className="ct-modal palette-card-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`${isMonster ? 'Monster' : 'Spell'} reference: ${title}`}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="ct-modal-header">
                        <h3>
                            <i className={`fa-solid ${isMonster ? 'fa-paw' : 'fa-hat-wizard'}`} aria-hidden="true" />
                            {' '}{isMonster ? 'Monster' : 'Spell'} — {title}
                        </h3>
                        <button className="ct-modal-close" onClick={onPop} aria-label="Close" title="Close (Esc)">
                            <i className="fa-solid fa-xmark" aria-hidden="true" />
                        </button>
                    </div>
                    <div className="ct-modal-body">
                        {isMonster ? (
                            // The paper sheet wrapper (.handout-page) owns the
                            // light-face tokens the card classes read — the
                            // card renders exactly as it prints, untouched.
                            <div className="palette-monster-sheet" onClick={handleMonsterCardClick}>
                                <article className="handout-page">
                                    <MonsterStatCard monster={entry.row} />
                                </article>
                            </div>
                        ) : (
                            <SpellCard spell={entry.row} />
                        )}
                    </div>
                </div>
            </div>
        </div>,
        document.body,
    );
}

function CommandPalette({
    campaignName,
    characters,
    activeCharacter,
    isLocalhost,
    campaignType,
    onNavigate,
    onCharacterSelect,
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [sources, setSources] = useState(null); // null = loading; [] = loaded-empty
    const [highlight, setHighlight] = useState(0);
    const [cardStack, setCardStack] = useState([]); // reference cards (monster → spell chains)
    const inputRef = useRef(null);
    const listRef = useRef(null);
    const restoreFocusRef = useRef(null);

    // --- Global Ctrl/Cmd+K toggle (the only window keybind in the app). ---
    // Opening the palette dismisses any open reference card — the two overlays
    // never share the screen (the card stack is cleared, not stacked under).
    useEffect(() => {
        const handleKey = (e) => {
            if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
            e.preventDefault();
            setOpen((wasOpen) => {
                if (wasOpen) return false;
                setCardStack([]);
                return true;
            });
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, []);

    // --- Load on every open (fresh, fail-soft per leg — the service owns
    // the law). Reset the query so the palette never re-opens filtered
    // (HelpDrawer law); remember + restore focus (the app modal law). ---
    useEffect(() => {
        if (!open || !campaignName) return undefined;
        setQuery('');
        setHighlight(0);
        restoreFocusRef.current = document.activeElement;
        // Focus AFTER the input mounts (the open render).
        inputRef.current?.focus();
        let cancelled = false;
        setSources(null);
        loadPaletteData({
            campaignName,
            isLocalhost,
            ruleset: resolveRuleset(activeCharacter),
        }).then(({ laneRows, monsters, spells }) => {
            if (cancelled) return;
            setSources(buildPaletteSources({
                characters,
                laneRows,
                monsters,
                spells,
                isLocalhost,
                campaignType,
            }));
        });
        return () => { cancelled = true; };
        // Reopen-only load: characters/campaignType changing under an OPEN
        // palette must not refetch mid-keystroke; the next open picks up the
        // new truth.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, campaignName]);

    const close = useCallback(() => {
        setOpen(false);
        restoreFocusRef.current?.focus?.();
        restoreFocusRef.current = null;
    }, []);

    const { items, totalMatches } = useMemo(
        () => searchPalette(sources || [], query),
        [sources, query],
    );

    // Highlight clamps whenever the result set changes (query keystrokes).
    useEffect(() => {
        setHighlight((h) => (items.length === 0 ? 0 : Math.min(h, items.length - 1)));
    }, [items]);

    // Keep the highlighted option in view (arrow-key navigation).
    useEffect(() => {
        if (!open) return;
        const el = listRef.current?.querySelector(`[data-palette-index="${highlight}"]`);
        el?.scrollIntoView?.({ block: 'nearest' });
    }, [highlight, open]);

    // spell name → row map for the monster card → spell card chain.
    const spellByName = useMemo(() => {
        const map = new Map();
        for (const source of sources || []) {
            if (source.kind !== 'spell') continue;
            const key = source.label.toLowerCase();
            if (!map.has(key)) map.set(key, source.payload.row);
        }
        return map;
    }, [sources]);

    const activate = useCallback((item) => {
        setOpen(false);
        if (item.kind === 'view' || item.kind === 'entity') {
            onNavigate(item.payload.view);
        } else if (item.kind === 'character') {
            onCharacterSelect(item.payload.character);
        } else if (item.kind === 'monster' || item.kind === 'spell') {
            // The card-entry shape is { kind, row } — the SAME shape the
            // monster→spell chain pushes (one contract, two producers).
            setCardStack([{ kind: item.kind, row: item.payload.row }]);
        }
    }, [onNavigate, onCharacterSelect]);

    const handleInputKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            close();
            return;
        }
        if (items.length === 0) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlight((h) => (h + 1) % items.length);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlight((h) => (h - 1 + items.length) % items.length);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const item = items[highlight];
            if (item) activate(item);
        }
    };

    const truncated = totalMatches > items.length;
    const topCard = cardStack.length > 0 ? cardStack[cardStack.length - 1] : null;

    // Pure row model: group headers appear where the group changes; the
    // highlight index counts OPTION rows only (headers are presentation).
    const rows = useMemo(() => {
        const out = [];
        let lastGroup = null;
        items.forEach((item, index) => {
            if (item.group !== lastGroup) out.push({ type: 'group', key: `group:${item.group}`, group: item.group });
            lastGroup = item.group;
            out.push({ type: 'option', key: item.id, item, index });
        });
        return out;
    }, [items]);

    if (!campaignName) return null;

    return (
        <>
            {open && (
                <div className="palette-backdrop" onClick={close}>
                    <div
                        className="palette-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Command palette"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="palette-search-row">
                            <i className="fa-solid fa-magnifying-glass palette-search-icon" aria-hidden="true" />
                            <input
                                ref={inputRef}
                                className="palette-input"
                                type="text"
                                placeholder="Search characters, views, entities, spells…"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                onKeyDown={handleInputKeyDown}
                                aria-label="Search the command palette"
                                aria-controls="command-palette-results"
                                aria-activedescendant={items.length > 0 ? `palette-opt-${highlight}` : undefined}
                                autoComplete="off"
                                spellCheck="false"
                            />
                            <kbd className="palette-kbd" aria-hidden="true">Esc</kbd>
                        </div>

                        <div className="palette-results" id="command-palette-results" role="listbox" aria-label="Palette results" ref={listRef}>
                            {sources === null && (
                                <div className="palette-status">Searching the campaign…</div>
                            )}
                            {sources !== null && items.length === 0 && (
                                <div className="palette-status">
                                    {query.trim()
                                        ? 'No matches — try another name.'
                                        : 'Type to search spells, monsters, NPCs, quests, and more.'}
                                </div>
                            )}
                            {rows.map((row) => {
                                if (row.type === 'group') {
                                    return (
                                        <div key={row.key} className="palette-group" role="presentation">
                                            {row.group}
                                        </div>
                                    );
                                }
                                const { item, index } = row;
                                const selected = index === highlight;
                                return (
                                    <div
                                        key={row.key}
                                        id={`palette-opt-${index}`}
                                        data-palette-index={index}
                                        className={`palette-option${selected ? ' palette-option-selected' : ''}`}
                                        role="option"
                                        aria-selected={selected}
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => activate(item)}
                                        onMouseEnter={() => setHighlight(index)}
                                    >
                                        <i className={`fa-solid ${item.icon} palette-option-icon`} aria-hidden="true" />
                                        <span className="palette-option-label">{item.label}</span>
                                        {item.sublabel && (
                                            <span className="palette-option-sublabel">{item.sublabel}</span>
                                        )}
                                        {selected && (
                                            <kbd className="palette-option-enter" aria-hidden="true">↵</kbd>
                                        )}
                                    </div>
                                );
                            })}
                            {truncated && (
                                <div className="palette-status palette-truncated" role="presentation">
                                    Showing the top {items.length} of {totalMatches} — keep typing to narrow.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {topCard && (
                <ReferenceCardOverlay
                    entry={topCard}
                    spellByName={spellByName}
                    onPop={() => setCardStack((stack) => stack.slice(0, -1))}
                    onOpenSpell={(spell) => setCardStack((stack) => [...stack, { kind: 'spell', row: spell }])}
                />
            )}
        </>
);
}

export default CommandPalette;