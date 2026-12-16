// @maintained-by-ai 2026-12-16
// Blender-authored settlement art registry (settlement-maps plan Phase 1,
// owner ruling 10): every building type ships a top-down ORTHOGRAPHIC sprite
// PNG in public/images/settlements/ for the 2D board, derived from the same
// Blender archetype that feeds the 3D scene (public/models/settlements/,
// wired in Phase 5). The ortho projection is what keeps a sprite valid at any
// rotation (ruling 7) — a fixed-camera render would not survive rotation.
//
// Unknown type ids resolve to null and the board renders the generic shell
// face (the poison-guard fallback, never a crash) — the same contract as
// poiSprites.js / itemSprites.js.
import { BUILDING_TYPE_IDS } from '../../config/settlementConfig.js';

// The art manifest: types that ship a sprite. It tracks the full registry and
// the Phase-1 census test pins every entry to a PNG on disk once the art batch
// lands — a type whose PNG is still missing renders an empty <image> (the
// board ground shows through) until the batch fills it.
const ART_TYPES = new Set(BUILDING_TYPE_IDS);

/** Sprite href for the 2D settlement board, or null when no art exists. */
export function settlementSpriteHref(typeId) {
  return ART_TYPES.has(typeId) ? `/images/settlements/${typeId}.png` : null;
}

// The 3D twin (settlement-maps Phase 5, owner ruling 12): bespoke PER-TYPE
// GLBs — one file per registry id with tint AND yard features baked in, so
// the per-type scene the sprite renders IS the GLB and 2D/3D never drift.
// The href NEVER returns null: an unknown/absent type resolves to the
// `custom` generic-shell GLB — the 3D twin of the 2D generic-shell render
// law (settlementConfig.GENERIC_BUILDING_APPEARANCE), never a crash.
export function settlementModelHref(typeId) {
  const id = ART_TYPES.has(typeId) ? typeId : 'custom';
  return `/models/settlements/${id}.glb`;
}