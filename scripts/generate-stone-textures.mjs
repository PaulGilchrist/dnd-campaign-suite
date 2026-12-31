// P1-08 (visual-enhancement-plan): offline texture-kit generator.
//
// Writes the authored-quality floor/masonry texture triples (diffuse +
// Sobel-derived normal + roughness) to public/models/textures/ as PNGs with
// NO third-party dependencies (hand-rolled PNG chunks over zlib) and no
// network — the repo stays self-contained and offline per owner law.
//
// Run: node scripts/generate-stone-textures.mjs
// Deterministic: fixed seeds, same bytes every run.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', 'textures');
const SIZE = 512;

// ---- deterministic noise -------------------------------------------------
const hash = (x, y, s) => {
    let h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return h - Math.floor(h);
};
const smooth = (t) => t * t * (3 - 2 * t);
const valueNoise = (x, y, s) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const a = hash(xi, yi, s);
    const b = hash(xi + 1, yi, s);
    const c = hash(xi, yi + 1, s);
    const d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
};
const fbm = (x, y, s) => valueNoise(x, y, s) * 0.55 + valueNoise(x * 2.1, y * 2.1, s + 1) * 0.3 + valueNoise(x * 4.3, y * 4.3, s + 2) * 0.15;

// P1-09: PERIODIC noise — the terrain/water maps tile in world space, so every
// octave wraps on its period or the tiling seams show as grid lines.
const pvalueNoise = (x, y, s, p) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const w = (a) => ((a % p) + p) % p;
    const a = hash(w(xi), w(yi), s);
    const b = hash(w(xi + 1), w(yi), s);
    const c = hash(w(xi), w(yi + 1), s);
    const d = hash(w(xi + 1), w(yi + 1), s);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
};
const pfbm = (x, y, s, p) => pvalueNoise(x, y, s, p) * 0.55
    + pvalueNoise(x * 2, y * 2, s + 1, p * 2) * 0.3
    + pvalueNoise(x * 4, y * 4, s + 2, p * 4) * 0.15;

// ---- PNG writer (dependency-free) -----------------------------------------
const CRC_TABLE = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c;
    }
    return t;
})();
const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
};
const writePng = (path, rgba) => {
    const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
    for (let y = 0; y < SIZE; y += 1) {
        raw[y * (SIZE * 4 + 1)] = 0; // filter: none
        rgba.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(SIZE, 0);
    ihdr.writeUInt32BE(SIZE, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
    writeFileSync(path, png);
};

// ---- height → normal + roughness ------------------------------------------
const heightToNormal = (height, strength = 0.9) => {
    const rgba = Buffer.alloc(SIZE * SIZE * 4);
    const at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
    // Gentle default slope: steep Sobel normals collapse the diffuse dot under
    // the overhead skylight and render the surface near-black (P1-08 lesson).
    for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
            const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
            const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
            const len = Math.hypot(dx, dy, 1);
            const i = (y * SIZE + x) * 4;
            rgba[i] = Math.round((-dx / len * 0.5 + 0.5) * 255);
            rgba[i + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
            rgba[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
            rgba[i + 3] = 255;
        }
    }
    return rgba;
};
const heightToRoughness = (height, base, spread) => {
    const rgba = Buffer.alloc(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i += 1) {
        const v = Math.round(Math.min(1, Math.max(0, base + (1 - height[i]) * spread)) * 255);
        rgba[i * 4] = v;
        rgba[i * 4 + 1] = v;
        rgba[i * 4 + 2] = v;
        rgba[i * 4 + 3] = 255;
    }
    return rgba;
};

// ---- flagstone floor -------------------------------------------------------
// Staggered irregular courses; per-stone tone + dome; recessed mortar; fine
// grain so the surface reads rocky, not painted.
const flagstone = () => {
    const albedo = Buffer.alloc(SIZE * SIZE * 4);
    const height = new Float32Array(SIZE * SIZE);
    const rows = 6;
    const rowH = SIZE / rows;
    const seedTone = [];
    for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < 8; c += 1) seedTone.push(hash(r, c, 9));
    }
    const cols = 5; // fixed per row; stagger by offset only (aligned joints)
    for (let y = 0; y < SIZE; y += 1) {
        const r = Math.floor(y / rowH);
        const offset = (r % 2) * 0.5;
        for (let x = 0; x < SIZE; x += 1) {
            const i = y * SIZE + x;
            const fx = (x / SIZE) * cols + offset;
            const cx = Math.floor(fx);
            const lx = fx - cx - 0.5;
            const ly = (y - r * rowH) / rowH - 0.5;
            const tone = seedTone[(r * 7 + cx + 100) % seedTone.length];
            const grain = fbm(x / 26, y / 26, 3) * 0.22 + fbm(x / 7, y / 7, 8) * 0.1;
            // mortar = full joint network: vertical AND horizontal cell borders
            const mortar = Math.abs(lx) > 0.44 || Math.abs(ly) > 0.42 ? 1 : 0;
            const dome = (1 - Math.min(1, Math.hypot(lx * 1.6, ly * 1.8))) * 0.35;
            const h = mortar ? 0.15 + grain * 0.3 : 0.55 + dome + grain * 0.5;
            height[i] = h;
            // P1-08 pass 3: stone floors read mid-grey under the signed-off dim
            // torch mood — the first two albedo passes rendered charcoal.
            const base = mortar ? 0.3 : 0.55 + tone * 0.2;
            const v = Math.min(1, Math.max(0, base + grain * 0.4 - (mortar ? 0.08 : 0)));
            // warm gray stone, darker than sand: stone reads by value, not hue
            albedo[i * 4] = Math.round(v * 255 * 0.92);
            albedo[i * 4 + 1] = Math.round(v * 255 * 0.85);
            albedo[i * 4 + 2] = Math.round(v * 255 * 0.74);
            albedo[i * 4 + 3] = 255;
        }
    }
    return { albedo, height };
};

// ---- ashlar masonry wall ----------------------------------------------------
const masonry = () => {
    const albedo = Buffer.alloc(SIZE * SIZE * 4);
    const height = new Float32Array(SIZE * SIZE);
    const rows = 8;
    const rowH = SIZE / rows;
    for (let y = 0; y < SIZE; y += 1) {
        const r = Math.floor(y / rowH);
        const offset = (r % 2) * 0.5;
        const cols = 5;
        for (let x = 0; x < SIZE; x += 1) {
            const i = y * SIZE + x;
            const fx = (x / SIZE) * cols + offset;
            const cx = Math.floor(fx);
            const lx = fx - cx - 0.5;
            const ly = (y - r * rowH) / rowH - 0.5;
            const tone = hash(r, cx + 50, 21);
            const grain = fbm(x / 18, y / 18, 5) * 0.2 + fbm(x / 5, y / 5, 11) * 0.12;
            const edge = Math.max(Math.abs(lx), Math.abs(ly));
            const mortar = edge > 0.44 ? 1 : 0;
            const chip = fbm(x / 3.5, y / 3.5, 17) > 0.72 ? 0.12 : 0; // chipped edges
            const h = mortar ? 0.12 + grain * 0.25 : 0.6 + grain * 0.45 - chip;
            height[i] = h;
            // P1-08 pass 5: tone variance softened — full-strength per-brick
            // tone made the up-facing tops read as patchwork at play zoom.
            const base = mortar ? 0.28 : 0.56 + tone * 0.1 + grain * 0.25;
            const v = Math.min(1, Math.max(0, base));
            albedo[i * 4] = Math.round(v * 255 * 0.92);
            albedo[i * 4 + 1] = Math.round(v * 255 * 0.84);
            albedo[i * 4 + 2] = Math.round(v * 255 * 0.72);
            albedo[i * 4 + 3] = 255;
        }
    }
    return { albedo, height };
};

// ---- P1-09: tileable detail grain + water ripples ---------------------------
// detail_grain: fine earth/stone grain tiled over the hex terrain in world
// space (UV = world/64) — breaks the flat-fill read without touching the
// per-hex tint or the terrace law. water_normal: rippled relief for the lake
// sheen plane, scrolled in the animate tick for a living-water shimmer.
const detailGrain = () => {
    const height = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
            const u = (x / SIZE) * 16;
            const v = (y / SIZE) * 16;
            height[y * SIZE + x] = pfbm(u, v, 31, 16);
        }
    }
    return { height };
};
const waterRipples = () => {
    const height = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
            const u = (x / SIZE) * 8;
            const v = (y / SIZE) * 8;
            const swell = pfbm(u, v, 57, 8);
            const crest = 0.5 + 0.5 * Math.sin((x / SIZE) * Math.PI * 2 * 3 + (y / SIZE) * Math.PI * 2 * 2);
            height[y * SIZE + x] = swell * 0.7 + crest * 0.3;
        }
    }
    return { height };
};

// ---- P1-10: tileable settlement ground (grass) ------------------------------
// Two-green fbm with dry patches over a periodic base; gentle undulation so the
// town board stops reading as one flat olive sheet.
const settlementGround = () => {
    const albedo = Buffer.alloc(SIZE * SIZE * 4);
    const height = new Float32Array(SIZE * SIZE);
    const lush = { r: 0x4d, g: 0x66, b: 0x3a };
    const dry = { r: 0x6d, g: 0x75, b: 0x4a };
    for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
            const i = y * SIZE + x;
            const u = (x / SIZE) * 8;
            const v = (y / SIZE) * 8;
            const patch = pfbm(u, v, 71, 8);
            const grain = pfbm(u * 6, v * 6, 83, 48) * 0.25;
            const t = Math.min(1, Math.max(0, patch * 1.25 - 0.15 + grain));
            const r = lush.r + (dry.r - lush.r) * t;
            const g = lush.g + (dry.g - lush.g) * t;
            const b = lush.b + (dry.b - lush.b) * t;
            const shade = 0.86 + grain * 0.5;
            albedo[i * 4] = Math.round(Math.min(255, r * shade));
            albedo[i * 4 + 1] = Math.round(Math.min(255, g * shade));
            albedo[i * 4 + 2] = Math.round(Math.min(255, b * shade));
            albedo[i * 4 + 3] = 255;
            height[i] = pfbm(u * 3, v * 3, 97, 24);
        }
    }
    return { albedo, height };
};

// ---- P1-11: tileable outdoor ground (grayscale, biome-tinted) --------------
// NEAR-WHITE grayscale patchiness: minted encounter maps tint this with their
// biome bgFill (material color × map), so one kit serves grass, sand, tundra
// and water tonal variation without per-biome albedo atlases. Values stay
// high (0.8–1.0) so the tint dominates and the map reads as shading, not hue.
const outdoorGround = () => {
    const albedo = Buffer.alloc(SIZE * SIZE * 4);
    const height = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
            const i = y * SIZE + x;
            const u = (x / SIZE) * 8;
            const v = (y / SIZE) * 8;
            const patch = pfbm(u, v, 113, 8);
            const grain = pfbm(u * 6, v * 6, 127, 48) * 0.3;
            const val = Math.min(1, 0.8 + patch * 0.16 + grain * 0.12);
            const g = Math.round(val * 255);
            albedo[i * 4] = g;
            albedo[i * 4 + 1] = g;
            albedo[i * 4 + 2] = g;
            albedo[i * 4 + 3] = 255;
            height[i] = pfbm(u * 3, v * 3, 131, 24);
        }
    }
    return { albedo, height };
};

mkdirSync(OUT, { recursive: true });
const emit = (name, { albedo, height }) => {
    writePng(join(OUT, `${name}_diffuse.png`), albedo);
    writePng(join(OUT, `${name}_normal.png`), heightToNormal(height));
    writePng(join(OUT, `${name}_roughness.png`), heightToRoughness(height, 0.72, 0.24));
    console.log(`wrote ${name}_diffuse|normal|roughness.png`);
};
emit('floor_flagstone', flagstone());
emit('wall_masonry', masonry());

// Grain/ripple sets are relief-only (no albedo): they modulate light on
// surfaces whose colour comes from vertex tints (terrain) or sheen (water).
const emitRelief = (name, { height }, strength) => {
    const n = heightToNormal(height, strength);
    writePng(join(OUT, `${name}_normal.png`), n);
    writePng(join(OUT, `${name}_roughness.png`), heightToRoughness(height, 0.78, 0.18));
    console.log(`wrote ${name}_normal|roughness.png`);
};
emitRelief('detail_grain', detailGrain(), 1.0);
emitRelief('water_ripples', waterRipples(), 1.6);
emit('settlement_ground', settlementGround());
emit('outdoor_ground', outdoorGround());
console.log('done — public/models/textures/');
