import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { writeTargetEffectsBucket } from './targetEffectsBucket.js'

/**
 * @typedef {Object} TargetEffectDef
 * @property {string} effect - Unique key used in runtime store (te.effect value)
 * @property {string} label - Display name shown in UI
 * @property {string} description - What the effect actually does
 * @property {string} icon - Font Awesome icon class (e.g. 'fa-volume-xmark')
 * @property {string} cls - CSS class for badge color styling
 * @property {string} group - Category group for the picker UI
 * @property {string[]} [fields] - Extra config fields shown when selected: 'value', 'ability', 'source', 'dc'
 * @property {Object} [defaults] - Default values for config fields
 * @property {string} [sourceLabel] - Override label for the source field
 * @property {boolean} [castArmedSaves] - Recurring turn-start saves are armed only by the
 *   cast lane (which seeds the caster `_<prefix>_<source>` tracking key the turn-start
 *   consumer reads). A GM manual add only MARKS the zone (badge) — EffectAdder renders a
 *   hint from this flag so the inert-marker case is never silent.
 */

/** @type {TargetEffectDef[]} */
// IMPORTANT: Keep this array sorted alphabetically by label within each group.
// When adding a new effect, insert it in the correct alphabetical position.
const TARGET_EFFECT_DEFINITIONS = [
  // ── Attack ──────────────────────────────────────────────
  {
    // FT 2026-11-09: distinct picker labels for the three attack-disadvantage
    // te family — each label names its own discriminator (cause / one-shot
    // scope / duration) so they never read as near-duplicates. Keys are the
    // behavioral contract; labels are display-only.
    effect: 'slasher_enhanced_critical',
    label: 'Slasher Crit: Attacks Disadv',
    description: 'Target has Disadvantage on its own attack rolls until the start of the source\'s next turn (Slasher feat enhanced critical).',
    icon: 'fa-arrow-down',
    cls: 'effect-disadvantage',
    group: 'Attack',
    fields: ['source'],
  },
  {
    effect: 'disadvantage_next_attack',
    label: 'Disadv On Next Attack Roll',
    description: 'Disadvantage on the next attack roll.',
    icon: 'fa-arrow-down',
    cls: 'effect-disadvantage',
    group: 'Attack',
    fields: ['source'],
  },
  {
    // MA-0038: Adult Black Dragon Cloud of Insects failed-save clause —
    // Disadvantage on saving throws to maintain Concentration until the
    // end of the source's next turn (duration: until_end_of_next_turn).
    effect: 'concentration_disadvantage',
    label: 'Concentration Disadv',
    description: 'Disadvantage on saving throws to maintain Concentration until the end of the source\'s next turn.',
    icon: 'fa-arrow-down',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
    fields: ['source'],
  },
  {
    effect: 'goad',
    label: 'Goad',
    description: 'Attacks against creatures other than the goader have Disadvantage.',
    icon: 'fa-bullseye',
    cls: 'effect-disadvantage',
    group: 'Attack',
    fields: ['source'],
  },
  {
    effect: 'next_attack_bonus',
    label: 'Next Attack +N Bonus',
    description: 'The creature\'s next attack roll gains a bonus.',
    icon: 'fa-bullseye',
    cls: 'effect-target-adv',
    group: 'Attack',
    fields: ['source', 'value'],
    defaults: { value: 5 },
  },
  {
    effect: 'next_attack_advantage',
    label: 'Next Attack Advantage',
    description: 'The creature\'s next attack roll has Advantage.',
    icon: 'fa-arrow-up',
    cls: 'effect-target-adv',
    group: 'Attack',
    fields: ['source'],
  },
  {
    effect: 'distracting_strike_advantage',
    label: 'Next Attack Adv vs Target',
    description: 'The next attack roll against the target has Advantage.',
    icon: 'fa-arrow-up',
    cls: 'effect-target-adv',
    group: 'Attack',
    fields: ['source'],
  },
  {
    // MA-0275: Animal Lord "Marked as Prey (Hunter Only)" variant clause —
    // the LORD carries this te (sourced from itself) with vexTarget = the
    // save target; computeConditionEffects folds Advantage via the verified
    // vexTarget channel (CLA-341 Studied Attacks shape) only against that
    // target, until the start of the lord's next turn (rounds:2 clock).
    effect: 'marked_as_prey',
    label: 'Marked as Prey',
    description: 'Advantage on attack rolls against the marked target until the start of its next turn.',
    icon: 'fa-crosshairs',
    cls: 'effect-buff',
    group: 'Attack',
    fields: ['source'],
  },
  {
    // MA-0275: Animal Lord "Pesky Swarm (Sage Only)" variant clause — the
    // target has Disadvantage on attack rolls AND ability checks until the
    // end of its next turn. Distinct from disadvantage_next_attack (one-shot
    // next-attack-only, consumed on use) — the swarm persists on the clock.
    effect: 'pesky_swarm',
    label: 'Pesky Swarm',
    description: 'Disadvantage on attack rolls and ability checks until the end of its next turn.',
    icon: 'fa-bug',
    cls: 'effect-disadvantage',
    group: 'Attack',
    fields: ['source'],
  },
  {
    // MA-0542: Cyclops Oracle "Flash of Light" hit-clause — the target has
    // Disadvantage on attack rolls until the end of the cyclops's next turn.
    // Attack-only analogue of pesky_swarm (no ability-check leg); granted by
    // the hit_target_effect producer (applyHitClauseTargetEffect) anchored on
    // the cyclops (MA-0030/§38 anchor leg fires at its next turn start —
    // expiry-vs-RAW-end-of-turn is the accepted advisory residual).
    effect: 'disadvantage_attack_rolls',
    label: 'Attacks Disadv Until Source\'s Next Turn',
    description: 'Disadvantage on attack rolls until the end of the source\'s next turn.',
    icon: 'fa-arrow-down',
    cls: 'effect-disadvantage',
    group: 'Attack',
    fields: ['source'],
  },
  {
    effect: 'reckless_attack',
    label: 'Reckless Attack',
    description: 'Attacks have Advantage, but attack rolls against the creature also have Advantage.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Attack',
    fields: ['source'],
  },
  {
    effect: 'taunting_step',
    label: 'Taunted',
    description: 'Disadvantage on attack rolls against creatures other than the taunting source.',
    icon: 'fa-wand-sparkles',
    cls: 'effect-disadvantage',
    group: 'Attack',
    fields: ['source'],
  },
  {
    // MA-1584: Thri-Kreen Bite repeat-save te (first row-level repeat_save
    // .effect lane rider — generic MA-0048 arm grantRepeatSaveEffect arms it
    // on the failed save, turn-END consumer repeatSaveService.applyRepeatSaveTurnEnd
    // repeats the CON save (DC 11) while poisoned: success strips te + the
    // Poisoned condition, a fail keeps it. fail-by-5 Paralyzed rides the
    // canonical save_margin lane (MA-0639), not this te. No expiration clock —
    // the repeat save is the terminator (MA-0610 whirlwind byte-shape).
    effect: 'thri_kreen_bite_poison',
    label: 'Poisoned',
    description: 'Thri-Kreen venom: Poisoned for 1 minute; at the end of each of its turns the target repeats the CON save (DC indicated), ending the Poisoned condition on itself on a success. Fail by 5 or more also Paralyzed while poisoned (save_margin lane).',
    icon: 'fa-disease',
    cls: 'effect-debuff',
    group: 'Attack',
    fields: ['source', 'dc', 'saveType'],
  },

  // ── Defensive ──────────────────────────────────────────
  {
    // MA-0673: Elemental Cataclysm Clinging Flames — "Failure or Success: the
    // target starts burning". Registered so the badge renders and the GM can
    // add it from EffectAdder; there is no turn-start burn tick consumer in this
    // engine (applyTurnStartEffects has no burn phase), so the ongoing fire
    // damage is GM-enforced (advisory — removable badge).
    effect: 'burning',
    label: 'Burning',
    description: 'The target is burning. Any ongoing fire damage is GM-enforced.',
    icon: 'fa-fire',
    cls: 'effect-debuff',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    effect: 'no_healing',
    label: "Can't Regain Hit Points",
    description: 'The target can\'t regain Hit Points while this effect lasts (e.g. Aberrant Spirit Claw — until the start of the spirit\'s next turn). Healing via the canonical heal helpers is refused and logged.',
    icon: 'fa-heart-circle-xmark',
    cls: 'effect-debuff',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    // W-COND-OA #33 (owner ruling 2026-12-20 — the te-key SPLIT): the
    // DEFENDER-SIDE denial — the creature cannot make Opportunity Attacks.
    // The OA engine (opportunityTrigger.defenderBlockedReason) blocks a
    // defender's trigger on this key AND on the rider-lane
    // `noOpportunityAttacks` boolean field (owner ruling 4.7c 2026-12-21 —
    // the same strict predicate the conditionEffects display fold uses, so
    // the 'No OA' badge and the engine denial never diverge; the denial
    // rides the rider row's OWN effect key, so the block-check reads the
    // field beside this key). The mover-side "movement doesn't provoke"
    // denial is no_opportunity_attacks (Disengage family).
    effect: 'cannot_make_opportunity_attacks',
    label: 'Cannot Make Opportunity Attacks',
    description: 'The creature cannot make Opportunity Attacks.',
    icon: 'fa-ban',
    cls: 'effect-cannot-act',
    group: 'Defensive',
  },
  {
    // MA-1842: Apep Constrict ongoing grapple-damage rider te (granted by
    // the MA-0010 hit-clause producer in handlePlainDamage when the row
    // authors grapple_ongoing_damage + grappled lands). Recurring tick
    // consumer: constrictGrappleService via the turnStartEffects
    // pre-playerStats guard (MA-0367 infernal-wound / MA-0610 whirlwind
    // lineage) — PC AND monster victims tick alike. The tick stops with the
    // Grappled condition (badge escape save vs the stamped escape_dc, rest,
    // or GM removal) and when the grappler dies; ONE rounds:100 backstop
    // clock anchors the marker (§343) — removable badge × for early release.
    effect: 'constrict_grapple',
    label: 'Constrict',
    description: 'Constricted and Grappled: takes ongoing damage (dice and type indicated) at the start of each of its turns until released (escape via the Grappled badge save, DC indicated).',
    icon: 'fa-hand-fist',
    cls: 'effect-debuff',
    group: 'Defensive',
    fields: ['source', 'dc'],
  },
  {
    effect: 'dodge',
    label: 'Disadvantage on attacks',
    description: 'Attacks against the target have Disadvantage. The target has Advantage on Dexterity saving throws.',
    icon: 'fa-shield-halved',
    cls: 'effect-target-disadv',
    group: 'Defensive',
  },
  {
    effect: 'escape_the_horde',
    label: 'Escape the Horde',
    description: 'Attacks against the target have Disadvantage (Escape the Horde).',
    icon: 'fa-shield-halved',
    cls: 'effect-target-disadv',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    effect: 'frightful_presence_immunity',
    label: 'FP Immunity',
    description: 'Immune to the source creature\u2019s Frightful Presence for 24 hours (14,400 rounds at 1 round = 6 seconds; granted on a successful save or when the effect ends \u2014 a RAW out-of-combat immunity that persists across combats until a LONG rest (or GM adjudication)).',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    effect: 'frightful_presence',
    label: 'Frightful Presence',
    description: 'Frightened by the source\u2019s Frightful Presence — repeats the save at the end of each of its turns; a success ends the effect (Adult Blue Dracolich — authored 1 minute = 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).',
    icon: 'fa-skull',
    cls: 'effect-debuff',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    effect: 'gaze_immunity',
    label: 'Gaze Immunity',
    description: 'Immune to the source creature\u2019s gaze on a successful save (e.g. Abominable Yeti Chilling Gaze \u2014 1 hour).',
    icon: 'fa-eye-slash',
    cls: 'effect-buff',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    // S287 (owner ruling 2026-12-23, Decision 2 "model it"): the 2014
    // Hide-check state — "if you are hidden from a creature when you cast a
    // spell on it, the creature has disadvantage on any saving throw it makes
    // against the spell this turn" (2014 PHB Arcane Trickster Magical Ambush;
    // the 2024 ruleset keys the feature on the Invisible CONDITION instead, so
    // this key is the 5e/ruleset-discriminant face the resolver reads —
    // hiddenStateService.js). PER-OBSERVER: te.observers narrows the hidden
    // state to the listed creatures; observers absent/empty = hidden from ALL
    // (the GM EffectAdder convention — the picker carries no observers field).
    // The only engine consumer today is the Magical Ambush resolver + the
    // overlay-armed area-save fold; attack-roll advantage, Sneak Attack and
    // the book's reveal ends (seen / noise / attacking) are GM-enforced.
    // Class 5 (AGENTS.md duration law): no clock, no sweep seam — manual GM
    // removal only. Badge + EffectAdder door come from this registration.
    effect: 'hidden',
    label: 'Hidden',
    description: 'The creature is hidden (the 2014 Hide-check state — a successful Dexterity (Stealth) check against the observers\u2019 Passive Wisdom (Perception); distinct from the Invisible condition). Hidden from the creatures listed in observers, or from ALL creatures when no observer list is present (the GM picker convention). The 2014 Magical Ambush keys on this state; attack-roll advantage, Sneak Attack, and the reveal ends (seen, noise, attacking) are GM-enforced. Persists until manually removed.',
    icon: 'fa-user-ninja',
    cls: 'effect-buff',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    // MA-0367: Bearded Devil Infernal Glaive failed-save wound — the target
    // loses bleedDie (1d10) untyped Hit Points at the start of each of its
    // turns (turn-start tick consumer: infernalWoundService via
    // applyTurnStartEffects). Closes after 1 minute (rounds:10 clock), on any
    // healing (heal choke point strips te), or a DC 12 WIS (Medicine) action
    // (GM-advisory — removable badge).
    effect: 'infernal_wound',
    label: 'Infernal Wound',
    description: 'The wounded target loses 1d10 Hit Points at the start of each of its turns. The wound closes after 1 minute, after any Hit Points are restored to it, or after a DC 12 Wisdom (Medicine) action (GM-enforced).',
    icon: 'fa-droplet',
    cls: 'effect-debuff',
    group: 'Defensive',
    fields: ['source', 'dc', 'bleedDie'],
    defaults: { bleedDie: '1d10' },
  },
  {
    // MA-0813: Giant Octopus Ink Cloud reaction zone te (MA-0554 self-aura
    // seam — self-origin save-less zone row; the zone picker excludes the
    // caster). Cube shapes are not parsed (§62/§159): the 10-foot Cube is
    // modeled at its largest supported centered radius (5 ft) with the
    // shape/swim-move/dispel/underwater clauses advisory (GM-enforced).
    effect: 'ink_cloud',
    label: 'Ink Cloud',
    description: 'Heavily Obscured ink cloud (10-foot Cube centered on the octopus): vision through the ink is blocked — GM-enforced. Lasts 1 minute or until a strong current or similar effect disperses the ink (GM-enforced clock). The octopus moves up to its Swim Speed as it releases the ink (GM-enforced). Underwater trigger is GM-enforced.',
    icon: 'fa-smog',
    cls: 'effect-debuff',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    effect: 'multiattack_defense',
    label: 'Multiattack Defense',
    description: 'Attacks against the target have Disadvantage (Multiattack Defense).',
    icon: 'fa-shield-halved',
    cls: 'effect-target-disadv',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    effect: 'no_action_and_bonus_action',
    label: 'No Actions or Bonus Actions',
    description: 'The creature can\'t take an Action or a Bonus Action (e.g. while Poisoned by Stinking Cloud).',
    icon: 'fa-ban',
    cls: 'effect-cannot-act',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    // W-COND-OA #33 (owner ruling 2026-12-20 — the te-key SPLIT): this key is
    // the MOVER-SIDE denial — the Disengage family (Disengage action, Cunning
    // Action, Step of the Wind, Patient Defense, Escape Artist, Tactical
    // Shift, Evasive Footwork, Withdraw) stamps it ON THE MOVER: the
    // creature's movement doesn't provoke Opportunity Attacks. It NEVER
    // blocks the holder's own OAs when they later defend — the DEFENDER-SIDE
    // denial is the separate cannot_make_opportunity_attacks key below (the
    // OA engine's defenderBlockedReason reads only that key). The pre-split
    // overloading made every disengager's self-row block their own OA trigger.
    effect: 'no_opportunity_attacks',
    label: 'No Opportunity Attacks',
    description: 'The creature\'s movement doesn\'t provoke Opportunity Attacks (the Disengage action and effects that grant it). This does not prevent the creature from making its own Opportunity Attacks.',
    icon: 'fa-ban',
    cls: 'effect-cannot-act',
    group: 'Defensive',
  },
  {
    effect: 'no_reactions',
    label: 'No Reactions',
    description: 'The creature cannot take Reactions.',
    icon: 'fa-ban',
    cls: 'effect-cannot-act',
    group: 'Defensive',
  },
  {
    effect: 'protection',
    label: 'Protection',
    description: 'Attacks against the target have Disadvantage (Protection fighting style).',
    icon: 'fa-shield-halved',
    cls: 'effect-target-disadv',
    group: 'Defensive',
    fields: ['source'],
  },
  {
    // MA-1212: Myconid Adult Rapport Spores — save-less 30-ft emanation zone te
    // (MA-0043/MA-0595 Stifling Mortality byte-twin shape) armed by the ACTION-category
    // zone picker chip over the picker-selected creatures. No saving throw (RAW —
    // the MA-1071 DC0 decoy never arms the save lane), no damage, no roll. The
    // telepathy itself has no in-engine channel (§70-class): the te records the
    // grant; the INT≥2 / no-Construct-Elemental-Undead exclusion and the 1-hour
    // expiry are GM-enforced (the MA-0043 picker grant carries no addExpiration
    // clock — §165 residual, inherited not invented).
    effect: 'rapport_spores',
    label: 'Telepathic Rapport (Rapport Spores)',
    description: 'Affected by a myconid Rapport Spores emanation (30-foot radius, no save): the creature gains telepathy with the myconid with a range of 30 feet for 1 hour. Only creatures with an Intelligence score of 2 or higher that aren\'t Constructs, Elementals, or Undead are affected — eligibility and the 1-hour expiry are GM-enforced.',
    icon: 'fa-comment-dots',
    cls: 'effect-buff',
    group: 'Defensive',
    fields: ['source'],
  },

  // ── Saves & Checks ──────────────────────────────────────
  {
    // MA-1451: Shadow "Draining Swipe" numeric ability-score drain rider —
    // the first ability-score-delta te (no numeric-score channel existed
    // app-wide, §942/§107). Granted BY the hit-clause consumer
    // (handlePlainDamage.applyHitAbilityDrain) with the rolling ledger on
    // the payload: baseScore + cumulative drained + current score. RAW row
    // text states no end — owner ruling W22=A (2026-11-30): indeterminate
    // duration ⇒ class 5 on the AGENTS.md duration law ⇒ MANUAL GM ONLY.
    // The former long-rest auto-clear convention is SUPERSEDED: no seam
    // (initiative, short rest, long rest) clears this te; the badge ✕
    // eviction (te-only state — removal restores the score overlay) or a
    // GM adjudicated cure ends it. The die roll + per-hit delta + score are
    // logged on every landed hit.
    effect: 'ability_score_drain',
    label: 'Ability Score Drain',
    description: 'The creature\'s ability score is reduced by a cumulative drained total (payload: baseScore, drained, score). The score persists until cured — no rest ends it automatically (W22=A, class 5: manual GM cure only — badge ✕ restores the score, Greater Restoration on player characters). If the score reaches 0 the target dies.',
    icon: 'fa-arrow-down',
    cls: 'effect-debuff',
    group: 'Saves & Checks',
    fields: ['ability', 'source'],
  },
  {
    // MA-1489: Specter "Life Drain" numeric HP-max drain rider — the
    // first producer app-wide for the §947 zero-state family (row authors
    // structured hit_hp_max_reduce:{equal_to:"damage"}; handlePlainDamage.
    // applyHitHpMaxReduce reduces cs maxHp by the applied damage, clamps
    // currentHp, and registers this ledger te carrying the full state:
    // baseMax + cumulative reduced + current max. RAW row states no end —
    // owner ruling W22=A (2026-11-30): class 5, MANUAL GM ONLY. The former
    // long-rest restore/clear convention is SUPERSEDED (restRules-longRest
    // no longer touches this key); the badge ✕ lane runs
    // hpMaxReduceManualEnd.js manualEndHpMaxReduce (cs maxHp + PC hitPoints/
    // hpMaxReduction refund + ledger eviction) and Greater Restoration
    // restores player characters via the per-char hpMaxReduction key.
    effect: 'hp_max_reduce',
    label: 'HP Max Reduced',
    description: 'The creature\'s Hit Point maximum is reduced by a cumulative total equal to life-drain damage taken (payload: baseMax, reduced, max). The maximum persists until cured — no rest ends it automatically (W22=A, class 5: manual GM cure only — badge ✕ refunds the maximum, Greater Restoration on player characters).',
    icon: 'fa-heart-crack',
    cls: 'effect-debuff',
    group: 'Saves & Checks',
    fields: ['source'],
  },
  {
    effect: 'advantage_abilities',
    label: 'Adv Check',
    description: 'Advantage on all ability checks.',
    icon: 'fa-hand',
    cls: 'effect-buff',
    group: 'Saves & Checks',
    fields: ['source'],
  },
  {
    effect: 'advantage_attacks',
    label: 'Adv',
    description: 'Advantage on attack rolls.',
    icon: 'fa-arrow-up',
    cls: 'effect-buff',
    group: 'Saves & Checks',
    fields: ['source'],
  },
  {
    effect: 'advantage_saves',
    label: 'Adv Save',
    description: 'Advantage on saving throws.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Saves & Checks',
    fields: ['source'],
  },
  {
    effect: 'bane_penalty',
    label: 'Bane (-1d4)',
    description: 'The creature suffers -1d4 on attack rolls and saving throws (Bane).',
    icon: 'fa-shield-halved',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
    fields: ['source', 'dc', 'displayLabel'],
    defaults: { dc: 15, displayLabel: 'Bane' },
  },
  {
    // MA-0093: Adult Copper Dragon Giggling Magic failed-save clause — the
    // creature rolls 1d6 and subtracts the result from ability checks and
    // attack rolls until the end of its next turn. subtractDie drives the
    // generalized roll-time consumer (computeSubtractDiePenalty).
    effect: 'giggling_magic_debuff',
    label: 'Giggling Magic (-1d6)',
    description: 'The creature rolls 1d6 and subtracts the number rolled from ability checks and attack rolls until the end of its next turn (Giggling Magic).',
    icon: 'fa-face-laugh-squint',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
    fields: ['source', 'displayLabel'],
    defaults: { displayLabel: 'Giggling Magic' },
  },
  {
    // MA-0102: Adult Gold Dragon Weakening Breath failed-save clause —
    // Disadvantage on Strength-based D20 Tests and 1d6 subtracted from its
    // damage rolls; repeats the save at the end of each of its turns (ends
    // on a success), auto-succeeds after the authored 1 minute — a finite
    // 10-round clock (1 round = 6 seconds) drained earlier by a new combat
    // or a rest (owner duration law 2026-11-29). strCheckDisadvantage is
    // the generic te field the STR-test roll consumers read (ray chain);
    // damageSubtractDie feeds the damage-roll consumer in handlePlainDamage.
    effect: 'weakening_breath',
    label: 'Weakening Breath',
    description: 'Disadvantage on Strength-based d20 tests and 1d6 subtracted from damage rolls; repeats the save at the end of each of its turns (auto-succeeds after the authored 1 minute = 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).',
    icon: 'fa-hand-fist',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
    fields: ['source', 'dc', 'saveType', 'damageSubtractDie'],
    defaults: { damageSubtractDie: '1d6' },
  },
  {
    effect: 'hex_ability_check_disadvantage',
    label: 'Check Disadv',
    description: 'Disadvantage on ability checks of the chosen ability.',
    icon: 'fa-shield',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
    fields: ['ability', 'source'],
    defaults: { ability: 'wis' },
  },
  {
    effect: 'dex_save_disadvantage',
    label: 'DEX Save Disadv',
    description: 'Disadvantage on Dexterity saving throws.',
    icon: 'fa-shield',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
  },
  // Owner ruling #21 (2026-12-20): the 'wisdom_save_advantage' key is
  // RETIRED from this registry — it existed solely as the Heroism companion
  // te, a grant neither edition's Heroism makes (temp HP + Frightened
  // immunity only; public/data/spells.json + public/data/2024/spells.json
  // agree). The stamp, its census handler and the entry are removed
  // together; do not re-add. GM-adjudicated save advantage rides the
  // generic 'advantage_saves' key; RAW-backed spell faces have their own.
  {
    effect: 'disadvantage_perception_checks',
    label: 'Perception Disadv',
    description: 'Disadvantage on Perception checks.',
    icon: 'fa-eye-slash',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
  },
  {
    effect: 'hex_save_disadvantage',
    label: 'Save Disadv',
    description: 'Disadvantage on saving throws of the chosen ability.',
    icon: 'fa-shield',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
    fields: ['ability', 'source'],
    defaults: { ability: 'wis' },
  },
  {
    // MA-1352: Psychic Gray Ooze Pseudopod hit-clause rider — "the target has
    // Disadvantage on Intelligence saving throws until the end of the ooze's
    // next turn". Ability-scoped generic te (hex byte-shape fields): the
    // ability rides the te payload (row hit_target_effect_ability, threaded by
    // buildHitConditionClause + applyHitClauseTargetEffect). Save-roll
    // consumers match via abilitySaveDisadvantageActive (non-consuming — the
    // te survives until the attacker-anchored expiration clock).
    effect: 'ability_save_disadvantage',
    label: 'Save Disadv (Ability)',
    description: 'Disadvantage on saving throws of the chosen ability until the end of the source\'s next turn.',
    icon: 'fa-shield',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
    fields: ['ability', 'source'],
  },
  {
    effect: 'disadvantage_on_next_save',
    label: 'Save Disadv (Next)',
    description: 'Disadvantage on the creature\'s next saving throw.',
    icon: 'fa-shield',
    cls: 'effect-disadvantage',
    group: 'Saves & Checks',
    fields: ['source'],
  },

  // ── Spells ──────────────────────────────────────────────
  {
    effect: 'sleep_staged',
    label: 'Sleep',
    description: 'Staged by the Sleep spell or a Sleep Breath (MA-0068): Incapacitated until the end of the target\'s next turn, when it repeats the save (WIS for the spell, CON for Sleep Breath). On a failed repeat save the target becomes Unconscious for the effect\'s duration (spell: concentration up to 1 minute; Sleep Breath: 10 minutes). The effect ends on a target early if it takes damage or is shaken awake. For the spell, elves, undead, constructs, and Exhaustion-immune creatures automatically succeed.',
    icon: 'fa-moon',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    // MA-0248: Ancient Silver Dragon Paralyzing Breath staged ladder —
    // first failed CON save stages Incapacitated until the end of the
    // target's next turn (repeat save); second failed save Paralyzes, the
    // target repeats the save at the end of each of its turns ending on a
    // success, and auto-succeeds after the authored 1 minute — a finite
    // 10-round clock (1 round = 6 seconds, owner duration law 2026-11-29)
    // drained earlier by a new initiative roll, short rest, or long rest.
    // Own te key (NOT sleep_staged): paralysis never wakes on damage, so
    // sleepService.wakeSleepOnDamage stays out of this ladder.
    effect: 'paralyzing_staged',
    label: 'Paralyzing Breath',
    description: 'Staged by Paralyzing Breath (MA-0248): Incapacitated until the end of the target\'s next turn, when it repeats the CON save. On a failed repeat save the target becomes Paralyzed, repeating the save at the end of each of its turns and ending on a success; after the authored 1 minute (= 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier) it succeeds automatically.',
    icon: 'fa-bolt',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc', 'saveType'],
  },
  {
    // MA-0501: Cockatrice Petrifying Bite staged ladder — first failed CON
    // save Restrains, a repeat save at the end of the target's next turn ends
    // it on a success; a second failure (repeat save or a fresh bite while
    // Restrained) Petrifies instead. OWNER PETRIFICATION RULING (lane B,
    // 2026-11-29): textbook petrification is "until cured" — CLASS 5
    // INDETERMINATE (AGENTS.md Duration policy): no clock, no sweep marker,
    // drained by NO seam; cleared only by a manual GM action or a future
    // stone-to-flesh cure (the invented petrified_hours:24 disk bytes are
    // migrated to { indefinite: true }). Own te key (NOT eye_ray_petrifying —
    // MA-0374's Beholder ladder has no petrification expiry). MA-0904 reuses
    // this key for Gorgon Petrifying Breath (cone picker, same ladder,
    // per-source DC 15); the te instance label carries the cone-vs-bite
    // discriminator.
    effect: 'petrifying_bite_staged',
    label: 'Petrifying Bite',
    description: 'Staged by Petrifying Bite (MA-0501): first failed CON save — Restrained, repeats the CON save (DC indicated) at the end of its next turn, ending the effect on itself on a success; a second failure Petrifies it instead of Restrained — the petrification persists until cured (GM-enforced; no rest or new combat ends it).',
    icon: 'fa-diamond',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc', 'saveType'],
  },
  {
    effect: 'tashas_hideous_laughter',
    label: "Tasha's Hideous Laughter",
    description: 'Target laughs uncontrollably: Prone and Incapacitated for the duration. Target can\'t end the Prone condition on itself. At the end of each turn and each time it takes damage, target can repeat the WIS save (has Advantage on save triggered by damage). On a success, the spell ends. Concentration, up to 1 minute.',
    icon: 'fa-music',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'forcecage',
    label: 'Forcecage',
    description: 'Trapped in an immobile, invisible prison of magical force. Cannot leave by nonmagical means. No repeat save (W17=A): a CHA save (DC indicated) is forced only when the creature ATTEMPTS teleportation or interplanar travel — the engine gates such casts (W19=A): success exits (this creature\'s badge ends, the cage stands for everyone else), failure wastes the magic and the creature remains trapped; casting Etherealness inside is blocked outright (the cage extends into the Ethereal Plane). Can\'t be dispelled by Dispel Magic. Expires at duration end (1 hour = 600 rounds; 2024 also ends on concentration loss), on a rest sweep, or by manual GM removal.',
    icon: 'fa-dungeon',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'protection_from_evil_and_good',
    label: 'Protection from Evil and Good',
    description: 'Target is warded against Aberrations, Celestials, Elementals, Fey, Fiends, and Undead. Those creatures have Disadvantage on attack rolls against the target. The target can\'t gain the Charmed or Frightened conditions from them. If already Charmed or Frightened by such a creature, the target has Advantage on new saving throws against the effect. Expires on concentration loss, initiative roll, short rest, or long rest.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'protection_from_poison',
    label: 'Protection from Poison',
    description: 'Target is protected from poison. Has Advantage on saving throws to avoid or end the Poisoned condition, and has Resistance to Poison damage. Expires at a short rest or a long rest, or when the 1-hour duration ends (no concentration; a new initiative roll does not end it).',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'maze',
    label: 'Maze',
    description: 'Target is banished to a labyrinthine demiplane. While trapped, the target has the Incapacitated condition. On its turn, the target can use its action to Study — a DC 20 Intelligence (Investigation) check — to try to escape. The maze also ends when the caster\'s concentration ends or the 10-minute duration expires. On escape or when the spell ends, target reappears in the space it left or nearest unoccupied space. Concentration, up to 10 minutes.',
    icon: 'fa-dungeon',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'confusion',
    label: 'Confused',
    description: 'Target is Confused: Incapacitated and its Speed is 0 (owner ruling 4.3 — the RAW mechanical core, both editions; a confused creature is NOT Charmed). The GM adjudicates its behavior each turn — at the start of each turn roll 1d10 (1=move randomly, 2-6=do nothing, 7-8=Attack action, 9-10=choose behavior). End of turn: repeat WIS save to end effect. Concentration, up to 1 minute.',
    icon: 'fa-circle-notch',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'banishment',
    label: 'Banishment',
    description: 'The target is transported to a harmless demiplane. While banished, the target has the Incapacitated condition. When the spell ends, the target reappears in the space it left or nearest unoccupied space. If the target is an Aberration, Celestial, Elemental, Fey, or Fiend and the spell lasts 1 minute, it is permanently banished to another plane.',
    icon: 'fa-door-open',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'banished_demiplane',
    label: 'Banished (Demiplane)',
    description: 'Monster legendary Banish: the target is transported to a harmless demiplane until the start of the dragon\'s next turn (Incapacitated while banished), then reappears in an unoccupied space of the dragon\'s choice within 120 feet — reappearance placement is GM-enforced.',
    icon: 'fa-door-open',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'holy_aura',
    label: 'Holy Aura',
    description: 'Allies gain Advantage on saving throws. Other creatures have Disadvantage on attack rolls against them. Fiends/Undead that hit an affected creature with a melee attack must succeed on a CON save or be Blinded until the end of their next turn. Concentration, up to 1 minute.',
    icon: 'fa-sun',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'antimagic_field',
    label: 'Antimagic Field',
    description: 'Only weapon attacks are allowed. All magic and spells are suppressed within the field. Expires on concentration loss, initiative roll, short rest, or long rest.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'aura_of_life',
    label: 'Aura of Life',
    description: 'Allies in aura have Resistance to Necrotic damage, HP maximum can\'t be reduced, and regain 1 HP at start of turn if at 0 HP.',
    icon: 'fa-heart-pulse',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // S102 (2026-12-22, #1162 follow-on [3]) KEEP-WITH-EVIDENCE census: this
    // description is a STATIC DEFINITIONAL constant — the #820 golden-once
    // registry contract (label/description/icon/group per effect key; fields
    // ['source'] — the registry cannot carry per-row faces, the #905 manual-add
    // census). The claim is book-true for the app's ONLY Aura of Purity row
    // (2024 spells.json 'aura-of-purity' — the spell is 2024-only, #1162
    // census; no 5e row ships): 2024 PHB "Resistance to Poison damage and
    // Advantage on saving throws to avoid or end effects that include the
    // Blinded, Charmed, Deafened, Frightened, Paralyzed, Poisoned, or Stunned
    // condition" (dnd2024.wikidot.com + aidedd.org — both byte-match the row's
    // own book-sourced description field). The "against" compression mirrors
    // the #1162 face-[3] landed popup phrasing. The row's automation faces
    // interpolate at the cast popup (CreatureTargetPopups, S102) + the handler
    // log/popup; the registry stays the static effect-key definition.
    effect: 'aura_of_purity',
    label: 'Aura of Purity',
    description: 'Resistance to Poison damage, Advantage on saving throws against Blinded, Charmed, Deafened, Frightened, Paralyzed, Poisoned, or Stunned condition.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'aura_of_vitality',
    label: 'Aura of Vitality',
    description: 'Target heals for 2d6 HP when the caster casts the spell. Maintains concentration, allowing free casts once per turn to heal another creature.',
    icon: 'fa-heart-pulse',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // #8B (owner ruling, SESSION 29 handoff :2096): edition-neutral floor
    // copy — the runtime resolves the floor from the CASTER's rules field
    // (resolveBarkskinAcFloor: 16 in 2014/5e, 17 in 2024); the registry
    // carries no ruleset signal, so the description never re-asserts one
    // edition's number as THE value.
    effect: 'barkskin',
    label: 'Barkskin',
    description: 'Target\'s AC can\'t be lowered below Barkskin\'s floor — 16 in 2014, 17 in 2024. Expires on concentration loss, initiative roll, short rest, or long rest.',
    icon: 'fa-tree',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'blur',
    label: 'Blur',
    description: 'Creatures have Disadvantage on attack rolls against you (unless they have Blindsight or Truesight).',
    icon: 'fa-eye-slash',
    cls: 'effect-target-disadv',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'beacon_of_hope',
    label: 'Beacon of Hope',
    description: 'Advantage on Wisdom saving throws and death saving throws; any healing restores maximum hit points. Expires on concentration loss, initiative roll, short rest, or long rest.',
    icon: 'fa-heart-pulse',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'bless_bonus',
    label: 'Bless (+1d4)',
    description: 'The creature gains +1d4 on attack rolls and saving throws (Bless).',
    icon: 'fa-hands',
    cls: 'effect-bless',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'calm_emotions',
    label: 'Calm Emotions',
    description: 'Immunity to Charmed and Frightened (save failed, immunity chosen); suppressed conditions resume when the spell ends (concentration).',
    icon: 'fa-hand-holding-heart',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // Attitude handoff: advisory-only. The engine has no attitude/hostility
    // model to consume this te (fixpass#674 merits trace 2026-12-18: zero
    // attitude consumers in src — the producer calmEmotionsHandler + the
    // spell-end cleanup clearExpirationEffects are the whole consumer set;
    // the NPC-manager `attitude` field is unrelated roleplay metadata). The
    // damage-breaks-indifference + spell-end restore are GM calls. The
    // absence rationale stays dev-side per the #616 register; the rendered
    // copy keeps the operational clause + the GM-enforced idiom (#640-F1
    // model-absence sibling adjudication).
    effect: 'indifferent',
    label: 'Indifferent (Calm Emotions)',
    description: 'Target is Indifferent toward creatures it was hostile toward, at the caster\u2019s choice (GM-enforced advisory). Indifference ends if the target takes damage or witnesses an ally take damage; attitude returns to normal when the spell ends.',
    icon: 'fa-handshake',
    cls: 'effect-neutral',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'circle_of_power',
    label: 'Circle of Power',
    description: 'Advantage on saving throws against spells and other magical effects. No damage on a successful save vs half-damage effects.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'clairvoyant_combatant',
    label: 'Clairvoyant Combatant',
    description: 'You have Advantage on attacks vs the target; the target has Disadvantage on attacks vs you.',
    icon: 'fa-eye',
    cls: 'effect-target-adv',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'compelled_duel',
    label: 'Compelled Duel',
    description: 'Disadvantage on attack rolls against creatures other than the source (Concentration, up to 1 minute).',
    icon: 'fa-hand-fist',
    cls: 'effect-disadvantage',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'crown_of_madness',
    label: 'Crown of Madness',
    description: 'The creature is Charmed. On each of its turns, it must use its action to make a melee attack against a creature chosen by the caster before moving.',
    icon: 'fa-crown',
    cls: 'effect-charm',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'death_strike',
    label: 'Death Strike',
    description: 'Double damage on a failed Constitution saving throw (Death Strike).',
    icon: 'fa-skull',
    cls: 'effect-auto-crit',
    group: 'Spells',
    fields: ['source', 'dc'],
    defaults: { dc: 15 },
  },
  {
    effect: 'heroism',
    label: 'Heroism',
    description: 'Target has Advantage on Wisdom saving throws, is immune to Frightened, and gains temp HP at start of each turn. Concentration, up to 1 minute.',
    icon: 'fa-dragon',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'death_ward',
    label: 'Death Ward',
    description: 'The first time the target would drop to 0 HP, it instead drops to 1 HP. The spell ends.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'enhance_ability',
    label: 'Enhance Ability',
    description: 'The creature has Advantage on ability checks using the chosen ability (Concentration, up to 1 hour).',
    icon: 'fa-hand',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['ability', 'source'],
    defaults: { ability: 'STR' },
  },
  {
    // MA-0694: Empyrean Bolster self-buff marker te — monsterSelfBuff seam
    // grants it ON SELF via the shared legendary gate (spend first) with ONE
    // merged rounds:2 clock ("until the end of the empyrean's next turn");
    // the te standing is the already_bolstered once-per-turn refusal truth.
    effect: 'bolstered',
    label: 'Bolstered',
    description: 'The empyrean gained 10 Temporary Hit Points via Bolster; the te standing refuses a re-Bolster until its clock runs out at the end of the empyrean\'s next turn.',
    icon: 'fa-shield-heart',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // MA-0694: Empyrean Bolster area advantage te — stamped on the empyrean
    // AND every allied combatant within 30 ft (gridless: all non-PC board
    // members, §42 lenient, membership/radius GM-enforced). LIVE consumer
    // folds in conditionEffects.js (attacks + saves + ability checks = the
    // RAW "Advantage on D20 Tests").
    effect: 'bolster_advantage',
    label: 'Bolstered (Advantage on D20 Tests)',
    description: 'The creature has Advantage on attack rolls, saving throws and ability checks until the end of the empyrean\'s next turn (ONE merged clock; gridless 30-ft radius and ally membership are GM-enforced).',
    icon: 'fa-arrow-up',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // MA-0655: Duergar Enlarge self-buff te — Large size, doubled damage
    // dice on Strength-based weapon attacks (STR-dice consumer in
    // MonsterCardModal.handleAttack), STR checks/saves advantage stay
    // advisory (§70 no generic ability-check advantage channel).
    effect: 'enlarged',
    label: 'Enlarged',
    description: 'The creature magically increases in size to Large and doubles its damage dice on Strength-based weapon attacks. STR checks and saving throws with advantage are GM-enforced.',
    icon: 'fa-up-right-and-down-left-from-center',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // MA-0780: Ghost Ethereality self-buff te — monsterSelfBuff seam grants
    // it ON SELF with ONE merged rounds:4800 (8 hours) clock; At Will, no
    // uses gate (RAW has no uses limit). Plane-interaction clause ("can't
    // affect or be affected by anything on the other plane") and Border
    // Ethereal visibility are GM-enforced (§70 advisory) — this te carries
    // the self-state marker only. No early enders (non-concentration).
    effect: 'ethereal',
    label: 'Ethereal',
    description: 'The ghost casts Ethereality (no components, Charisma) and enters the Border Ethereal for up to 8 hours — visible on the Material Plane while on the Border Ethereal and vice versa. Plane interaction (can\'t affect or be affected by anything on the other plane) is GM-enforced.',
    icon: 'fa-ghost',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // MA-1449: Sea Hag Illusory Appearance self-buff te — monsterSelfBuff seam
    // grants it ON SELF with ONE merged rounds:14400 (24 hours) clock (§37
    // hours×600). At Will, no uses gate (RAW has no uses limit). Disguise
    // Self is a save-less SELF cast — the row's "spell save DC 13" is the
    // hag's caster stat (Constitution), never a saving throw anyone rolls.
    // Truelook / physical inspection (RAW: action + DC 20 Intelligence
    // (Investigation)) and dispel-magic are GM-enforced (§70 advisory);
    // no attack/cast enders — RAW the disguise lasts the full duration.
    effect: 'disguised',
    label: 'Disguised',
    description: 'The hag casts Disguise Self (Constitution as spellcasting ability, stat-block variant: 24-hour duration) and appears as another creature — the "spell save DC 13" in the row is the hag\'s caster stat, not a target save. Physical inspection (DC 20 Intelligence (Investigation)) and dispel-magic are GM-enforced.',
    icon: 'fa-user-secret',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // MA-0658: Duergar Invisibility self-buff te — monsterSelfBuff seam
    // grants it ON SELF with ONE merged rounds:600 (1 hour) clock; attack /
    // cast / enlarge enders drop it early with a log. Invisibility CONDITION
    // mechanics (attackers roll blind, attacks against have disadvantage)
    // are GM-enforced (§70 advisory) — this te carries the self-state only.
    effect: 'invisible',
    label: 'Invisible',
    description: 'The creature magically turns invisible until it attacks, casts a spell, or uses its Enlarge (enders logged), or until its concentration is broken, up to 1 hour. Equipment is invisible with it. Advantage/disadvantage adjudication is GM-enforced.',
    icon: 'fa-eye-slash',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // MA-0374: Beholder Paralyzing Ray ladder — failed CON save Paralyzes,
    // the target repeats the save at the end of each of its turns ending on
    // a success; auto-succeeds after the authored 1 minute — a finite
    // 10-round clock (1 round = 6 seconds, owner duration law 2026-11-29)
    // drained earlier by a new initiative roll, short rest, or long rest.
    // Own te key (NOT paralyzing_staged — MA-0248's Silver Dragon ladder
    // stages Incapacitated first; the ray Paralyzes immediately).
    effect: 'eye_ray_paralyzed',
    label: 'Eye Ray: Paralyzed',
    description: 'Beholder Paralyzing Ray (MA-0374): Paralyzed — repeats the CON save (DC indicated) at the end of each of its turns, ending the effect on itself on a success; after the authored 1 minute (= 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier) it succeeds automatically.',
    icon: 'fa-bolt',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc', 'saveType'],
  },
  {
    // MA-0374: Beholder Petrification Ray two-stage ladder — first failed
    // CON save Restrains, a repeat save at the end of the target's next turn
    // ends it on a success; a second failure Petrifies instead.
    effect: 'eye_ray_petrifying',
    label: 'Eye Ray: Petrifying',
    description: 'Beholder Petrification Ray (MA-0374): first failed CON save — Restrained, repeats the save (DC indicated) at the end of its next turn; a second failure Petrifies it instead of Restrained.',
    icon: 'fa-hand',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc', 'saveType'],
  },
  {
    effect: 'faerie_fire',
    label: 'Faerie Fire',
    description: 'Affected creature sheds Dim Light in a 10-foot radius, can\'t benefit from the Invisible condition, and attack rolls against it have Advantage if the attacker can see it. Concentration, up to 1 minute.',
    icon: 'fa-fire',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'flesh_to_stone',
    label: 'Flesh to Stone',
    description: 'The creature is Restrained. On each of its turns, it must make a CON save (DC indicated). On 3 successes, the effect ends. On 3 failures, the creature is Petrified.',
    icon: 'fa-dungeon',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'foresight',
    label: 'Foresight',
    description: 'Advantage on d20 tests; attack rolls against the creature have Disadvantage (unless attacker has Blindsight or Truesight).',
    icon: 'fa-eye',
    cls: 'effect-target-adv',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'globe_barrier',
    label: 'Globe of Invulnerability',
    description: 'Creatures inside the globe are protected from spells of 5th level or lower from outside the barrier.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // #952 (owner ruling 4.2, 2026-12-21): edition-aware copy — the Charmed
    // grant is 2024-ONLY. otosDanceHandler fix#37 (book-verified 2026-12-20):
    // the 2014/SRD text grants NO initial save and NO Charmed condition (its
    // charm line is the immunity clause); PHB'24 p.303 adds the initial WIS
    // save and the Charmed grant. The registry carries no ruleset signal (#8B
    // idiom): the description names BOTH editions and never re-asserts one as
    // THE value; the badge lane resolves the CASTER's rules at runtime
    // (ConditionEffectBadges buildOttoDanceBadge).
    effect: 'ottos_irresistible_dance',
    label: "Otto's Irresistible Dance",
    description: 'The target dances comically. Its speed is 0, it has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it. The 2024 spell also grants the Charmed condition; the 5e spell grants none. On each of its turns, the target can repeat the WIS save (DC indicated); on a success, the spell ends.',
    icon: 'fa-music',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'regenerate',
    label: 'Regenerate',
    description: 'Target regains 4d8 + 15 HP initially, then 1 HP per turn. When the effect ends, the target is restored to full HP.',
    icon: 'fa-heart-pulse',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'resistance_damage_reduction',
    label: 'Resistance',
    description: 'The creature reduces damage of the chosen type by 1d4 (once per turn).',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // B1-3 (owner ruling 2026-12-20): the 2014 Resistance effect — the target
    // adds a d4 to ONE saving throw of its choice, then the spell ends. The
    // 2024 ruleset keeps resistance_damage_reduction above (damage reduction +
    // damage-type chooser); this key is the 5e/ruleset-ABSENT lane's armed
    // state, consumed at the save-prompt roll seam (once-then-ends: the te row
    // IS the once-state — no separate latch key, no wall-clock). The label
    // carries the (Save Bonus) qualifier so the GM EffectAdder picker + the
    // registry golden-once census keep UNIQUE accessible names (the 2024
    // sibling's bare 'Resistance' label is frozen) — registry descriptive-
    // label convention ('Bless (+1d4)' / 'Bane (-1d4)' family).
    effect: 'resistance_save_bonus',
    label: 'Resistance (Save Bonus)',
    description: 'The creature can roll a d4 and add the number rolled to one saving throw of its choice — before or after the roll. The spell then ends. (Concentration, up to 1 minute.)',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'ray_of_enfeeble_debuff',
    label: 'Ray of Enfeeblement',
    description: 'Disadvantage on Strength-based d20 tests and -1d8 to all damage rolls (Concentration, up to 1 minute).',
    icon: 'fa-hand-fist',
    cls: 'effect-disadvantage',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // fixpass#1276 (S247 FACE 1, owner ruling 2026-12-23): the 2014 RoE face —
    // PHB p.269 "the target deals only half damage with weapon attacks that use
    // Strength until the spell ends" + the end-of-target-turn CON save that ends
    // the spell. The 2024 sibling (ray_of_enfeeble_debuff) is the CON-save face
    // (PHB'24 p.311: Str-test disadvantage + -1d8 to all damage). This key is
    // the 5e/ruleset-ABSENT attack face's armed state, stamped by the hit leg of
    // rayOfEnfeeblementHandler.handleAttackFace. The B1-3 resistance_save_bonus
    // precedent: a same-spell second ruleset face gets its OWN key so the 2024
    // key's name-keyed consumers (handlePlainDamage 1d8-on-all-damage,
    // MonsterCardModal STR-check-disadvantage, the badge + repeat-save lane)
    // never fire on the 2014 face. Label carries the (Half Damage) qualifier so
    // the GM EffectAdder picker + the registry golden-once census keep UNIQUE
    // accessible names ('Resistance (Save Bonus)' family convention).
    effect: 'ray_of_enfeeble_half_damage',
    label: 'Ray of Enfeeblement (Half Damage)',
    description: 'The target deals only half damage with weapon attacks that use Strength until the spell ends (Concentration, up to 1 minute). At the end of each of its turns it can make a Constitution saving throw to end the spell.',
    icon: 'fa-hand-fist',
    cls: 'effect-disadvantage',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'resilient_sphere',
    label: 'Resilient Sphere',
    description: 'Target is enclosed in a shimmering sphere. Nothing can pass through the barrier (in or out). The sphere is immune to all damage. Target can use action to roll sphere at half speed. Others can pick up and move it. Disintegrate destroys it. Expires on concentration loss, initiative roll, short rest, or long rest.',
    icon: 'fa-circle',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'silenced',
    label: 'Silenced',
    description: 'Deafened and cannot cast spells with Verbal components.',
    icon: 'fa-volume-xmark',
    cls: 'effect-disadvantage',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'starry_form',
    label: 'Starry Form',
    description: 'The Druid has assumed a luminous starry form, gaining resistance to Bludgeoning, Piercing, and Slashing damage. Constellation: {constellation}.',
    icon: 'fa-star',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source', 'constellation'],
  },
  {
    // MA-0882: Gnoll Pack Lord Incite Rampage grant te — monsterGrantReaction
    // seam stamps it ON THE ARMED TARGET (another creature it can see, 60 ft)
    // with ONE rounds:1 addExpiration clock (the Reaction window); the live
    // "one melee attack as a Reaction" adjudication and the "has the Rampage
    // Bonus Action" prerequisite are GM-enforced (§70 advisory).
    effect: 'incite_rampage',
    label: 'Incited Rampage',
    description: 'A Gnoll Pack Lord incited this creature to rampage — it can take a Reaction to make one melee attack (GM-enforced; Rampage Bonus Action prerequisite and the 60-ft line-of-sight range are GM-adjudicated).',
    icon: 'fa-fire',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // MA-0891: Goblin Boss Redirect Attack reaction te — monsterRedirectAttack
    // seam stamps it ON THE CHOSEN ALLY (Small/Medium, RAW ≤5 ft — gridless
    // 5-ft proximity + physical token swap are GM-enforced, §42/§70 advisory)
    // with ONE rounds:1 addExpiration clock (the redirect window clears next
    // round). The armed ally becomes the target of the triggering attack —
    // pending-damage retarget consumer lives in handlePlainDamage
    // (consumePendingRedirectOnResolve).
    effect: 'redirect_attack',
    label: 'Redirected Attack',
    description: 'A Goblin Boss redirected an attack to this ally — it becomes the target of the triggering attack instead (GM-enforced; the 5-ft proximity check and the physical position swap are gridless advisory).',
    icon: 'fa-right-left',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'summoned',
    label: 'Summoned',
    description: 'This creature was summoned by another creature.',
    icon: 'fa-hand-sparkles',
    cls: 'effect-summoned',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // THEME 3 (owner ruling 2026-12-21 — Symbol build): the Symbol glyph's
    // bickering clause — no existing condition models it, so it owns its te
    // key (both editions; the SAVE differs by edition — CON in 2014, WIS in
    // 2024 — the effect clause is identical). BOTH Disadvantage legs are
    // engine-enforced, each in its own home: the attack-roll face in
    // contextBuilder-sync.js accumulateStoredEffectCounts (the pesky_swarm
    // twin) and the ability-check face in conditionEffects.js
    // EARLY_TARGET_EFFECT_HANDLERS.symbol_discord (F-991-1 — the
    // pesky_swarm mechanism, effects.abilityCheckDisadvantage). The
    // "incapable of meaningful communication" clause stays GM-enforced
    // (no engine face).
    effect: 'symbol_discord',
    label: 'Symbol: Discord',
    description: 'Symbol glyph (Discord): a creature that failed the glyph\'s saving throw (Constitution in the 2014 rules, Wisdom in the 2024 rules) bickers and argues for 1 minute — it is incapable of meaningful communication and has Disadvantage on attack rolls and ability checks. The 1-minute duration is 10 rounds (1 round = 6 seconds); a new combat or a rest ends it earlier.',
    icon: 'fa-comments',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    // THEME 3 (owner ruling 2026-12-21): 2014-only glyph (the 2024 rule cut
    // Hopelessness). The attack/spell denial is enforced in
    // contextBuilder-sync.js (the blocked-attack face); the spell-side
    // "can't target with harmful effects" clause is GM-enforced.
    effect: 'symbol_hopelessness',
    label: 'Symbol: Hopelessness',
    description: 'Symbol glyph (Hopelessness, 2014 rules only): a creature that failed the glyph\'s Charisma saving throw is overwhelmed with despair for 1 minute — it can\'t attack or target any creature with harmful abilities, spells, or other magical effects. The 1-minute duration is 10 rounds (1 round = 6 seconds); a new combat or a rest ends it earlier.',
    icon: 'fa-heart-crack',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    // THEME 3 (owner ruling 2026-12-21): 2014-only glyph (the 2024 rule cut
    // Insanity). "Can't take actions" is enforced on the attack face in
    // contextBuilder-sync.js (the blocked-attack face); the full can't-act
    // clause (understand/read/speech/erratic movement) is GM-enforced — the
    // DM-controls-movement clause has no engine lane.
    effect: 'symbol_insanity',
    label: 'Symbol: Insanity',
    description: 'Symbol glyph (Insanity, 2014 rules only): a creature that failed the glyph\'s Intelligence saving throw is driven insane for 1 minute — it can\'t take actions, can\'t understand what other creatures say, can\'t read, and speaks only in gibberish. The DM controls its erratic movement (GM-enforced). The 1-minute duration is 10 rounds (1 round = 6 seconds); a new combat or a rest ends it earlier.',
    icon: 'fa-brain',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    // EG 2026-11-17 improve: while a form is active the card shows TWO paw
    // badges — this targetEffects mirror and the activeBuffs feature badge
    // (CreatureCard WildShapeBadge, label 'Wild Shape'). The mirror's label
    // carries a (Beast Form) qualifier (sibling parenthetical style: 'True
    // Polymorph (Object)', 'Banished (Demiplane)') so the two lanes read
    // distinctly; each × stays honest to its own store (mirror × removes
    // only this te row, buff × runs cleanupWildShape).
    effect: 'wild_shape',
    label: 'Wild Shape (Beast Form)',
    description: 'The Druid has transformed into a beast form. Retains HP, HP Dice, Intelligence/Wisdom/Charisma scores, class features, languages, and feats.',
    icon: 'fa-paw',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source', 'beastName'],
  },
  {
    // LANE WW1 (W-WALK sanction 2026-11-30): gaseous cloud-form mirror of the
    // activeBuffs wind_walk row (form STATE, not a creature swap — Wind Walk
    // has no monsters.json entry; it is a form, not a creature). flySpeed/
    // hover ride the disk-derived buff stamp (300; hover authored 2024-only
    // per prose law). Ends by the {4800,'rest'} ladder clock (disk '8 hours'),
    // whose legs run the WW2 machine clear + remove_active_buff +
    // remove_target_effect, or a manual GM removal.
    effect: 'wind_walk',
    label: 'Wind Walk (Cloud Form)',
    description: 'The target is in a gaseous cloud form (Wind Walk): Fly Speed 300 feet, the only actions available are Dash or a 1-minute reversion to normal form. Ends when the 8-hour duration lapses or at a rest.',
    icon: 'fa-wind',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    // LANE WW2 (owner dispatch 2026-11-30): the 1-minute staged reversion in
    // progress (either direction — disk byte conditionWhileReverting:
    // incapacitated 5e / Stunned 2024). Stamped by pressWindWalkRevert, taken
    // down by the {10,'combat'} revert clock's converging cleanup
    // (count maturity OR initiative/short-rest/long-rest sweep, whichever-
    // first — W-RULE-2: a rest ends the whole machine cleanly).
    effect: 'wind_walk_revert',
    label: 'Wind Walk (Reverting)',
    description: 'The target is mid-1-minute Wind Walk transformation (10 rounds at 1 round = 6 seconds): incapacitated (5e) / Stunned (2024), and the form change completes when the count matures or a new initiative roll or a rest sweeps the clock. Direction: to normal form or back to cloud form.',
    icon: 'fa-arrows-rotate',
    cls: 'effect-neutral',
    group: 'Spells',
    fields: ['source', 'direction'],
  },
  {
    // LANE WW2 W4 descent (prose: "descends 60 feet per round for 1 minute
    // until it lands, which it does safely"): armed ONLY when the cloud clock
    // matures on its authored count while the target was in gaseous form
    // (never at an early rest sweep — rests end everything cleanly). No
    // altitude state in the engine: the 60-ft math is GM narrative; the
    // badge marks the 10-round safe-landing window.
    effect: 'wind_walk_descent',
    label: 'Wind Walk (Descending)',
    description: 'Wind Walk ended while the target was in cloud form and flying: it descends 60 feet per round for 1 minute (10 rounds) until it lands, which it does safely (no falling damage). If it cannot land in time, it falls the remaining distance — GM-enforced.',
    icon: 'fa-angle-down',
    cls: 'effect-neutral',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'polymorph',
    label: 'Polymorph',
    description: 'The target has been transformed into a beast (beastName). Its game statistics are replaced by the beast\'s, including its hit points. The transformation ends when the beast form drops to 0 hit points, when the caster loses concentration, or when the spell expires.',
    icon: 'fa-paw',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source', 'beastName'],
  },
  {
    effect: 'true_polymorph',
    label: 'True Polymorph',
    description: 'The target has been transformed into a creature (beastName) by True Polymorph. Its game statistics are replaced by the new form\'s. The transformation ends when the target drops to 0 hit points, when the caster loses concentration, or when the spell expires.',
    icon: 'fa-paw',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source', 'beastName', 'mode'],
  },
  {
    effect: 'animal_shapes',
    label: 'Animal Shapes',
    description: 'The target has been transformed into a beast (beastName) by Animal Shapes. Its game statistics are replaced by the beast\'s, but it retains its Hit Points. The target gains temporary hit points equal to the beast\'s HP. These temporary hit points vanish if any remain when the spell ends.',
    icon: 'fa-paw',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source', 'beastName'],
  },
  {
    effect: 'shapechange',
    label: 'Shapechange',
    description: 'The caster has transformed into a creature (formName) by Shapechange. The caster\'s game statistics are replaced by the creature\'s, but the caster retains its creature type, mental ability scores, Hit Points, Hit Point Dice, proficiencies, and ability to communicate. The transformation ends when concentration breaks, on a short or long rest, or when the caster rolls initiative.',
    icon: 'fa-paw',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source', 'formName'],
  },
  {
    effect: 'object_transform',
    label: 'True Polymorph (Object)',
    description: 'The target has been transformed into an object (objectType) by True Polymorph. The target gains the incapacitated condition. The transformation ends when the caster loses concentration or when the spell expires.',
    icon: 'fa-gem',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'objectType'],
  },
  {
    effect: 'pass_without_trace_bonus',
    label: 'Pass Without Trace',
    description: 'The creature gains a +10 bonus to Dexterity (Stealth) checks.',
    icon: 'fa-wind',
    cls: 'effect-target-adv',
    group: 'Spells',
    fields: ['source', 'value'],
    defaults: { value: 10 },
  },
  {
    effect: 'imprisonment',
    label: 'Imprisonment',
    description: 'Target is magically restrained. Effects vary by prison type: Burial (entombed, nothing passes in/out), Chaining (Restrained, can\'t be moved), Hedged Prison (trapped in demiplane, no teleportation), Minimus Containment (1 inch tall inside gemstone), Slumber (Unconscious, can\'t be awakened). Only Dispel Magic at 9th level can end it.',
    icon: 'fa-dungeon',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'value'],
  },
  {
    effect: 'prismatic_spray_indigo',
    label: 'Prismatic Spray (Indigo)',
    description: 'Target is Restrained by Prismatic Spray. At the end of each turn, target makes a CON save (DC indicated). 3 successes = effect ends. 3 failures = target is Petrified.',
    icon: 'fa-eye',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'prismatic_spray_violet',
    label: 'Prismatic Spray (Violet)',
    description: 'Target is Blinded by Prismatic Spray. At the start of the caster\'s next turn, target makes a WIS save (DC indicated). Success = blindness ends. Failure = target is banished to another plane of existence.',
    icon: 'fa-door-open',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'sanctuary',
    label: 'Sanctuary',
    description: 'Creatures targeting the warded creature with an attack roll or damaging spell must succeed on a WIS save (DC indicated) or choose a new target or lose the attack or spell. Does not protect from areas of effect. Spell ends if the warded creature makes an attack roll, casts a spell, or deals damage.',
    icon: 'fa-shield-halved',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source', 'dc'],
  },
  {
    effect: 'grease',
    label: 'Grease (Zone)',
    description: 'Inside a 10-foot Grease square: Difficult Terrain. A creature standing in the area that starts its turn there must make a DEX save (DC indicated) or have the Prone condition. The spell lasts 1 minute.',
    icon: 'fa-oil-can',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
    castArmedSaves: true,
  },
  {
    // S300 re-audit (owner doctrine 2026-12-23 — "never defer a book-true
    // deviation"): the retired edition-blind "DEX fail = Prone AND lose
    // Concentration" over-claimed 2014. Book (both editions, mirrors): the
    // 2014 DEX failure grants PRONE ONLY ("On a failed save, it falls prone" —
    // SRD 5.1 / PHB 276; the turn-start CON save is the SOLE concentration-loss
    // path per the official PHB errata V2.0 — the leg S249/S297 landed in
    // sleetStormHandler); the 2024 text folds the loss into the DEX failure
    // ("...or have the Prone condition and lose Concentration"). The registry
    // carries no ruleset signal, so the #8B/#952 idiom: name BOTH editions,
    // never re-assert one as THE value.
    effect: 'sleet_storm',
    label: 'Sleet Storm',
    description: 'Area is Heavily Obscured with Difficult Terrain. A creature that enters the area for the first time on a turn or starts its turn there must make a DEX save (DC indicated). On a failure, the 2024 spell grants the Prone condition and loss of Concentration; the 5e spell grants Prone only — a 5e creature concentrating in the area must also make a CON save (DC indicated) at the start of its turn or lose Concentration. Concentration spell, up to 1 minute.',
    icon: 'fa-snowflake',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
    castArmedSaves: true,
  },

  {
    effect: 'stinking_cloud',
    label: 'Stinking Cloud',
    description: 'Inside a Stinking Cloud sphere (20-foot radius): at the start of its turn the creature must make a CON save (DC indicated) or have the Poisoned condition until the end of the current turn. While Poisoned in this way, the creature can\'t take an Action or a Bonus Action. The cloud is Heavily Obscured. Concentration, up to 1 minute.',
    icon: 'fa-smog',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
    castArmedSaves: true,
  },

  // ── Spells (continued) ─────────────────────────────────
  {
    effect: 'warding_bond',
    label: 'Warding Bond',
    description: 'AC +1, saves +1, resistance to all damage. Caster takes same damage as target. Ends at a short rest or a long rest, or when the 1-hour duration ends (no concentration; a new initiative roll does not end it). Also ends at 0 HP or separation beyond 60 feet (RAW enders, GM-enforced).',
    icon: 'fa-ring',
    cls: 'effect-buff',
    group: 'Spells',
    fields: ['source'],
  },
  {
    effect: 'web',
    label: 'Web',
    description: 'Inside sticky webbing (20-foot Cube): Difficult Terrain, Lightly Obscured. The first time the creature enters the webs on a turn or starts its turn there it must make a DEX save (DC indicated) or have the Restrained condition. A creature Restrained by the webs can take an action to make a Strength (Athletics) check against the DC to break free. Concentration, up to 1 hour.',
    icon: 'fa-spider',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc'],
    castArmedSaves: true,
  },
  {
    // MA-0610: Djinni Create Whirlwind zone te (armed by the MA-0042/MA-0043
    // zone picker over covered creatures). Restrained while in the whirlwind;
    // the Restrained target takes 6d6 Thunder at the START of each of its
    // turns (recurring tick consumer: whirlwindService via turnStartEffects)
    // and repeats the STR save (DC indicated) at the END of each of its turns,
    // ending the effect on itself on a success (generic repeat-save consumer:
    // repeatSaveService via navigationHandlers turn-END). A successful save
    // pays nothing (dc_success:none). Concentration anchor, 20-ft/turn movement,
    // enters-space re-save and once-per-turn latch are GM-enforced (§7).
    effect: 'whirlwind',
    label: 'Whirlwind (Zone)',
    description: 'Inside a djinni whirlwind (20-foot-radius Cylinder): Restrained. At the start of each of its turns the Restrained target takes 6d6 Thunder damage; at the end of each of its turns it repeats the STR save (DC indicated), ending the effect on itself on a success. A successful initial save pays no damage. Concentration anchor, 20-ft/turn movement and the once-per-turn latch are GM-enforced.',
    icon: 'fa-hurricane',
    cls: 'effect-debuff',
    group: 'Spells',
    fields: ['source', 'dc', 'saveType'],
  },

  // ── Lair ─────────────────────────────────────────────────
  {
    // Cadence clause: enforcement-on ⇒ rounds:1 maturing at the initiative-20
    // round-wrap seam (RAW-exact via drainRoundWrapClocks); enforcement-off ⇒
    // the legacy rounds:2 nearest-seam approximation (saveProcessing's
    // grantDreamPlaneBanishment arms it unconditionally). The clock field
    // values stay dev-side per the #616 idiom; the rendered copy keeps the
    // behavioral fact in player words (#633-f/u-1 adjudication).
    // Contested-check clause: the engine runs no Charisma-contest consumer
    // (fixpass#674 merits trace 2026-12-18: zero — saveProcessing's grant
    // lane arms the banish te + the round-wrap removal only; the badge
    // tooltip is display-only), so the early-escape contest is a GM call.
    // Absence rationale dev-side per the #616 register (#640-F1 sibling;
    // the cadence clause below is #640's KEEP — untouched).
    effect: 'lair_dream_plane',
    label: 'Dream Plane (Lair)',
    description: 'Banished to a dream plane by a gold dragon\'s lair action: the target is banished to an imagined plane until the effect ends on initiative count 20 on the next round (cadence engine-clocked: the expiry matures at the initiative-20 round wrap when enforcement: zones is on; while off, it is a nearest-seam approximation rather than the RAW cadence). Escaping early requires an action and a Charisma check contested by the dragon\'s — GM-enforced. Reappearance placement is GM-enforced.',
    icon: 'fa-cloud-moon',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source'],
  },
  {
    // Dispel-by-light-level adjudication is GM-enforced: the engine carries no
    // light-level model, so the "spell of 2nd level or lower" dispel check is
    // a GM call (the te marks the darkness zone only).
    effect: 'lair_darkness',
    label: 'Magical Darkness (Lair)',
    description: 'Inside magical darkness (15-foot radius, lair action): heavily obscured — darkvision can\'t see through it and nonmagical light can\'t illuminate it. Overlapping light created by a spell of 2nd level or lower is dispelled — GM-enforced. No saving throw. Lasts until the dragon dismisses it, uses this lair action again, or dies.',
    icon: 'fa-moon',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source'],
  },
  {
    // Turn-end repeat: engine-consumed by zoneRepeatTurnEndService (H3 §17)
    // while zones enforcement is on — the picker-armed zone carries the save
    // contract on the caster tracking stamp (full damage on fail / half on
    // success); enforcement off ⇒ zero consumer, GM-adjudicated. The rendered
    // copy carried the pre-H3 absence confession until the #633-f/u-1
    // per-site adjudication flipped it to the conditional idiom.
    effect: 'lair_insect_cloud',
    label: 'Insect Cloud (Lair)',
    description: 'Inside a swarming-insect cloud (20-foot radius, lair action): Lightly Obscured. CON save (DC indicated) when the cloud appears, taking Piercing damage on a failed save, half on a success. A creature that ends its turn in the cloud takes the same damage again — engine-consumed at the turn-end seam when zones enforcement is on (enforcement: zones); GM-adjudicated while off. Lasts until the dragon dismisses it, uses this lair action again, or dies.',
    icon: 'fa-bug',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source', 'dc'],
  },
  {
    // NPC turn-end auto-repeat merits (fixpass#674, 2026-12-18): the
    // turn-END zone-save consumer INFRASTRUCTURE exists —
    // zoneRepeatTurnEndService (H3 §17, the insect-cloud class) consumes
    // te.repeatTurnEnd + a save DC — but the sand-cloud rows never arm that
    // gate: monsters.json authors zone.repeat_save as a BOOLEAN (no
    // repeat_turn_end), so zoneTeForAction stamps repeatTurnEnd:false and
    // ma0610ZoneDescriptors maps only OBJECT-shaped repeat_save. The
    // absence is TRUE for this te, yet the framing is dropped anyway: the
    // copy must not imply the consumer class doesn't exist. The real engine
    // leg is the PC badge-click repeat save (blinded condition meta →
    // createRollConditionSaveHandler); the NPC auto-repeat + 1-minute
    // expiry (no engine clock on the condition) stay GM-enforced. Rationale
    // dev-side per the #616 register (#640-F1 sibling).
    effect: 'lair_sand_cloud',
    label: 'Sand Cloud (Lair)',
    description: 'Inside a swirling sand cloud (20-foot radius, lair action): blinded. CON save (DC 15) when the cloud appears; on a failed save the target is Blinded for 1 minute. A creature can repeat the CON save at the end of each of its turns, ending the effect on itself on a success — badge-click repeat save enforced for PCs (DC stamped on condition meta); NPC turn-end auto-repeat and 1-minute expiry are GM-enforced. Lasts until the dragon dismisses it, uses this lair action again, or dies.',
    icon: 'fa-smog',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source', 'dc'],
  },
  {
    effect: 'lair_fog_cloud',
    label: 'Fog Cloud (Lair)',
    description: 'Inside a magical fog cloud (20-foot radius, lair action): lightly obscured. No saving throw (canonical fog cloud lair action). Lasts until initiative count 20 on the next round — cadence engine-clocked at the initiative-20 round wrap when zones enforcement is on (enforcement: zones); advisory while enforcement is off.',
    icon: 'fa-smog',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source'],
  },
  {
    // Terrain/area-damage adjudication is GM-enforced: no terrain/area-damage
    // subsystem exists in this engine, so the piercing tick is a GM call (the
    // te marks the spike-growth terrain only). Re-cast dismissal is
    // GM-enforced too: no consumer clears the prior marker when the lair
    // action is used again (the GM re-marks or clears) — the absence framing
    // stays dev-side per the #616 idiom.
    effect: 'lair_spike_growth',
    label: 'Stone Spikes (Lair)',
    description: 'Spike-growth terrain (20-foot-radius sphere, lair action): difficult terrain; creatures moving there take piercing damage — GM-enforced. Lasts until the dragon uses this lair action again or the dragon dies — GM-enforced.',
    icon: 'fa-mountain',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source'],
  },
  {
    // Movement-cost adjudication is GM-enforced (no movement-cost consumer in
    // this engine — the 2-ft-per-foot cost clause is the operational rule the
    // GM applies).
    effect: 'lair_slimy_ground',
    label: 'Slimy Ground (Lair)',
    description: 'Slimy difficult terrain (beholder lair action; canonical 50-foot square, modeled as 25-ft radius): the area is difficult terrain — moving 1 foot costs 2 feet — GM-enforced. No saving throw. Lasts until initiative count 20 on the next round — cadence engine-clocked at the initiative-20 round wrap when zones enforcement is on (enforcement: zones); advisory while enforcement is off.',
    icon: 'fa-hand-dots',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source'],
  },
  {
    // Light-level + movement-cost adjudication is GM-enforced (no consumer for
    // either in this engine — the obscured/difficult-terrain states and the
    // 2-ft-per-foot cost are the operational rules the GM applies).
    effect: 'lair_spectral_eyes',
    label: 'Spectral Eyes and Tentacles (Lair)',
    description: 'Spectral eyes and tentacles zone (death tyrant lair action; canonical 50-foot cube, modeled as 25-ft radius): to creatures other than the tyrant the area is lightly obscured AND difficult terrain (moving 1 foot costs 2 feet) — GM-enforced. No saving throw. Lasts until initiative count 20 on the next round — cadence engine-clocked at the initiative-20 round wrap when zones enforcement is on (enforcement: zones); advisory while enforcement is off.',
    icon: 'fa-eye',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source'],
  },
  {
    // Rescue adjudication is GM-enforced: the engine carries no rescue/escape
    // consumer, so the DC 15 Strength-check release is a GM call (the te marks
    // the mud zone only) — the absence framing stays dev-side per the #616
    // idiom (#633-f/u-1 adjudication). W8(b) ruling (2026-12-18 — gated
    // addendum 16 + SESSION 25 wave 8): the initiative-20 event is the RAW
    // HARDENING (the Strength DC to work free rises to 20), NOT a zone expiry;
    // the zoneDurationClock guard REFUSES to cadence-clock mud-shaped durations
    // ("bounded by re-cast"), and no producer lane arms this te (GM manual-add
    // via EffectAdder) — so the copy restates the hardening + the re-cast-
    // bounded duration and claims no cadence-clocked expiry (#640's engine-
    // verified trace: the old cadence tail was vacuous).
    effect: 'lair_mud',
    label: 'Liquid Mud (Lair)',
    description: 'In 3-foot-deep mud (10-foot square, modeled as radius, lair action): Dexterity save (DC indicated) when the mud appears; on a failed save the target is restrained until freed by a DC 15 Strength check action — GM-enforced. Moving 1 foot costs 2 feet of movement — GM-enforced. Lasts until the dragon uses this lair action again or the dragon dies; on initiative count 20 the next round the mud hardens and the Strength DC to work free rises to 20 — GM-enforced.',
    icon: 'fa-water',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source', 'dc'],
  },
  {
    // Turn-start repeat-save adjudication is GM-enforced: no turn-start
    // zone-save consumer exists for lair clouds (the cast-lane recurring
    // turn-start saves cover grease/sleet_storm/stinking_cloud/web only), so
    // the repeat save is a GM call — the absence framing stays dev-side per
    // the #616 idiom (#633-f/u-1 adjudication). The duration cadence tail is
    // the family KEEP (load-bearing enforcement-conditional honesty).
    effect: 'lair_volcanic_gas',
    label: 'Volcanic Gas (Lair)',
    description: 'Inside a volcanic-gas cloud (20-foot-radius sphere, lair action): lightly obscured. CON save (DC indicated) when the cloud appears; on a failed save the target is Poisoned until the end of its turn and Incapacitated while poisoned in this way. A creature that starts its turn in the cloud repeats the save — GM-enforced. Lasts until initiative count 20 on the next round — cadence engine-clocked at the initiative-20 round wrap when zones enforcement is on (enforcement: zones); advisory while enforcement is off.',
    icon: 'fa-smog',
    cls: 'effect-debuff',
    group: 'Lair',
    fields: ['source', 'dc'],
  },

  // ── Movement ────────────────────────────────────────────
  {
    effect: 'ac_penalty',
    label: 'AC Penalty',
    description: 'The creature\'s Armor Class is reduced by N.',
    icon: 'fa-shield-halved',
    cls: 'effect-disadvantage',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 2 },
  },
  {
    // MA-0553/MA-1531: Darkmantle "Crush" + Stirge "Proboscis" hit-clause
    // (MA-0016/MA-0542 te route) — a hit attaches the attacher. STATE STAMP
    // ONLY: the attach/detach/suffocation state machine is unbuilt (§69
    // grapple-family advisory) — no fabricated Blinded grant. Attach
    // consequences ride the description as GM-enforced advisory; MA-0434
    // advisory-duration family. Copy generalized to carry both hosts:
    // darkmantle (Speed 0, moves with target, DC 13 Athletics detach) and
    // stirge (2d4 Necrotic turn-start tick, 5-ft movement / action detach).
    effect: 'attached',
    label: 'Attached',
    description: "A darkmantle or stirge is attached. Darkmantle: Speed 0, moves with the target, attacks only it with Advantage. Blinded + suffocating only while covering on an Advantage hit; detach with a DC 13 Strength (Athletics) action. Stirge: the target takes 5 (2d4) Necrotic damage at the start of each of the stirge's turns; the stirge detaches by spending 5 feet of movement, and the target or a creature within 5 feet can detach it as an action — GM-enforced.",
    icon: 'fa-circle-dot',
    cls: 'effect-debuff',
    group: 'Movement',
    fields: ['source'],
  },
  {
    // CLA-041: Branches of the Tree (Path of the World Tree lv6, 2024
    // Barbarian) save-fail teleport marker. There is NO grid token-movement
    // consumer app-wide (§70; CLA-320 psychic teleport / CLA-384 warping
    // implosion accepted marker model) — the te records that the target was
    // teleported to a space within 5 feet of the barbarian (GM-enforced
    // position gridless); the value carries the RAW teleport range.
    effect: 'branches_of_the_tree_teleport',
    label: 'Tree-Branch Teleport',
    description: 'The creature was teleported by Branches of the Tree to an unoccupied space within 5 feet of the barbarian (marker — token position is GM-enforced gridless).',
    icon: 'fa-tree',
    cls: 'effect-neutral',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 5 },
  },
  {
    // MA-1012: Ice Devil "Ice Spear" hit-clause composite rider ("Until the
    // end of its next turn, the target can't take a Bonus Action or Reaction,
    // its Speed decreases by 10 feet, and it can move or take one action on
    // its turn, not both"). The hit_target_effect passthrough carries ONE te
    // (MA-0542/MA-0733/MA-0995 single-string shape), so the rider rides as a
    // composite: conditionEffects.js folds the speed_reduction + no_reactions
    // legs (MA-0087 trio consumers; te.value||10 = RAW −10 ft) and the badge
    // consumer states the grip. The Bonus-Action block and the move-or-one-
    // action-not-both economy clauses have no consumer channel app-wide
    // (§70 — GM-enforced advisory copy). Clock via the passthrough's ONE
    // addExpiration anchored on the ice devil (§38; RAW end-of-turn anchor
    // is the accepted advisory residual, MA-0542 twin). The spear-returns
    // clause is advisory-only (row description).
    effect: 'frozen_grip',
    label: 'Frozen Grip',
    description: 'Frozen by an Ice Devil\'s Ice Spear: Speed is reduced by N feet and it can\'t take Reactions until the end of its next turn; it can\'t take a Bonus Action and it can move or take one action on its turn, not both (Bonus Action block and the move-or-action economy are GM-enforced). The spear returns to the devil\'s hand after a ranged attack (advisory).',
    icon: 'fa-snowflake',
    cls: 'effect-debuff',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 10 },
  },
  {
    // CLA-315: first in-app producer of trigger:'falling' events app-wide.
    // One-shot GM stamp: applyEffectTabEntry delegates to fallDamage.js which
    // rolls 2d10 bludgeoning per 10 feet fallen (max 20d10), applies the
    // damage via applyDamageToTarget with trigger:'falling' stamped onto the
    // campaign lastAttack, and logs fall_damage. No persisted te — the chip
    // IS the fall event, not a state. Reaction consumers (Slow Fall
    // damageReductionHandler.js, Feather Fall featherFallHandler.js) press
    // against the stamped lastAttack afterwards.
    effect: 'falling',
    label: 'Falling',
    description: 'The creature falls N feet: 2d10 bludgeoning per 10 feet fallen (max 20d10) is rolled and applied immediately, and the event is stamped as a falling trigger so Slow Fall and Feather Fall Reactions can be pressed against it (RAW: creature also lands Prone — GM-enforced).',
    icon: 'fa-person-falling',
    cls: 'effect-debuff',
    group: 'Movement',
    fields: ['value'],
    defaults: { value: 10 },
  },
  {
    effect: 'push',
    label: 'Pushed',
    description: 'The creature was pushed N feet straight away from the source.',
    icon: 'fa-hand',
    cls: 'effect-debuff',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 10 },
  },
  {
    effect: 'speed_half',
    label: 'Speed Halved',
    description: 'The creature\'s Speed is halved until the end of its next turn (MA-0073 Scorching Sands failed-save clause).',
    icon: 'fa-gauge-high',
    cls: 'effect-debuff',
    group: 'Movement',
    fields: ['source'],
  },
  {
    effect: 'speed_zero',
    label: 'Speed 0',
    description: 'The creature\'s Speed is 0 until the end of its next turn (MA-0146 Freezing Burst failed-save clause).',
    icon: 'fa-gauge-simple',
    cls: 'effect-speed-zero',
    group: 'Movement',
    fields: ['source'],
  },
  {
    effect: 'speed_reduction',
    label: 'Speed Reduced',
    description: 'The creature\'s Speed is reduced by N feet.',
    icon: 'fa-minus',
    cls: 'effect-speed-zero',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 10 },
  },
  {
    effect: 'telekinetic_movement',
    label: 'Telekinetic Moved',
    description: 'The creature was moved up to N feet by telekinetic force.',
    icon: 'fa-hand',
    cls: 'effect-neutral',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 30 },
  },
  {
    effect: 'teleport_swap_with_illusion',
    label: 'Illusion Swap',
    description: 'The creature teleported, swapping places with its Invoke Duplicity illusion (up to N feet).',
    icon: 'fa-arrows-rotate',
    cls: 'effect-neutral',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 30 },
  },
  {
    effect: 'warping_implosion_teleport',
    label: 'Warping Implosion',
    description: 'The creature cast Warping Implosion, teleporting to an unoccupied space within 120 feet.',
    icon: 'fa-arrow-right-arrow-left',
    cls: 'effect-neutral',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 120 },
  },
  {
    // MA-1459: Shambling Mound Charged Tendril size-conditional pull reuses
    // this te (registry rule: check existing before registering — no
    // duplicate pulled_5ft). Producer added on the attack-hit lane
    // (handlePlainDamage.applyHitPullClause): value = feet pulled (5 RAW),
    // duration 'instant' + NO addExpiration clock — byte-mirroring the PC
    // Warping Implosion pull-marker grant (SaveAttackAoeModal:191/:1485),
    // which has no cleanup consumer (badge-remove/admin clear residual, §70/
    // §165 lineage). Token position stays GM-enforced (grep-zero token-move
    // consumer, §42 gridless advisory — the grant log carries the note).
    effect: 'pulled_toward',
    label: 'Pulled Toward',
    description: 'The creature was pulled N feet straight toward the source (Warping Implosion failed save, or a monster attack-hit pull, e.g. Charged Tendril pulls a Medium or smaller target 5 feet). Token position is GM-enforced.',
    icon: 'fa-arrows-to-circle',
    cls: 'effect-debuff',
    group: 'Movement',
    fields: ['source', 'value'],
    defaults: { value: 5 },
  },
]

// ── te-row advisories ────────────────────────────────────────
// An ADVISORY is an informational stamp an adjudication lane writes ON an
// existing te row (te.advisory) when the row's fate no longer matches what
// its standing would imply — never a te.effect key, never a picker entry
// (EffectAdder reads TARGET_EFFECT_DEFINITIONS only), never a sweep
// participant: it carries no clock and no `until` marker and is cleared
// only when the owning te row is removed or replaced (class-5 manual-GM
// doctrine, AGENTS.md Duration policy). Producers stamp the KEY; every
// renderer resolves the hint copy through getEffectAdvisory so the text
// lives in exactly one place.
const TARGET_EFFECT_ADVISORIES = {
  save_lapsed: {
    labelSuffix: ' (lapsed)',
    hint: 'Escape save succeeded but the effect lapsed — the adjudication was resolved after its continuation was lost, so this effect is NOT actually holding the creature. Remove it manually (× on this badge).',
  },
}

/**
 * Look up an advisory definition stamped on a te row (te.advisory).
 * @param {string} advisoryKey
 * @returns {{labelSuffix: string, hint: string}|undefined}
 */
function getEffectAdvisory(advisoryKey) {
  return TARGET_EFFECT_ADVISORIES[advisoryKey]
}

/**
 * Look up a targetEffect definition by its effect key.
 * Use this in handler code before creating a new targetEffect to ensure it exists in the registry.
 * @param {string} effectKey
 * @returns {TargetEffectDef|undefined}
 */
function getEffectDefinition(effectKey) {
  return TARGET_EFFECT_DEFINITIONS.find(def => def.effect === effectKey)
}

/**
 * Register or update a targetEffect entry in the campaign runtime store.
 * Handles the read-findIndex-merge-write pattern for badge display on CreatureCard.
 * @param {string} campaignName
 * @param {string} targetName
 * @param {string} effectKey
 * @param {string} source
 * @param {Object} [extraProps={}] - Additional properties merged into the effect object
 */
function registerTargetEffect(campaignName, targetName, effectKey, source, extraProps = {}) {
  const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || []
  const existingIndex = storedEffects.findIndex(
    te => te.target === targetName && te.effect === effectKey && te.source === source
  )
  const newEffect = { target: targetName, effect: effectKey, source, duration: 'concentration', ...extraProps }
  let updatedEffects
  if (existingIndex >= 0) {
    updatedEffects = [...storedEffects]
    updatedEffects[existingIndex] = newEffect
  } else {
    updatedEffects = [...storedEffects, newEffect]
  }
  writeTargetEffectsBucket(updatedEffects, campaignName, true)
}

/**
 * Read the live te an active creature carries for a registry effect key.
 * MA-0038: concentration-save consumers use this to see te written by
 * monster failed-save clauses (e.g. concentration_disadvantage).
 */
function getActiveTargetEffect(campaignName, targetName, effectKey) {
  const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName)
  if (!Array.isArray(storedEffects)) return null
  return storedEffects.find(te => te.target === targetName && te.effect === effectKey) || null
}

// Ability-scoped save-disadvantage te keys folded by the shared matcher at
// every save-roll seam (MA-1352 + CLA-107 Eldritch Hex).
const ABILITY_SAVE_DISADVANTAGE_TE_KEYS = ['ability_save_disadvantage', 'hex_save_disadvantage']

/**
 * MA-1352: ability-scoped save-disadvantage consumer match. saveType arrives
 * at the save-roll seams as a full word ('Intelligence') or abbreviation;
 * te.ability stores the lowercase abbreviation ('int') — hex_save_disadvantage
 * carries the chooser's uppercase key ('DEX') (CLA-107). Non-consuming — the
 * te persists until its anchored expiration clock clears it.
 */
function abilitySaveDisadvantageActive(targetEffects, targetName, saveType) {
  const abbr = String(saveType || '').toLowerCase().slice(0, 3)
  if (!abbr) return false
  return (targetEffects || []).some(te => te.target === targetName
    && ABILITY_SAVE_DISADVANTAGE_TE_KEYS.includes(te.effect)
    && String(te.ability || '').toLowerCase() === abbr)
}

export { TARGET_EFFECT_DEFINITIONS, getEffectDefinition, getEffectAdvisory, registerTargetEffect, getActiveTargetEffect, abilitySaveDisadvantageActive }
