// fixpass#944 — F11 census: damage objects with NO slot ladder AND NO character ladder (and no monster-style primary), i.e. resolveSpellDamageAtLevel -> ''
import { readFileSync } from 'node:fs';

const files = [
    'public/data/spells.json',
    'public/data/2024/spells.json',
];

for (const f of files) {
    const raw = readFileSync(f, 'utf8');
    const data = JSON.parse(raw);
    const rows = Array.isArray(data) ? data : (data.spells || data);
    if (!Array.isArray(rows)) { console.log(`${f}: NOT AN ARRAY (top-level keys: ${Object.keys(data)})`); continue; }
    console.log(`\n=== ${f} (${rows.length} rows) ===`);
    let count = 0;
    for (const spell of rows) {
        const dmg = spell.damage;
        if (!dmg || typeof dmg !== 'object') continue; // no damage object at all — out of family
        const slot = dmg.damage_at_slot_level;
        const chr = dmg.damage_at_character_level;
        const hasSlot = slot && typeof slot === 'object' && Object.keys(slot).length > 0;
        const hasChar = chr && typeof chr === 'object' && Object.keys(chr).length > 0;
        const hasMonster = Boolean(dmg.damage_dice_primary);
        if (hasSlot || hasChar || hasMonster) continue;
        count++;
        console.log(`\n[${count}] ${spell.name} | level=${spell.level} | file=${f}`);
        console.log(`    damage keys: ${JSON.stringify(Object.keys(dmg))}`);
        console.log(`    damage: ${JSON.stringify(dmg)}`);
        console.log(`    attack_type: ${JSON.stringify(spell.attack_type)}`);
        console.log(`    higher_level: ${JSON.stringify(spell.higher_level ?? null)}`);
        console.log(`    automation: ${spell.automation ? 'PRESENT' : 'absent'}`);
        console.log(`    top-level keys: ${JSON.stringify(Object.keys(spell))}`);
    }
    if (count === 0) console.log('(no rows in family)');
}