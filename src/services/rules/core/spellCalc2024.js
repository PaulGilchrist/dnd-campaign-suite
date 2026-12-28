import { cloneDeep } from 'lodash';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import utils from '../../ui/utils.js';
import { resolveFiendishLegacy } from '../../automation/handlers/class-other/fiendishLegacyHandler.js';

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

const SLOTLESS_CONTAINER = () => ({
    cantrips_known: 0,
    spells: [],
    spells_known: 0,
});

function addAlwaysPrepared(spellAbilities, spellName) {
    if (!spellAbilities.spells.find(s => s.name === spellName)) {
        spellAbilities.spells.push({ name: spellName, prepared: 'Always' });
    }
}

// #1268: the known-counters (cantrips_known / spells_known) are bumped ONLY when the
// host container actually carries them. Bumping an absent key seeded a NaN (undefined + n),
// masked in the sheet by CharSpells.jsx:79 (prepared_spells || spells_known). Absent-key
// hosts skip LOUD per the no-fallback law — never a silent 0. The always-prepared spell
// rows are the canonical record on untracked hosts. Tracked hosts (#1262 slotless
// containers seeded by SLOTLESS_CONTAINER; Barbarian/Monk disk tables carrying
// spells_known:0) accumulate byte-intact.
function bumpCounterIfTracked(spellAbilities, key, count, lineageName) {
    if (key in spellAbilities) {
        spellAbilities[key] += count;
        return;
    }
    if (count > 0) {
        console.error(`[spellCalc2024] lineage counter '${key}' absent on host — skipping ${count} ${lineageName} grant(s); always-prepared rows are the canonical record`);
    }
}

// Player-chosen spell selections persisted to runtime state (class-feature Savants,
// Signature Spells) — always prepared unless already known.
function addRuntimeSelectionSpells(spellAbilities, playerName, runtimeKey, campaignName) {
    const selection = getRuntimeValue(playerName, runtimeKey, campaignName);
    if (!selection) return;
    const chosen = Array.isArray(selection) ? selection : [];
    for (const spellName of chosen) {
        addAlwaysPrepared(spellAbilities, spellName);
    }
}

// Free-cast spell rows granted by a passive, driven by a named spell list field
// (Phantasmal Creatures use alwaysPreparedSpells; Shadow Arts use freeCastSpells).
function addPassiveGrantedSpells(spellAbilities, playerStats, passiveType, spellsField) {
    const passive = playerStats.automation?.passives?.find(p => p.type === passiveType);
    const granted = passive?.[spellsField] || [];
    for (const spellName of granted) {
        addAlwaysPrepared(spellAbilities, spellName);
    }
}

// Compute modifier/to-hit/save DC from the current spellCastingAbility. Used for the
// initial calculation and again after lineage/feat overrides re-stamp the ability.
function computeCastingAbilityStats(spellAbilities, playerStats) {
    const abilityName = spellAbilities.spellCastingAbility?.length <= 3 ? utils.getAbilityLongName(spellAbilities.spellCastingAbility) : spellAbilities.spellCastingAbility;
    const spellAbility = playerStats.abilities.find(ability => ability.name === abilityName);
    if (!spellAbility) {
        spellAbilities.modifier = 0;
        spellAbilities.toHit = playerStats.proficiency;
        spellAbilities.saveDc = 8 + playerStats.proficiency;
    } else {
        spellAbilities.modifier = spellAbility.bonus;
        spellAbilities.toHit = spellAbility.bonus + playerStats.proficiency;
        spellAbilities.saveDc = 8 + spellAbility.bonus + playerStats.proficiency;
    }
}

// Fallback: if no spellcasting from class/major but character has spells from feats/races/etc
function buildFallbackSpellAbilities(playerStats, allSpells) {
    const highestSpellLevel = Math.max(...playerStats.spells.map(spellName => {
        const spellDetail = allSpells.find(s => s.name === spellName);
        return spellDetail ? spellDetail.level : 0;
    }));

    const spellAbilities = SLOTLESS_CONTAINER();

    const baseSlots = HALF_CASTER_SLOTS[playerStats.level] || {};
    for (const [level, count] of Object.entries(baseSlots)) {
        if (parseInt(level) <= highestSpellLevel) {
            spellAbilities[`spell_slots_level_${level}`] = count;
        }
    }

    return spellAbilities;
}

// Add subclass (major) spells as always prepared (2024 format: {name, level})
function addMajorSubclassSpells(spellAbilities, playerStats) {
    const majorName = playerStats.class.major?.name;
    const isCircleOfLand = majorName === 'Circle of the Land';
    const chosenLandType = isCircleOfLand
        ? (getRuntimeValue(playerStats.name, '_circleOfTheLandType') || '').toLowerCase()
        : null;

    playerStats.class.major.spells.forEach((subclassSpell) => {
        const spellName = subclassSpell.name || (subclassSpell.spell && subclassSpell.spell.name);
        if (!spellName) return;
        if (subclassSpell.level == null) {
            console.error('[spellCalc2024] getSpellAbilities: subclassSpell.level is missing for spell:', spellName)
            throw new Error('subclassSpell.level is required for subclass spells')
        }
        const spellLevel = subclassSpell.level

        if (isCircleOfLand) {
            if (chosenLandType && subclassSpell.landType !== chosenLandType) return;
            if (!chosenLandType) return;
        }

        if (playerStats.level >= spellLevel) {
            const knownSpell = spellAbilities.spells.find((s) => s.name === spellName);
            if (knownSpell) {
                knownSpell.prepared = 'Always';
            } else {
                const spellEntry = {
                    name: spellName,
                    prepared: 'Always'
                };
                // CLA-050: Circle of the Land land spells are cast at their fixed
                // classes.json level (arid Fire Bolt is a level 3 cast, not a cantrip).
                // Stamp the fixed level so it survives the spells-DB detail remap.
                if (isCircleOfLand) {
                    spellEntry._circleOfTheLandFixedLevel = spellLevel;
                }
                spellAbilities.spells.push(spellEntry);
            }
        }
    });
}

// cantrip_spellcasting_ability: stamp (or introduce) a cantrip row with its own ability.
function applyCantripAbilityOverride(spellAbilities, feature) {
    const cantripEntry = spellAbilities.spells.find(s => s.name === feature.cantripName);
    if (cantripEntry) {
        if (feature.spellcastingAbility) {
            cantripEntry.spellCastingAbility = feature.spellcastingAbility;
        }
    } else if (feature.cantripName) {
        spellAbilities.spells.push({
            name: feature.cantripName,
            prepared: 'Always',
            ...(feature.spellcastingAbility ? { spellCastingAbility: feature.spellcastingAbility } : {})
        });
    }
}

// S305 FACE 1: read a lineage option's `cantrips` ARRAY face — ONE canonical
// shape (the 2024 PHB Rock Gnome grants TWO cantrips: "You know the Mending
// and Prestidigitation cantrips"). The retired singular `cantrip` key is gone
// (no-legacy law — no dual read). Absence is honest (empty list — no cantrip
// grant); a present-but-malformed face is LOUD and grants nothing (no-fallback
// law — never grant half of a corrupt face).
function readLineageCantrips(lineageData, playerName) {
    const cantripNames = lineageData.cantrips;
    if (cantripNames === undefined) return [];
    if (!Array.isArray(cantripNames) || !cantripNames.every(n => typeof n === 'string' && n.trim())) {
        console.error(`[spellCalc2024] applyLineageFeatureSpells: malformed cantrips on lineage option "${lineageData.name}" for ${playerName}: ${JSON.stringify(cantripNames)} — expected an array of spell names; granting no cantrips`);
        return [];
    }
    return cantripNames;
}

// High Elf wizardCantripSwap (2024 PHB: "You know the prestidigitation cantrip.
// Whenever you finish a Long Rest, you can replace that cantrip with a different
// cantrip from the Wizard spell list"): resolve the grant face for the swappable
// slot. The runtime seed (_elfishLineageWizardCantrip — confirmElfisLineage seeds
// it from disk, the validated changeElfisLineageCantrip lane swaps it) REPLACES
// the disk option's single known cantrip; unstamped → the disk baseline stands
// (the book's default cantrip). Same runtime-read idiom as the fiendish legacy
// choice in applyLineageFeatureSpells: getRuntimeValue keyed on the feature
// type, honestly absent when no choice has been made. A corrupt seed is LOUD
// and keeps the disk baseline — never a fabricated value. Non-elfish features
// and options without the flag pass the baseline face through untouched.
function resolveWizardCantripSwapFace(feature, lineageData, playerStats, playerSummary, baselineCantrips) {
    if (feature.type !== 'elfish_lineage' || !lineageData.wizardCantripSwap) return baselineCantrips;
    const seed = getRuntimeValue(playerStats?.name, '_elfishLineageWizardCantrip', playerSummary?.campaignName);
    if (typeof seed === 'string' && seed.trim()) return [seed];
    if (seed != null) {
        console.error(`[spellCalc2024] applyLineageFeatureSpells: corrupt wizard-cantrip swap seed for ${playerStats?.name}: ${JSON.stringify(seed)} — granting the disk baseline cantrip instead`);
    }
    return baselineCantrips;
}

// Fiendish Legacy is TIEFLING-ONLY (2024 PHB): the fiendish_legacy feature
// resolves ONLY through the gated resolver (fiendishLegacyHandler.resolveFiendishLegacy
// — the ONE gate + resolution channel: subrace authoritative per ruling 5.5(1),
// the sheet-chooser runtime selection refines a subrace-less Tiefling per the
// CLA-118/CLA-139 shape). A non-Tiefling resolves null — Fiendish Legacy never
// grants to another race, and the chooser key is never read for one. The other
// lineages (elfish/gnomish) resolve by exact subrace name.
function resolveLineageName(feature, playerSummary) {
    if (feature.type === 'fiendish_legacy') {
        return resolveFiendishLegacy(playerSummary, playerSummary?.campaignName) || null;
    }
    const subraceName = playerSummary?.race?.subrace?.name;
    if (!subraceName) return null;
    return subraceName;
}

// elfish_lineage / gnomish_lineage / fiendish_legacy: add the lineage's cantrip and
// level-spell grants and track them on the known counters.
// CLA-118: the ladder spells (levelNSpell keys, races.json:386+) unlock at the
// character level encoded in the key — never grant them below that gate.
function applyLineageFeatureSpells(spellAbilities, feature, playerStats, playerSummary) {
    const lineageName = resolveLineageName(feature, playerSummary);
    if (!lineageName) return;
    const lineageData = feature.options?.find(o => o.name === lineageName);
    if (!lineageData) return;

    // Set spellcasting ability from lineage if specified
    if (lineageData.spellcastingAbility) {
        spellAbilities.spellCastingAbility = lineageData.spellcastingAbility;
    }
    // B1 — 2024 PHB Fiendish Legacy: "Intelligence, Wisdom, or Charisma is your
    // spellcasting ability for the spells you cast with this trait (choose the
    // ability when you select the legacy)." The chosen ability is runtime state
    // (_fiendishLegacyAbility — written by the sheet-chooser modal lane
    // (confirmFiendishLegacy) and the wizard's ability-choice step
    // (stampFiendishLegacyAbilityRuntime)); the disk options carry NO per-legacy
    // constant (the book makes it the PLAYER's choice — the disk correctly
    // authors none). Stamp it PER-SPELL (CLA-212 carry pattern — remapSpellRow
    // carries the stamp across the detail remap, and cast resolution reads it
    // ahead of the container default at spellCastService/execution/index.js:1143
    // + helpers.js:158) on the legacy's grants AND on the host's Otherworldly
    // Presence cantrip — the book: "the spell uses the same spellcasting ability
    // you use for your Fiendish Legacy trait." NEVER a container-level overwrite:
    // the container ability belongs to the class (a Tiefling Cleric's Wisdom
    // must survive for the class's own spells — the book scopes the choice to
    // "the spells you cast with this trait"). No choice yet → no stamp anywhere
    // (honestly absent — never fabricate Charisma).
    const chosenAbility = feature.type === 'fiendish_legacy'
        ? getRuntimeValue(playerStats?.name, '_fiendishLegacyAbility', playerSummary?.campaignName)
        : null;
    const stampLegacyAbility = (spellName) => {
        if (!chosenAbility) return;
        const row = spellAbilities.spells.find(s => s.name === spellName);
        if (row) row.spellCastingAbility = chosenAbility;
    };
    // Track cantrips and level spells for counters
    let cantripCount = 0;
    let levelSpellCount = 0;

    // S305 FACE 1: the cantrip grant face is the `cantrips` ARRAY — one
    // canonical shape (reader above; validate-first). The wizardCantripSwap
    // face resolver refines it for the High Elf swap slot (helper above).
    const cantripNames = resolveWizardCantripSwapFace(
        feature, lineageData, playerStats, playerSummary,
        readLineageCantrips(lineageData, playerStats?.name)
    );
    for (const cantripName of cantripNames) {
        cantripCount++;
        addAlwaysPrepared(spellAbilities, cantripName);
        stampLegacyAbility(cantripName);
    }
    // Add level-gated ladder spells (level3Spell at lv3, level5Spell at lv5)
    Object.entries(lineageData).forEach(([key, spellName]) => {
        const gate = key.match(/^level(\d+)Spell$/);
        if (!gate || !spellName) return;
        if (playerStats.level == null) {
            console.error('[spellCalc2024] applyLineageFeatureSpells: character level missing, skipping ladder spell', spellName);
            return;
        }
        if (playerStats.level < Number(gate[1])) return;
        levelSpellCount++;
        addAlwaysPrepared(spellAbilities, spellName);
        // S293: the book-stated free-cast usage limit on this grant (the disk
        // option's sibling `levelNSpellFreeCast` key) — stamp the slotless-container
        // exemption marker so the row survives the slot-level filter (keepSpellRow)
        // on a host whose slot table tops out BELOW the grant's level (the
        // FT-035/CLA-356 class law — a slot-limited container keeps the row and
        // casts it free while the latch holds). Enforcement + the per-spell latch
        // live in spellPreparationService's race-grant channel; this marker is
        // filter-only (the cast seam resolves the spec off the disk option, never
        // off the marker).
        if (lineageData[`${key}FreeCast`]) {
            const row = spellAbilities.spells.find(s => s.name === spellName);
            if (row) row._raceFreeCastGrant = true;
        }
        stampLegacyAbility(spellName);
    });

    // Otherworldly Presence follow-legacy stamp (helper below — fiendish-only).
    if (feature.type === 'fiendish_legacy' && chosenAbility) {
        stampOtherworldlyPresenceAbility(playerStats, chosenAbility, stampLegacyAbility);
    }

    // #1268: tracked-counter bump only — absent keys skip loud (see bumpCounterIfTracked).
    bumpCounterIfTracked(spellAbilities, 'cantrips_known', cantripCount, lineageName);
    bumpCounterIfTracked(spellAbilities, 'spells_known', levelSpellCount, lineageName);
}

// Otherworldly Presence follow-legacy stamp: the host's
// cantrip_spellcasting_ability cantrip row (the info row carries cantripName;
// the disk face authors NO fixed ability for the derived face — the retired
// 'Charisma' hardcode contradicted the book's derivation rule, and the
// Light Bearer's fixed face keeps its own disk ability untouched). The row
// is created by applyCantripAbilityOverride in the PASSIVES bucket, which
// runs BEFORE the specialActions grant (applyAutomationSpellGrants bucket
// order) — stamp-if-exists; a host without the passive has no row to stamp.
function stampOtherworldlyPresenceAbility(playerStats, chosenAbility, stampLegacyAbility) {
    const otherworldlyPresence = (playerStats.automation?.passives || [])
        .find(p => p.type === 'cantrip_spellcasting_ability');
    if (otherworldlyPresence?.cantripName) {
        stampLegacyAbility(otherworldlyPresence.cantripName);
    }
}

// passive_rule + always_prepared_spells: gated on the feature existing in the major's
// features or in level-gated base class features.
function applyAlwaysPreparedGrantSpells(spellAbilities, feature, playerStats) {
    const majorFeatures = playerStats.class?.major?.features || playerStats.class?.subclass?.features || [];
    const majorFeatureNames = majorFeatures.map(f => f.name);
    // CLA-392: base-class always_prepared grants (e.g. Bard lv20 Words of
    // Creation) live in class_levels[].features, never in class.major —
    // include level-gated base feature names so they auto-prepare too.
    const baseFeatureNames = (playerStats.class?.class_levels || [])
        .filter(cl => cl && cl.level <= playerStats.level)
        .flatMap(cl => (cl.features || []).map(f => f.name));
    if (!(majorFeatureNames.includes(feature.name) || baseFeatureNames.includes(feature.name))) return;

    feature.spells.forEach(spellName => {
        const knownSpell = spellAbilities.spells.find(s => s.name === spellName);
        if (!knownSpell) {
            const spellEntry = { name: spellName, prepared: 'Always' };
            // CLA-356: Telekinetic Master's always-prepared Telekinesis is a
            // slotless free cast — stamp the free-cast marker + Intelligence ability
            // so it survives the slot-level filter below on a slotless Fighter.
            if (feature.name === 'Telekinetic Master') {
                spellEntry._telekineticMasterFreeCast = true;
                spellEntry.spellCastingAbility = 'Intelligence';
            }
            spellAbilities.spells.push(spellEntry);
        } else if (feature.name === 'Telekinetic Master') {
            knownSpell._telekineticMasterFreeCast = true;
            knownSpell.spellCastingAbility = knownSpell.spellCastingAbility || 'Intelligence';
        }
    });
}

// free_spell / fey_reinforcements grants: add the granted spell rows (skip duplicates).
// CLA-356: Telekinetic Master (Psi Warrior lv18) — Telekinesis is a slotless free cast.
// The Fighter slotless fallback container only carries lv1 slots (Magic Missile), so the
// lv5 row would be silently dropped by the slot-level filter below. Stamp the free-cast
// marker + Intelligence casting ability (CLA-308 Shadow Arts carry pattern) so it survives
// and casts without a spell slot; authorization lives in spellPreparationService.
function applyFreeSpellGrant(spellAbilities, feature) {
    const spellNames = Array.isArray(feature.spell) ? feature.spell : [feature.spell];
    spellNames.forEach(spellName => {
        const existing = spellAbilities.spells.find(s => s.name === spellName);
        if (existing) {
            // FT-035: stamp the exemption on an already-present row too — the free-cast
            // guarantee belongs to the automation grant, not to how the row first arrived.
            existing._freeSpellGrantFreeCast = true;
            return;
        }
        const spellEntry = { name: spellName, prepared: 'Always' };
        if (feature.automation?.casting_time) {
            spellEntry.casting_time = feature.automation.casting_time;
        }
        if (feature.name === 'Telekinetic Master') {
            spellEntry._telekineticMasterFreeCast = true;
            spellEntry.spellCastingAbility = 'Intelligence';
        }
        // FT-035: a free_spell automation makes the FEAT the caster (2024 RAW: Fey
        // Touched's fixed spell — feats.json automation spell:["Misty Step"] — is a free
        // cast 1× per Long Rest on ANY holder, including characters whose slot table has
        // no slot at that spell level). Stamp the grant so keepSpellRow cannot silently
        // drop the row (CLA-356/CLA-234 exemption family, generalized to every free_spell
        // grant — data-driven, not feat-name-hardcoded). Authorization and consumption
        // ride spellPreparationService's per-spell/recharge latches; once the latch is
        // spent, slot payment falls back to consumeBaseSlot and fails cleanly there —
        // this stamp never smuggles a free slot cast.
        spellEntry._freeSpellGrantFreeCast = true;
        spellAbilities.spells.push(spellEntry);
    });
}

// psionic_spells_list — CLA-272: tier-gate via major.spells[].level (char-unlock tiers
// 3/5/7/9) and skip names that fail to resolve in the spells DB, so an unresolvable or
// pre-tier spell can never render as a blank-level uncastable row.
function applyPsionicSpellsList(spellAbilities, feature, playerStats, allSpells) {
    const majorFeatures = playerStats.class?.major?.features || [];
    const majorFeatureNames = majorFeatures.map(f => f.name);
    if (!majorFeatureNames.includes(feature.name)) return;

    const tierBySpellName = new Map(
        (playerStats.class?.major?.spells || [])
            .map(s => ({ name: s.name || s.spell?.name, level: s.level }))
            .filter(s => s.name && s.level != null)
            .map(s => [s.name, s.level])
    );
    feature.psionicSpells.forEach(spellName => {
        const tier = tierBySpellName.get(spellName);
        if (tier != null && playerStats.level < tier) return;
        if (allSpells && !allSpells.find(s => s.name === spellName)) {
            console.error('[spellCalc2024] psionic_spells_list: spell name does not resolve in the spells DB, skipping:', spellName);
            return;
        }
        addAlwaysPrepared(spellAbilities, spellName);
    });
}

const LINEAGE_FEATURE_TYPES = new Set(['elfish_lineage', 'gnomish_lineage', 'fiendish_legacy']);

function applyAutomationFeature(spellAbilities, feature, playerStats, playerSummary, allSpells) {
    if (feature.type === 'cantrip_spellcasting_ability') {
        applyCantripAbilityOverride(spellAbilities, feature);
    }
    if (feature.type === 'minor_telekinesis_spell') {
        if (!spellAbilities.spells.find(s => s.name === feature.spell)) {
            spellAbilities.spells.push({
                name: feature.spell,
                prepared: 'Always',
            });
        }
    }
    if (LINEAGE_FEATURE_TYPES.has(feature.type)) {
        applyLineageFeatureSpells(spellAbilities, feature, playerStats, playerSummary);
    }
    if (feature.type === 'passive_rule' && feature.effect === 'always_prepared_spells' && feature.spells) {
        applyAlwaysPreparedGrantSpells(spellAbilities, feature, playerStats);
    }
    if ((feature.type === 'free_spell' || feature.type === 'fey_reinforcements') && feature.spell) {
        applyFreeSpellGrant(spellAbilities, feature);
    }
    if (feature.type === 'spell_breaker' && feature.alwaysPreparedSpells) {
        feature.alwaysPreparedSpells.forEach(spellName => addAlwaysPrepared(spellAbilities, spellName));
    }
    if (feature.type === 'psionic_spells_list' && feature.psionicSpells) {
        applyPsionicSpellsList(spellAbilities, feature, playerStats, allSpells);
    }
}

// Improved Illusions: grant Minor Illusion cantrip to Illusionist subclass when the
// row is absent. The '1 bonus action' casting-time override is NOT stamped here:
// finalizeSpellRows remaps every row onto a fresh spells-DB clone (remapSpellRow's
// cloneDeep), which wipes any pre-remap casting_time mutation (#1272). The upgrade
// is applied post-remap by stampImprovedIllusionsCastingTime (FT-068 stamp-last
// pattern) so the feature benefit actually reaches the sheet.
function applyImprovedIllusions(spellAbilities, playerStats, allSpells) {
    const hasImprovedIllusions = playerStats.automation?.passives?.some(p => p.type === 'improved_illusions');
    if (!hasImprovedIllusions || !allSpells) return;
    const minorIllusion = spellAbilities.spells.find(s => s.name === 'Minor Illusion');
    if (!minorIllusion) {
        const minorIllusionDetail = allSpells.find(s => s.name === 'Minor Illusion');
        if (minorIllusionDetail) {
            spellAbilities.spells.push({ ...minorIllusionDetail, prepared: 'Always' });
        }
    }
}

// #1272: Improved Illusions casting-time override — disk law classes.json:13537
// ("cast [Minor Illusion] as Bonus Action"). Stamped AFTER the finalizeSpellRows
// detail remap so it outlives remapSpellRow's DB clone (both grant arms — existing
// row and absent-row grant — arrive as remapped rows and get the same stamp).
function stampImprovedIllusionsCastingTime(spellAbilities, playerStats) {
    const hasImprovedIllusions = playerStats.automation?.passives?.some(p => p.type === 'improved_illusions');
    if (!hasImprovedIllusions) return;
    const minorIllusion = spellAbilities.spells.find(s => s.name === 'Minor Illusion');
    if (minorIllusion) {
        minorIllusion.casting_time = '1 bonus action';
    }
}

// Spell Thief: remove spells stolen by other characters. CLA-325: names are
// normalized (monster-card labels "3. Frost Ray" → "Frost Ray") so persisted
// entries from either era still match the rendered spell names.
function applySpellThiefLists(spellAbilities, playerName, allSpells, campaignName) {
    const casterBlockList = getRuntimeValue(playerName, '_spellThiefCasterBlock', campaignName);
    if (casterBlockList) {
        const entries = JSON.parse(casterBlockList);
        if (Array.isArray(entries) && entries.length > 0) {
            const blockedSpellNames = new Set(entries.map(e => String(e.spellName || '').replace(/^\d+\.\s*/, '').trim()).filter(Boolean));
            spellAbilities.spells = spellAbilities.spells.filter(spell => !blockedSpellNames.has(spell.name));
        }
    }

    // Spell Thief: add stolen spells from runtime state. CLA-325: inject FULL spell
    // data from allSpells (mirrors the Improved Illusions injection above) so the
    // stolen row opens a complete SpellDetailPopup and is CASTABLE, not display-only.
    // Unresolvable names (monster-only labels with no spells.json entry) stay a
    // display-only row and are flagged — no silent fallback.
    const stolenList = getRuntimeValue(playerName, '_spellThiefStolenList', campaignName);
    if (!stolenList) return;
    const entries = JSON.parse(stolenList);
    if (!Array.isArray(entries)) return;
    for (const entry of entries) {
        const rawName = entry?.spellName;
        if (!rawName) continue;
        const spellName = String(rawName).replace(/^\d+\.\s*/, '').trim();
        if (spellAbilities.spells.find(s => s.name === spellName)) continue;
        const stolenSpellDetail = allSpells ? allSpells.find(s => s.name === spellName) : null;
        if (stolenSpellDetail) {
            spellAbilities.spells.push({ ...stolenSpellDetail, prepared: 'Always' });
        } else {
            console.error(`[spellCalc2024] Spell Thief stolen spell '${spellName}' has no spells.json entry — row is display-only and cannot be cast.`);
            spellAbilities.spells.push({ name: spellName, prepared: 'Always' });
        }
    }
}

// Ritual Adept (wizard class feature): the wizard's known ritual spells are already in their
// spell list, so do NOT inject every ritual spell in the game. FT-068 Ritual Master feat
// (chosenSpells) injects ONLY the player-chosen level 1 ritual spells, always prepared.
// Other ritual_spells features (e.g. the Ritual Caster feat) still grant the full ritual list.
function applyRitualSpellPassives(spellAbilities, playerStats, allSpells) {
    const ritualSpellsPassives = playerStats.automation.ritualSpells || [];
    if (ritualSpellsPassives.length === 0 || !allSpells) return;
    ritualSpellsPassives.forEach(ritualFeature => {
        if (ritualFeature.name === 'Ritual Adept') return;
        if (ritualFeature.chosenSpells) {
            const chosen = Array.isArray(playerStats.ritualMasterSpells) ? playerStats.ritualMasterSpells : [];
            if (chosen.length === 0) {
                console.error('[spellCalc2024] Ritual Master has no chosen ritual spells (ritualMasterSpells missing)');
            }
            chosen.forEach(spellName => addAlwaysPrepared(spellAbilities, spellName));
            return;
        }
        allSpells.forEach(spellDetail => {
            if (spellDetail.ritual && !spellAbilities.spells.find(s => s.name === spellDetail.name)) {
                spellAbilities.spells.push({ ...spellDetail, prepared: 'Always' });
            }
        });
    });
}

// CLA-234: Path of the Wild Heart — Animal Speaker (Beast Sense, Speak with Animals) and
// Nature Speaker (Commune with Nature) grant spells castable ONLY as Rituals, with Wisdom
// as the spellcasting ability ("Wisdom is your spellcasting ability for it"). Stamp the
// major's spell_casting_ability per-spell (CLA-212 carry pattern) plus _ritualOnly so the
// popup, the free-cast authorization (spellPreparationService.isFreeCastAuthorized) and
// cast resolution all honour it. Stamped BEFORE the slot-level filter so the rows survive
// even when the Barbarian slot table has no slot at this spell level.
function stampWildHeartRituals(spellAbilities, playerStats) {
    const wildHeartAbility = playerStats.class.major.spell_casting_ability;
    if (!wildHeartAbility) {
        console.error('[spellCalc2024] Path of the Wild Heart major is missing spell_casting_ability');
    }
    const wildHeartRitualFeatures = {
        'Commune with Nature': 'Nature Speaker',
        'Beast Sense': 'Animal Speaker',
        'Speak with Animals': 'Animal Speaker',
    };
    spellAbilities.spells.forEach(spell => {
        const ritualFeature = wildHeartRitualFeatures[spell.name];
        if (!ritualFeature) return;
        spell.casting_time = 'Ritual';
        spell._ritualOnly = true;
        spell._ritualFeature = ritualFeature;
        if (wildHeartAbility) {
            spell.spellCastingAbility = wildHeartAbility;
        }
    });
}

// CLA-308: Shadow Arts grants are slotless free casts (per-spell
// _Shadow_Arts_<Spell>_used counters in spellPreparationService) — stamp Wisdom as the
// casting ability (CLA-212/234 carry pattern) plus the free-cast marker so the popup,
// authorization and cast resolution honour it. Stamped BEFORE the slot-level filter below
// so the rows survive with no slot table at all.
function stampShadowArtsFreeCasts(spellAbilities, playerStats) {
    const shadowArtsPassive = playerStats.automation?.passives?.find(p => p.type === 'shadow_arts');
    if (!shadowArtsPassive) return;
    const shadowArtsAbility = shadowArtsPassive.saveAbility
        || playerStats.class?.major?.spell_casting_ability
        || playerStats.class?.spell_casting_ability;
    if (!shadowArtsAbility) {
        console.error('[spellCalc2024] Shadow Arts is missing a spellcasting ability');
    }
    const shadowArtsSpellNames = new Set(shadowArtsPassive.freeCastSpells || []);
    spellAbilities.spells.forEach(spell => {
        if (!shadowArtsSpellNames.has(spell.name)) return;
        spell._shadowArtsFreeCast = true;
        if (shadowArtsAbility) {
            spell.spellCastingAbility = shadowArtsAbility;
        }
    });
}

// FT-068: Ritual Master feat — the player-chosen level 1 ritual spells are always
// prepared and castable with spell slots, using the ability increased by the feat as
// their spellcasting ability (CLA-212/234 carry pattern). Stamp _ritualMasterRitual
// AFTER the detail remap so the flag survives; Quick Ritual (once per Long Rest,
// slot-free) is gated on this flag plus the _Ritual_Master_quickRitualUsed counter in
// spellPreparationService and is re-armed by restRules-longRest.
function stampRitualMasterRituals(spellAbilities, playerStats) {
    const ritualMasterPassive = (playerStats.automation?.ritualSpells || []).find(f => f.chosenSpells);
    if (!ritualMasterPassive) return;
    const ritualMasterAbility = ritualMasterPassive.spellCastingAbility;
    if (!ritualMasterAbility) {
        console.error('[spellCalc2024] Ritual Master is missing a spellcasting ability (featAbilityChoices unresolved)');
    }
    const ritualMasterChosen = Array.isArray(playerStats.ritualMasterSpells) ? playerStats.ritualMasterSpells : [];
    spellAbilities.spells.forEach(spell => {
        if (!ritualMasterChosen.includes(spell.name)) return;
        spell.prepared = 'Always';
        spell._ritualMasterRitual = true;
        if (ritualMasterAbility) {
            spell.spellCastingAbility = ritualMasterAbility;
        }
    });
}

// Resolve the character's spellcasting table: the level-matching class_levels row,
// then the resolved major's own table — gated on required_major. 2024 majors keep
// spellcasting on the major itself; classRules2024.getHighestMajorLevel returns a
// plain feature-level number with no table to read off it, so the former
// `getHighestMajorLevel(...)?.spellcasting` step was dead on arrival (run2#1909).
function resolveCharacterSpellcasting(playerStats) {
    // #17/#18 family (adjudication 2026-12-27, short-list item 11 — index-read
    // core-calc find-hardening): the index read class_levels[level-1] MISSED the
    // level-matching row on sparse/shifted ladders (the #18 fleet defect — the
    // CharClassFeatures.getClassLevel / charSummaryCalc.js twins), silently
    // defaulting a corrupt/absent class level to the major table or null. The
    // fleet .find idiom reads the row BY LEVEL. The disk authors a dense 20-row
    // ladder for EVERY class (getClass merges it from disk and RESTORES it after
    // the summary merge; the only empty-ladder producer is the unknown-class
    // fallback), so an absent row at the character level is a CORRUPT/ABSENT
    // class level: loud console.error + honest fall-through (the #11
    // continuation-twin shape) — the rule-derived major ladder below still fires
    // for a corrupt class row.
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    if (!classLevel) {
        console.error('[spellCalc2024] resolveCharacterSpellcasting: refusing to fabricate — the level-matching class_levels row is absent (corrupt/absent class ladder); falling through to the major table (class:', playerStats.class?.name, 'level:', playerStats.level, ')');
    }
    let spellcasting = classLevel?.spellcasting;

    if (!spellcasting) {
        // Rule-derived ladder (keep-with-evidence, disk census 2026-12-27): the
        // 2024 disk authors class-row spellcasting on rows 3-20 for EVERY class
        // (Fighter/Monk author rows 1-2 WITHOUT a table — rule-true, the subclass
        // tables start at lv3; all other classes author 20/20, required_major-
        // gated), and Warrior of Mercy is the only major carrying its own table.
        // An absent class-row face is rule-true for martial hosts and lv1-2
        // Fighter/Monk: silent fall-through to the major table, never loud.
        spellcasting = playerStats.class.major?.spellcasting;
    }
    if (!spellcasting) {
        return null;
    }

    const majorName = playerStats.class.major?.name || playerStats.class.subclass?.name;
    if (spellcasting.required_major && spellcasting.required_major !== majorName) {
        return null;
    }
    return { ...spellcasting };
}

// Divine Order: Thaumaturge (Cleric) / Primal Order: Magician (Druid) each grant one
// extra cantrip.
function applyOrderCantripGrants(spellAbilities, playerStats) {
    if (playerStats.class?.divineOrder === 'Thaumaturge' && playerStats.class?.name === 'Cleric') {
        spellAbilities = spellAbilities || {};
        spellAbilities.cantrips_known = (spellAbilities.cantrips_known || 0) + 1;
    }
    if (playerStats.class?.primalOrder === 'Magician' && playerStats.class?.name === 'Druid') {
        spellAbilities = spellAbilities || {};
        spellAbilities.cantrips_known = (spellAbilities.cantrips_known || 0) + 1;
    }
    return spellAbilities;
}

// Arcane Trickster: Mage Hand Legerdemain - adds Mage Hand to known spells and adds +3 cantrips known
function applyArcaneTricksterGrant(spellAbilities, playerStats) {
    if (playerStats.class?.major?.name !== 'Arcane Trickster') {
        return spellAbilities;
    }
    spellAbilities = spellAbilities || {};
    spellAbilities.spells = spellAbilities.spells || [];
    if (playerStats.spells) {
        const mageHandObj = { name: 'Mage Hand', prepared: '' };
        const existing = spellAbilities.spells.find(s => s.name === 'Mage Hand');
        if (!existing) {
            spellAbilities.spells.push(mageHandObj);
        }
        spellAbilities.cantrips_known += 3;
    }
    return spellAbilities;
}

// Create spellAbilities for non-spellcasting characters who gain spells from race/feat,
// Shadow Arts, or the Ritual Master feat — then the half-caster fallback.
//
// CLA-308: Shadow Arts (2024 Warrior of Shadow lv3 Monk) — slotless free casts of
// major.spells (Darkness, Darkvision, Pass Without Trace, Silence), once per Long
// Rest each. The Monk class has no spellcasting table, so spellAbilities stays null
// and the half-caster fallback below would wrongly grant lv17 slots (4×L1/3×L2/3×L3)
// if any spells were ever persisted. Create a SLOTLESS container here (lineage
// pattern above) BEFORE the fallback: no spell_slots_level_* keys, so the cast flow
// never expends slots; the free-cast gate lives in spellPreparationService.
//
// CLA-212: cantrip_spellcasting_ability passives (Light Bearer — "You know the
// Light cantrip. Charisma is your spellcasting ability for it.") stamp their
// cantrip row via applyCantripAbilityOverride in applyAutomationSpellGrants,
// which runs AFTER the container gate. A zero-caster host (no class table, empty
// persisted spells) got null there, so the row never rendered. Create a SLOTLESS
// container (Shadow Arts pattern) AFTER the half-caster fallback so existing
// persisted-spell hosts keep their slots, and stamp the trait's casting ability
// so header math and cast resolution honour Charisma.
function buildCantripAbilityContainer(playerStats) {
    const cantripAbilityPassive = (playerStats.automation?.passives || [])
        .find(f => f.type === 'cantrip_spellcasting_ability');
    if (!cantripAbilityPassive) {
        return null;
    }
    const cantripAbilityContainer = { ...SLOTLESS_CONTAINER(), _slotlessTraitContainer: true };
    if (cantripAbilityPassive.spellcastingAbility) {
        cantripAbilityContainer.spellCastingAbility = cantripAbilityPassive.spellcastingAbility;
    }
    return cantripAbilityContainer;
}

// FT-068: Ritual Master feat — mirror the Shadow Arts container pattern so a holder
// with no class spellcasting table still gets the chosen ritual spell rows (castable
// slot-free via Quick Ritual; slot casting stays gated on actual slots).
function ensureSpellAbilitiesContainer(spellAbilities, playerStats, allSpells) {
    if (spellAbilities) {
        return spellAbilities;
    }

    const lineageTypes = ['elfish_lineage', 'gnomish_lineage', 'fiendish_legacy'];
    const hasLineageOrFeatSpells = playerStats.automation?.specialActions?.some(
        f => lineageTypes.includes(f.type)
    );
    if (hasLineageOrFeatSpells) {
        return SLOTLESS_CONTAINER();
    }

    const hasShadowArtsGrant = (playerStats.automation?.passives || []).some(
        f => f.type === 'shadow_arts'
    );
    if (hasShadowArtsGrant) {
        return SLOTLESS_CONTAINER();
    }

    const hasRitualMasterGrant = (playerStats.automation?.ritualSpells || []).some(
        f => f.chosenSpells
    );
    if (hasRitualMasterGrant) {
        return SLOTLESS_CONTAINER();
    }

    if (playerStats.spells && playerStats.spells.length > 0) {
        return buildFallbackSpellAbilities(playerStats, allSpells);
    }

    const cantripAbilityContainer = buildCantripAbilityContainer(playerStats);
    if (cantripAbilityContainer) {
        return cantripAbilityContainer;
    }

    return null;
}

// All automation-driven spell grants: feature automation rows, runtime-chosen
// (Spell Mastery, Savants, Signature Spells), passive-granted rows, Mystic Arcanum,
// Improved Illusions, Spell Thief lists, and ritual spell passives.
function applyAutomationSpellGrants(spellAbilities, playerStats, playerSummary, allSpells) {
    const autoFeatures = [
        ...(playerStats.automation.actions || []),
        ...(playerStats.automation.bonusActions || []),
        ...(playerStats.automation.passives || []),
        ...(playerStats.automation.specialActions || []),
    ];
    autoFeatures.forEach(feature => applyAutomationFeature(spellAbilities, feature, playerStats, playerSummary, allSpells));

    // Spell Mastery: read runtime state for player-chosen spells.
    // fix#348(c): gate the store reads by the spell_mastery passive's presence — a stray
    // 'SpellMastery_level1/2' store entry must NEVER grant Always rows to a character who
    // does not hold the feature (defense-in-depth; disk law classes.json[11].class_levels[17]
    // wizard lv18 automation {type:'spell_mastery', casting_time:'passive'} lands the row in
    // automation.passives). Presence-check idiom reused verbatim from the sibling
    // applyImprovedIllusions :362 / stampImprovedIllusionsCastingTime :378
    // (`playerStats.automation?.passives?.some(p => p.type === '<type>')`).
    const campaignName = playerSummary?.campaignName;
    const hasSpellMastery = playerStats.automation?.passives?.some(p => p.type === 'spell_mastery');
    if (hasSpellMastery) {
        const level1Spell = getRuntimeValue(playerStats.name, 'SpellMastery_level1', campaignName);
        const level2Spell = getRuntimeValue(playerStats.name, 'SpellMastery_level2', campaignName);
        if (level1Spell) addAlwaysPrepared(spellAbilities, level1Spell);
        if (level2Spell) addAlwaysPrepared(spellAbilities, level2Spell);
    }

    // Class Savants: read runtime state for player-chosen spells of the school
    addRuntimeSelectionSpells(spellAbilities, playerStats.name, '_Abjuration_Savant_selection', campaignName);
    addRuntimeSelectionSpells(spellAbilities, playerStats.name, '_Divination_Savant_selection', campaignName);
    addRuntimeSelectionSpells(spellAbilities, playerStats.name, '_Illusion_Savant_selection', campaignName);
    addRuntimeSelectionSpells(spellAbilities, playerStats.name, '_Evocation_Savant_selection', campaignName);

    // Phantasmal Creatures: always prepare Summon Beast and Summon Fey
    addPassiveGrantedSpells(spellAbilities, playerStats, 'phantasmal_creatures', 'alwaysPreparedSpells');

    // CLA-308: Shadow Arts free-cast spells are always castable (major.spells are
    // already stamped above; this keeps the row set driven by the passive itself).
    addPassiveGrantedSpells(spellAbilities, playerStats, 'shadow_arts', 'freeCastSpells');

    // Signature Spells: read runtime state for player-chosen signature spells and always prepare them
    addRuntimeSelectionSpells(spellAbilities, playerStats.name, 'SignatureSpells_selection', campaignName);

    // Mystic Arcanum: add player-chosen Warlock arcanum spells as always prepared
    if (playerStats.class?.arcanums && Array.isArray(playerStats.class.arcanums) && allSpells) {
        playerStats.class.arcanums.forEach(spellName => {
            const spellDetail = allSpells.find(s => s.name === spellName);
            if (spellDetail && !spellAbilities.spells.find(s => s.name === spellName)) {
                spellAbilities.spells.push({ ...spellDetail, prepared: 'Always' });
            }
        });
    }

    // Improved Illusions: grant Minor Illusion cantrip row when absent (#1272: the
    // casting-time override is applied post-remap in finalizeSpellRows, not here).
    applyImprovedIllusions(spellAbilities, playerStats, allSpells);

    // Spell Thief: remove blocked spells and add stolen spells from runtime state
    applySpellThiefLists(spellAbilities, playerStats.name, allSpells, campaignName);

    // Ritual spell passives (Ritual Caster feat full list; Ritual Master chosen list)
    applyRitualSpellPassives(spellAbilities, playerStats, allSpells);
}

// CLA-218: Mage Hand Legerdemain (Arcane Trickster lv3 feature) —
// Mage Hand is cast as a Bonus Action and its spectral hand is Invisible.
function hasMageHandLegerdemain(playerStats) {
    return (playerStats.level || 0) >= 3
        && (playerStats.class?.major?.name === 'Arcane Trickster' || playerStats.class?.subclass?.name === 'Arcane Trickster');
}

// Remap a spell row onto its full spells-DB detail, carrying per-spell override
// stamps across so cast resolution honours them.
function remapSpellRow(spell, allSpells, mageHandLegerdemainActive) {
    const spellDetail = allSpells.find((spellDetail) => spellDetail.name === spell.name);
    if (!spellDetail) {
        return cloneDeep(spell);
    }
    const copy = cloneDeep(spellDetail);
    copy.prepared = spellDetail.level === 0 ? 'Always' : spell.prepared;
    // Carry per-spell casting-ability overrides (e.g. Light Bearer CHA-for-Light)
    // across the detail remap so cast resolution honours them.
    if (spell.spellCastingAbility) {
        copy.spellCastingAbility = spell.spellCastingAbility;
    }
    // CLA-356: carry the slotless free-cast marker across the detail remap
    // so the lv5 Telekinetic Master row survives the slot-level filter below.
    if (spell._telekineticMasterFreeCast) {
        copy._telekineticMasterFreeCast = true;
    }
    // FT-035: carry the free_spell-grant exemption across the detail remap (the
    // slot-level filter runs AFTER this remap) so a feat's fixed spell above the
    // holder's slot table keeps its castable free-cast row (Fey Touched lv2 Misty
    // Step on a lv1-slot-only Fighter was silently dropped — defect FT-035(a)).
    if (spell._freeSpellGrantFreeCast) {
        copy._freeSpellGrantFreeCast = true;
    }
    // S293: carry the race-grant free-cast exemption marker across the detail
    // remap (the slot-level filter runs AFTER this remap) so a lineage grant
    // above the holder's slot-table ceiling keeps its castable row (the FT-035
    // carry twin).
    if (spell._raceFreeCastGrant) {
        copy._raceFreeCastGrant = true;
    }
    // CLA-050: carry the Circle of the Land fixed level across the detail remap
    // (classes.json land levels are canonical): display, slot cost and damage
    // formula all resolve at the stamped level, not the spells-DB base level.
    if (spell._circleOfTheLandFixedLevel != null) {
        copy._circleOfTheLandFixedLevel = spell._circleOfTheLandFixedLevel;
        copy.level = spell._circleOfTheLandFixedLevel;
    }
    if (mageHandLegerdemainActive && copy.name === 'Mage Hand') {
        // Bonus-action casting time + invisible hand markers (popup + cast path).
        copy.casting_time = 'Bonus Action';
        copy._mageHandLegerdemain = true;
        copy.description = [
            ...(Array.isArray(copy.description) ? copy.description : [copy.description]),
            '<p><em>Mage Hand Legerdemain: cast as a Bonus Action and make the spectral hand Invisible. You control it as a Bonus Action; while controlled, Dexterity (Sleight of Hand) checks through it have Advantage.</em></p>'
        ];
    }
    return copy;
}

// Slot-level row filter — cantrips, Mystic Arcanum (CLA-231), ritual-only grants
// (CLA-234), Telekinetic Master free casts (CLA-356), free_spell-grant rows
// (FT-035), and race-grant free-cast rows (S293) are exempt; everything else
// needs a slot at or above its level. The four exemption stamps share ONE
// contract — "this row is castable WITHOUT a slot (a free-cast lane owns it);
// once its latch is spent, payment still routes through consumeBaseSlot, which
// refuses without a slot — no slotless smuggling" — so they fold into one
// census (the complexity-ceiling idiom; the per-stamp origins stay cited):
//   • _ritualOnly — CLA-234: ritual-only grants (Nature Speaker lv10 grants a
//     lv5 spell while the Barbarian lv10 slot table has none).
//   • _telekineticMasterFreeCast — CLA-356: Telekinetic Master's Telekinesis
//     (Fighter has no spellcasting table).
//   • _freeSpellGrantFreeCast — FT-035: free_spell automation grants are
//     data-declared free casts (the feat/feature is the caster; Fey Touched's
//     lv2 Misty Step on the lv1-slot-only Fighter).
//   • _raceFreeCastGrant — S293: race-grant free-cast rows with the
//     book-stated usage limits (a slot-limited container keeps the row while
//     the latch holds — Forest Gnome's Speak with Animals, Drow Darkness).
const SLOTLESS_FREE_CAST_EXEMPT_STAMPS = [
    '_ritualOnly', '_telekineticMasterFreeCast', '_freeSpellGrantFreeCast', '_raceFreeCastGrant',
];

function keepSpellRow(spell, spellAbilities, arcanumNames) {
    const spellLevel = spell.level !== undefined ? spell.level : 0;
    if (spellLevel === 0) return true;
    if (arcanumNames.has(spell.name)) return true;
    if (SLOTLESS_FREE_CAST_EXEMPT_STAMPS.some(stamp => spell[stamp])) return true;
    let hasAnySlot = false;
    for (let i = 1; i <= 9; i++) {
        if ((spellAbilities[`spell_slots_level_${i}`] || 0) > 0) {
            hasAnySlot = true;
            break;
        }
    }
    if (!hasAnySlot) return true;
    for (let i = 9; i >= 1; i--) {
        if ((spellAbilities[`spell_slots_level_${i}`] || 0) > 0 && spellLevel <= i) {
            return true;
        }
    }
    return false;
}

function finalizeSpellRows(spellAbilities, playerStats, allSpells) {
    if (spellAbilities.spells.length === 0) return;

    const mageHandLegerdemainActive = hasMageHandLegerdemain(playerStats);
    spellAbilities.spells = spellAbilities.spells.map(spell => remapSpellRow(spell, allSpells, mageHandLegerdemainActive));

    // #1272: Improved Illusions '1 bonus action' stamp, AFTER the detail remap so it
    // survives remapSpellRow's DB clone (FT-068 stamp-last pattern below).
    stampImprovedIllusionsCastingTime(spellAbilities, playerStats);

    // CLA-234: Path of the Wild Heart ritual stamps (casting_time 'Ritual' +
    // _ritualOnly + Wisdom casting ability) happen BEFORE the slot-level filter
    // below, so the spells survive and cast slotless (see CLA-234).
    if (playerStats.class?.major?.name === 'Path of the Wild Heart') {
        stampWildHeartRituals(spellAbilities, playerStats);
    }

    // CLA-308: Shadow Arts free-cast stamps, BEFORE the slot-level filter.
    stampShadowArtsFreeCasts(spellAbilities, playerStats);

    // FT-068: Ritual Master feat stamps, AFTER the detail remap so the flag survives.
    stampRitualMasterRituals(spellAbilities, playerStats);

    // CLA-231: Mystic Arcanum spells are slotless free casts (tracked by
    // mysticArcanumLevel{6-9} counters) — exempt them from the "no spell slots
    // at this level" filter. Warlock Pact Magic slots cap at lv5, so without
    // this exemption every selected arcanum is silently dropped from the sheet.
    const arcanumNames = new Set(playerStats.class?.arcanums || []);

    spellAbilities.spells = spellAbilities.spells.filter(spell => keepSpellRow(spell, spellAbilities, arcanumNames));

    spellAbilities.spells.sort((a, b) => {
        if (a.level !== b.level) {
            return a.level - b.level;
        } else {
            return a.name.localeCompare(b.name);
        }
    });
}

function resolveCastingAbility(playerStats) {
    return playerStats.class.spell_casting_ability
        || playerStats.class.major?.spell_casting_ability;
}

export function getSpellAbilities(allSpells, playerStats, playerSummary) {
    let spellAbilities = resolveCharacterSpellcasting(playerStats);
    spellAbilities = applyOrderCantripGrants(spellAbilities, playerStats);
    spellAbilities = applyArcaneTricksterGrant(spellAbilities, playerStats);
    spellAbilities = ensureSpellAbilitiesContainer(spellAbilities, playerStats, allSpells);

    if (!spellAbilities) {
        return null;
    }

    if (playerStats.spells) {
        spellAbilities.spells = playerStats.spells.map(spell => { return { name: spell, prepared: '' } });
    } else {
        spellAbilities.spells = [];
    }

    const castingAbility = resolveCastingAbility(playerStats);
    // CLA-212: a slotless trait-cantrip container (buildCantripAbilityContainer) already
    // carries the trait's casting ability; a zero-caster host's class data (e.g. Rogue
    // carries Intelligence for Arcane Trickster) must not overwrite it — the trait's
    // Light row casts with Charisma.
    if (castingAbility && !spellAbilities._slotlessTraitContainer) {
        spellAbilities.spellCastingAbility = castingAbility;
    }

    computeCastingAbilityStats(spellAbilities, playerStats);

    // Wizards track prepared vs known (spellbook); every other 2024 class has all spells prepared.
    // Wizard spells default to prepared — the sheet can un-prepare, and unprepared rituals stay
    // castable per Ritual Adept.
    const isWizard = playerStats.class?.name === 'Wizard';
    spellAbilities.spells.forEach((spell) => {
        spell.prepared = isWizard ? 'Prepared' : 'Always';
    });

    if (playerStats.level > 2 && playerStats.class.major && playerStats.class.major.spells) {
        addMajorSubclassSpells(spellAbilities, playerStats);
    }

    if (playerStats.automation) {
        applyAutomationSpellGrants(spellAbilities, playerStats, playerSummary, allSpells);
    }

    // Recalculate spellcasting ability stats if lineage/feat set it after the initial calculation
    if (spellAbilities.spellCastingAbility) {
        computeCastingAbilityStats(spellAbilities, playerStats);
    }

    finalizeSpellRows(spellAbilities, playerStats, allSpells);

    // Path of the Wild Heart ritual overrides (casting_time 'Ritual' + _ritualOnly +
    // Wisdom casting ability) are stamped earlier in this function, BEFORE the
    // slot-level filter, so the spells survive and cast slotless (see CLA-234 block).

    // 2024 Wizards prepare a subset of their spellbook; track the limit so the sheet can toggle prepared status
    if (isWizard && spellAbilities.prepared_spells != null) {
        spellAbilities.maxPreparedSpells = spellAbilities.prepared_spells;
    }

    return spellAbilities;
}
