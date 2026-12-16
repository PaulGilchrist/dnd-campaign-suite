import { rollExpression } from '../../../../dice/diceRoller.js';
import { isInnateSorceryActive } from '../../../../combat/buffs/buffService.js';
import { isMagicMissile, executeMagicMissile } from './helpers.js';
import { resolveSpellDamageAtLevel } from '../../../core/spellDamageUtils.js';
import { activateSpiritualWeaponForce } from '../../../features/spiritualWeaponService.js';
import { resolveDynamicHealToken } from '../../../combat/dynamicHeal.js';

function innateSorceryRollContext(playerStats, metaCtx, campaignName) {
    if (!isInnateSorceryActive(playerStats.name, campaignName) || metaCtx?.forcedMode) return metaCtx;
    return { ...metaCtx, forcedMode: 'advantage' };
}

function resolveNoSaveFormulas(spell, metaCtx, playerStats) {
    const overchannelFormula = metaCtx?.overchannelFormula || resolveSpellDamageAtLevel(spell, playerStats.level) || ''; // fix#303 (#1488): disk-dead spell.damage.formula arm DELETED — four-leg QED census in noSavePath.test.js header
    return {
        overchannelFormula,
        overchannelActive: metaCtx?.overchannelActive || false,
        overchannelUseCount: metaCtx?.overchannelUseCount || 0,
        finalFormula: metaCtx?.finalFormula || overchannelFormula,
    };
}

function buildNoSaveAttackContext({ spell, metaCtx, playerStats, target, damageType, rollCtx, formulas, damageRollResult }) {
    const attackCtx = {
        attackName: spell.name,
        targetName: target?.name,
        attackerName: playerStats.name,
        damageType: damageType || spell.damage?.damage_type,
        autoDamageFormula: formulas.finalFormula,
        autoDamageName: spell.name,
        spellName: spell.name,
        autoDamageSchool: spell.school,
        overchannelActive: formulas.overchannelActive,
        overchannelUseCount: formulas.overchannelUseCount,
        overchannelSpellLevel: metaCtx?.slotLevel || spell.level,
        autoDamageRollResult: damageRollResult,
        // fixpass#300 (#22): the row's dynamic-heal token at the CAST slot
        // level rides the attack context to the post-damage chokepoint
        // (handlePlainDamage) — Vampiric Touch 'half_damage' heals the caster
        // floor(finalDamage/2) AFTER the damage lands. null = no heal ladder
        // (the byte-inert face for every non-heal row).
        dynamicHealToken: resolveDynamicHealToken(spell, metaCtx?.slotLevel || spell.level),
        ...rollCtx,
        isCantrip: spell.baseLevel === 0 || spell.level === 0,
        playerStats,
    };
    if (metaCtx?.metamagicHeighten) {
        attackCtx.metamagicHeighten = true;
    }
    return attackCtx;
}

// SP-112: create the Spiritual Weapon force entity (record + duration clock +
// log) BEFORE the immediate melee spell attack so the spectral force exists
// as a persisting entity with a registered expiration, available for the
// later-turn "Move 20 ft & Attack" Bonus Action row.
async function activateSpiritualWeaponIfNeeded(spell, metaCtx, playerStats, campaignName, finalFormula) {
    if (spell.index !== 'spiritual-weapon' && spell.name !== 'Spiritual Weapon') return;
    await activateSpiritualWeaponForce(spell, playerStats, campaignName, {
        slotLevel: metaCtx?.slotLevel || spell.level,
        formula: finalFormula,
    });
}

async function handleNoSavePath({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo, rollAttack, spellToHit, damageType }) {

    // fix#300 (#1456 magicMissile-roll-discard census): DOCUMENT — deliberate, NOT
    // a silent-zero live bug. executeMagicMissile owns the full dart pipeline and the
    // ORDER proves no damage is lost: per-target darts are rolled (:669
    // rollTargetMissiles) and APPLIED TO HP (:672 applyMissileDamage → :614
    // applyDamageToTarget, Shield-immunity gate :608-:612) BEFORE this callback fires
    // at :676 — the stub swallows only the generic per-volley roll CARD, whose
    // numbers the spell already re-publishes in its own structured log entry
    // (logMagicMissileSpell :625-:650: per-target rolls/rawDamage/finalDamage/
    // shieldImmune + totals). Suppressing the duplicate card is the documented intent
    // (zero-is-data law satisfied: the discard carries nothing unfinalized).
    // Roll-cards side of the face is owned module-direct by
    // helpers.sp075-magicMissile-upcast.test.js (REAL rollDamage); the hub no-op
    // swap itself is pinned by spellCastService.missile.test.js.
    if (isMagicMissile(spell)) {
        await executeMagicMissile(spell, metaCtx, { rollDamage: () => {}, playerStats, getTargetInfo, campaignName, mapName, characters });
        return null;
    }

    if (!(spell.attack_type || spell.damage)) return;

    const target = await getTargetInfo();
    const rollCtx = innateSorceryRollContext(playerStats, metaCtx, campaignName);
    const formulas = resolveNoSaveFormulas(spell, metaCtx, playerStats);

    await activateSpiritualWeaponIfNeeded(spell, metaCtx, playerStats, campaignName, formulas.finalFormula);

    const damageRollResult = rollExpression(formulas.overchannelFormula);
    const attackCtx = buildNoSaveAttackContext({ spell, metaCtx, playerStats, target, damageType, rollCtx, formulas, damageRollResult });
    rollAttack(spell.name, spellToHit, attackCtx);
}

export { handleNoSavePath };
