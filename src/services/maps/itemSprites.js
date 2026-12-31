// Blender-authored indoor item art registry — placed-item types that have a
// top-down rendered sprite PNG in public/images/items/<type>.png (2D tactical
// map), mirroring poiSprites.js. The matching GLB models for the 3D view live
// in src/assets/3d-map/. Unknown/legacy type ids and types whose art has not
// been rendered yet render through the shared "?" placeholder symbol
// (#generic-prop, GenericPropSVG.jsx) in Map.jsx <defs> — see the ghost lane
// in PlacedItems.jsx — so their rows stay visible and selectable.
//
// P1-11: shared-kit prop species (services/maps/propGeometry.js) have no art
// of their own — they ride their FAMILY's sprite (spruce/pine/oak/maple/
// willow → tree.png, boulderA/boulderB → boulder.png). The full species face
// lives in 3D (Map3D's procedural lane); per-species 2D art is a future
// batch if ever wanted. The registry is read from PROP_SPECIES — one source.
import { PROP_SPECIES } from './propGeometry.js';

const ART_TYPES = new Set([
    'altar', 'arrowSlitWall', 'barrel', 'bed', 'bookshelf', 'boulder', 'bush',
    'chair', 'chest', 'crate', 'door', 'firepit', 'fountain', 'pillar',
    'secretDoor', 'skeleton', 'stairs', 'statue', 'table', 'torch', 'trap',
    'tree', 'web',
]);

/** Sprite href for the 2D indoor map, or null when no Blender art exists. */
export function itemSpriteHref(typeId) {
    if (ART_TYPES.has(typeId)) return `/images/items/${typeId}.png`;
    const species = PROP_SPECIES[typeId];
    return species ? `/images/items/${species.family}.png` : null;
}
