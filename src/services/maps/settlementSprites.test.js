// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// settlementSprites contract: every registered building type resolves a
// top-down ortho PNG href; unknown ids resolve to null (the generic-face
// fallback). Mirrors the poiSprites/itemSprites contract pins. The census
// tests (Phase 1 Step 2) pin the href contract to DISK: the sprite batch
// (scripts/settlement-art/) must leave a PNG for every type and a GLB for
// every archetype — a missing asset fails here, never on the board.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { settlementSpriteHref, settlementModelHref } from './settlementSprites.js';
import { BUILDING_TYPES, BUILDING_TYPE_IDS } from '../../config/settlementConfig.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('settlementSprites', () => {
  it('resolves a top-down ortho PNG href for every registered type', () => {
    for (const id of BUILDING_TYPE_IDS) {
      expect(settlementSpriteHref(id)).toBe(`/images/settlements/${id}.png`);
    }
  });

  it('returns null for unknown type ids (the generic-face fallback)', () => {
    expect(settlementSpriteHref('dragon')).toBeNull();
    expect(settlementSpriteHref('')).toBeNull();
    expect(settlementSpriteHref(undefined)).toBeNull();
    expect(settlementSpriteHref(null)).toBeNull();
  });

  it('resolves the bespoke per-type GLB href for every registered type (ruling 12)', () => {
    for (const id of BUILDING_TYPE_IDS) {
      expect(settlementModelHref(id)).toBe(`/models/settlements/${id}.glb`);
    }
  });

  it('resolves unknown type ids to the custom generic-shell GLB — never null (Phase 5)', () => {
    // The 3D twin of the 2D generic-shell render law: every row has a model.
    expect(settlementModelHref('dragon')).toBe('/models/settlements/custom.glb');
    expect(settlementModelHref('')).toBe('/models/settlements/custom.glb');
    expect(settlementModelHref(undefined)).toBe('/models/settlements/custom.glb');
    expect(settlementModelHref(null)).toBe('/models/settlements/custom.glb');
  });

  it('census: every registered type has its sprite PNG on disk', () => {
    for (const id of BUILDING_TYPE_IDS) {
      const png = path.join(REPO, 'public', 'images', 'settlements', `${id}.png`);
      expect(fs.existsSync(png), `missing sprite: ${png}`).toBe(true);
    }
  });

  it('census: every registered type has its bespoke GLB on disk', () => {
    // Owner ruling 12 outcome (2026-12-16): one GLB per building type with
    // tint + yard features baked in — the archetype GLB set is retired.
    for (const type of BUILDING_TYPES) {
      const glb = path.join(REPO, 'public', 'models', 'settlements', `${type.id}.glb`);
      expect(fs.existsSync(glb), `missing model: ${glb}`).toBe(true);
    }
  });
});