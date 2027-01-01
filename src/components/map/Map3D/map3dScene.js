import { CELL_SIZE, HIDDEN_MARKER_OPACITY } from '../../../config/mapConfig.js';
import { SHIP_ART_BOUNDS, SHIP_DECK_TOP_CELLS, isShipDeckCellAt } from '../../../services/encounters/shipDeckLayout.js';
import { knownFloorStyle } from '../../../config/floorStyles.js';
import { knownWallStyle } from '../../../config/wallStyles.js';
import { getAssetUrl } from './map3dAssets.js';
import { createOverlayGroup, ghostOverlayColor, ftToUnits } from './map3dSpellOverlays.js';
import { getAltitudeFt } from '../../../services/maps/tokenAltitude.js';
import { computeEffectiveWalls } from '../../../services/maps/effectiveWalls.js';
import { buildCavernLoops } from '../../../services/maps/cavernContours.js';
import { applyCameraStep } from '../../../services/maps/cameraStep.js';
import { drawLabelPlate } from '../../../services/maps/labelPlate.js';
import { drawMonogramDisc, monogramRingHex } from '../../../services/maps/tokenMonogram.js';
import { ndcFromClient, floorHit, cellFromWorld, squareFrameMesh, gridLatticeGeometry } from '../../../services/maps/scenePicking.js';
import { rulerLabel } from '../../../services/maps/rulerMath.js';
// Size-aware token footprints (owner request 2026-12-31): the 3D body scales
// in ALL THREE dimensions with the creature's D&D size — the same derivation
// the 2D disc, the chip layer and the selection chrome use.
import { TOKEN_DISC_RADIUS, tokenSpanCells, tokenAnchorOffsetPx } from '../../../services/maps/tokenSize.js';
import { isItemVisible, isCreatureToken, isPlayerVisible } from './map3dVisibility.js';
// P1-11: the shared prop kit — minted encounter maps place species (spruce/
// pine/oak/maple/willow/boulderA/boulderB) rendered procedurally here; the
// settlement board shares the same geometry service.
import { PROP_SPECIES, isPropSpecies, isSeaItem, createSpruceGeometry, createPineGeometry, createBroadleafGeometries, createWillowGeometries, createRockGeometry, createSeaItemGeometries } from '../../../services/maps/propGeometry.js';
// One label law shared with the 2D twin (PlacedItems.jsx imports the same fn):
// the ghost title base is placedItemLabel(item), so the nameless-token face
// reads identically on both surfaces.
import { placedItemLabel } from '../hooks/usePlacedItems.js';

// 1 grid cell in world units = exactly 5' (matches CELL_SIZE / 2D map scale)
const WALL_H = 80; // 10' = 2 cells tall (a realistic dungeon wall)
// Wall-flush offset (fraction of a cell) that pushes a wall-mounted prop's back
// edge onto the wall it faces, driven by rotation exactly like the 2D map.
const BOOKSHELF_WALL_OFFSET = 0.25; // bookshelf is 0.5 cell deep; back sits 0.25 cell out
const TORCH_WALL_OFFSET = 0.36; // sconce mount is ~0.14 cell out; push it to the wall
const TORCH_MOUNT_Y = 40; // mount at 5' (eye height); flame lands ~6'
const TWO_CELL = new Set(['table', 'bed', 'bookshelf', 'altar']);
const MAX_POINT_LIGHTS = 12;
// P1-03 follow-up (QA 2026-12-31 — "indoor torch light is perceptually inert
// at play zoom"): three's physical lights read PointLight.intensity as
// candela with decay 2, so the old intensity-3 pool added ~0.002 irradiance
// a cell out — invisible against the ~1.0 fill stack, and the Torch toggle
// changed no pixel (A/B-proven 2026-12-31: identical frames). The pool now
// DOMINATES the fill: ≈2.2 irradiance a cell out, warm falloff to fill level
// by ~2 cells, throw capped by a smooth distance window.
const TORCH_LIGHT_INTENSITY = 3600;
const TORCH_LIGHT_DISTANCE = 300;
// The glow face: the flame's own texture (flame_tex.png, loaded by buildMap)
// as an additive billboard at flame height — the visible "there is a flame
// here" source at play zoom. Under AdditiveBlending the texture's black
// pixels add nothing, so only the flame shape glows. W stays under the
// sconce-to-wall gap so the billboard never clips the wall it mounts on.
const TORCH_GLOW_OPACITY = 0.85;
const TORCH_GLOW_W = 18;
const TORCH_GLOW_H = 24;
// Flame-node heights off the GLB rigs (torch.glb flame node y=0.43;
// firepit.glb flame node y=0.26) × CELL_SIZE — the glow rides the flame,
// not the sconce arm or the pit rim.
const TORCH_FLAME_Y = TORCH_MOUNT_Y + 0.43 * CELL_SIZE;
const FIREPIT_FLAME_Y = 0.26 * CELL_SIZE;
// Flicker (rAF-only, QA 2026-12-31): gentle two-sine wobble over each
// torch's light intensity + glow opacity. Depths stay subtle — the room
// reads alive, never strobing.
const TORCH_FLICKER = { depth: 0.12, glowDepth: 0.15, speed: 6.1, secondary: 2.3 };
const FOG_GM = { color: 0x000000, opacity: 0.45, transparent: true };
// Player fog is an opaque grey covering (not black, so it reads as "covered"
// rather than blending into the dark floor), mirroring the 2D player fog.
const FOG_PLAYER = { color: 0x3a3a42, opacity: 1, transparent: false };
const COLORS = { wall: 0x696969, player: 0x4a90d9, playerStroke: 0x2c5f8a, npc: 0xc0392b, npcStroke: 0xe74c3c, monster: 0x6c3483, monsterStroke: 0xa569bd };
// Last-seen ghost token palette: neutral greys — the 3D analogue of the 2D
// .token-ghost's grayscale(0.85) wash. Memory of a creature, not its faction truth.
const LAST_KNOWN = { body: 0x9a9a9a, ring: 0x7a7a7a };
// Token-label sizing (see _makeLabel for the snug-canvas + cap laws).
const LABEL = { canvasH: 128, fontPx: 64, minFontPx: 24, padX: 40, maxCanvasW: 1024, worldH: 14 };
// Grid intensity lane (plan 3d-gameplay Phase 1) + owner design ruling
// 2026-12-31: a lattice that fights the authored floor at REST costs more than
// it gives, so the resting level defaults to the low whisper face — and while
// a MOVE ACTION is in flight (token selected) the grid lifts to the prominent
// 'strong' face via setGridEmphasis, restoring the resting level when the move
// commits or cancels. The counting problem is answered at rest by the hover
// frame + coord chip + footprints + ruler; the lattice answers it during moves.
export const GRID_LEVELS = ['off', 'normal', 'strong'];
export const nextGridIntensity = (level) => GRID_LEVELS[(GRID_LEVELS.indexOf(level) + 1) % GRID_LEVELS.length];
// The explicit-ON face (owner 2026-12-31, second ruling): when the player
// clicks the Grid button the lattice must be MUCH more prominent — thicker AND
// brighter — because opting in is always reversible, so it no longer conflicts
// with the floor. Thickness comes from real geometry (gridLatticeGeometry);
// the move-mode emphasis face is one step brighter still.
const GRID_STRONG_COLOR = 0xcfe2f2;
const GRID_EMPHASIS_COLOR = 0xeaf6ff;
const GRID_LATTICE_WIDTH_CELLS = 0.05;
// CONDITIONAL LIFT (owner ruling 2026-11-20): a memory cell is by definition
// recorded at a VISIBLE cell, so most ghosts sit over open floor and belong at
// ground level (the live-token y-base) on their anchor cell — a constant float
// reads detached (camera parallax amplifies it). The lift applies ONLY when
// the memory cell has RE-FOGGED (closed door / LOS break): the player fog is
// an OPAQUE full-cell column capped at WALL_H with a renderOrder above every
// token, so a ground ghost there would be buried — it floats just above the
// fog roof instead (the FOG-BURIAL law stays authoritative for that face).
const LAST_KNOWN_LIFT = WALL_H + 16;
const MATERIAL_TEXTURE_KEYS = ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'alphaMap'];

// Floor tile law (item 13 + item 15): tile = 4×4 cells at 32px/cell; cell
// materials inset 2px per side so seams land on cell edges (the 5' grid stays
// readable over any style — owner law 2026-12-09). Per-surface calibration
// (item 13): the 2D patterns are UNLIT and ride the restrained tones in
// GridAndWalls; a lit surface loses ~73% of its albedo to irradiance/π + ACES
// (measured live: 0x34 albedo → 0x19 render), so the 3D albedos sit three
// steps higher to RENDER at the same material read. Same languages, calibrated
// per light path.
export const FLOOR_TILE_CELLS = 4;
const FLOOR_PX_PER_CELL = 32;
const FLOOR_STONE = 2; // inset px per side
const FLOOR_PLANK = 16; // wood plank band height (half a cell)
const FLOOR_STYLE_PIXELS = {
    stone: {
        mortar: [0x45, 0x45, 0x4D],
        a: [0x6E, 0x6E, 0x7A],
        b: [0x61, 0x61, 0x6C],
    },
    tile: {
        grout: [0x3A, 0x3A, 0x42],
        face: [0x7A, 0x7A, 0x86],
        sheen: [0x8C, 0x8C, 0x98],
    },
    wood: {
        plankA: [0x8A, 0x6F, 0x52],
        plankB: [0x7D, 0x64, 0x49],
        seam: [0x5D, 0x4A, 0x36],
        grain: [0x6B, 0x57, 0x41],
    },
    dirt: {
        base: [0x6B, 0x5B, 0x45],
        dark: [0x5D, 0x4E, 0x3A],
        light: [0x77, 0x66, 0x4E],
    },
};

/**
 * Pure RGBA pixels for a floor-style tile (no canvas, no THREE): the four
 * GM-authored materials (config/floorStyles.js) as byte grids. Exported so
 * every style is unit-testable as bytes in any environment.
 * @param {string} [style] - floor style id (unknown falls to stone upstream;
 *   direct calls with junk fall to stone here)
 * @param {number} [tileCells] - cells per tile edge
 * @returns {{ width: number, height: number, data: Uint8Array }}
 */
export function flagstonePixels(style = 'stone', tileCells = FLOOR_TILE_CELLS) {
    const size = tileCells * FLOOR_PX_PER_CELL;
    const data = new Uint8Array(size * size * 4);
    const put = (x, y, c) => {
        const i = (y * size + x) * 4;
        data[i] = c[0];
        data[i + 1] = c[1];
        data[i + 2] = c[2];
        data[i + 3] = 255;
    };
    const known = FLOOR_STYLE_PIXELS[style] ? style : 'stone';
    if (known === 'wood') fillWoodPlanks(put, size);
    else if (known === 'dirt') fillDirtSpeckle(put, size);
    else fillCellMaterial(put, size, known === 'tile', FLOOR_STYLE_PIXELS[known]);
    return { width: size, height: size, data };
}

// East-west planks: half-cell bands, seam row at each band edge, a
// deterministic grain dash per band.
function fillWoodPlanks(put, size) {
    const p = FLOOR_STYLE_PIXELS.wood;
    for (let y = 0; y < size; y++) {
        const band = Math.floor(y / FLOOR_PLANK);
        const inBand = y % FLOOR_PLANK;
        for (let x = 0; x < size; x++) {
            let c;
            if (inBand === FLOOR_PLANK - 1) c = p.seam;
            else if (inBand === 6 && (x + band * 7) % 24 < 10) c = p.grain;
            else c = band % 2 === 0 ? p.plankA : p.plankB;
            put(x, y, c);
        }
    }
}

// Tilled earth: deterministic dark + light flecks over the base tone.
function fillDirtSpeckle(put, size) {
    const p = FLOOR_STYLE_PIXELS.dirt;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const h = (x * 31 + y * 17) % 29;
            const h2 = (x * 13 + y * 41) % 37;
            put(x, y, h < 2 ? p.dark : h2 < 2 ? p.light : p.base);
        }
    }
}

// Cell-inset materials: stone checker and ceramic tile share the inset
// geometry; tile adds a lit top edge per cell.
function fillCellMaterial(put, size, isTile, p) {
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const cx = Math.floor(x / FLOOR_PX_PER_CELL);
            const cy = Math.floor(y / FLOOR_PX_PER_CELL);
            const inCellX = x % FLOOR_PX_PER_CELL;
            const inCellY = y % FLOOR_PX_PER_CELL;
            const inset = inCellX >= FLOOR_STONE && inCellX < FLOOR_PX_PER_CELL - FLOOR_STONE
                && inCellY >= FLOOR_STONE && inCellY < FLOOR_PX_PER_CELL - FLOOR_STONE;
            if (!inset) {
                put(x, y, isTile ? p.grout : p.mortar);
            } else if (isTile) {
                put(x, y, inCellY === FLOOR_STONE ? p.sheen : p.face);
            } else {
                put(x, y, (cx + cy) % 2 === 0 ? p.a : p.b);
            }
        }
    }
}

// Per-origin visibility predicates (isItemVisible/isCreatureToken/isPlayerVisible)
// live in ./map3dVisibility.js — shared with the Map3D.jsx header census so the
// header mirror law and the build dispatch can never drift apart.

export class Map3DScene {
    constructor(container) {
        this.container = container;
        this.THREE = null;
        this.gltfLoader = null;
        // Token base height: 0 on grounded boards (byte-identical to the
        // pre-ship-deck read); buildMap lifts it to the deck on shipDeck
        // scenes. Initialized HERE because the token lanes read it before any
        // build (the altitude tests construct tokens directly).
        this.tokenBaseY = 0;
        // Ship-deck lane (Phase 3): the hull's sceneArt box (the cell-zone
        // predicate reads it) + the mounted ship mesh (the raycast pick hits
        // it). Both null on every non-shipDeck board.
        this._shipSceneArt = null;
        this._shipMesh = null;
        this._pickRaycaster = null;
        // Creature token registry (Phase 3 GM monster movement in 3D): the
        // _buildNpcs lane registers every npc/monster token here with its cell;
        // the screen-space pick reads it (players ride _tokenGroups). Rebuilt
        // with every buildMap — never a cross-generation reference.
        this._creatureTokens = new Map();
        this.textureLoader = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.controls = null;
        this.mapGroup = null;
        this.overlayGroup = null;
        this.wallMat = null;
        this.framedFor = null;
        this.half = 0;
        this.showLabels = true;
        this.showTorch = true;
        this.disposed = false;
        this.buildGen = 0;
        this._raf = 0;
        // P1-03 follow-up: the torch-flicker registry (one entry per built
        // light+glow pair) and its dedicated rAF handle — minted per build,
        // stopped on toggle-off / clearMap / dispose (never a timer).
        this._torchFlicker = [];
        this._flickerRaf = 0;
        this._resizeObserver = null;
        this._assetCache = {};
        this._textureCache = {};
        this._sharedTextures = new Set();
        this._flameTex = null;
        this._wallTex = null;
        // Phase-1 gameplay readability lanes (plan 3d-gameplay.md): grid
        // intensity, edge coordinate labels, hover cell highlight, ruler.
        this.gridIntensity = 'normal';
        this._gridEmphasis = false;
        this.coordsMode = false;
        this._gridHelper = null;
        this._gridLattice = null;
        this._hoverMesh = null;
        this._hoverCellKey = null;
        this._coordGroup = null;
        this.rulerGroup = null;
        this._rulerStart = null;
        this._rulerEnd = null;
        this._onHover = null;
        this._onPick = null;
        this._pointerDownAt = null;
        // Phase-2 move lane: the live player-token registry (diff-by-id patch
        // lane) and the move-mode selection lane (ring + reachable preview).
        this._tokenGroups = new Map();
        this.selectionGroup = null;
        this._selection = null;
        // Phase-3 wand lane: the placement-cursor volume (ghost-tinted preview
        // that follows the hover cell / aims between the two angle clicks).
        // Deduped on a serialized key — the hover lane fires per pointermove.
        this.previewGroup = null;
        this._previewKey = null;
    }

    cellX(gx) {
        return gx * CELL_SIZE + CELL_SIZE / 2 - this.half;
    }

    cellZ(gy) {
        return gy * CELL_SIZE + CELL_SIZE / 2 - this.half;
    }

    async init() {
        const [THREE, controlsModule, loaderModule] = await Promise.all([
            import('three'),
            import('three/addons/controls/OrbitControls.js'),
            import('three/addons/loaders/GLTFLoader.js'),
        ]);
        if (this.disposed) return;
        this.THREE = THREE;
        this.gltfLoader = new loaderModule.GLTFLoader();
        this.textureLoader = new THREE.TextureLoader();

        const width = this.container.clientWidth || 1;
        const height = this.container.clientHeight || 1;
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        this.container.appendChild(renderer.domElement);
        renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
        this.renderer = renderer;

        const scene = new THREE.Scene();
        this.scene = scene;
        const camera = new THREE.PerspectiveCamera(50, width / height, 1, 20000);
        this.camera = camera;

        // Match the 2D map: left button pans, right button orbits.
        const controls = new controlsModule.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
        // Never dive under the board (the hex scene's clamp law, now shared by
        // the keyboard tilt lane too).
        controls.maxPolarAngle = Math.PI * 0.495;
        this.controls = controls;

        // Ruler lane lives OUTSIDE mapGroup (the overlayGroup precedent) so a
        // scene rebuild never erases a measurement in flight.
        this.rulerGroup = new THREE.Group();
        scene.add(this.rulerGroup);

        // Selection lane (Phase 2) rides the same outside-mapGroup law: the
        // ring + reachable preview survive a structural rebuild, and a rebuild
        // re-arms them from the component's selection state.
        this.selectionGroup = new THREE.Group();
        scene.add(this.selectionGroup);

        // Wand placement-cursor lane (Phase 3): outside mapGroup like the
        // ruler/selection lanes, so a structural rebuild never erases a cursor
        // mid-aim (clearMap clears it — the board it pointed at just moved).
        scene.add((this.previewGroup = new THREE.Group()));

        // Pointer pick lane (plan 3d-gameplay Phase 1): hover highlight +
        // click-to-act. OrbitControls keeps left-drag pan / right-drag orbit;
        // a pointerup within a 6px threshold of its pointerdown is a CLICK,
        // anything farther is a camera gesture and never acts.
        const dom = renderer.domElement;
        dom.addEventListener('pointermove', (e) => this._handlePointerMove(e));
        dom.addEventListener('pointerdown', (e) => { this._pointerDownAt = { x: e.clientX, y: e.clientY }; });
        dom.addEventListener('pointerup', (e) => this._handlePointerUp(e));
        dom.addEventListener('pointerleave', () => {
            this._pointerDownAt = null;
            this._setHoverCell(null);
            if (this._onHover) this._onHover(null);
        });

        // Room mood (item 13 + P1-03): torch-lit dungeon, not evenly-lit pit.
        // The old 0.45+0.55+1.15 fill stack out-shone the torches; the fill is
        // now a faint COOL skylight (keeps furniture contact shadows readable)
        // over a dark base, so warm torch pools are the dominant light and the
        // room reads as air + flame instead of flat grey.
        scene.add(new THREE.AmbientLight(0xffffff, 0.32));
        scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x2a221a, 0.4));
        const dir = new THREE.DirectionalLight(0xcfd8e6, 0.55);
        dir.position.set(320, 520, 240);
        dir.castShadow = true;
        dir.shadow.mapSize.set(2048, 2048);
        dir.shadow.camera.left = -750;
        dir.shadow.camera.right = 750;
        dir.shadow.camera.top = 750;
        dir.shadow.camera.bottom = -750;
        dir.shadow.camera.near = 1;
        dir.shadow.camera.far = 2200;
        // The cavern extrude's top caps are GIANT flat triangles (earcut over
        // the whole mass) — depth interpolation across them self-shadows into
        // comb-shaped acne unless the shadow lookup is offset along the
        // normal (observed in cavern 3D QA 2026-12-26). 2 world units ≈ 0.05
        // cell: invisible object-shadow shift, kills the acne.
        dir.shadow.normalBias = 2;
        scene.add(dir);

        this.mapGroup = new THREE.Group();
        scene.add(this.mapGroup);

        // Spell overlays live OUTSIDE mapGroup so an overlay add/update/remove
        // never tears down (or re-frames) the rest of the map — see
        // updateSpellOverlays().
        this.overlayGroup = new THREE.Group();
        scene.add(this.overlayGroup);

        this._resizeObserver = new ResizeObserver(() => this._onResize());
        this._resizeObserver.observe(this.container);

        const loop = () => {
            if (this.disposed) return;
            this._raf = requestAnimationFrame(loop);
            controls.update();
            this.renderer.render(scene, camera);
        };
        loop();
    }

    _onResize() {
        if (!this.renderer) return;
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        if (!width || !height) return;
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }

    setToggles({ showLabels, showTorch }) {
        if (showLabels !== undefined) this.showLabels = showLabels;
        if (showTorch !== undefined) this.showTorch = showTorch;
        // Labels and torch lights are always built (hidden via .visible), so a
        // toggle is a cheap visibility pass — never a rebuild, never a camera reset.
        if (this.mapGroup) {
            this.mapGroup.traverse((o) => {
                if (o.userData.isTokenLabel) o.visible = this.showLabels;
                else if (o.userData.isTorchLight) o.visible = this.showTorch;
            });
        }
        // The flicker loop lives and dies with the toggle: off = no loop and
        // no residual modulation; on = resume (the registry survives — only
        // .visible flipped, so the toggle is still a visibility pass).
        if (this.showTorch) this._startTorchFlicker();
        else this._stopTorchFlicker();
    }

    topDown() {
        if (!this.renderer) return;
        const size = this.gridSize * CELL_SIZE;
        this.camera.position.set(0, size * 1.15, 0.01);
        this.controls.target.set(0, 0, 0);
        this.controls.update();
    }

    // Keyboard camera lane (trackpad game-day, owner 2026-11-25): one step of
    // the shared pure-math driver against the LIVE camera/controls. The rAF
    // loop's controls.update() then damps it like any mouse gesture.
    stepCamera(input) {
        return applyCameraStep(this.controls, this.camera, input);
    }

    // ---- Phase-1 gameplay readability lanes (plan 3d-gameplay.md) ----------

    /** Install the hover/click callbacks (Map3D.jsx owns mode routing). */
    setPickHandlers({ onHover, onPick }) {
        this._onHover = onHover;
        this._onPick = onPick;
    }

    _pickCellFromEvent(e) {
        if (!this.camera || !this.renderer || !this.gridSize) return null;
        const ndc = ndcFromClient(this.renderer.domElement, e.clientX, e.clientY);
        // Ship-deck scenes pick against the ACTUAL ship mesh first (Phase 3):
        // the deck is a hull floating on water, so a single picking plane is
        // wrong in BOTH zones — the deck plane mis-resolves water-ring clicks
        // (parallax lands them on the hull behind), the water plane mis-
        // resolves deck clicks. A ray that hits the hull resolves to the cell
        // under the hit point; a miss falls to the water plane (y=0). The
        // raycaster is reused per scene (hover picks fire on every move).
        if (this._shipMesh) {
            if (!this._pickRaycaster) this._pickRaycaster = new this.THREE.Raycaster();
            this._pickRaycaster.setFromCamera(ndc, this.camera);
            const hits = this._pickRaycaster.intersectObject(this._shipMesh, true);
            if (hits.length > 0) {
                return cellFromWorld(hits[0].point, CELL_SIZE, this.half, this.gridSize);
            }
            const waterHit = floorHit(this.THREE, this.camera, ndc, 0);
            return cellFromWorld(waterHit, CELL_SIZE, this.half, this.gridSize);
        }
        const hit = floorHit(this.THREE, this.camera, ndc, this.tokenBaseY || 0);
        return cellFromWorld(hit, CELL_SIZE, this.half, this.gridSize);
    }

    // Screen-space token pick: a body that FLOATS above the pick plane resolves
    // (by parallax) to a floor cell behind it — the cell pick alone could never
    // select it (owner 2026-12-31: "I can only move the avatars on the 2D map"
    // / "monster should be movable in 3D by the GM"). Two ways a body floats:
    // ship-deck boards lift EVERY token off the water plane (tokenBaseY > 0),
    // and Phase-6 altitude lifts INDIVIDUAL player bodies on ANY board — the
    // old ship-deck-only gate left grounded-board flyers unselectable, and with
    // a selection live it committed a MOVE to the parallax cell behind the body
    // (bug-map3d-airborne-token-body-pick-parallax). Covers PLAYERS and
    // CREATURES alike: players ride _tokenGroups, npc/monster rows ride
    // _creatureTokens. The anchor is the avatar/monogram centre — the exact
    // height _makeAvatar/_makeMonogram place the sprite at (46 × spanCells
    // ABOVE THE BODY GROUP), never the puck top — so the Phase-6 body lift rides
    // the anchor too; the group itself never leaves the cell (the anchor law).
    // A GROUNDED body on a grounded board keeps the exact cell pick: only a
    // body that actually floats competes with the cell pick.
    // Returns { cell, kind, id } or null.
    _tokenCellAtEvent(e) {
        if (!this.camera || !this.renderer) return null;
        const ndc = ndcFromClient(this.renderer.domElement, e.clientX, e.clientY);
        let best = null;
        let bestD = 0.045;
        const consider = (token, kind, id) => {
            // The rendered truth for "is this body floating": the bodyGroup
            // lift _applyTokenAltitude wrote from getAltitudeFt — the same read
            // _attachAvatarSprite uses to place the sprite over the body.
            const body = token.children.find((c) => c.userData.isTokenBody);
            const lift = body ? body.position.y : 0;
            // Ship-deck tokens ride the deck (tokenBaseY > 0 — every token
            // competes there, as before); on grounded boards ONLY altitude-
            // lifted bodies compete — a grounded body's cell pick is exact.
            if (!(this.tokenBaseY > 0) && !(lift > 0)) return;
            const v = token.position.clone();
            v.y += lift + 46 * (token.userData.spanCells || 1);
            v.project(this.camera);
            const d = Math.hypot(v.x - ndc.x, v.y - ndc.y);
            if (d < bestD) {
                bestD = d;
                best = { cell: token.userData.cell, kind, id };
            }
        };
        for (const [id, token] of this._tokenGroups) consider(token, 'player', id);
        for (const [id, token] of this._creatureTokens) consider(token, 'item', id);
        return best;
    }

    _handlePointerMove(e) {
        if (this._pointerDownAt) return; // camera drag in progress — hover holds
        const cell = this._pickCellFromEvent(e);
        this._setHoverCell(cell);
        if (this._onHover) this._onHover(cell, e.clientX, e.clientY);
    }

    _setHoverCell(cell) {
        const key = cell ? `${cell.gridX},${cell.gridY}` : null;
        if (key === this._hoverCellKey) return;
        this._hoverCellKey = key;
        const mesh = this._hoverMesh;
        if (!mesh) return;
        if (!cell) {
            mesh.visible = false;
            return;
        }
        mesh.visible = true;
        mesh.position.set(this.cellX(cell.gridX), 0.6, this.cellZ(cell.gridY));
    }

    _handlePointerUp(e) {
        const down = this._pointerDownAt;
        this._pointerDownAt = null;
        if (!down) return;
        const dx = e.clientX - down.x;
        const dy = e.clientY - down.y;
        if (dx * dx + dy * dy > 36) return; // orbit/pan drag — not a click
        // The screen-space token hit wins over the cell pick (a body click is
        // never a cell click — parallax); the descriptor rides as the third
        // argument so Map3D can tell a player body from a creature body.
        const tokenPick = this._tokenCellAtEvent(e);
        if (this._onPick) this._onPick(tokenPick ? tokenPick.cell : this._pickCellFromEvent(e), e, tokenPick);
    }

    /** Grid line intensity: 'off' | 'normal' | 'strong' (GRID_LEVELS). */
    setGridIntensity(level) {
        if (!GRID_LEVELS.includes(level)) {
            console.error(`[Map3D] Unknown grid intensity: ${level}`);
            return;
        }
        this.gridIntensity = level;
        this._applyGridIntensity();
    }

    /**
     * Move-mode grid emphasis (owner design 2026-12-31): while a move action
     * is in flight the lattice lifts to the strong face regardless of the
     * resting intensity; clearing restores the resting level. A patch lane —
     * never a rebuild.
     */
    setGridEmphasis(active) {
        this._gridEmphasis = Boolean(active);
        this._applyGridIntensity();
    }

    _applyGridIntensity() {
        const grid = this._gridHelper;
        const lattice = this._gridLattice;
        if (!grid || !lattice) return;
        // Move-mode emphasis forces the thick face regardless of the resting
        // level; otherwise the resting level decides: 'off' hides both,
        // 'normal' is the as-built 1px whisper (GridHelper untouched), 'strong'
        // is the thick bright lattice (the Grid button's promise).
        const latticeOn = this._gridEmphasis || this.gridIntensity === 'strong';
        grid.visible = !latticeOn && this.gridIntensity !== 'off';
        lattice.visible = latticeOn;
        if (latticeOn) {
            lattice.material.color.set(this._gridEmphasis ? GRID_EMPHASIS_COLOR : GRID_STRONG_COLOR);
            lattice.material.opacity = this._gridEmphasis ? 1 : 0.95;
        }
    }

    /** Edge coordinate labels — the 2D Coords toggle's 3D twin. */
    setCoordsMode(on) {
        this.coordsMode = Boolean(on);
        if (!this.mapGroup || !this.gridSize) return; // buildMap re-applies
        if (this.coordsMode) this._buildCoordLabels();
        else this._removeCoordLabels();
    }

    _removeCoordLabels() {
        if (!this._coordGroup) return;
        this._disposeObject(this._coordGroup);
        this.mapGroup.remove(this._coordGroup);
        this._coordGroup = null;
    }

    _buildCoordLabels() {
        this._removeCoordLabels();
        const group = new this.THREE.Group();
        const edge = CELL_SIZE / 2 + 14;
        for (let col = 0; col < this.gridSize; col++) {
            const sprite = this._makeCoordSprite(String(col));
            if (!sprite) continue;
            sprite.position.set(this.cellX(col), 2, -this.half - edge);
            group.add(sprite);
        }
        for (let row = 0; row < this.gridSize; row++) {
            const sprite = this._makeCoordSprite(String(row));
            if (!sprite) continue;
            sprite.position.set(-this.half - edge, 2, this.cellZ(row));
            group.add(sprite);
        }
        this._coordGroup = group;
        this.mapGroup.add(group);
    }

    /**
     * Compact digit sprite for the edge coordinates. Returns null with a loud
     * error when the host has no 2D canvas (the headless-suite honest face) —
     * never a silent blank label.
     */
    _makeCoordSprite(text) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            console.error('[Map3D] No 2D canvas context for coordinate label');
            return null;
        }
        ctx.font = 'bold 40px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(text, 32, 32);
        ctx.fillStyle = '#dfe6f0';
        ctx.fillText(text, 32, 32);
        const tex = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
        sprite.scale.set(16, 16, 1);
        sprite.renderOrder = 998;
        sprite.userData.census = { kind: 'coordLabel' };
        return sprite;
    }

    /**
     * A cell-sized SQUARE FRAME on the floor (hover highlight + token
     * footprint): the shared squareFrameMesh primitive — real geometry width,
     * because WebGL ignores linewidth and a 1px line vanished at grazing orbit
     * angles and play zoom (live-caught 2026-12-31). `spanCells` grows the
     * frame to a token's sized footprint (owner request 2026-12-31 — a Large
     * token's frame spans 2×2 cells); the default 1 keeps every cell frame
     * (hover, selection ring) byte-identical.
     */
    _makeCellFrame(color, opacity, inset, frameWidth, spanCells = 1) {
        const mesh = squareFrameMesh(this.THREE, (CELL_SIZE * spanCells) / 2 - inset, frameWidth, color, opacity);
        mesh.rotation.x = -Math.PI / 2;
        return mesh;
    }

    /** Ruler patch lane: rebuild the measure line/points/label in place. */
    setRuler({ start, end }) {
        this._rulerStart = start || null;
        this._rulerEnd = end || null;
        this._rebuildRuler();
    }

    _rebuildRuler() {
        if (!this.rulerGroup) return;
        for (const child of [...this.rulerGroup.children]) {
            this._disposeObject(child);
            this.rulerGroup.remove(child);
        }
        const start = this._rulerStart;
        const end = this._rulerEnd;
        if (!start || !this.gridSize) return;
        const THREE = this.THREE;
        const at = (cell) => new THREE.Vector3(this.cellX(cell.gridX), 1.5, this.cellZ(cell.gridY));
        const a = at(start);
        if (end) {
            const b = at(end);
            const line = new THREE.Line(
                new THREE.BufferGeometry().setFromPoints([a, b]),
                new THREE.LineBasicMaterial({ color: 0xffd166, depthTest: false }));
            line.renderOrder = 1003;
            line.userData.census = { kind: 'rulerLine' };
            this.rulerGroup.add(line);
            const label = this._makeRulerLabel(rulerLabel(start, end), a.clone().add(b).multiplyScalar(0.5));
            if (label) this.rulerGroup.add(label);
        }
        for (const p of end ? [a, at(end)] : [a]) {
            const dot = new THREE.Mesh(
                new THREE.SphereGeometry(4, 12, 12),
                new THREE.MeshBasicMaterial({ color: 0xffd166, depthTest: false }));
            dot.position.copy(p);
            dot.renderOrder = 1003;
            dot.userData.census = { kind: 'rulerPoint' };
            this.rulerGroup.add(dot);
        }
    }

    _makeRulerLabel(text, position) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.height = 96;
        const ctx0 = canvas.getContext('2d');
        if (!ctx0) {
            console.error('[Map3D] No 2D canvas context for ruler label');
            return null;
        }
        // Snug canvas (the _makeLabel law): the sprite is sized to the BOARD
        // (12% of span), so a fixed 512px canvas spent most of it on margin
        // and the glyphs read tiny at play zoom (owner report 2026-12-31).
        ctx0.font = 'bold 44px -apple-system, sans-serif';
        canvas.width = Math.ceil(ctx0.measureText(text).width) + 48;
        const ctx = canvas.getContext('2d'); // width assignment resets state
        ctx.font = 'bold 44px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(text, canvas.width / 2, 48);
        ctx.fillStyle = '#ffe9b0';
        ctx.fillText(text, canvas.width / 2, 48);
        const tex = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
        // Board-proportional legibility (owner report 2026-12-31: a fixed
        // 64×12 sprite read tiny at play zoom): width = 12% of the board
        // span, height from the snug canvas aspect, lift clears the line.
        const w = this.gridSize * CELL_SIZE * 0.12;
        const h = w * (canvas.height / canvas.width);
        sprite.scale.set(w, h, 1);
        sprite.position.copy(position).add(new THREE.Vector3(0, h * 1.1, 0));
        sprite.renderOrder = 1004;
        sprite.userData.census = { kind: 'rulerLabel' };
        return sprite;
    }

    // Frames the default overview once per grid size. Repeat builds for the
    // same map (overlay-adjacent dep churn, restacked props) must never yank
    // the user's orbit/zoom back to default.
    _frameCamera(gridSize) {
        if (this.framedFor === gridSize) return;
        this.framedFor = gridSize;
        const size = gridSize * CELL_SIZE;
        this.camera.near = 1;
        this.camera.far = size * 12;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(size * 0.52, size * 0.5, size * 0.92);
        this.controls.target.set(0, 0, 0);
        // Keep the camera in a sane shell around the board for BOTH the wheel
        // dolly and the keyboard +/- lane (update() clamps to these).
        this.controls.minDistance = size * 0.06;
        this.controls.maxDistance = size * 3;
        this.controls.update();
    }

    // ---- labels ----------------------------------------------------------------
    // Snug-canvas law (improve 2026-11-20 round 2): the fixed 512×128 canvas
    // CLIPPED any string wider than it — symmetrically at both edges under
    // textAlign 'center' — so every ghost label ('<Name> — last seen here')
    // rendered truncated. The canvas is now sized to the MEASURED text:
    //   • width = ceil(measured + LABEL.padX) to a 4px step; height fixed;
    //   • sprite keeps the legacy px→world ratio (14 world units over 128px
    //     — 512px landed on exactly 56 wide as before), so glyph SIZE is
    //     byte-stable and short names lose only transparent margin;
    //   • cap law: a label never outgrows LABEL.maxCanvasW (1024px = 112
    //     world units ≈ 2.8 cells); past it the FONT shrinks to fit instead
    //     of the sprite ballooning across the board (floor minFontPx keeps
    //     glyphs readable).
    _makeLabel(text) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.height = LABEL.canvasH;
        canvas.width = LABEL.maxCanvasW; // provisional — measured size assigned below
        const ctx = canvas.getContext('2d');
        const measure = (fontPx) => {
            ctx.font = `bold ${fontPx}px -apple-system, sans-serif`;
            return ctx.measureText(text).width + LABEL.padX;
        };
        let fontPx = LABEL.fontPx;
        let w = measure(fontPx);
        if (w > LABEL.maxCanvasW) {
            fontPx = Math.max(LABEL.minFontPx, Math.floor(fontPx * LABEL.maxCanvasW / w));
            w = LABEL.maxCanvasW;
        }
        canvas.width = Math.ceil(w / 4) * 4;
        // Assigning canvas.width RESETS the 2D context state — re-apply the
        // measured font before painting.
        ctx.font = `bold ${fontPx}px -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        // P1-05: backing plate under the glyphs (one plate law, all surfaces).
        drawLabelPlate(ctx, {
            centerX: canvas.width / 2,
            textHalfWidth: ctx.measureText(text).width / 2,
            canvasWidth: canvas.width,
            canvasHeight: LABEL.canvasH,
        });
        ctx.strokeText(text, canvas.width / 2, LABEL.canvasH / 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, canvas.width / 2, LABEL.canvasH / 2);
        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 4;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
        sprite.scale.set((LABEL.worldH * canvas.width) / LABEL.canvasH, LABEL.worldH, 1);
        sprite.renderOrder = 999; // just under the fog volume so fogged labels are covered
        sprite.userData.isTokenLabel = true;
        // Test/probe seam: canvas pixels are not assertable (jsdom has no 2D
        // context, and the live __map3d lane reads userData), so the rendered
        // label TEXT is stamped here — the last-known suite pins wording
        // through it.
        sprite.userData.labelText = text;
        sprite.visible = this.showLabels;
        return sprite;
    }

    // ---- textures / assets ------------------------------------------------------
    _loadFlameTexture() {
        if (this._flameTex) return Promise.resolve(this._flameTex);
        const url = getAssetUrl('flame_tex.png');
        if (!url) return Promise.resolve(null);
        const THREE = this.THREE;
        return new Promise((resolve) => {
            this.textureLoader.load(url, (t) => {
                t.colorSpace = THREE.SRGBColorSpace;
                t.anisotropy = 8;
                this._sharedTextures.add(t);
                this._flameTex = t;
                resolve(t);
            }, undefined, () => resolve(null));
        });
    }

    _loadAsset(type) {
        if (this._assetCache[type]) return this._assetCache[type];
        const url = getAssetUrl(`${type}.glb`);
        if (!url) return Promise.resolve(null);
        this._assetCache[type] = new Promise((resolve) => {
            this.gltfLoader.load(url, (gltf) => {
                gltf.scene.traverse((o) => {
                    if (!o.isMesh) return;
                    o.castShadow = true;
                    o.receiveShadow = true;
                    if (type === 'torch') {
                        const mats = Array.isArray(o.material) ? o.material : [o.material];
                        for (const m of mats) {
                            if (m && m.name === 'flame') {
                                if (this._flameTex) {
                                    m.map = this._flameTex;
                                    m.emissiveMap = this._flameTex;
                                    m.emissive.set(0xffffff);
                                }
                                m.emissiveIntensity = 1.5;
                            }
                        }
                    }
                });
                resolve(gltf.scene);
            }, undefined, () => resolve(null));
        });
        return this._assetCache[type];
    }

    // The cached prototype is never disposed; each placed item gets its own
    // geometry/material copies so per-build disposal never breaks the cache.
    // Each lane tags its own census entry so _buildPlacedItems stays branch-free.
    _cloneAsset(proto, type) {
        const clone = proto.clone(true);
        clone.traverse((o) => {
            if (!o.isMesh) return;
            if (o.geometry) o.geometry = o.geometry.clone();
            if (Array.isArray(o.material)) {
                o.material = o.material.map((m) => m.clone());
            } else if (o.material) {
                o.material = o.material.clone();
            }
        });
        clone.userData.census = { kind: 'item', type };
        return clone;
    }

    _fallbackBox(type) {
        const THREE = this.THREE;
        const two = TWO_CELL.has(type);
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(two ? 2 * 0.8 : 0.8, 0.7, 0.8),
            new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 }));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.census = { kind: 'fallback' };
        return mesh;
    }

    _loadTexture(url) {
        if (this._textureCache[url]) return this._textureCache[url];
        const THREE = this.THREE;
        this._textureCache[url] = new Promise((resolve) => {
            this.textureLoader.load(url,
                (tex) => {
                    tex.colorSpace = THREE.SRGBColorSpace;
                    tex.anisotropy = 8;
                    this._sharedTextures.add(tex);
                    resolve(tex);
                },
                undefined,
                () => resolve(null));
        });
        return this._textureCache[url];
    }

    // P1-08: authored texture-kit sets from public/models/textures (generated
    // by scripts/generate-stone-textures.mjs, committed + offline). diffuse is
    // sRGB; normal and roughness stay LINEAR — tagging them sRGB would wash the
    // relief and bend the roughness curve.
    _loadTextureSet(base) {
        this._assetSets = this._assetSets || {};
        if (this._assetSets[base]) return this._assetSets[base];
        const THREE = this.THREE;
        const load = (slot, srgb) => new Promise((resolve) => {
            // Headless builds carry no loader — honest refusal, loud line, the
            // surface keeps its procedural/rock lane (no silent fabrication).
            if (!this.textureLoader) {
                console.error(`[map3dScene] no texture loader — "${base}_${slot}" unavailable; surface keeps its procedural/rock lane`);
                resolve(null);
                return;
            }
            this.textureLoader.load(`/models/textures/${base}_${slot}.png`, (tex) => {
                tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
                tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
                tex.anisotropy = 8;
                this._sharedTextures.add(tex);
                resolve(tex);
            }, undefined, () => {
                console.error(`[map3dScene] texture set "${base}" slot "${slot}" failed to load — that surface keeps its procedural/rock lane`);
                resolve(null);
            });
        });
        this._assetSets[base] = Promise.all([
            load('diffuse', true), load('normal', false), load('roughness', false),
        ]).then(([diffuse, normal, roughness]) => ({ diffuse, normal, roughness }));
        return this._assetSets[base];
    }

    // Dungeon stone wall texture (rock_wall, PolyHaven CC0). diffuse drives colour,
    // nor_gl gives the rough surface relief, roughness keeps it matte.
    _loadWallTextures() {
        if (this._wallTex) return Promise.resolve(this._wallTex);
        const diffuseUrl = getAssetUrl('rock_wall_diffuse.jpg');
        const normalUrl = getAssetUrl('rock_wall_normal.png');
        const roughnessUrl = getAssetUrl('rock_wall_roughness.jpg');
        if (!diffuseUrl) return Promise.resolve(null);
        const load = (url, srgb) => new Promise((res) => {
            if (!url) {
                res(null);
                return;
            }
            this.textureLoader.load(url, (t) => {
                if (srgb) t.colorSpace = this.THREE.SRGBColorSpace;
                t.anisotropy = 8;
                t.wrapS = t.wrapT = this.THREE.RepeatWrapping;
                t.repeat.set(1, 2);
                this._sharedTextures.add(t);
                res(t);
            }, undefined, () => res(null));
        });
        return Promise.all([
            load(diffuseUrl, true),
            load(normalUrl, false),
            load(roughnessUrl, false),
        ]).then(([diffuse, normal, roughness]) => {
            this._wallTex = { diffuse, normal, roughness };
            return this._wallTex;
        });
    }

    // Apply the cached stone texture to a standard material (wall cells + door header).
    // Clones the textures so each surface can pick a repeat that matches its face size.
    _applyWallTexture(mat, repeat = [1, 2]) {
        if (!this._wallTex || !this._wallTex.diffuse) return;
        const clone = (src) => {
            if (!src) return null;
            const c = src.clone();
            c.wrapS = c.wrapT = this.THREE.RepeatWrapping;
            c.repeat.set(repeat[0], repeat[1]);
            c.needsUpdate = true;
            return c;
        };
        mat.map = clone(this._wallTex.diffuse);
        mat.color.set(0xffffff);
        if (this._wallTex.normal) mat.normalMap = clone(this._wallTex.normal);
        if (mat.normalMap) mat.normalScale.set(1, 1);
        if (this._wallTex.roughness) mat.roughnessMap = clone(this._wallTex.roughness);
        if (mat.roughnessMap) mat.roughness = 1.0;
        mat.needsUpdate = true;
    }

    // ---- build ------------------------------------------------------------------
    _disposeObject(obj) {
        obj.traverse((o) => {
            if (o.geometry) o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
            for (const m of mats) {
                for (const key of MATERIAL_TEXTURE_KEYS) {
                    const t = m[key];
                    if (t && !this._sharedTextures.has(t)) t.dispose();
                }
                m.dispose();
            }
        });
    }

    clearMap() {
        if (this.mapGroup) {
            this._disposeObject(this.mapGroup);
            this.scene.remove(this.mapGroup);
        }
        this.mapGroup = new this.THREE.Group();
        this.scene.add(this.mapGroup);
        this.wallMat = null;
        // Phase-1 lane refs die with the old mapGroup's children.
        this._gridHelper = null;
        this._gridLattice = null;
        this._hoverMesh = null;
        this._hoverCellKey = null;
        this._coordGroup = null;
        // The token registry dies with its groups (a rebuild re-diffs from
        // empty; the component's updateTokens effect re-seeds them).
        this._tokenGroups.clear();
        // The torch-flicker registry dies with its lights (a rebuild re-mints
        // them in _buildPointLights) — the loop must not modulate disposed
        // objects between clearMap and the next build.
        this._stopTorchFlicker();
        this._torchFlicker = [];
        // The wand cursor dies with the board it pointed at (a rebuild
        // repositions the floor; the component's next hover re-feeds it).
        this._clearOverlayPreview();
    }

    // Resolves `true` ONLY when this generation fully populated the scene.
    // Renderer-less, superseded (a newer buildGen started), and disposed
    // builds resolve `false` — the Map3D dev-handle readiness gate mounts
    // globalThis.__map3d only after the first `true` (run BF 2026-12-06:
    // pre-build census reads must be an honest absence, never an all-zero
    // census that masquerades as an empty board).
    async buildMap(data) {
        if (!this.renderer) return false;
        const gen = ++this.buildGen;
        const {
            gridSize, walls, items, fog, isLocalhost,
            npcImages, bgFill, floorStyle, wallStyle, lastKnown, monsters,
            sceneKind, sceneArt,
        } = data;
        this.gridSize = gridSize;
        this.half = (gridSize * CELL_SIZE) / 2;
        // Ship-deck scenes: tokens ride the DECK, not the water-plane floor
        // (owner 2026-12-31: avatars were below the deck). Grounded boards keep
        // y=0 byte-identical.
        this.tokenBaseY = sceneKind === 'shipDeck' ? SHIP_DECK_TOP_CELLS * CELL_SIZE : 0;
        this._shipSceneArt = sceneKind === 'shipDeck' ? sceneArt : null;
        this.clearMap();
        await this._loadWallTextures();
        // P1-08: the authored floor/masonry kit loads with the rock triple so
        // the build lanes below always find it (or its honest fallback).
        // P1-11: outdoor_ground joins the ride — the mint-map floor tint.
        const [floorSet, masonrySet, outdoorSet] = await Promise.all([
            this._loadTextureSet('floor_flagstone'),
            this._loadTextureSet('wall_masonry'),
            this._loadTextureSet('outdoor_ground'),
        ]);
        this._floorTexSet = floorSet;
        this._masonryTexSet = masonrySet;
        this._outdoorGroundSet = outdoorSet;
        await this._loadFlameTexture();
        if (gen !== this.buildGen || this.disposed) return false;
        this._buildFloorAndGrid(gridSize, bgFill, floorStyle);
        const effectiveWalls = computeEffectiveWalls(walls, items);
        this._buildWalls(effectiveWalls, fog, isLocalhost, wallStyle);
        await this._buildShipDeck(sceneKind, sceneArt, gen);
        if (gen !== this.buildGen || this.disposed) return false;
        await this._buildPlacedItems(items, fog, isLocalhost, gen);
        if (gen !== this.buildGen || this.disposed) return false;
        this._buildNpcs({ items, fog, isLocalhost, npcImages, gen, monsters });
        this._buildLastKnownTokens({ items, fog, isLocalhost, lastKnown, monsters });
        this._buildPointLights(items, fog, isLocalhost);
        this._buildFog(fog, isLocalhost);
        // Coords labels ride the build lane (they scale with gridSize); the
        // toggle state is component-held and re-applied here after every
        // rebuild (clearMap disposed the old group).
        if (this.coordsMode) this._buildCoordLabels();
        this._frameCamera(gridSize);
        return true;
    }

    // Census traversal helpers (extracted out of getCensus's inline visit to
    // keep it under the complexity ratchet): one bucket rule per method, the
    // recursion lives in ONE place.
    // A fog-culled token is not live-visible: skip its WHOLE subtree (token +
    // footprint + monogram) so the players bucket keeps its live-visible law
    // now that the patch lane keeps the group alive and flips .visible instead
    // of removing it.
    _visitCensus(census, obj) {
        const tag = obj.userData.census;
        if (tag && tag.kind === 'players' && obj.visible === false) return;
        if (tag) this._countTagged(census, obj, tag);
        // _makeAvatar discs are token CHILDREN (added async once the texture
        // resolves), so a top-level pass can never see them — recurse into
        // every branch (the graph is small; this stays a traversal, never a
        // parallel bookkeeping mirror).
        for (const child of obj.children) this._visitCensus(census, child);
    }

    _countTagged(census, obj, tag) {
        if (tag.kind === 'item') {
            census.items[tag.type] = (census.items[tag.type] || 0) + 1;
            return;
        }
        if (tag.kind === 'avatar') {
            // Art-presence lane (backlog 2026-11-11 IE): read the live
            // material, not a build-time flag — a disc counts as textured
            // only when its map carries a resolved image.
            census.avatars += 1;
            const map = obj.material && obj.material.map;
            if (map && map.image) census.textured += 1;
            return;
        }
        if (tag.kind === 'lastKnown') {
            this._countLastKnown(census, obj, tag);
            return;
        }
        census[tag.kind] += tag.count ?? (obj.isInstancedMesh ? obj.count : 1);
    }

    _countLastKnown(census, obj, tag) {
        // Last-seen ghost lane: count + a live-material dim proof, mirroring
        // the avatar/textured split (reads the scene, never a build-time flag)
        // so a future ride can prove the muted face without pixels. The cell
        // memory (pin-law proof without pixels) reads off the live tag.
        census.lastKnown += 1;
        census.lastKnownCells.push(tag.cell);
        const meshes = obj.children.filter((o) => o.isMesh && o.material);
        if (meshes.length && meshes.every((o) => o.material.transparent
            && o.material.opacity === HIDDEN_MARKER_OPACITY)) {
            census.lastKnownDimmed += 1;
        }
    }

    // Dev-only automation handle (backlog 2026-11-10 HD): a machine-readable
    // census of the LIVE scene graph — every mesh-bearing lane tags its
    // object with userData.census at build time (token-nested avatar discs
    // included, backlog 2026-11-11 IE), so this read is a traversal of the
    // whole graph, never a parallel bookkeeping mirror that could go stale.
    // Map3D.jsx exposes it as globalThis.__map3d behind import.meta.env.DEV,
    // mounted only after the first successful buildMap (see buildMap's
    // boolean contract above).
    getCensus() {
        const census = {
            gridSize: this.gridSize ?? 0,
            walls: 0,
            floor: 0,
            grid: 0,
            players: 0,
            npcs: 0,
            monsters: 0,
            lastKnown: 0,
            lastKnownDimmed: 0,
            lastKnownCells: [],
            avatars: 0,
            textured: 0,
            fallback: 0,
            // P1-07: monogram fallback faces currently standing (tokens whose
            // art has not resolved) — the census fallback branch seeds keys
            // from this literal, an unknown kind would NaN the object.
            tokenMonogram: 0,
            torchLights: 0,
            // P1-03 follow-up: the additive flame-glow billboards (one per
            // torch/firepit light, same toggle tag). Headless builds never
            // load the flame texture, so this bucket reads 0 off-WGL.
            torchGlow: 0,
            fogCells: 0,
            overlays: 0,
            // Phase-1 readability lanes (plan 3d-gameplay.md): hover highlight,
            // edge coordinate digits, per-token cell footprints, ruler lane.
            // Unknown kinds NaN this object, so every tagged kind gets a seed.
            hoverCell: 0,
            coordLabel: 0,
            tokenFootprint: 0,
            // Phase 6 flight: the amber altitude drop-line (airborne tokens
            // only — 0 on a grounded board, the honest absence face).
            altitudeDropLine: 0,
            gridLattice: 0,
            selectionRing: 0,
            reachableCell: 0,
            rulerLine: 0,
            rulerPoint: 0,
            rulerLabel: 0,
            // Phase-3 wand lane: the ghost placement cursor (0 at rest).
            overlayPreview: 0,
            items: {},
        };
        const visit = (obj) => this._visitCensus(census, obj);
        if (this.mapGroup) this.mapGroup.children.forEach(visit);
        if (this.overlayGroup) this.overlayGroup.children.forEach(visit);
        if (this.rulerGroup) this.rulerGroup.children.forEach(visit);
        if (this.selectionGroup) this.selectionGroup.children.forEach(visit);
        if (this.previewGroup) this.previewGroup.children.forEach(visit);
        return census;
    }

    // Additive sub-layer patch: disposes and rebuilds ONLY the spell-overlay
    // volumes in overlayGroup (never mapGroup, never the camera). Safe to call
    // on every SSE overlay tick. No-op until the first buildMap has sized the
    // grid (Map3D re-runs this effect when mapData arrives).
    updateSpellOverlays(overlays) {
        if (!this.renderer || !this.overlayGroup || this.gridSize === undefined) return;
        for (const child of [...this.overlayGroup.children]) {
            this.overlayGroup.remove(child);
            this._disposeObject(child);
        }
        for (const overlay of overlays || []) {
            const group = createOverlayGroup(this.THREE, overlay, this.cellX(overlay.startGridX), this.cellZ(overlay.startGridY));
            if (group) {
                group.userData.census = { kind: 'overlays' };
                this.overlayGroup.add(group);
            }
        }
    }

    // Wand placement cursor (plan 3d-gameplay Phase 3): preview =
    // { shape, params, cell, angle } | null. The ghost tint rides the row's
    // own hue at a readable alpha (the committed 0.07 fill is invisible as a
    // hover cursor). DEDUPED on a serialized value key — the component's hover
    // lane fires per pointermove, so only a real cell/angle/param change may
    // rebuild the volume. Elevation flows through params.heightFt, so the
    // cursor floats live while the Elevation field is typed.
    setOverlayPreview(preview) {
        if (!this.renderer || !this.previewGroup || this.gridSize === undefined) return;
        const key = preview
            ? JSON.stringify([preview.shape, preview.params, preview.cell, preview.angle])
            : null;
        if (key === this._previewKey) return;
        this._clearOverlayPreview();
        this._previewKey = key;
        if (!preview) return;
        const row = {
            ...preview.params,
            shape: preview.shape,
            angle: preview.angle,
            color: ghostOverlayColor(preview.params.color),
        };
        const group = createOverlayGroup(this.THREE, row, this.cellX(preview.cell.gridX), this.cellZ(preview.cell.gridY));
        if (group) {
            group.userData.census = { kind: 'overlayPreview' };
            this.previewGroup.add(group);
        }
    }

    // Dispose the cursor volume and reset the dedup key (clearMap calls this so
    // a structural rebuild never leaves a cursor pointing at a board that just
    // moved; the component's next hover re-feeds it).
    _clearOverlayPreview() {
        this._previewKey = null;
        if (!this.previewGroup) return;
        for (const child of [...this.previewGroup.children]) {
            this.previewGroup.remove(child);
            this._disposeObject(child);
        }
    }

    // Flagstone floor (map-visual-polish Phase 2 item 13): the void-black
    // floor was the audit's biggest indoor finding — furniture floated in a
    // black pit. Pure-pixel DataTexture (NO canvas: the census/overlays lanes
    // stub getContext without a 2D API, and a DataTexture is unit-testable as
    // bytes). Cell-aligned stones with 2px mortar read as flagstones on the
    // table; the 2D board carries the same language as an SVG pattern.
    _buildFloorAndGrid(gridSize, bgFill, floorStyle) {
        const THREE = this.THREE;
        const size = gridSize * CELL_SIZE;
        const bg = new THREE.Color(bgFill || '#1a1a1a');
        this.scene.background = bg;
        // Room mood (item 13): a gentle depth fog in the board's own tone —
        // far corners sink into the dark instead of ending on the void. Near
        // sits beyond the whole board at default framing AND at max dolly-out
        // (only a mild wash there), so gameplay stays crisp.
        this.scene.fog = new THREE.Fog(bg, size * 2.2, size * 5);
        const material = new THREE.MeshStandardMaterial({ color: bg, roughness: 1 });
        if (!bgFill) {
            // Authored style rides the same content-wins law as 2D: known set
            // only, junk/absent renders the stone face.
            const style = knownFloorStyle(floorStyle) || 'stone';
            const set = this._floorTexSet;
            if (style === 'stone' && set && set.diffuse) {
                // P1-08: the authored flagstone kit replaces the procedural
                // DataTexture for the stone face. One tile = 4×4 cells — the
                // old lane's repeat law kept for scale parity. Clones per build
                // (repeat varies with gridSize); the clear lane disposes them.
                const apply = (src) => {
                    const c = src.clone();
                    c.wrapS = c.wrapT = THREE.RepeatWrapping;
                    c.repeat.set(gridSize / FLOOR_TILE_CELLS, gridSize / FLOOR_TILE_CELLS);
                    c.needsUpdate = true;
                    return c;
                };
                material.map = apply(set.diffuse);
                material.normalMap = set.normal ? apply(set.normal) : null;
                material.roughnessMap = set.roughness ? apply(set.roughness) : null;
                material.color.set(0xffffff);
                if (material.normalMap) material.normalScale.set(0.7, 0.7);
                material.roughness = 1;
            } else {
                // Non-stone authored styles (and the kit-unavailable fallback)
                // keep the procedural lane — it renders every style honestly.
                const { width, height, data } = flagstonePixels(style);
                const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
                // One texture tile = 4×4 cells; repeat so each cell keeps a stone.
                tex.repeat.set(gridSize / FLOOR_TILE_CELLS, gridSize / FLOOR_TILE_CELLS);
                tex.anisotropy = 8;
                tex.needsUpdate = true;
                material.map = tex;
                material.color.set(0xffffff);
                material.roughness = 0.95;
            }
        } else if (this._outdoorGroundSet && this._outdoorGroundSet.diffuse) {
            // P1-11: minted encounter floors (bgFill carriers) wear the
            // grayscale outdoor-ground kit TINTED by the biome bgFill —
            // material color × map keeps the biome hue and adds tonal
            // patchiness + undulation. One tile per 8 cells. The kit-unavailable
            // path keeps the flat fill (the _loadTextureSet lane already logged
            // its refusal — no silent fabrication here either).
            const set = this._outdoorGroundSet;
            const rep = Math.max(1, Math.round(gridSize / 8));
            const apply = (src) => {
                const c = src.clone();
                c.wrapS = c.wrapT = THREE.RepeatWrapping;
                c.repeat.set(rep, rep);
                c.needsUpdate = true;
                return c;
            };
            material.map = apply(set.diffuse);
            material.normalMap = set.normal ? apply(set.normal) : null;
            if (material.normalMap) material.normalScale.set(0.45, 0.45);
            material.roughnessMap = set.roughness ? apply(set.roughness) : null;
            material.roughness = 1;
        }
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        floor.userData.census = { kind: 'floor' };
        this.mapGroup.add(floor);
        const grid = new THREE.GridHelper(size, gridSize, 0x3d3d3d, 0x2b2b2b);
        grid.position.y = 0.4;
        grid.userData.census = { kind: 'grid' };
        this.mapGroup.add(grid);
        this._gridHelper = grid;
        this._applyGridIntensity();
        // The explicit-ON lattice face: merged thick quads (WebGL ignores
        // linewidth), hidden unless the Grid button or move-mode emphasis
        // asks for it. The 1px GridHelper above keeps the whisper face only.
        this._gridLattice = new THREE.Mesh(
            gridLatticeGeometry(THREE, size, gridSize, CELL_SIZE * GRID_LATTICE_WIDTH_CELLS),
            new THREE.MeshBasicMaterial({
                color: GRID_STRONG_COLOR, transparent: true, opacity: 0.95,
                side: THREE.DoubleSide, depthWrite: false,
            }));
        this._gridLattice.rotation.x = -Math.PI / 2;
        this._gridLattice.position.set(-this.half, 0.45, this.half);
        this._gridLattice.visible = false;
        this._gridLattice.userData.census = { kind: 'gridLattice' };
        this.mapGroup.add(this._gridLattice);
        // Hover cell highlight (Phase 1): the cell frame that tracks the
        // pointer across the floor — the "which square am I on" answer while
        // orbiting, not just top-down.
        this._hoverMesh = this._makeCellFrame(0x7fd4ff, 0.85, 1, 4);
        this._hoverMesh.visible = false;
        this._hoverMesh.userData.census = { kind: 'hoverCell' };
        this.mapGroup.add(this._hoverMesh);
    }

    // Mirrors GridAndWalls.jsx: fogged wall cells are hidden from players.
    // BUILT style: the classic flush masonry boxes. CAVERN style (owner
    // 2026-12-26 + same-day rework): the SAME silhouette the 2D board traces
    // (services/maps/cavernContours.js) extruded into one organic rock mass
    // per connected wall mass — rooms cut as voids — so top-down 3D reads
    // exactly like the 2D cavern and angled views read as rough rock, never
    // as a field of rectangles.
    _buildWalls(walls, fog, isLocalhost, wallStyle) {
        const THREE = this.THREE;
        const unique = Array.from(new Set(walls || [])).filter((key) => isLocalhost || !fog.has(key));
        if (!unique.length) return;
        const mat = new THREE.MeshStandardMaterial({ color: COLORS.wall, roughness: 0.92 });
        this._applyWallTexture(mat);
        // P1-06b: stronger per-pixel relief — the photo diffuse alone reads
        // painted at board zoom; the normal map carries the gravel.
        if (mat.normalMap) mat.normalScale.set(1.5, 1.5);
        this.wallMat = mat;
        if (knownWallStyle(wallStyle) === 'cavern') {
            this._buildCavernWalls(unique, mat);
            return;
        }
        // P1-08: built walls read as ASHLAR MASONRY, not raw rock — the kit's
        // masonry triple replaces the rock photo on the box faces (cavern above
        // keeps the rock photo; its organic mass is the rock story).
        const masonry = this._masonryTexSet;
        if (masonry && masonry.diffuse) {
            const apply = (src) => {
                const c = src.clone();
                c.wrapS = c.wrapT = THREE.RepeatWrapping;
                // (1,1): the kit texture carries 8 brick courses — at (1,2) the
                // bricks rendered ~0.06 cell and read as fine mesh on the wall
                //-cell tops; (1,1) lands them at ~0.6 cell, masonry at play zoom.
                c.repeat.set(1, 1);
                c.needsUpdate = true;
                return c;
            };
            mat.map = apply(masonry.diffuse);
            mat.normalMap = masonry.normal ? apply(masonry.normal) : null;
            mat.roughnessMap = masonry.roughness ? apply(masonry.roughness) : null;
            mat.color.set(0xffffff);
            if (mat.normalMap) mat.normalScale.set(0.7, 0.7);
            mat.needsUpdate = true;
        } else {
            console.error('[map3dScene] masonry texture set unavailable — built walls keep the rock photo');
        }
        const geo = new THREE.BoxGeometry(CELL_SIZE, WALL_H, CELL_SIZE);
        const inst = new THREE.InstancedMesh(geo, mat, unique.length);
        const m = new THREE.Matrix4();
        unique.forEach((key, i) => {
            const [gx, gy] = key.split(',').map(Number);
            m.setPosition(this.cellX(gx), WALL_H / 2, this.cellZ(gy));
            inst.setMatrixAt(i, m);
        });
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.userData.census = { kind: 'walls' };
        this.mapGroup.add(inst);
    }

    // Cavern wall mass: contour loops (2D svg space) → THREE shapes with the
    // room holes attached → extruded up WALL_H. Winding pairing is two-pass
    // (order-independent): a hole loop winds OPPOSITE its container, so each
    // loop binds to the NEAREST (smallest-area) opposite-winding loop that
    // contains it — an island's hole binds to its island, never to the outer
    // mass across the room. UVs scale by CELL_SIZE so the rock photo tiles
    // one texture per cell, matching the box faces' density. The census wall
    // count rides ONE mesh's tag (getCensus sums tag.count across meshes).
    _buildCavernWalls(wallKeys, mat) {
        const THREE = this.THREE;
        const loops = buildCavernLoops(wallKeys, this.gridSize);
        if (!loops.length) return;
        const signedArea = (pts) => {
            let a = 0;
            for (let i = 0; i < pts.length; i += 1) {
                const [x1, y1] = pts[i];
                const [x2, y2] = pts[(i + 1) % pts.length];
                a += x1 * y2 - x2 * y1;
            }
            return a / 2;
        };
        const contains = (pts, [px, py]) => {
            let inside = false;
            for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
                const [xi, yi] = pts[i];
                const [xj, yj] = pts[j];
                if ((yi > py) !== (yj > py)
                    && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
            }
            return inside;
        };
        const areas = loops.map(signedArea);
        const n = loops.length;
        // hostOf[i]: the nearest opposite-winding loop containing loop i, or
        // -1 when loop i is an outer silhouette.
        const hostOf = new Array(n).fill(-1);
        for (let i = 0; i < n; i += 1) {
            if (areas[i] === 0) continue;
            let best = -1;
            for (let j = 0; j < n; j += 1) {
                if (j === i || areas[j] === 0) continue;
                if (Math.sign(areas[j]) === Math.sign(areas[i])) continue;
                if (!contains(loops[j], loops[i][0])) continue;
                if (best === -1 || Math.abs(areas[j]) < Math.abs(areas[best])) best = j;
            }
            hostOf[i] = best;
        }
        const bodies = [];
        const bodyByLoop = new Map();
        // Scene space is CENTERED (cellX/cellZ subtract this.half); the
        // contour loops are raw SVG world coords (0..gridSize*CELL_SIZE) —
        // shift both axes so the extruded mass lands on the floor.
        const toVec2 = ([x, y]) => new THREE.Vector2(x - this.half, y - this.half);
        // Winding law: three.js triangulation wants the outer contour CCW and
        // holes CW (math orientation, positive shoelace). The marching-squares
        // loops arrive in whatever winding the table produced — orient each
        // loop to its role before building the shape/holes.
        const oriented = (pts, wantCCW) => ((signedArea(pts) > 0) === wantCCW ? pts : [...pts].reverse());
        loops.forEach((loop, i) => {
            if (areas[i] === 0 || hostOf[i] !== -1) return;
            const body = new THREE.Shape(oriented(loop, true).map(toVec2));
            bodyByLoop.set(i, body);
            bodies.push(body);
        });
        loops.forEach((loop, i) => {
            if (hostOf[i] === -1) return;
            const host = bodyByLoop.get(hostOf[i]);
            // Holes ride the SHAPE itself (shape.holes) — ExtrudeGeometry
            // reads them from there, never from a side array.
            if (host) host.holes.push(new THREE.Path(oriented(loop, false).map(toVec2)));
        });
        bodies.forEach((shape, bi) => {
            const geo = new THREE.ExtrudeGeometry(shape, { depth: WALL_H, bevelEnabled: false, steps: 1 });
            const uv = geo.attributes.uv;
            for (let i = 0; i < uv.count; i += 1) {
                uv.setXY(i, uv.getX(i) / CELL_SIZE, uv.getY(i) / CELL_SIZE);
            }
            uv.needsUpdate = true;
            // Extrusion runs +Z in shape space; rotate so it rises along +Y
            // (shape y → world z keeps the 2D orientation) and seat the base
            // a hair ABOVE the floor plane: a coplanar bottom cap z-fights
            // the floor mesh and flickers through the room holes from
            // top-down (cavern 3D QA 2026-12-26). 0.5 units = 1.25% of a
            // cell — invisible from every angle, shadows hide it.
            geo.rotateX(Math.PI / 2);
            geo.translate(0, WALL_H + 0.5, 0);
            // P1-06: [cap, side] material pair — ExtrudeGeometry puts the caps
            // in group 0 and ALL side faces in group 1 (boundary rim AND the
            // hole walls around every room). Pass 2 (owner): the sides are rock
            // IN SHADOW, not void — clone the rock material and darken its color
            // so every side face keeps rock hue; the boundary rim still recedes
            // as a plinth because it catches no torch light.
            // Pass 3 (owner: "black, not rock"): albedo multipliers can't help —
            // side faces are VERTICAL under the signed-off dim fill, so they
            // only ever catch ambient + half-hemisphere and crush to black at
            // any albedo. A small emissive floor in the rock hue acts as constant
            // bounce light: vertical faces read rock-in-shadow while torch pools
            // and the sunlit caps still carry the contrast.
            // The emissive HUE rides COLORS.wall (the rock base) — mat.color is
            // white here because the rock PHOTO carries the tint; multiplying it
            // would emit white (pass 4 mistake).
            // 0.18 (pass 6): a constant emissive floor flattens the diffuse
            // photo's contrast ratio — at 0.35 the side faces read as smooth
            // painted grey. 0.18 keeps rock-in-shadow hue while letting the
            // texture's own light/dark grain show through.
            const sideMat = mat.clone();
            sideMat.emissive = new THREE.Color(COLORS.wall).multiplyScalar(0.18);
            sideMat.emissiveIntensity = 1;
            if (sideMat.normalMap) sideMat.normalScale.set(1.5, 1.5);
            const mesh = new THREE.Mesh(geo, [mat, sideMat]);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.userData.census = bi === 0
                ? { kind: 'walls', count: wallKeys.length }
                : { kind: 'walls', count: 0 };
            this.mapGroup.add(mesh);
        });
    }

    // World position/rotation for a placed prop. Two-cell props extend from the
    // anchor cell toward +X (east) or +Y (south), matching the 2D map regardless
    // of the 180/270 "flip" of the rotation. Wall-mounted props (torch sconce,
    // bookshelf) sit flush against the wall their back faces, moving to a new
    // wall as they rotate (rotation about the cell center).
    _placePlacedItem(mesh, item) {
        const rot = (item.rotation || 0) * Math.PI / 180;
        mesh.scale.setScalar(CELL_SIZE);
        let x = this.cellX(item.gridX);
        let z = this.cellZ(item.gridY);
        if (TWO_CELL.has(item.type)) {
            const isVertical = ((item.rotation || 0) % 180) === 90;
            if (isVertical) z += 0.5 * CELL_SIZE;
            else x += 0.5 * CELL_SIZE;
        }
        if (item.type === 'torch' || item.type === 'bookshelf') {
            const offset = (item.type === 'torch' ? TORCH_WALL_OFFSET : BOOKSHELF_WALL_OFFSET) * CELL_SIZE;
            const bx = item.type === 'torch' ? -Math.cos(rot) : Math.sin(rot);
            const bz = item.type === 'torch' ? -Math.sin(rot) : -Math.cos(rot);
            x += bx * offset;
            z += bz * offset;
        }
        mesh.position.set(x, item.type === 'torch' ? TORCH_MOUNT_Y : 0, z);
        mesh.rotation.y = -rot + (item.open ? Math.PI / 2 : 0);
    }

    // P1-11: the species prototype group (cached per scene; NEVER added to
    // mapGroup, so _disposeObject never touches it — each placed item clones
    // geometry + materials via _cloneAsset, the _cloneAsset precedent).
    // Settlement-unit scale (~2.2 tallest); _buildPlacedItems scales to cell.
    _speciesProto(type) {
        this._speciesProtos = this._speciesProtos || {};
        if (this._speciesProtos[type]) return this._speciesProtos[type];
        const THREE = this.THREE;
        const def = PROP_SPECIES[type];
        const group = new THREE.Group();
        const add = (geo, color) => {
            const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
                color, roughness: 0.9, flatShading: true,
            }));
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
        };
        if (type === 'spruce') add(createSpruceGeometry(THREE), def.color);
        else if (type === 'pine') add(createPineGeometry(THREE), def.color);
        else if (type === 'oak' || type === 'maple') {
            const { trunk, crown } = createBroadleafGeometries(THREE);
            add(trunk, def.trunk);
            add(crown, def.color);
        } else if (type === 'willow') {
            const { trunk, crown } = createWillowGeometries(THREE);
            add(trunk, def.trunk);
            add(crown, def.color);
        } else if (isSeaItem(type)) {
            // Underwater-encounters Phase 1: multi-part sea species (each part
            // carries its own color — coral/wreck are not single-tone).
            for (const part of createSeaItemGeometries(THREE, type)) add(part.geo, part.color);
        } else {
            // boulderA / boulderB — the two baked rock shapes (settlement seeds).
            add(createRockGeometry(THREE, type === 'boulderA' ? 401 : 457), def.color);
        }
        this._speciesProtos[type] = group;
        return group;
    }

    // P1-11: the per-item gating law (creature tokens render as tokens;
    // secret doors are walls to players; fog visibility) — lifted out of
    // _buildPlacedItems so the dispatch loop stays under its ratchet.
    _shouldBuildItem(item, fog, isLocalhost) {
        if (isCreatureToken(item)) return false;
        if (item.type === 'secretDoor' && !isLocalhost) return false;
        return isItemVisible(item, fog, isLocalhost);
    }

    // P1-11: shared-kit species item — procedural clone (no GLB; the
    // fallback-box lane stays reserved for genuine ghost types).
    _placeSpeciesProp(item, isLocalhost) {
        const mesh = this._cloneAsset(this._speciesProto(item.type), item.type);
        this._placePlacedItem(mesh, item);
        // Settlement units → cell units (AFTER _placePlacedItem, which sets its
        // own CELL_SIZE scale): the tallest species (~2.2) lands at ~0.9 of a
        // cell width; rocks read at their baked size.
        mesh.scale.setScalar(CELL_SIZE * 0.42);
        if (isLocalhost && item.visible === false) this._setDimmed(mesh);
        this.mapGroup.add(mesh);
    }

    // Underwater-encounters Phase 2: the SHIP-DECK map-level prop — the SAME
    // Blender model that renders the 2D top-down sprite (scripts/map-art/
    // ship_deck.py) exported as a GLB (model once, sprite for 2D, GLB for 3D).
    // Mounted at the sceneArt box: the model is authored 1 unit = 1 cell, so
    // the placed-items scale law (scale.setScalar(CELL_SIZE)) applies verbatim.
    // glTF maps Blender +Y (the beam) to -Z, so the clone's Z scale is NEGATIVE
    // (DoubleSide materials keep the flipped winding lit correctly) and the
    // origin rides maxY cells up-board — together they put model beam rows back
    // on their board rows (tokens land ON the deck). X needs no flip (glTF x =
    // model x); the bow stays left.
    async _buildShipDeck(sceneKind, sceneArt, gen) {
        // Cleared FIRST: a rebuild onto a non-ship board must not leave the
        // previous scene's mesh pickable (_pickCellFromEvent raycasts it).
        this._shipMesh = null;
        if (sceneKind !== 'shipDeck' || !sceneArt || !sceneArt.image) return;
        const proto = await this._loadAsset('ship-galleon');
        // Supersession re-check (buildGen law, twin of _buildPlacedItems).
        if (gen !== this.buildGen || this.disposed) return;
        if (!proto) return;
        const mesh = this._cloneAsset(proto, 'ship-galleon');
        const THREE = this.THREE;
        mesh.scale.set(CELL_SIZE, CELL_SIZE, -CELL_SIZE);
        mesh.position.set(
            this.cellX(sceneArt.gridX - SHIP_ART_BOUNDS.minX) - CELL_SIZE / 2,
            0,
            this.cellZ(sceneArt.gridY) + SHIP_ART_BOUNDS.maxY * CELL_SIZE,
        );
        // Convention-independent centring (owner 2026-12-31: "centered on the
        // grid map"): glTF's axis convention bit this lane once already, so the
        // placement recentres from the MEASURED bounding box — the hull's
        // world-space centre lands on the board centre whatever way the loader
        // mapped the model's axes.
        mesh.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(mesh);
        mesh.position.x -= (box.min.x + box.max.x) / 2;
        mesh.position.z -= (box.min.z + box.max.z) / 2;
        mesh.traverse((o) => {
            if (!o.isMesh) return;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) if (m) m.side = THREE.DoubleSide;
        });
        mesh.userData.census = { kind: 'mapProp', type: 'ship-galleon' };
        this.mapGroup.add(mesh);
        this._shipMesh = mesh;
    }

    async _buildPlacedItems(items, fog, isLocalhost, gen) {
        for (const item of items || []) {
            if (!this._shouldBuildItem(item, fog, isLocalhost)) continue;
            // P1-11: shared-kit species render procedurally (no GLB art exists —
            // the fallback-box lane stays reserved for genuine ghost types).
            if (isPropSpecies(item.type)) {
                this._placeSpeciesProp(item, isLocalhost);
                continue;
            }
            const proto = await this._loadAsset(item.type);
            // Supersession re-check (buildGen law, twin of buildMap's stage
            // guards): a foreign whole-doc PUT adopted while this generation
            // awaited a cold asset load has already clearMap()-swapped
            // this.mapGroup — appending now would stack a duplicate mesh into
            // the NEWER generation (census {barrel: 2} for a one-barrel doc).
            if (gen !== this.buildGen || this.disposed) return;
            // Registered GLB types census under their own name (_cloneAsset
            // tags); unregistered types land in the single `fallback` bucket
            // (_fallbackBox tags) — the HD proof lane for ghost props.
            const mesh = proto ? this._cloneAsset(proto, item.type) : this._fallbackBox(item.type);
            if ((item.type === 'door' || item.type === 'secretDoor') && this.wallMat) {
                mesh.traverse((o) => {
                    if (o.isMesh && o.material && o.material.name === 'wallmatch') o.material = this.wallMat;
                });
            }
            this._placePlacedItem(mesh, item);
            if (isLocalhost && item.visible === false) this._setDimmed(mesh);
            this.mapGroup.add(mesh);
        }
    }

    // Dim a hidden (secret) item for the GM, like the 2D GM view — both ride
    // the shared HIDDEN_MARKER_OPACITY (config/mapConfig.js).
    _setDimmed(obj) {
        obj.traverse((o) => {
            if (o.isMesh && o.material) {
                const mats = Array.isArray(o.material) ? o.material : [o.material];
                for (const m of mats) {
                    m.transparent = true;
                    m.opacity = HIDDEN_MARKER_OPACITY;
                    m.depthWrite = false;
                }
            }
        });
    }

    // Size-aware token (owner request 2026-12-31): `spanCells` scales the WHOLE
    // token in all three dimensions with the creature's D&D size (the tokenSize
    // ladder — Tiny 0.5 … Gargantuan 4 cells per edge). The default 1 keeps
    // every player token and every 1-cell creature byte-identical.
    _makeToken(name, color, stroke, spanCells = 1) {
        const THREE = this.THREE;
        const g = new THREE.Group();
        // The span rides the group so the async avatar-swap lane (_attachAvatarSprite)
        // scales the arriving portrait without threading a parameter through it.
        g.userData.spanCells = spanCells;
        // Phase 6 flight (owner ruling 2026-12-31): the token SPLITS in two —
        // the FLOOR lane (ring + cell footprint, the Phase-1 cell anchor that
        // must survive orbit at ANY altitude) stays on the group at y≈0, and
        // the BODY lane (base puck + monogram/portrait + label) rides a
        // bodyGroup that _applyTokenAltitude lifts off the cell. Grounded
        // tokens are byte-identical: the bodyGroup sits at y 0.
        const bodyGroup = new THREE.Group();
        bodyGroup.userData.isTokenBody = true;
        g.add(bodyGroup);
        // P1-07 pass 2 (owner): the billboard portrait carries identity now, so
        // the cylinder is a base puck at HALF height (48 → 24); portrait and
        // label anchors follow the new top.
        const body = new THREE.Mesh(
            new THREE.CylinderGeometry(TOKEN_DISC_RADIUS * spanCells, TOKEN_DISC_RADIUS * spanCells, 24 * spanCells, 24),
            new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.85 }));
        body.position.y = 12 * spanCells;
        body.castShadow = true;
        bodyGroup.add(body);
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(TOKEN_DISC_RADIUS * spanCells - 2, TOKEN_DISC_RADIUS * spanCells, 28),
            new THREE.MeshBasicMaterial({ color: stroke, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.5;
        g.add(ring);
        // Phase-1 cell anchor: a square footprint ON the cell boundary (inset
        // 0 — inside the boundary the base puck's circle would hide it) so the
        // occupied cells read at ANY orbit angle — the billboard portrait can
        // lean (parallax), the footprint cannot. A sized token's footprint
        // spans its whole cell block (spanCells²); a 1-cell token keeps the
        // single-cell frame byte-identical. Airborne tokens keep it ON THE
        // FLOOR CELL (the anchor law): the drop-line lane below connects it to
        // the lifted body.
        const footprint = this._makeCellFrame(GRID_STRONG_COLOR, 0.8, 0, 3, spanCells);
        footprint.position.y = 0.6;
        footprint.userData.census = { kind: 'tokenFootprint' };
        g.add(footprint);
        // P1-07: monogram fallback face standing over the base — a token never
        // rides as a bare cylinder; arriving art swaps it via _attachAvatarSprite.
        const monogram = this._makeMonogram(name, stroke, spanCells);
        monogram.position.y = 46 * spanCells;
        bodyGroup.add(monogram);
        // Labels are always built; setToggles flips .visible so toggling
        // never needs a scene rebuild. The label PLATE keeps its owned cap-law
        // size (a nameplate is chrome, not avatar — the snug-canvas + maxCanvasW
        // readability law predates sizing); only its LIFT scales with the body.
        const label = this._makeLabel(name);
        label.position.y = 76 * spanCells;
        bodyGroup.add(label);
        return g;
    }

    // P1-07: designed fallback face — initial monogram on a dark disc with the
    // token's stroke ring, so art-less tokens still carry identity at play zoom.
    // `spanCells` scales the face with the sized token (default 1 — byte-identical).
    _makeMonogram(name, color, spanCells = 1) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        // P1-07: shared draw (services/maps/tokenMonogram.js) — tolerant of the
        // headless suites' partial canvas stubs; real contexts always draw.
        drawMonogramDisc(canvas.getContext('2d'), (name || '?').charAt(0), monogramRingHex(color));
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
        sprite.scale.set(44 * spanCells, 44 * spanCells, 1);
        sprite.userData.isTokenMonogram = true;
        sprite.userData.census = { kind: 'tokenMonogram' };
        return sprite;
    }

    // P1-07: art swap — the monogram fallback leaves, the portrait sprite arrives.
    // (Phase 6: the monogram rides the token's bodyGroup — the lane _applyTokenAltitude
    // lifts — so the swap searches there; the arriving portrait inherits the lift.)
    // The portrait scales with the token's span (stamped on the group by
    // _makeToken — every token group carries it, no default read).
    _attachAvatarSprite(token, tex) {
        const body = token.children.find((c) => c.userData.isTokenBody);
        const mono = (body || token).children.find((c) => c.userData.isTokenMonogram);
        if (mono) mono.parent.remove(mono);
        (body || token).add(this._makeAvatar(tex, token.userData.spanCells));
    }

    // Phase 6 flight (owner ruling 2026-12-31): the altitude drop-line — a
    // unit-height vertical segment (scaled by _applyTokenAltitude) from the
    // floor footprint up to the lifted body, so the cell anchor reads even at
    // play zoom where the footprint alone is ambiguous. Amber family, matching
    // the 2D airborne badge and the sheet listing (one concept, one color).
    _makeAltitudeDropLine() {
        const THREE = this.THREE;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
        const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xfcd34d, transparent: true, opacity: 0.8 }));
        line.position.y = 0.6; // top of the footprint frame
        line.userData.census = { kind: 'altitudeDropLine' };
        return line;
    }

    /**
     * Phase 6 flight (owner ruling 2026-12-31): apply ONE token's altitude —
     * lift the bodyGroup to ftToUnits(altitudeFt) and grow/shrink the drop-line
     * from the floor footprint to the body base. The GROUP never moves off the
     * cell (position stays (cellX, 0, cellZ)): the footprint/ring lane is the
     * Phase-1 cell anchor and must survive orbit at any altitude. Absent/junk
     * altitude reads the ground band via getAltitudeFt — the body sits at y 0
     * and no drop-line exists (honest absence, never a fabricated height).
     */
    // Per-cell token base height (Phase 3): on the ship-deck board a token on
    // a hull cell rides the DECK, a token in the water ring (an aquatic
    // monster spawned there) sits at the water plane. Grounded boards return 0
    // for every cell (byte-identical to the pre-Phase-3 read).
    tokenBaseYForCell(gridX, gridY) {
        if (!this._shipSceneArt) return 0;
        return isShipDeckCellAt(gridX, gridY, this._shipSceneArt) ? this.tokenBaseY : 0;
    }

    _applyTokenAltitude(token, player) {
        const lift = ftToUnits(getAltitudeFt(player));
        const body = token.children.find((c) => c.userData.isTokenBody);
        if (body) body.position.y = lift;
        let drop = token.children.find((c) => c.userData.census?.kind === 'altitudeDropLine');
        if (lift > 0) {
            if (!drop) {
                drop = this._makeAltitudeDropLine();
                token.add(drop);
            }
            // Footprint top (0.6) → body base (lift): the segment spans exactly
            // the airborne gap.
            drop.scale.y = lift - 0.6;
        } else if (drop) {
            this._disposeObject(drop);
            token.remove(drop);
        }
    }

    /**
     * Player-token PATCH lane (the settlement updateTokens precedent, plan
     * 3d-gameplay Phase 2): diff by id — existing groups MOVE in place (a
     * click-to-move must never tear down the board: Map3D's build effect
     * dropped its `players` dep precisely so a committed move patches here
     * instead of rebuilding), new ids build, removed ids dispose. Visibility
     * re-runs the fog law on every tick, and getCensus skips an invisible
     * token's whole subtree so the players bucket keeps its live-visible law.
     */
    updateTokens({ players, playerAvatars, fog, isLocalhost }) {
        if (!this.mapGroup) return;
        const live = new Set();
        for (const p of players || []) {
            live.add(p.id);
            let token = this._tokenGroups.get(p.id);
            if (!token) {
                token = this._makeToken(p.name, COLORS.player, COLORS.playerStroke);
                token.userData.census = { kind: 'players' };
                token.userData.playerId = p.id;
                this.mapGroup.add(token);
                this._tokenGroups.set(p.id, token);
                const url = playerAvatars ? playerAvatars[p.id] : null;
                if (url) {
                    this._loadTexture(url).then((tex) => {
                        if (!tex || this.disposed) return;
                        // Supersession guard: the group must STILL be the live
                        // token for this id (a removal disposes and unmaps it).
                        if (this._tokenGroups.get(p.id) !== token) return;
                        this._attachAvatarSprite(token, tex);
                    });
                }
            }
            token.position.set(this.cellX(p.gridX), this.tokenBaseYForCell(p.gridX, p.gridY), this.cellZ(p.gridY));
            token.userData.cell = { gridX: p.gridX, gridY: p.gridY };
            // Phase 6 flight: the altitude rides the patch lane (never a
            // rebuild) — the body lifts off the cell while the footprint stays.
            this._applyTokenAltitude(token, p);
            token.visible = isPlayerVisible(p, fog || new Set(), isLocalhost);
        }
        for (const [id, token] of [...this._tokenGroups]) {
            if (live.has(id)) continue;
            this._disposeObject(token);
            this.mapGroup.remove(token);
            this._tokenGroups.delete(id);
        }
    }

    /**
     * Move-mode selection (Phase 2): a gold ring on the token's cell + the
     * walkable-region preview quads; the grid emphasis lifts WITH it (owner
     * ruling 2026-12-31 — the lattice is the reading instrument while a move
     * is in flight) and drops when the selection clears.
     */
    selectToken({ playerId, cell, reachable, budgetReachable }) {
        this._selection = { playerId, cell, reachable, budgetReachable };
        this._rebuildSelection();
        this.setGridEmphasis(true);
    }

    clearSelection() {
        if (!this._selection) return;
        this._selection = null;
        this._rebuildSelection();
        this.setGridEmphasis(false);
    }

    _rebuildSelection() {
        if (!this.selectionGroup) return;
        for (const child of [...this.selectionGroup.children]) {
            this._disposeObject(child);
            this.selectionGroup.remove(child);
        }
        const sel = this._selection;
        if (!sel || !this.gridSize) return;
        const THREE = this.THREE;
        const ring = this._makeCellFrame(0xffd166, 0.95, 1, 4);
        ring.position.set(this.cellX(sel.cell.gridX), 0.7 + this.tokenBaseYForCell(sel.cell.gridX, sel.cell.gridY), this.cellZ(sel.cell.gridY));
        ring.userData.census = { kind: 'selectionRing' };
        this.selectionGroup.add(ring);
        // The preview region: walkable cells ∩ the budget-pinned region when
        // enforcement is on (the same intersection the drag ghost uses).
        let region = sel.reachable ? Array.from(sel.reachable) : [];
        if (sel.budgetReachable) region = region.filter((key) => sel.budgetReachable.has(key));
        if (!region.length) return;
        const h = CELL_SIZE / 2 - 2;
        const pos = [];
        for (const key of region) {
            const [gx, gy] = key.split(',').map(Number);
            const cx = this.cellX(gx);
            const cz = this.cellZ(gy);
            pos.push(
                cx - h, 0.5, cz - h, cx + h, 0.5, cz - h, cx + h, 0.5, cz + h,
                cx - h, 0.5, cz - h, cx + h, 0.5, cz + h, cx - h, 0.5, cz + h);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        const preview = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            color: 0x7fd4ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false,
        }));
        preview.userData.census = { kind: 'reachableCell', count: region.length };
        this.selectionGroup.add(preview);
    }

    // Context-object signature (max-params): the creature-token build lane.
    // `monsters` (the campaign bestiary, possibly undefined on a
    // bestiary-less build) feeds the size-aware footprint rule — a miss or an
    // empty bestiary answers the documented 1-cell default.
    _buildNpcs({ items, fog, isLocalhost, npcImages, gen, monsters }) {
        // Rebuilt per buildMap — a stale registry would leave disposed tokens
        // pickable (the buildGen law, registry edition).
        this._creatureTokens.clear();
        for (const item of items || []) {
            if (!isCreatureToken(item)) continue;
            if (!isItemVisible(item, fog, isLocalhost)) continue;
            const isMonster = item.type === 'monster';
            // Monster tokens ride the same cylinder+ring machinery, purple
            // (parity with the 2D .monster-circle ring). Art precedence here
            // is the 3D lane's OWN intentional design (docs/test-setup-playbook.md
            // 'Creature art'), NOT a parity law with 2D PlacedItems.jsx — 2D
            // reads a per-token item.imagePath upload FIRST, then the
            // name-keyed portrait cache, the OPPOSITE order. HERE:
            // npcImages[item.name] (the name-keyed bestiary lane, which
            // useNpcImageCache only prefetches for type:'npc') wins; an inline
            // item.imageUrl (off-catalog art, e.g. AI-Dress monsters the
            // npc-only filter never hydrates; no in-app writer — hand-
            // authored/external map JSON only, documented + intentional) is
            // the fallback; neither → plain disc.
            const span = tokenSpanCells(item, monsters);
            const token = this._makeToken(item.name || 'NPC',
                isMonster ? COLORS.monster : COLORS.npc,
                isMonster ? COLORS.monsterStroke : COLORS.npcStroke,
                span);
            token.userData.census = { kind: isMonster ? 'monsters' : 'npcs' };
            // The sized footprint box anchors AT the cell extending right/down
            // (the 2D wide-prop idiom) — the group centre rides the same anchor
            // offset the 2D disc does (world units == 2D px).
            const off = tokenAnchorOffsetPx(span);
            token.position.set(this.cellX(item.gridX) + off, this.tokenBaseYForCell(item.gridX, item.gridY), this.cellZ(item.gridY) + off);
            // The screen-space pick registry (Phase 3 GM monster movement):
            // id + cell so a body click resolves to this creature's row.
            token.userData.cell = { gridX: item.gridX, gridY: item.gridY };
            this._creatureTokens.set(item.id, token);
            if (isLocalhost && item.visible === false) this._setDimmed(token);
            this.mapGroup.add(token);
            const url = (npcImages && npcImages[item.name]) || item.imageUrl || null;
            if (url) {
                this._loadTexture(url).then((tex) => {
                    if (!tex || gen !== this.buildGen || this.disposed) return;
                    this._attachAvatarSprite(token, tex);
                });
            }
        }
    }

    // Last-seen ghost lane (Item 7 3D parity, owner ruling 2026-11-19):
    // `lastKnown` is the ghostCells Map hoisted in Map.jsx (itemId → the last
    // cell THIS client saw the token on), null on the GM lane and whenever the
    // toggle is OFF — so this lane is visitor-only by construction. A creature
    // the visitor watched walk into never-revealed fog keeps a MUTED memory
    // token at the remembered cell: same cylinder+ring machinery as the live
    // token, GM hidden-marker dim treatment (_setDimmed, the established 3D
    // dim idiom) for the 2D .token-ghost's heavy-dim look, neutral grey
    // palette for its grayscale wash. No avatar art, no status chips (3D
    // tokens never carried them anyway) — memory, not presence. The fog-cull
    // law stays authoritative: _buildNpcs still renders nothing for fogged
    // tokens, and a memory for a token whose CURRENT cell is visible is
    // skipped here so the truth mesh is never shadowed or doubled. Named
    // lastKnown throughout — "ghost" already means unregistered-prop fallback
    // meshes in this file (census `fallback`).
    _buildLastKnownTokens({ items, fog, isLocalhost, lastKnown, monsters }) {
        if (!lastKnown) return;
        for (const item of items || []) {
            if (!isCreatureToken(item) || !lastKnown.has(item.id)) continue;
            if (isItemVisible(item, fog, isLocalhost)) continue; // truth token owns it
            const cell = lastKnown.get(item.id);
            const cellKey = `${cell.gridX},${cell.gridY}`;
            // Memory wording, not a bare sighting name: the SAME title law the
            // 2D twin applies (PlacedItems.jsx creatureGroupChrome) —
            // placedItemLabel base + " — last seen here" suffix, including the
            // nameless-token face (`NPC (x,y)` disambiguation).
            // The memory token carries the creature's SIZE (owner request
            // 2026-12-31) — a remembered Gargantuan still reads Gargantuan.
            const span = tokenSpanCells(item, monsters);
            const token = this._makeToken(
                `${placedItemLabel(item)} — last seen here`,
                LAST_KNOWN.body, LAST_KNOWN.ring,
                span);
            token.userData.census = { kind: 'lastKnown', cell: cellKey };
            // CONDITIONAL LIFT (see LAST_KNOWN_LIFT): grounded on the memory
            // cell while it stays out of the visitor's fog set (same y-base
            // the live tokens use); lifted above the fog roof only once the
            // cell has re-fogged, where a ground mesh would be buried.
            const off = tokenAnchorOffsetPx(span);
            token.position.set(this.cellX(cell.gridX) + off,
                fog.has(cellKey) ? LAST_KNOWN_LIFT : this.tokenBaseYForCell(cell.gridX, cell.gridY),
                this.cellZ(cell.gridY) + off);
            this._setDimmed(token);
            this.mapGroup.add(token);
        }
    }

    _buildPointLights(items, fog, isLocalhost) {
        const THREE = this.THREE;
        let count = 0;
        for (const item of items || []) {
            if ((item.type === 'torch' || item.type === 'firepit') && isItemVisible(item, fog, isLocalhost) && count < MAX_POINT_LIGHTS) {
                // P1-03: torch pools carry the room now — brighter, longer throw
                // (QA 2026-12-31: the old intensity-3 pool was perceptually inert
                // under three's physical lights — see TORCH_LIGHT_INTENSITY).
                const l = new THREE.PointLight(0xff9440, TORCH_LIGHT_INTENSITY, TORCH_LIGHT_DISTANCE, 2);
                l.position.set(this.cellX(item.gridX), 14, this.cellZ(item.gridY));
                // Always built; setToggles flips .visible (invisible lights
                // are skipped by the renderer), so toggling needs no rebuild.
                l.userData.isTorchLight = true;
                l.userData.census = { kind: 'torchLights' };
                l.visible = this.showTorch;
                this.mapGroup.add(l);
                // The glow face rides the light 1:1 under the same toggle tag —
                // the visible flame source at play zoom and the flicker's
                // second modulated surface.
                const glow = this._makeTorchGlow(item);
                this._torchFlicker.push({
                    light: l,
                    glow,
                    baseIntensity: TORCH_LIGHT_INTENSITY,
                    baseGlow: glow ? glow.material.opacity : 0,
                    phase: count * 2.399963229728653, // golden-angle stagger
                    speed: TORCH_FLICKER.speed * (0.85 + (count % 4) * 0.12),
                });
                count += 1;
            }
        }
        if (count) this._startTorchFlicker();
    }

    // The glow sprite: additive billboard of the flame's own texture at flame
    // height. Null (honest absence — the pool still carries the torch) when
    // the flame texture failed to load; never a silent blank quad.
    _makeTorchGlow(item) {
        const tex = this._flameTex;
        if (!tex) return null;
        const THREE = this.THREE;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: tex,
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            opacity: TORCH_GLOW_OPACITY,
        }));
        sprite.scale.set(TORCH_GLOW_W, TORCH_GLOW_H, 1);
        sprite.position.set(this.cellX(item.gridX),
            item.type === 'torch' ? TORCH_FLAME_Y : FIREPIT_FLAME_Y,
            this.cellZ(item.gridY));
        sprite.userData.isTorchLight = true; // setToggles flips it with the light
        sprite.userData.census = { kind: 'torchGlow' };
        this.mapGroup.add(sprite);
        return sprite;
    }

    // P1-03 follow-up (QA 2026-12-31): flame flicker — the DEDICATED rAF loop
    // (never a timer) wobbles each torch's light intensity and glow opacity
    // around their built-time bases. Entries are minted once per build; the
    // loop writes plain numbers into existing objects (no per-frame
    // allocations) and self-stops on toggle-off / clearMap / dispose.
    _startTorchFlicker() {
        if (this._flickerRaf || this.disposed || !this.showTorch) return;
        if (!this._torchFlicker.length) return;
        const step = (now) => {
            this._flickerRaf = 0;
            if (this.disposed || !this.showTorch || !this._torchFlicker.length) return;
            const t = now * 0.001;
            for (let i = 0; i < this._torchFlicker.length; i++) {
                const f = this._torchFlicker[i];
                const w = Math.sin(t * f.speed + f.phase) * 0.65
                    + Math.sin(t * f.speed * TORCH_FLICKER.secondary + f.phase * 1.7) * 0.35;
                f.light.intensity = f.baseIntensity * (1 + TORCH_FLICKER.depth * w);
                if (f.glow) {
                    f.glow.material.opacity = Math.min(1, f.baseGlow * (1 + TORCH_FLICKER.glowDepth * w));
                }
            }
            this._flickerRaf = requestAnimationFrame(step);
        };
        this._flickerRaf = requestAnimationFrame(step);
    }

    _stopTorchFlicker() {
        if (this._flickerRaf) cancelAnimationFrame(this._flickerRaf);
        this._flickerRaf = 0;
    }

    // One merged mesh: a top cap per fogged cell plus a side quad wherever a fogged
    // cell meets a visible one, so the fog reads as a uniform volume from any angle
    // and always draws over everything else (renderOrder above labels/tokens).
    _buildFog(fog, isLocalhost) {
        if (!fog || fog.size === 0) return;
        const THREE = this.THREE;
        const cfg = isLocalhost ? FOG_GM : FOG_PLAYER;
        const pos = [];
        const H = WALL_H;
        const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
        for (const key of fog) {
            const [gx, gy] = key.split(',').map(Number);
            const x0 = gx * CELL_SIZE - this.half;
            const z0 = gy * CELL_SIZE - this.half;
            const x1 = x0 + CELL_SIZE;
            const z1 = z0 + CELL_SIZE;
            quad([x0, H, z0], [x1, H, z0], [x1, H, z1], [x0, H, z1]); // top cap
            const inFog = (dx, dy) => fog.has(`${gx + dx},${gy + dy}`);
            if (!inFog(0, 1)) quad([x0, 0, z1], [x1, 0, z1], [x1, H, z1], [x0, H, z1]);
            if (!inFog(0, -1)) quad([x0, 0, z0], [x1, 0, z0], [x1, H, z0], [x0, H, z0]);
            if (!inFog(1, 0)) quad([x1, 0, z0], [x1, 0, z1], [x1, H, z1], [x1, H, z0]);
            if (!inFog(-1, 0)) quad([x0, 0, z0], [x0, 0, z1], [x0, H, z1], [x0, H, z0]);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        const mesh = new THREE.Mesh(
            geo,
            new THREE.MeshBasicMaterial({
                color: cfg.color,
                transparent: cfg.transparent,
                opacity: cfg.opacity,
                depthWrite: !cfg.transparent,
                side: THREE.DoubleSide,
            }));
        mesh.renderOrder = 1000;
        mesh.userData.census = { kind: 'fogCells', count: fog.size };
        this.mapGroup.add(mesh);
    }

    // Circular portrait disc that sits on top of a token cylinder.
    // P1-07: portrait rides as a BILLBOARD sprite standing over the base — the
    // old flat top-cap disc was edge-on (invisible) at every play angle.
    // `spanCells` scales the portrait with the sized token (owner request
    // 2026-12-31; the default 1 keeps player portraits byte-identical).
    _makeAvatar(texture, spanCells = 1) {
        const THREE = this.THREE;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        sprite.scale.set(44 * spanCells, 44 * spanCells, 1);
        sprite.position.y = 46 * spanCells;
        sprite.userData.census = { kind: 'avatar' };
        return sprite;
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        if (this._raf) cancelAnimationFrame(this._raf);
        this._stopTorchFlicker();
        this._torchFlicker = [];
        this._resizeObserver?.disconnect();
        this._resizeObserver = null;
        if (this.renderer) {
            if (this.mapGroup) {
                this._disposeObject(this.mapGroup);
                this.scene.remove(this.mapGroup);
                this.mapGroup = null;
            }
            if (this.overlayGroup) {
                this._disposeObject(this.overlayGroup);
                this.scene.remove(this.overlayGroup);
                this.overlayGroup = null;
            }
            if (this.rulerGroup) {
                this._disposeObject(this.rulerGroup);
                this.scene.remove(this.rulerGroup);
                this.rulerGroup = null;
            }
            if (this.selectionGroup) {
                this._disposeObject(this.selectionGroup);
                this.scene.remove(this.selectionGroup);
                this.selectionGroup = null;
            }
            if (this.previewGroup) {
                this._disposeObject(this.previewGroup);
                this.scene.remove(this.previewGroup);
                this.previewGroup = null;
            }
            this.renderer.dispose();
            this.renderer.domElement.remove();
            this.renderer = null;
            this.scene = null;
            this.camera = null;
            this.controls = null;
        }
        for (const t of this._sharedTextures) t.dispose();
        this._sharedTextures.clear();
        this._flameTex = null;
        this._wallTex = null;
        this._textureCache = {};
        this._assetCache = {};
    }
}
