import { useEffect, useRef } from 'react';
import { HEX_SIZE } from '../../config/outdoorConfig';
import { hexToPixel } from '../../services/maps/hexMapUtils';
import { useMenuRoving } from '../../hooks/ui/useMenuRoving.js';
import MenuOption from '../common/MenuOption.jsx';

// The placed-encounter marker menu (encounter-map-bindings Phase 1) — the
// POIContextMenu tier restated for the four placement rows: the shared
// MenuOption + useMenuRoving keyboard contract, the viewport clamp, and the
// Escape-rides-onclose law all carry over byte-for-byte in spirit. GM-only
// by construction: HexMap gates the open handler on isLocalhost (placement
// is a GM act; the menu never arms for a LAN visitor, revealed marker or
// not). Rows: Start Encounter (confirm tier), Repeat toggle, Reveal/Hide
// toggle (the POI visibility law), Delete (confirm tier — the saved
// encounter survives; map-side acts never destroy campaign assets).
const MENU_WIDTH = 168;
const FIRST_ROW_OFFSET = 20;
const ROW_PITCH = 22;
const ROW_COUNT = 4;
const MENU_HEIGHT = FIRST_ROW_OFFSET + ROW_COUNT * ROW_PITCH + 6;

function PlacedEncounterContextMenu({ entry, viewPortBounds, onStart, onToggleRepeat, onToggleVisible, onDelete, onClose }) {
    const menuRef = useRef(null);

    let menuX = 0;
    let menuY = 0;
    if (entry) {
        const center = hexToPixel(entry.col, entry.row, HEX_SIZE);
        menuX = center.x + 10;
        menuY = center.y + 10;
        // Viewport clamp (the POI menu's shipped law): a marker low/right on
        // the board must not anchor the menu past the visible viewBox.
        if (viewPortBounds) {
            menuX = Math.max(viewPortBounds.left + 4, Math.min(menuX, viewPortBounds.right - MENU_WIDTH - 4));
            menuY = Math.max(viewPortBounds.top + 4, Math.min(menuY, viewPortBounds.bottom - MENU_HEIGHT - 4));
        }
    }
    const handleMenuKeyDown = useMenuRoving(
        menuRef,
        entry ? `${entry.id}:${menuX}:${menuY}` : null,
        !!entry
    );

    // Escape rides the SAME onClose seam as the ✕/backdrop click (the
    // modal-family law): dismiss routes to the plain close handler and
    // NEVER activates the focused option — zero handler fires, zero writes.
    useEffect(() => {
        if (!entry) return undefined;
        const handleKeyDown = (e) => {
            if (e.key !== 'Escape') return;
            onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [entry, onClose]);

    if (!entry) return null;

    const hidden = entry.visible !== true;
    const rows = [
        { id: 'start', label: 'Start Encounter', onActivate: onStart },
        { id: 'repeat', label: `Repeat: ${entry.repeat === true ? 'on' : 'off'}`, onActivate: onToggleRepeat },
        { id: 'visibility', label: hidden ? 'Reveal' : 'Hide', onActivate: onToggleVisible },
        { id: 'delete', label: 'Delete', onActivate: onDelete },
    ];

    return (
        <g className="item-context-menu placed-encounter-menu" role="menu" ref={menuRef}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleMenuKeyDown}>
            <g>
                <rect x={menuX} y={menuY} width={MENU_WIDTH} height={MENU_HEIGHT} rx="4" fill="#2a2a2a" stroke="#555" strokeWidth="1" />
                {rows.map((row, i) => (
                    <MenuOption
                        key={row.id}
                        x={menuX + 8}
                        y={menuY + FIRST_ROW_OFFSET + i * ROW_PITCH}
                        fill="#ccc"
                        onActivate={row.onActivate}
                    >
                        {row.label}
                    </MenuOption>
                ))}
                <MenuOption x={menuX + MENU_WIDTH - 12} y={menuY + 12} fill="#999" fontSize="10" className="menu-close" onActivate={onClose}>✕</MenuOption>
            </g>
        </g>
    );
}

export default PlacedEncounterContextMenu;
