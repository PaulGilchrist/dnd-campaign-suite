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
};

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
