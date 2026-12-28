import { getAbilityModifier } from '../../shared/abilityLookup.js'
import { canRollExpression, rollExpression, rollExpressionMaximized } from '../../dice/diceRoller.js'

// No-fallback law (charter Class A — gated.md item 9 census, 2026-12-27):
// the eager token faces `ps.level || 1` / `prof || 0` (buildDiceTokenValues)
// and resolveUses' `|| 1` tail / `proficiency || 0` branch are DELETED.
// CENSUS (absence-carrier type): BOTH faces are CORRUPT-absence carriers —
// the book's character tables put EVERY character at level 1-20, and the
// proficiency bonus is derived from that level (floor((level-1)/4)+2 →
// +2..+6; never 0, never absent — the app's own producers compute both on
// every character). There is NO rule-true absence for either face (contrast
// the slotLevel census in buildDiceTokenValues — a cantrip genuinely has no
// slot level — and the class-die resolvers, where absence is legitimate for
// a class that never authors the die). So an absent/corrupt face IS a corrupt
// character row. Validate-first, the family idiom (finiteness/numeric-ness,
// not typeof — fixpass#1006 no-over-refusal): an explicit authored value
// rides as-is, SILENTLY; a missing/corrupt face (0, negative, fractional,
// non-numeric, absent) is refused LOUDLY here — the ONE site that can see the
// raw value — returning null. buildDiceTokenPairs emits NO pair for a null
// (the psionic/martialArts/healerKit no-pair idiom, applied at the ONE list
// site): the token survives verbatim and the consumer's loud refusal fires
// (evaluateAutoExpression warn / resolveNumericExpression console.error).
// Never a fabricated value. Sibling precedent for the same face:
// rules-magicItems.js:198 (proficiency not-a-number → loud refusal).
function resolveCharacterLevel(ps) {
    const level = Number(ps?.level)
    if (Number.isInteger(level) && level > 0) return level
    console.error('[automationExpressions] playerStats.level is missing or corrupt — refusing to fabricate a level (every character authors 1-20):', ps?.name, ps?.level)
    return null
}

function resolveCharacterProficiency(ps) {
    const prof = Number(ps?.proficiency)
    if (Number.isInteger(prof) && prof > 0) return prof
    console.error('[automationExpressions] playerStats.proficiency is missing or corrupt — refusing to fabricate a proficiency bonus (derived from level, +2..+6 — never 0 or absent):', ps?.name, ps?.proficiency)
    return null
}

function resolveUses(playerStats, usesSpec) {
    if (typeof usesSpec === 'number') return usesSpec
    // No-fallback law (Class A — item 9 census): the `proficiency || 0`
    // branch is DELETED — PB is a corrupt-absence carrier: missing/corrupt →
    // loud refusal (null), never a fabricated 0.
    if (usesSpec === 'proficiency_bonus') return resolveCharacterProficiency(playerStats)
    if (typeof usesSpec === 'string' && usesSpec.endsWith('_level')) {
        const className = usesSpec.replace('_level', '')
        if (playerStats.class?.name?.toLowerCase() === className) return playerStats.level
        return playerStats.class?.levels || playerStats.level || 0
    }
    // No-fallback law (Class A — item 9 census): the `level || 1` tail is
    // DELETED — level is a corrupt-absence carrier: missing/corrupt → loud
    // refusal (null), never a fabricated level 1.
    return resolveCharacterLevel(playerStats)
}

function resolveScaling(playerStats, scaling) {
    if (!scaling) return null
    let entries
    if (Array.isArray(scaling)) {
        entries = scaling
    } else if (typeof scaling === 'object') {
        // Object-map format used by classes.json data: {"10":"3d6","14":"4d6"}
        entries = Object.entries(scaling)
            .map(([level, damage]) => ({ level: parseInt(level, 10), damage: String(damage) }))
            .filter(e => !isNaN(e.level))
            .sort((a, b) => a.level - b.level)
    } else {
        return null
    }
    let result = null
    for (const entry of entries) {
        if (playerStats.level >= entry.level) {
            result = entry
        }
    }
    return result
}

// No-fallback law (charter Class A — gated.md item 2 / ledger #479, the
// spell-save-DC formula family): the retired `(proficiency || 0)` tail
// FABRICATED a DC-0-PB term onto a corrupt/absent proficiency. PB is a
// corrupt-absence carrier (derived from level, +2..+6 — never 0, never
// absent; resolveCharacterProficiency's census above). Validate-first on the
// raw face — the ONE site that can see it — loud console.error + honest null
// (this lane's own absence idiom: the info-builder cluster contract renders
// null as "honest absence, NEVER a fabricated DC" — save.js:22-26 / sorcery.js:24-25),
// never a fabricated number. Callers pass playerStats.proficiency RAW (the
// pre-fix `|| 0` tails at save.js/sorcery.js/reaction.js are struck too).
function getSaveDc(playerStats, ability, proficiency) {
    const prof = Number(proficiency)
    if (!Number.isInteger(prof) || prof <= 0) {
        console.error('[automationExpressions] getSaveDc: proficiency is missing or corrupt — refusing to fabricate a proficiency bonus (derived from level, +2..+6 — never 0 or absent):', playerStats?.name, proficiency)
        return null
    }
    return 8 + getAbilityModifier(playerStats.abilities, ability) + prof
}

function resolveHealingPoolExpression(baseExpression, scaling, playerStats) {
    if (!scaling) return baseExpression
    const entries = Object.entries(scaling)
        .map(([k, v]) => ({ level: parseInt(k, 10), expression: String(v) }))
        .filter(e => !isNaN(e.level))
        .sort((a, b) => a.level - b.level)
    let resolved = baseExpression
    for (const entry of entries) {
        if (playerStats.level >= entry.level) {
            resolved = entry.expression
        }
    }
    return resolved
}

function getSuperiorityDieSize(playerStats) {
    // FS-010: a non-Battle Master with the Superior Technique fighting style
    // always uses a d6 (trackedResources.js mirrors this max-dice gate).
    const playerClass = playerStats?.class || {}
    const majorName = playerClass.major?.name || playerClass.subclass?.name
    const fightingStyles = playerClass.fightingStyles || []
    if (majorName !== 'Battle Master' && fightingStyles.includes('Superior Technique')) return 6
    const level = playerStats?.level || 1
    if (level >= 18) return 12
    if (level >= 10) return 10
    return 8
}

function getPsionicEnergyDieSize(playerStats) {
    const level = playerStats?.level || 3
    // fixpass#431: null-safe class access mirroring getSuperiorityDieSize — the
    // raw deref made this the ONE token builder that threw on a null playerStats
    // while its siblings (superiority/ally) and the lane's own ps||{} normalization
    // (buildDiceTokenValues) are null-safe. Optional-chain only: byte-identical for
    // a real playerStats; null now falls through to the d6 tier default.
    const classLevel = (playerStats?.class?.class_levels || []).find(cl => cl.level === playerStats?.level)
    if (classLevel?.energy) {
        // No-fallback law (B5-13 / charter Class A — B6-8 follow-on #3): the
        // raw energy_die_type is validated before it can ride the psionic token
        // into a roll. The pre-fix `|| 6` silently fabricated a d6 for a falsy
        // face (0/''/missing), and a truthy non-numeric ('d8') passed straight
        // through into Math.floor(Math.random() * dieSize) → NaN in every
        // automated psionic handler. Validate-first: a valid die is used as-is
        // (numeric strings included — Number() normalization, finite-and-
        // positive, the family idiom); a corrupt/missing/non-positive face is
        // refused LOUDLY here — the ONE site that can see the raw value — and
        // returns null. buildDiceTokenPairs then emits NO pair (the
        // healerKit/spellLevel idiom below): the token survives verbatim and
        // the consumer's loud refusal fires. Never a fabricated value.
        const dieSize = Number(classLevel.energy.energy_die_type)
        // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
        // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
        if (Number.isInteger(dieSize) && dieSize > 0) return dieSize
        console.error('[automationExpressions] class energy_die_type is missing or corrupt — refusing to fabricate a die:', playerStats?.name, classLevel.energy.energy_die_type)
        return null
    }
    if (level >= 17) return 12
    if (level >= 13) return 10
    if (level >= 9) return 8
    return 6
}

function getAllyHitDieSize(playerStats) {
    const level = playerStats?.level || 1
    if (level >= 20) return 12
    if (level >= 17) return 10
    if (level >= 13) return 8
    if (level >= 9) return 6
    if (level >= 5) return 4
    return 4
}

// B1-2 (2026-12-20): the martial_arts_die token resolves BOTH ruleset shapes
// of the same concept — the dual-ruleset architecture, the subclasses/majors
// precedent (same concept, field name differs by ruleset): the 2024 flat
// `martial_arts_die` on the class_levels entry (public/data/2024/classes.json)
// and the 5e `class_specific.martial_arts.dice_value` on the 5e class_levels
// entry (public/data/classes.json). The 5e ladder per the 2014 PHB Monk table
// (web-verified 2026-12-20): d4 L1-4 → d6 L5-10 → d8 L11-16 → d10 L17-20 —
// the 2014 ladder tops at d10 (the d12 is the 2024 ladder's, d6@1 → d12@17);
// dice_count is always 1 on disk and the expression authors the count (the
// Deflect Missiles '1d[martial_arts_die] + DEX modifier'). Pre-fix, the read
// took ONLY the flat 2024 field, so every 5e monk fell through to the default
// — a flat d4 at EVERY level (the #872 token gap).
//
// No-fallback law (B5-13 / charter Class A — A15; the B6-8 #3 psionic-token
// precedent, same file): the no-data `return 4` is DELETED — it was never a
// rules-true baseline. Both disk ladders author the die on EVERY monk level
// (web-verified: 2014 d4→d10, 2024 d6→d12 — the pins below), so an absent
// face means a NON-MONK (the token is never legitimately consumed by their
// features — inert) or a monk entry that lost its die (data defect); a
// fabricated d4 is silent value-fabrication either way. Validate-first, the
// psionic shape: an AUTHORED face (key present on either shape — undefined
// means absent; an authored null is corrupt, JSON cannot express undefined)
// is Number()-normalized and finite-and-positive or refused LOUDLY
// (console.error + null — this is the ONE site that sees the raw value). An
// absent face returns null SILENTLY: this builder runs EAGERLY for every
// character's every expression resolution (buildClassFeatureDiceTokens), so a
// log here would fire for every non-monk — the loud site is the consumer that
// knows the expression. buildDiceTokenPairs then emits NO pair (the
// psionic/healerKit/spellLevel idiom): the token survives verbatim and the
// consumer's loud refusal fires (canRollExpression gate / evaluateAutoExpression
// warn / resolveNumericExpression console.error). Never a fabricated value.
function resolveMartialArtsDie(currentEntry) {
    const flat = currentEntry.martial_arts_die
    const diceValue = currentEntry.class_specific?.martial_arts?.dice_value
    if (flat !== undefined || diceValue !== undefined) {
        const raw = flat !== undefined ? flat : diceValue
        const dieSize = Number(raw)
        // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
        // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
        if (Number.isInteger(dieSize) && dieSize > 0) return dieSize
        console.error('[automationExpressions] class martial-arts die is missing or corrupt — refusing to fabricate a die:', flat, diceValue)
        return null
    }
    return null
}

// Owner ruling 1.5 (2026-12-21, Theme-1 die family): the `|| 6` token default
// is DELETED. DUAL-KEY read per ruleset — 2024 authors `bardic_die` flat on
// every Bard row, 5e authors `class_specific.bardic_inspiration_die` (the
// 5e Lore subclass rows' bardic_inspiration_die expressions route through
// this token). SAME policy as resolveMartialArtsDie above: an AUTHORED face
// (first key present — undefined means absent; an authored null/0 IS corrupt)
// is Number-normalized and finite-and-positive or refused LOUDLY; an absent
// face returns null SILENTLY (this builder runs EAGERLY for every character's
// every expression resolution — a log here would fire for every non-bard; the
// loud site is the consumer). buildDiceTokenPairs then emits NO pair (the
// psionic/martialArts idiom): the token survives verbatim and the consumer's
// loud refusal fires. Never a fabricated value.
function resolveBardicInspirationDie(levelEntry) {
    const flat = levelEntry.bardic_die
    const specific = levelEntry.class_specific?.bardic_inspiration_die
    if (flat !== undefined || specific !== undefined) {
        const raw = flat !== undefined ? flat : specific
        const die = Number(raw)
        // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
        // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
        if (Number.isInteger(die) && die > 0) return die
        console.error('[automationExpressions] class Bardic Inspiration die is missing or corrupt — refusing to fabricate a die:', flat, specific)
        return null
    }
    return null
}

// No-fallback law (B5-13 / charter Class A — fixpass#1044, Class C family
// extension of #1042's arcaneVigorHandler ability face): the
// `|| 'intelligence'` token default formerly in buildDiceTokenValues is
// DELETED. It fabricated an INT ability for ANY player whose stored
// spellCastingAbility face was missing/corrupt — and this token's only disk
// authors are Heroism's tempHpExpression rows (public/data/spells.json +
// 2024/spells.json — classes Bard/Paladin, BOTH Charisma): a CHA caster would
// have silently folded an INT modifier into the roll. SAME policy as
// resolveMartialArtsDie/resolveBardicInspirationDie above (the eager-builder
// split): an ABSENT face (undefined — a non-caster's container never carries
// the key, and this builder runs for every character's every resolution, so a
// log here would fire for every non-caster) returns null SILENTLY; an
// AUTHORED-but-corrupt face (key present, non-string/empty — JSON cannot
// express undefined, so a present null IS corrupt) is refused LOUDLY here —
// the ONE site that can see the raw value. buildDiceTokenPairs then emits NO
// pair for a null modifier (the psionic/martialArts/bardic idiom): the token
// survives verbatim and the consumer's loud refusal fires
// (evaluateAutoExpression warn / resolveNumericExpression console.error +
// null). Never a fabricated value.
// fixpass#1070 (owner ruling 2026-12-22 — DATA > CODE): the stored face is
// read under the CANONICAL camelCase key `spellCastingAbility` — the key every
// player producer writes (spellCalc.js:158/:289, spellCalc2024.js:198/:874).
// The former snake_case read never resolved for real players, so the token
// honestly refused every real Heroism caster; snake_case `spellcasting_ability`
// lives only on MONSTER action rows (a different lane, read off the row by
// monsterUtilitySpellCast.js — never via this player-container builder;
// monsters.json carries ZERO spellcasting_ability_modifier authors). NO
// dual-reader: the snake_case key is DELETED, not kept as a fallback
// (no-legacy law).
function resolveSpellcastingAbilityMod(ps) {
    const ability = ps.spellAbilities?.spellCastingAbility
    if (ability === undefined) return null
    if (typeof ability !== 'string' || ability.trim() === '') {
        console.error('[automationExpressions] Refusing — spellAbilities.spellCastingAbility is missing or corrupt (a fabricated default ability is forbidden — the token\'s authors are CHA casters, e.g. Heroism\'s Bard/Paladin):', ps.name, ps.spellAbilities)
        return null
    }
    return getAbilityModifier(ps.abilities || [], ability)
}

// Owner ruling 1.5 (Theme-1 dual-key wave precedent, #955/#1023): the
// `?? 2` token default is DELETED. DUAL-KEY read per ruleset — 2024 authors
// `rage_damage` flat on every Barbarian row, 5e authors
// `class_specific.rage_damage_bonus` (public/data/classes.json — the flat-only
// read + `?? 2` silently mis-bonused every 5e Barbarian at a flat +2, wrong
// from level 9 where the disk's own ladder says 3). SAME policy as
// resolveMartialArtsDie/resolveBardicInspirationDie above: an AUTHORED face
// (first key present — undefined means absent) is Number-normalized and
// integer-and-positive or refused LOUDLY; an absent face returns null
// SILENTLY (this builder runs EAGERLY for every character's every expression
// resolution — a log here would fire for every non-Barbarian; the loud site is
// the consumer that knows the expression). buildDiceTokenPairs then emits NO
// pair for a null (the psionic/martialArts/bardic idiom): the token survives
// verbatim and the consumer's loud refusal fires. Never a fabricated value.
function resolveRageDamage(levelEntry) {
    const flat = levelEntry.rage_damage
    const specific = levelEntry.class_specific?.rage_damage_bonus
    if (flat !== undefined || specific !== undefined) {
        const raw = flat !== undefined ? flat : specific
        const bonus = Number(raw)
        // fixpass#1006 (Theme-1 die family): integer-and-positive — a fractional
        // or non-positive bonus ('2.5' junk, a corrupt 0) is refused (#953 f3).
        if (Number.isInteger(bonus) && bonus > 0) return bonus
        console.error('[automationExpressions] class rage damage bonus is missing or corrupt — refusing to fabricate:', flat, specific)
        return null
    }
    return null
}

// Schema-aware favored_enemy gate (gated.md item 8 adjudication,
// 2026-12-27 — Class A parity): the pre-fix face
// `classLevelEntry.favored_enemy || 0` was RULESET-BLIND — one silent
// 0-fabrication fallback for BOTH rulesets. CENSUS (data-schema-aware,
// disk-pinned in automationExpressions.favoredEnemy.test.js): the 2024 disk
// (public/data/2024/classes.json) authors favored_enemy on EVERY Ranger
// class_levels row (20/20 — lv1-4=2, lv5-8=3, lv9-12=4, lv13-16=5,
// lv17-20=6) and consumes it through the Favored Enemy feature's
// `favored_enemy_min_1` free-cast uses expression; the 5e disk
// (public/data/classes.json) authors ZERO rows — the 2014 Favored Enemy
// grants no use-count (classRules.js getRangerFeatures hardcodes
// favoredEnemies: 0; the 5e class_specific.favored_enemies is TYPES, not
// uses). So ABSENCE is CORRUPT on the 2024 side (a Ranger row that lost its
// count is a corrupt row → loud refusal — the token-engine twin of the
// landed classRules2024.getFavoredEnemy gate) and RULE-TRUE on the 5e side
// (every 5e character legitimately lacks the field → the honest 0 rides
// SILENTLY — the slotLevel KEEP-WITH-EVIDENCE idiom; the 5e face stays
// byte-identical to the pre-fix behavior). Ruleset key:
// playerStats.rules === '2024' — canonical default '5e' (rulesFactory.js:27;
// the classFeatures.js:18 routing idiom). The loud face is class-scoped to
// Ranger because this builder runs EAGERLY for every character's every
// expression resolution — a 2024 non-Ranger row legitimately lacks the
// field (only Ranger rows author it), and logging there would fire for
// every non-Ranger (the eager-builder split this module codifies for the
// die tokens). An authored face validates integer-and-positive (the #1006
// die-family idiom — the disk ladder is 2-6, never 0/fractional) or refuses
// LOUDLY; an explicit authored value rides SILENTLY.
function resolveFavoredEnemy(playerStats, classLevelEntry) {
    const authored = classLevelEntry.favored_enemy
    if (playerStats?.rules !== '2024') return authored || 0
    if (playerStats.class?.name?.toLowerCase() !== 'ranger') return null
    if (authored !== undefined) {
        const count = Number(authored)
        if (Number.isInteger(count) && count > 0) return count
    }
    console.error('[automationExpressions] Ranger favored_enemy is missing or corrupt — refusing to fabricate a free-cast count (the 2024 disk authors 2-6 on every Ranger row):', playerStats.name, playerStats.level, authored)
    return null
}

function buildClassFeatureDiceTokens(playerStats, classLevelEntry) {
    return {
        rageDamage: resolveRageDamage(classLevelEntry),
        bardicDie: resolveBardicInspirationDie(classLevelEntry),
        superiorityDie: getSuperiorityDieSize(playerStats),
        psionicEnergyDie: getPsionicEnergyDieSize(playerStats),
        martialArtsDie: resolveMartialArtsDie(classLevelEntry),
        favoredEnemy: resolveFavoredEnemy(playerStats, classLevelEntry),
        allyHitDie: getAllyHitDieSize(playerStats),
    }
}

function buildAbilityModifierTokens(abilities) {
    return {
        strength: getAbilityModifier(abilities, 'strength'),
        dexterity: getAbilityModifier(abilities, 'dexterity'),
        constitution: getAbilityModifier(abilities, 'constitution'),
        intelligence: getAbilityModifier(abilities, 'intelligence'),
        wisdom: getAbilityModifier(abilities, 'wisdom'),
        charisma: getAbilityModifier(abilities, 'charisma'),
    }
}

function buildDiceTokenValues(playerStats, slotLevel, extraTokens) {
    const ps = playerStats || {}
    const classLevels = ps.class?.class_levels || []
    // fixpass#1259 twin shape (adjudication 2026-12-27 #18 family): ONE
    // level-matching row read BY LEVEL — the fleet .find idiom
    // (trackedResources.js:237 / classRules2024.getFocusPoints). The retired
    // pair — pickClassLevelEntry's class_levels[(level||1)-1] || {} index read
    // (which fabricated level 1 on a falsy level and MISSED the row on sparse
    // shapes) AND this .find — read the SAME concept (the character's level
    // row) two ways; they now share the one find read. A missing row is the
    // honest empty entry: every resolver below treats it as ABSENT authorship
    // (silent null → no token pair → the consumer's loud refusal, the
    // eager-builder split), never a fabricated value.
    const classLevelEntry = classLevels.find(cl => cl.level === ps.level) || {}
    return {
        // No-fallback law (charter Class A — gated.md item 9 census,
        // 2026-12-27): the `prof || 0` / `ps.level || 1` faces are DELETED —
        // both are CORRUPT-absence carriers (every character row authors a
        // level 1-20 and a PB derived from it; see resolveCharacterLevel/
        // resolveCharacterProficiency for the full census). A missing/corrupt
        // face is refused LOUDLY with null; buildDiceTokenPairs emits NO pair
        // for a null (the no-pair idiom): the token survives verbatim and the
        // consumer's loud refusal fires. Never a fabricated level 1 / PB 0.
        prof: resolveCharacterProficiency(ps),
        level: resolveCharacterLevel(ps),
        // KEEP-WITH-EVIDENCE (gated.md item 9 census, 2026-12-27): the
        // `slotLevel || 1` face STAYS — its absence carrier is RULE-TRUE, the
        // S207 opposite of the level/PB faces above. A cantrip has NO slot
        // level (book): the parameter legitimately has no value in a
        // cantrip/slot-less context, and the cast lane carries the cantrip
        // face through the SEPARATE spell_level token instead (Q7 owner
        // ruling 2026-12-19 — '1 + spell_level', the extraTokens binding
        // below; #755 residual). Every disk author of spell_slot_level/
        // spellSlotLevel is a slot-ONLY context where the caller supplies the
        // slot (Aid — a 2nd-level spell; Disciple of Life + Blessed Healer —
        // "a spell of 1st level or higher"; Divine Smite — "expend one spell
        // slot"; Arcane Ward — "1st level or higher"), so the default is
        // inert for every rule-true absence that exists on disk. Converting
        // it to a loud gate would fabricate a refusal where the book is
        // silent. An explicit authored slot rides as-is.
        slotLevel: slotLevel || 1,
        // No-fallback law (charter Class A — fixpass#1044): the
        // `|| 'intelligence'` default is DELETED — see
        // resolveSpellcastingAbilityMod (null → NO pair → the token survives
        // verbatim for the consumer's loud refusal; never a fabricated
        // ability/modifier).
        spellcastingMod: resolveSpellcastingAbilityMod(ps),
        ...buildClassFeatureDiceTokens(playerStats, classLevelEntry),
        ...buildAbilityModifierTokens(ps.abilities || []),
        // Caller-supplied token values (e.g. the target-derived healerKit
        // binding the healing lane threads, the cast-context spellLevel
        // binding the Sculpt Spells count lane). Absent for caster-only
        // callers — their token set is byte-identical to pre-binding.
        ...(extraTokens || {}),
    }
}

// Ordered [regex, value] token pairs — order is significant (e.g.
// proficiency_bonus_d4 must resolve before proficiency_bonus, rage_damage_d6
// before rage_damage, spell_slot_level/spellSlotLevel/spell_level before the
// generic \blevel\b, spellcasting_ability_modifier before the short ability
// modifiers, and ability modifiers last).
function buildDiceTokenPairs(v) {
    return [
        // No-fallback law (B5-13 family, owner ruling 1.5): a REFUSED (null)
        // Bardic Inspiration die emits NO pair — the token survives verbatim
        // and the consumer's loud refusal fires (psionic/martialArts idiom);
        // never a fabricated value (the old `|| 6` token default fabricated a
        // d6 for every non-bard AND every 5e bard whose die lives under
        // class_specific).
        ...(Number.isInteger(v.bardicDie) && v.bardicDie > 0 ? [[/bardic_inspiration_die/g, v.bardicDie]] : []), // #1006 integer-and-positive
        // No-fallback law (Class A — item 9 census): a REFUSED (null)
        // proficiency drops BOTH pairs — the d4 pair's value is null too (the
        // filter below drops it; the token survives verbatim), never a
        // fabricated '1d4' from Math.max(1, null).
        [/proficiency_bonus_d4/g, v.prof !== null ? `${Math.max(1, v.prof)}d4` : null],
        [/proficiency_bonus/g, v.prof],
        [/monk level/gi, v.level],
        [/monk_level/gi, v.level],
        [/fighter_level/gi, v.level],
        [/fighter level/gi, v.level],
        [/paladin level/gi, v.level],
        [/barbarian_level/gi, v.level],
        [/barbarian level/gi, v.level],
        [/bard level/gi, v.level],
        // No-fallback law (B5-13 family): a REFUSED (null) rage damage bonus
        // emits NO pair — the token survives verbatim and the consumer's loud
        // refusal fires (psionic/martialArts/bardic idiom); never a fabricated
        // value (the old `?? 2` token default fabricated +2 for every
        // non-Barbarian AND every 5e Barbarian whose bonus lives under
        // class_specific.rage_damage_bonus — resolveRageDamage). Order within
        // the pair preserved: rage_damage_d6 must fold before rage_damage.
        ...(Number.isInteger(v.rageDamage) && v.rageDamage > 0 // #1006 integer-and-positive
            ? [[/rage_damage_d6/g, `${v.rageDamage}d6`], [/rage_damage/g, v.rageDamage]]
            : []),
        [/cleric_level/gi, v.level],
        [/cleric level/gi, v.level],
        [/druid_level/gi, v.level],
        [/superiority_die/g, v.superiorityDie],
        // No-fallback law (B5-13 family): a REFUSED (null) psionic die emits
        // NO pair — the token survives verbatim and the consumer's loud
        // refusal fires (healerKit/spellLevel idiom); never a fabricated value.
        ...(Number.isInteger(v.psionicEnergyDie) && v.psionicEnergyDie > 0 ? [[/psionic_energy_die/g, v.psionicEnergyDie]] : []), // #1006 integer-and-positive
        // B1-2 (2026-12-20): the BRACKETED face folds FIRST (the pair list is
        // order-significant). The data vocabulary authors '1d[martial_arts_die]'
        // (the 5e Deflect Missiles redirectAttack declaration): the bracketed
        // token must resolve to the die SIZE so the fold yields '1d6' —
        // diceRoller's bracket idiom STRIPS '[...]' with its CONTENT
        // (diceRoller.js:73/80/115), so a bare-token fold leaving '1d[6]' is
        // parse junk the consumer's canRollExpression guard refuses. Folding
        // the bracketed token keeps the authored shape rollable end-to-end
        // (evaluateAutoExpression, the missile-throw leg's dice gate,
        // rollExpression AND the crit doubled roll). The bare-token arithmetic
        // face (2024 'monk_level + martial_arts_die') carries no brackets —
        // it falls through to the pair below, byte-unchanged.
        // No-fallback law (B5-13 family): a REFUSED (null) martial-arts die
        // emits NO pair — the token survives verbatim and the consumer's loud
        // refusal fires (psionic/healerKit/spellLevel idiom); never a
        // fabricated value.
        ...(Number.isInteger(v.martialArtsDie) && v.martialArtsDie > 0 // #1006 integer-and-positive
            ? [[/\[martial_arts_die\]/g, v.martialArtsDie], [/martial_arts_die/g, v.martialArtsDie]]
            : []),
        // Schema-aware (gated.md item 8): v.favoredEnemy is null on a 2024
        // corrupt/absent Ranger face (resolveFavoredEnemy) — the filter below
        // drops the pair and the token survives verbatim for the consumer's
        // loud refusal; the 5e rule-true absence rides the honest 0.
        [/favored_enemy/gi, v.favoredEnemy],
        [/ally_hit_die/g, v.allyHitDie],
        // healer_kit (5e Healer feat, public/data/feats.json
        // '1d6 + 4 + healer_kit'): the resolver's ONLY target-derived token —
        // the value is the target's maximum number of Hit Dice, supplied by
        // the caller that holds target context via resolveDiceExpression's
        // optional extraTokens (healingHandler.js tend lane). No binding (or
        // a non-finite one) → no pair → the token survives verbatim and the
        // caller's unrollable-expression refusal fires loudly; never a
        // fabricated value.
        ...(Number.isFinite(v.healerKit) ? [[/healer_kit/g, v.healerKit]] : []),
        [/rogue_level/gi, v.level],
        [/warlock_level/gi, v.level],
        [/warlock level/gi, v.level],
        [/spell_slot_level/g, v.slotLevel],
        [/spellSlotLevel/g, v.slotLevel],
        // spell_level (Evocation Sculpt Spells count_expression,
        // public/data/classes.json '1 + spell_level' — Q7 owner ruling
        // 2026-12-19): the level the spell is cast AT — the slot level used
        // for a slot cast; 0 for a cantrip, which the spell data itself
        // marks level 0 (public/data/spells.json + 2024/spells.json). The
        // slot token cannot carry the cantrip face: slotLevel || 1
        // (buildDiceTokenValues) coerces the slotless cantrip to 1, making
        // cantrips and 1st-level spells indistinguishable (#755 residual).
        // Caller-supplied via extraTokens (healerKit idiom): no binding (or
        // a non-finite one) → no pair → the token survives verbatim and the
        // caller's loud refusal fires; never a fabricated value.
        ...(Number.isFinite(v.spellLevel) ? [[/spell_level/g, v.spellLevel]] : []),
        // No-fallback law (B5-13 family, charter Class A — fixpass#1044): a
        // REFUSED (null) spellcasting modifier emits NO pair — the token
        // survives verbatim and the consumer's loud refusal fires
        // (psionic/martialArts/bardic idiom); never a fabricated value (the old
        // `|| 'intelligence'` folded an INT modifier for a CHA caster whose
        // stored face was missing/corrupt — resolveSpellcastingAbilityMod).
        ...(Number.isFinite(v.spellcastingMod) ? [[/spellcasting_ability_modifier/g, v.spellcastingMod]] : []),
        [/\blevel\b/gi, v.level],
        [/STR modifier/gi, v.strength],
        [/DEX modifier/gi, v.dexterity],
        [/CON modifier/gi, v.constitution],
        [/INT modifier/gi, v.intelligence],
        [/WIS modifier/gi, v.wisdom],
        [/CHA modifier/gi, v.charisma],
    // No-fallback law (charter Class A — gated.md item 9 census, 2026-12-27):
    // a REFUSED (null) level/proficiency face emits NO fold — the pair is
    // dropped HERE, at the ONE list site (the no-pair idiom of the die-token
    // conditionals above, generalized): the token survives verbatim in the
    // expression and the consumer's loud refusal fires (evaluateAutoExpression
    // warn / resolveNumericExpression console.error + null). Every other value
    // in the list is a number or a guarded conditional, so the filter drops
    // refused faces and nothing else. Never a fabricated value.
    ].filter(([, value]) => value !== null)
}

// fixpass#385: sign-aware fold at the ONE token fold site (the #383
// bonusAttacksHandler.js:35-37 idiom, hoisted here so every consumer shares
// one shape). A NEGATIVE numeric fold consumes the authored '+' WITH its
// spacing, so a dice tail never becomes '+-N': diceRoller.parseExpression
// strips ALL whitespace before its tail match (diceRoller.js:82-87), so
// '1d8 + -1' and '1d8+-1' both collapse to '1d8+-1', whose '+-' can never
// match ((?:[+-]\d+)+) → null → the consumer's refusal/silent-zero face
// (shipped spaced rows: 2024 classes.json '4d10 + WIS modifier',
// '1d10 + DEX modifier + monk level'). Non-negative folds fall through to
// the byte-identical in-place substitution; arithmetic lanes are
// semantically unchanged (a + -b ≡ a - b).
function foldDiceToken(expr, token, value) {
    if (typeof value !== 'number' || value >= 0) return expr.replace(token, value)
    const signed = new RegExp(String.raw`\s*\+\s*${token.source}`, token.flags)
    return expr.replace(signed, () => String(value)).replace(token, value)
}

function resolveDiceExpression(expression, playerStats, slotLevel, extraTokens) {
    if (!expression) return expression
    const tokens = buildDiceTokenPairs(buildDiceTokenValues(playerStats, slotLevel, extraTokens))
    let expr = expression
    for (const [token, value] of tokens) {
        expr = foldDiceToken(expr, token, value)
    }
    return expr
}

// CLA-229: automation entries whose `uses_expression` references an ability
// modifier ("WIS modifier_min_1") are resolved inside collectAutomationFromFeatures
// (buildAttackInfo), which getPlayerStats runs BEFORE rules.getAbilities computes
// ability `.bonus` — getAbilityModifier() reads `bonus ?? 0`, so the expression
// evaluated with modifier 0 and the pool baked at its min-1 floor. Re-resolve
// usesMax/uses here once abilities exist. Fixes the whole uses_expression
// free-cast family (Misty Wanderer, Steps of the Fey, free_spell pools…).
export function reresolveAutomationUsesMax(playerStats) {
    const automation = playerStats?.automation
    if (!automation) return
    for (const entries of Object.values(automation)) {
        if (!Array.isArray(entries)) continue
        for (const entry of entries) {
            if (!entry || !entry.uses_expression) continue
            const resolved = evaluateAutoExpression(entry.uses_expression, playerStats)
            if (typeof resolved === 'number' && !isNaN(resolved)) {
                entry.usesMax = resolved
                entry.uses = resolved
            }
        }
    }
}

// "3d4_min_3" token-resolves to "Math.max(3, (3d4))" — dice clamped after the roll.
function unwrapClamp(expr) {
    const m = String(expr).match(/^Math\.max\((\d+),\s*\((.*)\)\)$/)
    return m ? { formula: m[2], min: parseInt(m[1], 10) } : { formula: String(expr), min: null }
}

function isPureArithmetic(expr) {
    const stripped = expr.replace(/Math\.(floor|ceil|round|max|min)/g, '').replace(/\s/g, '')
    return stripped !== '' && /^[\d+\-*/().,]+$/.test(stripped)
}

// Can the expression reach diceRoller as-is: a single dice group with
// modifiers ("1d8 + 3"), the "or"/"plus" spellings, multiple dice groups
// ("2d6+1d4-1"), or a clamped dice group from the _min_ rewrite.
function isRollableDiceFormula(expr) {
    if (canRollExpression(expr)) return true
    const { formula } = unwrapClamp(expr)
    if (canRollExpression(formula)) return true
    const stripped = formula.replace(/\s*\[.*?\]\s*/g, '').replace(/\s/g, '')
    const collapsed = stripped.replace(/\d*d\d+/gi, '#')
    return collapsed.includes('#') && /^[#0-9+-]+$/.test(collapsed)
}

// Data-driven string markers stored in the 2024 classes.json automation blocks
// ("class_level_scaling" for maxKinds/maxRages/uses_expression). They are NOT
// arithmetic or dice expressions — component-level logic resolves them from the
// player's class-level entry (WeaponKindMasteryModal.jsx, attack.js
// weapon_kind_mastery, resource_pool Channel Divinity handlers). Returned
// verbatim without the string-fallback console.warn to silence the recurring
// app-load noise; genuinely malformed expressions still warn.
export const STRING_SENTINEL_EXPRESSIONS = ['class_level_scaling']

export function evaluateAutoExpression(expression, playerStats, prof, level, slotLevel) {
    if (!expression) return expression
    if (STRING_SENTINEL_EXPRESSIONS.includes(expression)) {
        console.debug('[automationExpressions] Known string sentinel, returning as-is:', expression)
        return expression
    }
    let expr = resolveDiceExpression(expression, playerStats, slotLevel)

    const minMatch = expr.match(/^(.+?)_min_(\d+)$/)
    if (minMatch) {
        expr = `Math.max(${minMatch[2]}, (${minMatch[1]}))`
    }

    let evalExpr = expr
    evalExpr = evalExpr.replace(/(?<!Math\.)floor\b/g, 'Math.floor')
    evalExpr = evalExpr.replace(/(?<!Math\.)ceil\b/g, 'Math.ceil')
    evalExpr = evalExpr.replace(/(?<!Math\.)round\b/g, 'Math.round')

    if (isRollableDiceFormula(evalExpr)) return expr

    if (isPureArithmetic(evalExpr)) {
        try {
            const result = new Function(`"use strict"; return (${evalExpr})`)()
            if (typeof result === 'number' && !isNaN(result)) return result
        } catch (_e) { console.warn('[automationExpressions] Failed to evaluate arithmetic expression:', expr, _e) }
    } else {
        console.warn('[automationExpressions] Not arithmetic or dice notation, returning as string:', expr)
    }
    return expr
}

// Numeric resolution for callers that must apply a value (temp HP, healing,
// reduction): arithmetic evaluates, dice notation rolls (maximize/rerollOnes
// honored via rollOptions), clamped dice clamps after the roll. Returns
// null (and logs) only for genuinely unresolvable expressions.
export function resolveNumericExpression(expression, playerStats, slotLevel, rollOptions = {}) {
    if (!expression) return null
    const resolved = evaluateAutoExpression(expression, playerStats, undefined, undefined, slotLevel)
    if (typeof resolved === 'number') return resolved
    const { formula, min } = unwrapClamp(resolved)
    const roll = rollOptions.maximize ? rollExpressionMaximized(formula) : rollExpression(formula, rollOptions)
    if (!roll || typeof roll.total !== 'number' || isNaN(roll.total)) {
        console.error('[automationExpressions] resolveNumericExpression could not resolve to a number:', expression)
        return null
    }
    return min !== null ? Math.max(min, roll.total) : roll.total
}

export { resolveUses, resolveScaling, getSaveDc, resolveHealingPoolExpression, resolveDiceExpression, getSuperiorityDieSize, getPsionicEnergyDieSize }
