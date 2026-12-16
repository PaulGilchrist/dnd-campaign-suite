// @maintained-by-ai 2026-12-16
// 3D gallery driver (settlement-maps Phase 1 Step-2 gate): loads every
// bespoke per-type GLB from public/models/settlements/ (owner ruling 12
// outcome — one GLB per building type, tint AND yard features baked in),
// places one per registry type in a 6-column grid with a label, and flags
// #gallery-status ready once all 23 slots are on screen — the Playwright
// capture waits on that, so a broken GLB shows as a MISSING slot, never a
// silent empty frame. No scene-time tinting: the baked colors ARE the registry
// tints, so what this page shows is exactly what Phase 5 will load.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BUILDING_TYPES } from '../src/config/settlementConfig.js';

const stage = document.getElementById('stage');
const status = document.getElementById('gallery-status');

const COLS = 6;
const SPACING = 8;
const WIDTH = 1720;
const HEIGHT = 1080;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#241f19');

const camera = new THREE.PerspectiveCamera(45, WIDTH / HEIGHT, 0.1, 500);
camera.position.set(0, 46, 38);
camera.lookAt(0, 0, 1);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(WIDTH, HEIGHT);
stage.append(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x3a332a, 0.9));
const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
sun.position.set(-10, 16, 8);
scene.add(sun);

const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300),
    new THREE.MeshStandardMaterial({ color: '#2e2820', roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

function labelSprite(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e8dfc8';
    ctx.font = '600 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 48);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(canvas),
        transparent: true,
    }));
    sprite.scale.set(6, 1.1, 1);
    return sprite;
}

// Owner ruling 2026-12-16: display text naming a building type is Title Case
// with spaces — the snake_case id stays the data key (registry ids,
// buildings[].type), never the human-facing label.
function typeLabel(typeId) {
    return typeId
        .split('_')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
}

const loader = new GLTFLoader();
let loaded = 0;

async function build() {
    const rows = Math.ceil(BUILDING_TYPES.length / COLS);
    for (let i = 0; i < BUILDING_TYPES.length; i += 1) {
        const type = BUILDING_TYPES[i];
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        const x = (col - (COLS - 1) / 2) * SPACING;
        const z = (row - (rows - 1) / 2) * SPACING;

        try {
            const gltf = await loader.loadAsync(`/models/settlements/${type.id}.glb`);
            gltf.scene.position.set(x, 0, z);
            scene.add(gltf.scene);
        } catch {
            status.textContent = `MISSING ${type.id}.glb`;
            return;
        }

        const label = labelSprite(typeLabel(type.id));
        label.position.set(x, 3.4, z);
        scene.add(label);

        loaded += 1;
        status.textContent = `ready ${loaded}/${BUILDING_TYPES.length}`;
    }
    renderer.render(scene, camera);
}

build();