import { CELL_SIZE, HIDDEN_MARKER_OPACITY } from '../../../config/mapConfig.js';
import { knownFloorStyle } from '../../../config/floorStyles.js';
import { knownWallStyle } from '../../../config/wallStyles.js';
import { getAssetUrl } from './map3dAssets.js';
import { createOverlayGroup } from './map3dSpellOverlays.js';
import { computeEffectiveWalls } from '../../../services/maps/effectiveWalls.js';
import { buildCavernLoops } from '../../../services/maps/cavernContours.js';
import { applyCameraStep } from '../../../services/maps/cameraStep.js';
import { drawLabelPlate } from '../../../services/maps/labelPlate.js';
import { drawMonogramDisc, monogramRingHex } from '../../../services/maps/tokenMonogram.js';
import { isItemVisible, isCreatureToken, isPlayerVisible } from './map3dVisibility.js';
// P1-11: the shared prop kit — minted encounter maps place species (spruce/
// pine/oak/maple/willow/boulderA/boulderB) rendered procedurally here; the
// settlement board shares the same geometry service.
import { PROP_SPECIES, isPropSpecies, createSpruceGeometry, createPineGeometry, createBroadleafGeometries, createWillowGeometries, createRockGeometry } from '../../../services/maps/propGeometry.js';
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
        this._resizeObserver = null;
        this._assetCache = {};
        this._textureCache = {};
        this._sharedTextures = new Set();
        this._flameTex = null;
        this._wallTex = null;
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
            gridSize, walls, items, players, fog, isLocalhost,
            npcImages, playerAvatars, bgFill, floorStyle, wallStyle, lastKnown,
        } = data;
        this.gridSize = gridSize;
        this.half = (gridSize * CELL_SIZE) / 2;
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
        await this._buildPlacedItems(items, fog, isLocalhost, gen);
        if (gen !== this.buildGen || this.disposed) return false;
        this._buildPlayers(players, fog, isLocalhost, playerAvatars, gen);
        this._buildNpcs(items, fog, isLocalhost, npcImages, gen);
        this._buildLastKnownTokens(items, fog, isLocalhost, lastKnown);
        this._buildPointLights(items, fog, isLocalhost);
        this._buildFog(fog, isLocalhost);
        this._frameCamera(gridSize);
        return true;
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
            fogCells: 0,
            overlays: 0,
            items: {},
        };
        const visit = (obj) => {
            const tag = obj.userData.census;
            if (tag) {
                if (tag.kind === 'item') {
                    census.items[tag.type] = (census.items[tag.type] || 0) + 1;
                } else if (tag.kind === 'avatar') {
                    // Art-presence lane (backlog 2026-11-11 IE): read the live
                    // material, not a build-time flag — a disc counts as
                    // textured only when its map carries a resolved image.
                    census.avatars += 1;
                    const map = obj.material && obj.material.map;
                    if (map && map.image) census.textured += 1;
                } else if (tag.kind === 'lastKnown') {
                    // Last-seen ghost lane: count + a live-material dim proof,
                    // mirroring the avatar/textured split (reads the scene,
                    // never a build-time flag) so a future ride can prove the
                    // muted face without pixels.
                    census.lastKnown += 1;
                    // Which cell the memory sits on (pin-law proof without
                    // pixels) — read off the live object's tag, mirroring how
                    // the items bucket is derived.
                    census.lastKnownCells.push(tag.cell);
                    const meshes = obj.children.filter((o) => o.isMesh && o.material);
                    if (meshes.length && meshes.every((o) => o.material.transparent
                        && o.material.opacity === HIDDEN_MARKER_OPACITY)) {
                        census.lastKnownDimmed += 1;
                    }
                } else {
                    census[tag.kind] += tag.count ?? (obj.isInstancedMesh ? obj.count : 1);
                }
            }
            // _makeAvatar discs are token CHILDREN (added async once the
            // texture resolves), so a top-level pass can never see them —
            // recurse into every branch (the graph is small; this stays a
            // traversal, never a parallel bookkeeping mirror).
            for (const child of obj.children) visit(child);
        };
        if (this.mapGroup) this.mapGroup.children.forEach(visit);
        if (this.overlayGroup) this.overlayGroup.children.forEach(visit);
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

    _makeToken(name, color, stroke) {
        const THREE = this.THREE;
        const g = new THREE.Group();
        // P1-07 pass 2 (owner): the billboard portrait carries identity now, so
        // the cylinder is a base puck at HALF height (48 → 24); portrait and
        // label anchors follow the new top.
        const body = new THREE.Mesh(
            new THREE.CylinderGeometry(20, 20, 24, 24),
            new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.85 }));
        body.position.y = 12;
        body.castShadow = true;
        g.add(body);
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(18, 20, 28),
            new THREE.MeshBasicMaterial({ color: stroke, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.5;
        g.add(ring);
        // P1-07: monogram fallback face standing over the base — a token never
        // rides as a bare cylinder; arriving art swaps it via _attachAvatarSprite.
        const monogram = this._makeMonogram(name, stroke);
        monogram.position.y = 46;
        g.add(monogram);
        // Labels are always built; setToggles flips .visible so toggling
        // never needs a scene rebuild.
        const label = this._makeLabel(name);
        label.position.y = 76;
        g.add(label);
        return g;
    }

    // P1-07: designed fallback face — initial monogram on a dark disc with the
    // token's stroke ring, so art-less tokens still carry identity at play zoom.
    _makeMonogram(name, color) {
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
        sprite.scale.set(44, 44, 1);
        sprite.userData.isTokenMonogram = true;
        sprite.userData.census = { kind: 'tokenMonogram' };
        return sprite;
    }

    // P1-07: art swap — the monogram fallback leaves, the portrait sprite arrives.
    _attachAvatarSprite(token, tex) {
        const mono = token.children.find((c) => c.userData.isTokenMonogram);
        if (mono) token.remove(mono);
        token.add(this._makeAvatar(tex));
    }

    _buildPlayers(players, fog, isLocalhost, playerAvatars, gen) {
        for (const p of players) {
            if (!isPlayerVisible(p, fog, isLocalhost)) continue;
            const token = this._makeToken(p.name, COLORS.player, COLORS.playerStroke);
            token.userData.census = { kind: 'players' };
            token.position.set(this.cellX(p.gridX), 0, this.cellZ(p.gridY));
            this.mapGroup.add(token);
            const url = playerAvatars ? playerAvatars[p.id] : null;
            if (url) {
                this._loadTexture(url).then((tex) => {
                    if (!tex || gen !== this.buildGen || this.disposed) return;
                    this._attachAvatarSprite(token, tex);
                });
            }
        }
    }

    _buildNpcs(items, fog, isLocalhost, npcImages, gen) {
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
            const token = this._makeToken(item.name || 'NPC',
                isMonster ? COLORS.monster : COLORS.npc,
                isMonster ? COLORS.monsterStroke : COLORS.npcStroke);
            token.userData.census = { kind: isMonster ? 'monsters' : 'npcs' };
            token.position.set(this.cellX(item.gridX), 0, this.cellZ(item.gridY));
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
    _buildLastKnownTokens(items, fog, isLocalhost, lastKnown) {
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
            const token = this._makeToken(
                `${placedItemLabel(item)} — last seen here`,
                LAST_KNOWN.body, LAST_KNOWN.ring);
            token.userData.census = { kind: 'lastKnown', cell: cellKey };
            // CONDITIONAL LIFT (see LAST_KNOWN_LIFT): grounded on the memory
            // cell while it stays out of the visitor's fog set (same y-base
            // the live tokens use); lifted above the fog roof only once the
            // cell has re-fogged, where a ground mesh would be buried.
            token.position.set(this.cellX(cell.gridX),
                fog.has(cellKey) ? LAST_KNOWN_LIFT : 0,
                this.cellZ(cell.gridY));
            this._setDimmed(token);
            this.mapGroup.add(token);
        }
    }

    _buildPointLights(items, fog, isLocalhost) {
        const THREE = this.THREE;
        let count = 0;
        for (const item of items || []) {
            if ((item.type === 'torch' || item.type === 'firepit') && isItemVisible(item, fog, isLocalhost) && count < MAX_POINT_LIGHTS) {
                // P1-03: torch pools carry the room now — brighter, longer throw.
                const l = new THREE.PointLight(0xff9440, 3, 200, 2);
                l.position.set(this.cellX(item.gridX), 14, this.cellZ(item.gridY));
                // Always built; setToggles flips .visible (invisible lights
                // are skipped by the renderer), so toggling needs no rebuild.
                l.userData.isTorchLight = true;
                l.userData.census = { kind: 'torchLights' };
                l.visible = this.showTorch;
                this.mapGroup.add(l);
                count += 1;
            }
        }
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
    _makeAvatar(texture) {
        const THREE = this.THREE;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        sprite.scale.set(44, 44, 1);
        sprite.position.y = 46;
        sprite.userData.census = { kind: 'avatar' };
        return sprite;
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        if (this._raf) cancelAnimationFrame(this._raf);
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
