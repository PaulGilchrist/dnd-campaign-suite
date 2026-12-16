// @maintained-by-ai 2026-12-16
// SettlementTokenContextMenu — the token right-click menu (Phase 3, plan §4).
// The indoor PlayerContextMenu's structure and keyboard kit (useMenuRoving +
// Escape dismiss), slung for the settlement's two token kinds:
//
//   • player token — GM: "Remove from Map" (the players[] lane, through the
//     loader's updatePlayers seam); cosmetics block for the GM or a visitor
//     on their OWN token only (ruling 8; the same TokenCosmeticsControls the
//     indoor menu exports — one palette, one write lane, two boards);
//   • NPC/monster token — GM only (placedItems is the editor lane): Rename
//     (the MonsterNameAutocomplete popover opens in the board owner) + Remove.
//
// The menu renders in SVG space at the token's cell (gridCenter + 10 — the
// indoor placement law); the RENAME row hands the owner the pointer's DOM
// coords for the fixed-position autocomplete popover.
import { useEffect, useRef } from 'react';
import MenuOption from '../common/MenuOption.jsx';
import { useMenuRoving } from '../../hooks/ui/useMenuRoving.js';
import { TokenCosmeticsControls } from '../map/PlayerContextMenu.jsx';
import { isTokenOwnedHere } from '../../services/maps/tokenOwnership.js';
import { SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';

const MENU_WIDTH = 120;

// Menu geometry model (the indoor menuModelFor twin, one author row shorter):
// the author row keeps its historical +24 y; the cosmetics block starts
// beneath it (GM) or at the top (visitor-only cosmetics).
function menuModelFor({ token, campaignName, isLocalhost, localCharacterName, menuY }) {
    const isPlayer = token.kind === 'player';
    const canAuthor = isLocalhost;
    const canCosmetics = isPlayer && Boolean(token.name) && Boolean(campaignName)
        && (isLocalhost || isTokenOwnedHere({ isLocalhost, localCharacterName, playerName: token.name }));
    const open = Boolean(token) && (canAuthor || canCosmetics);
    const cosmeticsTop = menuY + (canAuthor && isPlayer ? 50 : 26);
    const menuHeight = isPlayer
        ? (canAuthor ? (canCosmetics ? 86 : 40) : (canCosmetics ? 62 : 0))
        : 70;
    return { canAuthor, canCosmetics, open, menuHeight, cosmeticsTop };
}

function SettlementTokenContextMenu({
    selectedToken, campaignName, isLocalhost = true, localCharacterName,
    onRemovePlayer, onRemoveItem, onRenameItem, setSelectedToken,
}) {
    const menuRef = useRef(null);
    const token = selectedToken;
    const menuX = token ? token.gridX * SETTLEMENT_CELL_SIZE + SETTLEMENT_CELL_SIZE / 2 + 10 : 0;
    const menuY = token ? token.gridY * SETTLEMENT_CELL_SIZE + SETTLEMENT_CELL_SIZE / 2 + 10 : 0;
    const { canAuthor, canCosmetics, open, menuHeight, cosmeticsTop } = menuModelFor({
        token, campaignName, isLocalhost, localCharacterName, menuY,
    });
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
