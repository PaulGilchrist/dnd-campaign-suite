import { useEffect, useRef, useState } from 'react';
import { HEX_SIZE, poiLinkSourceKind } from '../../config/outdoorConfig';
import { hexToPixel } from '../../services/maps/hexMapUtils';
import * as mapsService from '../../services/maps/mapsService.js';
import { useMenuRoving } from '../../hooks/ui/useMenuRoving.js';
import MenuOption from '../common/MenuOption.jsx';

const MENU_WIDTH = 160;

// GM-only door gate (story-campaign-commands WS3): Bind… and Chest contents
// are both GM-authored map-content doors — one predicate shape, hoisted so the
// component body stays under the complexity ceiling.
const isGmDoor = (isLocalhost, handler) => isLocalhost && typeof handler === 'function';
const PICKER_ITEM_HEIGHT = 20;
const MAX_PICKER_ITEMS = 6;

function getLinkPickerLayout(showLinkPicker, linkMaps) {
    if (!showLinkPicker) return { count: 0, offset: 0, extraHeight: 0 };
    const count = linkMaps.length === 0 ? 1 : Math.min(linkMaps.length, MAX_PICKER_ITEMS);
    return { count, offset: count * PICKER_ITEM_HEIGHT, extraHeight: count * PICKER_ITEM_HEIGHT + 8 };
}

// MenuOption (keyboard-activatable role=menuitem row) and the open-focus +
// Arrow/Home/End rove tier (useMenuRoving) both live in the shared seams —
// ../common/MenuOption.jsx and ../../hooks/ui/useMenuRoving.js — so the
// indoor ItemContextMenu and this hex menu keep ONE keyboard contract
// (bug-hex-poi-menu-no-keyboard-rove-or-focus-first closed the outdoor gap).

// Inline rename editor (backlog 2026-11-13, replaces the "no cancel face"
// law): three faces — Enter/blur COMMIT (unchanged laws), Escape REVERTS-AND-
// CLOSES with zero writes, and a refused blank commit is no longer silent.
// A full Notes-style discard-confirm (window.confirm "Discard changes…") is
// too heavy for a 28px inline SVG field, so Escape rides the lighter
// sibling pattern the modal family already uses: it routes to the plain
// close handler and the typed draft is simply dropped — onRename never runs,
// so no setPois write lands and the map's autosave PUT lane never fires.
// The menu's fate matches every commit path: the whole menu closes (HexMap
// wires onClose to null BOTH selectedPoiMenu and showRename).
function RenameInput({ editing, menuX, menuY, menuWidth, selectedItem, onRename, onClose }) {
    // Armed by Escape before the editor closes: guards against a blur racing
    // the unmount resurrecting the cancelled draft as a commit. Reset when
    // the editor is not mounted so a re-open always starts uncancelled.
    const cancelledRef = useRef(false);
    if (!editing) {
        cancelledRef.current = false;
        return null;
    }

    // onRename (usePoiManagement.handleRenamePoi) owns the blank-name law and
    // reports back: false = refused. On refusal nothing is written and the
    // editor stays open with the OLD label restored into the input, so the
    // user can see the blank was not accepted. Any other outcome (including
    // undefined from a plain mock) commits and closes.
    const tryCommit = (e) => {
        if (onRename(selectedItem.id, e.target.value) === false) {
            e.target.value = selectedItem.label || '';
            return;
        }
        onClose();
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') {
            tryCommit(e);
        } else if (e.key === 'Escape') {
            // Revert-and-close. stopPropagation keeps the menu-level window
            // listener from 18d1acc55 from double-handling this keydown (its
            // .context-menu-input guard already makes it inert here; this is
            // belt-and-braces so the input's cancel is the only handler).
            e.stopPropagation();
            cancelledRef.current = true;
            onClose();
        }
    };

    return (
        <foreignObject x={menuX + 4} y={menuY + 34} width={menuWidth - 8} height="28">
            <input
                type="text"
                defaultValue={selectedItem.label || ''}
                className="context-menu-input"
                onKeyDown={handleKeyDown}
                onBlur={(e) => {
                    if (!cancelledRef.current) tryCommit(e);
                }}
                autoFocus
            />
        </foreignObject>
    );
}

function LinkOption({ menuX, menuY, hasLink, linkedMap, onUnlinkMap, onShowPicker }) {
    if (hasLink) {
        return (
            <MenuOption x={menuX + 8} y={menuY + 64} fill="#e8a040" onActivate={onUnlinkMap}>
                {`Unlink Map (${mapsService.formatMapName(linkedMap)})`}
            </MenuOption>
        );
    }
    return (
        <MenuOption x={menuX + 8} y={menuY + 64} fill="#ccc" onActivate={onShowPicker}>
            Link to Map...
        </MenuOption>
    );
}

function LinkPicker({ showLinkPicker, menuX, menuY, menuWidth, layout, linkMaps, linkKind, onPickMap, topOffset = 0 }) {
    if (!showLinkPicker) return null;
    const pickerStart = menuY + 86 + topOffset;
    const pickerBgHeight = layout.count * PICKER_ITEM_HEIGHT + 8;
    return (
        <g>
            <rect x={menuX + 4} y={pickerStart - 4} width={menuWidth - 8} height={pickerBgHeight} rx="2" fill="#383838" />
            {linkMaps.length === 0 ? (
                <text x={menuX + 10} y={pickerStart + 14} fill="#888" fontSize="10">No {linkKind} maps available</text>
            ) : linkMaps.slice(0, MAX_PICKER_ITEMS).map((m, i) => (
                <MenuOption
                    key={m}
                    x={menuX + 10}
                    y={pickerStart + 14 + i * PICKER_ITEM_HEIGHT}
                    fill="#ccc"
                    onActivate={() => onPickMap(m)}
                >
                    {mapsService.formatMapName(m)}
                </MenuOption>
            ))}
        </g>
    );
}

// Menu row metrics (map-campaign-weave §1): the Bind… row (GM only) shifts
// every row below it down one slot — the offsets and the height live in ONE
// pure helper so the component body stays under the complexity ceiling and
// the row math can never drift between the height calc and the y positions.
// Base count is 4 (Hide, Rename, Link/Unlink, Delete): LinkOption renders
// ONE row in BOTH link states, so hasLink never changes the count — the old
// hasLink ternary allocated a phantom 5th row (22px dead space on every
// linked-POI menu, backlog run2#2324 head #9).
function poiMenuMetrics(hasRoads, showBindRow, showLootRow) {
    const bindRowOffset = showBindRow ? 22 : 0;
    const lootRowOffset = showLootRow ? 22 : 0;
    const rowCount = 4 + (hasRoads ? 1 : 0) + (showBindRow ? 1 : 0) + (showLootRow ? 1 : 0);
    return { bindRowOffset, lootRowOffset, rowCount };
}

function POIContextMenu({ selectedPoi, pois, showRename, onToggleVisibility, onDelete, onRename, onLinkMap, onUnlinkMap, onRemoveRoads, setShowRename, onClose, linkMapsByKind = { indoor: [], settlement: [] }, viewPortBounds, roads = [], isLocalhost = false, onBind, onLootChestContents }) {
    const [showLinkPicker, setShowLinkPicker] = useState(false);

    // Escape = dismiss-zero-write (backlog 2026-11-13, REPLACING the
    // adc78327f "Escape inert" law): the keyboard now rides the SAME onClose
    // backdrop path the svg-root click uses — the menu unmounts, no mutation
    // callback fires, so the map's autosave PUT lane never runs, and the
    // focused item's action is never activated (the modal-family law from
    // 3f41dc16b: Escape routes to the plain Cancel handler, nothing else).
    // The listener lives on window rather than as a menu-root onKeyDown
    // because acceptance covers focus anywhere — menu root, a menuitem, or
    // the board/svg behind the menu. Escape inside the inline rename input
    // is owned by RenameInput's own revert-and-close handler; the
    // `.context-menu-input` guard below keeps this listener from
    // double-handling that keydown.
    useEffect(() => {
        if (!selectedPoi) return undefined;
        const handleKeyDown = (e) => {
            if (e.key !== 'Escape') return;
            if (e.target instanceof HTMLElement && e.target.classList.contains('context-menu-input')) return;
            setShowLinkPicker(false);
            onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [selectedPoi, onClose]);

    // Open-focus (first entry) + Arrow/Home/End rove with wrap + close focus-
    // restore (focus returns to the element focused before open, falling back
    // to the board <svg> when it was body) all live in the shared
    // useMenuRoving seam — the same tier the indoor ItemContextMenu ships
    // (bug-hex-poi-menu-no-keyboard-rove-or-focus-first: this menu advertised
    // role=menu but never honored the arrow contract; the XF backlog added
    // the restore so keyboard/AT users no longer land on <body> after
    // dismiss). The key nulls while the inline rename editor is armed so the
    // input's autoFocus is never stolen and the restore never fires mid-
    // rename: menuOpen (the menu's mounted state) stays true until HexMap
    // nulls selectedPoiMenu, and THAT transition is what restores — covering
    // every dismissal path, rename-commit/revert included. Arrows inside the
    // input keep native caret behavior via the hook's guard.
    const menuRef = useRef(null);
    const handleMenuKeyDown = useMenuRoving(
        menuRef,
        selectedPoi && showRename !== selectedPoi.id ? selectedPoi.id : null,
        !!selectedPoi
    );

    if (!selectedPoi) return null;

    const center = hexToPixel(selectedPoi.col, selectedPoi.row, HEX_SIZE);
    let menuX = center.x + 10;
    let menuY = center.y + 10;
    const selectedItem = pois.find(i => i.id === selectedPoi.id);
    if (!selectedItem) return null;

    const hasLink = !!selectedItem.linkedMap;
    const connectedRoads = roads.filter(r => r.fromPoiId === selectedPoi.id || r.toPoiId === selectedPoi.id);
    const hasRoads = connectedRoads.length > 0;
    // The picker's source list (settlement-maps plan §4 item 5.1): city/
    // settlement POIs offer SETTLEMENT maps only, every other type keeps the
    // indoor list — poiLinkSourceKind is the ONE law, applied here where the
    // list is chosen.
    const linkKind = poiLinkSourceKind(selectedItem.type);
    const linkMaps = linkMapsByKind[linkKind] || [];
    // Bind… row (map-campaign-weave §1): GM-only — bindings are GM-authored
    // map content, so a visitor menu never offers it (the server's
    // outdoorEditorDelta refuses the write anyway; the lane simply doesn't
    // advertise it). The row offsets live in poiMenuMetrics above.
    const showBindRow = isGmDoor(isLocalhost, onBind);
    // Chest contents row (story-campaign-commands WS3): the outdoor twin of
    // the indoor chest dock entry — same GM-only gate (the `loot` row on a POI
    // is GM-authored map content).
    const showLootRow = isGmDoor(isLocalhost, onLootChestContents);
    const { bindRowOffset, lootRowOffset, rowCount } = poiMenuMetrics(hasRoads, showBindRow, showLootRow);
    const baseMenuHeight = rowCount * 22 + 8; // 22px per row + padding
    const pickerLayout = getLinkPickerLayout(showLinkPicker, linkMaps);
    const menuHeight = baseMenuHeight + pickerLayout.extraHeight;

    // Clamp to viewport so menu doesn't overflow the visible SVG area
    if (viewPortBounds) {
        menuX = Math.max(viewPortBounds.left + 4, Math.min(menuX, viewPortBounds.right - MENU_WIDTH - 4));
        menuY = Math.max(viewPortBounds.top + 4, Math.min(menuY, viewPortBounds.bottom - menuHeight - 4));
    }

    const handleLinkMap = (mapName) => {
        onLinkMap(selectedPoi.id, mapName);
        setShowLinkPicker(false);
        onClose();
    };

    const handleUnlinkMap = () => {
        onUnlinkMap(selectedPoi.id);
        onClose();
    };

    return (
        <g className="poi-context-menu" role="menu" ref={menuRef}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleMenuKeyDown}>
            <g>
                <rect x={menuX} y={menuY} width={MENU_WIDTH} height={menuHeight} rx="4" fill="#2a2a2a" stroke="#555" strokeWidth="1" />

                {/* Hide/Show */}
                <MenuOption
                    x={menuX + 8}
                    y={menuY + 20}
                    fill="#ccc"
                    onActivate={() => { onToggleVisibility(selectedPoi.id); onClose(); }}
                >
                    {selectedItem.visible !== false ? 'Hide' : 'Show'}
                </MenuOption>

                {/* Rename */}
                <MenuOption
                    x={menuX + 8}
                    y={menuY + 42}
                    fill="#ccc"
                    onActivate={() => { setShowRename(selectedPoi.id); setShowLinkPicker(false); }}
                >
                    Rename
                </MenuOption>

                <RenameInput
                    editing={showRename === selectedPoi.id}
                    menuX={menuX}
                    menuY={menuY}
                    menuWidth={MENU_WIDTH}
                    selectedItem={selectedItem}
                    onRename={onRename}
                    onClose={onClose}
                />

                <LinkOption
                    menuX={menuX}
                    menuY={menuY}
                    hasLink={hasLink}
                    linkedMap={selectedItem.linkedMap}
                    onUnlinkMap={handleUnlinkMap}
                    onShowPicker={() => setShowLinkPicker(true)}
                />

                {/* Bind… — the story-binding editor (settlement / quests /
                    NPCs / factions). Opens the staged POIBindModal; the menu
                    closes at the request (the modal owns the decision now,
                    the Delete-row precedent). */}
                {showBindRow && (
                    <MenuOption
                        x={menuX + 8}
                        y={menuY + 86}
                        fill="#8be0d4"
                        testId="poi-bind-control"
                        onActivate={() => {
                            onBind(selectedPoi.id);
                            setShowLinkPicker(false);
                            onClose();
                        }}
                    >
                        Bind…
                    </MenuOption>
                )}

                {/* Chest contents — the outdoor loot editor door (story-campaign-
                    commands WS3): opens the modal hosting the SAME editor +
                    Award lane the indoor chest dock uses, editing this POI's
                    optional `loot` row. Slots right after Bind…; Delete and
                    Remove Roads shift below it (lootRowOffset). */}
                {showLootRow && (
                    <MenuOption
                        x={menuX + 8}
                        y={menuY + 86 + bindRowOffset}
                        fill="#d4a017"
                        testId="poi-loot-control"
                        onActivate={() => {
                            onLootChestContents(selectedPoi.id);
                            setShowLinkPicker(false);
                            onClose();
                        }}
                    >
                        Chest contents
                    </MenuOption>
                )}

                {/* Link picker dropdown (option rows carry the same
                    menuitem/keyboard treatment as the named actions) */}
                <LinkPicker
                    showLinkPicker={showLinkPicker}
                    menuX={menuX}
                    menuY={menuY}
                    menuWidth={MENU_WIDTH}
                    layout={pickerLayout}
                    linkMaps={linkMaps}
                    linkKind={linkKind}
                    onPickMap={handleLinkMap}
                    topOffset={bindRowOffset}
                />

                {/* Delete */}
                <MenuOption
                    x={menuX + 8}
                    y={menuY + 86 + bindRowOffset + lootRowOffset + pickerLayout.offset}
                    fill="#ccc"
                    onActivate={() => {
                        // Delete stages through the shared requestDelete seam:
                        // usePoiManagement arms the descriptor and HexMap.jsx
                        // renders it through DeleteFromMapModal — the same
                        // role=dialog tier as the indoor token/prop/player/POI
                        // lanes (backlog 2026-11-01 BA, replaces the native
                        // native confirm replaced by the dialog tier). Cancel is fully inert: the staged
                        // closure never runs → no setPois/setRoads write → the
                        // map's autosave PUT lane never fires. This Delete is
                        // the ONLY placed-POI delete lane (HexMap.jsx wires
                        // handleDeletePoi here and nowhere else), so the menu
                        // gates it once. The menu closes at the request — the
                        // dialog owns the decision now.
                        onDelete(selectedPoi.id);
                        onClose();
                    }}
                >
                    Delete
                </MenuOption>

                {/* Remove Roads */}
                {hasRoads && (
                    <MenuOption
                        x={menuX + 8}
                        y={menuY + 108 + bindRowOffset + lootRowOffset + pickerLayout.offset}
                        fill="#e8a040"
                        onActivate={() => { onRemoveRoads(selectedPoi.id); onClose(); }}
                    >
                        {`Remove Roads (${connectedRoads.length})`}
                    </MenuOption>
                )}

                {/* Close button */}
                <MenuOption
                    x={menuX + MENU_WIDTH - 12}
                    y={menuY + 12}
                    fill="#999"
                    fontSize="10"
                    className="menu-close"
                    onActivate={() => { setShowLinkPicker(false); onClose(); }}
                >
                    ✕
                </MenuOption>
            </g>
        </g>
    );
}

export default POIContextMenu;
