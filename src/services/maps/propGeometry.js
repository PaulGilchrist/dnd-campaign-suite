// Shared prop-geometry kit (P1-11, owner-signed P1-10 family): the species
// geometry + deterministic scatter hash used by BOTH the settlement board
// (Settlement3D/settlement3dScene.js instanced lanes) and minted encounter
// maps (Map3D/map3dScene.js placed-item lane + the outdoor mint generator's
// BIOME_FEATURES species weights). One source of truth — a species added
// here is available to both boards and to the 2D family-sprite mapping
// (itemSprites.js reads PROP_SPECIES).
//
// Geometry factories take THREE as a parameter: the scene classes hold their
// THREE reference per-instance (headless test stubs differ), and module scope
// must stay stub-free.

// Deterministic cell hash (the settlement scatter's seed law, now shared):
// same inputs, same value, across reloads and both boards.
export const hashCell = (x, y, s) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return h - Math.floor(h);
};

// The species registry: type ids the mint pipeline may place and the 3D map
// scene renders procedurally (no GLB art — these are the low-poly kit).
// `family` is the 2D sprite family (itemSprites.js maps species → family art);
// `color`/`trunk` are the material hexes (flat-shaded standard materials).
export const PROP_SPECIES = {
    spruce: { family: 'tree', color: 0x2d5e37, trunk: null },
    pine: { family: 'tree', color: 0x35682f, trunk: null },
    oak: { family: 'tree', color: 0x3a6b35, trunk: 0x6b4a2b },
    maple: { family: 'tree', color: 0x9a6b2f, trunk: 0x6b4a2b },
    willow: { family: 'tree', color: 0x7a9b57, trunk: 0x7a5c3a },
    boulderA: { family: 'boulder', color: 0x8a8578, trunk: null },
    boulderB: { family: 'boulder', color: 0x7e7a6e, trunk: null },
    // Underwater-encounters plan Phase 1: sea-item species. Each carries its
    // OWN 2D sprite family (family === own type id — public/images/items/<id>.png,
    // rendered by scripts/item-art/sea_items.py) and procedural 3D geometry
    // (createSeaItemGeometries). They are mint-placed by BIOME_FEATURES.water.
    kelp: { family: 'kelp', color: 0x2e5e3a, trunk: null },
    coral: { family: 'coral', color: 0xc8503f, trunk: null },
    seaStack: { family: 'seaStack', color: 0x8a8578, trunk: null },
    wreck: { family: 'wreck', color: 0x7a5c3a, trunk: null },
    debris: { family: 'debris', color: 0x8a8578, trunk: null },
};

// The sea-item species set (underwater-encounters Phase 1). Exported so the 2D
// dispatch (PlacedItems) and the 3D species dispatch (map3dScene) can gate on
// membership without re-deriving the family names.
export const SEA_ITEM_TYPES = ['kelp', 'coral', 'seaStack', 'wreck', 'debris'];

export function isSeaItem(type) {
    return SEA_ITEM_TYPES.includes(type);
}

export function isPropSpecies(type) {
    return Object.prototype.hasOwnProperty.call(PROP_SPECIES, type);
}

export function speciesFamily(type) {
    return PROP_SPECIES[type]?.family || null;
}

// ---- geometry factories (settlement-unit scale: 1 unit = 1 board cell) -----

// Spruce: narrow tall cone. Pine: broad short cone. Two silhouettes so a
// conifer stand never reads as one repeated solid.
export function createSpruceGeometry(THREE) {
    const geo = new THREE.ConeGeometry(0.45, 2.2, 6);
    geo.translate(0, 1.1, 0);
    return geo;
}

export function createPineGeometry(THREE) {
    const geo = new THREE.ConeGeometry(0.7, 1.5, 7);
    geo.translate(0, 0.75, 0);
    return geo;
}

// Broadleaf pair (oak green / maple amber): visible trunk + hash-jittered
// crown blob. The jitter is baked once per call so every instance shares the
// baked silhouette (settlement) or clones it (map3d lane).
export function createBroadleafGeometries(THREE) {
    const trunk = new THREE.CylinderGeometry(0.12, 0.16, 1.1, 6);
    trunk.translate(0, 0.55, 0);
    const crown = new THREE.IcosahedronGeometry(0.75, 1);
    const pos = crown.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const n = hashCell(Math.round(x * 29) + Math.round(z * 31) * 3, Math.round(y * 43), 503);
        const k = 0.8 + n * 0.45;
        pos.setXYZ(i, x * k, y * k * 0.85, z * k);
    }
    crown.computeVertexNormals();
    crown.translate(0, 1.5, 0);
    return { trunk, crown };
}

// Willow: slender tall trunk under a WIDE, flat drooping crown in willow
// olive — the silhouette says willow at a glance.
export function createWillowGeometries(THREE) {
    const trunk = new THREE.CylinderGeometry(0.1, 0.14, 1.6, 6);
    trunk.translate(0, 0.8, 0);
    const crown = new THREE.IcosahedronGeometry(0.95, 1);
    const pos = crown.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const n = hashCell(Math.round(x * 23) + Math.round(z * 29) * 5, Math.round(y * 37), 907);
        const k = 0.8 + n * 0.4;
        pos.setXYZ(i, x * k, y * k * 0.45, z * k);
    }
    crown.computeVertexNormals();
    crown.translate(0, 1.5, 0);
    return { trunk, crown };
}

// Boulder: hash-jittered icosahedron (baked per seed, so two shapes can serve
// one board) squashed and sunk into the ground — a boulder, not a grey die.
export function createRockGeometry(THREE, seed) {
    const geo = new THREE.IcosahedronGeometry(0.5, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const n = hashCell(Math.round(x * 37), Math.round(y * 41) + Math.round(z * 53) * 7, seed);
        const k = 0.75 + n * 0.5;
        pos.setXYZ(i, x * k, y * k * 0.72, z * k);
    }
    geo.computeVertexNormals();
    geo.translate(0, 0.22, 0);
    return geo;
}

// ── Underwater-encounters Phase 1: sea-item procedural geometry ─────────────
// The 3D twin of scripts/item-art/sea_items.py — low-poly flat-shaded parts
// mirroring each sprite's silhouette. createSeaItemGeometries returns an array
// of {geo, color} parts so multi-color species (coral, wreck) can add several
// meshes in map3dScene's _speciesProto dispatch.

const SEA_COLORS = {
    kelpDark: 0x2e5e3a, kelpMid: 0x35683f, kelpLight: 0x3f7a4a,
    coralRed: 0xc8503f, coralOrange: 0xd8763f, coralPink: 0xc86a8a, coralPurple: 0x8a5a9a,
    rock: 0x8a8578, rockDark: 0x6e6a5e,
    wood: 0x7a5c3a, woodDark: 0x5a4228, woodLight: 0x8f6f47,
};

// Hash-jittered icosahedron (the boulder's recipe) squashed on Y.
function seaIco(THREE, r, seed, squash, jit = 0.4) {
    const geo = new THREE.IcosahedronGeometry(r, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const n = hashCell(Math.round(x * 37) + Math.round(z * 53) * 7, Math.round(y * 41), seed);
        const k = 1 - jit + jit * n;
        pos.setXYZ(i, x * k, y * k * squash, z * k);
    }
    geo.computeVertexNormals();
    return geo;
}

// Tapered tube based at the origin, leaning (leanX about X, leanZ about Z),
// then moved to (bx, bz) — the frond/branch/mast primitive. Option-object
// signature keeps the helper under the max-params ratchet.
function seaBlade(THREE, { rBottom, rTop, h, segs = 5, leanX = 0, leanZ = 0, bx = 0, bz = 0 }) {
    const geo = new THREE.CylinderGeometry(rTop, rBottom, h, segs);
    geo.translate(0, h / 2, 0);
    if (leanX) geo.rotateX(leanX);
    if (leanZ) geo.rotateZ(leanZ);
    geo.translate(bx, 0, bz);
    return geo;
}

function seaBox(THREE, { sx, sy, sz, rx = 0, ry = 0, rz = 0, px = 0, py = 0, pz = 0 }) {
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    if (rx) geo.rotateX(rx);
    if (ry) geo.rotateY(ry);
    if (rz) geo.rotateZ(rz);
    geo.translate(px, py, pz);
    return geo;
}

function seaKelp(THREE) {
    const parts = [];
    const hold = seaIco(THREE, 0.36, 3, 0.6, 0.3);
    hold.translate(0, 0.12, 0);
    parts.push({ geo: hold, color: SEA_COLORS.kelpDark });
    const slots = [SEA_COLORS.kelpDark, SEA_COLORS.kelpMid, SEA_COLORS.kelpLight];
    for (let i = 0; i < 9; i += 1) {
        const a = (i / 9) * Math.PI * 2;
        const h = 2.2 + (i % 3) * 0.3;
        const lean = 0.34 + (i % 2) * 0.1;
        const tx = Math.cos(a);
        const tz = Math.sin(a);
        parts.push({
            geo: seaBlade(THREE, { rBottom: 0.2, rTop: 0.03, h, leanX: tz * lean, leanZ: -tx * lean, bx: tx * 0.22, bz: tz * 0.22 }),
            color: slots[i % 3],
        });
    }
    for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 + 0.35;
        const tx = Math.cos(a);
        const tz = Math.sin(a);
        parts.push({
            geo: seaBlade(THREE, { rBottom: 0.15, rTop: 0.03, h: 1.5 + (i % 2) * 0.2, leanX: tz * 0.16, leanZ: -tx * 0.16, bx: tx * 0.1, bz: tz * 0.1 }),
            color: SEA_COLORS.kelpLight,
        });
    }
    return parts;
}

function seaCoral(THREE) {
    const parts = [];
    const base = seaIco(THREE, 0.5, 5, 0.5, 0.35);
    base.translate(0, 0.12, 0);
    parts.push({ geo: base, color: SEA_COLORS.rockDark });
    const blobs = [
        [0, 0, 0.55, 0.62, SEA_COLORS.coralRed],
        [0.75, 0.45, 0.42, 0.44, SEA_COLORS.coralOrange],
        [-0.65, 0.5, 0.4, 0.4, SEA_COLORS.coralPink],
        [0.25, -0.75, 0.38, 0.38, SEA_COLORS.coralOrange],
        [-0.6, -0.5, 0.34, 0.34, SEA_COLORS.coralPurple],
    ];
    blobs.forEach(([bx, bz, by, br, color], i) => {
        const g = seaIco(THREE, br, 7 + i * 4, 0.85, 0.3);
        g.translate(bx, by, bz);
        parts.push({ geo: g, color });
    });
    const branches = [
        [-0.3, -0.2, 0.9, SEA_COLORS.coralPink, 0.35, 0],
        [0.5, 0.1, 0.8, SEA_COLORS.coralRed, -0.3, 0.3],
        [0.1, 0.6, 0.75, SEA_COLORS.coralPurple, 0.3, -0.3],
    ];
    branches.forEach(([bx, bz, h, color, lx, lz]) => {
        parts.push({ geo: seaBlade(THREE, { rBottom: 0.11, rTop: 0.02, h, leanX: lx, leanZ: lz, bx, bz }), color });
    });
    return parts;
}

function seaSeaStack(THREE) {
    const parts = [];
    const ba = seaIco(THREE, 0.7, 11, 0.6, 0.45);
    ba.translate(-0.4, 0.3, 0.2);
    parts.push({ geo: ba, color: SEA_COLORS.rock });
    const bb = seaIco(THREE, 0.55, 17, 0.6, 0.45);
    bb.translate(0.5, 0.25, -0.3);
    parts.push({ geo: bb, color: SEA_COLORS.rockDark });
    const col = new THREE.CylinderGeometry(0.3, 0.55, 2.1, 6);
    col.rotateX(0.06);
    col.rotateZ(0.05);
    col.translate(0.1, 1.35, 0);
    parts.push({ geo: col, color: SEA_COLORS.rock });
    const cap = seaIco(THREE, 0.34, 23, 0.8, 0.4);
    cap.translate(0.22, 2.3, 0.1);
    parts.push({ geo: cap, color: SEA_COLORS.rockDark });
    const chip = seaIco(THREE, 0.28, 29, 0.7, 0.4);
    chip.translate(0.9, 0.15, 0.5);
    parts.push({ geo: chip, color: SEA_COLORS.rock });
    return parts;
}

function seaWreck(THREE) {
    const parts = [];
    const rz = 0.25;
    const px = -Math.sin(rz);
    const pz = Math.cos(rz);
    parts.push({ geo: seaBox(THREE, { sx: 2.6, sy: 0.2, sz: 0.24, ry: rz, py: 0.16 }), color: SEA_COLORS.woodDark });
    for (const s of [1, -1]) {
        parts.push({
            geo: seaBox(THREE, { sx: 2.2, sy: 0.14, sz: 0.16, rx: s * 0.35, ry: rz, px: s * 0.52 * px, py: 0.34, pz: s * 0.52 * pz }),
            color: SEA_COLORS.wood,
        });
    }
    for (let i = 0; i < 3; i += 1) {
        const t = -0.85 + i * 0.85;
        const cx = t * Math.cos(rz);
        const cz = t * Math.sin(rz);
        parts.push({ geo: seaBox(THREE, { sx: 0.12, sy: 0.85, sz: 0.12, rx: 0.55, ry: rz, px: cx, py: 0.5, pz: cz }), color: SEA_COLORS.wood });
        parts.push({ geo: seaBox(THREE, { sx: 0.12, sy: 0.85, sz: 0.12, rx: -0.55, ry: rz, px: cx, py: 0.5, pz: cz }), color: SEA_COLORS.woodDark });
    }
    parts.push({ geo: seaBlade(THREE, { rBottom: 0.09, rTop: 0.06, h: 2.1, segs: 6, leanX: 1.3, leanZ: 0.15, bx: 0.15, bz: 0.1 }), color: SEA_COLORS.woodDark });
    parts.push({ geo: seaBox(THREE, { sx: 1.0, sy: 0.1, sz: 0.18, ry: -0.7, px: -1.15, py: 0.1, pz: -0.65 }), color: SEA_COLORS.woodLight });
    return parts;
}

function seaDebris(THREE) {
    const parts = [];
    const chips = [
        [-0.5, 0.3, 0.22, 31, SEA_COLORS.rock],
        [0.4, -0.4, 0.18, 37, SEA_COLORS.rockDark],
        [0.1, 0.5, 0.16, 41, SEA_COLORS.woodLight],
    ];
    chips.forEach(([cx, cz, r, seed, color]) => {
        const g = seaIco(THREE, r, seed, 0.6, 0.4);
        g.translate(cx, 0.1, cz);
        parts.push({ geo: g, color });
    });
    parts.push({ geo: seaBlade(THREE, { rBottom: 0.07, rTop: 0.02, h: 0.7, leanX: 0.3, leanZ: 0.1, bx: -0.2, bz: -0.2 }), color: SEA_COLORS.kelpMid });
    parts.push({ geo: seaBlade(THREE, { rBottom: 0.06, rTop: 0.02, h: 0.55, leanX: -0.2, leanZ: 0.3, bx: 0.5, bz: 0.2 }), color: SEA_COLORS.kelpLight });
    return parts;
}

// One entry point for the 3D dispatch (map3dScene._speciesProto): the ordered
// {geo, color} parts for a sea-item type, or [] for an unknown id.
export function createSeaItemGeometries(THREE, type) {
    if (type === 'kelp') return seaKelp(THREE);
    if (type === 'coral') return seaCoral(THREE);
    if (type === 'seaStack') return seaSeaStack(THREE);
    if (type === 'wreck') return seaWreck(THREE);
    if (type === 'debris') return seaDebris(THREE);
    return [];
}
