import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from '../../automation/handlers/buffs/tempHpService.js';
import { evaluateAutoExpression } from '../../combat/automation/automationExpressions.js';
import { rangeToFeet } from '../combat/rangeValidation.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { addEntry } from '../../ui/logService.js';
import { handleConfusionTurnStart } from '../../automation/handlers/spells/confusionTurnStartHandler.js';
import { applyAuraDamage, applyHolyNimbusDamage } from './auraDamageService.js';
import { cleanUpToppleConditions } from './toppleCleanup.js';
import { regainLegendaryUses } from '../../encounters/monsterLegendaryUses.js';
import { rollMonsterRecharges } from '../../encounters/monsterRecharge.js';
import { applyInfernalWoundBleedTurnStart } from '../../rules/features/infernalWoundService.js';
import { applyConstrictGrappleTurnStart } from '../features/constrictGrappleService.js';
import { applyWhirlwindTurnStart } from '../features/whirlwindService.js';
// LANE GZ (GX4=C owner ruling 2026-11-30): Guardian of Faith turn-start
// save tick — the G10-sibling pre-playerStats seam named in the lane brief
// (see guardianOfFaithHandler for the disk row quotes).
import { applyGuardianOfFaithTurnStart } from '../../automation/handlers/spells/guardianOfFaithHandler.js';
import utils from '../../ui/utils.js';
import storage from '../../ui/storage.js';
import { isRageActive } from '../../shared/isRageActive.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

const KEY = 'pendingExpirations';

function ensureArray(value, name) {
    if (!Array.isArray(value)) {
        console.error(`[expirations] Expected array for ${name}, got ${value === null ? 'null' : typeof value}`);
        throw new Error(`Expected array for ${name}, got ${value === null ? 'null' : typeof value}`);
    }
    return value;
}

function clearFlagIfSet(activeName, key, value, campaignName) {
    if (getRuntimeValue(activeName, key, campaignName)) {
        setRuntimeValue(activeName, key, value, campaignName);
    }
}

// BUG SP-099: Resistance is "once per TURN" — the benefit re-arms for EVERY
// protected creature at EVERY creature's turn start, not only the active
// creature's own turn (which degraded it to once-per-round). Clear the
// resistanceUsedThisTurn flag for all resistance_damage_reduction te holders
// at every turn boundary. Sequential awaits — each setRuntimeValue POSTs the
// full store snapshot (pitfall 21).
async function clearResistanceUsedThisTurnFlags(campaignName) {
    const resistanceEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    for (const te of resistanceEffects) {
        if (!te || te.effect !== 'resistance_damage_reduction' || !te.target) continue;
        if (getRuntimeValue(te.target, 'resistanceUsedThisTurn', campaignName)) {
            await setRuntimeValue(te.target, 'resistanceUsedThisTurn', false, campaignName);
        }
    }
}

// Wild Magic Surge: expire effects with the given duration text.
async function expireWildMagicSurgeEffects(activeName, campaignName, durationText) {
    const surgeEffects = getRuntimeValue(activeName, 'wildMagicSurgeEffects', campaignName);
    if (!Array.isArray(surgeEffects) || surgeEffects.length === 0) return;
    const filtered = surgeEffects.filter(e => {
        if (!e || !e.duration) return true;
        return e.duration.trim().toLowerCase() !== durationText;
    });
    if (filtered.length !== surgeEffects.length) {
        await setRuntimeValue(activeName, 'wildMagicSurgeEffects', filtered, campaignName, true);
        const label = durationText.startsWith('start') ? 'start' : 'end';
        console.error(`[expirations] Removed ${surgeEffects.length - filtered.length} "${label} of next turn" surge effects for ${activeName}`);
    }
}

// CLA-393: Wrath of the Sea Emanation ends early if the holder has the
// Incapacitated condition (Cloak of Shadows precedent).
function endWrathOfTheSeaIfIncapacitated(activeName, campaignName) {
    if (!getRuntimeValue(activeName, 'wrathOfTheSeaActive', campaignName)) return;
    const wrathConds = getRuntimeValue(activeName, 'activeConditions', campaignName);
    if (!(Array.isArray(wrathConds) && wrathConds.some(c => String(c).toLowerCase() === 'incapacitated'))) return;
    setRuntimeValue(activeName, 'wrathOfTheSeaActive', false, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Wrath of the Sea',
        description: `${activeName}'s Wrath of the Sea Emanation ended early — Incapacitated.`,
    }).catch((e) => { console.error('[turnStartEffects:wrath-of-the-sea-incapacitated-log-error]', e); });
}

// Cloak of Shadows: end when incapacitated
function endCloakOfShadowsIfIncapacitated(activeName, campaignName) {
    const cloakBuffs = getRuntimeValue(activeName, 'activeBuffs', campaignName);
    if (!Array.isArray(cloakBuffs) || !cloakBuffs.some(b => b.effect === 'cloak_of_shadows')) return;
    const conds = getRuntimeValue(activeName, 'activeConditions', campaignName);
    if (!(Array.isArray(conds) && conds.some(c => String(c).toLowerCase() === 'incapacitated'))) return;
    const filteredBuffs = cloakBuffs.filter(b => b.effect !== 'cloak_of_shadows');
    setRuntimeValue(activeName, 'activeBuffs', filteredBuffs, campaignName);
    const filteredConds = conds.filter(c => String(c).toLowerCase() !== 'invisible');
    if (filteredConds.length !== conds.length) {
        setRuntimeValue(activeName, 'activeConditions', filteredConds, campaignName);
    }
    setRuntimeValue('campaign', `_activeInvisibility_${activeName}`, null, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Cloak of Shadows',
        description: `${activeName}'s Cloak of Shadows ended due to the Incapacitated condition.`,
    }).catch((e) => { console.error("[turnStartEffects:log-error]", e); });
}

// CLA-096: Draconic Flight wings end early if the holder has the
// Incapacitated condition (Wrath of the Sea / Cloak of Shadows precedent).
function endDraconicFlightIfIncapacitated(activeName, campaignName) {
    const flightBuffs = getRuntimeValue(activeName, 'activeBuffs', campaignName);
    if (!Array.isArray(flightBuffs) || !flightBuffs.some(b => b.effect === 'fly_speed_equals_walk_speed' && b.name === 'Draconic Flight')) return;
    const conds = getRuntimeValue(activeName, 'activeConditions', campaignName);
    if (!(Array.isArray(conds) && conds.some(c => String(c).toLowerCase() === 'incapacitated'))) return;
    const filteredBuffs = flightBuffs.filter(b => !(b.effect === 'fly_speed_equals_walk_speed' && b.name === 'Draconic Flight'));
    setRuntimeValue(activeName, 'activeBuffs', filteredBuffs, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Draconic Flight',
        description: `${activeName}'s spectral wings dissolve due to the Incapacitated condition.`,
    }).catch((e) => { console.error("[turnStartEffects:draconic-flight-incapacitated-log-error]", e); });
}

// SF2 (lane G10, owner ruling 2026-11-30): 2024 Starry Form (Circle of the
// Stars, 2024 classes.json Starry Form row) — "It ends early if you dismiss
// it (no action required), have the Incapacitated condition, or use this
// feature again." The Incapacitated clause joins the sibling condition-watch
// lanes at the turn-start seam (Wrath of the Sea CLA-393 / Cloak of Shadows /
// Draconic Flight CLA-096 precedents — inline revert BY DESIGN: importing
// clearExpirationEffects would cycle back into this module via
// expirationQueue's KEY import). The revert mirrors the handlers' ceiling-
// clock revert arm (starryFormHandler.js / twinklingConstellationHandler.js:
// buff by name 'Starry Form' + te keyed effect+source+target — name-keyed
// because Dragon mode re-stamps effect 'fly_speed_20_hover') and additionally
// cancels the pending clock entry (queue-filter cancel shape,
// ClairvoyantCombatantModal.jsx endSelfBuffOnTrigger) so the matured clock
// can never act on a re-assumed form. Dismiss stays manual GM removal;
// re-use reverts through the handler lanes (SF3). No-timers compliant:
// condition-triggered at the turn seam only.
function endStarryFormIfIncapacitated(activeName, campaignName) {
    const starryBuffs = getRuntimeValue(activeName, 'activeBuffs', campaignName);
    if (!Array.isArray(starryBuffs) || !starryBuffs.some(b => b.name === 'Starry Form')) return;
    const conds = getRuntimeValue(activeName, 'activeConditions', campaignName);
    if (!(Array.isArray(conds) && conds.some(c => String(c).toLowerCase() === 'incapacitated'))) return;
    setRuntimeValue(activeName, 'activeBuffs', starryBuffs.filter(b => b.name !== 'Starry Form'), campaignName);
    const tes = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const filteredTes = tes.filter(te => !(te.effect === 'starry_form' && te.source === activeName && te.target === activeName));
    if (filteredTes.length !== tes.length) {
        writeTargetEffectsBucket(filteredTes, campaignName);
    }
    const queue = getRuntimeValue(activeName, KEY, campaignName);
    if (Array.isArray(queue)) {
        const kept = queue.filter(en => !(Array.isArray(en?.effects)
            && en.effects.some(ef => ef.type === 'remove_target_effect' && ef.effectKey === 'starry_form' && ef.source === activeName)));
        if (kept.length !== queue.length) {
            setRuntimeValue(activeName, KEY, kept, campaignName);
        }
    }
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Starry Form',
        description: `${activeName}'s Starry Form ended early due to the Incapacitated condition.`,
    }).catch((e) => { console.error("[turnStartEffects:starry-form-incapacitated-log-error]", e); });
}

// EA fu5 (fixpass#1128): Elemental Attunement ends early if the imbuer has
// the Incapacitated condition — PHB 2024 (Warrior of the Elements,
// pp. 106-107; the 2024 classes.json EA row's own prose): "The energy lasts
// for 10 minutes or until you have the Incapacitated condition." Joins the
// sibling turn-start condition-watch family (Wrath of the Sea CLA-393 /
// Cloak of Shadows / Draconic Flight CLA-096 / Starry Form SF2). Inline
// revert BY DESIGN (the SF2 cycle note: importing clearExpirationEffects
// would cycle back into this module via expirationQueue's KEY import) —
// the revert mirrors the modal's canonical deactivation set
// (ElementalAttunementModal.jsx addExpiration release effects; the SAME set
// the short/long rest clean lists drain): the primary flag + the three
// EA-derived buffs + the six dependent keys, and CANCELS the pending
// 100-round attunement clock (SF2 queue-filter cancel shape) so a matured
// clock can never act on a re-assumed attunement. No-timers compliant:
// condition-triggered at the turn seam only.
function endElementalAttunementIfIncapacitated(activeName, campaignName) {
    if (!getRuntimeValue(activeName, 'elementalAttunementActive', campaignName)) return;
    const conds = getRuntimeValue(activeName, 'activeConditions', campaignName);
    if (!(Array.isArray(conds) && conds.some(c => String(c).toLowerCase() === 'incapacitated'))) return;
    // The primary flag — the gate above proved it set; null is the canonical
    // clear value (the modal's clear_runtime_value leg, the Initiative
    // board-reset clear, and the rest clean lists all write null).
    setRuntimeValue(activeName, 'elementalAttunementActive', null, campaignName);
    // The dependent keys — clear-if-set only (honest write budget).
    const dependentKeys = [
        'elementalEpitomeActive',
        'epitomeResistanceType',
        'epitomeEmpoweredUsedRound',
        'destructiveStrideActive',
        'destructiveStrideDamageType',
        '_Destructive_Stride_usedRound',
    ];
    for (const key of dependentKeys) {
        clearFlagIfSet(activeName, key, null, campaignName);
    }
    // The three EA-derived buffs (the modal's remove_active_buff legs —
    // name-keyed, exact-match like removeBuffByName); write only when one
    // was actually removed.
    const eaBuffNames = ['Stride of the Elements', 'Elemental Epitome', 'Destructive Stride'];
    const buffs = getRuntimeValue(activeName, 'activeBuffs', campaignName);
    if (Array.isArray(buffs)) {
        const filteredBuffs = buffs.filter(b => !eaBuffNames.includes(b.name));
        if (filteredBuffs.length !== buffs.length) {
            setRuntimeValue(activeName, 'activeBuffs', filteredBuffs, campaignName);
        }
    }
    // Cancel the pending attunement clock (SF2 precedent): a stale clock
    // firing at maturity would clear a RE-assumed attunement. Matched on the
    // modal's own first release leg (clear_runtime_value
    // elementalAttunementActive for this creature); foreign entries survive
    // byte-identical.
    const queue = getRuntimeValue(activeName, KEY, campaignName);
    if (Array.isArray(queue)) {
        const kept = queue.filter(en => !(Array.isArray(en?.effects)
            && en.effects.some(ef => ef.type === 'clear_runtime_value' && ef.key === 'elementalAttunementActive' && ef.creatureName === activeName)));
        if (kept.length !== queue.length) {
            setRuntimeValue(activeName, KEY, kept, campaignName);
        }
    }
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Elemental Attunement',
        description: `${activeName}'s Elemental Attunement ended early due to the Incapacitated condition.`,
    }).catch((e) => { console.error('[turnStartEffects:elemental-attunement-incapacitated-log-error]', e); });
}

// SD (fixpass#1134): Superior Defense ends early if the holder has the
// Incapacitated condition — 2024 classes.json Warrior lv18 row's own prose:
// "At start of your turn, expend 3 Focus Points for Resistance to all damage
// except Force for 1 minute or until Incapacitated." (the row's
// automation.endsOnCondition "incapacitated" is display-only metadata — per
// the #1128 governing ruling the hardcoded watcher IS the enforcement). Joins
// the sibling turn-start condition-watch family (Wrath of the Sea CLA-393 /
// Cloak of Shadows / Draconic Flight CLA-096 / Starry Form SF2 / Elemental
// Attunement EA fu5). NAME-keyed gate (SF2 shape): the buff's effect
// 'damage_resistance' is SHARED (Protection from Energy stamps the same
// effect — protectionFromEnergyHandler.js), so name 'Superior Defense' is the
// only discriminator — the same key the handler writes (name: action.name),
// the initiative-roll wipe clears (useInitiativeEffects clearBuffByName), and
// the summary resistance reader consumes (charSummaryCalc
// RAGE_RESISTANCE_BUFF_NAMES). NO clock-queue cancel leg (the structural
// difference from SF2/EA): the lane arms NO expiration clock —
// superiorDefenseHandler writes the buff and nothing else (no
// pendingExpirations entry), so there is no stale clock to cancel and the
// watcher performs NO queue read/write; the release surfaces are the manual
// re-press deactivation, the initiative-roll wipe, the long-rest self-buff
// clear (clearAllExpirationEffects keeps only Mage Armor/Death Ward), and
// THIS watcher. The Incapacitated condition itself is NOT touched (the
// watcher ends the resistance, not the condition) and no focus is refunded
// (the book authors none). No-timers compliant: condition-triggered at the
// turn seam only.
function endSuperiorDefenseIfIncapacitated(activeName, campaignName) {
    const buffs = getRuntimeValue(activeName, 'activeBuffs', campaignName);
    if (!Array.isArray(buffs) || !buffs.some(b => b.name === 'Superior Defense')) return;
    const conds = getRuntimeValue(activeName, 'activeConditions', campaignName);
    if (!(Array.isArray(conds) && conds.some(c => String(c).toLowerCase() === 'incapacitated'))) return;
    // The gate above proved the buff exists — the strip write is
    // unconditional (Starry Form / Draconic Flight shape), removing ONLY the
    // named buff; foreign buffs survive byte-identical.
    setRuntimeValue(activeName, 'activeBuffs', buffs.filter(b => b.name !== 'Superior Defense'), campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Superior Defense',
        description: `${activeName}'s Superior Defense ended early due to the Incapacitated condition.`,
    }).catch((e) => { console.error("[turnStartEffects:superior-defense-incapacitated-log-error]", e); });
}

// Turn start effect type → handler. Async handlers return a Promise and are
// awaited by the dispatch loop; sync handlers return undefined and run
// synchronously — matching the original per-branch await semantics exactly.
const TURN_START_HANDLERS = {
    'heroic_inspiration': (activeName, _playerStats, _effect, campaignName) => {
        if (!getRuntimeValue(activeName, 'hasInspiration')) {
            setRuntimeValue(activeName, 'hasInspiration', true, campaignName);
        }
    },
    // BUG CLA-307: the `condition_removal` branch (Self-Restoration) was consumed
    // HERE, i.e. at the owner's NEXT turn START — a full round late vs RAW "end of
    // each turn" — and silently. It now runs at the owner's turn END via
    // applyTurnEndConditionRemoval (turnEndConditionRemoval.js), invoked from
    // navigationHandlers.handleNextCreature and the sseHandlers activeCreatureName
    // echo for the OUTGOING active creature.
    'flurry_healing_harm': applyFlurryHealingHarmTurnStart,
    'living_legend_turn_start': (activeName, _playerStats, _effect, campaignName) => {
        setRuntimeValue(activeName, 'unerringStrikeUsed', false, campaignName);
    },
    'elder_champion_regeneration': applyElderChampionRegeneration,
    'radiant_soul_turn_start': (activeName, _playerStats, _effect, campaignName) => {
        const key = `_radiantSoul_${activeName.replace(/\s+/g, '_')}_oncePerTurn`;
        setRuntimeValue(activeName, key, false, campaignName);
    },
    'inner_radiance_turn_start': (activeName, playerStats, effect, campaignName, characters) => {
        // BUG CLA-198: gated on the effect type so it ticks exactly ONCE per
        // invocation (previously it sat unconditionally in the loop and damaged
        // every creature once per turnStartEffects entry). Modelled at the
        // owner's turn boundary (the app has no turn-END consumer — same
        // verified pattern as Holy Nimbus), gated by lastAppliedTurnStartCreature.
        //
        // Class D honesty (fixpass#1108 — the #1106 collector passthrough's
        // downstream face): the tick consumes the row-DECLARED fields. The
        // retired hardcoded Radiant/proficiency/10 silently re-typed a declared
        // 'Fire' aura as Radiant — #1106's honest collector passthrough died
        // here. The collector's validate-first guards (automation/turnStartEffects.js)
        // guarantee all three fields on every collected row; a row omitting any
        // (or carrying an unresolvable range/expression) is corrupt: loud
        // refusal, ZERO damage — console-only per refusalLog.js:7-8 (a turn-seam
        // data-hole guard is not a table event). The healthy disk row
        // (2024/races.json Inner Radiance: proficiency_bonus/Radiant/10_ft)
        // resolves identically: proficiency via the evaluator token, 10 ft,
        // Radiant.
        if (typeof effect.damageExpression !== 'string' || effect.damageExpression.trim() === '') {
            console.error('[turnStartEffects] Refusing Inner Radiance tick — the row carries no declared damageExpression (never fabricate):', activeName);
            return;
        }
        if (typeof effect.damageType !== 'string' || effect.damageType.trim() === '') {
            console.error('[turnStartEffects] Refusing Inner Radiance tick — the row carries no declared damageType (never fabricate):', activeName);
            return;
        }
        const rangeFeet = rangeToFeet(effect.range);
        if (!Number.isFinite(rangeFeet) || rangeFeet <= 0) {
            console.error('[turnStartEffects] Refusing Inner Radiance tick — the row range does not resolve to a positive number of feet (never fabricate):', activeName, effect.range);
            return;
        }
        const damageValue = evaluateAutoExpression(effect.damageExpression, playerStats);
        if (typeof damageValue !== 'number' || !(damageValue > 0)) {
            console.error('[turnStartEffects] Refusing Inner Radiance tick — the declared damageExpression does not resolve to a positive number (never fabricate):', activeName, effect.damageExpression);
            return;
        }
        return applyAuraDamage(activeName, playerStats, campaignName, characters, {
            activeKey: 'innerRadianceActive',
            damageValue,
            range: rangeFeet,
            damageType: effect.damageType,
        });
    },
    'dread_ambush_speed': applyDreadAmbushSpeedTurnStart,
    'umbral_sight': applyUmbralSightTurnStart,
    'steady_aim_clear': applySteadyAimClearTurnStart,
    'bait_and_switch_clear': (activeName, _playerStats, _effect, campaignName) => {
        setRuntimeValue(activeName, 'baitAndSwitchActive', null, campaignName);
        setRuntimeValue(activeName, 'baitAndSwitchBonus', null, campaignName);
        setRuntimeValue(activeName, 'baitAndSwitchSource', null, campaignName);
    },
    // CLA-218: Mage Hand Legerdemain — the collector (automation/
    // turnStartEffects.js) pushed this with no consumer. Spectral-hand
    // control lasts until the start of your next turn, so clear the
    // mageHandControlled flag (set by mageHandControlHandler) which
    // arms the Dexterity (Sleight of Hand) check advantage.
    'mage_hand_legerdemain': (activeName, _playerStats, _effect, campaignName) => {
        clearFlagIfSet(activeName, 'mageHandControlled', false, campaignName);
    },
    'supreme_sneak': applySupremeSneakTurnStart,
    'use_magic_device': applyUseMagicDeviceTurnStart,
    'grapple_damage': applyGrappleDamageTurnStart,
    'heroism_temp_hp': applyHeroismTempHp,
    'regenerate_turn_start_heal': applyRegenerateTurnStartHeal,
    'survivor_turn_start_heal': applySurvivorTurnStartHeal,
    'resistance_clear_turn': (activeName, _playerStats, _effect, campaignName) => {
        setRuntimeValue(activeName, 'resistanceUsedThisTurn', false, campaignName);
    },
    'vitalityOfTheTree_turn_start': applyVitalityOfTheTreeTurnStart,
    'aura_of_life_turn_start_heal': applyAuraOfLifeTurnStartHeal,
    'confusion_turn_start': (_activeName, _playerStats, _effect, campaignName) => applyConfusionTurnStart(_activeName, campaignName),
    // SP-128: Expeditious Retreat — "until the spell ends, you can take that
    // action again as a Bonus Action" (2024 spells.json). Re-offer the Dash
    // grant at every turn start of the caster: re-arm the once-per-turn
    // latch and log the offer while the grant is active.
    'expeditious_retreat_dash_offer': (_activeName, _playerStats, _effect, campaignName) => applyExpeditiousRetreatDashOffer(_activeName, campaignName),
};

export async function applyTurnStartEffects(activeName, playerStats, campaignName, characters = []) {
    // Holy Nimbus: radiant damage to enemies in aura when they start their turn
    // Must run before the playerStats check since active creature may be an NPC
    await applyHolyNimbusDamage(activeName, characters, campaignName);

    // Runs before the playerStats guard since EB monster turns never carry
    // playerStats (Holy Nimbus precedent).
    if (activeName) {
        await clearResistanceUsedThisTurnFlags(campaignName);
        // MA-0021: monsters regain all expended legendary action uses at the
        // start of their own turn — same pre-playerStats seam. No-op for
        // creatures without a monsterLegendaryUses map (no spam).
        await regainLegendaryUses({ monsterName: activeName, campaignName });
        // MA-0031: monster breath-weapon recharge d6 at the owner's own turn
        // start (same seam; no-op without a monsterRecharge map entry spent).
        await rollMonsterRecharges({ monsterName: activeName, campaignName });
        // MA-0367: Infernal Wound turn-start bleed — te-keyed recurring HP
        // loss tick at the ACTIVE creature's turn start, before the playerStats
        // guard so it fires for PC AND monster victims alike (clearResistanceUsedThisTurnFlags
        // te-scan + applyHolyNimbusDamage pre-guard shape; untyped HP loss
        // via infernalWoundService — computeDamageAfterResistances throws on
        // empty damageTypes).
        await applyInfernalWoundBleedTurnStart(activeName, campaignName);
        // MA-0610: Whirlwind turn-start tick — te-keyed + Restrained-gated
        // recurring 6d6 Thunder for creatures inside a djinni whirlwind
        // (whirlwindService; same pre-playerStats seam as MA-0367 — PC AND
        // monster victims tick alike; untyped direct-HP loss shape).
        await applyWhirlwindTurnStart(activeName, campaignName);
        // MA-1842: Apep Constrict ongoing grapple-damage tick — te-keyed +
        // Grappled-gated recurring start-of-turn HP loss for creatures held
        // by a row that authors grapple_ongoing_damage (constrictGrappleService;
        // same pre-playerStats seam as MA-0367/MA-0610 — PC AND monster
        // victims tick alike; release stops with the Grappled condition).
        await applyConstrictGrappleTurnStart(activeName, campaignName);
        // LANE GZ: Guardian of Faith — a creature that starts its turn
        // within 10 feet of a caster's standing guardian owes a Dexterity
        // save for 20 Radiant (half on success); the prompt waits
        // indefinitely (non-blocking listener), the 60-damage pool is
        // decremented on resolution, and the guardian vanishes at 0.
        await applyGuardianOfFaithTurnStart(activeName, campaignName, characters);
    }

    if (!activeName || !playerStats) {
        return;
    }

    const computedTurnStartEffects = ensureArray(playerStats.turnStartEffects, 'turnStartEffects');

    // Merge runtime store turnStartEffects (spell-added effects like Aura of Life, Heroism)
    const runtimeTurnStartEffects = getRuntimeValue(activeName, 'turnStartEffects', campaignName);
    const runtimeEffectsArray = Array.isArray(runtimeTurnStartEffects) ? runtimeTurnStartEffects : [];
    const turnStartEffects = [...computedTurnStartEffects];
    for (const re of runtimeEffectsArray) {
        if (!turnStartEffects.some(e => e.type === re.type)) {
            turnStartEffects.push(re);
        }
    }

    // Wild Magic Surge: expire effects with "start of your next turn" duration
    await expireWildMagicSurgeEffects(activeName, campaignName, 'start of your next turn');

    // fix#356(a): single-authoritative-writer latch for currentHitPoints.
    // The typed regenerate row and the spell-buff tick below both heal the SAME
    // RAW event — public/data/spells.json + public/data/2024/spells.json
    // Regenerate: "the target regains 1 hit point at the start of each of its
    // turns" (automation.healExpression "1" both editions). The collector emits
    // the disk-expression owner (automation/turnStartEffects.js:116-122,
    // healExpression from disk); the tick at the old :252-255 re-tick'd a flat
    // 1 onto the same invocation, paying +expression AND +1 per turn. Adjudicated
    // by what each write REPRESENTS (:669 eval(effect.healExpression, default 1)
    // === the disk start-of-turn heal; :780 `const healAmount = 1` === the same
    // heal restated flat): the expression owner is authoritative; the sibling
    // skips if already written this turn. Latch idiom reused from the house
    // once-per-turn round-stamp (expeditiousRetreatDashHandler.js:66-69
    // `usedRound === currentRound`), scoped to this invocation because callers
    // already round-gate this function (navigationHandlers turnStartGateKey
    // `${round}:${name}` / sseHandlers applyTurnStartPass, CLA-350 note :453-456).
    // Pure turn-seam flag — no clock.
    let regenerateExpressionHealLanded = false;
    for (const effect of turnStartEffects) {
        const handler = TURN_START_HANDLERS[effect.type];
        if (handler) {
            const result = handler(activeName, playerStats, effect, campaignName, characters);
            if (result) {
                const outcome = await result;
                if (effect.type === 'regenerate_turn_start_heal' && outcome === true) {
                    regenerateExpressionHealLanded = true;
                }
            }
        }
    }

    // Regenerate spell-buff FALLBACK tick — cast lanes stamp regenerateActive
    // without a typed row (spellCastService/execution/helpers.js:588-589,
    // regenerateHandler.js:198-199); those targets still owe the disk 1 HP/turn.
    // fix#356(a): skipped when the expression owner already wrote this turn.
    const regenerateActive = getRuntimeValue(activeName, 'regenerateActive', campaignName);
    if (regenerateActive && !regenerateExpressionHealLanded) {
        await applyRegenerateBuffHeal(activeName, playerStats, campaignName);
    }

    // Clear once-per-turn flags at start of each creature's turn
    clearFlagIfSet(activeName, 'portentUsedThisTurn', false, campaignName);
    clearFlagIfSet(activeName, '_recklessAttack_offeredThisTurn', null, campaignName);
    clearFlagIfSet(activeName, 'piercerPunctureUsedThisTurn', null, campaignName);
    clearFlagIfSet(activeName, '_Savage_Attacker_usedRound', null, campaignName);

    endWrathOfTheSeaIfIncapacitated(activeName, campaignName);
    endCloakOfShadowsIfIncapacitated(activeName, campaignName);
    endDraconicFlightIfIncapacitated(activeName, campaignName);
    endStarryFormIfIncapacitated(activeName, campaignName);
    endElementalAttunementIfIncapacitated(activeName, campaignName);
    endSuperiorDefenseIfIncapacitated(activeName, campaignName);

    // Clean up Topple weapon mastery Prone condition at start of target's next turn
    cleanUpToppleConditions(activeName, campaignName);

    // Wild Magic Surge: expire effects with "end of next turn" duration at the START of the next turn
    await expireWildMagicSurgeEffects(activeName, campaignName, 'end of your next turn');
}

// --- Turn start effect handlers ---

async function applyFlurryHealingHarmTurnStart(activeName, playerStats, effect, campaignName) {
    const expressions = {
        'WIS modifier minimum 1': 'Math.max(1, WIS modifier)',
    };
    const expr = expressions[effect.usesExpression] || effect.usesExpression;
    // Class A (no-fallback law) + family direct-row shape: the WIS modifier substitutes
    // into the uses expression BEFORE evaluation, and the result is a resolving game-state
    // write (the flurryHealingHarmUses pool that gates the healing strikes at
    // bonusAttacksHandler.js:626/:819). The pre-fix `|| 0` tail laundered a corrupt/missing
    // Wisdom row into a fabricated 0 folded into the expression — bypassing this lane's own
    // NaN-culture (the corrupt face evaluated CLEANLY off the fabricated 0 instead of
    // tripping the isNaN→1 floor). Validate-first: Number()-normalize; non-finite → loud
    // console.error + honest refusal, ZERO writes (the pool is NOT seeded; the consumer
    // reads the absent bucket as 0 → no healing strike; the corrupt row is never repaired).
    // Rules-true 0/negative WIS is finite and folds through the lane's Math.max(1, …)
    // floor unchanged.
    const wisBonus = Number(playerStats.abilities?.find(a => a.name === 'Wisdom')?.bonus);
    if (!Number.isFinite(wisBonus)) {
        console.error(`[expirations] Flurry of Healing and Harm: Wisdom modifier is missing or corrupt for ${activeName} — refusing to seed flurryHealingHarmUses. No writes.`);
        return;
    }
    const resolvedExpr = expr.replace(/WIS modifier/gi, wisBonus);

    let uses;
    try {
        uses = new Function(`"use strict"; return (${resolvedExpr})`)();
    } catch {
        uses = 1;
    }
    if (typeof uses !== 'number' || isNaN(uses) || uses < 1) {
        uses = 1;
    }

    await setRuntimeValue(activeName, 'flurryHealingHarmUses', uses, campaignName);
}

async function applyElderChampionRegeneration(activeName, playerStats, effect, campaignName) {
    const elderChampionActive = getRuntimeValue(activeName, 'elderChampionActive', campaignName);
    if (!elderChampionActive) return;

    const healAmount = effect.healExpression ? evaluateAutoExpression(effect.healExpression, playerStats) : 10;
    if (typeof healAmount !== 'number' || isNaN(healAmount) || healAmount <= 0) return;

    const storedMaxHp = getRuntimeValue(activeName, 'hitPoints', campaignName);
    const storedCurrentHp = getRuntimeValue(activeName, 'currentHitPoints', campaignName);
    if (storedMaxHp == null) {
        console.error(`[expirations] Elder Champion: hitPoints not found for ${activeName} in ${campaignName}`);
        throw new Error(`Elder Champion: hitPoints not found for ${activeName}`);
    }
    const maxHp = storedMaxHp;
    const currentHp = storedCurrentHp ?? storedMaxHp;
    const newHp = Math.min(maxHp, currentHp + healAmount);

    await setRuntimeValue(activeName, 'currentHitPoints', newHp, campaignName);
}

async function applyDreadAmbushSpeedTurnStart(activeName, playerStats, effect, campaignName) {
    const combatData = getCombatSummary(campaignName);
    if (!combatData) return;

    if (combatData.round == null) {
        console.error('[expirations] applyDreadAmbushSpeedTurnStart: combatData.round is missing')
        throw new Error('combatData.round is required for Dread Ambush')
    }
    const currentRound = combatData.round
    if (currentRound !== 1) return;

    const isActive = getRuntimeValue(activeName, 'dreadAmbushSpeedActive', campaignName);
    if (isActive) return;

    await setRuntimeValue(activeName, 'dreadAmbushSpeedActive', true, campaignName);

    const bonus = (() => {
        const parsed = parseInt(effect.bonusExpression, 10);
        if (Number.isNaN(parsed)) {
            console.error('[expirations] applyDreadAmbushSpeedTurnStart: effect.bonusExpression is not a valid number:', effect.bonusExpression)
            throw new Error('effect.bonusExpression must be a valid number for Dread Ambush')
        }
        return parsed
    })()

    const activeBuffs = Array.isArray(getRuntimeValue(activeName, 'activeBuffs', campaignName)) ? getRuntimeValue(activeName, 'activeBuffs', campaignName) : [];
    const newBuffs = [...activeBuffs, {
        name: "Dread Ambush",
        effect: 'speed_boost',
        duration: 'until_end_of_turn',
        speedBonus: bonus,
    }];
    await setRuntimeValue(activeName, 'activeBuffs', newBuffs, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Dread Ambush',
        description: `${activeName}'s Ambusher's Leap — Speed increases by ${bonus} ft until the end of this turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[turnStartEffects:dread-ambush-speed-log-error]", e); });
}

async function applyHeroismTempHp(activeName, playerStats, effect, campaignName) {
    const activeBuffs = Array.isArray(getRuntimeValue(activeName, 'activeBuffs')) ? getRuntimeValue(activeName, 'activeBuffs') : [];
    const heroismBuff = activeBuffs.find(b => b.name === 'Heroism');
    if (!heroismBuff) return;

    const tempHpAmount = Number(heroismBuff.tempHpAmount) || 0;
    if (tempHpAmount <= 0) return;

    setTempHp(activeName, tempHpAmount, campaignName);

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
    // digest #7; ruling 4.5 conversion): temp HP is neither the heal hp_change
    // family nor a bare ability_use — the turn-start re-grant rides temp_hp
    // with the family's canonical stamps (targetName/amount/sourceName/description).
    addEntry(campaignName, {
        type: 'temp_hp',
        targetName: activeName,
        amount: tempHpAmount,
        sourceName: 'Heroism',
        description: `${activeName} gains ${tempHpAmount} temporary hit points from Heroism.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[turnStartEffects:heroism-temp-hp-log-error]', e); });
}

async function applyUmbralSightTurnStart(activeName, playerStats, effect, campaignName) {
    const inDarkness = getRuntimeValue(activeName, 'umbralSightDarknessActive', campaignName);
    const storedConditions = Array.isArray(getRuntimeValue(activeName, 'activeConditions')) ? getRuntimeValue(activeName, 'activeConditions') : [];
    const hasInvisible = storedConditions.some(c => String(c).toLowerCase() === 'invisible');

    if (inDarkness && !hasInvisible) {
        const newConditions = [...storedConditions, 'invisible'];
        await setRuntimeValue(activeName, 'activeConditions', newConditions, campaignName);
    } else if (!inDarkness && hasInvisible) {
        const filtered = storedConditions.filter(c => String(c).toLowerCase() !== 'invisible');
        await setRuntimeValue(activeName, 'activeConditions', filtered, campaignName);
    }
}

async function applySteadyAimClearTurnStart(activeName, playerStats, effect, campaignName) {
    // Clear speed_zero condition and movement flag at start of next turn
    const storedConds = getRuntimeValue(activeName, 'activeConditions');
    const conditions = Array.isArray(storedConds) ? storedConds : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'speed_zero');
    if (filtered.length !== conditions.length) {
        await setRuntimeValue(activeName, 'activeConditions', filtered, campaignName);
    }
    await setRuntimeValue(activeName, 'steadyAimMovedThisTurn', false, campaignName);
    await setRuntimeValue(activeName, 'steadyAimSpeedZero', false, campaignName);
}

async function applySupremeSneakTurnStart(activeName, playerStats, effect, campaignName) {
    // At the start of a new turn, check if the player had Stealth Attack active
    // and Invisible condition. If so, preserve the Invisible condition (assuming
    // they were behind 3/4 or Total Cover at end of their turn).
    const stealthAttackCost = getRuntimeValue(activeName, 'stealthAttackCost', campaignName);
    if (!stealthAttackCost || stealthAttackCost <= 0) return;

    const storedConditions = Array.isArray(getRuntimeValue(activeName, 'activeConditions')) ? getRuntimeValue(activeName, 'activeConditions') : [];
    const hasInvisible = storedConditions.some(c => String(c).toLowerCase() === 'invisible');

    if (hasInvisible) {
        // Preserve Invisible condition — don't remove it
        // Clear the Stealth Attack cost flag
        await setRuntimeValue(activeName, 'stealthAttackCost', 0, campaignName);
    }
}

function applyUseMagicDeviceTurnStart(_activeName, _playerStats, _effect, _campaignName) {
    // Use Magic Device: No per-turn state to manage.
    // The passive effects (attunement limit, charge reroll, scroll handling)
    // are applied continuously via saveModifiers and passive effects.
    // This turn start handler is a no-op placeholder for future state management.
}

// fix#356(a): authoritative single writer of the disk regenerate expression at
// the turn seam (spells.json automation.healExpression via collector
// automation/turnStartEffects.js:116-122). Returns true when its
// currentHitPoints write lands so applyTurnStartEffects can skip the flat-1
// spell-buff tick for the same RAW event ("regains 1 hit point at the start
// of each of its turns").
async function applyRegenerateTurnStartHeal(activeName, playerStats, effect, campaignName) {
    const regenerateActive = getRuntimeValue(activeName, 'regenerateActive', campaignName);
    if (!regenerateActive) return;

    const healAmount = effect.healExpression ? evaluateAutoExpression(effect.healExpression, playerStats) : 1;
    if (typeof healAmount !== 'number' || isNaN(healAmount) || healAmount <= 0) return;

    const storedMaxHp = getRuntimeValue(activeName, 'hitPoints', campaignName);
    const storedCurrentHp = getRuntimeValue(activeName, 'currentHitPoints', campaignName);
    if (storedMaxHp == null) {
        console.error(`[expirations] Regenerate: hitPoints not found for ${activeName} in ${campaignName}`);
        throw new Error(`Regenerate: hitPoints not found for ${activeName}`);
    }
    const maxHp = storedMaxHp;
    const currentHp = storedCurrentHp ?? storedMaxHp;
    const newHp = Math.min(maxHp, currentHp + healAmount);

    await setRuntimeValue(activeName, 'currentHitPoints', newHp, campaignName);
    return true;
}

// CLA-350 Survivor (Champion Fighter 18, 5e + 2024). Disk law, verbatim
// public/data/classes.json:5970: "At the start of each of your turns, you
// regain hit points equal to 5 + your Constitution modifier if you have no
// more than half of your hit points left. You don't gain this benefit if you
// have 0 hit points." The 2024 row (public/data/2024/classes.json:5417)
// adds no rest latch: "Heroic Rally - regain Hit Points equal to 5 +
// Constitution modifier if Bloodied and have at least 1 Hit Point." There is
// NO once-per-rest latch on disk to honour — heal-once-per-turn is the law
// (host-verified PASS, docs/automations-manifest.json CLA-350 2026-10-09:
// "round re-arm fired x2 logs"). The former `survivorUsedThisTurn`
// clear/consult/stamp trio could never gate a heal (the pre-loop clear ran
// before its consult in the same call — structurally dead; #1324) and was
// removed rather than faked. Once-per-turn enforcement lives where it is
// observable: the round-scoped turn-start gates at BOTH callers
// (navigationHandlers.js turnStartGateKey `${round}:${name}` shouldApply and
// sseHandlers.js applyTurnStartPass) plus the by-type merge dedup above.
// No-timers compliant: runs only at explicit turn seams. fix#22
// validate-before-mutate order preserved: read HP → gate → evaluate → mutate.
async function applySurvivorTurnStartHeal(activeName, playerStats, effect, campaignName) {
    const storedMaxHp = getRuntimeValue(activeName, 'hitPoints', campaignName);
    const storedCurrentHp = getRuntimeValue(activeName, 'currentHitPoints', campaignName);
    if (storedMaxHp == null) {
        console.error(`[expirations] Survivor: hitPoints not found for ${activeName} in ${campaignName}`);
        throw new Error(`Survivor: hitPoints not found for ${activeName}`);
    }
    const maxHp = storedMaxHp;
    const currentHp = storedCurrentHp ?? storedMaxHp;
    if (currentHp <= 0) {
        return;
    }
    const isBloodied = currentHp <= Math.floor(maxHp / 2);
    if (!isBloodied) {
        return;
    }

    const healAmount = effect.healExpression ? evaluateAutoExpression(effect.healExpression, playerStats) : 5;
    if (typeof healAmount !== 'number' || isNaN(healAmount) || healAmount <= 0) return;

    const newHp = Math.min(maxHp, currentHp + healAmount);
    await setRuntimeValue(activeName, 'currentHitPoints', newHp, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Survivor',
        description: `${activeName} uses Survivor to heal ${healAmount} HP (bloodied)`,
    }).catch((e) => { console.error("[turnStartEffects:log-error]", e); });
}

async function applyVitalityOfTheTreeTurnStart(activeName, playerStats, effect, campaignName) {
    const activeBuffs = Array.isArray(getRuntimeValue(activeName, 'activeBuffs', campaignName))
        ? getRuntimeValue(activeName, 'activeBuffs', campaignName)
        : [];
    const rageActive = isRageActive(activeBuffs);
    if (!rageActive) {
        setRuntimeValue(activeName, 'vitalityOfTheTreeAvailable', false, campaignName);
        return;
    }
    setRuntimeValue(activeName, 'vitalityOfTheTreeAvailable', true, campaignName);
}

async function applyAuraOfLifeTurnStartHeal(activeName, playerStats, effect, campaignName) {
    const auraOfLifeActive = getRuntimeValue(activeName, 'auraOfLifeHpMaxProtected', campaignName);
    if (!auraOfLifeActive) return;

    const storedCurrentHp = getRuntimeValue(activeName, 'currentHitPoints', campaignName);
    const storedMaxHp = getRuntimeValue(activeName, 'hitPoints', campaignName);
    if (storedMaxHp == null) return;

    const currentHp = storedCurrentHp ?? 0;
    if (currentHp > 0) return;

    const newHp = Math.min(storedMaxHp, currentHp + 1);
    await setRuntimeValue(activeName, 'currentHitPoints', newHp, campaignName);

    await addEntry(campaignName, {
        type: 'hp_change',
        targetName: activeName,
        delta: 1,
        isHealing: true,
        sourceName: null,
        note: 'Aura of Life (1 HP at start of turn)',
    }).catch((e) => { console.error('[auraOfLife] Error:', e); });
}

// fix#356(a): FALLBACK tick only — pays the disk 1 HP/turn when the cast lane
// stamped regenerateActive without a regenerate_turn_start_heal row
// (spellCastService/execution/helpers.js:588-589, regenerateHandler.js:198-199).
// When the typed row ran this invocation the expression owner already paid the
// same RAW event and the caller's latch skips this — one write per turn.
// (Sibling currentHitPoints writers :314/:480/:513 stay additive BY DESIGN:
// Elder Champion / Survivor / Aura of Life are distinct disk events with
// distinct gates — same-turn overlap is legitimate multi-source healing, not
// a double-write of one event.)
async function applyRegenerateBuffHeal(activeName, playerStats, campaignName) {
    const healAmount = 1;
    const storedMaxHp = getRuntimeValue(activeName, 'hitPoints', campaignName);
    const storedCurrentHp = getRuntimeValue(activeName, 'currentHitPoints', campaignName);
    if (storedMaxHp == null) {
        console.error(`[expirations] Regenerate: hitPoints not found for ${activeName} in ${campaignName}`);
        throw new Error(`Regenerate: hitPoints not found for ${activeName}`);
    }
    const maxHp = storedMaxHp;
    const currentHp = storedCurrentHp ?? storedMaxHp;
    const newHp = Math.min(maxHp, currentHp + healAmount);

    await setRuntimeValue(activeName, 'currentHitPoints', newHp, campaignName);
}

function isCreatureGrappled(creature) {
    const conditions = creature.conditions;
    if (!Array.isArray(conditions)) {
        console.error('expirations: expected conditions to be an array for creature', creature.name);
        throw new Error('Missing array: conditions for creature ' + creature.name);
    }
    return conditions.some(c => {
        const cStr = typeof c === 'object' ? String(c.key || '') : String(c);
        return cStr.toLowerCase() === 'grappled';
    });
}

async function damageGrappledCreature(creature, activeName, damage, damageType, campaignName) {
    const creatureName = utils.getName(creature.name);
    const creatureCurrentHp = creature.hit_points?.current ?? creature.currentHp;
    if (creatureCurrentHp == null) {
        console.error(`[expirations] Grapple: hit_points.current not found for creature ${creature.name}`);
        throw new Error(`Grapple: hit_points.current not found for creature ${creature.name}`);
    }
    const currentHp = creatureCurrentHp;
    const newHp = Math.max(0, currentHp - damage);
    if (creature.hit_points == null || typeof creature.hit_points !== 'object') {
        console.error('expirations: expected hit_points to be an object, got', typeof creature.hit_points, 'for', creature.name);
        throw new Error('Missing object: hit_points for ' + creature.name);
    }
    creature.hit_points.current = newHp;
    if (creature.currentHp != null) {
        creature.currentHp = newHp;
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Unarmed Fighting',
        description: `Unarmed Fighting grapple damage: ${damage} ${damageType.toLowerCase()} to ${creatureName}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[expirations] Error:", e); });
}

async function applyGrappleDamageTurnStart(activeName, playerStats, effect, campaignName) {
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) return;

    const creatures = combatSummary.creatures;
    if (!Array.isArray(creatures)) {
        console.error('expirations: expected creatures to be an array in combatSummary');
        throw new Error('Missing array: creatures in combatSummary');
    }
    const damageExpression = effect.damageExpression || '1d4';
    const damageType = effect.damageType || 'Bludgeoning';

    const damage = evaluateAutoExpression(damageExpression, playerStats);

    if (typeof damage !== 'number' || !(damage > 0)) return;

    for (const creature of creatures) {
        const creatureName = utils.getName(creature.name);
        if (creatureName === utils.getName(activeName)) continue;

        if (!isCreatureGrappled(creature)) continue;

        try {
            await damageGrappledCreature(creature, activeName, damage, damageType, campaignName);
        } catch (error) { console.error(`[expirations] Unarmed Fighting grapple damage failed for ${creatureName}:`, error); }
    }

    storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

// SP-128: Expeditious Retreat Dash re-offer at the caster's turn start —
// clears the once-per-turn latch so the "Dash (Expeditious Retreat)" Bonus
// Actions row is clickable again this turn, and logs the offer. Inert once
// concentration ends (the er_active flag + turnStartEffects entry are
// cleared together by the concentration-break cleanup).
async function applyExpeditiousRetreatDashOffer(activeName, campaignName) {
    if (!getRuntimeValue(activeName, 'expeditiousRetreatActive', campaignName)) return;
    setRuntimeValue(activeName, '_Expeditious_Retreat_dash_usedRound', null, campaignName);
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: activeName,
        abilityName: 'Expeditious Retreat',
        description: `${activeName} can take the Dash action as a Bonus Action this turn (Expeditious Retreat).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[turnStartEffects:expeditious-retreat-offer-log-error]', e); });
}

async function applyConfusionTurnStart(activeName, campaignName) {
    // Owner ruling (test-maintain-gated.md, SESSION 25): the handler's log is
    // the single surviving 'turn_start_behavior' face — this wrapper must not
    // re-log the same fields (its duplicate row was dropped).
    await handleConfusionTurnStart(activeName, campaignName);
}

export { KEY };
