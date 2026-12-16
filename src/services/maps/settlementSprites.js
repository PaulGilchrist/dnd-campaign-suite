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