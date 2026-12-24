import { getLevelAfterLongRest } from '../../combat/conditions/exhaustionRules.js'
import { evaluateAutoExpression } from '../../combat/automation/automationExpressions.js'

export function getHitDieSize(playerStats) {
  const hitDieStr = playerStats?.class?.hit_point_die || playerStats?.class?.hit_die;

  if (hitDieStr != null) {
    const die = parseInt(String(hitDieStr).replace(/[^0-9]/g, ''), 10);
    if (!isNaN(die)) return die;
   }

  return 8;
}

const SHORT_REST_RESOURCE_LABELS = [
    { key: 'channelDivinityCharges', label: 'Channel Divinity', classes: ['Cleric', 'Paladin'] },
    { key: 'wildShapeUses', label: 'Wild Shape', classes: ['Druid'] },
    { key: 'secondWindUses', label: 'Second Wind', classes: ['Fighter'] },
    { key: 'actionSurgeUses', label: 'Action Surge', classes: ['Fighter'] },
    { key: 'focusPoints', label: 'Focus Points', classes: ['Monk'] },
    { key: 'psionicEnergy', label: 'Psionic Energy', classes: ['Fighter'], subclasses: ['Psi Warrior'] },
    { key: 'psionicEnergy', label: 'Psionic Energy', classes: ['Rogue'], subclasses: ['Soulknife'] },
    { key: 'telekineticThrustUses', label: 'Telekinetic Thrust', classes: ['Fighter'], subclasses: ['Psi Warrior'] },
    { key: 'superiorityDice', label: 'Superiority Dice', classes: ['Fighter'], subclasses: ['Battle Master'], styles: ['Superior Technique'] },
    { key: 'naturalRecoverySlots', label: 'Natural Recovery (Spell Slots)', classes: ['Druid'], subclasses: ['Circle of the Land'] },
    { key: 'arcaneRecoveryLevels', label: 'Arcane Recovery (Spell Slots)', classes: ['Wizard'] }
];

export function getShortRestResourceLabels(playerStats) {
    const className = playerStats?.class?.name;
    const subclassName = playerStats?.class?.subclass?.name || playerStats?.class?.major?.name;
    const fightingStyles = playerStats?.class?.fightingStyles || [];

    return SHORT_REST_RESOURCE_LABELS.filter(entry => {
        if (!entry.classes.includes(className)) return false;
        // FS-010: a subclass-gated label also passes for holders of a
        // matching fighting style (Superior Technique grants Superiority Dice).
        if (entry.subclasses && !entry.subclasses.includes(subclassName)) {
            if (!entry.styles || !entry.styles.some(s => fightingStyles.includes(s))) return false;
        }
        return true;
       }).map(entry => entry.label);
}

export function computeHitDieRecovery(rollValue, conBonus) {
  return Math.max(1, rollValue + conBonus)
}

// PP60 row 6 (fixpass#755) + owner ruling Q6 2026-12-19 (EXTEND): the Durable
// feat's minimum hit-die recovery floor — the feats.json 'min_hp_recovery_hit_die'
// row: "the minimum number of hit points you regain from the roll equals twice
// your Constitution modifier (minimum of 2)". The feat text "When you roll a
// Hit Die to regain hit points" covers EVERY hit-die healing lane, so this one
// machinery serves both: the short-rest modal's Roll One/Roll All (#755) and the
// self_healing hit_die_roll lane (healingHandler). The floor rides the row's OWN
// bonusExpression ("2 * CON modifier_min_2" — the owner-ratified token shape +
// the _min_ clamp idiom) through the engine's canonical evaluator — no
// hardcoded rule value. Null when the character lacks the feat; a loud
// console.error (never a silent NaN) when a malformed row cannot resolve.
// The refusal tag below is FROZEN by the #755 pin
// (ShortRestModal.durableFloor.test.jsx) — do not re-tag it without an owner
// ruling, even though the machinery now serves two lanes.
export function computeDurableHitDieFloor(playerStats) {
  const durable = (playerStats?.automation?.passives ?? []).find(p => p.effect === 'min_hp_recovery_hit_die');
  if (!durable) return null;
  const floor = evaluateAutoExpression(durable.bonusExpression, playerStats);
  if (typeof floor !== 'number') {
    console.error('[ShortRestModal] Durable floor expression could not be resolved:', durable.bonusExpression);
    return null;
  }
  return floor;
}

export function computeShortRestHpNewCurrent(currentHp, maxHp, recoveredAmount) {
  const base = currentHp != null && currentHp !== '' ? Number(currentHp) : maxHp
  return Math.min(maxHp, base + (recoveredAmount || 0))
}

// SHORT REST RESET: For once-per-turn trackers that reset on short rest, add the key
// to SHORT_REST_RESOURCES array below. The applyShortRest function sets all keys in
// this array to null via setRuntimeBatch. Use the _<Name>_usedRound key pattern.
//
// LONG REST RESET: For once-per-turn trackers that reset on long rest, add the key
// to LONG_REST_RESOURCES array below. The applyLongRest function sets all keys in
// this array to null via setRuntimeBatch. Use the _<Name>_usedRound key pattern.
//
// Ownership classification (improve tracked-resource-ghost-keys, 2026-11-14):
// every key below that is also a STATICALLY_OWNABLE seed
// (trackedResources.js GATED_TRACKED_KEYS) is null-re-armed ONLY for
// characters whose load-baked `_trackedResources` carries it (buildLongRest
// CharData guard); keys NOT in that list are handler-owned latches /
// universal lanes and keep the unconditional null fan-out BY DESIGN
// (CLA-130: they are never in `_trackedResources`, even for their owners —
// e.g. tranceOfOrderUses, warriorofthegodsPool, warpingImplosionUses,
// healingHandsUses, thiefsReflexesUses — see HANDLER_OWNED_LATCH_KEYS).
//
// INITIATIVE RESET: For once-per-turn trackers that reset when the character rolls
// initiative, add setRuntimeValue(playerStats.name, '_TrackerName_usedRound', null, campaignName)
// inside useInitiativeEffects.js handleInitiativeRolled handler.

export const SHORT_REST_RESOURCES = [
  'channelDivinityCharges',
  'wildShapeUses',
  'psionicEnergy',
  // CLA-355: Telekinetic Thrust re-arms on a Short or Long Rest (app-data truth)
  'telekineticThrustUses',
  // S300 re-audit: 'warPriestUses' LEFT this array — the War Priest
  // short-rest recharge is 2024-ONLY (2024 book: "You regain all expended uses
  // when you finish a Short or Long Rest"; 2014 PHB p.63: "You regain all
  // expended uses when you finish a long rest" — LR-only), and this array fans
  // out unconditionally (CLA-048 law). The 2024 re-arm rides the ruleset-gated
  // addWarPriestShortRestReArm helper (restRules-shortRest.js — the Dark One's
  // Own Luck shape); the Long Rest null re-arm below stays for both editions.
  'focusPoints',
  'superiorityDice',
  'kiPoints',
  // improve ghost-keys: the all-lowercase Action Surge twin was retired with the
  // catalog case-dup seed (trackedResources.js CASE-DUP note) — the 2026-11-15
  // uses-key convention convergence (src/services/shared/usesKey.js) makes the
  // camelCase 'actionSurgeUses' below the ONLY casing: diverse.js now derives the
  // extra_action resourceKey through the shared helper. Null re-arm stays
  // load-bearing for the runtime row extraActionHandler writes (CLA-130).
  'actionSurgeUses',
  'actionSurgeUsedThisRound',
  'adrenalineRushUses',
  // CLA-048: Celestial Revelation recharge is 'long_rest' (2024 races.json) —
  // it must NOT re-arm on a Short Rest; LONG_REST_RESOURCES owns the key.
  '_War_Gods_Blessing_active',
  // S295 census (shared-key rest-re-arm integrity): 'spellThiefUses' was
  // REMOVED from this array. The 2024 Rogue > Arcane Trickster lv17
  // 'Spell Thief' row (public/data/2024/classes.json) authors a
  // LONG-REST-ONLY face — automation.oncePerLongRest:true + "Once per Long
  // Rest" (2024 PHB p.132-133, book-verified) — spellThiefHandler refuses
  // with "Recharges after a Long Rest" (pool default 1), and the Long Rest
  // lane re-arms it via the dedicated resetSpellThiefTracking (=1) plus the
  // LONG_REST_RESOURCES batch null below. This unconditional fan-out would
  // re-arm the spent use at a SHORT rest — the face the disk/book deny
  // (CLA-048 law: a long-rest-only key must NOT ride this array;
  // LONG_REST_RESOURCES owns it). The key is edition-EXCLUSIVE (2024-only —
  // no 5e 'Spell Thief' row exists and no 5e lane writes the key), so unlike
  // the S294 shared-key shape NO ruleset gate is needed: plain removal is
  // the whole fix. Pin: restRules-constants.s295-spell-thief.test.js.
   'strokeOfLuckUsed',
   '_Boon_of_Combat_Prowess_usedRound',
    'encouragingSongUses',
     'piercerPunctureUsedThisTurn',
     'poisonedWeaponsActive',
       '_Savage_Attacker_usedRound',
       '_Shield_Bash_usedRound',
        '_Hamstring_usedRound',
        '_friendsCastTargets',
   'illusorySelfUses',
   // S265: 2014 Archfey Misty Escape — PHB "Once you use this feature, you
   // can't use it again until you finish a short or long rest" (three mirrors:
   // sage5e/dnd5e.wikidot/tgla). The 2014 row declares uses:1 +
   // recharge:'short_or_long_rest'; mistyEscapeHandler latches the spend on
   // mistyEscapeUses and BOTH seams must re-arm it (CLA-130: a latch missing
   // from the reset lists dies permanently). The 2024 leg rides the Steps-of-
   // the-Fey pool instead — a different key, LR-only cadence.
   'mistyEscapeUses',
   // S275: the 2014 Archfey Fey Presence + Dark Delirium siblings — same
   // book rest clause ("Once you use this feature, you can't use it again
   // until you finish a short or long rest" / "You must finish a short or
   // long rest before you can use this feature again"; three mirrors). The
   // 2014 rows declare uses:1 + recharge:'short_or_long_rest';
   // archfeyPresenceHandlers latches the spends on feyPresenceUses /
   // darkDeliriumUses and BOTH seams must re-arm them (CLA-130).
   'feyPresenceUses',
   'darkDeliriumUses',
   'relentlessRageUses',
   // CLA-140: Fiendish Resilience re-chooses on a Short OR Long Rest (classes.json
   // "when you finish a Short or Long Rest"). Short Rest clears ONLY the re-choose
   // latch; _Fiendish_Resilience_chosenType persists ("until you choose a different one").
   '_fiendishResilienceUsed'
 ]

export function getShortRestResources() {
  return [...SHORT_REST_RESOURCES]
}

// Deduped 2026-12-18 (fixpass#617 📌 hygiene batch 4): a legacy second block
// repeated 16 keys already registered above (null re-arm is idempotent — dead
// weight only); first occurrences kept, membership unchanged (every pin is
// membership/iteration-based).
export const LONG_REST_RESOURCES = [
  'healingHandsUses',
  'ragePoints',
  'bardicInspirationUses',
  'channelDivinityCharges',
  'wildShapeUses',
  'secondWindUses',
  'psionicEnergy',
  'focusPoints',
  'uncannyMetabolismUses',
  'sorceryPoints',
  'arcaneRecoveryLevels',
  'superiorityDice',
  'kiPoints',
  'actionSurgeUses',
  'actionSurgeUsedThisRound',
  // CLA-360: Thief's Reflexes extra_action recharges on a long rest (null = re-armed).
  'thiefsReflexesUses',
  'layOnHandsPool',
  'preserveLifePool',
  'gloriousDefenseUses',
  'luckyPoints',
  'adrenalineRushUses',
  '_celestialRevelationUses',
  '_War_Gods_Blessing_active',
  'spellThiefUses',
   'strokeOfLuckUsed',
   '_Boon_of_Combat_Prowess_usedRound',
   'encouragingSongUses',
    '_Charge_Attack_usedRound',
   '_FastHands_usedRound',
   'clockworkCavalcadeUses',
   '_CunningAction_usedRound',
   '_Cleave_UsedRound',
   '_Nick_UsedRound',
   'surgeUsedRound',
   'illusoryRealityUsedRound',
   'portentUsedThisTurn',
   'psionicStrikeUsedThisTurn',
     '_BrutalStrike_usedRound',
      '_fortifiedHealth_usedRound',
      '_auraOfVitalityFree_usedRound',
      '_Shield_Bash_usedRound',
       '_Hamstring_usedRound',
       'piercerPunctureUsedThisTurn',
     '_Savage_Attacker_usedRound',
     '_friendsCastTargets',
  'psychicWhispersFreeUsed',
  'innateSorceryUses',
  'psychicVeilUses',
  'sorcerousRestorationUses',
  'zealousPresenceUses',
  'intimidatingPresenceUses',
  'rageOfTheGodsUses',
  'divineInterventionUses',
  'wholenessOfBodyUses',
  'wildResurgenceReversedThisRest',
  'indomitableUses',
  'warriorofthegodsPool',
  'naturalRecoveryFreeCast',
  'naturalRecoveryFreeCastUsed',
  'naturalRecoverySlots',
  // CLA-050: Circle of the Land land choice is re-made after each Long Rest —
  // cleared in the atomic batch so the badge/spell grants drop and the chooser re-prompts.
  '_circleOfTheLandType',
  'wardingFlareUses',
  '_Star_Map_freeCastCount',
  '_Dragon_Companion_freeCastCount',
  '_Contact_Patron_freeCastCount',
  'mysticArcanumLevel6',
  'mysticArcanumLevel7',
  'mysticArcanumLevel8',
  'mysticArcanumLevel9',
   '_Phantasmal_Creatures_freeCastCount',
    '_Fey_Reinforcements_freeCastCount',
    // CLA-138: the arm-time "Skip Concentration" choice is consumed with the free
    // cast; a spent latch and an untouched choice both null re-arm at LR.
    '_Fey_Reinforcements_noConcentration',
     '_Misty_Wanderer_freeCastCount',
     "_Paladin's_Smite_freeCastCount",
    // CLA-130: Faithful Steed (2024 Paladin lv5, classes.json free_spell
    // uses:1 recharge:"long_rest") — the spell row spends
    // `_Faithful_Steed_freeCastCount` to 0 via spellPreparationService.
    // Null re-arm restores the free use (featureFreeCastCount falls back to
    // entry.uses=1, re-arming the "Free Cast" badge). Missing registration
    // killed the free use permanently after one cast (CLA-096/099 family rule:
    // every latch belongs in LONG_REST_RESOURCES or the use dies).
    '_Faithful_Steed_freeCastCount',
    // CLA-130 family safety-net: Favored Enemy's latch also gets the batch
    // null re-arm here (the dedicated resetFlags site in restRules-longRest.js
    // stays authoritative; null+null is idempotent).
    '_Favored_Enemy_freeCastCount',
    // FT-035: Fey Touched feat free-cast latch family, keyed by the FEATURE name
    // ('Fey Magic') by the spellPreparationService writers — the shared latch spent by
    // the chosen-spell cast (adjustRechargeCounter) and the per-spell latch spent by
    // the fixed Misty Step cast (adjustPerSpellCounter). Null re-arm returns BOTH free
    // badges after a Long Rest (the :567 loop re-arms the per-spell key from the
    // automation entry; this registration is the batch safety net). CLA-130 family
    // rule: a latch missing here dies permanently.
    '_Fey_Magic_freeCastCount',
    '_Fey_Magic_Misty_Step_freeCastCount',
       'breathWeaponUses',
  'stonecunningUses',
  'naturesVeilUses',
  'favoredEnemyUses',
   'tirelessUses',
   'moonlightStepUses',
   'dreadAmbushUses',
   'cosmicOmenUses',
      'relentlessRageUses',
      'persistentRageUsed',
       'aspectOfTheWildsUsedThisRest',
       'aspectOfTheWildsOption',
    'elderChampionRestUsed',
    'avengingAngelRestUsed',
  'warpingImplosionUses',
  'restoreBalanceUses',
  'restoreBalanceArmed',
  'tranceOfOrderUses',
  'tamedSurgeUses',
    'featsOfChaosUses',
    'featsOfChaosActive',
    'magicalCunningUsed',
     '_Steps_of_the_Fey_freeCastCount',
     '_Detect_Thoughts_freeCastCount',
     'beguilingDefensesUses',
     'illusorySelfUses',
     // S265: 2014 Archfey Misty Escape once-per-rest latch (see the
     // SHORT_REST_RESOURCES entry) — the long-rest half of the
     // short-OR-long cadence.
     'mistyEscapeUses',
     // S275: the 2014 Archfey Fey Presence + Dark Delirium once-per-rest
     // latches (see the SHORT_REST_RESOURCES entry) — the long-rest half of
     // their short-OR-long cadence (CLA-130).
     'feyPresenceUses',
     'darkDeliriumUses',
     'healinglightPool',
     'searingVengeanceUses',
    // Dark One's Own Luck: LR re-arm for BOTH rulesets. The 5e row text
    // ("...until you finish a short or long rest") ALSO demands a short-rest
    // re-arm — that leg is the ruleset-gated owned-only helper in
    // restRules-shortRest.js (addDarkOnesLuckShortRestReArm, owner ruling
    // gated addendum 6), NOT SHORT_REST_RESOURCES: that array fans out
    // unconditionally, and the 2024 row is LR-only ("Regain on Long Rest").
    'darkOnesLuckUses',
    '_fiendishResilienceUsed',
   '_boonOfEnergyResistanceUsedThisRest',
   '_Energy_Resistances_chosenTypes',
   '_guardedMind_usedRest',
   'poisonedWeaponsActive',
   '_RendMind_Used',
    // CLA-355: Telekinetic Thrust re-arms on a Long Rest (null = re-armed)
    'telekineticThrustUses',
   // CLA-382: War Priest app-data recharges on a Short Rest; the Long Rest null
   // re-arm here is the harmless superset that stops a spent numeric 0 pinning
   // the pool past a long rest via the server override.
   'warPriestUses',
    // CLA-388: a paid-but-unspent Wild Companion Find Familiar grant must not survive a
    // Long Rest ("the familiar disappears when you finish a Long Rest") — null re-arm.
    '_Wild_Companion_freeCast',
     // CLA-064: Countercharm recharge:"long_rest" (classes.json lv7) — numeric uses
     // pool on the bard; null re-arm (handler reads `stored ?? auto.uses`).
     'countercharmUses',
      // CLA-065: Cosmic Omen armed-but-unspent ±1d6 pending bonus expires with the
      // Star Map it came from ("until you finish your next Long Rest") — null clear.
      // The live store lives under the global 'cosmicOmen' characterKey and is also
      // cleared explicitly in resetStarMapOnLongRest; this registration sweeps any
      // legacy per-character copies from before the key unification.
      'cosmicOmenPendingBonus',
      // CLA-096: Draconic Flight once-per-Long-Rest use flag — null re-arm so
      // the trait is available again after a Long Rest even when the 10-minute
      // rounds clock or a retract already dropped the buff (CLA-130 rule: any
      // latch must be in LONG_REST_RESOURCES or the use dies permanently).
      'draconicFlightUsed',
      // BUG fix 2026-12-03: Heavenly Wings rides the same CLA-096 once-per-
      // Long-Rest flag shape — the Celestial Revelation Heavenly Wings commit
      // now stamps 'heavenlyWingsUsed' directly (the buffHandler dispatch that
      // used to own it always hit the false-refusal gate instead). CLA-130:
      // registered here so the Long Rest re-arms it.
      'heavenlyWingsUsed',
      // CLA-099: Dragon Wings once-per-Long-Rest uses counter + active stamp —
      // null re-arm so the trait is available again after a Long Rest even when
      // the 1-hour rounds clock or a retract already dropped the buff. The
      // handler reads `storedUses ?? auto.uses` (null = full uses).
      'dragonWingsUses',
      'dragonWingsActive',
      // CLA-226: Memorize Spell is once per Short Rest — the swap latch must
      // re-arm after ANY rest (CLA-130 rule: a latch missing from the reset
      // lists dies permanently; the short-rest flag list covers SR, this the LR).
      'memorizeSpellUsedSinceRest',
      // FT-046: Inspiring Leader once-per-rest latch — null re-arm after a
      // Long Rest (CLA-226 twin; short-rest flag list covers SR).
      'inspiringLeaderUsedSinceRest'
    ]

export function getLongRestResources() {
  return [...LONG_REST_RESOURCES]
}

export function spellSlotLevels() {
  return [1, 2, 3, 4, 5, 6, 7, 8, 9]
}

export { getLevelAfterLongRest }
