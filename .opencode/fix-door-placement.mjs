// Throwaway art fix, part 2 (owner report 2026-12-16): 17 of the 21 door meshes
// stand at the OUTER EDGE of their porch/yard slab (0.58–1.14 units in front of
// the wall face) instead of ON the wall — the "door at the edge of the object"
// the owner saw. Four models already embed the door in the wall face (mill,
// noble_estate, arcane_shop, cemetery crypt) and are the layout law; this patch
// moves the other 17 door nodes (all identity-transformed, geometry baked) so
// the door center lands ON the wall face — half-embedded like the four.
// delta = wallFrontZ − doorCenterZ, measured from the baked geometry (see plan
// §9.20 for the scan). Usage: node .opencode/fix-door-placement.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const DIR = 'public/models/settlements';
// file → +z translation that puts the door center on its wall face.
const MOVES = {
    alchemist: 0.63, bakery: 0.63, butcher: 0.63, healer: 0.63, jail: 0.63,
    tailor: 0.63, thieves_hideout: 0.63, general_store: 0.63,
    inn: 0.63, barracks: 0.63, custom: 0.63, granary: 0.63,
    guildhall: 0.63, town_hall: 0.63, warehouse: 0.63,
    blacksmith: 0.58, temple: 1.14,
};

for (const [name, delta] of Object.entries(MOVES)) {
    const path = `${DIR}/${name}.glb`;
    const buf = readFileSync(path);
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const binOffset = 20 + jsonLen;
    const binLen = buf.readUInt32LE(binOffset);
    const binType = buf.readUInt32LE(binOffset + 4);
    const bin = buf.subarray(binOffset + 8, binOffset + 8 + binLen);

    const node = (json.nodes || []).find((n) => /^(door|crypt_door)$/i.test(n.name || ''));
    if (!node) throw new Error(`${path}: no door node`);
    if (node.mesh === undefined) throw new Error(`${path}: door node without mesh`);
    node.translation = [0, 0, delta];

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
    console.log(`${name}.glb: door translated +${delta} z onto the wall face`);
}
console.log('done');