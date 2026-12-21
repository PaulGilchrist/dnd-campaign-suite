// fixpass#944 step 7 — resolver consequence spot-check: REAL module vs REAL disk row
import { readFileSync } from 'node:fs';
import { resolveSpellDamageAtLevel, resolveSpellDamageWithTypes } from '../../src/services/rules/core/spellDamageUtils.js';

const rows = JSON.parse(readFileSync(new URL('../../public/data/spells.json', import.meta.url), 'utf8'));
const row = rows.find((s) => s.index === 'flame-blade');
if (!row) throw new Error('flame-blade row not found on disk');

console.log('disk row damage:', JSON.stringify(row.damage));
console.log('');
console.log('--- resolveSpellDamageAtLevel (display/summary lane, first-key rung for leveled spells) ---');
for (const lv of [1, 2, 5, 11, 20]) {
    console.log(`  playerLevel=${lv} -> ${JSON.stringify(resolveSpellDamageAtLevel(row, lv))}`);
}
console.log('');
console.log('--- resolveSpellDamageWithTypes (hub lane, execution/index.js:76 — slot-level rung) ---');
for (const slot of [2, 3, 4, 5, 6, 7, 8, 9]) {
    const info = resolveSpellDamageWithTypes(row, slot);
    console.log(`  slot=${slot} -> formula=${JSON.stringify(info?.formula)} primaryType=${JSON.stringify(info?.primaryType)}`);
}
console.log('');
console.log('--- hub bake (execution/index.js:75-77 semantics: damageLevel = spell.level for leveled spells) ---');
const damageLevel = row.level === 0 ? 1 : (row.level || 1);
const hub = resolveSpellDamageWithTypes(row, damageLevel);
console.log(`  damageLevel=${damageLevel} -> formula=${JSON.stringify(hub?.formula)} damageType fallback chain -> ${JSON.stringify(hub?.formula || null)} / ${JSON.stringify(hub?.primaryType || row.damage?.damage_type || '')}`);