// @maintained-by-ai 2026-12-16
// Contact-sheet driver (settlement-maps Phase 1 Step-2 gate): renders one card
// per BUILDING_TYPES entry — the sprite PNG over a checkerboard + name/id/
// archetype/footprint — and flags #sheet-status ready once every <img> has
// loaded so the Playwright capture waits for real pixels, not empty boxes.
import { BUILDING_TYPES } from '../src/config/settlementConfig.js';

const grid = document.getElementById('grid');
const status = document.getElementById('sheet-status');

let loaded = 0;
const total = BUILDING_TYPES.length;

for (const type of BUILDING_TYPES) {
    const card = document.createElement('div');
    card.className = 'card';

    const art = document.createElement('img');
    art.className = 'art';
    art.src = `/images/settlements/${type.id}.png`;
    art.alt = `${type.name} sprite`;
    art.addEventListener('load', () => {
        loaded += 1;
        status.textContent = `ready ${loaded}/${total}`;
    });
    art.addEventListener('error', () => {
        status.textContent = `MISSING ${type.id}.png`;
    });

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = type.name;

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${type.id} · ${type.archetype} · ${type.defaultFootprint.w}×${type.defaultFootprint.h}`;

    card.append(art, name, meta);
    grid.append(card);
}