// Throwaway art fix (settlement-maps, owner report 2026-12-16): every GLB's
// door mesh rides `st_trim` (baseColor 0.05,0.04,0.03 — a near-black slab at
// the entrance; the cemetery's crypt_door rides st_dark, blacker). The Phase 5
// gate missed it (top-down gallery + distant orbit). Fix: add ONE warm-wood
// material `st_door` and re-point ONLY the door/crypt_door mesh primitives at
// it — geometry, UVs, every other material and the BIN chunk stay byte-identical.
// Usage: node .opencode/fix-door-material.mjs [file.glb ...]  (no args = all)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const DIR = 'public/models/settlements';
const DOOR_MATERIAL = {
    name: 'st_door',
    pbrMetallicRoughness: {
        baseColorFactor: [0.42, 0.26, 0.14, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.75,
    },
};
const DARK_NAMES = new Set(['st_trim', 'st_dark']);
const DOOR_MESH_RE = /^(door|crypt_door)$/i;

const patch = (path) => {
    const buf = readFileSync(path);
    if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a GLB`);
    const jsonLen = buf.readUInt32LE(12);
    const jsonType = buf.readUInt32LE(16);
    if (jsonType !== 0x4e4f534a) throw new Error(`${path}: chunk0 not JSON`);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const binOffset = 20 + jsonLen;
    const binLen = buf.readUInt32LE(binOffset);
    const binType = buf.readUInt32LE(binOffset + 4);
    const bin = buf.subarray(binOffset + 8, binOffset + 8 + binLen);

    const matIdx = new Map((json.materials || []).map((m, i) => [m.name, i]));
    const darkIdx = new Set([...matIdx].filter(([, i]) => DARK_NAMES.has(json.materials[i].name)).map(([, i]) => i));
    if (!darkIdx.size) return { path, changed: 0 };

    // node name → mesh index; re-point only door-named meshes' dark primitives.
    let stDoor = matIdx.get('st_door');
    let changed = 0;
    for (const node of json.nodes || []) {
        if (!node.mesh || !DOOR_MESH_RE.test(node.name || '')) continue;
        for (const prim of json.meshes[node.mesh].primitives || []) {
            if (darkIdx.has(prim.material)) {
                if (stDoor === undefined) {
                    json.materials.push(DOOR_MATERIAL);
                    stDoor = json.materials.length - 1;
                    matIdx.set('st_door', stDoor);
                }
                prim.material = stDoor;
                changed++;
            }
        }
    }
    if (!changed) return { path, changed: 0 };

    // Rebuild the container: JSON chunk padded with spaces to 4 bytes (the
    // glTF spec's padding law), BIN chunk carried byte-identical.
    let jsonStr = JSON.stringify(json);
    while (jsonStr.length % 4 !== 0) jsonStr += ' ';
    const jsonBuf = Buffer.from(jsonStr, 'utf8');
    const out = Buffer.alloc(12 + 8 + jsonBuf.length + 8 + bin.length);
    out.writeUInt32LE(0x46546c67, 0);
    out.writeUInt32LE(2, 4);
    out.writeUInt32LE(out.length, 8);
    out.writeUInt32LE(jsonBuf.length, 12);
    out.writeUInt32LE(0x4e4f534a, 16);
    jsonBuf.copy(out, 20);
    let o = 20 + jsonBuf.length;
    out.writeUInt32LE(bin.length, o);
    out.writeUInt32LE(binType, o + 4);
    bin.copy(out, o + 8);
    writeFileSync(path, out);
    return { path, changed };
};

const targets = process.argv.slice(2);
const files = targets.length ? targets : readdirSync(DIR).filter((f) => f.endsWith('.glb')).map((f) => `${DIR}/${f}`);
for (const f of files) {
    const { changed } = patch(f);
    if (changed) console.log(`${f}: re-pointed ${changed} door primitive(s) at st_door`);
}
console.log('done');