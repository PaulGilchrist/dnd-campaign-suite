// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:29:21
// Lane: itemSprites registry contract — the gate between the Blender sprite
// lane (public/images/items/<type>.png, rendered by PlacedItems/ItemsPanel via
// image href) and the legacy inline SVG <use> fallback. Owned elsewhere: the
// actual <image> wiring (PlacedItems.test.jsx), palette thumbnails
// (ItemsPanel.test.jsx), and the PNG pixels themselves (Blender review pass).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { itemSpriteHref } from './itemSprites';

// Vitest runs from the project root, so cwd anchors the asset check.
const ITEMS_DIR = join(process.cwd(), 'public', 'images', 'items');

// The full ART_TYPES registry. itemSprites.js does not export the set, so
// this list IS the contract pin: every member must map to an href, and that
// href must resolve to a real PNG on disk.
const REGISTRY = [
    'altar', 'arrowSlitWall', 'barrel', 'bed', 'bookshelf', 'boulder', 'bush',
    'chair', 'chest', 'crate', 'door', 'firepit', 'fountain', 'pillar',
    'secretDoor', 'skeleton', 'stairs', 'statue', 'table', 'torch', 'trap',
    'tree', 'web',
];

describe('itemSpriteHref', () => {
    it.each(REGISTRY)('maps %s to its public sprite path', (type) => {
        expect(itemSpriteHref(type)).toBe(`/images/items/${type}.png`);
    });

    it('returns null for creature tokens and unknown/legacy ids (SVG fallback)', () => {
        expect(itemSpriteHref('npc')).toBeNull();
        expect(itemSpriteHref('monster')).toBeNull();
        expect(itemSpriteHref('mystery-prop')).toBeNull();
    });
});

describe('sprite asset contract', () => {
    // File EXISTENCE only — pixel quality stays owned by the Blender review
    // pass. A registered type with no PNG would 404 in PlacedItems/ItemsPanel.
    it.each(REGISTRY)('has a rendered PNG on disk for %s (href must never 404)', (type) => {
        expect(existsSync(join(ITEMS_DIR, `${type}.png`))).toBe(true);
    });
});
