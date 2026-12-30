import { getRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';
import { markOncePerTurn } from '../../common/oncePerTurn.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { KEY as PENDING_EXPIRATIONS_KEY } from '../../../rules/effects/expirations.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';

function refusalTypeSlug(featureName) {
    return `${featureName.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}_refused`;
}

function buildMissRefusal(lastAttack, featureName, playerName, campaignName, auto) {
    const primaryDamage = lastAttack.primaryDamage || 0;
    if (lastAttack.attackEvent?.hit !== false && primaryDamage > 0) return null;

    const missReason = lastAttack.attackEvent?.hit === false
        ? 'the last attack missed you'
        : 'the last attack dealt you no damage';
    const refusalText = `${featureName} triggers only when an attack hits you — ${missReason}. Your Reaction is not spent.`;
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: refusalTypeSlug(featureName),
        name: featureName,
        description: refusalText,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[superiorHunterDefense] Error logging miss refusal:", e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: refusalText,
            automation: auto,
        },
    };
}

// B2-9(a) (owner ruling 2026-12-20) — 2024 trigger face: the 2024 text is
// "When you take damage" (SRD 5.2 p.61 / PHB 2024 p.127), so a last event
// that dealt no damage is not a trigger. Mirrors buildMissRefusal's row
// shape (the <feature-slug>_refused law) — refuse BEFORE any spend.
function buildNoDamageRefusal(featureName, playerName, campaignName, auto) {
    const refusalText = `${featureName} triggers only when you take damage — the last event dealt you no damage. Your Reaction is not spent.`;
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: refusalTypeSlug(featureName),
        name: featureName,
        description: refusalText,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[superiorHunterDefense] Error logging no-damage refusal:", e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: refusalText,
            automation: auto,
        },
    };
}

// B2-9(a) (owner ruling 2026-12-20) damage-type resolver: the 2024 resistance
// grant NAMES one type — the dominant RAW leg (secondary wins ties; the landed
// fixpass#1142 shape). The RAW comparison stays: the record stamps no per-leg
// APPLIED amounts (the engine's actualDamage face is primary-leg only —
// handlePlainDamage.js storeDamageLastAttack :762), so the raw legs are the
// only per-leg discriminator the record carries. fixpass#1142 (S80 face [b])
// honest-null verdict rides here: an absent type stays honest null (#658's
// `|| null` canon) — 'untyped' is a DISPLAY-only token app-wide
// (handleAoeDamage.js:97 renders it for typeless AOE; the AOE record stamps
// null/[]), ZERO 'untyped' resistances exist in public/data (the 13-type
// vocabulary is the whole authoring surface), this handler was its ONLY
// resistanceTypes writer, and typeless damage never resolves through
// resistance matching (the engine throws on [] /
// skips absent entries — applyDamage.js:66/:82). A `resistanceTypes:
// ['untyped']` buff could therefore never halve anything — a meaningless write
// (the resistance-meaningfulness verdict: DEAD).
// Census tail (a) 2026-12-29: the rawDamage/resistedAmount outputs are RETIRED
// — the 2014 halve base and every "(Last damage taken)" claim now ride the
// record's ONE canonical applied face (findLastAttack totalDamage,
// actualDamage-first), so this resolver returns the type only.
function resolveDominantDamageType(lastAttack) {
    const primaryDamage = lastAttack.primaryDamage || 0;
    const secondaryDamage = lastAttack.secondaryDamage || 0;
    const primaryDamageType = lastAttack.primaryDamageType || lastAttack.attackEvent?.damageType || null;
    const secondaryDamageType = lastAttack.secondaryDamageType || null;

    if (secondaryDamage > 0 && secondaryDamageType && secondaryDamage >= primaryDamage) {
        return secondaryDamageType;
    }
    return primaryDamageType;
}

// fixpass#1142 (S80 face [b]): honest-absence claim helper — a typeless record
// carries NO type word in any claim surface ("8 damage", never "8 untyped
// damage"); the typed face is byte-identical to the old interpolation
// ("8 fire damage"). Same row class → same claims (Class D): the heal log,
// the heal text, and the halve popup all render through this one shape.
function damageTypeWord(damageType) {
    return damageType ? ` ${damageType}` : '';
}

async function logHunterDefenseHeal({ campaignName, playerName, playerStats, featureName, actualHeal, appliedDamage, damageType }) {
    if (actualHeal <= 0) return;
    const currentHp = getRuntimeValue(playerName, 'currentHitPoints', campaignName) ?? playerStats.computedStats?.currentHp ?? 0;
    const maxHp = getRuntimeValue(playerName, 'hitPoints', campaignName) ?? playerStats.computedStats?.maxHp ?? 0;
    await addEntry(campaignName, {
        type: 'hp_change',
        targetName: playerName,
        delta: actualHeal,
        currentHp,
        maxHp,
        isHealing: true,
        sourceName: featureName,
        // Class D honesty (census tail (a) 2026-12-29): the note quotes the
        // damage ACTUALLY TAKEN (applied) — the halve base — never the raw roll.
        note: `${Math.floor(appliedDamage / 2)} HP from ${appliedDamage}${damageTypeWord(damageType)} damage halved by ${featureName}`,
    }).catch((e) => { console.error("[superiorHunterDefense] Error logging heal:", e); });
}

function refusalPopup({ featureName, refusalText, reason, playerName, campaignName, auto }) {
    // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
    // the hand-rolled row (name: not abilityName:, no machine reason, no
    // 'Nothing spent.', hand-picked refusalType) is replaced by the fleet
    // logFeatureRefusal row — automationType now follows the <feature-slug>_refused
    // law (aligning with this file's own buildMissRefusal slug derivation); the
    // popup stays byte-identical; nothing spent (the refusal sits BEFORE the latch
    // stamp — the Reaction was spent on the earlier use this round).
    logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason, why: refusalText });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: refusalText,
            automation: auto,
        },
    };
}

// B2-9(a): the no-event refusal copy is edition-honest — the 2014 trigger is
// an attack hit, the 2024 trigger is taking damage (ruleset gate in handle()).
// S253 (Class D refusal-row family, #1289 follow-on): both gates are GENUINE
// rule refusals (Face-D — press-lane prerequisite denials BEFORE any spend or
// latch stamp), so per the W13=A family law each keeps the fleet
// logFeatureRefusal row + popup BY DESIGN. The file's refusalPopup helper is
// not reused: its why rides the raw popup copy un-lowercased and altering it
// would change the two already-landed callers' rows — this family applies the
// refuse() lowercasing idiom (damageReductionHandler.js
// interveneShieldTriggerRefusal) instead, keeping the row copy byte-derived
// from the popup copy (single source). Object param: a 6th positional would
// breach the max-params@5 ratchet (zero-warning lint); the sibling
// resolveHunterDefenseTrigger takes the same object shape.
function checkHunterDefenseTrigger({ lastAttack, playerName, featureName, auto, is2024, campaignName }) {
    if (!lastAttack.attackEvent) {
        // Token 'no_recent_attack' REUSED (damageReductionHandler.js:396 — the
        // byte-identical Dampen-lane gate; psionicStrikeHandler.js:82 /
        // reactionDebuffHandler.js:577 / interceptionHandler.js:31 fleet
        // twins). The 2024 copy names the missing DAMAGE record (the 2024
        // trigger is damage-based) but the blocker is the same absent
        // lastAttack record — one blocker, one token (Class D).
        const refusalText = is2024
            ? `No recent damage found. ${featureName} can only be used after taking damage in combat.`
            : `No recent attack found. ${featureName} can only be used after taking damage in combat.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_recent_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: refusalText,
                automation: auto,
            },
        };
    }
    if (lastAttack.targetName !== playerName) {
        // Token 'not_target_of_last_attack' REUSED (damageReductionHandler.js:411
        // non-halving variant — the exact targetName !== holder check; the why
        // rides the variant copy per that lane's precedent).
        const refusalText = `The last attack did not target you. ${featureName} can only be used shortly after taking damage.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'not_target_of_last_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: refusalText,
                automation: auto,
            },
        };
    }
    return null;
}

async function applyHunterDefenseHeal(cs, playerName, healAmount, campaignName) {
    if (!cs) return 0;
    const healResult = await applyHealingToTarget(cs, playerName, healAmount, campaignName);
    return healResult?.actualHeal ?? 0;
}

// B2-9(a): one popup shape per edition effect — the 2024 text grants
// RESISTANCE only ("give yourself Resistance to that damage ... until the end
// of the current turn"), the 2014 text HALVES the attack's damage (Uncanny
// Dodge). The retired hybrid popup claimed resistance AND healed.
// Census tail 2026-12-29 (Class D): damageTaken is the APPLIED damage
// (findLastAttack totalDamage, actualDamage-first) — "(Last damage taken: ...)"
// must state what was ACTUALLY taken, never the pre-resistance raw roll.
function buildResistancePopup(featureName, auto, damageTaken, damageType) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `You gained Resistance to ${damageType} damage until end of current turn. (Last damage taken: ${damageTaken} ${damageType})`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — resistance granted + latch stamped (committed use); charges the reaction
    };
}

function buildHalvePopup(featureName, auto, damageTaken, damageType, actualHeal) {
    const healText = actualHeal > 0 ? `<br/>Retroactively healed for ${actualHeal} HP.` : '';
    // fixpass#1142 (S80 face [b]): honest-absence claims — a typeless record
    // carries no type word (the 2024 resistance popup is unreachable typeless:
    // the pre-spend gate refuses that face instead).
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `You halved the attack's${damageTypeWord(damageType)} damage against you. (Last damage taken: ${damageTaken}${damageTypeWord(damageType)})${healText}`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — damage halved/healed + latch stamped (committed use); charges the reaction
    };
}

// B2-9(a) trigger gate — one refusal face per edition's book trigger.
// 2024: "When you take damage" (any source; zero damage is not a trigger).
// 5e: CLA-371 hit gate ("When an attacker ... hits you with an attack").
function resolveHunterDefenseTrigger({ lastAttack, playerName, featureName, campaignName, auto, is2024 }) {
    const triggerRefusal = checkHunterDefenseTrigger({ lastAttack, playerName, featureName, auto, is2024, campaignName });
    if (triggerRefusal) return triggerRefusal;

    if (is2024) {
        // Census tail (b) fix 2026-12-29: "When you take damage" means damage
        // ACTUALLY TAKEN — the record's canonical applied face is
        // findLastAttack's totalDamage (actualDamage-first, damageRollback.js
        // :23/:36; the engine stamps actualDamage = the post-resistance applied
        // amount — handlePlainDamage.js storeDamageLastAttack :762/:784). The
        // old raw primary+secondary sum measured PRE-resistance damage, so an
        // immunity/full-resistance hit (applied 0, raw > 0) fired the gate on
        // an event that dealt nothing. Zero applied → the existing
        // buildNoDamageRefusal (reaction not spent).
        const damageTaken = lastAttack.totalDamage || 0;
        if (damageTaken <= 0) {
            return buildNoDamageRefusal(featureName, playerName, campaignName, auto);
        }
        return null;
    }

    // CLA-371: RAW 2014 trigger requires a HIT ("When an attacker ... hits
    // you with an attack"). A missed attack stores hit:false /
    // primaryDamage:null — refuse BEFORE any spend (no heal, no latch
    // stamp, no ability_use). Refusal mirrors the verified gates:
    // quiveringPalmHandler / CLA-342 "did not hit" refusals + this
    // handler's own _refused log shape.
    return buildMissRefusal(lastAttack, featureName, playerName, campaignName, auto);
}

// 2024 effect: RESISTANCE to the dominant damage type until end of current
// turn — the merged buff+expiration write (CLA-345). NO heal: the 2024 text
// grants resistance only.
async function applyResistanceEffect({ playerName, featureName, damageType, campaignName }) {
    // Add resistance buff for the damage type until end of current turn
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];

    // Remove any existing Superior Hunter's Defense buff
    const existingBuffs = activeBuffs.filter(b => b.name !== featureName);

    const buff = {
        name: featureName,
        effect: 'damage_resistance',
        duration: 'until_end_of_current_turn',
        resistanceTypes: [damageType.toLowerCase()],
    };

    const newBuffs = [...existingBuffs, buff];

    // CLA-345: Enforce "until end of current turn" — the former two un-awaited
    // writes (setRuntimeValue activeBuffs then addExpiration's own
    // setRuntimeValue) raced on the same /changes/<Name> replace-route
    // (§39/MA-0809, addExpiration's BA-001 merge only fixes its OWN writes):
    // the activeBuffs snapshot POST landing last wiped the expiration entry, so
    // pendingExpirations stayed [] and expireStaleEffects had nothing to
    // consume — resistance persisted across rounds (live reproduce 2026-10-10:
    // buff + latch landed, pendingExpirations absent ~2s after press).
    // Everything lands in ONE merged setRuntimeObject POST (stonecunningHandler
    // precedent); entry byte-shape matches expirationQueue.js addExpiration so
    // expireStaleEffects → clearExpirationEffects 'remove_active_buff' consumes
    // it unchanged. expiryRounds:1 drains at the FIRST turn-start of the next
    // round (currentRound >= appliedRound + 1).
    const storedExpirations = getRuntimeValue(playerName, PENDING_EXPIRATIONS_KEY, campaignName);
    const expirations = Array.isArray(storedExpirations) ? storedExpirations : [];

    setRuntimeObject(playerName, {
        activeBuffs: newBuffs,
        [PENDING_EXPIRATIONS_KEY]: [...expirations, {
            target: playerName,
            effects: [{ type: 'remove_active_buff', buffName: featureName }],
            appliedRound: getCurrentCombatRound(campaignName),
            expiryRounds: 1,
            expireOnCreatureName: null,
        }],
    }, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName}, gaining Resistance to ${damageType} damage until end of current turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[superiorHunterDefense] Error:", e); });
}

// 5e effect: HALVE the attack's damage — the retroactive heal of half is the
// lane's established halving mechanism. NO resistance buff: the 2014 text
// (Uncanny Dodge) grants halving only. Returns the actual healed amount.
// Census tail (a) fix 2026-12-29: the halve base is the damage the attack
// DEALT (APPLIED, post-resistance — 2014 PHB/SRD 5.1: "halve the attack's
// damage against you"), never the raw roll. Immunity/full resistance (applied
// 0) halves ZERO: a legal use — the attack hit, the trigger fired, the
// reaction is spent (latch + ability_use land) — but NO heal write and NO
// hp_change row: never a fabricated heal of floor(raw/2) from an attack that
// dealt nothing, and never the old full negation of a resisted attack (a
// "halve" feature must leave the target net-loss ≈ half, not zero).
async function applyHalveEffect({ cs, playerName, playerStats, featureName, appliedDamage, damageType, campaignName }) {
    const healAmount = Math.floor(appliedDamage / 2);

    // Zero applied (immunity / resistance floor): skip the heal chokepoint
    // entirely — no HP-write path is entered at all.
    const actualHeal = healAmount > 0
        ? await applyHunterDefenseHeal(cs, playerName, healAmount, campaignName)
        : 0;

    // fixpass#1142 (S80 face [b]): honest-absence claims (damageTypeWord) —
    // the halve is type-blind, so a typeless record proceeds with no type word.
    const healText = actualHeal > 0 ? ` Retroactively healed for ${actualHeal} HP (half of ${appliedDamage}${damageTypeWord(damageType)} damage).` : '';

    await logHunterDefenseHeal({ campaignName, playerName, playerStats, featureName, actualHeal, appliedDamage, damageType });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName}, halving the attack's${damageTypeWord(damageType)} damage against you.${healText}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[superiorHunterDefense] Error:", e); });

    return actualHeal;
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Super Hunter\'s Defense';

    // B2-9(a) ruleset gate (owner ruling 2026-12-20): this handler served both
    // rulesets with one ruleset-blind hybrid (halve + resistance). The books
    // diverge on BOTH the trigger and the effect:
    //   2014 Uncanny Dodge (PHB / SRD 5.1): "When an attacker that you can see
    //     hits you with an attack" → your Reaction HALVES the attack's damage
    //     against you. No resistance grant.
    //   2024 Superior Hunter's Defense (SRD 5.2 p.61 / PHB 2024 p.127): "When
    //     you take damage" → your Reaction grants RESISTANCE to that damage
    //     type until end of current turn. No halving, no healing.
    // Rules absent → '5e' (rulesFactory.js:27 app-wide canonical; #695/B5-7).
    const is2024 = (playerStats.rules || '5e') === '2024';

    const lastAttack = await findLastAttack(campaignName);
    const triggerRefusal = resolveHunterDefenseTrigger({ lastAttack, playerName, featureName, campaignName, auto, is2024 });
    if (triggerRefusal) return triggerRefusal;

    // CLA-345: Reaction-economy round latch — one triggering turn can only be
    // defended once. Mirrors the CLA-335 Stone's Endurance / CLA-315 Slow Fall
    // recipe: stamp holder playerStats.name with a round read from a FRESH
    // getCombatContext (never a stale cs mirror, FT-082); re-arms when the
    // round advances (also cleared at initiative roll in initiative.jsx /
    // navigationHandlers.js round-wrap lists).
    const cs = await getCombatContext(campaignName);
    const currentRound = cs?.round || 1;
    const usedRoundKey = '_Superior_Hunters_Defense_usedRound';
    const usedRound = getRuntimeValue(playerName, usedRoundKey, campaignName)?.round;
    if (usedRound === currentRound) {
        return refusalPopup({
            featureName,
            refusalText: `You have already used ${featureName} this round — your Reaction is spent until your next turn.`,
            reason: 'already_used_this_round',
            playerName,
            campaignName,
            auto,
        });
    }

    // fixpass#1142 (S80 face [b]): the damage-type resolution hoists ABOVE
    // the latch stamp (pure read — zero behavior change on its own) so the 2024
    // type gate below can refuse BEFORE the spend (the "refusals do not charge"
    // law, ledger #21 Design I).
    const damageType = resolveDominantDamageType(lastAttack);

    // Census tails (a)/(b) fix 2026-12-29: the ONE canonical applied-damage
    // read — findLastAttack's totalDamage is actualDamage-first (the engine's
    // post-resistance stamp: storeDamageLastAttack actualDamage =
    // resolveAppliedDamage, handlePlainDamage.js:762/:784; damageRollback.js
    // :23/:36). It is the book base for the 2014 halve ("halve the attack's
    // damage against you" — the damage DEALT, 2014 PHB/SRD 5.1) and for every
    // "(Last damage taken: ...)" claim face (Class D: claim what was ACTUALLY
    // taken). The 2024 gate already measures on this face
    // (resolveHunterDefenseTrigger).
    const appliedDamage = lastAttack.totalDamage || 0;

    // fixpass#1142 (S80 face [b] — resistance-meaningfulness verdict DEAD): the
    // 2024 effect IS "Resistance to that damage type" — with no type on the
    // record there is nothing to grant. The retired `|| 'untyped'` tail wrote a
    // `resistanceTypes: ['untyped']` buff that could never halve anything (no
    // damage lane ever stamps 'untyped' as a type; typeless damage never
    // resolves through resistance matching — see resolveDominantDamageType). Honest
    // face: loud console.error (post-#1138 this is a corrupt/runtime-typeless
    // data hole on a lane whose rows author types) + pre-spend refusal (the
    // B2-9(a) refusal family). The 5e halving leg is type-blind and proceeds —
    // its claims drop the type word (honest absence, damageTypeWord).
    if (is2024 && !damageType) {
        console.error('[superiorHunterDefense] 2024 resistance grant refused — the last event carries no resolvable damage type (corrupt or runtime-typeless record):', lastAttack);
        return refusalPopup({
            featureName,
            refusalText: `${featureName} grants Resistance to the type of damage taken — the last event carried no damage type, so there is no type to resist. Your Reaction is not spent.`,
            reason: 'no_damage_type',
            playerName,
            campaignName,
            auto,
        });
    }

    // CLA-371: Serialize the latch — stamp at the TRIGGER, before any spend
    // (heal/buff/expiration/logs). setRuntimeValue commits to the local store
    // synchronously, so a second same-round click now reads the stamped round at
    // the latch check above and refuses instead of double-spending (the old
    // late stamp at the bottom of the handler lost the write→read race —
    // CLA-342/CLA-353 "stamp at trigger" recipe). W11(a): canonical
    // markOncePerTurn writer ({ round, activeCreature }).
    await markOncePerTurn(featureName, usedRoundKey, playerStats, campaignName);

    if (is2024) {
        await applyResistanceEffect({ playerName, featureName, damageType, campaignName });
        return buildResistancePopup(featureName, auto, appliedDamage, damageType);
    }

    const actualHeal = await applyHalveEffect({ cs, playerName, playerStats, featureName, appliedDamage, damageType, campaignName });
    return buildHalvePopup(featureName, auto, appliedDamage, damageType, actualHeal);
}
