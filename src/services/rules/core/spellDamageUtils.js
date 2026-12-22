/**
 * Resolves a spell's damage string at the given character level.
 * Handles both damage_at_slot_level and damage_at_character_level formats.
 * For cantrips (level 0) — or the production STAMP shape
 * ({level: rungKey, baseLevel: 0}) — selects the highest applicable tier;
 * the stamp resolves at its OWN rung, mirroring the hub bake's rung selection
 * (fixpass#951). For leveled spells, selects the base tier.
 * @param {Object} spell - The spell object with damage property
 * @param {number} playerLevel - The character's level
 * @returns {string} The resolved damage string (e.g. "1d10" or "8d6")
 */
export function resolveSpellDamageAtLevel(spell, playerLevel) {
    if (!spell || !spell.damage) return '';
    const slotDmg = spell.damage.damage_at_slot_level;
    const charDmg = spell.damage.damage_at_character_level;
    const dmgObj = slotDmg && Object.keys(slotDmg).length ? slotDmg : charDmg;
    if (!dmgObj) return '';
    // fixpass#951: cantrip rung selection covers BOTH cantrip shapes. A RAW
    // cantrip (level 0) scales at player level. A STAMPED cantrip
    // ({level: rungKey, baseLevel: 0} — production stamps:
    // useSpellMetamagicGates.js:299/:397, SpellDetailPopup.jsx:590; upcast
    // sibling useSimpleSpellHandlers.js:238-239) scales at its STAMP — the
    // hub bake's rung selection (resolveCastDamage →
    // resolveSpellDamageWithTypes(spell, spell.level), execution/index.js:75)
    // — so the roll-side byte converges with the landed autoDamageFormula.
    // Pre-fix the stamped shape fell through to the first-key rung below
    // ('1d10' at every level), diverging from the hub's character-level rung
    // — the noSavePath roll byte (autoDamageRollResult → Potent Cantrip
    // miss-half) under-reported at every CL≥5 breakpoint.
    if (spell.level === 0 || (spell.baseLevel === 0 && spell.level > 0)) {
        const capLevel = spell.level === 0 ? playerLevel : spell.level;
        const lvls = Object.keys(dmgObj).map(Number).filter(l => l <= capLevel);
        const bestLevel = lvls.length > 0 ? Math.max(...lvls) : Object.keys(dmgObj)[0];
        return dmgObj[bestLevel];
    }
    // CLA-050: Circle of the Land fixed-level rows resolve their damage formula
    // at the stamped level; cantrip-tier ladders (Fire Bolt) keep character scaling.
    if (spell._circleOfTheLandFixedLevel != null) {
        const direct = dmgObj[spell._circleOfTheLandFixedLevel];
        if (direct) return direct;
        const lvls = Object.keys(dmgObj).map(Number).filter(l => l <= playerLevel);
        return lvls.length > 0 ? dmgObj[Math.max(...lvls)] : dmgObj[Object.keys(dmgObj)[0]];
    }
    return dmgObj[Object.keys(dmgObj)[0]];
}

// Per-dart unit of Magic Missile. The canonical disk damage_at_slot_level rows
// store the AGGREGATE ladder 'Xd4 + X' (3d4 + 3 at lv1 … 11d4 + 11 at lv9) —
// the exact decomposition into X darts of '1d4 + 1'. This constant is that
// dart decomposition of a disk row, NOT an independent ladder: dart COUNT is
// derived from the row (deriveMagicMissileDarts), scaling is count-only.
export const MAGIC_MISSILE_DART_UNIT = '1d4 + 1';

/**
 * Data-authority derivation (run BK 2026-12-06): the spell's canonical disk
 * damage_at_slot_level row is the ONE authority for the Magic Missile slot
 * ladder. Dart count = the dice count of the row at the cast slot level
 * ('3d4 + 3' → 3 darts); the row must be the canonical 'Xd4 + X' aggregate
 * that decomposes exactly into X darts of '1d4 + 1'. A missing or malformed
 * row is a data hole: throw loudly — never fall back to a hardcoded ladder.
 * @param {Object} spell - The full spell object (disk row must be in scope)
 * @param {number} slotLevel - The spell slot level being cast (1–9)
 * @returns {{dartCount: number, dartUnit: string, row: string}}
 */
export function deriveMagicMissileDarts(spell, slotLevel) {
    const row = spell?.damage?.damage_at_slot_level?.[String(slotLevel)];
    if (!row) {
        throw new Error(`[spellDamage] Magic Missile: no damage_at_slot_level row for slot level ${slotLevel} — the disk rows are the dart-count authority`);
    }
    const match = /^(\d+)d4\s*\+\s*(\d+)$/.exec(String(row).trim());
    if (!match || match[1] !== match[2]) {
        throw new Error(`[spellDamage] Magic Missile: disk row '${row}' at slot level ${slotLevel} is not the canonical 'Xd4 + X' dart aggregate`);
    }
    return { dartCount: Number(match[1]), dartUnit: MAGIC_MISSILE_DART_UNIT, row };
}

/**
 * A row's sheet semantics follow its DAMAGE row (fixpass#300 #22 alignment):
 * a heal_at_slot_level row WITHOUT damage is a heal spell (auto-hit, heal-
 * expression chip); a row that ALSO carries damage — Vampiric Touch, whose
 * 'half_damage' heal is a post-damage dynamic capability (rules/combat/
 * dynamicHeal.js), not the row's display face — rolls damage and attacks
 * normally (attack_type 'melee' ⇒ a melee spell-attack roll). ONE canonical
 * rule, one source: every consumer (CharActions / CharBonusActions /
 * CharReactions) and the War Magic lane read this predicate.
 * @param {Object} spell - The spell object
 * @returns {boolean} True when the row is a heal-only row (heal ladder, no damage)
 */
export function isHealOnlySpell(spell) {
    if (!spell) return false;
    return Boolean(spell.heal_at_slot_level) && !spell.damage;
}

/**
 * Determines if a spell auto-hits (no attack roll needed).
 * Heal-only spells (heal ladder, no damage row) and Magic Missile always hit.
 * A damage+heal row (Vampiric Touch) is NOT auto-hit — it makes its authored
 * attack roll (fixpass#300 #22: VT resolved as auto-hit damage through War
 * Magic despite attack_type 'melee').
 * @param {Object} spell - The spell object
 * @returns {boolean} True if the spell auto-hits
 */
export function isAutoHitSpell(spell) {
    if (!spell) return false;
    if (isHealOnlySpell(spell)) return true;
    if (spell.name && spell.name.toLowerCase() === 'magic missile') return true;
    return false;
}

/**
 * Resolves spell damage from monster-style fields (damage_dice_primary, damage_dice_secondary)
 * with per-level scaling for secondary damage.
 * Returns { formula, primaryDice, primaryType, secondaryDice, secondaryType }
 * @param {Object} spell - The spell object with damage property
 * @param {number} spellLevel - The spell slot level being cast
 * @returns {Object|null} Resolved damage info or null if no damage
 */
function resolvePrimarySecondary(damage, spellLevel) {
    const slotDmg = damage.damage_at_slot_level;
    const charDmg = damage.damage_at_character_level;
    const dmgObj = slotDmg && Object.keys(slotDmg).length ? slotDmg : charDmg;

    let effectiveLevel = spellLevel;
    if (dmgObj) {
        const levels = Object.keys(dmgObj).map(Number).filter(l => l <= spellLevel);
        if (levels.length > 0) {
            effectiveLevel = Math.max(...levels);
        }
    }

    const levelKey = String(effectiveLevel);
    const slotFormula = dmgObj ? (dmgObj[levelKey] || dmgObj[Object.keys(dmgObj)[0]]) : null;

    // Extract secondary dice from the per-level formula
    let secondaryDice = damage.damage_dice_secondary;
    let primaryDice = damage.damage_dice_primary;
    if (slotFormula) {
        const m = slotFormula.match(/([0-9]d[0-9]+)\s*plus\s*([0-9]d[0-9]+)/i);
        if (m) {
            primaryDice = m[1];
            secondaryDice = m[2];
        } else {
            // Single dice (cantrip scaling) — use the formula directly
            primaryDice = slotFormula;
        }
    }

    const formula = [primaryDice, secondaryDice].filter(Boolean).join(' plus ');

    return {
        formula,
        primaryDice,
        primaryType: damage.damage_type_primary,
        secondaryDice,
        secondaryType: damage.damage_type_secondary,
    };
}

function resolveLegacyFormula(spell, spellLevel) {
    const slotDmg = spell.damage.damage_at_slot_level;
    const charDmg = spell.damage.damage_at_character_level;
    const dmgObj = slotDmg && Object.keys(slotDmg).length ? slotDmg : charDmg;
    let formula = '';
    if (dmgObj) {
        if (spell.level === 0) {
            // Cantrip: scale by character level
            const lvls = Object.keys(dmgObj).map(Number).filter(l => l <= spellLevel);
            const bestLevel = lvls.length > 0 ? Math.max(...lvls) : Object.keys(dmgObj)[0];
            formula = dmgObj[bestLevel];
        } else {
            // Leveled spell: use the given slot level
            const levels = Object.keys(dmgObj).map(Number).sort((a, b) => a - b);
            const applicable = levels.filter(l => l <= spellLevel);
            const key = applicable.length > 0 ? String(Math.max(...applicable)) : String(levels[0]);
            formula = dmgObj[key] || dmgObj[Object.keys(dmgObj)[0]];
        }
    }
    if (!formula) return null;
    return {
        formula,
        primaryDice: formula,
        primaryType: spell.damage.damage_type || '',
        secondaryDice: null,
        secondaryType: null,
    };
}

export function resolveSpellDamageWithTypes(spell, spellLevel) {
    if (!spell || !spell.damage) return null;

    // Use monster-style fields if present
    if (spell.damage.damage_dice_primary) {
        return resolvePrimarySecondary(spell.damage, spellLevel);
    }

    // Fallback to legacy string format
    return resolveLegacyFormula(spell, spellLevel);
}

/**
 * Resolves a healing spell's heal_at_slot_level expression for display.
 * For cantrips (level 0), selects the highest tier up to player level.
 * For leveled spells, uses the base tier.
 * Replaces 'MOD' with the spellcasting ability modifier.
 * @param {Object} spell - The spell object with heal_at_slot_level property
 * @param {number} playerLevel - The character's level
 * @param {number} spellCastingMod - The spellcasting ability modifier
 * @returns {string} The resolved healing expression (e.g. "1d4+1")
 */
export function resolveHealExpression(spell, playerLevel, spellCastingMod) {
    if (!spell) return '';
    const healAtSlotLevel = spell.heal_at_slot_level;
    if (!healAtSlotLevel || typeof healAtSlotLevel !== 'object') return '';

    let expression;
    if (spell.level === 0) {
        // Cantrip: use highest tier up to player level
        const levels = Object.keys(healAtSlotLevel).map(Number).filter(l => l <= playerLevel);
        const bestLevel = levels.length > 0 ? Math.max(...levels) : Object.keys(healAtSlotLevel)[0];
        expression = healAtSlotLevel[bestLevel];
    } else {
        // Leveled spell: use the first (base) key
        const levelKeys = Object.keys(healAtSlotLevel);
        expression = healAtSlotLevel[levelKeys[0]];
    }
    if (!expression) return '';

    // Validate-first guard (fixpass#394 PP159 data-shape-leak faces, NaN-GATE
    // family idiom — healingRoll.js:22 twin): a MOD-bearing expression with a
    // non-finite spellCastingMod is a corrupt-data defect — (1) a bonus-less
    // ability row (RAW stored shape) returns undefined and the retired
    // `!== null && !== undefined` guard let the literal '…+ MOD' survive →
    // unrollable, or (2) a corrupt ability input yields a NaN bonus that
    // `NaN < 0` lets past into String(NaN) → '…+ NaN' → unrollable. This
    // resolver feeds BOTH the display chips (CharActions/CharReactions/
    // CharBonusActions — all pass `spellAbilities?.modifier || 0`, a number,
    // so they never reach this arm) AND the roll lane (warMagicSpellHandler
    // :351 → :368 rollExpression, `result?.total || 0` heals NOTHING). LOUD
    // refusal: console.error + the resolver's declared neutral '' — the
    // warMagic `if (!expression)` leg already refuses that loudly (its existing
    // unresolvable-expression refusal, the pre-existing data-hole face); no
    // silent skip, no fabricated default (console-only family law). MOD-LESS
    // rows never read the mod → unchanged; finite mods (incl. the #393 fold)
    // byte-identical.
    if (/\bMOD\b/.test(expression) && !Number.isFinite(spellCastingMod)) {
        console.error(`[spellDamage] Refusing heal expression for ${spell?.name || 'spell'} — spellCastingMod is not a finite number (value=${String(spellCastingMod)}, type=${typeof spellCastingMod}); the 'MOD' token cannot be resolved.`);
        return '';
    }
    if (spellCastingMod !== null && spellCastingMod !== undefined) {
        // fixpass#393 sign-aware MOD fold AT THE SUBSTITUTION (PP158 census
        // face 3; the #388 landed idiom — massHealUtils.js:49-52 twin): a
        // negative mod built '1d8 + -3' verbatim, and the tail strip below
        // collapses it to '1d8+-3' — parseExpression strips ALL whitespace
        // BEFORE its ([+-]\d+)+ tail match (diceRoller.js:82-87), '+-' can
        // never match → the roll-lane consumers (warMagicSpellHandler.js:351
        // →:368 rollExpression, `result?.total || 0` heals NOTHING) silently
        // lose the heal. The negative fold consumes the authored '+' with its
        // spacing; the tail strip then renders '1d8-3' (rollable). Non-negative
        // folds stay byte-identical.
        if (spellCastingMod < 0) {
            expression = expression.replace(/\s*\+\s*MOD\b/g, () => ` - ${Math.abs(spellCastingMod)}`);
        }
        expression = expression.replace(/\bMOD\b/g, String(spellCastingMod));
    }
    return expression.replace(/\s*([+-])\s*/g, '$1');
}

/**
 * Resolves a DAMAGE expression's 'MOD' token (ledger #7 Shape A, SESSION 34:
 * the book text "plus your spellcasting ability modifier" — PHB 2024 p.275
 * Flame Blade, p.318 Spiritual Weapon, 5e SRD Spiritual Weapon; the three
 * families' damage_at_slot_level rows author '+ MOD' exactly like the heal
 * ladders). EXACT twin of the heal-lane fold (execution/index.js
 * resolveHealModToken — the fixpass#393/#394 landed idiom):
 *   - validate-first: a MOD-bearing expression with a non-finite
 *     spellCastingMod is a corrupt-data defect → null (the caller console.errors
 *     loudly and refuses — no roll, no write, no fabricated value). Finiteness,
 *     not typeof.
 *   - sign-aware negative fold (#388/#393 idiom): a negative mod consumes the
 *     authored '+' with its spacing and emits ' - N' (diceRoller.js parseExpression
 *     strips ALL whitespace BEFORE its ([+-]\d+)+ tail match — '+-' can never
 *     match); non-negative folds stay byte-identical to the String() substitution.
 *   - falsy pass-through: null/'' returns unchanged — a no-damage row never
 *     reads the mod (resolveHealExpression's ''-face twin).
 * MOD-LESS expressions never read the mod → returned unchanged (the byte-identical
 * face for every non-adjudicated spell row).
 * @param {string|null|undefined} expression - The resolved damage formula (may carry 'MOD')
 * @param {number} spellCastingMod - The caster's spellcasting ability modifier
 * @returns {string|null|undefined} The folded formula, or null on the corrupt-mod refusal
 */
export function resolveDamageModToken(expression, spellCastingMod) {
    if (expression == null || expression === '') return expression;
    if (/\bMOD\b/.test(expression) && !Number.isFinite(spellCastingMod)) {
        return null;
    }
    if (spellCastingMod < 0) {
        expression = expression.replace(/\s*\+\s*MOD\b/g, () => ` - ${Math.abs(spellCastingMod)}`);
    }
    return expression.replace(/\bMOD\b/g, String(spellCastingMod));
}
