import { cloneDeep } from 'lodash';
import classRules from '../../character/classRules.js';
import { getSpellMaxLevel } from '../../shared/spell-utils.js';
import { readSubraceSpellGrants } from '../../character/race-rules/subraceSpellGrants.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// Half-caster spell slot table for the feat/race fallback (no class spellcasting).
const HALF_CASTER_SLOTS = {
    1: { 1: 2 },
    2: { 1: 2 },
    3: { 1: 3 },
    4: { 1: 3 },
    5: { 1: 3 },
    6: { 1: 3 },
    7: { 1: 4, 2: 2 },
    8: { 1: 4, 2: 2 },
    9: { 1: 4, 2: 2 },
    10: { 1: 4, 2: 3 },
    11: { 1: 4, 2: 3 },
    12: { 1: 4, 2: 3 },
    13: { 1: 4, 2: 3, 3: 2 },
    14: { 1: 4, 2: 3, 3: 2 },
    15: { 1: 4, 2: 3, 3: 2 },
    16: { 1: 4, 2: 3, 3: 3 },
    17: { 1: 4, 2: 3, 3: 3 },
    18: { 1: 4, 2: 3, 3: 3 },
    19: { 1: 4, 2: 3, 3: 3 },
    20: { 1: 4, 2: 3, 3: 3, 4: 1 }
};

// Stamp an existing spell row as always prepared, or push a new always-prepared row.
// spellCastingAbility (#1140 / S76 Shape A — the 2024 twin's CLA-212 per-spell
// carry, spellCalc2024.js:220-224): the granting source's book-true ability,
// stamped ON the row so cast resolution (execution/index.js:1143 + helpers.js:158
// stamp-first read) honours it BELOW the container's class-ability override.
// Undefined = the honest unstamped path — a missing book-ability encoding never
// fabricates one (the row falls through to the container ability, loudly flagged
// at the resolution site).
function stampAlwaysPrepared(spellAbilities, spellName, spellCastingAbility) {
    const existing = spellAbilities.spells.find(spell => spell.name === spellName);
    if (existing) {
        existing.prepared = 'Always';
        if (spellCastingAbility) existing.spellCastingAbility = spellCastingAbility;
    } else if (spellCastingAbility) {
        spellAbilities.spells.push({ name: spellName, prepared: 'Always', spellCastingAbility });
    } else {
        spellAbilities.spells.push({ name: spellName, prepared: 'Always' });
    }
}

// Empty slotless container for race traits that introduce spellcasting.
function newSpellcastingContainer(spellCastingAbility) {
    return {
        cantrips_known: 0,
        spellCastingAbility,
        spells: [],
        spells_known: 0
    };
}

// #1268 twin of fix#91 (spellCalc2024.js bumpCounterIfTracked — local duplicate, same
// precedent as fix#91's deliberate non-import across ruleset twins). The known-counters
// (cantrips_known / spells_known) are bumped ONLY when the host container actually
// carries them. 5e disk census: Wizard/Druid/Paladin tables lack spells_known, and
// Paladin/Ranger lack cantrips_known — bumping an absent key seeded a NaN (undefined + n)
// baked out of the resolver spread ({ ...spellcasting }) straight through to the sheet.
// Absent-key hosts skip LOUD per the no-fallback law — never a silent 0. The
// always-prepared spell rows are the canonical record on untracked hosts. Tracked hosts
// (race-only slotless containers and Bard/Cleric/Ranger/Sorcerer/Warlock disk tables)
// accumulate byte-intact.
function bumpCounterIfTracked(spellAbilities, key, count, lineageName) {
    if (key in spellAbilities) {
        spellAbilities[key] += count;
        return;
    }
    if (count > 0) {
        console.error(`[spellCalc] lineage counter '${key}' absent on host — skipping ${count} ${lineageName} grant(s); always-prepared rows are the canonical record`);
    }
}

// Resolve class-level spellcasting, falling back to the highest subclass level, and
// apply the required_major/subclass gate. Returns spellcasting or null.
function resolveClassSpellcasting(playerStats) {
    // #17/#18 family (adjudication 2026-12-27, short-list item 11 — index-read
    // core-calc find-hardening): the index read class_levels[level-1] MISSED the
    // level-matching row on sparse/shifted ladders (the #18 fleet defect — the
    // CharClassFeatures.getClassLevel / charSummaryCalc.js twins), silently
    // defaulting a corrupt/absent class level to the subclass ladder or null.
    // The fleet .find idiom reads the row BY LEVEL. The disk authors a dense
    // 20-row ladder for EVERY class (getClass merges it from disk; the only
    // empty-ladder producer is the unknown-class fallback), so an absent row at
    // the character level is a CORRUPT/ABSENT class level: loud console.error +
    // honest fall-through (the #11 continuation-twin shape) — the rule-derived
    // subclass ladder below still fires for a corrupt class row.
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    if (!classLevel) {
        console.error('[spellCalc] resolveClassSpellcasting: refusing to fabricate — the level-matching class_levels row is absent (corrupt/absent class ladder); falling through to the subclass ladder (class:', playerStats.class?.name, 'level:', playerStats.level, ')');
    }
    let spellcasting = classLevel?.spellcasting;
    if (!spellcasting) {
        // Rule-derived ladder (keep-with-evidence, disk census 2026-12-27): the
        // 5e disk authors class-row spellcasting on the 8 caster classes (20/20)
        // and on NONE of the 4 martial classes (0/20) — subclass casters (Eldritch
        // Knight / Arcane Trickster) carry their table on the SUBCLASS rows, so an
        // absent class-row face is rule-true for martial hosts: silent
        // fall-through, never loud.
        spellcasting = classRules.getHighestSubclassLevel(playerStats)?.spellcasting;
    }
    // Check if spellcasting requires a specific major/subclass
    if (spellcasting?.required_major && spellcasting.required_major !== playerStats.class.major?.name && spellcasting.required_major !== playerStats.class.subclass?.name) {
        spellcasting = null;
    }
    return spellcasting || null;
}

// Build the prepared-spells list from playerStats.spells and apply subclass cantrip
// bonuses (Mage Hand Legerdemain, Lighting Cantrip, Acolyte of Nature).
// fix#348(b): the bonus-cantrip grants below belong to the SUBCLASS FEATURE, not to the
// persisted spell bag — a caster whose playerStats.spells is still null (pre-population,
// fresh load) is still an Arcane Trickster / Light / Nature holder and still receives them.
// The old early-return on a null bag SKIPPED the grants entirely (owner-review #1263).
// The bag merge is now guarded; the grants run regardless.
function applyClassSpellListAndSubclassBonus(spellAbilities, playerStats) {
    if (playerStats.spells) {
        spellAbilities.spells = playerStats.spells.map(spell => { return { name: spell, prepared: '' }; });
    } else {
        spellAbilities.spells = [];
    }
    const subclassName = playerStats.class.subclass?.name;
    if (subclassName === 'Arcane Trickster') { // Mage Hand Legerdemain
        if (!spellAbilities.spells.find(s => s.name === 'Mage Hand')) {
            spellAbilities.spells.push({ name: 'Mage Hand', prepared: '' });
        }
        spellAbilities.cantrips_known += 3;
    } else if (subclassName === 'Light') { // Bonus Cantrip
        if (!spellAbilities.spells.find(s => s.name === 'Light')) {
            spellAbilities.spells.push({ name: 'Light', prepared: '' });
        }
        spellAbilities.cantrips_known += 1;
    } else if (subclassName === 'Nature') { // Acolyte of Nature
        spellAbilities.cantrips_known += 1;
    }
}

// 2014 PHB Magic Initiate (the disk row's OWN prose, public/data/feats.json):
// "Your spellcasting ability for these spells depends on the class you chose:
// Charisma for bard, sorcerer, or warlock; Wisdom for cleric or druid; or
// Intelligence for wizard." The chosen class is persisted per instance
// (magicInitiateInstances — the modal's save shape; the same field rules.js:261
// consumes for the free-cast synth), so the feat-list book ability is
// resolvable per granted row. The map covers exactly the modal's six 5e class
// choices (MagicInitiateModal FIVE_E_CLASSES) — the book's complete list.
const MAGIC_INITIATE_CLASS_ABILITIES = {
    Bard: 'Charisma',
    Cleric: 'Wisdom',
    Druid: 'Wisdom',
    Sorcerer: 'Charisma',
    Warlock: 'Charisma',
    Wizard: 'Intelligence',
};

// #1140 (S76 feat-grant sibling — the SAME per-spell stamp shape as the race
// lane): spell name → book-true ability from the persisted Magic Initiate
// instances. An instance whose class has no book mapping (corrupt row) lands
// its spells UNSTAMPED + LOUD (no-fallback law — never invent). Two instances
// granting the same spell name: last wins (the merged row cannot carry two
// abilities — the twin's stamp-by-name shape).
function magicInitiateRowAbilities(playerStats) {
    const abilitiesByName = new Map();
    for (const inst of playerStats.magicInitiateInstances || []) {
        const ability = MAGIC_INITIATE_CLASS_ABILITIES[inst.class];
        if (!ability) {
            console.error(`[spellCalc] Magic Initiate instance class '${inst.class}' has no book-true spellcasting ability — its spells land unstamped`);
            continue;
        }
        const cantrips = Array.isArray(inst.cantrips) ? inst.cantrips : [];
        for (const name of [...cantrips, inst.level1Spell]) {
            if (name) abilitiesByName.set(name, ability);
        }
    }
    return abilitiesByName;
}

// #1277 (S244 — the race-cantrip pick's provenance). The flat spell bag
// (playerStats.spells — a bare array of names, the wizard picker's persistence
// shape) carries NO pick provenance: a class-list cantrip, a feat-granted
// cantrip, a subclass-bonus cantrip and the race menu's pick are all
// indistinguishable bag names. That absence made BOTH faces of S244 live:
// face (a) — the choice branch stamped EVERY menu-name row with the race-book
// ability regardless of source (every High Elf Sorcerer's class Fire Bolt —
// book CHA — carried the race INT stamp; the Light-domain Cleric's subclass
// Light row — book WIS — and the Magic Initiate rows — book ability per the
// chosen class — were overwritten the same way); face (b) — on a no-caster
// host the menu grant was counted TWICE (the fallback lane counted the
// materialised pick row AND the choice branch bumped the disk pick-count:
// High Elf Monk read cantrips_known 2, book 1).
//
// This resolver gives the pick its provenance — ONE canonical shape, consumed
// by both lanes (computed once in getSpellAbilities, before the fallback lane
// — the lane that must yield the pick row's count to the race lane's bump —
// and the race lane, which stamps the attributed row ONLY):
//
//  1. The persisted pick record — `playerStats.raceCantripPicks` (an array of
//     names): the explicit provenance record for the player's race-cantrip
//     pick, the same character-record shape class as magicInitiateInstances
//     (#1140's feat provenance — a record alongside the bag, never a parallel
//     store). Validated against the menu universe (the signatureSpellsHandler
//     :127-139 validate-first idiom): a name outside the disk `from` pool is
//     refused LOUD and never attributed (no-fallback law — a record never
//     launders an out-of-universe name back into state). A valid non-empty
//     record IS the provenance; the derived arm below does not run over it.
//
//  2. Derived attribution — when no valid record exists: a bag row is the
//     race pick only when it is provably the race's and no other lane's:
//     the name is in the menu pool AND the row is not feat-attributed (the
//     Magic Initiate lane owns those rows — magicInitiateRowAbilities) AND
//     the spell is not class-list-attributable (the host class's own list
//     could have granted it — a row the class could own is NOT provably the
//     race's; honest absence, never a guess — this is what keeps every High
//     Elf Sorcerer's class Fire Bolt unstamped, since all 14 menu names are
//     Sorcerer/Wizard-list cantrips on disk). Capped at the disk `choose`
//     count in bag order (the book: "You know ONE cantrip").
//
// The menu scan mirrors the grant lane's own walk (race-level traits + the
// chosen subrace's racial_traits, the same reader and context labels).
// Collect the choice menus (the disk `spell_options` face) across a character's
// race-level traits AND the chosen subrace's racial_traits — the same walk the
// grant lane performs, the same reader, the same context labels.
function collectRaceCantripMenus(playerStats) {
    const menus = [];
    const raceName = playerStats.race.name || 'unknown race';
    const raceTraits = Array.isArray(playerStats.race.traits) ? playerStats.race.traits : [];
    for (const trait of raceTraits) {
        const { choicePool, choiceCount } = readSubraceSpellGrants(trait, `${raceName} / ${trait?.name || 'unnamed trait'}`);
        if (choiceCount > 0) menus.push({ choicePool, choiceCount });
    }
    const subrace = playerStats.race.subrace;
    if (subrace && Array.isArray(subrace.racial_traits)) {
        const subraceName = subrace.name || 'unnamed subrace';
        for (const trait of subrace.racial_traits) {
            const { choicePool, choiceCount } = readSubraceSpellGrants(trait, `${raceName} / ${subraceName} / ${trait?.name || 'unnamed trait'}`);
            if (choiceCount > 0) menus.push({ choicePool, choiceCount });
        }
    }
    return menus;
}

// The persisted-record arm: validate each entry against the menu universe
// (B5-13 — an out-of-universe name is refused LOUD and never attributed; the
// record never launders a foreign name back into state). Returns true when a
// valid non-empty record was present — the record IS the provenance, so the
// derived arm does not run over it. An absent / non-array / empty record
// returns false (derived attribution runs; a non-array is loud).
function attributeRaceCantripRecord(record, universe, playerName, attributed) {
    if (record === undefined) return false;
    if (!Array.isArray(record)) {
        console.error(`[spellCalc] raceCantripPicks for ${playerName} is not an array — the record is refused and derived attribution runs`);
        return false;
    }
    if (record.length === 0) return false;
    for (const name of record) {
        if (!universe.includes(name)) {
            console.error(`[spellCalc] raceCantripPicks entry '${name}' for ${playerName} is outside the race-cantrip menu universe — refused (no-fallback law)`);
            continue;
        }
        attributed.add(name);
    }
    return true;
}

// The derived arm — elimination. A bag row is the race pick only when it is
// provably the race's and no other lane's: in the menu pool, not feat-
// attributed (the Magic Initiate lane owns those rows), and not class-list
// attributable (the host class's own list could have granted it — honest
// absence, never a guess). Capped at the menu's choose count, bag order;
// returns the claimed names for this menu.
function attributeRaceCantripByElimination(menu, bag, featAbilities, allSpells, className) {
    const claimed = [];
    for (const name of bag) {
        if (claimed.length >= menu.choiceCount) break;
        if (!menu.choicePool.includes(name)) continue;
        if (featAbilities.has(name)) continue;
        const spellDetail = allSpells.find(spell => spell.name === name);
        if (!spellDetail) continue; // catalog miss — the fallback lane is already loud; indeterminate, never attributed
        if ((spellDetail.classes || []).includes(className)) continue;
        claimed.push(name);
    }
    return claimed;
}

function resolveRaceCantripPicks(playerStats, allSpells) {
    const attributed = new Set();
    const menus = collectRaceCantripMenus(playerStats);
    if (menus.length === 0) return attributed;
    const universe = menus.flatMap(menu => menu.choicePool);
    if (attributeRaceCantripRecord(playerStats.raceCantripPicks, universe, playerStats.name, attributed)) {
        return attributed;
    }
    const bag = Array.isArray(playerStats.spells) ? playerStats.spells : [];
    const featAbilities = magicInitiateRowAbilities(playerStats);
    const className = playerStats.class?.name;
    for (const menu of menus) {
        for (const name of attributeRaceCantripByElimination(menu, bag, featAbilities, allSpells, className)) {
            attributed.add(name);
        }
    }
    return attributed;
}

// Fallback: if no spellcasting from class/subclass but character has spells from feats/races/etc
// (e.g. Magic Initiate / racial caster rows on the sheet carrier). #1348 flip of the honest
// #1263 drop-pin: the feat/race caster rows LAND in the container exactly like the class
// path (:92) and the 2024 twin's post-container rebuild (spellCalc2024.js:853-857) — names
// come from playerStats.spells (persisted by the feat/race selection modals, fix#120 loader
// idioms) and finalizeSpellList (:330) expands them by name against the disk catalog.
// Nothing invented (fix#209). Known-counters count only catalog-resolved rows; a catalog-less
// name lands name-only, LOUD, uncounted (no-fallback law, #1268 loud-skip precedent).
// #1140 (S76 feat-grant sibling): feat-granted rows carry the feat-list book
// ability (Magic Initiate's chosen-class mapping) so the class-field container
// ability (:157-159 + computeCastingAbilityStats) cannot drag them onto the
// class ability — a Magic Initiate (Cleric) Fighter's Bless saves against WIS,
// not the Fighter's INT. The container ability stays for the display header
// (the accepted residual split — the 2024 twin's shape); casts read the stamp
// first. Rows with no resolvable feat ability land UNSTAMPED (honest container
// fall-through — never invented).
function buildFallbackSpellAbilities(playerStats, allSpells, attributedPicks) {
    let highestSpellLevel = 0;
    let cantripsKnown = 0;
    let spellsKnown = 0;
    const featAbilities = magicInitiateRowAbilities(playerStats);
    const spells = playerStats.spells.map(spellName => {
        const spellDetail = allSpells.find(s => s.name === spellName);
        if (!spellDetail) {
            console.error(`[spellCalc] fallback spell '${spellName}' absent from catalog — row lands name-only, uncounted`);
        } else {
            if (spellDetail.level > highestSpellLevel) {
                highestSpellLevel = spellDetail.level;
            }
            if (attributedPicks.has(spellName)) {
                // #1277 (S244 — face b): the race lane's choice-branch bump OWNS
                // the menu grant's count (the #1032 disk pick-count, counted
                // from creation — the grant exists before the pick materialises).
                // Counting the materialised pick row here AS WELL double-counted
                // the grant on no-caster hosts (High Elf Monk read cantrips_known
                // 2 for one known cantrip, book 1). The row still lands — the
                // pick is the player's; only the COUNT yields to the bump.
            } else if (spellDetail.level === 0) {
                cantripsKnown += 1;
            } else {
                spellsKnown += 1;
            }
        }
        const featAbility = featAbilities.get(spellName);
        return featAbility
            ? { name: spellName, prepared: '', spellCastingAbility: featAbility }
            : { name: spellName, prepared: '' };
    });

    const baseSlots = HALF_CASTER_SLOTS[playerStats.level] || {};
    const cappedSlots = {};
    for (const [level, count] of Object.entries(baseSlots)) {
        if (parseInt(level) <= highestSpellLevel) {
            cappedSlots[level] = count;
        }
    }

    const spellAbilities = {
        cantrips_known: cantripsKnown,
        spells_known: spellsKnown,
        spells,
    };
    if (playerStats.class.spell_casting_ability) {
        spellAbilities.spellCastingAbility = playerStats.class.spell_casting_ability;
    }

    for (const [slotLevel, slotCount] of Object.entries(cappedSlots)) {
        spellAbilities[`spell_slots_level_${slotLevel}`] = slotCount;
    }
    return spellAbilities;
}

// Book-sourced spellcasting abilities for the race-grant lane (#1032):
// the 5e disk rows carry NO structured spellcasting-ability face — the trait
// prose ("Charisma is your spellcasting ability…", public/data/races.json) is
// human copy, never parsed (Ruling 5.5(2)) — so this table is the SOLE carrier
// of the preserved per-race spellcasting-ability semantic, on the
// getResistances sole-carrier precedent (5e.js:98-108: a name check where the
// disk carries no face is a carrier, not a fallback). #1140 (S76 Shape A)
// extended its role from container-seeding to per-ROW stamping (see
// applyTraitSpellGrants) — same authored knowledge, one carrier, two consumers.
// The retired hardcode's values are unchanged (High Elf / Forest Gnome
// Intelligence); Dark Elf / Earth Genasi follow the Drow Magic / Merge With
// Stone book text. #1121 adds the RACE-LEVEL key 'Tiefling' (PHB Infernal
// Legacy: "Charisma is your spellcasting ability for these spells") —
// race-level traits resolve by race name, subrace traits by subrace name.
const RACE_SPELLCASTING_ABILITIES = {
    'Dark Elf': 'Charisma',
    'Earth Genasi': 'Constitution',
    'Forest Gnome': 'Intelligence',
    'High Elf': 'Intelligence',
    'Tiefling': 'Charisma',
};

// Resolve the book-true spellcasting ability encoded for a race/subrace key
// (race-level traits by race name, subrace traits by subrace name — the
// #1121 dual-key shape). A missing entry (a future grant-bearing race/subrace)
// is LOUD and BOTH the container and the granted rows land ability-less /
// unstamped — computeCastingAbilityStats then resolves the DC from proficiency
// alone (the honest no-ability path, buildFallbackSpellAbilities precedent).
// Never an invented ability (no-fallback law).
function resolveRaceSpellcastingAbility(abilityName, context) {
    const ability = RACE_SPELLCASTING_ABILITIES[abilityName];
    if (!ability) {
        console.error(`[spellCalc] no book-true spellcasting ability encoded for ${abilityName} (${context}) — container lands ability-less and granted rows land unstamped (DC resolves from proficiency alone)`);
    }
    return ability;
}

// Ensure a race-grant container exists, creating it with the race-book
// spellcasting ability when the character has no casting of their own.
function ensureRaceGrantContainer(spellAbilities, spellCastingAbility) {
    if (spellAbilities) return spellAbilities;
    return newSpellcastingContainer(spellCastingAbility);
}

// #1032 (F-993-A / ledger #36) — the DATA-DRIVEN grant lane: the structured
// faces on a trait's disk row (Ruling 5.5(2); the SAME reader the extraction +
// validation lanes consume — getPreSelectedSpells.js / spellValidation.js)
// drive grants for EVERY race trait carrying one, never race/subrace-name
// branches. Definite grants stamp always-prepared and bump the tracked
// known-counters, bucketed cantrip vs spell by the disk catalog level
// (subraceSpellGrants.js stores no spell level by design — the catalog is the
// single source); a catalog miss lands the row name-only, LOUD, uncounted (the
// buildFallbackSpellAbilities no-fallback idiom). The choice menu bumps
// cantrips_known by its disk `choose` count, and the race-book ability stamps
// ONLY the pick's attributed row (S244/#1277 — resolveRaceCantripPicks: the
// persisted raceCantripPicks record, or derived elimination; the pre-#1277
// shape stamped EVERY menu-name row unconditionally, dragging class-list
// cantrips, Magic Initiate rows and the subclass-bonus Light row onto the
// race ability — the menu face itself is never a stamped grant: no row is
// pushed; the pick lands via the wizard selection lane).
// min_character_level gates the ladder rows at the character level.
// One trait's structured face → the (possibly newly created) container.
// abilityName resolves the race-book spellcasting ability
// (RACE_SPELLCASTING_ABILITIES): the RACE name for race-level traits, the
// SUBRACE name for subrace racial_traits. #1140 (S76 Shape A): the resolved
// ability now plays BOTH roles — it seeds the container when the character has
// no casting of their own AND stamps each granted ROW below the container (the
// 2024 twin's CLA-212 per-spell carry), so the class-field override
// (computeCastingAbilityStats) can no longer drag race grants onto the class
// ability (a Tiefling Fighter's Hellish Rebuke saves against CHA — PHB p.42,
// not the Fighter's INT).
function applyTraitSpellGrants(spellAbilities, trait, context, abilityName, { playerStats, allSpells, attributedPicks }) {
    const { grants, choiceCount, choicePool } = readSubraceSpellGrants(trait, context);
    // Resolve once per trait — a trait with no grant face resolves nothing (the
    // reader's honest-absence silence stays correct for every non-granting trait).
    const raceBookAbility = (grants.length > 0 || choiceCount > 0)
        ? resolveRaceSpellcastingAbility(abilityName, context)
        : undefined;
    for (const grant of grants) {
        if (grant.minCharacterLevel !== null) {
            // The 2024 twin's precedent (spellCalc2024.js:214-217): a missing
            // character level refuses the gated row LOUD — never granting it
            // ungated would fabricate a wider grant than the disk states
            // (the reader's own no-fallback law).
            if (playerStats.level == null) {
                console.error(`[spellCalc] character level missing — skipping gated grant "${grant.name}" (never granting it ungated)`);
                continue;
            }
            if (playerStats.level < grant.minCharacterLevel) continue;
        }
        spellAbilities = ensureRaceGrantContainer(spellAbilities, raceBookAbility);
        stampAlwaysPrepared(spellAbilities, grant.name, raceBookAbility);
        const spellDetail = allSpells.find(spell => spell.name === grant.name);
        if (!spellDetail) {
            console.error(`[spellCalc] grant '${grant.name}' absent from catalog — row lands name-only, uncounted`);
            continue;
        }
        if (spellDetail.level === 0) {
            bumpCounterIfTracked(spellAbilities, 'cantrips_known', 1, abilityName);
        } else {
            bumpCounterIfTracked(spellAbilities, 'spells_known', 1, abilityName);
        }
    }
    if (choiceCount > 0) {
        spellAbilities = ensureRaceGrantContainer(spellAbilities, raceBookAbility);
        bumpCounterIfTracked(spellAbilities, 'cantrips_known', choiceCount, abilityName);
        // S123/#1277 (S244 — the choice-menu face of the #1140 stamp mechanism,
        // mirroring B1's landed shape): the menu face itself is never a stamped
        // grant — no row is pushed (the player picks). But the pick PERSISTS via
        // the wizard selection lane (playerStats.spells → the bag-built rows),
        // and the book scopes the race ability to it ("Intelligence is your
        // spellcasting ability for it" — High Elf Cantrip, races.json). Stamp
        // the pick's row with the race-book ability — the B1 stamp shape (the
        // twin's stampLegacyAbility, spellCalc2024.js:220-224: find-by-name,
        // stamp, never push; never a container-level overwrite). #1277 (S244
        // face a): the stamp rides the ATTRIBUTED pick's row ONLY —
        // resolveRaceCantripPicks resolved the pick's provenance (the persisted
        // raceCantripPicks record, or derived elimination on a row no other
        // lane could have granted). The pre-#1277 shape stamped EVERY menu-name
        // row unconditionally on source and pick — every High Elf Sorcerer's
        // class Fire Bolt (book CHA), the Magic Initiate rows (book ability per
        // the chosen class) and the Light-domain Cleric's subclass Light row
        // (book WIS) all carried the race INT stamp. A row the attribution does
        // not name keeps its own source's ability (or the container's).
        // No pick yet → no attributed row → nothing stamped (honest absence —
        // B1's "No choice yet → no stamp anywhere"); an unmapped race key leaves
        // raceBookAbility undefined (the resolver's loud refusal already fired)
        // and the row stays unstamped — never invented. Cast resolution reads
        // the stamp first (execution/index.js:1143 + helpers.js:158) and the
        // finalizeSpellList carry (:542) rides it across the catalog remap.
        if (raceBookAbility) {
            for (const spellName of choicePool) {
                if (!attributedPicks.has(spellName)) continue;
                const row = spellAbilities.spells.find(spell => spell.name === spellName);
                if (row) row.spellCastingAbility = raceBookAbility;
            }
        }
    }
    return spellAbilities;
}

// The SUBRACE leg: every subrace racial_traits row with a structured face.
function applySubraceSpellGrants(spellAbilities, playerStats, allSpells, attributedPicks) {
    const subrace = playerStats.race.subrace;
    if (!subrace || !Array.isArray(subrace.racial_traits)) return spellAbilities;
    const subraceName = subrace.name || 'unnamed subrace';
    for (const trait of subrace.racial_traits) {
        const context = `${playerStats.race.name || 'unknown race'} / ${subraceName} / ${trait?.name || 'unnamed trait'}`;
        spellAbilities = applyTraitSpellGrants(spellAbilities, trait, context, subraceName, { playerStats, allSpells, attributedPicks });
    }
    return spellAbilities;
}

// Race traits that grant spellcasting or always-prepared spells. Returns the
// (possibly newly created) spellAbilities container.
//
// #1121: race-LEVEL traits join the data-driven lane — the 5e Tiefling Infernal
// Legacy disk row now carries the structured spells face (Thaumaturgy /
// Hellish Rebuke @3 / Darkness @5, the book-true PHB ladder), so the
// race-name carrier it replaced is RETIRED (the gated.md data-authority item):
// race-level traits and subrace racial_traits both ride the same reader the
// extraction + validation lanes consume, for EVERY race, never name branches.
// A name-only race stub (no traits face) attributes nothing — the #1032
// mechanism-shift regression guard applies at the race level too.
//
// #1032 (F-993-A / ledger #36): every SUBRACE grant is now DATA-DRIVEN —
// applySubraceSpellGrants reads the structured faces through the same reader
// the extraction + validation lanes consume; the retired High Elf / Forest
// Gnome name branches produced byte-identical behavior from the disk faces.
function applyRaceSpellTraits(spellAbilities, playerStats, allSpells, attributedPicks) {
    const raceName = playerStats.race.name || 'unknown race';
    const raceTraits = Array.isArray(playerStats.race.traits) ? playerStats.race.traits : [];
    for (const trait of raceTraits) {
        const context = `${raceName} / ${trait?.name || 'unnamed trait'}`;
        spellAbilities = applyTraitSpellGrants(spellAbilities, trait, context, raceName, { playerStats, allSpells, attributedPicks });
    }
    return applySubraceSpellGrants(spellAbilities, playerStats, allSpells, attributedPicks);
}

// Compute modifier/to-hit/save DC from the current spellCastingAbility. Returns the
// resolved ability row (may be undefined — later class rules dereference it).
function computeCastingAbilityStats(spellAbilities, playerStats) {
    if (playerStats.class.spell_casting_ability) {
        spellAbilities.spellCastingAbility = playerStats.class.spell_casting_ability;
    }
    const spellAbility = playerStats.abilities.find(ability => ability.name === spellAbilities.spellCastingAbility);
    if (!spellAbility) {
        spellAbilities.modifier = 0;
        spellAbilities.toHit = playerStats.proficiency;
        spellAbilities.saveDc = 8 + playerStats.proficiency;
    } else {
        spellAbilities.modifier = spellAbility.bonus;
        spellAbilities.toHit = spellAbility.bonus + playerStats.proficiency;
        spellAbilities.saveDc = 8 + spellAbility.bonus + playerStats.proficiency;
    }
    return spellAbility;
}

// subclass specific adjustments
function applySubclassAdjustments(spellAbilities, playerStats) {
    if (!playerStats.class.subclass) return;
    switch (playerStats.class.subclass.name) {
        case 'Arcane Trickster':
            spellAbilities.schoolLimits = ['enchantment', 'illusion'];
            break;
        case 'Eldritch Knight':
            spellAbilities.schoolLimits = ['abjuration', 'evocation'];
            break;
        case 'Land':
            spellAbilities.cantrips_known += 1; // Bonus Cantrip
            break;
    }
}

// Druid/Paladin know every spell on their class list up to their casting level.
function addAllClassListSpells(spellAbilities, playerStats, allSpells) {
    spellAbilities.spells_known = null; // All spells known
    const spellMaxLevel = getSpellMaxLevel(spellAbilities);
    allSpells.forEach(spell => {
        if (spell.level != 0 && spell.level <= spellMaxLevel && spell.classes.includes(playerStats.class.name) && !spellAbilities.spells.find((s) => s.name === spell.name)) {
            spellAbilities.spells.push({
                name: spell.name,
                prepared: ''
            });
        }
    });
}

// Add any subclass spells to known spells and set them to always prepared
function addSubclassAlwaysPreparedSpells(spellAbilities, playerStats) {
    playerStats.class.subclass.spells.forEach((subclassSpell) => {
        const knownSpell = spellAbilities.spells.find((knownSpell) => knownSpell.name === subclassSpell.spell.name);
        if (knownSpell) {
            knownSpell.prepared = 'Always';
        } else {
            const meetsLevel = (playerStats.level >= subclassSpell.prerequisites[0].index.split('-')[1]);
            const meetsCircle = (playerStats.class.subclass.name != 'Land' || subclassSpell.prerequisites[1].name.endsWith(playerStats.class.subclass.circle));
            if (meetsLevel && meetsCircle) {
                if (spellAbilities.spells_known) spellAbilities.spells_known += 1;
                spellAbilities.spells.push({
                    name: subclassSpell.spell.name,
                    prepared: 'Always'
                });
            }
        }
    });
}

// Add always prepared spells from features (e.g., Beguiling Magic)
function addPassiveAlwaysPreparedSpells(spellAbilities, playerStats) {
    playerStats.automation.passives.forEach(passive => {
        if (passive.type !== 'passive_rule' || passive.effect !== 'always_prepared_spells' || !passive.spells) return;
        const majorFeatures = playerStats.class?.major?.features || [];
        const majorFeatureNames = majorFeatures.map(f => f.name);
        if (!majorFeatureNames.includes(passive.name)) return;
        passive.spells.forEach(spellName => {
            const knownSpell = spellAbilities.spells.find(s => s.name === spellName);
            if (knownSpell) {
                knownSpell.prepared = 'Always';
            } else {
                if (spellAbilities.spells_known) spellAbilities.spells_known += 1;
                spellAbilities.spells.push({
                    name: spellName,
                    prepared: 'Always'
                });
            }
        });
    });
}

// Add Mystic Arcanum spells (Warlock class.arcanums)
function addArcanumSpells(spellAbilities, playerStats, allSpells) {
    playerStats.class.arcanums.forEach(spellName => {
        const spellDetail = allSpells.find(s => s.name === spellName);
        const existing = spellAbilities.spells.find(s => s.name === spellName);
        if (existing) {
            existing.prepared = 'Always';
        } else if (spellDetail) {
            if (spellAbilities.spells_known) spellAbilities.spells_known += 1;
            spellAbilities.spells.push({
                ...spellDetail,
                prepared: 'Always'
            });
        }
    });
}

// Signature Spells (2014 Wizard lv20 capstone — the 'Signature Spell' row in
// public/data/classes.json, automation type 'signature_spells'): reads the runtime
// chooser's pair ('SignatureSpells_selection' — signatureSpellsHandler.js writes it)
// and stamps them always prepared. Mirror of the 2024 lane's
// spellCalc2024.js:739 addRuntimeSelectionSpells read — same store key, same
// array-guard, same per-name grant. The grant primitive is this lane's own
// stampAlwaysPrepared: the 2024 addAlwaysPrepared is push-if-absent because 2024
// wizard bag rows default to 'Prepared' (spellCalc2024.js:925-928), while 5e wizard
// bag rows default to '' (:105) — so the book's "You always have these spells
// prepared, they don't count against the number of spells you have prepared"
// (2014 PHB p.115 / SRD 5.1) requires STAMPING the existing row 'Always'
// (CharSheet.jsx counts only 'Prepared' rows against maxPreparedSpells;
// CharSpells.jsx:124 treats 'Always' as castable). The free-cast + upcast faces
// are the shared spellPreparationService lane (masteryOrSavantFreeCast — level 3
// + once-per-rest latch; higher levels fall through to normal slot payment). The
// read is ungated, mirroring :739 — the direct store-write face is architectural
// (#1217 §6.2 follow-on).
function addSignatureSpellSelections(spellAbilities, playerStats) {
    const selection = getRuntimeValue(playerStats.name, 'SignatureSpells_selection');
    if (!selection) return;
    const chosen = Array.isArray(selection) ? selection : [];
    for (const spellName of chosen) {
        stampAlwaysPrepared(spellAbilities, spellName);
    }
}

// Class prepared-spell limit rule; default classes have all spells prepared.
function applyClassPreparedRule(spellAbilities, playerStats, spellAbility) {
    switch (playerStats.class.name) {
        case 'Cleric':
        case 'Druid':
        case 'Wizard':
            spellAbilities.maxPreparedSpells = spellAbility.bonus + playerStats.level;
            break;
        case 'Paladin':
            spellAbilities.maxPreparedSpells = spellAbility.bonus + Math.floor(playerStats.level / 2);
            break;
        default:
            // Classes with all spells prepared = Bard, Eldritch Knight Fighter, Ranger, Arcane Trickster Rogue, Sorcerer, Warlock
            spellAbilities.spells.forEach((spell) => {
                spell.prepared = 'Always';
            });
    }
}

// Spell Thief: remove spells blocked by other casters from runtime state.
function removeBlockedThiefSpells(spellAbilities, playerStats) {
    const casterBlockList = getRuntimeValue(playerStats.name, '_spellThiefCasterBlock');
    if (!casterBlockList) return;
    const entries = JSON.parse(casterBlockList);
    if (!Array.isArray(entries) || entries.length === 0) return;
    const blockedSpellNames = new Set(entries.map(e => e.spellName).filter(Boolean));
    spellAbilities.spells = spellAbilities.spells.filter(spell => !blockedSpellNames.has(spell.name));
}

// Spell Thief: add stolen spells from runtime state.
function addStolenThiefSpells(spellAbilities, playerStats) {
    const stolenList = getRuntimeValue(playerStats.name, '_spellThiefStolenList');
    if (!stolenList) return;
    const entries = JSON.parse(stolenList);
    if (!Array.isArray(entries)) return;
    for (const entry of entries) {
        const spellName = entry?.spellName;
        if (!spellName || spellAbilities.spells.find(s => s.name === spellName)) continue;
        if (spellAbilities.spells_known) spellAbilities.spells_known += 1;
        spellAbilities.spells.push({ name: spellName, prepared: 'Always' });
    }
}

// Spell Thief: remove spells stolen by other characters, then add stolen spells from
// runtime state.
function applySpellThiefLists(spellAbilities, playerStats) {
    removeBlockedThiefSpells(spellAbilities, playerStats);
    addStolenThiefSpells(spellAbilities, playerStats);
}

// Expand spell rows to full spell details and sort by level then name.
function finalizeSpellList(spellAbilities, allSpells) {
    if (spellAbilities.spells.length === 0) return;
    spellAbilities.spells = spellAbilities.spells.map(spell => {
        let spellDetail = allSpells.find((spellDetail) => spellDetail.name === spell.name);
        if (spellDetail) {
            const copy = cloneDeep(spellDetail);
            copy.prepared = spellDetail.level === 0 ? 'Always' : spell.prepared;
            // #1140 (S76 Shape A — the twin's remapSpellRow carry,
            // spellCalc2024.js:780-782): the per-spell casting-ability stamp
            // (race-book / feat-list book ability) rides the row across the
            // catalog remap so cast resolution honours the grant source below
            // the container's class-ability override.
            if (spell.spellCastingAbility) {
                copy.spellCastingAbility = spell.spellCastingAbility;
            }
            return copy;
        }
        return cloneDeep(spell);
    });
    // Sort by level (ascending) and then by name
    spellAbilities.spells.sort((a, b) => {
        if (a.level !== b.level) {
            return a.level - b.level;
        } else {
            return a.name.localeCompare(b.name);
        }
    });
}

// Context-dependent spell list additions: full Druid/Paladin class lists,
// subclass always-prepared spells, passive always-prepared spells, arcanums.
function addContextualSpellLists(spellAbilities, playerStats, allSpells) {
    if (playerStats.class.name === 'Druid' || playerStats.class.name === 'Paladin') {
        addAllClassListSpells(spellAbilities, playerStats, allSpells);
    }
    if (playerStats.level > 2 && playerStats.class.subclass && playerStats.class.subclass.spells) {
        addSubclassAlwaysPreparedSpells(spellAbilities, playerStats);
    }
    if (playerStats.automation?.passives) {
        addPassiveAlwaysPreparedSpells(spellAbilities, playerStats);
    }
    if (playerStats.class?.arcanums && Array.isArray(playerStats.class.arcanums) && allSpells) {
        addArcanumSpells(spellAbilities, playerStats, allSpells);
    }
}

export function getSpellAbilities(allSpells, playerStats) {
    // Dependencies: Abilities, Class
    let spellAbilities = null;
    // #1277 (S244 — pick provenance): resolve the race-cantrip pick ONCE, before
    // both consumers — the fallback lane (which must yield the materialised
    // pick row's count to the race lane's bump — face b) and the race lane
    // (which stamps the attributed row ONLY — face a). Single computation,
    // single source, no divergence between the two lanes.
    const attributedPicks = resolveRaceCantripPicks(playerStats, allSpells);
    const spellcasting = resolveClassSpellcasting(playerStats);
    if (spellcasting) {
        spellAbilities = { ...spellcasting };
    }
    if (spellAbilities) {
        applyClassSpellListAndSubclassBonus(spellAbilities, playerStats);
    }

    // Fallback: if no spellcasting from class/subclass but character has spells from feats/races/etc
    if (!spellAbilities && playerStats.spells && playerStats.spells.length > 0) {
        spellAbilities = buildFallbackSpellAbilities(playerStats, allSpells, attributedPicks);
    }

    spellAbilities = applyRaceSpellTraits(spellAbilities, playerStats, allSpells, attributedPicks);

    if (spellAbilities) {
        const spellAbility = computeCastingAbilityStats(spellAbilities, playerStats);
        applySubclassAdjustments(spellAbilities, playerStats);
        addContextualSpellLists(spellAbilities, playerStats, allSpells);
        addSignatureSpellSelections(spellAbilities, playerStats);
        applyClassPreparedRule(spellAbilities, playerStats, spellAbility);
        applySpellThiefLists(spellAbilities, playerStats);
        finalizeSpellList(spellAbilities, allSpells);
    }
    return spellAbilities;
}
