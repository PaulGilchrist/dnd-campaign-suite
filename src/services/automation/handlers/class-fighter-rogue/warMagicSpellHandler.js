import { loadSpellData } from '../../../ui/dataLoader.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { rollD20, rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { resolveAppliedDamage } from '../../../../hooks/combat/handlers/damageHandlerUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { resolveSpellDamageAtLevel, isAutoHitSpell, deriveMagicMissileDarts, resolveHealExpression } from '../../../rules/core/spellDamageUtils.js';
import { applyDynamicHealAfterDamage, resolveDynamicHealToken } from '../../../rules/combat/dynamicHeal.js';
import { createSaveListener } from '../../common/savePrompt.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { DEBUG_FORCE_CRIT } from '../../../ui/utils.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const spellListKey = auto.spellList || 'wizard_spells';
    const maxLevel = auto.maxSpellLevel || 2;

    const allSpells = await loadSpellData(playerStats);
    if (!allSpells || !allSpells.length) {
        // W13=G12c promotion (G11-a list): press-path refusal was popup-only.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_spells_available', why: 'no Wizard spells available.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No Wizard spells available.',
            },
        };
    }

    // casting_time gate (both-edition War Magic / Improved War Magic law):
    // the feature replaces the Attack action, so only ACTION-casting spells
    // are offered — reaction (Shield: '1 reaction' 5e / 'Reaction' 2024)
    // and bonus-action rows are excluded; '1 action' (x248 5e),
    // 'Action' (x278 2024) and 'Action or Ritual' (x18 2024) pass
    // (isActionCastingTime token law). A row with no casting_time is
    // malformed data: excluded and logged loudly (no silent fallback).
    const eligibleSpells = allSpells.filter(s => {
        if (!(s.level > 0 && s.level <= maxLevel)) return false;
        if (!s.casting_time) {
            console.error(`[warMagicSpellHandler] Spell "${s.name}" has no casting_time — excluded from War Magic options (cannot verify it is cast with the Action the feature replaces).`);
            return false;
        }
        return isActionCastingTime(s.casting_time);
    });
    if (!eligibleSpells.length) {
        // W13=G12c promotion (G11-a list): press-path refusal was popup-only.
        // Popup wording derives from the same maxLevel as the refusal row's
        // reason string (bug-ledger: it used to hardcode '1-2' regardless of
        // the configured maxSpellLevel).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_eligible_spells', why: `no Wizard spells of level 1-${maxLevel} available.` });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No Wizard spells of level 1-${maxLevel} available.`,
            },
        };
    }

    const optionNames = eligibleSpells.map(s => s.name);
    const optionDetails = {};
    for (const s of eligibleSpells) {
        optionDetails[s.name] = {
            name: s.name,
            level: s.level,
            casting_time: s.casting_time,
            range: s.range || '',
            description: s.description || '',
            damage: s.damage || null,
        };
    }

    return {
        type: 'modal',
        modalName: 'warMagicSpell',
        payload: {
            action,
            playerStats,
            campaignName,
            options: optionNames,
            optionDetails,
            spellListKey,
            maxSpellLevel: maxLevel,
        },
    };
}

/**
 * casting_time predicate for the War Magic spell/cantrip chooser.
 * Token law (census of shipped catalogs, both editions): a casting time
 * qualifies when it is the Action — 'action', '1 action', 'Action',
 * 'Action or Ritual' (ritual variants still cast as an Action). 'bonus
 * action'/'Bonus Action' and any 'reaction' row never qualify: their only
 * 'action'-bearing token is the compound, which is not a standalone
 * Action. Data-driven; never a spell-name blocklist.
 */
export function isActionCastingTime(castingTime) {
    const tokens = String(castingTime).toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.includes('action')) return false;
    return tokens.filter(t => t !== 'action').every(t => t === '1' || t === 'or' || t === 'ritual');
}

// Spell slot expenditure mirrors spellPreparationService.prepareSpellCast
// (runtime `spell_slots_level_N` key, fallback to the slot table maximum).
function expendSpellSlot(playerName, spellLevel, playerStats, campaignName) {
    const slotKey = `spell_slots_level_${spellLevel}`;
    const stored = getRuntimeValue(playerName, slotKey, campaignName);
    const maxSlots = (playerStats.spellAbilities && playerStats.spellAbilities[slotKey]) || 0;
    const available = stored != null ? Number(stored) : maxSlots;
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric slot counter coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the
    // spend would write NaN−1 into the slot key. The default leg is provably
    // finite (|| 0), so non-finite can ONLY be a corrupt stored bucket. Refuse
    // loudly naming the defect with this leg's own refusal (false — the caller
    // renders its own no-slot path), ZERO writes. Finiteness, not typeof.
    if (!Number.isFinite(available)) {
        console.error('[warMagicSpell] Refusing slot spend — stored spell-slot counter is not a finite number:', playerName, slotKey)
        return false;
    }
    if (available <= 0) {
        return false;
    }
    setRuntimeValue(playerName, slotKey, available - 1, campaignName);
    return true;
}

function parseRangeFeet(range) {
    if (!range || /self/i.test(range)) return null;
    const match = String(range).match(/(\d+)/);
    return match ? Number(match[1]) : null;
}

// Magic Missile dart count derives from the spell's canonical disk
// damage_at_slot_level row via the shared deriveMagicMissileDarts (run-BK
// 2026-12-06 data-authority law — same leaf derivation the spellCastService
// executeMagicMissile hub uses; no hardcoded ladder lives here anymore).
function rollMagicMissileDamage(spell) {
    const { dartCount: darts, dartUnit } = deriveMagicMissileDarts(spell, spell.level);
    const rolls = [];
    let total = 0;
    for (let i = 0; i < darts; i++) {
        const dart = rollExpression(dartUnit);
        if (!dart) continue;
        rolls.push(dart.total);
        total += dart.total;
    }
    const formula = darts === 1 ? dartUnit : `${darts}× ${dartUnit}`;
    return { rolls, total, formula };
}

function resolveWeaponAttackStats(playerStats) {
    return {
        playerName: playerStats.name,
        attackBonus: playerStats.attacks?.[0]?.hitBonus ?? 0,
        damageFormula: playerStats.attacks?.[0]?.damage ?? '1d4+0',
        damageType: playerStats.attacks?.[0]?.damageType || 'Slashing',
    };
}

async function applyWeaponHitDamage({ playerName, targetName, damageFormula, damageType, isCrit, campaignName }) {
    const rollResult = isCrit ? rollExpressionDoubled(damageFormula) : rollExpression(damageFormula);
    const rawDamage = rollResult?.total || 0;
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    const applyResult = await applyDamageToTarget(getCombatSummary(campaignName), targetName, rawDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
    // fixpass#667 (INTERCEPT-BLIND face class — the #628/#646/#660 family law):
    // the old `applyResult?.finalDamage || 0` read the DECOY `finalDamage: 0`
    // the synchronous interceptors' spread stamps onto an INTERCEPTED row
    // (applyDamage.js:852 — the applied amount rides damageDealt on EVERY
    // intercept row; Relentless Rage's async row carries no finalDamage at
    // all), so the weapon leg claimed 0 dealt damage, skipped the invisibility
    // break, and stamped the damage row + popup with a fabricated zero — while
    // the HP leg had ALREADY applied the damage (the feature intercepted the
    // drop-to-0, not the application). Honest read: resolveAppliedDamage —
    // damageDealt on intercept, null on refusal (loud engine contract), the
    // applied number otherwise — the SAME read as this handler's spell leg
    // (resolveWarMagicSpellDamage, fixpass#660); the two legs of one War Magic
    // action make one contract about the same engine row.
    const finalDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);
    if (finalDamage > 0) {
        endInvisibilityOnHostileAction(playerName, campaignName);
    }
    return { rollResult, finalDamage };
}

function logWeaponDamageRoll(action, playerName, targetName, campaignName, { damageFormula, damageType, rollResult, finalDamage, isCrit }) {
    addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'damage',
        name: `${action.name} (weapon attack)`,
        formula: damageFormula,
        rolls: rollResult?.rolls || [],
        total: rollResult?.total || 0,
        modifier: rollResult?.modifier || 0,
        damageType,
        targetName,
        finalDamage,
        isCrit,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[warMagicSpellHandler:weapon-damage-log-error]', e); });
}

// Per-attack roll/damage mirrors bonusAttacksHandler.applyFlurryOfBlows.
async function rollWeaponAttack(action, playerStats, campaignName, targetName, targetAc) {
    const { playerName, attackBonus, damageFormula, damageType } = resolveWeaponAttackStats(playerStats);

    const d20Roll = rollD20();
    const totalAttack = d20Roll + attackBonus;
    const isCrit = DEBUG_FORCE_CRIT || d20Roll === 20;
    // fixpass⚠#310 (PP39 tri-state): a nullish targetAc makes the verdict null
    // (the damage gate below is null-exact). A natural 1 stays a definitive
    // MISS (rules auto-miss, AC-independent).
    const hit = d20Roll === 1 ? false : (targetAc != null ? totalAttack >= targetAc : null);

    let finalDamage = 0;
    let rollResult = null;
    if (hit) {
        ({ rollResult, finalDamage } = await applyWeaponHitDamage({ playerName, targetName, damageFormula, damageType, isCrit, campaignName }));
    }

    addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'attack',
        name: `${action.name} (weapon attack)`,
        rolls: [d20Roll],
        total: totalAttack,
        bonus: attackBonus,
        isNatural20: d20Roll === 20,
        isNatural1: d20Roll === 1,
        targetName,
        targetAc,
        damageType,
        hit,
        isCrit,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[warMagicSpellHandler:attack-roll-log-error]', e); });

    if (hit) {
        logWeaponDamageRoll(action, playerName, targetName, campaignName, { damageFormula, damageType, rollResult, finalDamage, isCrit });
    }

    return { d20Roll, totalAttack, hit, isCrit, finalDamage, damageType, ac: targetAc };
}

async function resolveSpellSaveDamage({ action, spell, selectedSpellName, playerName, playerStats, campaignName, targetName }) {
    const formula = resolveSpellDamageAtLevel(spell, spell.level);
    const { promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerName,
        saveType: spell.dc.dc_type,
        saveDc: playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 0),
        sourceName: `${action.name} — ${selectedSpellName}`,
    });
    let spellRolls = [];
    let spellDamage = 0;
    let spellFormula;
    try {
        const saveResult = await promise;
        const success = saveResult?.success ?? false;
        if (!success) {
            const result = rollExpression(formula);
            spellRolls = result?.rolls || [];
            spellDamage = result?.total || 0;
            if (spell.dc.dc_success === 'half') {
                spellDamage = Math.floor(spellDamage / 2);
            }
        }
        spellFormula = success ? `${formula} — save succeeded, no damage` : `${formula} — save failed`;
    } catch {
        spellFormula = `${formula} — save prompt dismissed`;
    }
    return { spellRolls, spellDamage, spellFormula };
}

// Resolve spell damage against the card target: shield-block, auto-hit,
// save-for-half, or spell-attack paths (in original guard order).
async function resolveWarMagicSpellDamage({ action, spell, selectedSpellName, playerName, playerStats, campaignName, cs, targetName }) {
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];

    const { spellRolls, spellDamage, spellFormula } = await resolveWarMagicDamageRoll(
        { action, spell, selectedSpellName, playerName, playerStats, campaignName, cs, targetName }
    );

    if (spellDamage <= 0) {
        // No damage applied — nothing to siphon: the dynamic heal never dispatches.
        return { spellDamage, spellFormula, spellRolls, healAmount: null };
    }

    const applyResult = await applyDamageToTarget(cs, targetName, spellDamage, [spell.damage?.damage_type || 'Force'], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
    // fixpass#660 (??-raw face — the #628/#646/#652 family law): the old
    // `applyResult?.finalDamage ?? spellDamage` claimed the RAW rolled total on
    // an engine REFUSAL (null applyResult) or an INTERCEPTED row (finalDamage
    // absent — damageDealt carries the applied amount), fabricating the damage
    // log row, the invisibility break, the popup 'Spell dealt N damage' claim —
    // and the 'half_damage' siphon heal below (floor(finalDamage/2)) would
    // heal on damage that was NEVER applied. Honest read: resolveAppliedDamage
    // — null on refusal (loud engine contract; the dynamic-heal dispatch
    // refuses a non-finite finalDamage loudly per its own no-fallback law,
    // mirroring handlePlainDamage's landed pass-through), damageDealt on
    // intercept, the applied number otherwise.
    const finalDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);
    if (finalDamage > 0) {
        endInvisibilityOnHostileAction(playerName, campaignName);
        addEntry(campaignName, {
            type: 'roll',
            characterName: playerName,
            rollType: 'damage',
            name: `${selectedSpellName} (${targetName})`,
            formula: spellFormula,
            rolls: spellRolls,
            total: finalDamage,
            damageType: spell.damage?.damage_type || 'Force',
            targetName,
            finalDamage,
            isAutoHit: isAutoHitSpell(spell),
            timestamp: Date.now(),
        }).catch((e) => { console.error('[warMagicSpellHandler:spell-damage-log-error]', e); });
    }

    // fixpass#300 (#22 warMagic trio — ruling A): AFTER the damage has applied,
    // a 'half_damage' row (Vampiric Touch) heals its caster floor(finalDamage/2)
    // through the canonical dynamic-heal capability. The capability is a no-op
    // on every non-'half_damage' token — Magic Missile and the other damage
    // lanes stay byte-identical (healAmount null, no heal sentence).
    const { healAmount } = applyDynamicHealAfterDamage({
        spellName: selectedSpellName,
        token: resolveDynamicHealToken(spell, spell.level),
        finalDamage,
        casterName: playerName,
        combatSummary: cs,
        campaignName,
    });

    return { spellDamage: finalDamage, spellFormula, spellRolls, healAmount };
}

// Fleet heal MOD law (massHealUtils.js getSpellCastingMod :10-:22 twin): the
// named casting-ability row wins, else the stamped spellAbilities.modifier.
function resolveWarMagicSpellcastingMod(playerStats, spell) {
    const spellCastingAbility = spell.spellCastingAbility || playerStats.spellAbilities?.spellCastingAbility;
    if (spellCastingAbility && playerStats.abilities) {
        const ability = playerStats.abilities.find(a => a.name === spellCastingAbility);
        if (ability) return ability.bonus;
    }
    return playerStats.spellAbilities?.modifier || 0;
}

// Heal resolution for heal_at_slot_level spells (handoff #5, run2#3335):
// the War Magic law on BOTH disks makes every level 1-2 action-casting
// Wizard spell eligible — classes.json:6351 "When you use your action to
// cast a spell, you can make one weapon attack…" / 2024/classes.json:5515
// "Replace two attacks with level 1 or 2 Wizard spells (casting time:
// action)" — the rider never required spell damage, so a heal spell paid
// through confirmWarMagicSpell must HEAL, not pay-then-skip. The slot pays
// at the spell's own level (no upcast selection exists in this lane), so the
// heal ladder reads at that level (spellDamageUtils resolveHealExpression:
// base key = cast level, MOD substituted). The roll rides the canonical
// applyHealingToTarget chokepoint (dead-target / no_healing seam + max-HP
// clamp + Infernal Wound close), then one hp_change row. An unresolvable
// expression on a heal row is an authored data hole — a CORRUPT face, not a
// game refusal (B3-1 owner ruling 2026-12-20): console-only per family law,
// detailed at the guard below.
async function resolveWarMagicSpellHealing({ spell, selectedSpellName, playerName, playerStats, campaignName, cs, targetName }) {
    const spellCastingMod = resolveWarMagicSpellcastingMod(playerStats, spell);
    const expression = resolveHealExpression(spell, spell.level, spellCastingMod);
    if (!expression) {
        // B3-1 corrupt face: the loud console.error names the defect (the
        // #810/PP143 guard idiom) and NOTHING player-facing rides it — the
        // retired 'war_magic_refused'/'unresolved_heal_expression' row
        // surfaced a developer/data issue to the player as a campaign-log
        // refusal (fixpass#394 follow-on 1). healAmount 0 keeps the post-cast
        // popup honest about the no-heal outcome: the cast EXECUTED (slot
        // paid, weapon fired), so the popup is the execution report, not a
        // refusal surface. The genuine game refusals on this lane (the six
        // confirm-time eligibility gates) keep their popup + census rows.
        console.error(`[warMagicSpellHandler] Spell "${selectedSpellName}" carries heal_at_slot_level but resolves no heal expression at level ${spell.level} — slot expended, no healing applied.`);
        return { healAmount: 0 };
    }

    const result = rollExpression(expression);
    const healResult = applyHealingToTarget(cs, targetName, result?.total || 0, campaignName);
    if (!healResult) {
        console.error(`[warMagicSpellHandler] applyHealingToTarget resolved no result for ${targetName} — ${selectedSpellName} heal not applied (no target row in the combat summary).`);
        return { healAmount: 0 };
    }
    const actualHeal = healResult.actualHeal ?? 0;
    addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: actualHeal,
        currentHp: healResult.newHp,
        maxHp: healResult.maxHp,
        isHealing: true,
        sourceName: playerName,
        note: selectedSpellName,
        formula: expression,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[warMagicSpellHandler:heal-log-error]', e); });
    return { healAmount: actualHeal };
}

async function resolveWarMagicDamageRoll({ action, spell, selectedSpellName, playerName, playerStats, campaignName, cs, targetName }) {
    const isShieldActive = (getRuntimeValue(targetName, 'activeBuffs', campaignName) || [])
        .some(b => b.effect === 'shield');

    // Shield blocks Magic Missile entirely (mirrors executeMagicMissile).
    if (isShieldActive && selectedSpellName.toLowerCase() === 'magic missile') {
        return { spellRolls: [], spellDamage: 0, spellFormula: 'Blocked by Shield' };
    }
    if (isAutoHitSpell(spell)) {
        return resolveAutoHitSpellDamage(spell, selectedSpellName);
    }
    if (spell.dc?.dc_type) {
        return resolveSpellSaveDamage({ action, spell, selectedSpellName, playerName, playerStats, campaignName, targetName });
    }
    // Spell attack roll against the target's AC.
    return resolveSpellAttackDamage(spell, playerName, playerStats, cs, targetName);
}

function resolveAutoHitSpellDamage(spell, selectedSpellName) {
    const missile = selectedSpellName.toLowerCase() === 'magic missile'
        ? rollMagicMissileDamage(spell)
        : null;
    if (missile) {
        return { spellRolls: missile.rolls, spellDamage: missile.total, spellFormula: missile.formula };
    }
    const spellFormula = resolveSpellDamageAtLevel(spell, spell.level);
    const result = rollExpression(spellFormula);
    return { spellRolls: result?.rolls || [], spellDamage: result?.total || 0, spellFormula };
}

function resolveSpellAttackDamage(spell, playerName, playerStats, cs, targetName) {
    const formula = resolveSpellDamageAtLevel(spell, spell.level);
    const toHit = playerStats.spellAbilities?.toHit ?? 0;
    const d20 = rollD20();
    // fixpass⚠#310 (PP39 tri-state + PP48 legal-0): the `|| 10` in the `>=`
    // verdict FABRICATED an AC of 10 — not a rules default for any creature —
    // and swallowed a legal ac: 0. Player rows carry no ac on the combat
    // summary (the character record is the player-AC source —
    // targetAcComputation.js); a nullish AC makes the verdict null (the damage
    // gate below is null-exact — no damage rolls on an unconfirmed hit), never
    // a fabricated one. A natural 1 stays a definitive MISS (rules auto-miss).
    const targetAc = cs?.creatures?.find(c => c.name === targetName)?.ac ?? null;
    const hit = d20 === 1 ? false : (targetAc != null ? (d20 + toHit) >= targetAc : null);

    let spellRolls = [];
    let spellDamage = 0;
    if (hit) {
        const result = rollExpression(formula);
        spellRolls = result?.rolls || [];
        spellDamage = result?.total || 0;
    }
    const spellFormula = hit ? `${formula} (spell attack hit)` : `${formula} (spell attack missed)`;
    return { spellRolls, spellDamage, spellFormula };
}

function buildWeaponLine(weapon) {
    // fixpass⚠#310 (PP75): the display shows exactly what the verdict used — a
    // null verdict (AC unknown) renders the repo's null faces ('N/A' + '—';
    // autoRerollHandler/shadowyDodgeHandler/gloriousDefenseHandler idiom),
    // never a fabricated AC or a MISS claim.
    const outcome = weapon.hit == null ? 'N/A' : weapon.hit ? (weapon.isCrit ? 'CRITICAL HIT' : 'Hit') : 'Miss';
    // fixpass#667: the damage part claims only what the engine RESOLVED — a
    // number claims it (a resolved 0 — immunity/resistance floor — stays the
    // honest claim), while the honest-null refusal (resolveAppliedDamage's
    // null contract) claims NOTHING instead of a fabricated zero.
    const damagePart = weapon.hit && weapon.finalDamage != null ? `, ${weapon.finalDamage} ${weapon.damageType} damage` : '';
    return `${outcome} — d20(${weapon.d20Roll}) + ${weapon.totalAttack - weapon.d20Roll} = ${weapon.totalAttack} vs AC ${weapon.ac != null ? weapon.ac : '—'}${damagePart}`;
}

function resolveWarMagicTargetName(cs, playerName) {
    if (!cs) return null;
    return getTargetFromAttacker(cs, playerName)?.name || null;
}

function buildWarMagicPopupDescription({ action, selectedSpellName, spell, targetName, spellDamage, spellDamageType, healAmount, weaponLine }) {
    // fixpass#300 (#22): a damage+heal row ('half_damage') reports BOTH halves
    // — the damage sentence and the heal sentence compose. Heal-only and
    // damage-only rows keep their exact previous single sentence (the parts
    // are mutually exclusive per row face).
    const spellParts = [];
    if (spellDamage > 0) {
        spellParts.push(` Spell dealt <b>${spellDamage}</b> ${spellDamageType} damage.`);
    } else if (spell.damage) {
        spellParts.push(' Spell dealt no damage.');
    }
    if (healAmount != null) {
        spellParts.push(healAmount > 0 ? ` Spell healed <b>${healAmount}</b> hit points.` : ' Spell healed no hit points.');
    }
    return `<b>${action.name}</b>: Cast <b>${selectedSpellName}</b> (level ${spell.level} spell slot expended) at <b>${targetName}</b>.` +
        spellParts.join('') +
        `<br/>Weapon attack: ${weaponLine}`;
}

function buildConfirmRefusalPopup(action, playerName, campaignName, reason, description) {
    // W13=G12c promotion (G11-a "warMagicSpellHandler confirm"): the six
    // confirm-time eligibility refusals were popup-only; log via the shared
    // helper (house rule), popup kept, every gate sits BEFORE the slot spend.
    logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason, why: description });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

// All pre-resolution law checks for confirmWarMagicSpell, in strict order:
// selection → spell exists → casting_time gate → armed target → range →
// slot expenditure. Returns { error, spell, cs, targetName } — on any failed
// gate, error carries the refusal popup (side-effect-free: nothing is spent
// or latched before every gate passes).
async function resolveWarMagicConfirmEligibility(action, playerStats, campaignName, selectedSpellName) {
    const playerName = playerStats.name;
    if (!selectedSpellName) {
        return { error: buildConfirmRefusalPopup(action, playerName, campaignName, 'no_spell_selected', 'No spell selected.') };
    }

    const allSpells = await loadSpellData(playerStats);
    const spell = (allSpells || []).find(s => s.name === selectedSpellName);
    if (!spell) {
        return { error: buildConfirmRefusalPopup(action, playerName, campaignName, 'spell_not_found', `Spell "${selectedSpellName}" not found.`) };
    }

    // casting_time law gate mirrors the chooser filter (defense-in-depth):
    // War Magic replaces the Attack action, so a non-action spell is an
    // illegal choice — refuse BEFORE spending a slot, the weapon attack, or
    // touching anything.
    if (!isActionCastingTime(spell.casting_time ?? '')) {
        return { error: buildConfirmRefusalPopup(action, playerName, campaignName, 'non_action_casting_time', `${selectedSpellName} casts as ${spell.casting_time || 'unknown casting time'} — ${action.name} replaces the Attack action, so only action-casting spells qualify.`) };
    }

    // Target: the creature set on the caster's initiative card.
    const cs = getCombatSummary(campaignName);
    const targetName = resolveWarMagicTargetName(cs, playerName);
    if (!targetName) {
        return { error: buildConfirmRefusalPopup(action, playerName, campaignName, 'no_armed_target', `${action.name} requires a target — set the Target dropdown on your initiative card first.`) };
    }

    const inRange = await isWithinRange(playerName, targetName, parseRangeFeet(spell.range));
    if (!inRange) {
        return { error: buildConfirmRefusalPopup(action, playerName, campaignName, 'out_of_range', `${targetName} is out of range for ${selectedSpellName} (${spell.range}).`) };
    }

    if (!expendSpellSlot(playerName, spell.level, playerStats, campaignName)) {
        return { error: buildConfirmRefusalPopup(action, playerName, campaignName, 'no_spell_slots', `No level ${spell.level} spell slots available to cast ${selectedSpellName}.`) };
    }

    return { spell, cs, targetName };
}

export async function confirmWarMagicSpell(action, playerStats, campaignName, selectedSpellName) {
    const playerName = playerStats.name;
    const eligibility = await resolveWarMagicConfirmEligibility(action, playerStats, campaignName, selectedSpellName);
    if (eligibility.error) return eligibility.error;
    const { spell, cs, targetName } = eligibility;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${action.name}: Expended a level ${spell.level} spell slot to cast "${selectedSpellName}" at ${targetName}.`,
    }).catch((e) => { console.error('[warMagicSpellHandler:slot-log-error]', e); });

    // Resolve the spell against the card target: damage lanes roll/save/
    // attack; a heal-only spell (heal_at_slot_level, NO damage row — every
    // level 1-2 action-casting Wizard spell is eligible per both disks' War
    // Magic law, so the rider never required spell damage) HEALS through the
    // canonical static chokepoint. A damage+heal row (Vampiric Touch —
    // 'half_damage') does BOTH (fixpass#300 #22 ruling A): the damage lane
    // runs and its post-damage seam dispatches the dynamic heal capability.
    // A damage-less utility spell (no damage, no heal row) resolves nothing —
    // slot paid, rider fires.
    const spellDamageType = spell.damage?.damage_type || 'Force';
    let spellDamage = 0;
    let healAmount = null;

    if (spell.damage) {
        const resolved = await resolveWarMagicSpellDamage({ action, spell, selectedSpellName, playerName, playerStats, campaignName, cs, targetName });
        spellDamage = resolved.spellDamage;
        healAmount = resolved.healAmount;
    } else if (spell.heal_at_slot_level) {
        const resolved = await resolveWarMagicSpellHealing({ spell, selectedSpellName, playerName, playerStats, campaignName, cs, targetName });
        healAmount = resolved.healAmount;
    }

    // Grant and roll one weapon attack against the same target.
    const targetCreature = cs?.creatures?.find(c => c.name === targetName);
    // fixpass⚠#310 (PP39/PP48): pass the row's AC through as-is — nullish stays
    // nullish (never a fabricated 10), a legal 0 stays 0. rollWeaponAttack's
    // verdict tri-states on it and buildWeaponLine renders the null faces.
    const weapon = await rollWeaponAttack(action, playerStats, campaignName, targetName, targetCreature?.ac ?? null);

    const weaponLine = buildWeaponLine(weapon);

    const popupDescription = buildWarMagicPopupDescription({ action, selectedSpellName, spell, targetName, spellDamage, spellDamageType, healAmount, weaponLine });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: 'war_magic_spell',
            description: popupDescription,
            automation: action.automation,
        },
    };
}
