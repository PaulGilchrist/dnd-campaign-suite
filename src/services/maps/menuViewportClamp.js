// Viewport clamp — the shipped SVG context-menu placement law, extracted from
// the PartyMarkerLayer.jsx idiom (which mirrors the original POIContextMenu /
// ItemContextMenu / PlacedEncounterContextMenu inlines): a menu anchored near
// a board edge is pulled back in by ITS OWN width/height so the ENTIRE box
// renders inside the visible viewBox. The host's `viewPortBounds` is the
// visible world rect (the svg's viewBox, derived from pan/zoom); absent
// bounds keep the raw anchor verbatim.
//
// Family: PlayerContextMenu, IndoorPoiContextMenu (Map.jsx host) and
// SettlementTokenContextMenu (SettlementMap.jsx host) consume this ONE
// helper; the landed precedents (PartyMarkerLayer, POIContextMenu,
// ItemContextMenu, PlacedEncounterContextMenu) keep their own inlined copies
// of the same math — read-only, not migrated in this lane. The hosts derive
// the rect itself through `visibleWorldRect` below.
export function clampMenuToViewport(x, y, width, height, viewPortBounds) {
    if (!viewPortBounds) return { x, y };
    return {
        x: Math.max(viewPortBounds.left + 4, Math.min(x, viewPortBounds.right - width - 4)),
        y: Math.max(viewPortBounds.top + 4, Math.min(y, viewPortBounds.bottom - height - 4)),
    };
}

// Host-side counterpart: derive the visible world rect (the svg's viewBox —
// the square .grid-svg / .settlement-map-svg map it 1:1 onto the on-screen
// board) from the pan/zoom camera + the square board size. The board hosts
// (Map.jsx, SettlementMap.jsx) feed this to their menus as `viewPortBounds`;
// same value/law as HexMap's inline viewPortBounds useMemo (read-only
// precedent — the hex board keeps its own copy).
export function visibleWorldRect(panX, panY, zoom, boardSize) {
    return {
        left: panX,
        top: panY,
        right: panX + boardSize / zoom,
        bottom: panY + boardSize / zoom,
    };
}