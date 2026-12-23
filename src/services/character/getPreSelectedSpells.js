import { loadClassData, loadRaceData, loadFeatData } from '../ui/dataLoader.js';
import { readSubraceSpellGrants } from './race-rules/subraceSpellGrants.js';

// Canonical spell-name casing for prose extraction, keyed by lowercase name.
// Values match the disk spell rows in public/data/[2024/]spells.json, so the wizard's
// exact-match consumer (preSelected.includes(spell.name) in WizardStepSpells.jsx) hits.
const KNOWN_CANTRIPS = [
  'Light', 'Prestidigitation', 'Druidcraft', 'Dancing Lights', 'Mending',
  'Minor Illusion', 'Thaumaturgy', 'Blade Ward', 'Friends', 'Guidance',
  'Illusory Script', 'Message', 'Resistance', 'Virtue', 'War Cry',
  'Fire Bolt', 'Ray of Frost', 'Shocking Grasp', 'Acid Splash', 'Poison Spray',
  'Sacred Flame', 'Toll the Dead', 'Word of Radiance', 'Chill Touch',
  'Eldritch Blast', 'True Strike', 'Vicious Mockery', 'Produce Flame',
  'Shillelagh', 'Magic Stone', 'Thorn Whip', 'Frostbite', 'Gust',
  'Infestation', 'Mage Hand', 'Shape Water', 'Control Flames',
];

const KNOWN_SPELLS = [
  'Beast Sense', 'Speak with Animals', 'Detect Magic', 'Faerie Fire', 'Longstrider',
  'Darkness', 'Misty Step', 'Pass Without Trace', 'Invisibility',
  'Silent Image', 'Cursed Hunt', 'Ensnaring Strike',
  'Bless', 'Cure Wounds', 'Command', 'Identify', 'Burning Hands',
  'Shield of Faith', 'Divine Favor', 'Fog Cloud', 'Thunderwave',
  'Charm Person', 'Disguise Self', 'Animal Friendship', 'Sanctuary',
  'Heroism', 'Protection from Evil and Good', 'Purify Food and Drink',
  // S57 (fixpass #1175): the race-level structured-grant ladder name the #989
  // list was missing — the #989 lists stay the only name authority (extend the
  // LIST, never the mechanism). Book cite: 2014 PHB Tiefling "Infernal Legacy"
  // (SRD 5.1 Tiefling; the #1121-verified book-true PHB ladder, recorded in
  // race-rules/subraceSpellGrants.js:10-13) — disk face public/data/races.json
  // :1126-1140 authors Thaumaturgy (ungated), Hellish Rebuke at character 3
  // (:1134-1135) and Darkness at 5. Census 2026-12-22 (both editions): this
  // was the ONLY missing race-grant name — Thaumaturgy already sat in
  // KNOWN_CANTRIPS and Darkness in KNOWN_SPELLS; the 2024 races.json carries
  // no race-level `spells` face (its Fiendish Legacy rides the selection lane).
  'Hellish Rebuke',
];

const CANONICAL_CANTRIP_BY_LOWER = new Map(KNOWN_CANTRIPS.map(n => [n.toLowerCase(), n]));
const CANONICAL_SPELL_BY_LOWER = new Map(KNOWN_SPELLS.map(n => [n.toLowerCase(), n]));

// Words that mark a "know/learn <N> cantrips of your choice" grant: the PLAYER picks the
// spells at the wizard spell step, so pre-selection must fabricate no choice token from them.
const CHOICE_WORDS = new Set([
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'a', 'an', 'another', 'additional', 'extra', 'different',
  'other', 'others',
]);

function pushUnique(list, name) {
  if (!list.includes(name)) {
    list.push(name);
  }
}

function isChoiceGrant(phrase) {
  const words = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every(word => CHOICE_WORDS.has(word));
}

// Resolves a captured "know/learn <phrase> cantrip(s)" phrase to canonical cantrip names.
// Handles choice grants (yields nothing) and definite multi-grants like "Mending and
// Prestidigitation"; an unresolvable phrase is reported loudly and yields nothing —
// never a token-garbage string like 'one' or a wrong-case name like 'thaumaturgy'.
function resolveCantripGrant(phrase, description, result) {
  if (isChoiceGrant(phrase)) return;

  const names = phrase.split(/\s*(?:,| and )\s*/i).filter(Boolean);
  const canonical = names.map(name => CANONICAL_CANTRIP_BY_LOWER.get(name.toLowerCase()));
  if (canonical.every(Boolean)) {
    canonical.forEach(name => pushUnique(result.cantrips, name));
    return;
  }

  console.error(
    `[getPreSelectedSpells] Unresolvable cantrip grant "${phrase}" in "${description.slice(0, 140)}" — pre-selecting nothing`
  );
}

function extractSpellsFromDescription(description, result) {
  if (!description) return;

  const emPattern = /<em>([^<]+)<\/em>/gi;
  let match;

  while ((match = emPattern.exec(description)) !== null) {
    const spellName = match[1].trim();
    const cantrip = CANONICAL_CANTRIP_BY_LOWER.get(spellName.toLowerCase());
    if (cantrip) {
      pushUnique(result.cantrips, cantrip);
      continue;
    }
    const spell = CANONICAL_SPELL_BY_LOWER.get(spellName.toLowerCase());
    if (spell) {
      pushUnique(result.spells, spell);
    }
  }

  const cantripPattern = /\b(?:know|learn)\s+(?:the\s+)?([\w\s]+?)\s+cantrips?\b/gi;
  while ((match = cantripPattern.exec(description)) !== null) {
    resolveCantripGrant(match[1].trim(), description, result);
  }

  // Definite prepared grants ("You also always have the Speak with Animals spell
  // prepared" — 2024 Forest Gnome) name one specific spell. Player-choice grants
  // never match this shape: they say "always have that/those spell(s) prepared"
  // (2024 Fey Touched / Magic Initiate / Ritual Caster), and Fey/Shadow Touched's
  // definite spells are the hardcoded grants in extractFeatSpells.
  const preparedPattern = /\balways\s+have\s+the\s+([\w\s]+?)\s+spell\s+prepared\b/gi;
  while ((match = preparedPattern.exec(description)) !== null) {
    const spellName = match[1].trim();
    const cantrip = CANONICAL_CANTRIP_BY_LOWER.get(spellName.toLowerCase());
    if (cantrip) {
      pushUnique(result.cantrips, cantrip);
      continue;
    }
    const spell = CANONICAL_SPELL_BY_LOWER.get(spellName.toLowerCase());
    if (spell) {
      pushUnique(result.spells, spell);
      continue;
    }
    console.error(
      `[getPreSelectedSpells] Unresolvable prepared grant "${spellName}" in "${description.slice(0, 140)}" — pre-selecting nothing`
    );
  }
}

// Ruling 5.5(2): one structured trait face → pre-selected spells. Consumed by
// the 5e subrace racial_traits lane AND (S57, fixpass #1175) the race-level
// traits lane — the mirror of the validation lane's race-level
// collectTraitSpellGrants (spellValidation.js:94, #1127). Names resolve
// through the SAME exact-match canonical resolvers the prose lane
// uses (the #989 lists stay the only name authority — no new tokenizer); an
// entry's min_character_level gates the ladder grants (Drow Magic: Faerie Fire
// at character 3, Darkness at 5). Unresolvable names are loud and pre-select
// nothing (the resolveCantripGrant idiom). The choice menu is deliberately
// unread here — a player choice pre-selects nothing.
function collectStructuredTraitGrants(trait, context, charLevel, result) {
  const { grants } = readSubraceSpellGrants(trait, `${context} / ${trait?.name || 'unnamed trait'}`);
  for (const grant of grants) {
    if (grant.minCharacterLevel !== null && charLevel < grant.minCharacterLevel) continue;
    const cantrip = CANONICAL_CANTRIP_BY_LOWER.get(grant.name.toLowerCase());
    if (cantrip) {
      pushUnique(result.cantrips, cantrip);
      continue;
    }
    const spell = CANONICAL_SPELL_BY_LOWER.get(grant.name.toLowerCase());
    if (spell) {
      pushUnique(result.spells, spell);
      continue;
    }
    console.error(
      `[getPreSelectedSpells] Unresolvable structured subrace grant "${grant.name}" in ${context} — pre-selecting nothing`
    );
  }
}

function extractRaceSpells(raceData, version = '5e', charLevel) {
  const result = { spells: [], cantrips: [], details: [] };

  if (!raceData) {
    return result;
  }

  if (version === '2024') {
    if (raceData.traits) {
      raceData.traits.forEach(trait => {
        // Ruling 5.5(1): a trait carrying a structured options lane grants through
        // the selection lane, never through prose (the Fiendish Legacies table rides
        // the lane; spellValidation.js #47 lineageOptionLane is the sibling signal).
        if (/lineage/i.test(trait.name || '') || Array.isArray(trait.automation?.options)) return;
        // S57 (fixpass #1175): mirror the validation lane's race-level structured
        // reader (spellValidation.js collectTraitSpellGrants :94 — the #1127
        // canonical reader via readSubraceSpellGrants). The prose arm below still
        // parses (unconditional-grant copy — pushUnique dedupes by canonical name).
        // The 2024 races.json currently authors NO race-level `spells` face
        // (census 2026-12-22) — an honest no-op until one appears.
        collectStructuredTraitGrants(trait, `${raceData.name || 'unknown race'} / ${trait?.name || 'unnamed trait'}`, charLevel, result);
        const desc = trait.description || '';
        extractSpellsFromDescription(desc, result);
         });
       }

    if (raceData.subraces) {
      raceData.subraces.forEach(subrace => {
        const desc = subrace.description || '';
        extractSpellsFromDescription(desc, result);
      });
    }
    } else {
    if (raceData.traits) {
      raceData.traits.forEach(trait => {
        if (/lineage/i.test(trait.name || '') || Array.isArray(trait.automation?.options)) return;
        // S57 (fixpass #1175): mirror the validation lane's race-level structured
        // reader (spellValidation.js collectTraitSpellGrants :94 — the #1127
        // canonical reader via readSubraceSpellGrants). The 5e Tiefling
        // "Infernal Legacy" `spells` face (races.json:1126-1140 — Thaumaturgy
        // ungated; Hellish Rebuke at character 3; Darkness at 5) is the ladder
        // this lane was missing: the prose never matched the "you can cast the
        // X spell" copy, so the wizard pre-checked nothing at 3/5. The prose arm
        // below still parses (pushUnique dedupes by canonical name).
        collectStructuredTraitGrants(trait, `${raceData.name || 'unknown race'} / ${trait?.name || 'unnamed trait'}`, charLevel, result);
        const desc = Array.isArray(trait.description) ? trait.description.join(' ') : (trait.description || '');
        extractSpellsFromDescription(desc, result);
          });
        }

    if (raceData.subraces) {
      raceData.subraces.forEach(subrace => {
        const desc = Array.isArray(subrace.description) ? subrace.description.join(' ') : (subrace.description || '');
        extractSpellsFromDescription(desc, result);
          });
        }
    }

  return result;
}

function extractSubraceSpells(subraceData, version, charLevel) {
  const result = { spells: [], cantrips: [], details: [] };

  if (!subraceData) {
    return result;
  }

  const traits = subraceData.racial_traits || subraceData.traits || [];

  if (version === '2024') {
    traits.forEach(trait => {
      if (/lineage/i.test(trait.name || '')) return;
      const desc = trait.description || '';
      extractSpellsFromDescription(desc, result);
        });
      } else {
    traits.forEach(trait => {
      if (/lineage/i.test(trait.name || '')) return;
      // Ruling 5.5(2): 5e subrace spell benefits are STRUCTURED (the Genasi
      // damage_resistance precedent) — the racial_traits `spells` face is the
      // canonical grant and the description prose is human copy, NEVER parsed
      // here (prose alone grants nothing — the inference stays dead). The High
      // Elf choice menu (trait_specific.spell_options) pre-selects nothing: a
      // player choice. min_character_level gates the ladder grants.
      collectStructuredTraitGrants(trait, subraceData.name || 'unknown subrace', charLevel, result);
        });
      }

  const desc = subraceData.description || '';
  if (desc) {
    extractSpellsFromDescription(desc, result);
  }

  return result;
}

function extractFeatSpells(featData) {
  const result = {
    spells: [],
    cantrips: [],
    spellListAccess: [],
    details: [],
    grantedSpellLevels: {}
  };

  if (!featData) {
    return result;
  }

  const featName = featData.name || '';
  const desc = featData.description || '';

  if (featName === 'Fey Touched') {
    result.spells.push('Misty Step');
    result.details.push('Fey Touched grants Misty Step and one level 1 Divination or Enchantment spell');
    result.grantedSpellLevels.level1 = 1;
  }

  if (featName === 'Shadow Touched') {
    result.spells.push('Invisibility');
    result.details.push('Shadow Touched grants Invisibility and one level 1 Illusion or Necromancy spell');
    result.grantedSpellLevels.level1 = 1;
  }

  if (desc.includes('cantrip') || desc.includes('spell')) {
    extractSpellsFromDescription(desc, result);
  }

  if (featData.benefits) {
    featData.benefits.forEach(benefit => {
      if (benefit.type === 'spell') {
        const benefitDesc = benefit.description || '';
        extractSpellsFromDescription(benefitDesc, result);
      }
    });
  }

  return result;
}

function getSubclassSpells(classData, subclassName, charLevel) {
  const spells = [];

  if (!classData || !subclassName) {
    return spells;
  }

  // 2024 majors format: {name, level} - used by Druid circles
  if (classData.majors) {
    const major = classData.majors.find(
      m => m.name === subclassName || m.index === subclassName.toLowerCase()
    );
    if (major && major.spells) {
      major.spells.forEach(entry => {
        const spellName = entry.name || (entry.spell && entry.spell.name);
        if (!spellName) return;
        const spellLevel = entry.level || 1;
        if (charLevel >= spellLevel) {
          spells.push(spellName);
        }
      });
    }
    return spells;
  }

  // 5e subclasses format: {spell: {name}, prerequisites: [{type: 'level', name: '...'}]}
  if (!classData.subclasses) {
    return spells;
  }

  const subclass = classData.subclasses.find(
    s => s.name === subclassName || s.index === subclassName.toLowerCase()
  );

  if (!subclass || !subclass.spells) {
    return spells;
  }

  subclass.spells.forEach(entry => {
    if (!entry.spell || !entry.spell.name) return;

    const prereqs = entry.prerequisites || [];
    let allowedAtLevel = 1;

    prereqs.forEach(prereq => {
      if (prereq.type === 'level') {
        const match = (prereq.name || prereq.index || '').match(/(\d+)/);
        if (match) {
          allowedAtLevel = Math.max(allowedAtLevel, parseInt(match[1], 10));
        }
      }
    });

    if (charLevel >= allowedAtLevel) {
      spells.push(entry.spell.name);
    }
  });

  return spells;
}

async function collectClassSpells(className, subclassName, charLevel, version) {
  const spells = [];
  const classes = await loadClassData(version);
  const classData = classes.find(c => c.name === className || c.index === className.toLowerCase());

  if (classData && subclassName) {
    spells.push(...getSubclassSpells(classData, subclassName, charLevel));
  }

  if (className === 'Druid' && version === '2024') {
    spells.push('Speak with Animals');
  }

  return spells;
}

function resolveSubrace(races, raceData, subraceName, version) {
  if (version === '2024') {
    return (raceData && raceData.subraces ? raceData.subraces.find(s => s.name === subraceName) : null) || null;
  }

  const subraceMatch = races.find(r => r.name === subraceName || r.index === subraceName.toLowerCase());
  if (subraceMatch) {
    return subraceMatch;
  }
  return (raceData && raceData.subraces ? raceData.subraces.find(s => s.name === subraceName) : null) || null;
}

async function collectRaceSpells(raceName, subraceName, version, charLevel) {
  const cantrips = [];
  const spells = [];
  const races = await loadRaceData(version);
  const raceData = races.find(r => r.name === raceName || r.index === raceName.toLowerCase());

  if (raceData) {
    const raceResult = extractRaceSpells(raceData, version, charLevel);
    cantrips.push(...raceResult.cantrips);
    spells.push(...raceResult.spells);
  }

  if (subraceName) {
    const subraceData = resolveSubrace(races, raceData, subraceName, version);
    if (subraceData) {
      const subraceResult = extractSubraceSpells(subraceData, version, charLevel);
      cantrips.push(...subraceResult.cantrips);
      spells.push(...subraceResult.spells);
    }
  }

  return { cantrips, spells };
}

async function collectFeatSpells(selectedFeats, version) {
  const cantrips = [];
  const spells = [];
  const feats = await loadFeatData(version);

  selectedFeats.forEach(featName => {
    const featData = feats.find(f => f.name === featName || f.index === featName.toLowerCase());
    if (featData) {
      const featResult = extractFeatSpells(featData);
      spells.push(...featResult.spells);
      cantrips.push(...featResult.cantrips);
    }
  });

  return { cantrips, spells };
}

function resolveSubclassName(formData) {
  return formData.class?.subclass?.name || formData.class?.major?.name;
}

export async function getPreSelectedSpells(formData) {
  if (!formData) return [];

  const version = formData.rules || '5e';
  const charLevel = parseInt(formData.level) || 1;

  const className = formData.class?.name;
  const subclassName = resolveSubclassName(formData);
  const raceName = formData.race?.name;
  const subraceName = formData.race?.subrace?.name;

  const classSpells = className ? await collectClassSpells(className, subclassName, charLevel, version) : [];
  const raceResult = raceName ? await collectRaceSpells(raceName, subraceName, version, charLevel) : { cantrips: [], spells: [] };
  const selectedFeats = formData.feats || [];
  const featResult = selectedFeats.length > 0 ? await collectFeatSpells(selectedFeats, version) : { cantrips: [], spells: [] };

  const allPreSelected = [
    ...classSpells,
    ...raceResult.spells,
    ...raceResult.cantrips,
    ...featResult.spells,
    ...featResult.cantrips,
  ];

  return [...new Set(allPreSelected)];
}
