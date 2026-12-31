
import { CELL_SIZE, HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';
import { itemSpriteHref } from '../../services/maps/itemSprites';
// Size-aware creature footprints (owner request 2026-12-31): the token's disc
// scales with the creature's D&D size (Tiny 0.5 cells … Gargantuan 4), resolved
// from the bestiary by name — ONE derivation shared with the 3D scene, the chip
// layer and the selection chrome (services/maps/tokenSize.js).
import { TOKEN_DISC_RADIUS, tokenSpanCells, tokenAnchorOffsetPx } from '../../services/maps/tokenSize';
// P1-11: shared-kit prop species ride their family's renderer + sprite in 2D
// (the full species face lives in 3D — see itemSprites.js / map3dScene.js).
import { PROP_SPECIES, isPropSpecies, isSeaItem } from '../../services/maps/propGeometry';
// One label, one source of truth (ItemDetailsDock.jsx uses the same fn):
// renamed/AI-Dressed items title as their plain `name`; unnamed props as
// `type (x,y)` so two same-type markers are distinguishable by a pure DOM
// `[title]` probe — no hover/click discovery (backlog 2026-11-01 AW).
// Parity note: the outdoor prop lane (tree/boulder/bush on parentHex grids)
// had the same gap, so the title rides every marker in both lanes.
import { placedItemLabel } from './hooks/usePlacedItems.js';
import { tokenStackTransform, isStackedToken } from '../../services/maps/tokenStackOffsets.js';
import { isEncounterArmed } from '../../services/maps/encounterDeploy.js';
import './PlacedItems.css';
const RADIUS = 20;
const SPRITE = 36;      // single-cell sprite edge (SVG units)
const WIDE_SPRITE = 72; // two-cell sprite long edge at rotation 0

// Sprite box keeps the art's aspect (72×36 wide, 36×36 cell) and spins about
// the footprint centre; the centre itself follows the CURRENT orientation so
// a rotated two-cell prop stays on its cells (fixes the legacy 90° drift).
function propGeometry(item, opts, gridCenterX, gridCenterY) {
    const rotation = opts.rotatable ? (item.rotation || 0) : 0;
    const vertical = rotation % 180 === 90;
    const cx = gridCenterX(item.gridX) + (opts.wide ? (vertical ? 0 : CELL_SIZE / 2) : 0);
    const cy = gridCenterY(item.gridY) + (opts.wide ? (vertical ? CELL_SIZE / 2 : 0) : 0);
    const bw = opts.wide ? WIDE_SPRITE : SPRITE;
    const bh = SPRITE;
    return {
        cx, cy, bw, bh,
        boxW: vertical ? bh : bw,
        boxH: vertical ? bw : bh,
        transform: rotation ? `rotate(${rotation}, ${cx}, ${cy})` : undefined,
    };
}

// Last-known-position mode (roadmap Item 7) chrome hoists, keeping
// renderCreature under the complexity cap: the ghost lookup (null on the GM
// lane / toggle OFF, where the parent's useLastKnownPositions pass returns
// null) and the stale-marked group classes + honest title. A ghost rides
// .token-ghost (Map.css: dimmed, muted, dashed ring) and never the
// buried-stack fade.
const creatureGhostCell = (ghostCells, item) =>
    (ghostCells ? ghostCells.get(item.id) || null : null);

const creatureGroupChrome = (ghost, item, stack) => ({
    className: `npc-group${stack ? ' token-buried' : ''}${ghost ? ' token-ghost' : ''}`,
    title: ghost
        ? `${placedItemLabel(item)} — last seen here`
        : placedItemLabel(item),
});

// GM-only "armed" badge (encounter-map-bindings ruling 8): a small skull pip
// in the token's top-right corner marks a creature row stamped fromEncounter,
// so the GM sees at a glance what is staged for a map-side Start. Players never
// render it (the isLocalhost gate); pointer-transparent so it never steals a
// token press. The caller passes the token's SIZED top-right corner (the 1-cell
// token's is centre +14/-14 — the disc radius × 0.7, byte-identical); the pip
// disc itself stays a fixed readable size at every token scale. Hoisted to its
// own helper to keep renderCreature under its complexity cap — the board is
// SVG, so this is a circle+glyph (the token's own idiom), not a Font Awesome
// <i>.
function armedBadge(item, isLocalhost, cornerX, cornerY) {
    if (!isLocalhost || !isEncounterArmed(item)) return null;
    return (
        <g className="encounter-armed-badge" transform={`translate(${cornerX}, ${cornerY})`}>
            <circle className="encounter-armed-badge-disc" r="7" />
            <text className="encounter-armed-badge-glyph">☠</text>
        </g>
    );
}

function PlacedItems({
    placedItems,
    isLocalhost,
    fog,
    campaignName,
    gridCenterX,
    gridCenterY,
    setSelectedItem,
    npcImages,
    itemDragging,
    handleItemPointerDown,
    tokenOffsets,
    // Size-aware footprints (owner request 2026-12-31): the campaign bestiary
    // (Map.jsx's monstersLoaded — already loaded for the View Stats lane). The
    // default [] keeps a bestiary-less render on the documented 1-cell default.
    monsters = [],
    // Last-known-position mode (roadmap Item 7): the ghost lookup for this
    // pass, computed by the PARENT (Map.jsx hoisted useLastKnownPositions so
    // the per-client memory survives a 2D↔3D view flip — see Map.jsx). null
    // on the GM lane and while the map-document flag is OFF (byte-identical
    // to the historic fog cull); otherwise a Map of fogged creature-token
    // itemId -> last-seen {gridX, gridY}. The flag itself stays a Map/toolbar
    // concern; this lane is pure rendering.
    ghostCells,
}) {
    const isVisible = (item) => {
        // A secret door is never shown as an icon to players: hidden it is a
        // wall (rendered by GridAndWalls), discovered it is an empty cell. The
        // GM always sees the actual secret-door icon.
        if (item.type === 'secretDoor') return isLocalhost;
        return isLocalhost || (item.visible && !fog?.has(`${item.gridX},${item.gridY}`));
    };

    const itemOpacity = (item) => (isLocalhost ? (item.visible ? 1 : HIDDEN_MARKER_OPACITY) : 1);

    // GM-only explicit-hidden tier (backlog 2026-11-11): a visible:false item
    // dimmed to HIDDEN_MARKER_OPACITY read the same as a fogged-but-visible
    // item sitting under the translucent .fog-cell veil — the GM could not
    // tell "I hid this" from "nobody has seen this". A dashed amber ring now
    // marks the hidden tier on every lane (props, doors, creature tokens);
    // fogged-visible items keep full opacity and never get the ring. The dim
    // value stays the shared HIDDEN_MARKER_OPACITY (3D/hex/POI law intact).
    // The ring is GM-only chrome — LAN clients never render hidden items at
    // all (isVisible above), so nothing new leaks to visitors.
    const isHidden = (item) => isLocalhost && !item.visible;

    const hiddenRing = (cx, cy, w, h, circle) => (circle
        ? <circle cx={cx} cy={cy} r={Math.max(w, h) / 2} className="hidden-item-ring" />
        : <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} className="hidden-item-ring" />);

    const isDragging = (item) => itemDragging?.itemId === item.id;

    const onDown = (item) => (e) => handleItemPointerDown(e, item.id);

    const onContext = (item) => (e) => {
        e.preventDefault();
        e.stopPropagation();
        setSelectedItem({ id: item.id, gridX: item.gridX, gridY: item.gridY });
    };

    const rectHitArea = (item, x, y, w, h) => (
        <rect x={x} y={y} width={w} height={h} fill="transparent"
            className="item-hit-area placed-hit-area placed-items-grab"
            onPointerDown={onDown(item)}
            onContextMenu={onContext(item)} />
    );

    // Data-driven props: the old per-type renderers were identical apart from
    // footprint, rotation support, and the barrel's circular hit area.
    // A placed two-cell prop spans gridX (wide) or gridY (tall); markers spin
    // about the CURRENT orientation's footprint centre, so every angle lands
    // centred on its cells. Sprite art (Blender top-down PNG) replaces the
    // legacy inline SVG symbol whenever it exists — same footprint either way.
    const renderProp = (item, opts) => {
        if (!isVisible(item)) return null;
        const g = propGeometry(item, opts, gridCenterX, gridCenterY);
        const { cx, cy, bw, bh, boxW, boxH, transform } = g;
        const art = itemSpriteHref(item.type);
        // Drag highlight geometry per legacy contract: barrel circle (r+4),
        // firepit circle r=18 over a rect hit area, everything else rect.
        const hlCircle = opts.circle || opts.circleHl;
        const hlR = opts.circle ? RADIUS + 4 : SPRITE / 2;
        const visual = art ? (
            <image
                href={art}
                x={cx - bw / 2}
                y={cy - bh / 2}
                width={bw}
                height={bh}
                opacity={itemOpacity(item)}
                transform={transform}
            />
        ) : (
            // Ghost lane (bug-unregistered-placeditem-type-invisible-ghost):
            // every DISPATCHED type has Blender art, so reaching this branch
            // means the row's type is unknown to the app (legacy or AI-invented)
            // and no `#${item.type}` symbol exists — the old per-type `<use>`
            // resolved to nothing and the row vanished. Render the shared
            // "?" placeholder instead so the marker stays selectable.
            <use
                href="#generic-prop"
                x={cx - bw / 2}
                y={cy - bh / 2}
                opacity={itemOpacity(item)}
                transform={transform}
            />
        );
        const dragChrome = (
            <>
                {opts.circle ? (
                    <circle cx={cx} cy={cy} r={RADIUS} fill="transparent" className="item-hit-area placed-hit-area placed-items-grab"
                        onPointerDown={onDown(item)}
                        onContextMenu={onContext(item)} />
                ) : rectHitArea(item, cx - boxW / 2, cy - boxH / 2, boxW, boxH)}
                {isDragging(item) && (hlCircle ? (
                    <circle cx={cx} cy={cy} r={hlR} fill="none" className="reposition-highlight" />
                ) : (
                    <rect x={cx - boxW / 2} y={cy - boxH / 2} width={boxW} height={boxH} fill="none" className="reposition-highlight" />
                ))}
            </>
        );
        return (
            <g key={item.id} className="placed-item" title={placedItemLabel(item)}>
                {/* Contact shadow — the grounding law's indoor twin (the POI
                    layer's radial pool): a feathered dark halo behind the
                    sprite so the prop sits ON the floor material instead of
                    floating over it (audit item 15: furniture floated). */}
                <ellipse
                    cx={g.cx}
                    cy={g.cy}
                    rx={Math.max(g.bw, g.bh) * 0.58}
                    ry={Math.max(g.bw, g.bh) * 0.46}
                    fill="url(#item-contact-shadow)"
                    opacity={itemOpacity(item)}
                    pointerEvents="none"
                />
                {visual}
                {isHidden(item) && hiddenRing(g.cx, g.cy, g.boxW + 8, g.boxH + 8, opts.circle || opts.circleHl)}
                {isLocalhost && dragChrome}
            </g>
        );
    };

    const propRenderers = {
        altar: { wide: true, rotatable: true },
        arrowSlitWall: { rotatable: true },
        barrel: { circle: true },
        bed: { wide: true, rotatable: true },
        bookshelf: { wide: true, rotatable: true },
        boulder: {},
        bush: {},
        chair: { rotatable: true },
        chest: {},
        crate: {},
        firepit: { circleHl: true },
        fountain: {},
        pillar: {},
        secretDoor: { rotatable: true },
        skeleton: { rotatable: true },
        stairs: { rotatable: true },
        statue: {},
        table: { wide: true, rotatable: true },
        torch: { rotatable: true },
        trap: {},
        tree: {},
        web: {},
    };

    const renderDoor = (item) => {
        const cx = gridCenterX(item.gridX);
        const cy = gridCenterY(item.gridY);
        if (!isVisible(item)) return null;
        const isOpen = !!item.open;
        const art = itemSpriteHref('door');
        const transform = item.rotation ? `rotate(${item.rotation}, ${cx}, ${cy})` : undefined;
        return (
            <g key={item.id} className="placed-item" title={placedItemLabel(item)}>
                {!isOpen ? (
                    art ? (
                        <image href={art} x={cx - 18} y={cy - 18} width={SPRITE} height={SPRITE}
                            opacity={itemOpacity(item)} transform={transform} />
                    ) : (
                        <use href="#door" x={cx - 18} y={cy - 18} opacity={itemOpacity(item)} transform={transform} />
                    )
                ) : (
                    <>
                        {(!item.rotation || item.rotation === 0) ? (
                            <>
                                <rect x={cx - 18} y={cy - 18} width={36} height={5} fill="#8B5A2B" opacity="0.5" rx="1" />
                                <rect x={cx - 18} y={cy + 13} width={36} height={5} fill="#8B5A2B" opacity="0.5" rx="1" />
                            </>
                        ) : (
                            <>
                                <rect x={cx - 18} y={cy - 18} width={5} height={36} fill="#8B5A2B" opacity="0.5" rx="1" />
                                <rect x={cx + 13} y={cy - 18} width={5} height={36} fill="#8B5A2B" opacity="0.5" rx="1" />
                            </>
                        )}
                    </>
                )}
                {isHidden(item) && hiddenRing(cx, cy, 44, 44)}
                {isLocalhost && (
                    <>
                        {rectHitArea(item, cx - 18, cy - 18, 36, 36)}
                        {isDragging(item) && (
                            <rect x={cx - 18} y={cy - 18} width={36} height={36} fill="none" className="reposition-highlight" />
                        )}
                    </>
                )}
            </g>
        );
    };

    // Creature-token marker — ONE visual for both creature types so AI-Dress
    // monster tokens ride the exact machinery NPC tokens proved (title label,
    // fog dim, image slot, drag + right-click hit areas). Monsters read
    // distinct: purple ring (.monster-circle) + skull glyph instead of the
    // name initial.
    //
    // Last-known-position ghost (roadmap Item 7, player lane only): when the
    // toggle is ON and this creature sits in a FOGGED (never-revealed) cell,
    // `ghostCells` carries the last cell THIS client saw it on, and the exact
    // same marker paints there — dimmed/muted via .token-ghost (Map.css), the
    // title honest about its age. A live fogged token with no memory paints
    // nothing (unchanged cull), the GM lane has ghostCells === null, and the
    // token snaps to truth the moment its current cell leaves the fog set
    // (re-reveal or re-entry). The ghost is inert: no drag chrome exists off
    // localhost anyway, stacking fan and live status chips are deliberately
    // NOT cloned onto stale ground (the hoisted TokenStatusLayer derives rows
    // only for tokens whose TRUE cell is visible — a ghost leaks none).
    // Resolution/chrome bytes hoisted (creatureGhostCell / creatureGroupChrome)
    // to keep this renderer under the complexity cap.
    const renderCreature = (item, isMonster) => {
        const ghost = creatureGhostCell(ghostCells, item);
        if (!isVisible(item) && !ghost) return null;
        const cell = ghost || item;
        // Size-aware footprint (owner request 2026-12-31): the disc scales with
        // the creature's D&D size (Tiny 0.5 … Gargantuan 4 cells per edge, the
        // tokenSize ladder). The footprint box anchors AT the token's cell
        // extending right/down (the wide-prop idiom), so the centre rides the
        // anchor offset — span 1 keeps the historic cell-centre geometry
        // byte-identical (r 20, image 36, name at cy+16, badge +14/-14).
        const span = tokenSpanCells(item, monsters);
        const r = TOKEN_DISC_RADIUS * span;
        const artEdge = SPRITE * span;
        const cx = gridCenterX(cell.gridX) + tokenAnchorOffsetPx(span);
        const cy = gridCenterY(cell.gridY) + tokenAnchorOffsetPx(span);
        const npcOpacity = itemOpacity(item);
        // Art precedence (deferred plan D): a per-token explicit upload wins —
        // the GM chose THAT art for THIS token — then the name-keyed portrait
        // cache, then the emoji/initial fallback. Uploads store a campaign-
        // relative `imagePath` (POST /token-image lane); map JSON never
        // ferries inline bytes through the 1 s autosave.
        const npcImage = item.imagePath
            ? `campaigns/${campaignName}/${item.imagePath}`
            : npcImages[item.name];
        const npcMark = item.emoji || (isMonster ? '☠' : item.name.charAt(0).toUpperCase());
        // Same-cell stacking offset (GA 2026-11-10): undefined for single
        // tokens and stack tops (byte-unchanged), a translate for buried ones.
        // Ghosts skip the fan — the offset belongs to the real (hidden) cell.
        const stack = ghost ? null : tokenStackTransform(tokenOffsets, item.id);
        const stacked = isStackedToken(tokenOffsets, item.id);
        const chrome = creatureGroupChrome(ghost, item, stack);
        // The name label is chrome, not avatar: it rides the disc's lower edge
        // (1-cell → cy+16, unchanged); a Tiny disc's label falls just below the
        // disc so it never buries the art. The font stays the CSS 14px.
        const nameY = cy + Math.max(r * 0.8, TOKEN_DISC_RADIUS * 0.8);

        return (
            <g key={item.id}
                className={chrome.className}
                title={chrome.title}
                transform={stack}>
                <defs>
                    <clipPath id={`npc-clip-${item.id}`}>
                        <circle cx={cx} cy={cy} r={r} />
                    </clipPath>
                </defs>
                <circle cx={cx} cy={cy} r={r} className={isMonster ? 'npc-circle monster-circle' : 'npc-circle'} style={{ opacity: npcOpacity }} />
                {npcImage ? (
                    <image
                        xlinkHref={npcImage}
                        x={cx - artEdge / 2}
                        y={cy - artEdge / 2}
                        width={artEdge}
                        height={artEdge}
                        preserveAspectRatio="xMidYMid slice"
                        clipPath={`url(#npc-clip-${item.id})`}
                        className="creature-image"
                        style={{ opacity: npcOpacity }}
                    />
                ) : (
                    <text
                        x={cx}
                        y={cy}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#fff"
                        fontSize={TOKEN_DISC_RADIUS * 0.8 * span}
                        fontWeight="bold"
                        className="npc-initial"
                        style={{ opacity: npcOpacity }}
                    >
                        {npcMark}
                    </text>
                )}
                <text
                    x={cx}
                    y={nameY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="18"
                    fontWeight="bold"
                    className="npc-name"
                    style={{ opacity: npcOpacity }}
                >
                    {item.name}
                </text>
                {/* GM-only armed pip (ruling 8) — painted over the token art so
                    the staged-encounter mark reads on every face. */}
                {armedBadge(item, isLocalhost, cx + r * 0.7, cy - r * 0.7)}
                {/* Status chips (live tokens only, ghosts excluded) paint in
                    the hoisted TokenStatusLayer above every token disc —
                    RG 2026-11-19 occlusion fix; this lane keeps no chip DOM. */}
                {isHidden(item) && hiddenRing(cx, cy, (r + 4) * 2, (r + 4) * 2, true)}
                {isLocalhost && (
                    <>
                        {/* Stacked-cell tokens (top AND buried) swap the
                            cell-sized grab rect for a circle matching the
                            token art itself (the barrel circle-hit precedent):
                            a shifted/oversized transparent rect would invisibly
                            steal presses from pixels where another token is
                            what the user sees. Circle hit = painted hit, so
                            paint order alone decides the grab — the visually
                            topmost token under the pointer always wins. */}
                        {stacked ? (
                            <circle cx={cx} cy={cy} r={r} fill="transparent"
                                className="placed-hit-area placed-items-grab"
                                onPointerDown={onDown(item)}
                                onContextMenu={onContext(item)} />
                        ) : (
                            <rect
                                x={cx - r}
                                y={cy - r}
                                width={r * 2}
                                height={r * 2}
                                fill="transparent"
                                className="placed-hit-area placed-items-grab"
                                onPointerDown={onDown(item)}
                                onContextMenu={onContext(item)}
                            />
                        )}
                        {isDragging(item) && (
                            <circle cx={cx} cy={cy} r={r + 4} fill="none" className="reposition-highlight" />
                        )}
                    </>
                )}
            </g>
        );
    };

    const renderItems = (type, renderFn) => placedItems.filter(i => i.type === type).map(renderFn).filter(Boolean)

    // Ghost lane (bug-unregistered-placeditem-type-invisible-ghost): the map
    // API and AI-Dress `add item` ops accept any non-empty `type`, but the
    // dispatch below is a fixed whitelist — unknown rows used to render zero
    // DOM (no sprite, no hit area) and were unselectable/undeletable ghosts.
    // One final pass renders them via renderProp's `#generic-prop` placeholder
    // (single-cell, non-rotatable) so every persisted row stays touchable.
    const dispatchedTypes = new Set([
        ...Object.keys(propRenderers), 'door', 'npc', 'monster',
    ]);
    // P1-11: species are dispatched through their family lanes below — the
    // ghost pass must skip them or they would render twice.
    const ghosts = placedItems.filter(i => !dispatchedTypes.has(i.type) && !isPropSpecies(i.type));

    return (
        <>
            {/* Contact-shadow pool for every placed prop (renderProp) — one
                shared gradient, the indoor twin of POILayer's poi-contact-shadow. */}
            <defs>
                <radialGradient id="item-contact-shadow">
                    <stop offset="0%" stopColor="rgba(0,0,0,0.34)" />
                    <stop offset="65%" stopColor="rgba(0,0,0,0.15)" />
                    <stop offset="100%" stopColor="rgba(0,0,0,0)" />
                </radialGradient>
            </defs>
            {renderItems('altar', i => renderProp(i, propRenderers.altar))}
            {renderItems('arrowSlitWall', i => renderProp(i, propRenderers.arrowSlitWall))}
            {renderItems('barrel', i => renderProp(i, propRenderers.barrel))}
            {renderItems('bed', i => renderProp(i, propRenderers.bed))}
            {renderItems('bookshelf', i => renderProp(i, propRenderers.bookshelf))}
            {renderItems('boulder', i => renderProp(i, propRenderers.boulder))}
            {renderItems('bush', i => renderProp(i, propRenderers.bush))}
            {renderItems('chair', i => renderProp(i, propRenderers.chair))}
            {renderItems('chest', i => renderProp(i, propRenderers.chest))}
            {renderItems('crate', i => renderProp(i, propRenderers.crate))}
            {renderItems('door', renderDoor)}
            {renderItems('firepit', i => renderProp(i, propRenderers.firepit))}
            {renderItems('fountain', i => renderProp(i, propRenderers.fountain))}
            {renderItems('monster', i => renderCreature(i, true))}
            {renderItems('npc', i => renderCreature(i, false))}
            {renderItems('pillar', i => renderProp(i, propRenderers.pillar))}
            {renderItems('secretDoor', i => renderProp(i, propRenderers.secretDoor))}
            {renderItems('skeleton', i => renderProp(i, propRenderers.skeleton))}
            {renderItems('stairs', i => renderProp(i, propRenderers.stairs))}
            {renderItems('statue', i => renderProp(i, propRenderers.statue))}
            {renderItems('table', i => renderProp(i, propRenderers.table))}
            {renderItems('torch', i => renderProp(i, propRenderers.torch))}
            {renderItems('trap', i => renderProp(i, propRenderers.trap))}
            {renderItems('tree', i => renderProp(i, propRenderers.tree))}
            {renderItems('web', i => renderProp(i, propRenderers.web))}
            {/* P1-11: species family lanes — spruce/pine/oak/maple/willow ride
                the tree renderer (tree.png sprite), boulderA/boulderB the
                boulder renderer. renderProp's itemSpriteHref resolves the
                family art from the shared registry. */}
            {placedItems.filter(i => PROP_SPECIES[i.type]?.family === 'tree')
                .map(i => renderProp(i, propRenderers.tree))}
            {placedItems.filter(i => PROP_SPECIES[i.type]?.family === 'boulder')
                .map(i => renderProp(i, propRenderers.boulder))}
            {/* Underwater-encounters Phase 1: sea-item species (kelp/coral/
                seaStack/wreck/debris) carry their OWN sprite (family === own
                id) — they are neither tree/boulder family nor indoor props, so
                they get their own lane; renderProp's itemSpriteHref resolves
                the per-type art from PROP_SPECIES.family. */}
            {placedItems.filter(i => isSeaItem(i.type))
                .map(i => renderProp(i, {}))}
            {ghosts.map(i => renderProp(i, {})).filter(Boolean)}
        </>
    );
}

export default PlacedItems;
