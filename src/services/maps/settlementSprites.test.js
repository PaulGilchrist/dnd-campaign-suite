// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:34:03
// settlementSprites contract: every registered building type resolves its
// bespoke 2D top-down ortho PNG href and 3D GLB href; unknown ids fall back
// per the twin laws — 2D null (the generic-face render), 3D the custom
// generic-shell GLB (never null). Mirrors the poiSprites/itemSprites
// contract pins. The census test pins the href contract to DISK: the art
// batch (scripts/settlement-art/) must leave a PNG and a per-type GLB for
// every registry id — a missing asset fails here, never on the board.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { settlementSpriteHref, settlementModelHref } from './settlementSprites.js';
import { BUILDING_TYPE_IDS } from '../../config/settlementConfig.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('settlementSprites', () => {
  it('resolves the bespoke per-type href for every registered type — 2D PNG + 3D GLB', () => {
    // ART_TYPES tracks the FULL registry: a hand-maintained subset would
    // null/redirect ids and fail here.
    for (const id of BUILDING_TYPE_IDS) {
      expect(settlementSpriteHref(id), `sprite href: ${id}`).toBe(`/images/settlements/${id}.png`);
      expect(settlementModelHref(id), `model href: ${id}`).toBe(`/models/settlements/${id}.glb`);
    }
  });

  it('unknown ids fall back per the twin laws: 2D null (generic face), 3D custom generic-shell GLB — never null', () => {
    // Owner ruling 12: the 3D twin of the 2D generic-shell render law
    // (settlementConfig.GENERIC_BUILDING_APPEARANCE) — every row has a
    // model, so the href never nulls.
    for (const input of ['dragon', '', undefined, null]) {
      expect(settlementSpriteHref(input)).toBeNull();
      expect(settlementModelHref(input)).toBe('/models/settlements/custom.glb');
    }
  });

  it('census: every registered type ships its PNG sprite and bespoke GLB on disk', () => {
    // Owner ruling 12 outcome (2026-12-16): one GLB per building type with
    // tint + yard features baked in — the archetype GLB set is retired.
    for (const id of BUILDING_TYPE_IDS) {
      const png = path.join(REPO, 'public', 'images', 'settlements', `${id}.png`);
      expect(fs.existsSync(png), `missing sprite: ${png}`).toBe(true);
      const glb = path.join(REPO, 'public', 'models', 'settlements', `${id}.glb`);
      expect(fs.existsSync(glb), `missing model: ${glb}`).toBe(true);
    }
  });
});
