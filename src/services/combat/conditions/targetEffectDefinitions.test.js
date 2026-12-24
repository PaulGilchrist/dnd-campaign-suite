// @maintained-by-ai 2026-12-13
// Registry canon owner (#820 golden-once): TARGET_EFFECT_DEFINITIONS is imported by the
// entire conditions family, the engine dispatch census, the save-roll seams, and the GM
// manual-add UI (EffectAdder reads SOLELY from this registry). Dozens of consumer test
// lanes explicitly delegate registry bytes here ("golden owner targetEffectDefinitions.
// test.js"), so the full golden census IS the test: every key's label/icon/cls/group/
// fields/defaults pinned once. A data typo here propagates app-wide; the roster test is
// the intended friction for adding/removing an effect. Descriptions are long advisory
// prose — pinned non-empty with ticket-copy guard phrases for the ones consumers quote.
// getEffectAdvisory is NOT re-pinned here — the badge lane owns it
// (ConditionEffectBadges.save-lapsed-advisory.test.jsx). Bucket write mechanics
// (deleteRuntimeKey eviction, row normalization, skipSync forwarding) are owned by
// targetEffectsBucket.test.js; the register lane below pins only merge semantics +
// the setRuntimeValue arg tuple.
// Census re-verified 2026-12-13 programmatically against the live module: 139 defs,
// zero shape drift, castArmedSaves set {grease, sleet_storm, stinking_cloud, web}
// and group set match. S287 (2026-12-23) added ONE def — 'hidden' (the 2014
// Hide-check state Magical Ambush keys on; owner ruling Decision 2 "model it")
// → 140 defs, group set unchanged.
// Trim 2026-12-13: merged the empty-[]/null store register rows (identical `|| []`
// fallback path); dropped 3 abilitySaveDisadvantageActive rows whose branch a sibling
// row already pins (lowercase-saveType fold, worded-ability mismatch, '' saveType
// guard). Mock factory completed with deleteRuntimeKey (bucket module import surface).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TARGET_EFFECT_DEFINITIONS, getEffectDefinition, registerTargetEffect, getActiveTargetEffect, abilitySaveDisadvantageActive } from './targetEffectDefinitions.js';

// Mock surface = the bucket module's full import of useRuntimeState
// (registerTargetEffect writes through writeTargetEffectsBucket, which also
// imports deleteRuntimeKey — kept here so the mock never drifts stale).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// Golden census: [effect, label, icon, cls, group, fields, defaults] — verbatim bytes.
// Adding/removing an effect MUST update this table (roster test fails otherwise), which
// is the intended friction of the #820 golden-once mandate.
const CENSUS = [
  ['slasher_enhanced_critical', 'Slasher Crit: Attacks Disadv', 'fa-arrow-down', 'effect-disadvantage', 'Attack', ['source']],
  ['disadvantage_next_attack', 'Disadv On Next Attack Roll', 'fa-arrow-down', 'effect-disadvantage', 'Attack', ['source']],
  ['concentration_disadvantage', 'Concentration Disadv', 'fa-arrow-down', 'effect-disadvantage', 'Saves & Checks', ['source']],
  ['goad', 'Goad', 'fa-bullseye', 'effect-disadvantage', 'Attack', ['source']],
  ['next_attack_bonus', 'Next Attack +N Bonus', 'fa-bullseye', 'effect-target-adv', 'Attack', ['source', 'value'], { value: 5 }],
  ['next_attack_advantage', 'Next Attack Advantage', 'fa-arrow-up', 'effect-target-adv', 'Attack', ['source']],
  ['distracting_strike_advantage', 'Next Attack Adv vs Target', 'fa-arrow-up', 'effect-target-adv', 'Attack', ['source']],
  ['marked_as_prey', 'Marked as Prey', 'fa-crosshairs', 'effect-buff', 'Attack', ['source']],
  ['pesky_swarm', 'Pesky Swarm', 'fa-bug', 'effect-disadvantage', 'Attack', ['source']],
  ['disadvantage_attack_rolls', 'Attacks Disadv Until Source\'s Next Turn', 'fa-arrow-down', 'effect-disadvantage', 'Attack', ['source']],
  ['reckless_attack', 'Reckless Attack', 'fa-shield-halved', 'effect-buff', 'Attack', ['source']],
  ['taunting_step', 'Taunted', 'fa-wand-sparkles', 'effect-disadvantage', 'Attack', ['source']],
  ['thri_kreen_bite_poison', 'Poisoned', 'fa-disease', 'effect-debuff', 'Attack', ['source', 'dc', 'saveType']],
  ['burning', 'Burning', 'fa-fire', 'effect-debuff', 'Defensive', ['source']],
  ['no_healing', "Can't Regain Hit Points", 'fa-heart-circle-xmark', 'effect-debuff', 'Defensive', ['source']],
  ['cannot_make_opportunity_attacks', 'Cannot Make Opportunity Attacks', 'fa-ban', 'effect-cannot-act', 'Defensive'],
  ['constrict_grapple', 'Constrict', 'fa-hand-fist', 'effect-debuff', 'Defensive', ['source', 'dc']],
  ['dodge', 'Disadvantage on attacks', 'fa-shield-halved', 'effect-target-disadv', 'Defensive'],
  ['escape_the_horde', 'Escape the Horde', 'fa-shield-halved', 'effect-target-disadv', 'Defensive', ['source']],
  ['frightful_presence_immunity', 'FP Immunity', 'fa-shield-halved', 'effect-buff', 'Defensive', ['source']],
  ['frightful_presence', 'Frightful Presence', 'fa-skull', 'effect-debuff', 'Defensive', ['source']],
  ['gaze_immunity', 'Gaze Immunity', 'fa-eye-slash', 'effect-buff', 'Defensive', ['source']],
  ['hidden', 'Hidden', 'fa-user-ninja', 'effect-buff', 'Defensive', ['source']],
  ['infernal_wound', 'Infernal Wound', 'fa-droplet', 'effect-debuff', 'Defensive', ['source', 'dc', 'bleedDie'], { bleedDie: '1d10' }],
  ['ink_cloud', 'Ink Cloud', 'fa-smog', 'effect-debuff', 'Defensive', ['source']],
  ['multiattack_defense', 'Multiattack Defense', 'fa-shield-halved', 'effect-target-disadv', 'Defensive', ['source']],
  ['no_action_and_bonus_action', 'No Actions or Bonus Actions', 'fa-ban', 'effect-cannot-act', 'Defensive', ['source']],
  ['no_opportunity_attacks', 'No Opportunity Attacks', 'fa-ban', 'effect-cannot-act', 'Defensive'],
  ['no_reactions', 'No Reactions', 'fa-ban', 'effect-cannot-act', 'Defensive'],
  ['protection', 'Protection', 'fa-shield-halved', 'effect-target-disadv', 'Defensive', ['source']],
  ['rapport_spores', 'Telepathic Rapport (Rapport Spores)', 'fa-comment-dots', 'effect-buff', 'Defensive', ['source']],
  ['ability_score_drain', 'Ability Score Drain', 'fa-arrow-down', 'effect-debuff', 'Saves & Checks', ['ability', 'source']],
  ['hp_max_reduce', 'HP Max Reduced', 'fa-heart-crack', 'effect-debuff', 'Saves & Checks', ['source']],
  ['advantage_abilities', 'Adv Check', 'fa-hand', 'effect-buff', 'Saves & Checks', ['source']],
  ['advantage_attacks', 'Adv', 'fa-arrow-up', 'effect-buff', 'Saves & Checks', ['source']],
  ['advantage_saves', 'Adv Save', 'fa-shield-halved', 'effect-buff', 'Saves & Checks', ['source']],
  ['bane_penalty', 'Bane (-1d4)', 'fa-shield-halved', 'effect-disadvantage', 'Saves & Checks', ['source', 'dc', 'displayLabel'], { dc: 15, displayLabel: 'Bane' }],
  ['giggling_magic_debuff', 'Giggling Magic (-1d6)', 'fa-face-laugh-squint', 'effect-disadvantage', 'Saves & Checks', ['source', 'displayLabel'], { displayLabel: 'Giggling Magic' }],
  ['weakening_breath', 'Weakening Breath', 'fa-hand-fist', 'effect-disadvantage', 'Saves & Checks', ['source', 'dc', 'saveType', 'damageSubtractDie'], { damageSubtractDie: '1d6' }],
  ['hex_ability_check_disadvantage', 'Check Disadv', 'fa-shield', 'effect-disadvantage', 'Saves & Checks', ['ability', 'source'], { ability: 'wis' }],
  ['dex_save_disadvantage', 'DEX Save Disadv', 'fa-shield', 'effect-disadvantage', 'Saves & Checks'],
  ['disadvantage_perception_checks', 'Perception Disadv', 'fa-eye-slash', 'effect-disadvantage', 'Saves & Checks'],
  ['hex_save_disadvantage', 'Save Disadv', 'fa-shield', 'effect-disadvantage', 'Saves & Checks', ['ability', 'source'], { ability: 'wis' }],
  ['ability_save_disadvantage', 'Save Disadv (Ability)', 'fa-shield', 'effect-disadvantage', 'Saves & Checks', ['ability', 'source']],
  ['disadvantage_on_next_save', 'Save Disadv (Next)', 'fa-shield', 'effect-disadvantage', 'Saves & Checks', ['source']],
  ['sleep_staged', 'Sleep', 'fa-moon', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['paralyzing_staged', 'Paralyzing Breath', 'fa-bolt', 'effect-debuff', 'Spells', ['source', 'dc', 'saveType']],
  ['petrifying_bite_staged', 'Petrifying Bite', 'fa-diamond', 'effect-debuff', 'Spells', ['source', 'dc', 'saveType']],
  ['tashas_hideous_laughter', "Tasha's Hideous Laughter", 'fa-music', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['forcecage', 'Forcecage', 'fa-dungeon', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['protection_from_evil_and_good', 'Protection from Evil and Good', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['protection_from_poison', 'Protection from Poison', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['maze', 'Maze', 'fa-dungeon', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['confusion', 'Confused', 'fa-circle-notch', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['banishment', 'Banishment', 'fa-door-open', 'effect-debuff', 'Spells', ['source']],
  ['banished_demiplane', 'Banished (Demiplane)', 'fa-door-open', 'effect-debuff', 'Spells', ['source']],
  ['holy_aura', 'Holy Aura', 'fa-sun', 'effect-buff', 'Spells', ['source']],
  ['antimagic_field', 'Antimagic Field', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['aura_of_life', 'Aura of Life', 'fa-heart-pulse', 'effect-buff', 'Spells', ['source']],
  ['aura_of_purity', 'Aura of Purity', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['aura_of_vitality', 'Aura of Vitality', 'fa-heart-pulse', 'effect-buff', 'Spells', ['source']],
  ['barkskin', 'Barkskin', 'fa-tree', 'effect-buff', 'Spells', ['source']],
  ['blur', 'Blur', 'fa-eye-slash', 'effect-target-disadv', 'Spells', ['source']],
  ['beacon_of_hope', 'Beacon of Hope', 'fa-heart-pulse', 'effect-buff', 'Spells', ['source']],
  ['bless_bonus', 'Bless (+1d4)', 'fa-hands', 'effect-bless', 'Spells', ['source']],
  ['calm_emotions', 'Calm Emotions', 'fa-hand-holding-heart', 'effect-buff', 'Spells', ['source']],
  ['indifferent', 'Indifferent (Calm Emotions)', 'fa-handshake', 'effect-neutral', 'Spells', ['source']],
  ['circle_of_power', 'Circle of Power', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['clairvoyant_combatant', 'Clairvoyant Combatant', 'fa-eye', 'effect-target-adv', 'Spells', ['source']],
  ['compelled_duel', 'Compelled Duel', 'fa-hand-fist', 'effect-disadvantage', 'Spells', ['source']],
  ['crown_of_madness', 'Crown of Madness', 'fa-crown', 'effect-charm', 'Spells', ['source']],
  ['death_strike', 'Death Strike', 'fa-skull', 'effect-auto-crit', 'Spells', ['source', 'dc'], { dc: 15 }],
  ['heroism', 'Heroism', 'fa-dragon', 'effect-buff', 'Spells', ['source']],
  ['death_ward', 'Death Ward', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['enhance_ability', 'Enhance Ability', 'fa-hand', 'effect-buff', 'Spells', ['ability', 'source'], { ability: 'STR' }],
  ['bolstered', 'Bolstered', 'fa-shield-heart', 'effect-buff', 'Spells', ['source']],
  ['bolster_advantage', 'Bolstered (Advantage on D20 Tests)', 'fa-arrow-up', 'effect-buff', 'Spells', ['source']],
  ['enlarged', 'Enlarged', 'fa-up-right-and-down-left-from-center', 'effect-buff', 'Spells', ['source']],
  ['ethereal', 'Ethereal', 'fa-ghost', 'effect-buff', 'Spells', ['source']],
  ['disguised', 'Disguised', 'fa-user-secret', 'effect-buff', 'Spells', ['source']],
  ['invisible', 'Invisible', 'fa-eye-slash', 'effect-buff', 'Spells', ['source']],
  ['eye_ray_paralyzed', 'Eye Ray: Paralyzed', 'fa-bolt', 'effect-debuff', 'Spells', ['source', 'dc', 'saveType']],
  ['eye_ray_petrifying', 'Eye Ray: Petrifying', 'fa-hand', 'effect-debuff', 'Spells', ['source', 'dc', 'saveType']],
  ['faerie_fire', 'Faerie Fire', 'fa-fire', 'effect-debuff', 'Spells', ['source']],
  ['flesh_to_stone', 'Flesh to Stone', 'fa-dungeon', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['foresight', 'Foresight', 'fa-eye', 'effect-target-adv', 'Spells', ['source']],
  ['globe_barrier', 'Globe of Invulnerability', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['ottos_irresistible_dance', "Otto's Irresistible Dance", 'fa-music', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['regenerate', 'Regenerate', 'fa-heart-pulse', 'effect-buff', 'Spells', ['source']],
  ['resistance_damage_reduction', 'Resistance', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['resistance_save_bonus', 'Resistance (Save Bonus)', 'fa-shield-halved', 'effect-buff', 'Spells', ['source']],
  ['ray_of_enfeeble_debuff', 'Ray of Enfeeblement', 'fa-hand-fist', 'effect-disadvantage', 'Spells', ['source']],
  // fixpass#1276 (S247 FACE 1): the 2014 RoE attack face (PHB p.269 half-damage
  // rider + end-of-turn CON save) — the B1-3 same-spell-second-face precedent;
  // census +1 (the golden bytes transcribed verbatim from the live module).
  ['ray_of_enfeeble_half_damage', 'Ray of Enfeeblement (Half Damage)', 'fa-hand-fist', 'effect-disadvantage', 'Spells', ['source']],
  ['resilient_sphere', 'Resilient Sphere', 'fa-circle', 'effect-debuff', 'Spells', ['source']],
  ['silenced', 'Silenced', 'fa-volume-xmark', 'effect-disadvantage', 'Spells', ['source']],
  ['starry_form', 'Starry Form', 'fa-star', 'effect-buff', 'Spells', ['source', 'constellation']],
  ['incite_rampage', 'Incited Rampage', 'fa-fire', 'effect-buff', 'Spells', ['source']],
  ['redirect_attack', 'Redirected Attack', 'fa-right-left', 'effect-buff', 'Spells', ['source']],
  ['summoned', 'Summoned', 'fa-hand-sparkles', 'effect-summoned', 'Spells', ['source']],
  // THEME 3 (owner ruling 2026-12-21 — Symbol build): the three glyph te keys
  // (census 140 → 143; golden bytes transcribed verbatim from the live module).
  ['symbol_discord', 'Symbol: Discord', 'fa-comments', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['symbol_hopelessness', 'Symbol: Hopelessness', 'fa-heart-crack', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['symbol_insanity', 'Symbol: Insanity', 'fa-brain', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['wild_shape', 'Wild Shape (Beast Form)', 'fa-paw', 'effect-buff', 'Spells', ['source', 'beastName']],
  ['polymorph', 'Polymorph', 'fa-paw', 'effect-buff', 'Spells', ['source', 'beastName']],
  ['true_polymorph', 'True Polymorph', 'fa-paw', 'effect-buff', 'Spells', ['source', 'beastName', 'mode']],
  ['animal_shapes', 'Animal Shapes', 'fa-paw', 'effect-buff', 'Spells', ['source', 'beastName']],
  ['shapechange', 'Shapechange', 'fa-paw', 'effect-buff', 'Spells', ['source', 'formName']],
  ['object_transform', 'True Polymorph (Object)', 'fa-gem', 'effect-debuff', 'Spells', ['source', 'objectType']],
  ['pass_without_trace_bonus', 'Pass Without Trace', 'fa-wind', 'effect-target-adv', 'Spells', ['source', 'value'], { value: 10 }],
  ['imprisonment', 'Imprisonment', 'fa-dungeon', 'effect-debuff', 'Spells', ['source', 'value']],
  ['prismatic_spray_indigo', 'Prismatic Spray (Indigo)', 'fa-eye', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['prismatic_spray_violet', 'Prismatic Spray (Violet)', 'fa-door-open', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['sanctuary', 'Sanctuary', 'fa-shield-halved', 'effect-buff', 'Spells', ['source', 'dc']],
  ['grease', 'Grease (Zone)', 'fa-oil-can', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['sleet_storm', 'Sleet Storm', 'fa-snowflake', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['stinking_cloud', 'Stinking Cloud', 'fa-smog', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['warding_bond', 'Warding Bond', 'fa-ring', 'effect-buff', 'Spells', ['source']],
  // LANE WW1 (W-WALK owner sanction 2026-11-30): gaseous cloud-form mirror —
  // golden bytes transcribed verbatim from the live module (intended friction
  // of the #820 golden-once mandate; census 136 → 137).
  ['wind_walk', 'Wind Walk (Cloud Form)', 'fa-wind', 'effect-buff', 'Spells', ['source']],
  // LANE WW2 (owner dispatch 2026-11-30): staged revert + descent markers —
  // golden bytes transcribed verbatim from the live module (census 137 → 139).
  ['wind_walk_revert', 'Wind Walk (Reverting)', 'fa-arrows-rotate', 'effect-neutral', 'Spells', ['source', 'direction']],
  ['wind_walk_descent', 'Wind Walk (Descending)', 'fa-angle-down', 'effect-neutral', 'Spells', ['source']],
  ['web', 'Web', 'fa-spider', 'effect-debuff', 'Spells', ['source', 'dc']],
  ['whirlwind', 'Whirlwind (Zone)', 'fa-hurricane', 'effect-debuff', 'Spells', ['source', 'dc', 'saveType']],
  ['lair_dream_plane', 'Dream Plane (Lair)', 'fa-cloud-moon', 'effect-debuff', 'Lair', ['source']],
  ['lair_darkness', 'Magical Darkness (Lair)', 'fa-moon', 'effect-debuff', 'Lair', ['source']],
  ['lair_insect_cloud', 'Insect Cloud (Lair)', 'fa-bug', 'effect-debuff', 'Lair', ['source', 'dc']],
  ['lair_sand_cloud', 'Sand Cloud (Lair)', 'fa-smog', 'effect-debuff', 'Lair', ['source', 'dc']],
  ['lair_fog_cloud', 'Fog Cloud (Lair)', 'fa-smog', 'effect-debuff', 'Lair', ['source']],
  ['lair_spike_growth', 'Stone Spikes (Lair)', 'fa-mountain', 'effect-debuff', 'Lair', ['source']],
  ['lair_slimy_ground', 'Slimy Ground (Lair)', 'fa-hand-dots', 'effect-debuff', 'Lair', ['source']],
  ['lair_spectral_eyes', 'Spectral Eyes and Tentacles (Lair)', 'fa-eye', 'effect-debuff', 'Lair', ['source']],
  ['lair_mud', 'Liquid Mud (Lair)', 'fa-water', 'effect-debuff', 'Lair', ['source', 'dc']],
  ['lair_volcanic_gas', 'Volcanic Gas (Lair)', 'fa-smog', 'effect-debuff', 'Lair', ['source', 'dc']],
  ['ac_penalty', 'AC Penalty', 'fa-shield-halved', 'effect-disadvantage', 'Movement', ['source', 'value'], { value: 2 }],
  ['attached', 'Attached', 'fa-circle-dot', 'effect-debuff', 'Movement', ['source']],
  ['branches_of_the_tree_teleport', 'Tree-Branch Teleport', 'fa-tree', 'effect-neutral', 'Movement', ['source', 'value'], { value: 5 }],
  ['frozen_grip', 'Frozen Grip', 'fa-snowflake', 'effect-debuff', 'Movement', ['source', 'value'], { value: 10 }],
  ['falling', 'Falling', 'fa-person-falling', 'effect-debuff', 'Movement', ['value'], { value: 10 }],
  ['push', 'Pushed', 'fa-hand', 'effect-debuff', 'Movement', ['source', 'value'], { value: 10 }],
  ['speed_half', 'Speed Halved', 'fa-gauge-high', 'effect-debuff', 'Movement', ['source']],
  ['speed_zero', 'Speed 0', 'fa-gauge-simple', 'effect-speed-zero', 'Movement', ['source']],
  ['speed_reduction', 'Speed Reduced', 'fa-minus', 'effect-speed-zero', 'Movement', ['source', 'value'], { value: 10 }],
  ['telekinetic_movement', 'Telekinetic Moved', 'fa-hand', 'effect-neutral', 'Movement', ['source', 'value'], { value: 30 }],
  ['teleport_swap_with_illusion', 'Illusion Swap', 'fa-arrows-rotate', 'effect-neutral', 'Movement', ['source', 'value'], { value: 30 }],
  ['warping_implosion_teleport', 'Warping Implosion', 'fa-arrow-right-arrow-left', 'effect-neutral', 'Movement', ['source', 'value'], { value: 120 }],
  ['pulled_toward', 'Pulled Toward', 'fa-arrows-to-circle', 'effect-debuff', 'Movement', ['source', 'value'], { value: 5 }],
];

describe('TARGET_EFFECT_DEFINITIONS golden census (#820)', () => {
  it.each(CENSUS)('te "%s" is golden', (effect, label, icon, cls, group, fields, defaults) => {
    const def = getEffectDefinition(effect);
    expect(def).toBeDefined();
    const { description, castArmedSaves, ...shape } = def;
    expect(typeof description).toBe('string');
    expect(description.length).toBeGreaterThan(0);
    // Exact shape: no missing, extra, or drifted property beyond description
    // and the castArmedSaves zone hint flag (whose member census is pinned below).
    expect(shape).toEqual({ effect, label, icon, cls, group, fields, defaults });
    expect(castArmedSaves === true || castArmedSaves === undefined).toBe(true);
  });

  it('castArmedSaves is stamped on exactly the four cast-armed zone defs', () => {
    // EffectAdder renders its "manual add marks the zone" hint from this flag;
    // grease/sleet_storm/stinking_cloud/web are the recurring-turn-start-save
    // zones whose saves are armed only by the cast lane (tracker seed).
    expect(TARGET_EFFECT_DEFINITIONS.filter(d => d.castArmedSaves).map(d => d.effect).sort())
      .toEqual(['grease', 'sleet_storm', 'stinking_cloud', 'web']);
  });

  it('roster is exactly the golden census — no additions, removals, or duplicates', () => {
    const keys = TARGET_EFFECT_DEFINITIONS.map((d) => d.effect);
    expect(keys).toHaveLength(CENSUS.length);
    expect([...keys].sort()).toEqual(CENSUS.map((row) => row[0]).sort());
    expect([...new Set(keys)]).toHaveLength(CENSUS.length);
    // Groups stay within the authored picker set.
    expect([...new Set(TARGET_EFFECT_DEFINITIONS.map((d) => d.group))].sort())
      .toEqual(['Attack', 'Defensive', 'Lair', 'Movement', 'Saves & Checks', 'Spells']);
  });

  it('golden rows are self-consistent: fa- icons, effect- cls, defaults keys declared in fields', () => {
    for (const [effect, , icon, cls, , fields, defaults] of CENSUS) {
      expect(icon, effect).toMatch(/^fa-/);
      expect(cls, effect).toMatch(/^effect-/);
      for (const key of Object.keys(defaults || {})) {
        expect(fields, `${effect}.${key}`).toContain(key);
      }
    }
  });

  it('rendered descriptions carry no §-nomenclature or engine-internal vocabulary (#616 register)', () => {
    // #616 register (c8e8ee73c precedent): rendered registry copy states the
    // operational clause + the (GM-enforced) idiom only — §-markers / "in-engine"
    // / "not parsed" / model-absence framing lives SOLELY in the source comments
    // (repo idiom: dev-facing §-nomenclature STAYS). Repo-wide falsifier over
    // every def's description — this file is the canonical registry owner, so one
    // pass guards all defs including the rewritten rapport_spores/bolster_advantage/
    // enlarged/ethereal/disguised/invisible/incite_rampage/redirect_attack/
    // frozen_grip/falling entries. Copy-only law: shape pins above stay untouched.
    // #633 extension: the unhyphenated "in this engine" model-absence form
    // (the lair_darkness class) joins the ban — the 8 descriptions carrying it
    // were rewritten in the same register idiom in the same change.
    for (const def of TARGET_EFFECT_DEFINITIONS) {
      expect(def.description, def.effect).not.toMatch(/§|in-engine|in this engine|not parsed/i);
    }
  });
});

// Advisory prose guards for copy consumers quote verbatim (badges, modals, tickets).
// Full-byte description ownership stays in the consumer lanes that render them.
describe('description copy guards', () => {
  it.each([
    ['concentration_disadvantage', ['Disadvantage on saving throws to maintain Concentration']],
    ['no_healing', ["can't regain Hit Points"]],
    ['indifferent', ['GM-enforced advisory', 'takes damage']],
    ['rapport_spores', ['telepathy', 'GM-enforced']],
    ['attached', ["2d4) Necrotic damage at the start of each of the stirge's turns", '5 feet of movement', 'can detach it as an action', 'Darkmantle: Speed 0, moves with the target', 'DC 13 Strength (Athletics) action']],
    ['frozen_grip', ['Speed is reduced by N feet', "can't take Reactions", 'move or take one action on its turn, not both', 'GM-enforced']],
    ['pulled_toward', ['pulled N feet straight toward the source', 'GM-enforced']],
    // #8B (owner ruling, SESSION 29 handoff :2096): edition-neutral floor copy —
    // the runtime floor follows the CASTER's rules field (resolveBarkskinAcFloor),
    // the registry has no ruleset signal, so the description names BOTH editions.
    ['barkskin', ["Target's AC can't be lowered below Barkskin's floor — 16 in 2014, 17 in 2024"]],
    // #952 (owner ruling 4.2, 2026-12-21): edition-aware copy — the Charmed
    // grant is 2024-only (ottosDanceHandler fix#37 book verify); the registry
    // names BOTH editions in the barkskin #8B idiom, never one as THE value.
    ['ottos_irresistible_dance', ['Its speed is 0', 'The 2024 spell also grants the Charmed condition; the 5e spell grants none']],
    // S300 re-audit (owner doctrine 2026-12-23): the 2014 DEX failure grants
    // PRONE ONLY (the turn-start CON save is the sole concentration-loss path —
    // SRD 5.1 + PHB errata V2.0); the 2024 text folds the loss into the DEX
    // failure. The registry names BOTH editions in the #8B idiom.
    ['sleet_storm', ['the 2024 spell grants the Prone condition and loss of Concentration', 'the 5e spell grants Prone only', 'CON save (DC indicated) at the start of its turn']],
  ])('te "%s" copy stays in force', (effect, phrases) => {
    const def = getEffectDefinition(effect);
    for (const phrase of phrases) {
      expect(def.description, `${effect}: ${phrase}`).toContain(phrase);
    }
  });

  it('#8B: the retired edition-blind "AC becomes 17" claim stays out of the barkskin copy', () => {
    // 5e's floor is 16 and 2024's is 17 — one edition's number must never be
    // re-asserted as THE value in ruleset-signal-less registry copy.
    expect(getEffectDefinition('barkskin').description).not.toContain('AC becomes 17');
  });

  it('#952: the retired unconditional "It has the Charmed condition" claim stays out of the Otto\'s copy', () => {
    // The 5e spell grants NO Charmed condition (ottosDanceHandler fix#37 book
    // verify 2026-12-20 — no initial save, speed_zero only); the edition-blind
    // grant claim must never return to ruleset-signal-less registry copy.
    expect(getEffectDefinition('ottos_irresistible_dance').description).not.toContain('It has the Charmed condition');
  });

  it('S300: the retired edition-blind "become Prone and lose Concentration" fold claim stays out of the Sleet Storm copy', () => {
    // The 2014 DEX failure grants PRONE ONLY (SRD 5.1 "On a failed save, it
    // falls prone"; the turn-start CON save — PHB errata V2.0 — is the sole
    // concentration-loss path); the 2024-only fold must never be re-asserted
    // as the edition-blind outcome in ruleset-signal-less registry copy.
    expect(getEffectDefinition('sleet_storm').description).not.toContain('become Prone and lose Concentration');
  });
});

// #633-f/u-1 per-site adjudication guards (2026-12-18): the out-of-guard-class
// model-absence residuals the adjudication rewrote stay rewritten. Clause-
// specific pins ONLY (the #634 semantic-inverse shape) — deliberately NOT a
// falsifier-regex extension (the #633 falsifier stays as-is per the dispatch;
// the adjudication decides per site, not the guard). The KEPT cadence
// divergences (fog_cloud/slimy_ground/spectral_eyes "advisory while
// enforcement is off") and the unfiled consumer siblings (indifferent /
// lair_sand_cloud / dream_plane contested-check) are NOT policed here.
describe('#633-f/u-1 adjudicated residuals', () => {
  it('the adjudicated consumer-absence framings stay out of every rendered description', () => {
    const banned = [
      'no auto-dismiss-on-recast consumer',
      'no turn-end zone-damage consumer exists',
      'no rescue-engine consumer',
      'no turn-start zone-save consumer',
      'rounds:1 matured',
      'legacy rounds:2',
    ];
    for (const def of TARGET_EFFECT_DEFINITIONS) {
      for (const phrase of banned) {
        expect(def.description, `${def.effect}: ${phrase}`).not.toContain(phrase);
      }
    }
  });

  it.each([
    ['lair_insect_cloud', ['takes the same damage again', 'engine-consumed at the turn-end seam when zones enforcement is on', 'GM-adjudicated while off']],
    ['lair_spike_growth', ['difficult terrain', 'Lasts until the dragon uses this lair action again or the dragon dies — GM-enforced']],
    ['lair_mud', ['restrained until freed by a DC 15 Strength check action — GM-enforced']],
    ['lair_volcanic_gas', ['starts its turn in the cloud repeats the save — GM-enforced']],
    ['lair_dream_plane', ['initiative count 20 on the next round', 'nearest-seam approximation rather than the RAW cadence', 'GM-enforced']],
  ])('te "%s" keeps its operational content after the adjudication', (effect, phrases) => {
    const def = getEffectDefinition(effect);
    for (const phrase of phrases) {
      expect(def.description, `${effect}: ${phrase}`).toContain(phrase);
    }
  });
});

// #674 model-absence sibling adjudication (2026-12-18): the three #640-F1
// same-class siblings the #633-f/u-1 block left unpoliced are ADJUDICATED at
// current bytes — all three confessions TRUE (indifferent: zero attitude
// consumers · dream_plane: zero contested-check consumers · sand_cloud: the
// rows author boolean repeat_save with no repeat_turn_end, so the H3
// zoneRepeatTurnEndService gate never arms — but the consumer INFRA exists,
// so the framing goes anyway: the copy must not imply the class is absent).
// All three get the #640 DROP-class rewrite: consumer-absence framing out of
// the rendered copy, operational content + the GM-enforced idiom kept,
// rationale in registry source comments (#616). The dream_plane cadence
// clause is #640's KEEP — untouched. Clause-specific banned phrases over the
// EXACT old clause strings (the #640 guard shape; the #633 falsifier stays
// byte-as-is — no vocabulary-wide extension), + operational-content
// toContain pins for the rewritten entries (clause-deletion mutants die on
// the pins). The indifferent handler-note twin (calmEmotionsHandler.js)
// rides its own exact-byte fixture pin in calmEmotionsHandler-effects.test.js.
describe('#674 model-absence siblings adjudicated', () => {
  it('the adjudicated consumer-absence framings stay out of every rendered description', () => {
    const banned = [
      'no attitude consumer',
      'no contested-check consumer',
      'no NPC turn-end zone-save consumer',
    ];
    for (const def of TARGET_EFFECT_DEFINITIONS) {
      for (const phrase of banned) {
        expect(def.description, `${def.effect}: ${phrase}`).not.toContain(phrase);
      }
    }
  });

  it.each([
    ['indifferent', ['Indifferent toward creatures it was hostile toward', 'GM-enforced advisory', 'Indifference ends if the target takes damage']],
    ['lair_dream_plane', ['Charisma check contested by the dragon', 'Reappearance placement is GM-enforced']],
    ['lair_sand_cloud', ['badge-click repeat save enforced for PCs', 'NPC turn-end auto-repeat and 1-minute expiry are GM-enforced']],
  ])('te "%s" keeps its operational content after the adjudication', (effect, phrases) => {
    const def = getEffectDefinition(effect);
    for (const phrase of phrases) {
      expect(def.description, `${effect}: ${phrase}`).toContain(phrase);
    }
  });
});

// W8(b) ruling (2026-12-18 — gated addendum 16 + SESSION 25 wave 8): lair_mud's
// sentence-2 cadence claim was VACUOUS per #640's engine-verified trace — no
// producer lane arms the te (registry-only; GM manual-add via EffectAdder), the
// zoneDurationClock guard REFUSES to cadence-clock mud-shaped durations
// ("bounded by re-cast"), and RAW's initiative-20 event is the HARDENING
// (Strength DC rises to 20), not a zone expiry. The copy restates the hardening
// + the re-cast-bounded duration. Banned pin over the EXACT old clause core (the
// #640 guard shape — deliberately NOT vocabulary-wide) kills the claim's return;
// content pins kill clause deletion.
describe('lair_mud W8(b) hardening restatement', () => {
  it('the vacuous cadence-clocked-expiry claim stays out of the description', () => {
    expect(getEffectDefinition('lair_mud').description)
      .not.toContain('initiative-20 expiry is cadence-clocked');
  });

  it('the restated hardening + re-cast-bounded duration stay in force', () => {
    const { description } = getEffectDefinition('lair_mud');
    expect(description).toContain('Lasts until the dragon uses this lair action again or the dragon dies');
    expect(description).toContain('the mud hardens and the Strength DC to work free rises to 20 — GM-enforced');
  });
});

describe('getEffectDefinition', () => {
  it('returns undefined for unknown/empty keys — honest lookup, no throw', () => {
    expect(getEffectDefinition('nonexistent_effect')).toBeUndefined();
    expect(getEffectDefinition('')).toBeUndefined();
    expect(getEffectDefinition(null)).toBeUndefined();
    expect(getEffectDefinition(undefined)).toBeUndefined();
  });
});

describe('registerTargetEffect', () => {
  const campaignName = 'test-campaign';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Full written-array + full setRuntimeValue arg-tuple pins (skipSync=true baked
  // in). The findIndex key is target+effect+source: the overwrite row pins all
  // three matching, the two append rows pin each mismatch conjunct (two casters'
  // resistances stack; one caster on two targets does not collapse).
  it.each([
    {
      name: 'creates a single-entry bucket on an empty or absent store',
      stored: null,
      call: ['Ally1', 'holy_aura', 'Paladin', undefined],
      expected: [{ target: 'Ally1', effect: 'holy_aura', source: 'Paladin', duration: 'concentration' }],
    },
    {
      name: 'same target+effect+source overwrites in place, extraProps replacing values',
      stored: [{ target: 'Ally1', effect: 'resistance_damage_reduction', source: 'Paladin', chosenType: 'Fire', duration: 'concentration' }],
      call: ['Ally1', 'resistance_damage_reduction', 'Paladin', { chosenType: 'Cold' }],
      expected: [{ target: 'Ally1', effect: 'resistance_damage_reduction', source: 'Paladin', chosenType: 'Cold', duration: 'concentration' }],
    },
    {
      name: 'different target appends, preserving the existing entry',
      stored: [{ target: 'Ally1', effect: 'holy_aura', source: 'Paladin', duration: 'concentration' }],
      call: ['Ally2', 'holy_aura', 'Paladin', undefined],
      expected: [
        { target: 'Ally1', effect: 'holy_aura', source: 'Paladin', duration: 'concentration' },
        { target: 'Ally2', effect: 'holy_aura', source: 'Paladin', duration: 'concentration' },
      ],
    },
    {
      name: 'different source appends its own entry with extraProps passed through',
      stored: [{ target: 'Ally1', effect: 'resistance_damage_reduction', source: 'Cleric', chosenType: 'Fire', duration: 'concentration' }],
      call: ['Ally1', 'resistance_damage_reduction', 'Paladin', { chosenType: 'Cold' }],
      expected: [
        { target: 'Ally1', effect: 'resistance_damage_reduction', source: 'Cleric', chosenType: 'Fire', duration: 'concentration' },
        { target: 'Ally1', effect: 'resistance_damage_reduction', source: 'Paladin', chosenType: 'Cold', duration: 'concentration' },
      ],
    },
  ])('$name', ({ stored, call, expected }) => {
    getRuntimeValue.mockReturnValue(stored);
    const [target, effect, source, extraProps] = call;
    registerTargetEffect(campaignName, target, effect, source, extraProps);
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expected, campaignName, true);
  });
});

describe('getActiveTargetEffect', () => {
  const campaignName = 'test-campaign';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the live te by target+key, null for misses and non-array stores', () => {
    const te = { target: 'Ally1', effect: 'concentration_disadvantage', source: 'Adult Black Dragon 1', duration: 'until_end_of_next_turn' };
    getRuntimeValue.mockReturnValue([te]);
    expect(getActiveTargetEffect(campaignName, 'Ally1', 'concentration_disadvantage')).toBe(te);
    // Read key is target+effect ONLY (asymmetric with the write key): a row
    // from any source is found — MA-0038 consumers must see whoever stamped it.
    const otherSourceTe = { ...te, source: 'Someone Else' };
    getRuntimeValue.mockReturnValue([otherSourceTe]);
    expect(getActiveTargetEffect(campaignName, 'Ally1', 'concentration_disadvantage')).toBe(otherSourceTe);
    getRuntimeValue.mockReturnValue([te]);
    expect(getActiveTargetEffect(campaignName, 'Ally2', 'concentration_disadvantage')).toBeNull();
    expect(getActiveTargetEffect(campaignName, 'Ally1', 'holy_aura')).toBeNull();
    getRuntimeValue.mockReturnValue(undefined);
    expect(getActiveTargetEffect(campaignName, 'Ally1', 'concentration_disadvantage')).toBeNull();
  });
});

// MA-1352 + CLA-107: ability-scoped save-disadvantage matcher truth table.
describe('abilitySaveDisadvantageActive', () => {
  const abilityTe = (over = {}) => ({
    target: 'Bandit 1',
    effect: 'ability_save_disadvantage',
    ability: 'int',
    source: 'Psychic Gray Ooze 1',
    duration: 'until_start_of_next_turn',
    ...over,
  });
  const hexTe = (over = {}) => ({
    target: 'Bandit 1',
    effect: 'hex_save_disadvantage',
    ability: 'DEX',
    source: 'HexWarlock',
    ...over,
  });

  it.each([
    ['full-word save type matches the int te', [abilityTe()], 'Bandit 1', 'Intelligence', true],
    ['uppercase abbreviation matches', [abilityTe()], 'Bandit 1', 'INT', true],
    ['other save type stays unaffected', [abilityTe()], 'Bandit 1', 'DEX', false],
    ['other target stays unaffected', [abilityTe()], 'Other 1', 'Intelligence', false],
    ['te without an ability never matches', [{ target: 'Bandit 1', effect: 'ability_save_disadvantage', source: 'X' }], 'Bandit 1', 'Intelligence', false],
    ['te with the wrong ability never matches', [abilityTe({ ability: 'dex' })], 'Bandit 1', 'Intelligence', false],
    // CLA-107: hex_save_disadvantage shares the matcher lane and stores the
    // chooser's UPPERCASE ability — one positive pins the key-list + case-fold;
    // saveType normalization and negatives are the equivalence classes pinned
    // by the abilityTe rows above (identical code path).
    ['CLA-107 hex folds its chosen ability (uppercase stored)', [hexTe()], 'Bandit 1', 'DEX', true],
    ['next_save te does not leak into the ability-scoped lane', [{ target: 'Bandit 1', effect: 'disadvantage_on_next_save', source: 'X' }], 'Bandit 1', 'Intelligence', false],
    ['empty te-list is inert', [], 'Bandit 1', 'Intelligence', false],
    ['undefined te-list is inert', undefined, 'Bandit 1', 'Intelligence', false],
    ['undefined saveType is inert', [abilityTe()], 'Bandit 1', undefined, false],
  ])('%s', (_name, targetEffects, target, saveType, expected) => {
    expect(abilitySaveDisadvantageActive(targetEffects, target, saveType)).toBe(expected);
  });
});
