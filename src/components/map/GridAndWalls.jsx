
import { CELL_SIZE } from '../../config/mapConfig';
import { floorPatternId } from '../../config/floorStyles.js';
import { knownWallStyle } from '../../config/wallStyles.js';
import { isWallRow } from '../../services/maps/effectiveWalls.js';
import { buildCavernContourD } from '../../services/maps/cavernContours.js';

const GridAndWalls = ({ gridSize, walls, isLocalhost, fog, bgFill, floorStyle, wallStyle, sceneArt }) => {
    const SVG_SIZE = gridSize * CELL_SIZE;
    const TILE = CELL_SIZE * 2;
    const STONE = CELL_SIZE - 4; // 2px mortar seam per side, as the 3D flagstones
    // The cavern face rides the same content-wins law as the floor material:
    // known 'cavern' inlines the rock pattern over both themes; absent/junk
    // renders the built rects byte-identical.
    const cavern = knownWallStyle(wallStyle) === 'cavern';
    // The visible wall set (isWallRow survival + player fog filter), computed
    // once: the BUILT face paints it cell by cell; the CAVERN face traces the
    // union's smoothed silhouette from the SAME set (fog boundaries contour
    // organically too — the traced set is whatever is visible).
    const visibleWalls = Array.from(walls).filter(key => isWallRow(key) && (isLocalhost || !fog?.has(key)));
    const contourD = cavern ? buildCavernContourD(visibleWalls, gridSize) : '';
    // Authored material (owner ruling 2026-12-09): a KNOWN floorStyle inlines
    // its pattern over both theme faces (content wins, bgFill still outranks
    // it); absent/unknown falls through to the theme-owned CSS face.
    const authoredPattern = floorPatternId(floorStyle);

    return (
        <>
            {/* Flagstone floor patterns (map-visual-polish Phase 2 item 13 +
                Phase 3 item 15): the void-black face was the audit's biggest
                indoor finding; the four GM-authored styles (config/
                floorStyles.js) are cell-aligned fill under the grid — the 5'
                grid law keeps the distance/movement lines painting over all
                of them. Theme law stays: .grid-bg CSS picks the stone pattern
                (dark) or parchment (light); an AUTHORED bgFill is map content
                and inlines over both. */}
            <defs>
                <pattern id="map-floor-stone" width={TILE} height={TILE} patternUnits="userSpaceOnUse">
                    <rect width={TILE} height={TILE} fill="#1f1f23" />
                    <rect x="2" y="2" width={STONE} height={STONE} fill="#34343c" />
                    <rect x={CELL_SIZE + 2} y="2" width={STONE} height={STONE} fill="#2d2d34" />
                    <rect x="2" y={CELL_SIZE + 2} width={STONE} height={STONE} fill="#2d2d34" />
                    <rect x={CELL_SIZE + 2} y={CELL_SIZE + 2} width={STONE} height={STONE} fill="#34343c" />
                </pattern>
                <pattern id="map-floor-tile" width={TILE} height={TILE} patternUnits="userSpaceOnUse">
                    <rect width={TILE} height={TILE} fill="#17171a" />
                    <rect x="1" y="1" width={CELL_SIZE - 2} height={CELL_SIZE - 2} fill="#3d3d45" />
                    <rect x={CELL_SIZE + 1} y="1" width={CELL_SIZE - 2} height={CELL_SIZE - 2} fill="#393941" />
                    <rect x="1" y={CELL_SIZE + 1} width={CELL_SIZE - 2} height={CELL_SIZE - 2} fill="#393941" />
                    <rect x={CELL_SIZE + 1} y={CELL_SIZE + 1} width={CELL_SIZE - 2} height={CELL_SIZE - 2} fill="#3d3d45" />
                    {/* ceramic sheen: a lit top edge + shaded bottom edge per tile */}
                    <rect x="1" y="1" width={CELL_SIZE - 2} height="2" fill="rgba(255,255,255,0.07)" />
                    <rect x={CELL_SIZE + 1} y={CELL_SIZE + 1} width={CELL_SIZE - 2} height="2" fill="rgba(255,255,255,0.07)" />
                    <rect x="1" y={CELL_SIZE - 3} width={CELL_SIZE - 2} height="2" fill="rgba(0,0,0,0.22)" />
                    <rect x={CELL_SIZE + 1} y={TILE - 3} width={CELL_SIZE - 2} height="2" fill="rgba(0,0,0,0.22)" />
                </pattern>
                <pattern id="map-floor-wood" width={TILE} height={TILE} patternUnits="userSpaceOnUse">
                    {/* four half-cell planks with seam + grain (planks run east-west) */}
                    <rect width={TILE} height="20" fill="#4a3a28" />
                    <rect y="20" width={TILE} height="20" fill="#453626" />
                    <rect y="40" width={TILE} height="20" fill="#4e3e2a" />
                    <rect y="60" width={TILE} height="20" fill="#423425" />
                    <rect y="19" width={TILE} height="1" fill="#2e2418" />
                    <rect y="39" width={TILE} height="1" fill="#2e2418" />
                    <rect y="59" width={TILE} height="1" fill="#2e2418" />
                    <rect y="79" width={TILE} height="1" fill="#2e2418" />
                    <rect x="12" y="6" width="30" height="1" fill="rgba(0,0,0,0.16)" />
                    <rect x="48" y="14" width="26" height="1" fill="rgba(0,0,0,0.14)" />
                    <rect x="6" y="27" width="34" height="1" fill="rgba(0,0,0,0.14)" />
                    <rect x="40" y="34" width="30" height="1" fill="rgba(0,0,0,0.16)" />
                    <rect x="10" y="47" width="28" height="1" fill="rgba(0,0,0,0.15)" />
                    <rect x="46" y="54" width="26" height="1" fill="rgba(0,0,0,0.13)" />
                    <rect x="8" y="67" width="32" height="1" fill="rgba(0,0,0,0.16)" />
                    <rect x="44" y="74" width="28" height="1" fill="rgba(0,0,0,0.14)" />
                </pattern>
                <pattern id="map-floor-dirt" width={TILE} height={TILE} patternUnits="userSpaceOnUse">
                    <rect width={TILE} height={TILE} fill="#33291d" />
                    <circle cx="10" cy="12" r="2.4" fill="#2a2216" />
                    <circle cx="30" cy="7" r="1.7" fill="#3d3223" />
                    <circle cx="52" cy="16" r="2.1" fill="#2a2216" />
                    <circle cx="70" cy="9" r="1.5" fill="#3d3223" />
                    <circle cx="18" cy="34" r="1.9" fill="#3d3223" />
                    <circle cx="44" cy="30" r="2.3" fill="#2a2216" />
                    <circle cx="64" cy="38" r="1.6" fill="#3d3223" />
                    <circle cx="8" cy="56" r="2.0" fill="#2a2216" />
                    <circle cx="28" cy="62" r="1.6" fill="#3d3223" />
                    <circle cx="50" cy="58" r="2.2" fill="#2a2216" />
                    <circle cx="72" cy="66" r="1.7" fill="#3d3223" />
                    <circle cx="16" cy="74" r="1.8" fill="#2a2216" />
                    <circle cx="38" cy="70" r="1.4" fill="#3d3223" />
                    <circle cx="60" cy="76" r="2.0" fill="#2a2216" />
                </pattern>
                {/* Cavern wall rock (wall-style toggle, owner 2026-12-26):
                    mottled dark rock with strata lines and mineral flecks.
                    userSpaceOnUse at the 2-cell tile → the texture is
                    continuous across the WHOLE wall mass (every cell samples
                    the same board-space pattern, so no cell seam shows).
                    Strata endpoints match at the tile edges (y 20/20, 58/58)
                    so the pattern tiles without a visible seam. Rides only
                    the cavern mount — built maps stay byte-identical. */}
                {cavern && (
                    <pattern id="map-wall-cavern" width={TILE} height={TILE} patternUnits="userSpaceOnUse">
                        <rect width={TILE} height={TILE} fill="#554e43" />
                        <circle cx="14" cy="12" r="7" fill="#675f52" />
                        <circle cx="46" cy="26" r="9" fill="#48423a" />
                        <circle cx="70" cy="8" r="6" fill="#6d6557" />
                        <circle cx="26" cy="52" r="8" fill="#443e35" />
                        <circle cx="58" cy="64" r="7" fill="#61594c" />
                        <circle cx="8" cy="72" r="5" fill="#4d473d" />
                        <path d="M0 20 L18 24 L34 19 L52 25 L80 20" stroke="#322d26" strokeWidth="2" fill="none" />
                        <path d="M0 58 L22 54 L40 60 L62 55 L80 58" stroke="#322d26" strokeWidth="2" fill="none" />
                        <circle cx="34" cy="38" r="1.6" fill="#857b6a" />
                        <circle cx="66" cy="46" r="1.3" fill="#857b6a" />
                        <circle cx="12" cy="34" r="1.4" fill="#79705f" />
                        <circle cx="50" cy="74" r="1.5" fill="#79705f" />
                    </pattern>
                )}
            </defs>

            {/* Grid background — an AUTHORED bgFill is map content and always
                wins; then an AUTHORED floorStyle (known set only); with
                neither the face is theme-owned CSS (.grid-bg, Map.css):
                flagstone pattern in the dark theme, parchment paper under
                light chrome (Item 7 F4 paper-face parity — the audit-era
                inline `bgFill || '#1a1a1a'` hardcode was what made the indoor
                board ignore the light theme entirely). */}
            <rect
                x="0"
                y="0"
                width={SVG_SIZE}
                height={SVG_SIZE}
                className="grid-bg"
                style={bgFill
                    ? { fill: bgFill }
                    : authoredPattern ? { fill: `url(#${authoredPattern})` } : undefined}
            />

            {/* Underwater-encounters Phase 2: the SHIP-DECK scene art layer. The
                map's bgFill is the SEA (whole board water, like the Phase-1
                underwater scene); the ship sprite (Blender-rendered, grid-free)
                draws ABOVE it and BELOW the grid lines drawn next, so the grid
                shows through the deck and tokens/measurement keep working on
                deck cells (owner pivot 2026-12-31). */}
            {sceneArt && sceneArt.image && (
                <image
                    href={sceneArt.image}
                    x={sceneArt.gridX * CELL_SIZE}
                    y={sceneArt.gridY * CELL_SIZE}
                    width={sceneArt.cellsW * CELL_SIZE}
                    height={sceneArt.cellsH * CELL_SIZE}
                    className="map-scene-art"
                />
            )}

            {/* Machine-readable cell hitboxes: data-cell="gx,gy" lets automation
                locate a cell by id instead of measuring grid-bg viewBox math.
                fill:none (see .grid-cell) — invisible, pointer-events pass through. */}
            {Array.from({ length: gridSize * gridSize }, (_, i) => {
                const gx = i % gridSize;
                const gy = Math.floor(i / gridSize);
                return (
                    <rect
                        key={`cell-${gx},${gy}`}
                        x={gx * CELL_SIZE}
                        y={gy * CELL_SIZE}
                        width={CELL_SIZE}
                        height={CELL_SIZE}
                        className="grid-cell"
                        data-cell={`${gx},${gy}`}
                    />
                );
            })}

            {/* Vertical grid lines */}
            {Array.from({ length: gridSize + 1 }, (_, i) => (
                <line
                    key={`v-${i}`}
                    x1={i * CELL_SIZE}
                    y1="0"
                    x2={i * CELL_SIZE}
                    y2={SVG_SIZE}
                    className="grid-line"
                />
            ))}

            {/* Horizontal grid lines */}
            {Array.from({ length: gridSize + 1 }, (_, i) => (
                <line
                    key={`h-${i}`}
                    x1="0"
                    y1={i * CELL_SIZE}
                    x2={SVG_SIZE}
                    y2={i * CELL_SIZE}
                    className="grid-line"
                />
            ))}

            {/* Walls */}
            {/* Walls — isWallRow guard (survival, not validation): a foreign
                row can only come from a document poisoned before the server
                walls guard shipped; skipping it keeps one bad row from
                bricking the whole view through the ErrorBoundary (the split
                below throws on anything non-string). The BUILT face paints
                the visible set cell by cell; the CAVERN face traces the SAME
                set's union silhouette as one smoothed organic contour
                (services/maps/cavernContours.js) — rooms become chambers and
                wall runs flowing bands instead of grid rectangles. */}
            {cavern ? (
                contourD && (
                    <>
                        <path className="wall-cell-cavern" fill="url(#map-wall-cavern)" d={contourD} />
                        <path className="wall-cavern-rim" d={contourD} />
                    </>
                )
            ) : visibleWalls.map((key) => {
                const [gx, gy] = key.split(',').map(Number);
                return (
                    <rect
                        key={key}
                        x={gx * CELL_SIZE}
                        y={gy * CELL_SIZE}
                        width={CELL_SIZE}
                        height={CELL_SIZE}
                        className="wall-cell"
                        data-cell={key}
                    />
                );
            })}
        </>
    );
};

export default GridAndWalls;
