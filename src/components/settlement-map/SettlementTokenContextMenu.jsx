// @maintained-by-ai 2026-12-16
// SettlementTokenContextMenu — the token right-click menu (Phase 3, plan §4).
// The indoor PlayerContextMenu's structure and keyboard kit (useMenuRoving +
// Escape dismiss), slung for the settlement's two token kinds:
//
//   • player token — GM: "Remove from Map" (the players[] lane, through the
//     loader's updatePlayers seam) + the Phase-6 altitude author rows (display
//     + the two 5-ft steps — the indoor PlayerContextMenu's pattern, improve
//     2027-01-01 "fix both now": the press writes altitudeFt through
//     onAltitudeStep → services/maps/altitudeCommit.js → the loader's
//     updatePlayers map-doc lane); cosmetics block for the GM or a visitor
//     on their OWN token only (ruling 8; the same TokenCosmeticsControls the
//     indoor menu exports — one palette, one write lane, two boards);
//   • NPC/monster token — GM only (placedItems is the editor lane): Rename
//     (the MonsterNameAutocomplete popover opens in the board owner) + Remove.
//
// The menu renders in SVG space at the token's cell (gridCenter + 10 — the
// indoor placement law), viewport-clamped by the shared menuViewportClamp
// helper so the WHOLE panel stays inside the board's visible viewBox; the
// RENAME row hands the owner the pointer's DOM coords for the fixed-position
// autocomplete popover.
import { useEffect, useRef } from 'react';
import MenuOption from '../common/MenuOption.jsx';
import { useMenuRoving } from '../../hooks/ui/useMenuRoving.js';
import { TokenCosmeticsControls } from '../map/PlayerContextMenu.jsx';
import { isTokenOwnedHere } from '../../services/maps/tokenOwnership.js';
import { clampMenuToViewport } from '../../services/maps/menuViewportClamp.js';
import { GROUND_ALTITUDE_FT, getAltitudeFt } from '../../services/maps/tokenAltitude.js';
import { SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';

const MENU_WIDTH = 120;

// Menu geometry model (the indoor menuModelFor twin, one author row shorter):
// the author row keeps its historical +24 y; the cosmetics block hangs off
// the CLAMPED menuY as an offset (cosmeticsTopOffset) — beneath the author
// row (GM) or at the top (visitor-only cosmetics) — so the swatch row rides
// the panel when the clamp pulls the origin back in. Phase 6 flight: the
// player author block grew the altitude display row + the two 5-ft step rows
// (+46/+62/+80 — the indoor idiom minus the Light row), so the cosmetics
// block and the panel height move down with it (one pure model, no scattered
// magic numbers).
function menuModelFor({ token, campaignName, isLocalhost, localCharacterName }) {
    const isPlayer = token.kind === 'player';
    const canAuthor = isLocalhost;
    const canCosmetics = isPlayer && Boolean(token.name) && Boolean(campaignName)
        && (isLocalhost || isTokenOwnedHere({ isLocalhost, localCharacterName, playerName: token.name }));
    const open = Boolean(token) && (canAuthor || canCosmetics);
    return {
        canAuthor,
        canCosmetics,
        open,
        menuHeight: isPlayer
            ? (canAuthor ? (canCosmetics ? 142 : 96) : (canCosmetics ? 62 : 0))
            : 70,
        cosmeticsTopOffset: canAuthor && isPlayer ? 106 : 26,
    };
}

function SettlementTokenContextMenu({
    selectedToken, players, campaignName, isLocalhost = true, localCharacterName,
    onRemovePlayer, onRemoveItem, onRenameItem, onAltitudeStep, setSelectedToken, viewPortBounds,
}) {
    const menuRef = useRef(null);
    const token = selectedToken;
    const rawMenuX = token ? token.gridX * SETTLEMENT_CELL_SIZE + SETTLEMENT_CELL_SIZE / 2 + 10 : 0;
    const rawMenuY = token ? token.gridY * SETTLEMENT_CELL_SIZE + SETTLEMENT_CELL_SIZE / 2 + 10 : 0;
    const { canAuthor, canCosmetics, open, menuHeight, cosmeticsTopOffset } = menuModelFor({
        token, campaignName, isLocalhost, localCharacterName,
    });
    // Phase 6 parity (the indoor menu's live-row re-read): the altitude rows
    // must name the CURRENT stored altitude, so a player token re-reads the
    // live players[] doc by id — the snapshot is the open-time face, and every
    // press relabels the display row in place while the menu stays open. No
    // players prop (a bare test rig) falls back to the snapshot row.
    const livePlayer = token && token.kind === 'player'
        ? ((players || []).find((p) => p.id === token.id) || token)
        : null;
    // ONE altitude read feeds the display row AND the − row's ground-band
    // predicate (the indoor parity law): getAltitudeFt reads absent/junk as
    // the ground band (0), so altitude 0 and absent disable IDENTICALLY.
    const altitudeFt = livePlayer ? getAltitudeFt(livePlayer) : GROUND_ALTITUDE_FT;
    const atGroundBand = altitudeFt <= GROUND_ALTITUDE_FT;
    // Viewport clamp — the shipped menu law (the SAME shared helper the indoor
    // menus ride): the origin is pulled back into the host's visible world
    // rect (the viewBox SettlementMap.jsx computes) by the menu's OWN
    // width/height; no viewPortBounds → raw anchor verbatim.
    const { x: menuX, y: menuY } = clampMenuToViewport(
        rawMenuX, rawMenuY, MENU_WIDTH, menuHeight, viewPortBounds);
    const cosmeticsTop = menuY + cosmeticsTopOffset;
    const handleMenuKeyDown = useMenuRoving(
        menuRef,
        open ? `${token.id}:${menuX}:${menuY}` : null,
        open,
    );

    // Escape = dismiss-zero-write (the modal-family law, both menus).
    useEffect(() => {
        if (!open) return undefined;
        const handleKeyDown = (e) => {
            if (e.key !== 'Escape') return;
            setSelectedToken(null);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [open, setSelectedToken]);

    if (!open) return null;

    return (
        <g
            className="item-context-menu"
            role="menu"
            ref={menuRef}
            data-testid="settlement-token-context-menu"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleMenuKeyDown}
        >
            <g>
                <rect x={menuX} y={menuY} width={MENU_WIDTH} height={menuHeight} rx="4" fill="#2a2a2a" stroke="#555" strokeWidth="1" />
                {token.kind === 'player' ? (
                    <>
                        {canAuthor && (
                            <>
                                <MenuOption
                                    x={menuX + 8}
                                    y={menuY + 24}
                                    fill="#ccc"
                                    onActivate={() => {
                                        onRemovePlayer(token.id);
                                        setSelectedToken(null);
                                    }}
                                >
                                    Remove from Map
                                </MenuOption>
                                {/* Phase 6 flight (owner ruling 2027-01-01 "fix
                                    both now"): the altitude author rows — the
                                    indoor PlayerContextMenu's pattern on the
                                    settlement board. A display row naming the
                                    CURRENT stored altitude (the Light-row
                                    idiom), then the two 5-ft step rows
                                    (stepAltitude is the ONE stepper math,
                                    floored at the ground band). Authoring rows
                                    are GM-only by the canAuthor law; the press
                                    writes the players[] row through
                                    onAltitudeStep (the loader's updatePlayers
                                    seam → the sanctioned map-doc write lane,
                                    decision in services/maps/altitudeCommit.js)
                                    and the menu stays open so the display row
                                    relabels in place. */}
                                <text x={menuX + 8} y={menuY + 46} fill="#999" fontSize="10">
                                    {`Altitude: ${altitudeFt} ft`}
                                </text>
                                <MenuOption
                                    x={menuX + 8}
                                    y={menuY + 62}
                                    fill="#ccc"
                                    testId="menu-altitude-up"
                                    onActivate={() => onAltitudeStep(livePlayer, 1)}
                                >
                                    Altitude +5 ft
                                </MenuOption>
                                {atGroundBand ? (
                                    /* Ground band: the − row REFUSES the dead
                                       press — the indoor menu's inert disabled
                                       face mirrored verbatim (2027-01-01
                                       ground-band parity law): INERT (no
                                       activation handler: click and Enter/Space
                                       write nothing — the keys are consumed,
                                       never leaked), DIMMED (fill #666 vs the
                                       active #ccc; the not-allowed cursor rides
                                       SettlementMap.css's settlement-scoped
                                       .menu-option-disabled twin — the
                                       settlement board lives OUTSIDE the
                                       indoor .map CSS scope), and announced
                                       aria-disabled. tabIndex -1 keeps Tab off
                                       the dead row while the roving walk can
                                       still land on it — and arrow PAST it (a
                                       non-focusable menuitem would strand the
                                       walk). No stored zero can be created
                                       from this door. */
                                    <g
                                        role="menuitem"
                                        aria-disabled="true"
                                        tabIndex={-1}
                                        className="menu-option-item menu-option-disabled"
                                        data-testid="menu-altitude-down"
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                e.stopPropagation();
                                            }
                                        }}
                                    >
                                        <text x={menuX + 8} y={menuY + 80} fill="#666" fontSize="11">
                                            Altitude −5 ft
                                        </text>
                                    </g>
                                ) : (
                                    <MenuOption
                                        x={menuX + 8}
                                        y={menuY + 80}
                                        fill="#ccc"
                                        testId="menu-altitude-down"
                                        onActivate={() => onAltitudeStep(livePlayer, -1)}
                                    >
                                        Altitude −5 ft
                                    </MenuOption>
                                )}
                            </>
                        )}
                        {canCosmetics && (
                            <TokenCosmeticsControls
                                playerName={token.name}
                                campaignName={campaignName}
                                menuX={menuX}
                                cosmeticsTop={cosmeticsTop}
                            />
                        )}
                    </>
                ) : (
                    <>
                        <MenuOption
                            x={menuX + 8}
                            y={menuY + 24}
                            fill="#ccc"
                            onActivate={() => onRenameItem(token)}
                        >
                            Rename
                        </MenuOption>
                        <MenuOption
                            x={menuX + 8}
                            y={menuY + 46}
                            fill="#ccc"
                            onActivate={() => {
                                onRemoveItem(token.id);
                                setSelectedToken(null);
                            }}
                        >
                            Remove from Map
                        </MenuOption>
                    </>
                )}
                <MenuOption
                    x={menuX + 108}
                    y={menuY + 12}
                    fill="#999"
                    fontSize="10"
                    className="menu-close"
                    onActivate={() => setSelectedToken(null)}
                >
                    ✕
                </MenuOption>
            </g>
        </g>
    );
}

export default SettlementTokenContextMenu;
