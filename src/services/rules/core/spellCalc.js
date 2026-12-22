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
function stampAlwaysPrepared(spellAbilities, spellName) {
    const existing = spellAbilities.spells.find(spell => spell.name === spellName);
    if (existing) {
        existing.prepared = 'Always';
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
    const classLevel = playerStats.class?.class_levels?.[playerStats.level - 1];
    let spellcasting = classLevel?.spellcasting;
    if (!spellcasting) {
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

// Fallback: if no spellcasting from class/subclass but character has spells from feats/races/etc
// (e.g. Magic Initiate / racial caster rows on the sheet carrier). #1348 flip of the honest
// #1263 drop-pin: the feat/race caster rows LAND in the container exactly like the class
// path (:92) and the 2024 twin's post-container rebuild (spellCalc2024.js:853-857) — names
// come from playerStats.spells (persisted by the feat/race selection modals, fix#120 loader
// idioms) and finalizeSpellList (:330) expands them by name against the disk catalog.
// Nothing invented (fix#209). Known-counters count only catalog-resolved rows; a catalog-less
// name lands name-only, LOUD, uncounted (no-fallback law, #1268 loud-skip precedent).
function buildFallbackSpellAbilities(playerStats, allSpells) {
    let highestSpellLevel = 0;
    let cantripsKnown = 0;
    let spellsKnown = 0;
    const spells = playerStats.spells.map(spellName => {
        const spellDetail = allSpells.find(s => s.name === spellName);
        if (!spellDetail) {
            console.error(`[spellCalc] fallback spell '${spellName}' absent from catalog — row lands name-only, uncounted`);
        } else {
            if (spellDetail.level === 0) {
                cantripsKnown += 1;
            } else {
                spellsKnown += 1;
            }
            if (spellDetail.level > highestSpellLevel) {
                highestSpellLevel = spellDetail.level;
            }
        }
        return { name: spellName, prepared: '' };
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

// Book-sourced spellcasting abilities for the race-grant container (#1032):
// the 5e disk rows carry NO structured spellcasting-ability face — the trait
// prose ("Charisma is your spellcasting ability…", public/data/races.json) is
// human copy, never parsed (Ruling 5.5(2)) — so this table is the SOLE carrier
// of the preserved per-race container-ability semantic, on the getResistances
// sole-carrier precedent (5e.js:98-108: a name check where the disk carries no
// face is a carrier, not a fallback). The retired hardcode's values are
// unchanged (High Elf / Forest Gnome Intelligence); Dark Elf / Earth Genasi
// follow the Drow Magic / Merge With Stone book text. #1121 adds the RACE-LEVEL
// key 'Tiefling' (PHB Infernal Legacy: "Charisma is your spellcasting ability
// for these spells") — race-level traits resolve their container ability by
// race name, subrace traits by subrace name.
const RACE_SPELLCASTING_ABILITIES = {
    'Dark Elf': 'Charisma',
    'Earth Genasi': 'Constitution',
    'Forest Gnome': 'Intelligence',
    'High Elf': 'Intelligence',
    'Tiefling': 'Charisma',
};

// Resolve the subrace's book-true container ability; a missing entry (a future
// grant-bearing subrace) is LOUD and the container lands ability-less —
// computeCastingAbilityStats then resolves the DC from proficiency alone (the
// honest no-ability path, buildFallbackSpellAbilities precedent).
function resolveSubraceSpellcastingAbility(subraceName, context) {
    const ability = RACE_SPELLCASTING_ABILITIES[subraceName];
    if (!ability) {
        console.error(`[spellCalc] no book-true spellcasting ability encoded for ${context} — container lands ability-less (DC resolves from proficiency alone)`);
    }
    return ability;
}

// Ensure a race-grant container exists, creating it with the subrace's
// book-true spellcasting ability when the character has no casting of their own.
function ensureRaceGrantContainer(spellAbilities, subraceName, context) {
    if (spellAbilities) return spellAbilities;
    return newSpellcastingContainer(resolveSubraceSpellcastingAbility(subraceName, context));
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
// cantrips_known by its disk `choose` count — never a stamped row (the player
// picks; the pick lands via the wizard selection lane). min_character_level
// gates the ladder rows at the character level.
// One trait's structured face → the (possibly newly created) container.
// abilityName resolves the race-grant container's book-true spellcasting
// ability (RACE_SPELLCASTING_ABILITIES) when the character has no casting of
// their own: the RACE name for race-level traits, the SUBRACE name for subrace
// racial_traits.
function applyTraitSpellGrants(spellAbilities, trait, context, abilityName, { playerStats, allSpells }) {
    const { grants, choiceCount } = readSubraceSpellGrants(trait, context);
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
        spellAbilities = ensureRaceGrantContainer(spellAbilities, abilityName, context);
        stampAlwaysPrepared(spellAbilities, grant.name);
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
        spellAbilities = ensureRaceGrantContainer(spellAbilities, abilityName, context);
        bumpCounterIfTracked(spellAbilities, 'cantrips_known', choiceCount, abilityName);
    }
    return spellAbilities;
}

// The SUBRACE leg: every subrace racial_traits row with a structured face.
function applySubraceSpellGrants(spellAbilities, playerStats, allSpells) {
    const subrace = playerStats.race.subrace;
    if (!subrace || !Array.isArray(subrace.racial_traits)) return spellAbilities;
    const subraceName = subrace.name || 'unnamed subrace';
    for (const trait of subrace.racial_traits) {
        const context = `${playerStats.race.name || 'unknown race'} / ${subraceName} / ${trait?.name || 'unnamed trait'}`;
        spellAbilities = applyTraitSpellGrants(spellAbilities, trait, context, subraceName, { playerStats, allSpells });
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
function applyRaceSpellTraits(spellAbilities, playerStats, allSpells) {
    const raceName = playerStats.race.name || 'unknown race';
    const raceTraits = Array.isArray(playerStats.race.traits) ? playerStats.race.traits : [];
    for (const trait of raceTraits) {
        const context = `${raceName} / ${trait?.name || 'unnamed trait'}`;
        spellAbilities = applyTraitSpellGrants(spellAbilities, trait, context, raceName, { playerStats, allSpells });
    }
    return applySubraceSpellGrants(spellAbilities, playerStats, allSpells);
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
    const spellcasting = resolveClassSpellcasting(playerStats);
    if (spellcasting) {
        spellAbilities = { ...spellcasting };
    }
    if (spellAbilities) {
        applyClassSpellListAndSubclassBonus(spellAbilities, playerStats);
    }

    // Fallback: if no spellcasting from class/subclass but character has spells from feats/races/etc
    if (!spellAbilities && playerStats.spells && playerStats.spells.length > 0) {
        spellAbilities = buildFallbackSpellAbilities(playerStats, allSpells);
    }

    spellAbilities = applyRaceSpellTraits(spellAbilities, playerStats, allSpells);

    if (spellAbilities) {
        const spellAbility = computeCastingAbilityStats(spellAbilities, playerStats);
        applySubclassAdjustments(spellAbilities, playerStats);
        addContextualSpellLists(spellAbilities, playerStats, allSpells);
        applyClassPreparedRule(spellAbilities, playerStats, spellAbility);
        applySpellThiefLists(spellAbilities, playerStats);
        finalizeSpellList(spellAbilities, allSpells);
    }
    return spellAbilities;
}
