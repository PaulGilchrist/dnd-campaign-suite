// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * LANE (family seam map in 2024-immunities.test.js header; 5e half opens in
 * ./5e-immunities.test.js, both cited never edited): addTraits/getTraits only —
 * racial trait categorization through the REAL getCategories('5e') binding and
 * the base → subrace.racial_traits merge. Other aspects live in 5e-race /
 * -senses / -resistances / -immunities / -racial-bonus; the 2024 mirror is
 * 2024-traits.test.js; generic categorizer routing/dedupe/null-skip is owned
 * by featureCategorizationUtils.test.js pure lane — not re-pinned here.
 *
 * MIRROR DELTAS vs 2024-traits (pinned, do not inherit 2024 claims):
 *  - getTraits THROWS TypeError on missing race (unchained playerStats.race
 *    .traits at 5e.js:122) — never the 2024 empty-envelope-on-{} contract.
 *  - NO runtime lineage channel: 5e.js has zero getRuntimeValue calls
 *    (verified on disk) — no mocks needed, fully deterministic.
 *  - subrace traits are read from subrace.racial_traits (5e.js:123-124),
 *    NOT subrace.traits — a subrace carrying only .traits contributes
 *    nothing, pinned as a negative here.
 *  - Stonecunning is a passive/no-automation row in 5e (2024: '1 bonus
 *    action'); Draconic Ancestry is NOT in the 5e characterAdvancement name
 *    list (2024 routes it there) — both pinned in the routing test below.
 *
 * DISK ANCHOR: public/data/races.json (re-verified 2026-12-11; 5e
 * Stonecunning migrated to an automation-free passive row 2026-11-30, owner
 * ruling W6=A). Routing is automation.casting_time-driven: Breath Weapon/
 * Half-Orc features '1 action', Fey Ancestry/Dwarven Resilience 'passive'
 * (→ specialActions: passive only reaches characterAdvancement for names in
 * that list). The active 5e name lists (actions ['Avenging Angel'], reactions
 * ['Bend Luck'], characterAdvancement ['Mystic Arcanum'], bonusActions [])
 * collide with NO races.json trait, so every non-timed race trait lands in
 * specialActions; featuresToIgnore is not read by categorizeFeatures at all.
 * There is no '1 reaction' casting_time anywhere in races.json.
 *
 * CONSUMERS (liveness): rules-actions.js:12 assigns getTraits output and folds
 * every lane into the player's action lists; raceTraits.js lives via rules.js —
 * so exact per-category membership, order, and the buildItemSummary envelope
 * (extra keys like index/proficiencies/trait_specific are dropped; automation
 * passes through) are the contract.
 *
 * #1916-FLAG (report-not-fix): raceRules.addTraits has no consumer outside
 * this module besides getTraits itself — a public export exercised only
 * through the getTraits lane here.
 */
import { describe, it, expect } from 'vitest';
import raceRules from './5e.js';

// public/data/races.json — Elf traits verbatim (Darkvision/Trance carry no
// automation; Fey Ancestry declares casting_time 'passive').
const ELF_DARKVISION = {
  index: 'darkvision',
  name: 'Darkvision',
  description: 'You have superior vision in dark and dim conditions. You can see in dim light within 60 feet of you as if it were bright light, and in darkness as if it were dim light. You cannot discern color in darkness, only shades of gray.',
  proficiencies: []
};
const ELF_FEY_ANCESTRY = {
  index: 'fey-ancestry',
  name: 'Fey Ancestry',
  description: 'You have advantage on saving throws against being charmed, and magic cannot put you to sleep.',
  proficiencies: [],
  automation: { type: 'conditional_advantage', target: 'saving_throw', condition: 'charmed', effect: 'advantage', casting_time: 'passive' }
};
const ELF_TRANCE = {
  index: 'trance',
  name: 'Trance',
  description: 'Elves do not need to sleep. Instead, they meditate deeply, remaining semiconscious, for 4 hours a day. (The Common word for such meditation is "trance.") While meditating, you can dream after a fashion; such dreams are actually mental exercises that have become reflexive through years of practice. After resting this way, you gain the same benefit that a human does from 8 hours of sleep.',
  proficiencies: []
};
// public/data/races.json — Elf > High Elf racial_traits (spell_options.from
// trimmed); the trait_specific payload must NOT reach the summary envelope.
const HIGH_ELF_CANTRIP = {
  index: 'high-elf-cantrip',
  name: 'High Elf Cantrip',
  description: 'You know one cantrip of your choice form the wizard spell list. Intelligence is your spellcasting ability for it.',
  proficiencies: [],
  trait_specific: { spell_options: { choose: 1, from: ['Light', 'Mage Hand'] } }
};

const emptyEnvelope = {
  actions: [],
  bonusActions: [],
  reactions: [],
  specialActions: [],
  characterAdvancement: []
};

// buildItemSummary projection (featureCategorizationUtils): exactly these
// five keys; extra disk keys are dropped, automation passes through.
const summary = (t) => ({
  name: t.name,
  level: null,
  description: t.description,
  details: undefined,
  automation: t.automation
});

describe('raceRules 5e - getTraits', () => {
  it('input contract: THROWS TypeError on missing race (unchained 5e.js:122 — never {} → envelope); traitsless race returns the exact empty envelope', () => {
    expect(() => raceRules.getTraits({})).toThrow(TypeError);
    expect(() => raceRules.getTraits({ name: 'Tester' })).toThrow(TypeError);
    // race present but traitsless is guarded downstream: exact empty envelope
    for (const input of [{ race: {} }, { race: { traits: [] } }]) {
      expect(raceRules.getTraits(input)).toEqual(emptyEnvelope);
    }
    // mirror delta: 2024-style lineage keys are inert here (no lineage channel)
    expect(raceRules.getTraits({ race: { lineage: 'High Elf' } })).toEqual(emptyEnvelope);
  });

  it('subrace lane: reads racial_traits ONLY (.traits inert), merges base-first with name-dedupe keeping the BASE entry; exact envelope drops extra disk keys', () => {
    const result = raceRules.getTraits({
      race: {
        traits: [
          { ...ELF_DARKVISION, description: 'Base darkvision' },
          ELF_FEY_ANCESTRY,
          ELF_TRANCE
        ],
        subrace: {
          name: 'High Elf',
          // 2024-shaped field: inert in 5e — the lane reads subrace.racial_traits only
          traits: [{ name: 'Wrong Field', description: 'must be ignored' }],
          racial_traits: [
            // synthetic duplicate — no disk subrace re-lists Darkvision
            { name: 'Darkvision', description: 'Subrace darkvision — must lose to base' },
            HIGH_ELF_CANTRIP
          ]
        }
      }
    });
    expect(result.specialActions.map((t) => t.name)).toEqual(['Darkvision', 'Fey Ancestry', 'Trance', 'High Elf Cantrip']);
    // exact envelope: base order preserved, subrace appended, dup dropped (the
    // survivor carries the BASE description — mergeCategorizedFeatures
    // uniqBy name, base first), Wrong Field absent, High Elf Cantrip verbatim
    // minus extra disk keys (trait_specific dropped, automation passes through).
    expect(result).toEqual({
      ...emptyEnvelope,
      specialActions: [
        { name: 'Darkvision', level: null, description: 'Base darkvision', details: undefined, automation: undefined },
        summary(ELF_FEY_ANCESTRY),
        summary(ELF_TRANCE),
        summary(HIGH_ELF_CANTRIP)
      ]
    });
  });

  it('real disk casting_time routes through the REAL 5e binding: Dwarf passive/no-automation rows → specialActions only (5e Stonecunning ≠ 2024 bonus action); Dragonborn "1 action" → actions (Draconic Ancestry ≠ 2024 characterAdvancement)', () => {
    // public/data/races.json — Dwarf: Stonecunning is a PASSIVE row with NO
    // automation key (W6=A migration 2026-11-30 — the 5e trait doubles
    // History checks, it never activated tremorsense); like un-timed
    // Darkvision and passive Dwarven Resilience it lands in specialActions,
    // and nothing routes to bonusActions (the 2024 ruleset makes Stonecunning
    // '1 bonus action').
    const dwarf = raceRules.getTraits({
      race: {
        traits: [
          ELF_DARKVISION,
          { index: 'dwarven-resilience', name: 'Dwarven Resilience', description: 'You have advantage on saving throws against poison, and you have resistance against poison damage.', proficiencies: [], automation: { type: 'conditional_advantage', target: 'saving_throw', condition: 'poison', effect: 'advantage', casting_time: 'passive' } },
          { index: 'stonecunning', name: 'Stonecunning', description: 'Whenever you make an Intelligence (History) check related to the origin of stonework, you are considered proficient in the History skill and add double your proficiency bonus to the check, instead of your normal proficiency bonus.', proficiencies: [] }
        ]
      }
    });
    expect(dwarf.specialActions.map((t) => t.name)).toEqual(['Darkvision', 'Dwarven Resilience', 'Stonecunning']);
    expect(dwarf.bonusActions).toEqual([]);
    expect(dwarf.actions).toEqual([]);

    // public/data/races.json — Dragonborn: Breath Weapon '1 action' → actions;
    // Draconic Ancestry (no automation, not in the 5e characterAdvancement
    // list ['Mystic Arcanum']) → specialActions — the 2024 list routes it to
    // characterAdvancement instead.
    const dragonborn = raceRules.getTraits({
      race: {
        traits: [
          { name: 'Draconic Ancestry', description: 'You have draconic ancestry. Choose one type of dragon from the Draconic Ancestry table.' },
          { name: 'Breath Weapon', description: 'You can use your action to exhale destructive energy.', automation: { type: 'save_attack', damage: '2d6', damageType: 'variable', saveType: 'DEX', saveDc: 'ability', shape: 'variable', uses: 1, recharge: 'short_rest', casting_time: '1 action' } }
        ]
      }
    });
    expect(dragonborn.actions.map((t) => t.name)).toEqual(['Breath Weapon']);
    expect(dragonborn.specialActions.map((t) => t.name)).toEqual(['Draconic Ancestry']);
    expect(dragonborn.characterAdvancement).toEqual([]);
  });
});
