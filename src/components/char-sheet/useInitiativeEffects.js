import { useEffect } from 'react'
import { getRuntimeValue, setRuntimeBatch, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import utils from '../../services/ui/utils.js'
import { rollExpression } from '../../services/dice/diceRoller.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import * as storageService from '../../services/ui/storage.js';
import { endInvisibility, endGreaterInvisibility } from '../../services/rules/features/invisibilityService.js';
import { revertPolymorph } from '../../services/automation/handlers/spells/polymorphService.js';
import { revertShapechange } from '../../services/automation/handlers/spells/shapechangeService.js';
import { BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY } from '../../services/rules/features/boonOfCombatProwess.js';
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'
import { addEntry } from '../../services/ui/logService.js';

// INITIATIVE RESET: When adding a new once-per-turn tracker, reset it with
// setRuntimeValue(playerStats.name, '_TrackerName_usedRound', null, campaignName)
// inside the initiative-rolled handler below. Use the _<Name>_usedRound key pattern.

// Concentration spells that clear their caster-sourced campaign targetEffects on initiative.
// Order matters: each entry re-reads the campaign targetEffects in sequence.
const CONCENTRATION_SOURCE_EFFECTS = [
    ['Bane', 'bane_penalty'],
    ['Blade Ward', 'bane_penalty'],
    ['Bless', 'bless_bonus'],
    ['Ray of Enfeeblement', 'ray_of_enfeeble_debuff'],
    // fixpass#1279 (S251 F3): the 2014/5e attack face's te (#1276's stamp) —
    // the B1-3 Resistance precedent (:26-31): the SAME spell name
    // concentrates, so both RoE rows match together (each is a source+effect-
    // keyed no-op for the other ruleset's bucket). Without this row the 2014
    // te would orphan-badge past the initiative seam.
    ['Ray of Enfeeblement', 'ray_of_enfeeble_half_damage'],
    ['Compelled Duel', 'compelled_duel'],
    ['Resistance', 'resistance_damage_reduction'],
    // B1-3 (owner ruling 2026-12-20): the 2014/5e Resistance lane's te — the
    // SAME spell name concentrates, so both rows match together (each is a
    // source+effect-keyed no-op for the other ruleset's bucket). This lane
    // nulls concentration WITHOUT the generic cleanup sweep, so without this
    // row the 2014 d4 te would orphan-badge past the initiative seam.
    ['Resistance', 'resistance_save_bonus'],
];

const LATE_CONCENTRATION_SOURCE_EFFECTS = [
    ['Compulsion', 'compulsion'],
    ['Enhance Ability', 'enhance_ability'],
];

// Campaign targetEffect keys cleared wholesale on initiative (new combat).
// SWEEP-CLASS LAWFULNESS (owner ruling W18=A, 2026-11-30 — the 2026-11-29
// duration law in AGENTS.md SUPERSEDES the 2026-11-10 initiative-clear
// ruling): only authored durations on the ≥1-minute-<1-hour rung ('combat'
// class, where the initiative roll IS the accepted elapsed-time proxy) may
// clear here. Blur 'Up to 1 minute', Globe of Invulnerability 'Up to 1
// minute' and Beacon of Hope 'Up to 1 minute' (disk spells.json rows) are
// 'combat' class — LAWFUL-KEEP. Removed 2026-11-30 under W18=A's principle
// (law governs sweep seams) — the ≥1 h <24 h 'rest' rung: a new initiative
// roll NEVER clears them:
//   - 'forcecage' — authored '1 hour' (5e) / 'Concentration, up to 1 hour'
//     (2024); W18=A named row.
//   - 'antimagic_field' — authored 'Up to 1 hour'; its handler already arms
//     the {600,'rest'} backstop clock (owner ruling D1=B, 2026-11-29: "a new
//     initiative roll NEVER drains an hour-scale clock") the list collided
//     with.
//   - 'pass_without_trace_bonus' — authored 'Up to 1 hour' concentration —
//     same concentration-1-hour shape W18=A ruled survives initiative for
//     2024 Forcecage; the caster's legitimate concentration break still
//     purges caster-sourced rows via clearCasterConcentrationTargetEffects
//     (concentrationService.js:255).
//   - 'regenerate' — authored '1 hour', non-concentration — the exact
//     5e-Forcecage shape.
// All four remain cleared by BOTH rest sweeps: restRules-shortRest.js:353 /
// restRules-longRest.js:124 (globe/antimagic/forcecage row filter) and
// SHORT/LONG_REST_TARGET_EFFECT_CLEAR_KEYS (pass_without_trace_bonus,
// regenerate) — plus their {600,'rest'} clocks where armed, and manual GM.
const INITIATIVE_CLEARED_EFFECT_KEYS = [
    'blur',
    'globe_barrier',
    'beacon_of_hope',
];

const BASTION_WARD_KEYS = [
    'bastionOfLawActive',
    'bastionOfLawWardDice',
    'bastionOfLawWardSource',
    'bastionOfLawWardUsed',
    'bastionOfLawLastAttackDamage',
];

const ONCE_PER_TURN_TRACKER_KEYS = [
    '_Charge_Attack_usedRound',
    '_FastHands_usedRound',
    '_CunningAction_usedRound',
    '_Cleave_UsedRound',
    '_Nick_UsedRound',
    'surgeUsedRound',
    'illusoryRealityUsedRound',
    '_BrutalStrike_usedRound',
    '_fortifiedHealth_usedRound',
    '_auraOfVitalityFree_usedRound',
    '_Shield_Bash_usedRound',
    'piercerPunctureUsedThisTurn',
    '_Savage_Attacker_usedRound',
    '_Hamstring_usedRound',
    'resistanceUsedThisTurn',
];

// Once-per-round flags batched into setRuntimeBatch at the end of the handler
function buildInitiativeUpdates(playerStats) {
    const updates = {};

    // Reset Action Surge once-per-turn flag + clear Projected Ward recent-damage
    // record (projectedWardDamage) at the start of each new combat
    updates.actionSurgeUsedThisRound = updates.projectedWardDamage = null;

    // Reset Psionic Strike once-per-turn flag on initiative (new combat)
    updates.psionicStrikeUsedThisTurn = null;

    // Reset Dread Ambush once-per-turn flag on initiative (new combat)
    updates.dreadAmbushUsedThisTurn = null;

    // CLA-100: reset Dread Ambush Ambusher's Leap once-per-combat latch on
    // initiative (new combat) — the round-1 speed_boost grant re-arms each
    // combat; without this reset the latch stayed true and blocked combat #2+.
    updates.dreadAmbushSpeedActive = null;

    // Reset Hurl Through Hell once-per-turn flag on initiative (new combat)
    updates.hurlThroughHellTurnUsed = null;

    // Reset Portent once-per-turn flag on initiative (new combat)
    updates.portentUsedThisTurn = null;

    // Reset the Relentless (Battle Master level 15) round latch when the player
    // rolls initiative — the 2024 free-d8 latch face ONLY (S261: the 2014
    // Relentless is an initiative-time pool regain with NO latch; a 5e
    // character never writes the key, so scoping the reset keeps ghost rows out
    // of their bucket). rules:'5e' excluded; every other ruleset value (the
    // app-wide `rules || '2024'` default included) resets as before.
    const hasRelentless = (playerStats.automation?.passives ?? []).some(p => p.type === 'passive_rule' && p.effect === 'relentless');
    if (hasRelentless && playerStats.rules !== '5e') {
        updates.relentlessUsedRound = null;
    }

    // FT-007: reset Boon of Combat Prowess round latch + Stroke of Luck on
    // initiative (new-combat backstop; round-wrap is the normal re-arm).
    updates[BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY] = null;
    updates.strokeOfLuckUsed = null;

    return updates;
}

function clearCampaignEffectsWith(predicate, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const filtered = storedEffects.filter(predicate);
    if (filtered.length !== storedEffects.length) {
        // 4-arg store call (useRuntimeState.js:78) — the clear originates on THIS
        // client at the owner's local initiative roll, so it MUST POST to persist
        // and broadcast. A 5th skipSync arg here was silently ignored (that flag
        // belongs to setRuntimeObject's 4th position only) — do not re-add.
        writeTargetEffectsBucket(filtered, campaignName);
    }
}

function clearSourceEffects(effectKey, playerName, campaignName) {
    clearCampaignEffectsWith(te => !(te.effect === effectKey && te.source === playerName), campaignName);
}

function clearActiveBuffsWhere(targetName, predicate, campaignName) {
    const buffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const filtered = buffs.filter(predicate);
    if (filtered.length !== buffs.length) {
        setRuntimeValue(targetName, 'activeBuffs', filtered, campaignName);
    }
}

function clearBuffByName(targetName, buffName, campaignName) {
    clearActiveBuffsWhere(targetName, b => b.name !== buffName, campaignName);
}

function clearBuffsFromAllCreatures(buffName, campaignName) {
    const cs = getCombatSummary(campaignName);
    if (cs?.creatures) {
        for (const creature of cs.creatures) {
            clearBuffByName(creature.name, buffName, campaignName);
        }
    }
}

function clearLivingLegend(playerName, campaignName) {
    setRuntimeValue(playerName, 'livingLegendActive', null, campaignName);
    setRuntimeValue(playerName, 'unerringStrikeUsed', null, campaignName);
}

function clearVowOfEnmity(playerName, campaignName) {
    const vowTarget = getRuntimeValue(playerName, 'vowOfEnmityTarget', campaignName);
    setRuntimeValue(playerName, 'vowOfEnmityTarget', null, campaignName);
    setRuntimeValue(playerName, 'vowOfEnmityCostPaid', null, campaignName);
    if (vowTarget) {
        // Only-if-changed guard (run2#346 warn, mirrors sibling
        // clearActiveBuffsWhere :147-153): this lane used to re-stamp the
        // target's filtered activeBuffs on EVERY own initiative roll — a
        // byte-identical array when no vow_of_enmity buff was present,
        // i.e. pure SSE churn plus a stale-copy clobber window for any
        // concurrent buff write landing between this read and write
        // (fix#86 merged-write / fix#111 fresh-read family). The guarded
        // helper re-reads the target's CURRENT buffs at write time and
        // writes only when the filter actually removed something.
        clearActiveBuffsWhere(vowTarget, b => b.effect !== 'vow_of_enmity', campaignName);
    }
}

// Restore conditions suppressed by this caster's calm_emotions effects, then strip the
// effects and every creature's "Calm Emotions" activeBuffs
function restoreCalmEmotions(playerName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const calmEffects = storedEffects.filter(te => te.effect === 'calm_emotions' && te.source === playerName);
    for (const effect of calmEffects) {
        if (effect.mode !== 'immunity' || !Array.isArray(effect.suppressedConditions) || effect.suppressedConditions.length === 0 || !effect.target) continue;
        const storedConditions = getRuntimeValue(effect.target, 'activeConditions') || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const lowerConditions = conditions.map(c => String(c).toLowerCase());
        const restored = [...conditions];
        for (const suppressedCond of effect.suppressedConditions) {
            const lowerSuppressed = String(suppressedCond).toLowerCase();
            if (!lowerConditions.includes(lowerSuppressed)) {
                restored.push(suppressedCond);
                lowerConditions.push(lowerSuppressed);
            }
        }
        if (restored.length !== conditions.length) {
            // ONE merged write per effect-target (house §39 canon, mirrors the producer's
            // merged write at calmEmotionsHandler.js:190-194): per-condition writes rebuilt
            // from this effect's single snapshot let iteration 2 clobber iteration 1's
            // restore for multi suppressedConditions (['Frightened','Charmed']).
            setRuntimeValue(effect.target, 'activeConditions', restored, campaignName);
        }
    }
    const cleanedEffects = storedEffects.filter(te => !(te.effect === 'calm_emotions' && te.source === playerName));
    if (cleanedEffects.length !== storedEffects.length) {
        // 4-arg store call — local-origin clear, must POST (see clearCampaignEffectsWith).
        writeTargetEffectsBucket(cleanedEffects, campaignName);
    }
    // Remove "Calm Emotions" activeBuffs from all creatures
    clearBuffsFromAllCreatures('Calm Emotions', campaignName);
}

function revertShapeEffects(effectKey, revert, playerName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const shapeEffects = storedEffects.filter(te => te.effect === effectKey && te.source === playerName);
    for (const effect of shapeEffects) {
        revert(effect.target, campaignName);
    }
}

// Clear concentration (and its spell-specific leftovers) on initiative roll (new combat round)
function clearConcentrationOnInitiative(playerStats, campaignName) {
    const cs = getCombatSummary(campaignName);
    if (!cs || !cs.creatures) return;
    const creature = cs.creatures.find(c => c.name === playerStats.name);
    if (!creature?.concentration) return;

    const concentrationSpell = creature.concentration.spell;
    creature.concentration = null;
    storageService.default.set('combatSummary', cs, campaignName);

    for (const [spell, effectKey] of CONCENTRATION_SOURCE_EFFECTS) {
        if (concentrationSpell === spell) clearSourceEffects(effectKey, playerStats.name, campaignName);
    }
    if (concentrationSpell === 'Protection from Energy') {
        // Clear Protection from Energy buffs from ALL creatures
        clearBuffsFromAllCreatures('Protection from Energy', campaignName);
    }
    if (concentrationSpell === 'Calm Emotions') {
        restoreCalmEmotions(playerStats.name, campaignName);
    }
    if (concentrationSpell === 'Circle of Power') {
        clearSourceEffects('circle_of_power', playerStats.name, campaignName);
        clearBuffsFromAllCreatures('Circle of Power', campaignName);
    }
    for (const [spell, effectKey] of LATE_CONCENTRATION_SOURCE_EFFECTS) {
        if (concentrationSpell === spell) clearSourceEffects(effectKey, playerStats.name, campaignName);
    }
    if (concentrationSpell === 'Polymorph') {
        revertShapeEffects('polymorph', revertPolymorph, playerStats.name, campaignName);
    }
    if (concentrationSpell === 'Shapechange') {
        revertShapeEffects('shapechange', revertShapechange, playerStats.name, campaignName);
    }
}

function clearActiveInvisibility(playerName, campaignName) {
    const invisKey = `_activeInvisibility_${playerName}`
    const invisCaster = getRuntimeValue('campaign', invisKey, campaignName)
    if (invisCaster) {
        endInvisibility(playerName, campaignName, 'target rolled initiative')
        setRuntimeValue('campaign', invisKey, null, campaignName)
    }
}

function clearActiveGreaterInvisibility(playerName, campaignName) {
    const greaterInvisKey = `_activeGreaterInvisibility_${playerName}`
    const greaterInvisCaster = getRuntimeValue('campaign', greaterInvisKey, campaignName)
    if (greaterInvisCaster) {
        endGreaterInvisibility(playerName, campaignName, 'target rolled initiative')
        setRuntimeValue('campaign', greaterInvisKey, null, campaignName)
    }
}

// True when a campaign targetEffects row was cast by, or placed on, this
// creature — the boundary of what its own seams may clear (per-creature law).
function effectInvolves(te, name) {
    const mine = utils.getName(name);
    return utils.getName(te?.target) === mine || utils.getName(te?.source) === mine;
}

// restoreRegenerateTarget — REMOVED 2026-11-30 (owner ruling W18=A, 2026-11-30:
// the 2026-11-29 duration law supersedes the 2026-11-10 initiative-clear
// ruling). Regenerate is authored '1 hour' (disk, both rulesets, no
// concentration) ⇒ ≥1 h <24 h 'rest' rung: a new initiative roll does NOT
// end it, so neither the te row nor the regenerateActive restore/max-HP
// refund may fire at this seam. The ender lives solely at the rest sweeps:
// clearRegenerateActiveFlags in restRules-shortRest.js:408 /
// restRules-longRest.js:358 (+ their te-key lists), plus manual GM.

// Perfect Focus (Monk level 15): recover to 4 if <= 3 and Uncanny Metabolism not used
function recoverPerfectFocus(playerStats, campaignName) {
    const hasPerfectFocus = (playerStats.automation?.passives ?? []).some(p => p.type === 'passive_rule' && p.effect === 'perfect_focus');
    const uncannyMetabolismUsed = getRuntimeValue(playerStats.name, 'uncannyMetabolismUsed', campaignName) === true;
    if (!hasPerfectFocus || uncannyMetabolismUsed) return;

    const focusPointsTarget = 4;
    const focusPointsThreshold = 3;
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const maxFP = classLevel?.focus_points || 0;
    // Absorbing read (S279 census — the autoRerollHandler consumeFocusPoints
    // `?? maxFocus` family canon + this file's regainRelentlessDie law: an
    // ABSENT bucket is the legitimate unseeded/full state (#1317), never
    // fabricated emptiness — a mid-session monk at full Focus must not be
    // written DOWN to the 4-point target.
    const currentFP = Number(getRuntimeValue(playerStats.name, 'focusPoints', campaignName) ?? maxFP);
    if (currentFP > focusPointsThreshold || currentFP >= maxFP) return;

    const newFP = Math.min(focusPointsTarget, maxFP);
    if (newFP > currentFP) {
        setRuntimeValue(playerStats.name, 'focusPoints', newFP, campaignName);
    }
}

// Recover Wild Shape use on initiative (Archdruid Evergreen Wild Shape)
function recoverWildShapeUse(playerStats, campaignName) {
    const hasEvergreen = (playerStats.automation?.specialActions ?? []).some(a => a.type === 'initiative_action' && a.effect === 'wild_shape_regen_on_initiative');
    if (!hasEvergreen) return;

    const druidLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const maxWS = druidLevel?.wild_shape || 0;
    if (maxWS <= 0) return;

    // Absorbing read (S279 census — the wildShapeUses family canon
    // (`?? maxWS`: wrathOfTheSea/oceanicGift/buffHandler/naturesSanctuary) +
    // this file's regainRelentlessDie law: an ABSENT bucket is the legitimate
    // unseeded/full state (#1317), never fabricated emptiness — a mid-session
    // Archdruid at full Wild Shape must not be written DOWN to 1).
    const currentWS = Number(getRuntimeValue(playerStats.name, 'wildShapeUses', campaignName) ?? maxWS);
    if (currentWS === 0) {
        setRuntimeValue(playerStats.name, 'wildShapeUses', 1, campaignName);
    }
}

// Regain Bardic Inspiration on initiative (Bard level 18/20 Superior Inspiration)
function regainBardicInspiration(playerStats, campaignName) {
    const hasSuperiorInspiration = (playerStats.automation?.specialActions ?? []).some(a => a.type === 'initiative_action' && a.effect === 'regain_bardic_inspiration_on_initiative');
    if (!hasSuperiorInspiration || playerStats.class?.name !== 'Bard') return;

    const maxBI = playerStats?.proficiency ?? 0;
    const currentBI = Number(getRuntimeValue(playerStats.name, 'bardicInspirationUses', campaignName) ?? maxBI);
    const minTarget = 2;
    if (currentBI < minTarget) {
        const newBI = Math.min(maxBI, minTarget);
        setRuntimeValue(playerStats.name, 'bardicInspirationUses', newBI, campaignName);
    }
}

// S261: 5e Relentless regain (2014 PHB Battle Master lv15): "When you roll
// initiative and have no superiority dice remaining, you regain one superiority
// die." (public/data/classes.json:6082 — book-verified; the 2024 free-d8
// latch is a DIFFERENT feature under the same passive key — 2024/classes.json
// Battle Master lv15 — and keeps its own path). The regained die is the pool's
// CURRENT die size (d10 from lv10, d12 from lv18 — the level-table face the
// pool rolls), never a fixed d8. The pool write is the REAL regain: +1 to the
// superiorityDice counter, fired ONLY at an empty pool — stored 0. An ABSENT
// bucket is never-spent/full (getSuperiorityDice's `stored != null ? stored :
// max` contract), never "empty"; a corrupt non-finite bucket is refused loudly
// (NaN-GATE family idiom — executeActionManeuvers.js:62 / knowEnemyHandler.js:141
// mirrors) — no fabricated emptiness, no fabricated regain. rules:'5e' ONLY.
// Logged in the regainLegendaryUses resource-regain family
// (monsterLegendaryUses.js:509 — ability_use row).
function regainRelentlessDie(playerStats, campaignName) {
    if (playerStats.rules !== '5e') return;
    const hasRelentless = (playerStats.automation?.passives ?? []).some(p => p.type === 'passive_rule' && p.effect === 'relentless');
    if (!hasRelentless) return;

    const storedDice = getRuntimeValue(playerStats.name, 'superiorityDice', campaignName);
    if (storedDice == null) return; // absent bucket = never-spent/full pool — not "empty"
    const currentDice = Number(storedDice);
    if (!Number.isFinite(currentDice)) {
        console.error('[useInitiativeEffects] Relentless regain refused — stored superiorityDice is not a finite number (corrupt bucket):', playerStats.name, storedDice);
        return;
    }
    if (currentDice !== 0) return; // the 2014 regain fires ONLY at an empty pool

    setRuntimeValue(playerStats.name, 'superiorityDice', 1, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Relentless',
        description: `${playerStats.name} regains one Superiority Die — Relentless (rolled initiative with no Superiority Dice remaining).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[useInitiativeEffects:log-error]', e); });
}

export default function useInitiativeEffects(playerStats, campaignName, rollDamage) {
    // Passive: recover Focus Points and Wild Shape uses when anyone rolls initiative
    useEffect(() => {
        const handleInitiativeRolled = (e) => {
            if (!playerStats) return;

            const updates = buildInitiativeUpdates(playerStats);

            if (!e.detail || !e.detail.characterName) return;
            const rollingName = utils.getName(e.detail.characterName);
            const myName = utils.getName(playerStats.name);
            if (rollingName !== myName) return;

            // Clear War God's Blessing active state on new combat
            setRuntimeValue(playerStats.name, '_War_Gods_Blessing_active', null, campaignName);

            // Clear Living Legend active state on initiative roll (new combat)
            clearLivingLegend(playerStats.name, campaignName);

            // FT-007: Boon of Combat Prowess round latch + Stroke of Luck reset
            // are covered by buildInitiativeUpdates (batched at the end of handler).

            // Clear Holy Nimbus active state on initiative roll (new combat)
            setRuntimeValue(playerStats.name, 'holyNimbusActive', null, campaignName);

            // Clear Elder Champion active state on initiative roll (new combat)
            setRuntimeValue(playerStats.name, 'elderChampionActive', false, campaignName);

            // Clear Avenging Angel active state on initiative roll (new combat)
            setRuntimeValue(playerStats.name, 'avengingAngelActive', false, campaignName);

            // Clear Vow of Enmity active state on initiative roll (new combat)
            clearVowOfEnmity(playerStats.name, campaignName);

            // Clear Revelation in Flesh active state on initiative roll (new combat)
            clearBuffByName(playerStats.name, 'Revelation in Flesh', campaignName);

            // Clear Starry Form active state on initiative roll (new combat)
            clearBuffByName(playerStats.name, 'Starry Form', campaignName);
            clearSourceEffects('starry_form', playerStats.name, campaignName);

            // Clear concentration on initiative roll (new combat round)
            clearConcentrationOnInitiative(playerStats, campaignName);

            // Clear Invisibility on initiative roll (new combat)
            clearActiveInvisibility(playerStats.name, campaignName);

            // Clear Greater Invisibility on initiative roll (new combat)
            clearActiveGreaterInvisibility(playerStats.name, campaignName);

            // Clear Bastion of Law ward on initiative roll (new combat)
            for (const key of BASTION_WARD_KEYS) {
                setRuntimeValue(playerStats.name, key, null, campaignName);
            }

            // Clear Blur, Globe of Invulnerability and Beacon of Hope on
            // initiative roll (new combat) — all three authored 'Up to 1
            // minute' ⇒ 'combat' sweep class (AGENTS.md duration law).
            // Per-creature seam law (owner ruling 2026-11-10) still bounds
            // WHICH rows end: only those INVOLVING the roller (cast by them
            // or placed on them); the same effect on another creature
            // survives this roll. Pass Without Trace, Forcecage, Antimagic
            // Field and Regenerate were REMOVED from this sweep 2026-11-30
            // (owner ruling W18=A superseding the 2026-11-10 ruling at this
            // seam — see the INITIATIVE_CLEARED_EFFECT_KEYS note; they are
            // 'rest'-class and ender at the rest sweeps).
            for (const effectKey of INITIATIVE_CLEARED_EFFECT_KEYS) {
                clearCampaignEffectsWith(te =>
                    te.effect !== effectKey || !effectInvolves(te, playerStats.name), campaignName);
            }

            // Clear Trance of Order on initiative roll (new combat)
            setRuntimeValue(playerStats.name, 'tranceOfOrderActive', null, campaignName);

            // Reset once-per-turn trackers on initiative roll (new combat)
            for (const key of ONCE_PER_TURN_TRACKER_KEYS) {
                setRuntimeValue(playerStats.name, key, null, campaignName);
            }

            // Clear Large Form active state on initiative roll (rest-used flag persists)
            setRuntimeValue(playerStats.name, 'largeFormActive', null, campaignName);

            // Clear Superior Defense buff on initiative roll (new combat)
            clearBuffByName(playerStats.name, 'Superior Defense', campaignName);

            // Clear Awakened Mind buff and target on initiative roll (new combat)
            clearBuffByName(playerStats.name, 'Awakened Mind', campaignName);
            setRuntimeValue(playerStats.name, 'awakenedMindTarget', null, campaignName);

            // Clear Poisoned Weapons badge on initiative roll (new combat)
            setRuntimeValue(playerStats.name, 'poisonedWeaponsActive', null, campaignName);

            // Clear Haste buff on initiative roll (new combat)
            clearBuffByName(playerStats.name, 'Haste', campaignName);

            // See Invisibility buff initiative clear REMOVED 2026-11-30
            // (owner ruling W20=A, exact shape W18=A condemned for Forcecage/
            // Regenerate): disk 5e spells.json 'See Invisibility' duration
            // '1 hour' non-concentration (the 2024 row is byte-identical) ⇒
            // 'rest' sweep class on the universal elapsed-time ladder
            // (AGENTS.md duration law) — an initiative roll must NEVER end
            // an hour-scale effect. Rest-side enders stay as-written: the
            // short-rest activeBuffs sweep (restRules-shortRest.js:335-336
            // keeps only Mage Armor/shape_shift) and the long-rest full
            // wipe (restRules-longRest.js:108) both drop see_invisibility
            // buffs, and manual toggle-off ends it. The Third Eye 'until
            // start of Short or Long Rest' regrant semantics are unchanged
            // (no clock rides this buff — generic temp_buff lane, MA-1215).

            // Perfect Focus (Monk level 15)
            recoverPerfectFocus(playerStats, campaignName);

            // Recover Wild Shape use on initiative (Archdruid Evergreen Wild Shape)
            recoverWildShapeUse(playerStats, campaignName);

            // Regain Bardic Inspiration on initiative (Bard level 18/20 Superior Inspiration)
            regainBardicInspiration(playerStats, campaignName);

            // S261: 5e Relentless — regain one Superiority Die at an empty pool
            // (2014 PHB Battle Master lv15; the 2024 free-d8 latch face rides
            // its own ruleset branch and is untouched here)
            regainRelentlessDie(playerStats, campaignName);

            // Always fires: buildInitiativeUpdates (:93) unconditionally sets 9
            // keys; the batch payload is pinned byte-exact by batchResets.test.js.
            setRuntimeBatch(playerStats.name, updates, campaignName);
        };

        window.addEventListener('initiative-rolled', handleInitiativeRolled);

        return () => {
            window.removeEventListener('initiative-rolled', handleInitiativeRolled);
        };
    }, [playerStats, campaignName]);

    // Apply Searing Undead Radiant damage when Turn Undead resolves
    useEffect(() => {
        const handleTurnUndeadResult = async (e) => {
            if (!playerStats || !e.detail) return;
            const { failedTargets, attackerName, campaignName: eventCampaign } = e.detail;
            if (attackerName !== playerStats.name) return;
            if (campaignName !== eventCampaign) return;

            const searingUndead = playerStats.automation?.actions?.find(
                a => a.type === 'damage_bonus' && a.trigger === 'turn_undead_fail'
            );
            if (!searingUndead) return;

            const wis = playerStats.abilities?.find(a => a.name === 'Wisdom');
            const wisMod = Math.max(1, wis?.bonus || 0);
            const expr = `${wisMod}d8`;
            const result = rollExpression(expr);
            if (!result) return;

            // CLA-303: the Turn Undead save is already resolved by SetConditionModal —
            // do NOT pass saveDc/saveType here or handleNpcSaveDamage re-rolls a phantom
            // second save that can null the damage. Plain-damage path applies full total.
            const baseContext = {
                damageType: searingUndead.damageType || 'Radiant',
                attackerName: playerStats.name,
            };

            // CLA-303: sequential awaits — concurrent rollDamage calls each POST the
            // FULL combatSummary snapshot and the earlier POST can land last,
            // silently reverting another target's damage (pitfall 21).
            for (const targetName of failedTargets) {
                await rollDamage(
                    { name: searingUndead.name, formula: expr, total: result.total, rolls: result.rolls, modifier: result.modifier, context: { ...baseContext, targetName } }
                );
            }
        };

        window.addEventListener('turn-undead-result', handleTurnUndeadResult);
        return () => window.removeEventListener('turn-undead-result', handleTurnUndeadResult);
    }, [playerStats, campaignName, rollDamage]);
}
