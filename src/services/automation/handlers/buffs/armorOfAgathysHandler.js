import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from './tempHpService.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { addEntry } from '../../../ui/logService.js';

/**
 * LANE GZ (GX4=C owner ruling 2026-11-30) — Armor of Agathys engine lane.
 *
 * DISK AUTHORITY — the spell lives ONLY in 2024 spells.json (grep census
 * 2026-11-30: zero 'Agathys' rows in 5e public/data/spells.json; a 5e
 * caster can never learn it, so there is nothing to model there). Row quote:
 *   "Level 1 Abjuration (Warlock) Casting Time: Bonus Action Range: Self
 *    Components: V, S, M (a shard of blue glass) Duration: 1 hour Protective
 *    magical frost surrounds you. You gain 5 Temporary Hit Points. If a
 *    creature hits you with a melee attack roll before the spell ends, the
 *    creature takes 5 Cold damage. The spell ends early if you have no
 *    Temporary Hit Points. Using a Higher-Level Spell Slot. The Temporary Hit
 *    Points and the Cold damage both increase by 5 for each spell slot level
 *    above 1."
 *   damage.damage_type 'Cold', damage_at_slot_level {'1':'5','2':'10',…,'9':'45'}
 *   duration '1 hour', concentration FALSE (2024 removed concentration).
 *
 * LANE SHAPE: cast (trigger-chain leg handleArmorOfAgathys → executeHandler
 * {type:'armor_of_agathys'}, synthesized in code — no disk automation row
 * exists and public/** is off-limits) → self temp HP via the canonical
 * setTempHp (larger-replaces law = the RAW temp-HP rule) + activeBuffs row
 * carrying the per-slot Cold amount + one ladder clock. No concentration
 * machinery: the disk row is concentration-false, so the {600,'rest'} clock
 * (owner duration law: '1 hour' ⇒ 600 rounds ⇒ sweepClass 'rest') plus the
 * generic short-rest activeBuffs wipe / long-rest wipe are the enders; the
 * EARLY ender ("ends early if you have no Temporary Hit Points") and the
 * reactive Cold rider ("hits you with a melee attack roll") live in
 * armorOfAgathysOnDamageApplied, called from the verified hit-resolution seam
 * in rules/combat/applyDamage.js (applyDamageToTarget is passed in as a
 * parameter — applyDamage.js ↔ handler circular import avoided; the
 * applyRegenerateSpell parameter-passing precedent).
 */

const AGATHYS_BUFF_NAME = 'Armor of Agathys';
const AGATHYS_EFFECT = 'armor_of_agathys';
// W11=A canonical duration token for the badge formatter; disk prose
// '1 hour' keeps flowing verbatim into log copy.
const AGATHYS_DURATION_TOKEN = '1_hour';

// Disk-ladder read with the house highest-below fallback
// (spellCastService resolveHealExpression :469-475 twin): the flat scalar
// '5'/'10'/… authoring is known-value, never a guess.
function resolveAgathysAmount(spell) {
    const ladder = spell?.damage?.damage_at_slot_level;
    if (!ladder || typeof ladder !== 'object') return null;
    const slotLevel = spell.level || 1;
    const levels = Object.keys(ladder).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
    const atOrBelow = levels.filter(l => l <= slotLevel);
    const expression = ladder[String(slotLevel)] ?? ladder[slotLevel]
        ?? (atOrBelow.length ? ladder[atOrBelow[atOrBelow.length - 1]] : null);
    if (expression == null) return null;
    const amount = Number(expression);
    return Number.isFinite(amount) && amount > 0 ? amount : null;
}

// Class A #1078 (the #1062 duration sibling — the resolveGuardianDurationText
// twin, same lane shape): the validated duration face (null = corrupt/missing
// — the caller refuses loudly, never fabricates). The disk row (2024-only per
// the DISK AUTHORITY quote above) authors duration '1 hour', so a row without
// one is corrupt: the retired `spell.duration || '1 hour'` tail silently
// fabricated the duration into the {600,'rest'} ladder clock + log copy.
function resolveAgathysDurationText(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

function dropQueuedBuffExpiry(casterName, buffName, campaignName) {
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(Array.isArray(e?.effects) && e.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === buffName)));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, KEY, kept, campaignName);
    }
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};
    const amount = resolveAgathysAmount(spell);

    if (amount == null) {
        // MA-1215 data hole: the disk row must author the Cold ladder — the
        // temp HP mirrors it per the quoted Higher-Level text. S98/#1169
        // post-spend doctrine: handle() runs AFTER the sheet lanes pay the
        // slot (gateMetamagic → prepareSpellCast → runCast charge:true,
        // useSpellCastExecutor.js:61-68 → executeSpellCast early chain
        // execution/index.js:1203 → this handler), so the W13=A refusal row
        // (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44
        // is TRUE only BEFORE a spend) would be a FALSE claim here. Loud
        // console.error + honest popup carrying NO spend claim + ZERO writes
        // — the #1153/#1157/#1163 post-spend reference shape.
        // S64 note (fixpass#1175, F7): the message once carried a
        // `spell.level || 1` copy fallback — it FABRICATED "slot level 1"
        // whenever the level face was missing/corrupt. The honest face names
        // the raw value (absence named as such). Value faces (:52 resolver
        // `|| 1` / :148 buff-row slotLevel) are S103's inline-guard family —
        // untouched here (comments-only sweep + this one message expression).
        console.error(`[armorOfAgathysHandler] Disk damage ladder unresolvable for slot level ${spell.level ?? 'missing'} — no temp HP, no buff, no clock (MA-1215: never fabricate).`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${AGATHYS_BUFF_NAME} refused: the spell row's damage ladder could not be resolved — zero writes.`,
            },
        };
    }

    // Class A #1078 (the #1062 duration sibling — guardianOfFaithHandler's
    // inline duration guard, same lane): the `spell.duration || '1 hour'`
    // fabrication is DELETED. The disk row (2024-only) authors '1 hour', so
    // the face only ever fired on a corrupt/missing spell row — laundering a
    // fabricated duration into the {600,'rest'} ladder clock + log copy.
    // S98/#1169 post-spend doctrine: this guard sits AFTER the slot pay (see
    // the ladder guard above — same cast lane, same spend proof), so the
    // W13=A refusal row's "Nothing spent." tail would be a FALSE claim here.
    // Validate-first with the identical sibling shape: loud console.error +
    // honest popup carrying NO spend claim + ZERO state writes — no temp HP,
    // no buff row, no clock.
    const durationText = resolveAgathysDurationText(spell);
    if (!durationText) {
        console.error('[armorOfAgathysHandler] Spell row carries no duration — no temp HP, no buff, no clock (never fabricate):', spell);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${AGATHYS_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
            },
        };
    }

    const clock = clauseDurationClock(durationText);
    if (!clock) {
        console.error(`[armorOfAgathysHandler] Unparseable authored duration "${durationText}" — no ladder clock armed (rest sweeps/early temp-HP ender remain; MA-1215: never fabricate).`);
    }

    // Canonical temp-HP setter: larger replaces, never stacks (the RAW
    // temp-HP rule the disk text inherits).
    const standing = setTempHp(playerStats.name, amount, campaignName);

    const stored = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const buffRow = {
        name: AGATHYS_BUFF_NAME,
        effect: AGATHYS_EFFECT,
        coldDamage: amount,
        duration: AGATHYS_DURATION_TOKEN,
        slotLevel: spell.level || 1,
        sourceCharacter: playerStats.name,
    };
    const refreshed = buffs.some(b => b.name === AGATHYS_BUFF_NAME)
        ? buffs.map(b => b.name === AGATHYS_BUFF_NAME ? { ...b, ...buffRow } : b)
        : [...buffs, buffRow];
    await setRuntimeValue(playerStats.name, 'activeBuffs', refreshed, campaignName);

    dropQueuedBuffExpiry(playerStats.name, AGATHYS_BUFF_NAME, campaignName);
    if (clock) {
        addExpiration({
            attackerName: playerStats.name,
            targetName: playerStats.name,
            effects: [{ type: 'remove_active_buff', buffName: AGATHYS_BUFF_NAME }],
            campaignName,
            rounds: clock.rounds,
            ...(clock.until ? { until: clock.until } : {}),
        });
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: AGATHYS_BUFF_NAME,
        description: `${playerStats.name} casts ${AGATHYS_BUFF_NAME} (slot level ${buffRow.slotLevel}): ${standing} temporary hit points; creatures that hit ${playerStats.name} with a melee attack take ${amount} Cold damage; the spell ends early if no temp HP remains (${durationText}; a rest ends it earlier).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[armorOfAgathysHandler:cast-log-error]', e); });

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
    // digest #7; ruling 4.5 conversion — composite split): the grant rides
    // temp_hp with the family's canonical stamps; the ability_use row above
    // keeps the cast event (sibling row — no context lost).
    addEntry(campaignName, {
        type: 'temp_hp',
        targetName: playerStats.name,
        amount,
        sourceName: AGATHYS_BUFF_NAME,
        description: `${playerStats.name} gains ${amount} temporary hit points from ${AGATHYS_BUFF_NAME} (slot level ${buffRow.slotLevel}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[armorOfAgathysHandler:cast-log-error]', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${AGATHYS_BUFF_NAME}: ${standing} temporary hit points; melee hits against you take ${amount} Cold damage.`,
        },
    };
}

/**
 * applyDamage.js seam — runs once per damage application to a creature.
 * Two written-text legs, in RAW order (the hit that destroys the last temp
 * HP still triggers the Cold — the spell ends only AFTER the hit resolves):
 *   1. reactive Cold: buff holder is hit by a creature's MELEE attack
 *      ("If a creature hits you with a melee attack roll before the spell
 *      ends, the creature takes 5 Cold damage" — flat damage, no save, no
 *      action; gate mirrors the CLA-297 gateAdjacentDamageReaction attack
 *      identity law: same attacker/target identity as the campaign
 *      lastAttack, attack roll hit === true, weaponType not 'ranged').
 *   2. early ender: "The spell ends early if you have no Temporary Hit
 *      Points" — checked AFTER this instance's temp-HP absorption.
 * applyDamageToTarget is passed in by the seam to avoid an
 * applyDamage.js ↔ handler module cycle; recursion is self-limiting because
 * the inner frame's existingAttack (attacker→defender identity) can never
 * satisfy the inner holder's hit gate.
 */
// Rider leg branch: gate identity first (CLA-297 lastAttack-identity law),
// then the flat Cold application through the verified damage consumer.
async function maybeDealAgathysCold({ agathys, creature, attackerName, existingAttack, combatSummary, characters, applyDamage, campaignName }) {
    const isMeleeHit = existingAttack
        && existingAttack.attackerName === attackerName
        && existingAttack.targetName === creature.name
        && existingAttack.hit === true
        && existingAttack.weaponType !== 'ranged';
    const coldAmount = Number(agathys.coldDamage);
    if (!isMeleeHit || !attackerName || attackerName === creature.name || !Number.isFinite(coldAmount) || coldAmount <= 0) return;

    const attackerCreature = (combatSummary?.creatures || []).find(c => c.name === attackerName);
    if (!attackerCreature) {
        console.error(`[armorOfAgathysHandler] Attacker ${attackerName} absent from combat summary — Cold rider not applied (loud no-op, MA-1215).`);
        return;
    }
    const result = await applyDamage(combatSummary, attackerName, coldAmount, ['Cold'], {
        campaignName,
        characters: characters || [],
        ignoreResistance: false,
        attackerName: creature.name,
        trigger: AGATHYS_EFFECT,
    });
    if (!result) {
        console.error(`[armorOfAgathysHandler] Cold rider damage ${coldAmount} could not be applied to ${attackerName}.`);
        return;
    }
    addEntry(campaignName, {
        type: 'automation',
        automationType: `${AGATHYS_EFFECT}_cold_rider`,
        characterName: creature.name,
        targetName: attackerName,
        abilityName: AGATHYS_BUFF_NAME,
        description: `${attackerName} hit ${creature.name} with a melee attack and takes ${coldAmount} Cold damage from ${AGATHYS_BUFF_NAME}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[armorOfAgathysHandler:rider-log-error]', e); });
}

export async function armorOfAgathysOnDamageApplied({ creature, attackerName, existingAttack, combatSummary, characters, applyDamage, campaignName }) {
    if (!creature) return;
    const stored = getRuntimeValue(creature.name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const agathys = buffs.find(b => b.name === AGATHYS_BUFF_NAME && b.effect === AGATHYS_EFFECT);
    if (!agathys) return;

    // Leg 1 — reactive Cold on a melee hit against the holder.
    await maybeDealAgathysCold({ agathys, creature, attackerName, existingAttack, combatSummary, characters, applyDamage, campaignName });

    // Leg 2 — early ender once this instance's temp-HP absorption is done.
    const tempHpNow = Number(getRuntimeValue(creature.name, 'tempHp', campaignName) || 0);
    if (tempHpNow > 0) return;
    const remaining = buffs.filter(b => !(b.name === AGATHYS_BUFF_NAME && b.effect === AGATHYS_EFFECT));
    if (remaining.length !== buffs.length) {
        await setRuntimeValue(creature.name, 'activeBuffs', remaining, campaignName);
        addEntry(campaignName, {
            type: 'automation',
            automationType: `${AGATHYS_EFFECT}_ended`,
            characterName: creature.name,
            abilityName: AGATHYS_BUFF_NAME,
            description: `${AGATHYS_BUFF_NAME} on ${creature.name} ends early — no Temporary Hit Points remain.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[armorOfAgathysHandler:early-end-log-error]', e); });
    }
}
