// @maintained-by-ai 2026-12-16
// SettlementTokenLayer — player + NPC/monster tokens on the settlement board
// (Phase 3, plan §4). Render laws mirror the indoor Players/PlacedItems pair:
//
//   • TOKEN_SCALE discs (60% of the cell — a settlement cell is bigger than a
//     creature), portrait image joined from the campaign roster by NAME (the
//     players[] row carries {id,name,gridX,gridY} and nothing else), initial-
//     letter fallback; cosmetics rings ride the character's runtime bucket
//     (tokenCosmetics.js — per-token hook, hence the subcomponents);
//   • paint order is the stacking contract's: all players (array order), then
//     monsters, then NPCs — buildTokenStackOffsets fans multi-token cells
//     diagonally and the DISC is the hit area, so a 3-4 token stack stays
//     individually grabbable without the indoor rect↔circle hit swap;
//   • hidden placedItems (visible === false) never render for players; the GM
//     sees the dimmed row (the hidden-building law, HIDDEN_MARKER_OPACITY);
//   • the drag preview overrides ONE token's cell mid-drag (the document is
//     untouched until drop — the Phase 2 building-drag idiom).
import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import {
    TOKEN_COSMETICS_KEY,
    getTokenRingClass,
    normalizeTokenCosmetics,
} from '../../config/tokenCosmetics.js';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig.js';
import { SETTLEMENT_CELL_SIZE, TOKEN_SCALE } from '../../config/settlementConfig.js';
import { tokenStackTransform, isStackedToken } from '../../services/maps/tokenStackOffsets.js';

const CELL = SETTLEMENT_CELL_SIZE;
const RADIUS = (CELL * TOKEN_SCALE) / 2;
const DISC_INSET = 2;

const tokenCenter = (row, preview) => {
    const src = preview && preview.id === row.id ? preview : row;
    return { cx: src.gridX * CELL + CELL / 2, cy: src.gridY * CELL + CELL / 2 };
};

const rosterImage = (character, campaignName) => {
    if (!character || !character.imagePath) return null;
    return character.imagePath.startsWith('http')
        ? character.imagePath
        : `campaigns/${campaignName}/${character.imagePath}`;
};

// Player token — its own component because the cosmetics ring reads the
// character's runtime bucket through useRuntimeValue (a hook per token; the
// indoor PlayerToken law). canMenu: the GM opens any token's menu, a visitor
// only their own (ruling 8, the isTokenOwnedHere convention).
function SettlementPlayerToken({
    player, campaignName, characters, isLocalhost, localCharacterName,
    offsets, preview, onPointerDown, onContextMenu,
}) {
    const cosmetics = normalizeTokenCosmetics(
        useRuntimeValue(player.name, TOKEN_COSMETICS_KEY, campaignName),
    );
    const { cx, cy } = tokenCenter(player, preview);
    const stack = tokenStackTransform(offsets, player.id);
    const buried = isStackedToken(offsets, player.id);
    const img = rosterImage(characters.find((c) => c.name === player.name), campaignName);
    const ringClass = getTokenRingClass(cosmetics.ringColor);
    const owned = !isLocalhost && Boolean(localCharacterName) && player.name === localCharacterName;
    const canMenu = isLocalhost || owned;
    const cls = [
        'settlement-token',
        buried ? 'settlement-token-buried' : '',
        preview && preview.id === player.id ? (preview.invalid ? 'drag-invalid' : 'dragging') : '',
    ].filter(Boolean).join(' ');
    return (
        <g
            className={cls}
            data-testid="settlement-token"
            data-token-id={player.id}
            transform={stack}
            onPointerDown={(e) => onPointerDown(e, { kind: 'player', ...player })}
            onContextMenu={(e) => {
                if (!canMenu) return;
                e.preventDefault();
                e.stopPropagation();
                onContextMenu({
                    kind: 'player', id: player.id, name: player.name,
                    gridX: player.gridX, gridY: player.gridY, x: e.clientX, y: e.clientY,
                });
            }}
        >
            <defs>
                <clipPath id={`settlement-token-clip-${player.id}`}>
                    <circle cx={cx} cy={cy} r={RADIUS - DISC_INSET} />
                </clipPath>
            </defs>
            {owned && <circle className="settlement-token-owned" cx={cx} cy={cy} r={RADIUS + 3} />}
            <circle
                className={`settlement-token-disc${ringClass ? ` ${ringClass}` : ''}`}
                cx={cx}
                cy={cy}
                r={RADIUS}
            />
            {img ? (
                <image
                    href={img}
                    x={cx - RADIUS + DISC_INSET}
                    y={cy - RADIUS + DISC_INSET}
                    width={(RADIUS - DISC_INSET) * 2}
                    height={(RADIUS - DISC_INSET) * 2}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#settlement-token-clip-${player.id})`}
                    pointerEvents="none"
                />
            ) : (
                <text className="settlement-token-initial" x={cx} y={cy} pointerEvents="none">
                    {player.name.charAt(0).toUpperCase()}
                </text>
            )}
            {!cosmetics.hideLabel && (
                <text className="settlement-token-name" x={cx} y={cy + RADIUS + 10} pointerEvents="none">
                    {player.name}
                </text>
            )}
        </g>
    );
}

// NPC/monster token — no runtime bucket (cosmetics are character-lane), art
// precedence mirrors PlacedItems.renderCreature: per-token imagePath → the
// name-keyed bestiary cache → emoji/initial (monsters wear ☠, the indoor mark).
function SettlementItemToken({
    item, campaignName, npcImages, isLocalhost, offsets, preview, onPointerDown, onContextMenu,
}) {
    // The hidden-building law: players NEVER see a hidden row at all; the GM
    // sees it dimmed (no label — its name is the secret).
    if (item.visible === false && !isLocalhost) return null;
    const { cx, cy } = tokenCenter(item, preview);
    const stack = tokenStackTransform(offsets, item.id);
    const buried = isStackedToken(offsets, item.id);
    const isMonster = item.type === 'monster';
    const img = item.imagePath
        ? `campaigns/${campaignName}/${item.imagePath}`
        : npcImages[item.name] || null;
    const hidden = item.visible === false;
    const cls = [
        'settlement-token',
        buried ? 'settlement-token-buried' : '',
        preview && preview.id === item.id ? (preview.invalid ? 'drag-invalid' : 'dragging') : '',
    ].filter(Boolean).join(' ');
    return (
        <g
            className={cls}
            data-testid="settlement-token"
            data-token-id={item.id}
            data-token-type={item.type}
            transform={stack}
            opacity={hidden ? HIDDEN_MARKER_OPACITY : undefined}
            onPointerDown={(e) => {
                if (!isLocalhost) return; // placedItems is the GM editor lane
                onPointerDown(e, { kind: 'item', ...item });
            }}
            onContextMenu={(e) => {
                if (!isLocalhost) return;
                e.preventDefault();
                e.stopPropagation();
                onContextMenu({
                    kind: 'item', id: item.id, name: item.name,
                    gridX: item.gridX, gridY: item.gridY, x: e.clientX, y: e.clientY,
                });
            }}
        >
            <defs>
                <clipPath id={`settlement-item-clip-${item.id}`}>
                    <circle cx={cx} cy={cy} r={RADIUS - DISC_INSET} />
                </clipPath>
            </defs>
            <circle
                className={isMonster ? 'settlement-token-disc settlement-token-monster' : 'settlement-token-disc settlement-token-npc'}
                cx={cx}
                cy={cy}
                r={RADIUS}
            />
            {img ? (
                <image
                    href={img}
                    x={cx - RADIUS + DISC_INSET}
                    y={cy - RADIUS + DISC_INSET}
                    width={(RADIUS - DISC_INSET) * 2}
                    height={(RADIUS - DISC_INSET) * 2}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#settlement-item-clip-${item.id})`}
                    pointerEvents="none"
                />
            ) : (
                <text className="settlement-token-initial" x={cx} y={cy} pointerEvents="none">
                    {isMonster ? '☠' : item.name.charAt(0).toUpperCase()}
                </text>
            )}
            {!hidden && (
                <text className="settlement-token-name" x={cx} y={cy + RADIUS + 10} pointerEvents="none">
                    {item.name}
                </text>
            )}
        </g>
    );
}

function SettlementTokenLayer({
    mapData, characters, campaignName, isLocalhost, localCharacterName,
    npcImages, tokenOffsets, tokenPreview, onTokenPointerDown, onTokenContextMenu,
}) {
    const players = mapData.players || [];
    const items = (mapData.placedItems || []).filter((i) => i.type === 'monster' || i.type === 'npc');
    const monsters = items.filter((i) => i.type === 'monster');
    const npcs = items.filter((i) => i.type === 'npc');
    return (
        <g className="settlement-token-layer">
            {players.map((player) => (
                <SettlementPlayerToken
                    key={player.id}
                    player={player}
                    campaignName={campaignName}
                    characters={characters}
                    isLocalhost={isLocalhost}
                    localCharacterName={localCharacterName}
                    offsets={tokenOffsets.players}
                    preview={tokenPreview && tokenPreview.kind === 'player' ? tokenPreview : null}
                    onPointerDown={onTokenPointerDown}
                    onContextMenu={onTokenContextMenu}
                />
            ))}
            {monsters.map((item) => (
                <SettlementItemToken
                    key={item.id}
                    item={item}
                    campaignName={campaignName}
                    npcImages={npcImages}
                    isLocalhost={isLocalhost}
                    offsets={tokenOffsets.items}
                    preview={tokenPreview && tokenPreview.kind === 'item' ? tokenPreview : null}
                    onPointerDown={onTokenPointerDown}
                    onContextMenu={onTokenContextMenu}
                />
            ))}
            {npcs.map((item) => (
                <SettlementItemToken
                    key={item.id}
                    item={item}
                    campaignName={campaignName}
                    npcImages={npcImages}
                    isLocalhost={isLocalhost}
                    offsets={tokenOffsets.items}
                    preview={tokenPreview && tokenPreview.kind === 'item' ? tokenPreview : null}
                    onPointerDown={onTokenPointerDown}
                    onContextMenu={onTokenContextMenu}
                />
            ))}
        </g>
    );
}

export default SettlementTokenLayer;
