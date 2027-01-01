// @maintained-by-ai 2026-12-16
// Settlement3DScene — the read-only 3D town diorama (settlement-maps plan
// Phase 5). Lifecycle twin of Hex3DScene/Map3DScene (init → buildMap →
// patch lanes → dispose), scaled to the settlement doc:
//
//   • WORLD SCALE = CELLS (1 cell = 1 world unit). The per-type GLBs are
//     authored at exactly that scale (scripts/settlement-art: w/h in cells,
//     1 Blender unit = 1 cell), so owner ruling 12 holds with NO stretching
//     and NO tint lane — the building IS its GLB, placed at its footprint.
//   • Orientation law (pinned by settlement3dScene.test.js): the art is built
//     with the door/front on Blender +Y (set_builders.py), and the glTF
//     export maps Blender +Y → glTF −Z. The 2D board's rotation law is
//     degrees with 0° = door facing grid SOUTH (+y screen-down = +z world),
//     positive toward WEST. Composing the two: rotation.y = π − r.
//   • Roads are FLAT RIBBONS from the SAME geometry laws the 2D layer rides
//     (settlementGeometry): roadMergeOrder gives the paint order (mergers
//     first, under their targets), roadRenderPoints applies the tip burial —
//     in 3D "paint order" becomes a tiny per-road Y lift so a through road's
//     surface always covers the merger's end (no z-fight, no cap-crossing).
//   • Tokens ride a PATCH lane (updateTokens) so SSE token ticks never tear
//     down (or re-frame) the town — the HexMap3D party-lane law. The stack
//     fan mirrors the 2D buildTokenStackOffsets Map {dx,dy} entries converted
//     px → world units.
//   • Hidden law (the 2D hidden-building law, both faces): players NEVER see
//     a visible === false building/placedItem row; the GM sees it dimmed
//     (HIDDEN_MARKER_OPACITY) with no label (the name is the secret).
import {
    ROAD_SURFACE_COLORS,
    DEFAULT_ROAD_WIDTH,
    TOKEN_SCALE,
    SETTLEMENT_CELL_SIZE,
    getBuildingTypeDef,
    GENERIC_BUILDING_APPEARANCE,
} from '../../../config/settlementConfig.js';
import { HIDDEN_MARKER_OPACITY } from '../../../config/mapConfig.js';
import {
    roadMergeOrder,
    roadRenderPoints,
} from '../../../services/maps/settlementGeometry.js';
import { settlementModelHref } from '../../../services/maps/settlementSprites.js';
import { CREATURE_ITEM_TYPES, isStackedToken } from '../../../services/maps/tokenStackOffsets.js';
import { applyCameraStep } from '../../../services/maps/cameraStep.js';
import { drawLabelPlate } from '../../../services/maps/labelPlate.js';
import { drawMonogramDisc, monogramRingHex } from '../../../services/maps/tokenMonogram.js';
// P1-11: the prop kit (species geometry + scatter hash) is a SHARED service —
// minted encounter maps render the same species through Map3D's placed-item
// lane. Colors come from the registry so both boards share one palette.
import {
    PROP_SPECIES,
    createSpruceGeometry,
    createPineGeometry,
    createBroadleafGeometries,
    createWillowGeometries,
    createRockGeometry,
} from '../../../services/maps/propGeometry.js';
// P2-04: the seeded grove law — shared with the 2D authoring board's sprite
// layer (settlementPropScatter.js), so both surfaces grow the SAME town grove.
import { scatterSettlementProps } from '../../../services/maps/settlementPropScatter.js';
// Phase-1 pick/highlight primitives (plan 3d-gameplay.md) — the SAME shared
// pure helpers the indoor/hex scenes build on (THREE injected, headless-safe).
import { ndcFromClient, floorHit, cellFromWorld, squareFrameMesh } from '../../../services/maps/scenePicking.js';
// Phase 6 flight cross-surface (improve 2027-01-01 "fix both now"): the ONE
// altitude reader (getAltitudeFt — absent/junk reads the ground band) and the
// SHARED feet→world-units converter (the doc's own feetPerCell is the scale
// source — the ruler lane's law). The indoor scene's local ftToUnits stays
// untouched; this scene rides the shared module.
import { GROUND_ALTITUDE_FT, getAltitudeFt } from '../../../services/maps/tokenAltitude.js';
import { ftToUnits } from '../../../services/maps/altitudeUnits.js';
// Pure canvas-label layout reused UNCHANGED from the hex diorama (the
// screen-constant label law — labelHeightForSpan/labelSpriteLayout are
// exported pure helpers for exactly this cross-scene reuse).
import { labelHeightForSpan, labelSpriteLayout } from '../../hex-map/HexMap3D/hex3dScene.js';

const LABEL_FONT = 'bold 64px -apple-system, sans-serif';
const LABEL_OUTLINE = 10;

// Token palette — the 2D SettlementMap.css disc colors, one source of truth
// for the 3D twin (player/npc/monster fill + ring stroke).
const TOKEN_COLORS = {
    player: { fill: 0x4a90d9, stroke: 0x2c5f8a },
    npc: { fill: 0xc0392b, stroke: 0xe74c3c },
    monster: { fill: 0x6c3483, stroke: 0xa569bd },
};

// Ground/board palette: muted town grass + faint grid (the 2D board's grid
// layer, 3D whisper). Roads sit above it; the grid never z-fights (0.01 lift).
const GROUND_COLOR = 0x66754d;
const GRID_COLOR = 0x57653f;
// Grid intensity lane (plan 3d-gameplay Phase 1) + owner design ruling
// 2026-12-31: the lattice RESTS at the town's own whisper face (default
// 'normal' — byte-identical to the pre-Phase-1 read); a move action lifts it
// to the bright full-opacity face via setGridEmphasis and restores the whisper
// on commit/cancel. At rest, cell readability is carried by the hover frame +
// coord chip + token footprints + ruler; the lattice carries it during moves.
export const GRID_LEVELS = ['off', 'normal', 'strong'];
export const nextGridIntensity = (level) => GRID_LEVELS[(GRID_LEVELS.indexOf(level) + 1) % GRID_LEVELS.length];
const GRID_NORMAL_COLOR = GRID_COLOR; // the whisper — today's read, unchanged
// The manual 'strong' face and the move-mode emphasis face are the indoor
// lane's numbers — one measurement language across the three 3D boards.
const GRID_STRONG_COLOR = 0x9db4c9;
const GRID_EMPHASIS_COLOR = 0xcfe2f2;
// Mood identity (backlog 2026-12-31 sky-mood lane, owner ruling 2027-01-01
// "subtle per-surface mood"): the settlement diorama carries a WARM
// hearth-gold sky — the zenith shifts steel-blue → warm dusk slate and the
// horizon blue-grey → pale wheat cream, so the town reads distinctly from
// the hex wilds' cool highland-teal sky (hex3dScene.js) while staying inside
// the same gradient family (subtle delta, board readability untouched).
const SKY_ZENITH = 0x8191B2;
const SKY_HORIZON = 0xDED1B6;

// The sky gradient's stop list as a pure seam (co-located pin target): the
// 2-stop zenith→horizon gradient is the whole settlement sky face
// (scene.background), and the palette pin reads the stops from here.
export function skyGradientStops() {
    return [
        { offset: 0, color: SKY_ZENITH },
        { offset: 1, color: SKY_HORIZON },
    ];
}

// Road ribbon lift law: base 0.02 above the ground, +0.005 per road in paint
// order — later (through) roads always paint over earlier (merger) ends.
const ROAD_Y_BASE = 0.02;
const ROAD_Y_STEP = 0.005;

// Token geometry at settlement scale (cell = 1 unit, TOKEN_SCALE 0.6):
// radius 0.3, cylinder height 0.72 (the indoor 20/48 @ 40px cell × 0.6).
const TOKEN_RADIUS = (TOKEN_SCALE * 1) / 2;
// P1-07 pass 2 (owner): half height — the billboard portrait carries identity,
// the cylinder is a base puck; portrait/label anchors derive from this constant.
const TOKEN_HEIGHT = 0.36;

// Phase 6 flight (the indoor footprint-top law, settlement scale): the token
// cell footprint frame's height — the altitude drop-line's base sits here
// (one constant, both consumers: _addTokenFootprint places the frame, the
// drop-line spans from it up to the lifted body).
const FOOTPRINT_Y = 0.05;

// Shared per-type GLB template cache (the POI_MODEL_CACHE idiom): one fetch +
// parse per registry type, cloned per placement; cache-owned geometry is
// flagged so disposal never touches it.
const BUILDING_MODEL_CACHE = new Map();

// The orientation law as a pure function (test-pinned): 2D rotation degrees
// (0° = door south) → three.js rotation.y on a glTF-exported building.
export function buildingRotationY(rotationDeg) {
    return Math.PI - (rotationDeg * Math.PI) / 180;
}

// The creature-token art precedence, mirrored from the 2D SettlementTokenLayer
// verbatim: per-token imagePath (campaign-relative) wins; else the name-keyed
// bestiary cache; else null (plain disc + label). Exported pure for tests.
export function itemAvatarUrl(item, campaignName, npcImages) {
    if (item.imagePath) return `campaigns/${campaignName}/${item.imagePath}`;
    return (npcImages && npcImages[item.name]) || null;
}

// One token's stack-fan offset in world units: the 2D buildTokenStackOffsets
// Map entries are pixel {dx,dy}; the settlement cell is SETTLEMENT_CELL_SIZE
// px = 1 world unit, so the fan converts by division (the mirror law).
function tokenFanOffset(offsetMap, id) {
    const entry = offsetMap.get(id);
    if (!entry) return { dx: 0, dy: 0 };
    return { dx: entry.dx / SETTLEMENT_CELL_SIZE, dy: entry.dy / SETTLEMENT_CELL_SIZE };
}

// The road ribbon as a pure function (test-pinned): smoothed centerline points
// ({x,y} in cell space) + half width → flat [x0,z0, x1,z1, …] vertex pairs
// (left/right of the tangent at every sample). Cell space maps to world as
// (x → x, y → z); the perpendicular is (-tz, tx).
export function ribbonVertexXZ(points, halfWidth) {
    const out = [];
    const n = points.length;
    for (let i = 0; i < n; i++) {
        const prev = points[Math.max(i - 1, 0)];
        const next = points[Math.min(i + 1, n - 1)];
        let tx = next.x - prev.x;
        let tz = next.y - prev.y;
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        const nx = -tz;
        const nz = tx;
        out.push(points[i].x + nx * halfWidth, points[i].y + nz * halfWidth);
        out.push(points[i].x - nx * halfWidth, points[i].y - nz * halfWidth);
    }
    return out;
}

export class Settlement3DScene {
    constructor(container) {
        this.container = container;
        this.THREE = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.controls = null;
        this.mapGroup = null;
        this.tokenGroup = null;
        this.showLabels = true;
        this.disposed = false;
        this.buildGen = 0;
        this.tokenGen = 0;
        this._raf = 0;
        this._resizeObserver = null;
        this._framed = false;
        this._mapSpan = 60;
        this._gridSize = 0;
        this._labelWorldH = 0.9;
        this._textureCache = {};
        this._sharedTextures = new Set();
        this._textureLoader = null;
        // Phase-1 gameplay readability lanes (plan 3d-gameplay.md): grid
        // intensity, hover cell highlight, ruler.
        this.gridIntensity = 'normal';
        this._gridEmphasis = false;
        this._gridHelper = null;
        this._hoverMesh = null;
        this._hoverCellKey = null;
        this.rulerGroup = null;
        this._rulerStart = null;
        this._rulerEnd = null;
        this._feetPerCell = null;
        this._onHover = null;
        this._onPick = null;
        this._pointerDownAt = null;
    }

    async init() {
        const [THREE, controlsModule] = await Promise.all([
            import('three'),
            import('three/addons/controls/OrbitControls.js'),
        ]);
        if (this.disposed) return;
        this.THREE = THREE;

        const width = this.container.clientWidth || 1;
        const height = this.container.clientHeight || 1;
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.shadowMap.enabled = true;
        // P1-02 owner pass 2: soft penumbra edges + lighter shadow cores.
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.95;
        this.container.appendChild(renderer.domElement);
        renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
        this.renderer = renderer;
        this._textureLoader = new THREE.TextureLoader();

        const scene = new THREE.Scene();
        scene.background = this._makeSkyTexture();
        this.scene = scene;
        const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 4000);
        this.camera = camera;

        // Same mouse map as the indoor/hex dioramas (LEFT pan / RIGHT orbit /
        // wheel zoom).
        const controls = new controlsModule.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.maxPolarAngle = Math.PI * 0.495; // never dive under the board
        controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
        this.controls = controls;

        // Ruler lane lives OUTSIDE mapGroup (the indoor precedent) so a scene
        // rebuild never erases a measurement in flight.
        this.rulerGroup = new THREE.Group();
        scene.add(this.rulerGroup);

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

        // Daylight rig tuned for a town-scale board (buildings ~1–2 units on a
        // 20–120 unit board): soft ambient + hemisphere fill + one shadow sun.
        // P1-02: sun dropped to ≈31° so buildings cast ground shadows (the old
        // near-overhead sun hid them under the footprints); fill trimmed for
        // contrast without touching the owners' no-palette-change law.
        scene.add(new THREE.AmbientLight(0xffffff, 0.4));
        scene.add(new THREE.HemisphereLight(0xdfeaff, 0x3a4232, 0.42));
        const dir = new THREE.DirectionalLight(0xfff1e0, 1.35);
        dir.position.set(70, 52, 48);
        dir.castShadow = true;
        dir.shadow.mapSize.set(2048, 2048);
        // P1-04: town-scale bias. The 1.5 offset tuned for indoor caverns at
        // 31° sun lifted the lookup above low buildings' shadow volumes and
        // erased every grass shadow; 0.15 still kills acne on the boxes.
        dir.shadow.normalBias = 0.15;
        this._sun = dir;
        scene.add(dir);
        scene.add(dir.target);

        this.mapGroup = new THREE.Group();
        scene.add(this.mapGroup);
        // Tokens live OUTSIDE mapGroup so the SSE token patch lane never tears
        // down (or re-frames) the town — the HexMap3D partyGroup law.
        this.tokenGroup = new THREE.Group();
        scene.add(this.tokenGroup);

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

    _makeSkyTexture() {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.width = 2;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, 0, 256);
        const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;
        for (const stop of skyGradientStops()) grad.addColorStop(stop.offset, css(stop.color));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 2, 256);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        this._sharedTextures.add(tex);
        return tex;
    }

    // ---- labels ---------------------------------------------------------------
    _makeLabel(text) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        const measureCtx = canvas.getContext('2d');
        measureCtx.font = LABEL_FONT;
        const measured = measureCtx.measureText(text).width;
        const layout = labelSpriteLayout(measured, this._labelWorldH);
        canvas.width = layout.canvasWidth;
        canvas.height = layout.canvasHeight;
        const ctx = canvas.getContext('2d');
        ctx.font = LABEL_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = LABEL_OUTLINE;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        // P1-05: backing plate under the glyphs (one plate law, all surfaces).
        drawLabelPlate(ctx, {
            centerX: layout.centerX,
            textHalfWidth: measured / 2,
            canvasWidth: layout.canvasWidth,
            canvasHeight: layout.canvasHeight,
        });
        ctx.strokeText(text, layout.centerX, layout.centerY);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, layout.centerX, layout.centerY);
        const tex = new THREE.CanvasTexture(canvas);
        tex.anisotropy = 4;
        this._sharedTextures.add(tex);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
        sprite.scale.set(layout.spriteScaleX, layout.spriteScaleY, 1);
        sprite.renderOrder = 999;
        sprite.userData.isTokenLabel = true;
        sprite.visible = this.showLabels;
        return sprite;
    }

    setToggles({ showLabels }) {
        if (showLabels !== undefined) this.showLabels = showLabels;
        if (!this.scene) return;
        for (const g of [this.mapGroup, this.tokenGroup]) {
            if (!g) continue;
            g.traverse((o) => {
                if (o.userData.isTokenLabel) o.visible = this.showLabels;
            });
        }
    }

    topDown() {
        if (!this.renderer) return;
        const span = this._mapSpan;
        const c = span / 2;
        this.camera.position.set(c, span * 1.05, c + 0.01);
        this.controls.target.set(c, 0, c);
        this.controls.update();
    }

    // Keyboard camera lane (the shared pure-math driver — useHeldKeys twin).
    stepCamera(input) {
        return applyCameraStep(this.controls, this.camera, input);
    }

    // ---- Phase-1 gameplay readability lanes (plan 3d-gameplay.md) ----------

    /** Install the hover/click callbacks (Settlement3D.jsx owns mode routing). */
    setPickHandlers({ onHover, onPick }) {
        this._onHover = onHover;
        this._onPick = onPick;
    }

    // Settlement world space: 1 cell = 1 world unit, board spans [0, span]
    // (NOT centered) — cellFromWorld takes cellSize 1 / half 0, and cell
    // centers are (gridX + 0.5, gridY + 0.5).
    _pickCellFromEvent(e) {
        if (!this.camera || !this.renderer || !this._gridSize) return null;
        const ndc = ndcFromClient(this.renderer.domElement, e.clientX, e.clientY);
        const hit = floorHit(this.THREE, this.camera, ndc, 0);
        return cellFromWorld(hit, 1, 0, this._gridSize);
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
        mesh.position.set(cell.gridX + 0.5, 0.06, cell.gridY + 0.5);
    }

    _handlePointerUp(e) {
        const down = this._pointerDownAt;
        this._pointerDownAt = null;
        if (!down) return;
        const dx = e.clientX - down.x;
        const dy = e.clientY - down.y;
        if (dx * dx + dy * dy > 36) return; // orbit/pan drag — not a click
        if (this._onPick) this._onPick(this._pickCellFromEvent(e), e);
    }

    /** Grid line intensity: 'off' | 'normal' | 'strong' (GRID_LEVELS). */
    setGridIntensity(level) {
        if (!GRID_LEVELS.includes(level)) {
            console.error(`[settlement3dScene] Unknown grid intensity: ${level}`);
            return;
        }
        this.gridIntensity = level;
        this._applyGridIntensity();
    }

    /**
     * Move-mode grid emphasis (owner design 2026-12-31): while a move action
     * is in flight the lattice lifts to the bright face regardless of the
     * resting intensity; clearing restores the resting level. A patch lane —
     * never a rebuild. (Phase 2 wires the trigger; the lane + pins land now.)
     */
    setGridEmphasis(active) {
        this._gridEmphasis = Boolean(active);
        this._applyGridIntensity();
    }

    _applyGridIntensity() {
        const grid = this._gridHelper;
        if (!grid) return;
        const level = this._gridEmphasis ? 'strong' : this.gridIntensity;
        const mat = grid.material;
        // Uniform line colors: vertexColors off so the material color owns the
        // read (a GridHelper bakes per-vertex colors by default).
        mat.vertexColors = false;
        mat.transparent = true;
        if (level === 'off') {
            grid.visible = false;
        } else {
            grid.visible = true;
            if (this._gridEmphasis) {
                mat.color.set(GRID_EMPHASIS_COLOR);
                mat.opacity = 1;
            } else {
                mat.color.set(level === 'strong' ? GRID_STRONG_COLOR : GRID_NORMAL_COLOR);
                mat.opacity = level === 'strong' ? 0.85 : 0.35;
            }
        }
        mat.needsUpdate = true;
    }

    /** Ruler patch lane: rebuild the measure line/points/label in place. */
    setRuler({ start, end }) {
        this._rulerStart = start || null;
        this._rulerEnd = end || null;
        this._rebuildRuler();
    }

    _rebuildRuler() {
        if (!this.rulerGroup) return;
        this._clearGroup(this.rulerGroup);
        const start = this._rulerStart;
        const end = this._rulerEnd;
        if (!start || !this._gridSize) return;
        const THREE = this.THREE;
        // Cell CENTERS (the 2D SettlementRulerOverlay's cell() law): the
        // measure reads point-to-point, not corner-to-corner.
        const at = (cell) => new THREE.Vector3(cell.gridX + 0.5, 0.5, cell.gridY + 0.5);
        const a = at(start);
        if (end) {
            const b = at(end);
            const line = new THREE.Line(
                new THREE.BufferGeometry().setFromPoints([a, b]),
                new THREE.LineBasicMaterial({ color: 0xffd166, depthTest: false }));
            line.renderOrder = 1003;
            line.userData.census = { kind: 'rulerLine' };
            this.rulerGroup.add(line);
            const label = this._makeRulerLabel(this._rulerLabelText(start, end), a.clone().add(b).multiplyScalar(0.5));
            if (label) this.rulerGroup.add(label);
        }
        for (const p of end ? [a, at(end)] : [a]) {
            const dot = new THREE.Mesh(
                // Cell-proportioned (0.16 of a cell) — a raw indoor-scale
                // radius-4 sphere is board-wide here; 0.1 was sub-pixel at
                // fit zoom (owner report 2026-12-31: ruler clicks read as
                // dead). ~13px on screen at fit zoom.
                new THREE.SphereGeometry(0.16, 12, 12),
                new THREE.MeshBasicMaterial({ color: 0xffd166, depthTest: false }));
            dot.position.copy(p);
            dot.renderOrder = 1003;
            dot.userData.census = { kind: 'rulerPoint' };
            this.rulerGroup.add(dot);
        }
    }

    // The EXACT bytes SettlementRulerOverlay.jsx renders — feet through the
    // doc's OWN feetPerCell (never a second scale source). Refuses loudly,
    // never fabricates, when the doc carries no scale.
    _rulerLabelText(start, end) {
        if (!this._feetPerCell) {
            console.error('[settlement3dScene] ruler label refused — document carries no feetPerCell');
            return null;
        }
        const dx = end.gridX - start.gridX;
        const dy = end.gridY - start.gridY;
        return `${Math.round(Math.hypot(dx, dy) * this._feetPerCell)} ft`;
    }

    _makeRulerLabel(text, position) {
        if (!text) return null;
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.height = 96;
        const ctx0 = canvas.getContext('2d');
        if (!ctx0) {
            console.error('[settlement3dScene] No 2D canvas context for ruler label');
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
        // Board-proportional legibility (owner report 2026-12-31, settlement
        // zoom): the fixed 1.6-unit sprite was 4% of a 40-unit board — tiny.
        // Width = 12% of the board span, height from the snug canvas aspect.
        const w = (this._mapSpan || this._gridSize || 1) * 0.12;
        const h = w * (canvas.height / canvas.width);
        sprite.scale.set(w, h, 1);
        sprite.position.copy(position).add(new THREE.Vector3(0, h * 1.1, 0));
        sprite.renderOrder = 1004;
        sprite.userData.census = { kind: 'rulerLabel' };
        return sprite;
    }

    _frameCamera() {
        if (this._framed) return; // one frame per board — the board remounts per map
        this._framed = true;
        const span = this._mapSpan;
        const c = span / 2;
        this.camera.near = 0.1;
        this.camera.far = span * 12;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(c + span * 0.1, span * 0.5, c + span * 0.7);
        this.controls.target.set(c, 0, c);
        this.controls.minDistance = span * 0.06;
        this.controls.maxDistance = span * 3;
        this.controls.update();
        // P1-04: the sun rig was aimed at the ORIGIN while the board sits at
        // (span/2, span/2) — the shadow frustum covered only a corner of the
        // town, so grass shadows vanished outside it. Aim the light AND its
        // target at the board centre and park the light along the same offset
        // direction, so the whole board lives inside the shadow frustum.
        // (headless THREE stubs lack .target — the guard keeps those builds on
        // the shadow-camera-only path; real three always has both)
        if (this._sun && this._sun.target) {
            this._sun.target.position.set(c, 0, c);
            this._sun.position.set(c + span * 0.9, span * 0.75, c + span * 0.6);
        }
        const sc = this._sun.shadow.camera;
        sc.left = -span * 0.75;
        sc.right = span * 0.75;
        sc.top = span * 0.75;
        sc.bottom = -span * 0.75;
        sc.near = 1;
        sc.far = span * 4;
        sc.updateProjectionMatrix();
    }

    // ---- disposal ---------------------------------------------------------------
    _disposeObject(obj) {
        obj.traverse((o) => {
            // Building template geometries are cache-owned and shared across
            // placements — never dispose them with a single placement.
            if (o.geometry && !o.userData.sharedBuildingAsset) o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
            for (const m of mats) {
                if (o.isSprite && m.map && !this._sharedTextures.has(m.map)) m.map.dispose();
                m.dispose();
            }
        });
    }

    _clearGroup(group) {
        for (const child of [...group.children]) {
            group.remove(child);
            this._disposeObject(child);
        }
    }

    // ---- build ------------------------------------------------------------------
    // Resolves `true` ONLY when this generation fully populated the scene
    // (the HexMap3D/Map3DScene boolean contract — the dev census handle gates
    // on the first `true`).
    async buildMap(data) {
        if (!this.renderer) return false;
        const gen = ++this.buildGen;
        const { gridSize, roads, buildings, isLocalhost, feetPerCell } = data;
        this._gridSize = gridSize || 0;
        this._mapSpan = Math.max(gridSize || 1, 1);
        this._labelWorldH = labelHeightForSpan(this._mapSpan);
        // The doc's OWN scale source — the ruler label reads feet through it
        // (the SettlementRulerOverlay law: never a second scale source).
        this._feetPerCell = feetPerCell;

        this._clearGroup(this.mapGroup);
        // Phase-1 lane refs die with the old mapGroup's children (the indoor
        // clearMap precedent) — _buildGround re-arms them.
        this._gridHelper = null;
        this._hoverMesh = null;
        this._hoverCellKey = null;
        this._buildGround();
        this._buildRoads(roads || []);
        // P1-10: props after roads so the occupancy set sees every centerline.
        this._scatterProps(roads || [], buildings || []);
        await this._buildBuildings(buildings || [], isLocalhost, gen);
        this._frameCamera();
        return !this.disposed && gen === this.buildGen;
    }

    // P1-10: grass kit from public/models/textures (generated by
    // scripts/generate-stone-textures.mjs). Fire-and-apply like the hex relief
    // kit — headless stubs' inert loaders must never block the build; the flat
    // GROUND_COLOR tint stays until (or if) the kit lands.
    _loadGroundSet() {
        if (this._groundSet) return this._groundSet;
        const THREE = this.THREE;
        const loader = new THREE.TextureLoader();
        const load = (slot, srgb) => new Promise((resolve) => {
            loader.load(`/models/textures/settlement_ground_${slot}.png`, (tex) => {
                tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
                tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
                tex.anisotropy = 8;
                this._sharedTextures.add(tex);
                resolve(tex);
            }, undefined, () => {
                console.error(`[settlement3dScene] ground texture "${slot}" failed — board keeps its flat tint`);
                resolve(null);
            });
        });
        this._groundSet = Promise.all([
            load('diffuse', true), load('normal', false), load('roughness', false),
        ]).then(([diffuse, normal, roughness]) => ({ diffuse, normal, roughness }));
        return this._groundSet;
    }

    _buildGround() {
        const THREE = this.THREE;
        const span = this._mapSpan;
        const groundMat = new THREE.MeshStandardMaterial({ color: GROUND_COLOR, roughness: 1 });
        const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(span, span),
            groundMat);
        ground.rotation.x = -Math.PI / 2;
        ground.position.set(span / 2, 0, span / 2);
        ground.receiveShadow = true;
        ground.userData.census = { kind: 'ground' };
        // P1-10: the grass kit replaces the flat olive sheet — one tile per 24
        // world units, gentle undulation normal, matte roughness.
        this._loadGroundSet().then((set) => {
            if (this.disposed || !set.diffuse) return;
            const rep = Math.max(1, Math.round(span / 24));
            groundMat.map = set.diffuse;
            groundMat.map.repeat.set(rep, rep);
            if (set.normal) {
                groundMat.normalMap = set.normal;
                groundMat.normalMap.repeat.set(rep, rep);
                groundMat.normalScale.set(0.5, 0.5);
            }
            if (set.roughness) {
                groundMat.roughnessMap = set.roughness;
                groundMat.roughnessMap.repeat.set(rep, rep);
            }
            groundMat.color.set(0xffffff);
            groundMat.needsUpdate = true;
        });
        this.mapGroup.add(ground);

        // The 2D grid layer, 3D whisper (the board reads its cells without the
        // 2D line weight). The intensity lane owns its material face; the
        // resting 'normal' level is byte-identical to this whisper.
        const grid = new THREE.GridHelper(span, this._gridSize || 1, GRID_COLOR, GRID_COLOR);
        grid.position.set(span / 2, 0.01, span / 2);
        this.mapGroup.add(grid);
        this._gridHelper = grid;
        this._applyGridIntensity();
        // Hover cell highlight (Phase 1): the cell frame that tracks the
        // pointer across the board — the "which square am I on" answer while
        // orbiting, not just top-down. Settlement scale: 1 cell = 1 world
        // unit, so the frame is a 0.42-half outline sitting 0.06 above ground.
        this._hoverMesh = squareFrameMesh(this.THREE, 0.42, 0.07, 0x7fd4ff, 0.85);
        this._hoverMesh.rotation.x = -Math.PI / 2;
        this._hoverMesh.position.y = 0.06;
        this._hoverMesh.visible = false;
        this._hoverMesh.userData.census = { kind: 'hoverCell' };
        this.mapGroup.add(this._hoverMesh);
    }

    // P1-10: seeded prop scatter — trees/rocks/bushes on unoccupied cells so
    // the town board stops reading as props-on-void. Untagged instanced lanes
    // (census shape unchanged), flat-shaded to match the building set, seeded
    // per cell so the same town always grows the same grove.
// P2-04: the seeded grove law lives in the SHARED service (settlementPropScatter)
// — the 2D authoring board draws the SAME lanes as family sprites, so a town
// grows the same grove on both surfaces. This scene keeps only the 3D painting.
_scatterProps(roads, buildings) {
    const lanes = scatterSettlementProps(this._gridSize || 1, roads, buildings);
    this._placePropLanes(lanes);
}

    // P1-10 pass 2: one instanced lane per prop family/variant; canopies carry
    // per-instance color (oak/maple) through instanceColor; every lane honours
    // the per-instance height (sy) so no two props read alike.
    _placePropLanes(lanes) {
        const THREE = this.THREE;
        const place = (geo, color, items, tints = null) => {
            if (!items.length) return;
            const mat = new THREE.MeshStandardMaterial({
                color: tints ? 0xffffff : color, roughness: 0.9, flatShading: true,
            });
            const inst = new THREE.InstancedMesh(geo, mat, items.length);
            const m = new THREE.Matrix4();
            const q = new THREE.Quaternion();
            const e = new THREE.Euler();
            const p = new THREE.Vector3();
            const s = new THREE.Vector3();
            items.forEach((it, i) => {
                e.set(0, it.qy, 0);
                q.setFromEuler(e);
                p.set(it.x, 0, it.z);
                s.set(it.s, it.sy ?? it.s, it.s);
                m.compose(p, q, s);
                inst.setMatrixAt(i, m);
                if (tints) inst.setColorAt(i, tints[i]);
            });
            inst.instanceMatrix.needsUpdate = true;
            if (tints) inst.instanceColor.needsUpdate = true;
            inst.castShadow = true;
            inst.receiveShadow = true;
            this.mapGroup.add(inst);
        };
        const spruceGeo = createSpruceGeometry(THREE);
        const pineGeo = createPineGeometry(THREE);
        const { trunk: broadTrunk, crown: broadCrown } = createBroadleafGeometries(THREE);
        const { trunk: willowTrunk, crown: willowCrown } = createWillowGeometries(THREE);
        const oak = new THREE.Color(PROP_SPECIES.oak.color);
        const maple = new THREE.Color(PROP_SPECIES.maple.color);
        place(spruceGeo, PROP_SPECIES.spruce.color, lanes.spruce);
        place(pineGeo, PROP_SPECIES.pine.color, lanes.pine);
        place(broadTrunk, PROP_SPECIES.oak.trunk, lanes.broad);
        place(broadCrown, 0xffffff, lanes.broad, lanes.broad.map((it) => (it.warm ? maple : oak)));
        place(willowTrunk, PROP_SPECIES.willow.trunk, lanes.willow);
        place(willowCrown, PROP_SPECIES.willow.color, lanes.willow);
        place(createRockGeometry(THREE, 401), PROP_SPECIES.boulderA.color, lanes.rocksA);
        place(createRockGeometry(THREE, 457), PROP_SPECIES.boulderB.color, lanes.rocksB);
        const bushGeo = new THREE.IcosahedronGeometry(0.4, 0);
        bushGeo.translate(0, 0.3, 0);
        place(bushGeo, 0x35502E, lanes.bushes);
    }

    _buildRoads(roads) {
        const THREE = this.THREE;
        // The 2D junction laws, verbatim: merge order (mergers first) + tip
        // burial. "Paint order" becomes the per-road Y lift.
        const ordered = roadMergeOrder(roads);
        ordered.forEach((road, index) => {
            const points = roadRenderPoints(road, roads);
            if (points.length < 2) return; // a one-cell stub is a painted cell, not a ribbon
            const halfWidth = (road.width || DEFAULT_ROAD_WIDTH) / 2;
            const flat = ribbonVertexXZ(points, halfWidth);
            const positions = new Float32Array((flat.length / 2) * 3);
            for (let i = 0; i < flat.length / 2; i++) {
                positions[i * 3] = flat[i * 2];
                positions[i * 3 + 1] = ROAD_Y_BASE + index * ROAD_Y_STEP;
                positions[i * 3 + 2] = flat[i * 2 + 1];
            }
            const indices = [];
            const pairs = flat.length / 4; // quads between consecutive samples
            for (let i = 0; i < pairs - 1; i++) {
                const a = i * 2;
                indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
            // P1-04: joint cap discs fill the offset-strip cracks at bends
            // (hairline gaps exposing the ground below). Above-surface fill with
            // a per-sample stagger: a below-surface fill sits in the strip's own
            // shadow and still reads as a crack; coplanar discs z-fight.
            const CAP_SEGMENTS = 10;
            const CAP_LIFT = 0.02;
            // 0.94 radius tucks the disc rim under the strip's chord edges
            // (a full-radius rim peeks out between samples at bends).
            const CAP_RADIUS = halfWidth * 0.94;
            const capPos = [];
            const capIdx = [];
            const roadY = positions[1];
            for (let i = 0; i < pairs; i++) {
                const cx = (flat[i * 4] + flat[i * 4 + 2]) / 2;
                const cz = (flat[i * 4 + 1] + flat[i * 4 + 3]) / 2;
                const y = roadY + CAP_LIFT + i * 0.001;
                const c = capPos.length / 3;
                capPos.push(cx, y, cz);
                for (let s = 0; s < CAP_SEGMENTS; s++) {
                    const a = (s / CAP_SEGMENTS) * Math.PI * 2;
                    capPos.push(cx + Math.cos(a) * CAP_RADIUS, y, cz + Math.sin(a) * CAP_RADIUS);
                }
                for (let s = 0; s < CAP_SEGMENTS; s++) {
                    capIdx.push(c, c + 1 + s, c + 1 + ((s + 1) % CAP_SEGMENTS));
                }
            }
            const allPos = new Float32Array(positions.length + capPos.length);
            allPos.set(positions, 0);
            allPos.set(capPos, positions.length);
            const capBase = positions.length / 3;
            const allIdx = indices.concat(capIdx.map((v) => v + capBase));
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(allPos, 3));
            geometry.setIndex(allIdx);
            geometry.computeVertexNormals();
            const surface = ROAD_SURFACE_COLORS[road.surface] || ROAD_SURFACE_COLORS.dirt;
            const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
                color: new THREE.Color(surface.fill), roughness: 1, side: THREE.DoubleSide,
            }));
            mesh.receiveShadow = true;
            mesh.userData.census = { kind: 'roads', roadId: road.id };
            this.mapGroup.add(mesh);
        });
    }

    async _loadBuildingModel(typeId) {
        const href = settlementModelHref(typeId);
        const key = href;
        if (!BUILDING_MODEL_CACHE.has(key)) {
            BUILDING_MODEL_CACHE.set(key, (async () => {
                try {
                    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
                    const gltf = await new GLTFLoader().loadAsync(href);
                    return gltf.scene;
                } catch (err) {
                    console.error(`[settlement3dScene] building model load failed for ${href}:`, err);
                    return null;
                }
            })());
        }
        return BUILDING_MODEL_CACHE.get(key) || null;
    }

    // One placement: clone the cached template (shared geometry), own materials
    // (the hidden-dim mutates opacity per row), seat at the footprint center
    // with the orientation law. On load failure: an honest footprint placeholder
    // box in the type's roof tint + the console.error above (never silent,
    // census-identical — the map3dScene fallback-mesh precedent).
    async _placeBuilding(row, isLocalhost, gen) {
        const THREE = this.THREE;
        const def = getBuildingTypeDef(row.type);
        const group = new THREE.Group();
        group.position.set(row.x + row.w / 2, 0, row.y + row.h / 2);
        group.rotation.y = buildingRotationY(row.rotation || 0);
        group.userData.census = { kind: 'buildings' };

        const template = await this._loadBuildingModel(row.type);
        if (this.disposed || gen !== this.buildGen) return;

        let height = 1.2;
        if (template) {
            const root = template.clone(true);
            root.traverse((o) => {
                if (!o.isMesh) return;
                o.castShadow = true;
                o.receiveShadow = true;
                o.userData.sharedBuildingAsset = true; // cache owns the geometry
                if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
                else if (o.material) o.material = o.material.clone();
            });
            root.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(root);
            height = isFinite(box.max.y) ? box.max.y : 1.2;
            group.add(root);
        } else {
            const placeholder = new THREE.Mesh(
                new THREE.BoxGeometry(row.w, 1.2, row.h),
                new THREE.MeshStandardMaterial({
                    color: new THREE.Color((def || GENERIC_BUILDING_APPEARANCE).roof), roughness: 0.9,
                }));
            placeholder.position.y = 0.6;
            placeholder.castShadow = true;
            placeholder.receiveShadow = true;
            group.add(placeholder);
        }

        // Ruling 13 (owner, 2026-12-16): names are SIGNAGE — a player who can
        // see a building sees its name (the store sign), and a hidden row's
        // EXISTENCE is the only secret. The GM therefore sees hidden rows
        // dimmed WITH their label — the 2D building law verbatim (the
        // SettlementMap hidden-building describe); players never see the row.
        if (row.visible === false && !isLocalhost) return;
        if (row.visible === false) this._setDimmed(group);
        const label = this._makeLabel(row.name || (def ? def.name : 'Building'));
        label.position.y = height + 0.5;
        group.add(label);
        this.mapGroup.add(group);
    }

    async _buildBuildings(buildings, isLocalhost, gen) {
        await Promise.all(buildings.map((row) => this._placeBuilding(row, isLocalhost, gen)));
    }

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

    // ---- token patch lane (never touches mapGroup, never re-frames) ------------
    // Its OWN generation counter (tokenGen): an SSE token tick must never
    // cancel an in-flight building placement (buildGen), and vice versa —
    // the two lanes rebuild disjoint groups.
    updateTokens(data) {
        if (!this.renderer || !this.tokenGroup) return;
        const gen = ++this.tokenGen;
        const {
            players, placedItems, tokenOffsets, playerAvatars, npcImages, campaignName, isLocalhost,
        } = data;
        this._clearGroup(this.tokenGroup);
        this._rebuildPlayerTokens(players || [], tokenOffsets, playerAvatars, gen);
        this._rebuildItemTokens({
            placedItems: placedItems || [], tokenOffsets, npcImages, campaignName, isLocalhost, gen,
        });
    }

    _rebuildPlayerTokens(players, tokenOffsets, playerAvatars, gen) {
        const offsets = tokenOffsets || { players: new Map(), items: new Map() };
        for (const p of players) {
            const fan = tokenFanOffset(offsets.players, p.id);
            // The 2D buried law verbatim: an entry EXISTS ⇒ the token shares a
            // crowded cell (isStackedToken, including the centred stack top).
            const buried = isStackedToken(offsets.players, p.id);
            const token = this._makeToken(p.name || 'Player', TOKEN_COLORS.player, buried);
            token.userData.census = { kind: 'players' };
            token.position.set(p.gridX + 0.5 + fan.dx, 0, p.gridY + 0.5 + fan.dy);
            this.tokenGroup.add(token);
            this._addTokenFootprint(p.gridX, p.gridY);
            // Phase 6 flight: the altitude rides the token patch lane (never a
            // board rebuild) — the body lifts off the cell while the footprint
            // frame stays on the floor cell. players[] is the ONLY altitude
            // lane (the tokenAltitude.js field law) — item tokens never lift.
            this._applyTokenAltitude(token, p);
            const url = playerAvatars ? playerAvatars[p.id] : null;
            if (url) this._attachAvatar(token, url, gen);
        }
    }

    _rebuildItemTokens({ placedItems, tokenOffsets, npcImages, campaignName, isLocalhost, gen }) {
        const offsets = tokenOffsets || { players: new Map(), items: new Map() };
        const items = placedItems.filter((i) => CREATURE_ITEM_TYPES.includes(i.type));
        const monsters = items.filter((i) => i.type === 'monster');
        const npcs = items.filter((i) => i.type === 'npc');
        for (const item of [...monsters, ...npcs]) { // monsters paint first (the 2D stack order)
            const isMonster = item.type === 'monster';
            // The hidden law: players never see a hidden row; the GM sees it dimmed.
            if (item.visible === false && !isLocalhost) continue;
            const fan = tokenFanOffset(offsets.items, item.id);
            const buried = isStackedToken(offsets.items, item.id);
            const palette = isMonster ? TOKEN_COLORS.monster : TOKEN_COLORS.npc;
            const token = this._makeToken(item.name || 'NPC', palette, buried);
            token.userData.census = { kind: isMonster ? 'monsters' : 'npcs' };
            token.position.set(item.gridX + 0.5 + fan.dx, 0, item.gridY + 0.5 + fan.dy);
            if (item.visible === false) this._setDimmed(token); // GM lane only (above)
            this.tokenGroup.add(token);
            this._addTokenFootprint(item.gridX, item.gridY, item.visible === false);
            const url = itemAvatarUrl(item, campaignName, npcImages);
            if (url) this._attachAvatar(token, url, gen);
        }
    }

    // Phase-1 cell anchor: a square frame ON the token's cell boundary (inset
    // 0 — inside the boundary the base puck would hide it) at the TRUE cell
    // center: the stack fan offset is CANCELLED, so every member of a
    // crowded-cell stack anchors the SAME cell. It rides tokenGroup (cleared
    // with every token patch) — never inside a token group, which would
    // inherit the fan offset. Light lattice color, 0.8 opacity, just above
    // the ground/road lifts (0.05) and below the hover frame (0.06) — the two
    // frames are concentric, non-overlapping bands.
    _addTokenFootprint(gridX, gridY, dimmed = false) {
        const footprint = squareFrameMesh(this.THREE, 0.5, 0.075, GRID_STRONG_COLOR, 0.8);
        footprint.rotation.x = -Math.PI / 2;
        footprint.position.set(gridX + 0.5, FOOTPRINT_Y, gridY + 0.5);
        footprint.userData.census = { kind: 'tokenFootprint' };
        if (dimmed) this._setDimmed(footprint); // the GM hidden-row law covers the anchor too
        this.tokenGroup.add(footprint);
    }

    // Phase 6 flight (the indoor _makeAltitudeDropLine, settlement scale): a
    // unit-height vertical segment (scaled by _applyTokenAltitude) from the
    // footprint frame up to the lifted body, so the cell anchor reads even at
    // play zoom where the footprint alone is ambiguous. Amber family, matching
    // the indoor drop-line and the sheet listing (one concept, one color).
    // NOTE: the line rides the token group, so on a crowded cell it carries
    // the stack-fan offset while the footprint frame stays at the TRUE cell
    // center — the settlement's own fan law; the line still bridges body↔cell.
    _makeAltitudeDropLine() {
        const THREE = this.THREE;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
        const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xfcd34d, transparent: true, opacity: 0.8 }));
        line.position.y = FOOTPRINT_Y;
        line.userData.census = { kind: 'altitudeDropLine' };
        return line;
    }

    /**
     * Phase 6 flight (the indoor _applyTokenAltitude, settlement scale): apply
     * ONE token's altitude — lift the bodyGroup to the doc-scale conversion and
     * grow/shrink the drop-line from the footprint frame to the body base. The
     * GROUP never moves off the cell (position stays (cellX, 0, cellZ)): the
     * footprint/ring lane is the cell anchor and must survive orbit at any
     * altitude (the projection anchor law — any future projection off a token
     * reads the lifted body child, never the group position). Absent/junk
     * altitude reads the ground band via getAltitudeFt — the body sits at y 0
     * and no drop-line exists (honest absence, never a fabricated height).
     * The ft→units conversion rides the SHARED converter through the doc's OWN
     * feetPerCell (the ruler lane's scale law — never a second scale source);
     * a doc without a legal scale REFUSES the lift loudly rather than
     * fabricating a height from a missing scale.
     */
    _applyTokenAltitude(token, player) {
        const altitudeFt = getAltitudeFt(player);
        let lift = 0;
        if (altitudeFt > GROUND_ALTITUDE_FT) {
            // Settlement world law: 1 cell = 1 world unit (owner ruling 12).
            lift = ftToUnits(altitudeFt, this._feetPerCell, 1);
            if (lift == null) {
                console.error('[settlement3dScene] altitude lift refused — document carries no feetPerCell (the ruler lane\'s scale law)');
                return;
            }
        }
        const body = token.children.find((c) => c.userData.isTokenBody);
        if (body) body.position.y = lift;
        let drop = token.children.find((c) => c.userData.census?.kind === 'altitudeDropLine');
        if (lift > 0) {
            if (!drop) {
                drop = this._makeAltitudeDropLine();
                token.add(drop);
            }
            // Footprint frame (FOOTPRINT_Y) → body base (lift): the segment
            // spans exactly the airborne gap.
            drop.scale.y = lift - FOOTPRINT_Y;
        } else if (drop) {
            this._disposeObject(drop);
            token.remove(drop);
        }
    }

    // The token disc: cylinder + ring + name label (the map3dScene _makeToken
    // idiom at settlement scale, opaque like the 2D discs; buried fan members
    // fade at the 2D .settlement-token-buried law).
    // Phase 6 flight (the indoor _makeToken bodyGroup split, settlement scale):
    // the token SPLITS in two — the FLOOR lane (the ring) stays on the group
    // at y≈0 (the Phase-1 cell anchor that must survive orbit at ANY altitude;
    // the cell footprint frame rides tokenGroup separately, fan-cancelled),
    // and the BODY lane (base puck + monogram/portrait + label) rides a
    // bodyGroup that _applyTokenAltitude lifts off the cell. Grounded tokens
    // are byte-identical: the bodyGroup sits at y 0.
    _makeToken(name, palette, buried) {
        const THREE = this.THREE;
        const g = new THREE.Group();
        const opacity = buried ? 0.55 : 1;
        const bodyGroup = new THREE.Group();
        bodyGroup.userData.isTokenBody = true;
        g.add(bodyGroup);
        const body = new THREE.Mesh(
            new THREE.CylinderGeometry(TOKEN_RADIUS, TOKEN_RADIUS, TOKEN_HEIGHT, 24),
            new THREE.MeshStandardMaterial({ color: palette.fill, roughness: 0.5, transparent: opacity < 1, opacity }));
        body.position.y = TOKEN_HEIGHT / 2;
        body.castShadow = true;
        bodyGroup.add(body);
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(TOKEN_RADIUS - 0.04, TOKEN_RADIUS, 28),
            new THREE.MeshBasicMaterial({ color: palette.stroke, side: THREE.DoubleSide, transparent: opacity < 1, opacity }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.005;
        g.add(ring);
        // P1-07: monogram fallback face standing over the base — a token never
        // rides as a bare cylinder; arriving art swaps it in _attachAvatar.
        const monogram = this._makeMonogram(name, palette.stroke, opacity);
        monogram.position.y = TOKEN_HEIGHT + TOKEN_RADIUS * 1.2;
        bodyGroup.add(monogram);
        const label = this._makeLabel(name);
        label.position.y = TOKEN_HEIGHT + TOKEN_RADIUS * 2.6 + this._labelWorldH * 0.75;
        bodyGroup.add(label);
        return g;
    }

    // P1-07: designed fallback face — initial monogram on a dark disc with the
    // token's stroke ring (settlement scale), so art-less tokens carry identity.
    _makeMonogram(name, color, opacity = 1) {
        const THREE = this.THREE;
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        // P1-07: shared draw (services/maps/tokenMonogram.js) — tolerant of the
        // headless suites' partial canvas stubs; real contexts always draw.
        drawMonogramDisc(canvas.getContext('2d'), (name || '?').charAt(0), monogramRingHex(color));
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity }));
        sprite.scale.set(TOKEN_RADIUS * 2.4, TOKEN_RADIUS * 2.4, 1);
        sprite.userData.isTokenMonogram = true;
        sprite.userData.census = { kind: 'tokenMonogram' };
        return sprite;
    }

    // P1-07: portrait rides as a BILLBOARD sprite standing over the base — the
    // old flat top-cap disc was edge-on (invisible) at every play angle.
    _makeAvatar(texture) {
        const THREE = this.THREE;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        sprite.scale.set(TOKEN_RADIUS * 2.4, TOKEN_RADIUS * 2.4, 1);
        sprite.position.y = TOKEN_HEIGHT + TOKEN_RADIUS * 1.2;
        sprite.userData.census = { kind: 'avatar' };
        return sprite;
    }

    _loadTexture(url) {
        if (this._textureCache[url]) return this._textureCache[url];
        const THREE = this.THREE;
        this._textureCache[url] = new Promise((resolve) => {
            this._textureLoader.load(url,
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

    _attachAvatar(token, url, gen) {
        this._loadTexture(url).then((tex) => {
            if (!tex || gen !== this.tokenGen || this.disposed) return;
            // P1-07: art swap — the monogram fallback leaves, the portrait arrives.
            // (Phase 6: the monogram rides the token's bodyGroup — the lane
            // _applyTokenAltitude lifts — so the swap searches there; the
            // arriving portrait inherits the lift, the indoor idiom.)
            const body = token.children.find((c) => c.userData.isTokenBody);
            const mono = (body || token).children.find((c) => c.userData.isTokenMonogram);
            if (mono) mono.parent.remove(mono);
            (body || token).add(this._makeAvatar(tex));
        });
    }

    // ---- live census (dev handle) ------------------------------------------------
    // Reads the LIVE scene graph every call (the Map3DScene.getCensus law):
    // patch-lane writes show through with no remount. Phase-1 readability
    // lanes (plan 3d-gameplay.md): hover highlight, per-token cell footprints,
    // ruler lane — every tagged kind gets a seed so an unknown kind can never
    // NaN the object.
    getCensus() {
        const census = {
            buildings: 0, roads: 0, players: 0, npcs: 0, monsters: 0,
            hoverCell: 0, tokenFootprint: 0, rulerLine: 0, rulerPoint: 0, rulerLabel: 0,
            // Phase 6 flight: the amber drop-line census — counts the AIRBORNE
            // tokens only (the grounded board reads an honest 0, the indoor
            // map3dScene census kind verbatim).
            altitudeDropLine: 0,
        };
        const visit = (obj) => {
            const kind = obj.userData?.census?.kind;
            if (kind && kind in census) census[kind] += 1;
            for (const child of obj.children) visit(child);
        };
        if (this.mapGroup) this.mapGroup.children.forEach(visit);
        if (this.tokenGroup) this.tokenGroup.children.forEach(visit);
        if (this.rulerGroup) this.rulerGroup.children.forEach(visit);
        return census;
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        if (this._raf) cancelAnimationFrame(this._raf);
        this._resizeObserver?.disconnect();
        this._resizeObserver = null;
        if (this.mapGroup) this._clearGroup(this.mapGroup);
        if (this.tokenGroup) this._clearGroup(this.tokenGroup);
        if (this.rulerGroup) {
            this._clearGroup(this.rulerGroup);
            if (this.scene) this.scene.remove(this.rulerGroup);
            this.rulerGroup = null;
        }
        // Phase-1 lane refs die with their groups (the indoor clearMap precedent).
        this._gridHelper = null;
        this._hoverMesh = null;
        this._hoverCellKey = null;
        for (const tex of this._sharedTextures) tex.dispose();
        this._sharedTextures.clear();
        this.renderer?.dispose();
        if (this.renderer?.domElement?.parentNode) {
            this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
        }
    }
}
