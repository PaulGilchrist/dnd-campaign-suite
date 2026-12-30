/**
 * Indoor POI right-click menu (bug-ai-dress-poi-invisible-on-indoor-maps) —
 * the removal/visibility escape hatch the indoor board never had. Anchors and
 * chrome mirror the sibling indoor menus (ItemContextMenu.jsx,
 * PlayerContextMenu.jsx: gridCenter + 10, `.item-context-menu` styles, the
 * shared viewport-clamp law via services/maps/menuViewportClamp.js); the
 * Delete arms the shared requestDelete descriptor seam so the named confirm
 * renders through the in-app DeleteFromMapModal (role=dialog tier, backlog
 * 2026-11-01 BA — never a native confirm), so a mis-click cannot
 * silently orphan a POI row. The Bind… row (dungeons-lane plan Phase 2) opens
 * the shared POIBindModal — the same GM-authored story-binding surface the hex
 * board uses (the menu itself is GM-only: the marker hit area is
 * isLocalhost-gated upstream). Hex-only rename/road rows stay absent: the
 * indoor dress producer authors plain labelled landmark POIs (server
 * dressMap.js addPoi).
 */
import { clampMenuToViewport } from '../../services/maps/menuViewportClamp.js';

const MENU_WIDTH = 120;
const MENU_HEIGHT = 76;

function IndoorPoiContextMenu({
    selectedPoi,
    pois,
    gridCenterX,
    gridCenterY,
    handleTogglePoiVisibility,
    handleDeletePoi,
    onBind,
    onClose,
    viewPortBounds,
}) {
    if (!selectedPoi) return null;
    const poi = (Array.isArray(pois) ? pois : []).find(p => p.id === selectedPoi.id);
    if (!poi) return null;

    // Viewport clamp — the shipped menu law (the SAME shared helper the
    // sibling indoor menus ride): the origin is pulled back into the host's
    // visible world rect by the menu's OWN width/height so the WHOLE panel
    // (Delete included) renders inside the board; no viewPortBounds → raw
    // gridCenter + 10 anchor verbatim.
    const { x: menuX, y: menuY } = clampMenuToViewport(
        gridCenterX(selectedPoi.gridX) + 10,
        gridCenterY(selectedPoi.gridY) + 10,
        MENU_WIDTH, MENU_HEIGHT, viewPortBounds,
    );
    const hidden = poi.visible === false;

    return (
        <g className="item-context-menu poi-context-menu"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}>
            <g>
                <rect x={menuX} y={menuY} width={MENU_WIDTH} height={MENU_HEIGHT} rx="4" fill="#2a2a2a" stroke="#555" strokeWidth="1" />
                <text
                    x={menuX + 8}
                    y={menuY + 20}
                    fill="#ccc"
                    fontSize="11"
                    className="menu-option"
                    data-testid="indoor-poi-bind"
                    onClick={() => { onBind(poi.id); onClose(); }}
                >
                    Bind…
                </text>
                <text
                    x={menuX + 8}
                    y={menuY + 42}
                    fill="#ccc"
                    fontSize="11"
                    className="menu-option"
                    onClick={() => { handleTogglePoiVisibility(poi.id); onClose(); }}
                >
                    {hidden ? 'Show' : 'Hide'}
                </text>
                <text
                    x={menuX + 8}
                    y={menuY + 64}
                    fill="#ccc"
                    fontSize="11"
                    className="menu-option"
                    onClick={() => {
                        // Delete stages through the shared requestDelete seam
                        // (useIndoorPois arms the descriptor): the named
                        // confirm is the DeleteFromMapModal role=dialog tier,
                        // never a native confirm (backlog 2026-11-01 BA). The
                        // menu closes at the request — the dialog owns the
                        // decision; cancel is fully inert.
                        handleDeletePoi(poi.id);
                        onClose();
                    }}
                >
                    Delete
                </text>
                <text x={menuX + 108} y={menuY + 12} fill="#999" fontSize="10" className="menu-close" onClick={onClose}>✕</text>
            </g>
        </g>
    );
}

export default IndoorPoiContextMenu;
