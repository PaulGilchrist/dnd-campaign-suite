// charmImmunity — the 5e charm-clause oracle, extracted from the W12(a)
// precedent (sleepService.js isSleepImmune charm face; owner ruling W12(a),
// test-maintain-gated.md SESSION 25 Wave 12 :161) and generalized to the
// charm-clause spell rows by adjudicated item B2-4 (charm-immunity-service-law).
//
// The 5e text of Compulsion / Enthrall / Irresistible Dance / Mass Suggestion /
// Suggestion carries a charm-immunity clause ("A target automatically succeeds
// on this saving throw if it can't be charmed" / "Creatures that can't be
// charmed are immune to this effect"); the 2024 text carries NONE (the 2024 PHB
// moved condition-immunity to a general rule, p.28 — the per-spell clause is
// gone). Service-law per B2-4 (owner ruling): a charm-immune target in 5e
// context AUTOMATICALLY SUCCEEDS — the gate lives in the service lane, not a
// GM reminder.
import { getMonsterData } from '../../npcs/monsterUtils.js';

function lower(value) {
    return String(value ?? '').toLowerCase();
}

// Rules-field branch — mirrors sleepService.js is5eCharmContext VERBATIM: the
// creature's OWN `rules` field decides the face — '2024' skips the clause; an
// explicit '5e' or an ABSENT field (→ default '5e', the rulesFactory.js:27
// `rules || '5e'` idiom) honors it.
export function is5eCharmContext(rulesField) {
    return (rulesField || '5e') !== '2024';
}

// The 5e charm-clause oracle.
//
// NAME-BASED (adapts the sleep cs-row signature for the Compulsion lane, whose
// fetch-times-1 ledger pin — compulsionEffect.test.js:198/:238 — forbids an
// extra getCombatContext read before the save): the roster (player face) is
// consulted first; a roster miss on an EXPLICIT player row never touches the
// bestiary (the sleep "players never hit the bestiary lane" precedent); a
// type-less row (Compulsion passes `{ name }` — no cs row exists before its
// save) falls to the bestiary (monster face).
//
//   Player face — the character's own rules field + immunities key (mirrors
//   sleepService playerSleepImmunity's charm leg; the computedStats-less
//   fallback identity reads the row's own immunities).
//   Monster face — monsters.json is 5e-shared (no public/data/2024/monsters.json
//   exists), so the bestiary face's rules context is the '5e' default (absent
//   field, per the is5eCharmContext idiom) and the clause reads the canonical
//   condition_immunities key (sleepService monsterDataSleepImmunity charm leg).
//
// Returns true ONLY when the target is charm-immune in a 5e context — the
// automatic-success condition for the five 5e charm-clause spells.
export async function isCharmedImmune(csCreature, characters) {
    if (!csCreature?.name) return false;
    const targetName = csCreature.name;

    // Player face — roster lookup by name.
    const character = (characters || []).find(ch => ch.name === targetName);
    if (character) {
        const stats = character.computedStats || character;
        if (!is5eCharmContext(character.rules)) return false;
        return (stats.immunities || []).map(lower).includes('charmed');
    }

    // An explicit player row with a roster miss is NOT immune and never
    // consults the bestiary (sleep precedent).
    if (csCreature.type === 'player') return false;

    // Monster face — monsters.json condition_immunities (5e-shared ⇒ '5e' default).
    const monster = await getMonsterData(targetName);
    return monster ? (monster.condition_immunities || []).map(lower).includes('charmed') : false;
}