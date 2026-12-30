import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { parseMagicItemName } from '../../../rules/core/attackWeaponUtils.js';

const USED_ROUND_KEY = 'interceptionUsedRound';

// #803 rollType gate (owner ruling 2026-12-19 :1119 BATCH 2): Interception is an
// ATTACK-ONLY lane — 5e fighting-styles.json "when a creature you can see attacks
// a target other than you" + 2024 "hits another creature … with an attack roll".
// A non-attack stamp (save, spell-save, check, …) or a missing rollType is refused
// — fail-closed, #689 canonical shape. Returns the refusal popup, or null when the
// record is a valid attack trigger. Extracted as a helper to hold handle() under
// the complexity ratchet (#295 law) — the gate itself is decision-neutral.
// W13=A (unlogged-refusal family, tail-B): terminal denial of the
// pushTo('reactions') press (PP32 trace: CharReactions.handleReactionClick
// → handleAutomationReaction → executeHandler → setPopupHtml) = Face-D;
// row before the unchanged popup via the fleet refusalLog canon (the
// file has NO refusal helper). Token 'no_recent_attack' REUSED (fleet —
// dreadAmbush:84 / psionicStrike:57 / hurlThroughHell:65 / reactionDamage:155
// twins; findLastAttack nulls attackerName when the record is absent, so the
// dominant shape is the missing-record one). why is the fleet byte-exact string.
function recordGateRefusal({ attackEvent, attackerName, featureName, playerName, campaignName, auto }) {
    if (attackerName && attackEvent?.rollType === 'attack') return null;
    logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack found.' });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName}: No recent attack found. Can only be used after an attack roll.`,
            automation: auto,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Feature';

    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    const defenderName = attackEvent?.targetName || null;
    const attackerName = attackResult.attackerName;

    const recordRefusal = recordGateRefusal({ attackEvent, attackerName, featureName, playerName, campaignName, auto });
    if (recordRefusal) return recordRefusal;

    const shieldOrWeaponResult = checkShieldOrWeapon(playerStats, auto, featureName);
    if (shieldOrWeaponResult) {
        // W13=A (tail-B): equipment-prerequisite refusal on the same press lane
        // (Face-D). Token 'no_shield_or_weapon_equipped' MINTED — no fleet
        // equipment-prerequisite token exists (the damageReductionHandler:154
        // shape twin — identical popup copy — does not log; grep-proven). Row
        // before the unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_shield_or_weapon_equipped', why: 'you must be holding a Shield or a Simple or Martial weapon to use this Reaction.' });
        return shieldOrWeaponResult;
    }

    const rangePopup = await checkInterceptionRange({ auto, playerName, attackerName, featureName, _mapName, campaignName });
    if (rangePopup) return rangePopup;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        // fixpass⚠#32 BEHAVIORAL SUSPECT (landed): this face used to return the
        // baseDescription SUCCESS copy ("You interpose yourself between …") over a
        // NULL combat summary while applying nothing — success-reported-but-no-op
        // (no effect upsert, no heal, no round-latch spend, no log row; the press
        // lane renders the payload straight to the player). Reachable with
        // attackerName present from the production reaction press: (1) Admin clear
        // wipes the server store but null-echoes ONLY combatSummary
        // (campaigns-admin.js:372) — the client mirror keeps lastAttack while the
        // fresh fetch here reads the wiped store; (2) any transport fault maps to
        // lenient null (damageUtils.js getCombatContext catch). Now an honest
        // refusal per the fleet canon: token 'no_combat_context' REUSED (fleet —
        // reactionDamageHandler:806 PP19 + the reactionDebuffHandler:854 tail-B
        // pure-!cs gate twin; why byte-identical). Row before the popup, nothing
        // spent (the path already applied nothing).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_combat_context', why: 'no combat context found.' });
        return makePopup(featureName, auto, `No combat context found. Cannot apply ${featureName}.`);
    }

    // Reaction consumption: one Reaction per round (spent until your next turn).
    const currentRound = combatSummary.round || 1;
    const usedMark = getRuntimeValue(playerName, USED_ROUND_KEY);
    const latchRefusal = roundLatchRefusal({ usedMark, attackEvent, currentRound, featureName, auto, playerName, campaignName });
    if (latchRefusal) return latchRefusal;

    if (defenderName === playerName) {
        // fixpass#20 self-exclusion twin (the reactionDebuffHandler
        // attacksVsAllyPreambleRefusal gate): Interception RAW fires only when
        // the hit creature is NOT the holder — 5e public/data/fighting-
        // styles.json:24 "attacks a target other than you"; 2024
        // rules-fightingStyles.js:94 "hits another creature". Placement per
        // the SESSION-9 fence: AFTER the isReactionSpent latch, BEFORE the
        // damage-reduction computation — the refusal precedes EVERY write
        // (zero heal, zero round-latch spend, zero log rows). #10 (owner
        // ruling 2026-12-20 — W-REACTION): the 2014 Protection-style
        // Disadvantage te grant this lane used to write here is REMOVED —
        // the VERIFIED 2024 and 2014 Interception texts are
        // damage-reduction-only; the Protection fighting style's own
        // book-backed grant lives in reactionDebuffHandler (type
        // 'reaction_debuff'), untouched.
        // Token 'self_is_target' REUSED (PP34 mint — the gate-code direction
        // matches exactly: defenderName === playerName, the TARGET direction
        // that mint note reserves it for; cross-direction reuse of
        // 'self_attack' stays forbidden). Why byte-identical to the precedent
        // — the same RAW semantics in both rulesets.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'self_is_target', why: 'you are the one attacked — it can only be used when a creature attacks a target other than you.' });
        return makePopup(featureName, auto, `${featureName} cannot be used when you are the one attacked. It can only be used when a creature attacks a target other than you.`);
    }

    // #10 (owner ruling 2026-12-20 — W-REACTION, option (a) REMOVE): the
    // campaign-scoped 'protection' targetEffects upsert + its rounds:1
    // remove_target_effect expiration are GONE — the VERIFIED 2024 and 2014
    // Interception texts are damage-reduction-only (the grant had no book
    // basis in either edition; the shared-lane ripple was ruled: the
    // Protection fighting style keeps ITS OWN grant in reactionDebuffHandler
    // 'reaction_debuff', which this removal leaves byte-intact). What remains
    // below is the damage-reduction lane, byte-intact.

    // Zero-damage damage gate (totalDamage census family — no_damage_dealt):
    // findLastAttack ALWAYS returns totalDamage as a number, and 0 is
    // engine-produced, not corrupt-only — (a) a zero-damage hit (an ally
    // attacked through immunity / the Heavy-Armor-Master clamp-to-0 / full ward
    // absorption: applyDamage stamps actualDamage 0 via
    // recordActualDamageInLastAttack with damageTypes stamped unconditionally);
    // (b) a MISS record (hit:false + rollType:'attack' — MA-0245: recordGateRefusal
    // never checks `hit`, and a miss stamp carries no damage fields → 0).
    // No gate above rejects falsy/≤0 totalDamage, and the fabricated 0 used to
    // roll the 1d10+PB reduction anyway, stamp the round latch, CHARGE the
    // reaction (resolved:true), and log "reduce damage by N … healed 0 HP".
    // Validate-first AFTER the self-exclusion gate, BEFORE every heal/write:
    // loud refusal + ZERO writes (no heal, no latch stamp, no ability_use row,
    // no charge). ONE gate subsumes both the miss path (damage fields absent →
    // 0) and the immunity path. Token 'no_damage_dealt' + the fleet why-string
    // REUSED byte-exact (dreadAmbushHandler:148 / psionicStrikeHandler:98 —
    // the direction-agnostic damage-zero blocker; giantAncestryUtils
    // attackerHitRefusal lineage).
    if (!(attackResult.totalDamage > 0)) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_damage_dealt', why: 'the last attack dealt no damage.' });
        return makePopup(featureName, auto, `${featureName} cannot be used — the last attack dealt no damage. There is no damage to reduce.`);
    }

    // The gate above proves totalDamage > 0 — the retired `|| 0` tail was dead
    // (Class-E: it fabricated a 0 only on the now-refused zero-damage record).
    const originalDamage = attackResult.totalDamage;

    const reduction = computeInterceptionReduction(auto, playerStats, originalDamage);
    if (!reduction) {
        // Class A — no-fallback law (B5-13): the corrupt-PB face refused by
        // resolveInterceptionDamageBonus (null below). Developer data-hole guard
        // — defect-naming popup, ZERO writes (no heal, no round-latch stamp, no
        // log row) and NO refusal-log row (W13-A/PP143: a corrupt character row
        // is NOT a feature-refusal row). The retired `proficiency || 0` tail
        // laundered a corrupt/missing PB into the reduction → the heal amount
        // and the log's "healed N HP" claim.
        return makePopup(featureName, auto, `${featureName} could not be used — your proficiency bonus is missing or invalid. Nothing was spent.`);
    }
    const { damageRoll, damageBonus, reductionAmount, reducedDamage, actualHeal } = reduction;

    if (actualHeal > 0 && defenderName) {
        applyHealingToTarget(combatSummary, defenderName, actualHeal, campaignName);
    }

    await stampInterceptionRound({ playerName, currentRound, combatSummary, attackerName, attackEvent, campaignName });

    const description = baseDescription(featureName, attackerName, defenderName) + attackDetails({ attackEvent, originalDamage, damageRoll, damageBonus, reductionAmount, reducedDamage, actualHeal });

    const result = {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — damage reduced + heal applied + latch stamped (committed use); charges the reaction
    };

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} (Reaction) to reduce damage by ${reductionAmount} on ${attackerName}'s attack against ${defenderName}. ${defenderName} healed ${actualHeal} HP.`,
        targetName: defenderName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[interception] Error:", e); });

    return result;
}

function computeInterceptionReduction(auto, playerStats, originalDamage) {
    const damageRoll = rollExpression(auto.damageExpression || '1d10');
    const damageBonus = resolveInterceptionDamageBonus(auto, playerStats);
    if (damageBonus === null) return null; // corrupt PB — the caller refuses, zero writes
    const reductionAmount = (damageRoll?.total || 0) + damageBonus;
    const reducedDamage = Math.max(0, originalDamage - reductionAmount);
    const actualHeal = Math.min(reductionAmount, originalDamage);
    return { damageRoll, damageBonus, reductionAmount, reducedDamage, actualHeal };
}

async function stampInterceptionRound({ playerName, currentRound, combatSummary, attackerName, attackEvent, campaignName }) {
    await setRuntimeValue(playerName, USED_ROUND_KEY, {
        round: currentRound,
        activeCreature: combatSummary.activeCreatureName || attackerName,
        lastAttackTimestamp: attackEvent?.timestamp || Date.now(),
    }, campaignName);
}

async function checkInterceptionRange({ auto, playerName, attackerName, featureName, _mapName, campaignName }) {
    const rangeFt = auto.range ? parseInt(auto.range.replace(/[^0-9]/g, '')) || 5 : 5;
    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerName) : null;
    if (!(positions?.attackerPos && positions?.targetPos)) return null;
    const inRange = await isWithinRange(playerName, attackerName, rangeFt);
    if (inRange) return null;
    // W13=A (unlogged-refusal family): terminal denial of the reaction-row
    // press (CharReactions.handleReactionClick → handleAutomationReaction →
    // executeHandler → setPopupHtml — nothing returned is discarded) = Face-D;
    // row before the unchanged popup. The file has NO refusal helper (its only
    // addEntry row is the success ability_use line — #10 removed the second
    // Disadvantage row with the grant), so the row routes
    // through the fleet refusalLog canon. Token 'out_of_range' REUSED (fleet
    // reaction-family range token — the bardic sibling lane bardicRangeRefusal
    // + reactionDamageHandler :176 twins).
    logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'out_of_range', why: `${attackerName} is out of range.` });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${attackerName} is out of range.`,
            automation: auto,
        },
    };
}

// #10 (owner ruling 2026-12-20 — W-REACTION, option (a) REMOVE): the
// upsertProtectionEffect function (the 2014 Protection-style Disadvantage te
// write + its campaign targetEffects bucket read) is DELETED — the VERIFIED
// 2024 and 2014 Interception texts are damage-reduction-only. The Protection
// fighting style's own book-backed grant lives in reactionDebuffHandler
// ('reaction_debuff' → handleAttacksVsAlly), untouched by this removal.

// Round-latch gate — fixpass#849 census F2 ROUND-LATCH FAMILY FIX WAVE BATCH B:
// the corrupt-latch NaN gate + the spent-latch refusal as ONE file-local gate
// (handle() sits AT the complexity ratchet, cap 15 — #295 law — so the gate
// lives here; semantics identical to the inline fleet shape, Batch A precedent:
// the corrupt face is the defect-naming popup with ZERO rows, the spent face
// keeps its byte-identical W13=A row + popup).
//
// Validate-first guard (the damageReductionHandler:165-182 #361 fail-open
// LATCH mirror): the latch is the superset { round, activeCreature,
// lastAttackTimestamp } record and isReactionSpent touches .round — a corrupt
// stored latch resolves to a non-finite round (a non-record face has no .round;
// a record's .round can be NaN/'abc'), and `usedMark.round === currentRound`
// FAILED OPEN — the damage-reduction + heal re-fired in the same round with
// the Reaction left unspent (a DECISION leak, not a NaN write — the stamp side
// writes a finite round). The null-leg 0 default is provably finite and the
// round never is 0, so the unset baseline stays byte-identical. FAIL CLOSED:
// loud console.error + this lane's makePopup face with defect-naming copy,
// ZERO writes (no te upsert, no expiration, no heal, no latch stamp), NO
// already_used_this_round row (developer guard — a corrupt store is NOT an
// already-used row). Finiteness, not typeof.
function roundLatchRefusal({ usedMark, attackEvent, currentRound, featureName, auto, playerName, campaignName }) {
    const latchRound = Number(usedMark == null ? 0 : usedMark.round);
    if (!Number.isFinite(latchRound)) {
        console.error('[interceptionHandler] Refusing ' + featureName + ' — stored round latch is not a finite number:', playerName, USED_ROUND_KEY);
        return makePopup(featureName, auto, `${featureName} could not be used — its stored round latch is invalid. Nothing was spent.`);
    }
    if (isReactionSpent(usedMark, attackEvent, currentRound)) {
        // W13=A (unlogged-refusal family, tail-B): round-latch denial on the
        // same press lane (Face-D; the latch is the reaction-economy spend
        // check — nothing written below runs). Token 'already_used_this_round'
        // REUSED (fleet PP19 — the reactionDamage:189 twin, why byte-identical;
        // parry mn013-pinned). Row before the unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'already_used_this_round', why: 'already used this round — your Reaction is spent until your next turn.' });
        return makePopup(featureName, auto, `${featureName} has already been used this round — your Reaction is spent until your next turn.`);
    }
    return null;
}

function isReactionSpent(usedMark, attackEvent, currentRound) {
    const sameTrigger = usedMark && usedMark.lastAttackTimestamp && attackEvent?.timestamp
        && usedMark.lastAttackTimestamp === attackEvent.timestamp;
    return sameTrigger || (usedMark && usedMark.round === currentRound);
}

function resolveInterceptionDamageBonus(auto, playerStats) {
    let damageBonus = auto.damageBonus || 0;
    if (damageBonus || !auto.damageBonusExpression) return damageBonus;
    if (auto.damageBonusExpression === 'proficiency_bonus') {
        // No-fallback law (B5-13 / charter Class A — the PB-tail family): the
        // retired `playerStats.proficiency || 0` tail LAUNDERED a corrupt/
        // missing PB into reductionAmount → actualHeal → applyHealingToTarget
        // (an HP write) + the log's "healed N HP" claim. The rules-true bonus
        // IS the PB (2024 Interception: "1d10 + your proficiency bonus"); PB
        // derives from level (+2..+6 — never 0 or absent), so a sheet missing
        // it is corrupt-only. There is NO rules-true fallback → FAIL CLOSED:
        // loud console.error + null; computeInterceptionReduction propagates
        // the null and handle() refuses BEFORE the heal, the round-latch stamp,
        // or any log row. ZERO writes, NO refusal-log row (a corrupt character
        // row is NOT a feature-refusal row — refusalLog W13-A/PP143).
        // attackRiderHandler resolveShieldBashSaveDc twin (Number-normalized
        // positive-integer PB).
        const prof = Number(playerStats.proficiency);
        if (!Number.isInteger(prof) || prof <= 0) {
            console.error('[interceptionHandler] Refusing Interception — proficiency bonus missing/corrupt (corrupt character row; never fabricate the damage bonus):', playerStats.name, playerStats.proficiency);
            return null;
        }
        return prof;
    }
    try {
        const num = Number(auto.damageBonusExpression);
        if (!isNaN(num)) {
            return num;
        }
    } catch (_e) {
        // Keep default 0
        console.warn('[interceptionHandler] Damage bonus expression invalid, keeping default 0:', _e);
    }
    return damageBonus;
}

function checkShieldOrWeapon(playerStats, auto, featureName) {
    const equipped = playerStats.inventory?.equipped || [];
    for (const itemName of equipped) {
        if (!itemName || typeof itemName !== 'string') continue;
        const { baseName } = parseMagicItemName(itemName);
        const item = playerStats.equipment?.find(e => e.name === baseName);
        if (item && item.armor_category === 'Shield') return null;
        if (item && item.equipment_category === 'Weapon') return null;
    }
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName}: You must be holding a Shield or a Simple or Martial weapon to use this Reaction.`,
            automation: auto,
        },
    };
}

function makePopup(featureName, automation, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation,
        },
    };
}

function baseDescription(featureName, attackerName, defenderName) {
    // #10 (owner ruling 2026-12-20 — W-REACTION): the 2014 Protection-style
    // "Disadvantage on attack rolls" clause is REMOVED with the te grant —
    // the VERIFIED 2024 and 2014 Interception texts are damage-reduction-
    // only; the reduction detail rides attackDetails below (byte-intact).
    return `<b>${featureName}</b><br/>You interpose yourself between ${attackerName} and ${defenderName}.`;
}

function attackDetails({ attackEvent, originalDamage, damageRoll, damageBonus, reductionAmount, reducedDamage, actualHeal }) {
    if (!attackEvent || originalDamage == null) return '';

    let description = `<br/><br/>Attack roll: d20(${attackEvent.d20}) + ${attackEvent.bonus || 0} = ${attackEvent.d20 + (attackEvent.bonus || 0)} vs AC ${attackEvent.targetAc != null ? attackEvent.targetAc : '—'} → <b>${attackEvent.hit ? 'HIT' : 'MISS'}</b><br/>`;
    description += `Original damage: ${originalDamage}<br/>`;
    description += `Interception damage reduction: 1d10(${damageRoll?.total || 0}) + ${damageBonus || 0} = <b>${reductionAmount || 0}</b><br/>`;
    description += `Reduced damage: <b>${reducedDamage || 0}</b><br/>`;
    if (actualHeal > 0) {
        description += `The target healed for ${actualHeal} HP.`;
    }
    return description;
}
