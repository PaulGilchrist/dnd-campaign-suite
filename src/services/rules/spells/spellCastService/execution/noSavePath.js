import { rollExpression } from '../../../../dice/diceRoller.js';
import { isInnateSorceryActive } from '../../../../combat/buffs/buffService.js';
import { isMagicMissile, executeMagicMissile } from './helpers.js';
import { resolveSpellDamageAtLevel, resolveDamageModToken } from '../../../core/spellDamageUtils.js';
import { activateSpiritualWeaponForce } from '../../../features/spiritualWeaponService.js';
import { resolveDynamicHealToken } from '../../../combat/dynamicHeal.js';
import { foldAttackRollFlags } from '../../../../../hooks/combat/useActionSpellMetamagic.js';

function innateSorceryRollContext(playerStats, metaCtx, campaignName) {
    if (!isInnateSorceryActive(playerStats.name, campaignName) || metaCtx?.forcedMode) return metaCtx;
    return { ...metaCtx, forcedMode: 'advantage' };
}

function resolveNoSaveFormulas(spell, metaCtx, playerStats, spellCastingMod) {
    // Ledger #7 Shape A (SESSION 34): the disk-resolved damage byte carries a
    // '+ MOD' token for the three adjudicated families (Flame Blade 2024,
    // Spiritual Weapon 2024+5e — BOOK: "plus your spellcasting ability
    // modifier"). Fold the caster's spellcasting modifier HERE — the roll-decision
    // seam — so the rolled byte AND the baked autoDamageFormula byte (and the
    // Spiritual Weapon force formula) all carry it. Heal-lane MOD idiom
    // (core resolveDamageModToken — the resolveHealModToken twin): a MOD-bearing
    // expression with a non-finite mod is the corrupt-data refusal (null — the
    // caller refuses loudly, no roll, no write); MOD-LESS expressions never read
    // the mod (byte-identical for every non-adjudicated row).
    // fix#303 (#1488): disk-dead spell.damage.formula arm DELETED — four-leg QED
    // census in noSavePath.test.js header.
    const diskFormula = metaCtx?.overchannelFormula || resolveSpellDamageAtLevel(spell, playerStats.level) || '';
    const overchannelFormula = resolveDamageModToken(diskFormula, spellCastingMod);
    if (overchannelFormula === null) return null;
    // The baked leg (metaCtx.finalFormula — the hub bakes the disk formula +
    // riders WITHOUT folding; this module is the SINGLE fold point) folds through
    // the SAME token resolver: a MOD-bearing baked byte resolves here, a
    // MOD-less byte (every non-adjudicated row) passes through untouched, and a
    // corrupt mod refuses like the roll leg. The falsy face keeps the legacy `||`
    // fallback (an empty baked byte falls back to the folded roll byte).
    const finalFormula = metaCtx?.finalFormula
        ? resolveDamageModToken(metaCtx.finalFormula, spellCastingMod)
        : overchannelFormula;
    if (finalFormula === null) return null;
    return {
        overchannelFormula,
        overchannelActive: metaCtx?.overchannelActive || false,
        overchannelUseCount: metaCtx?.overchannelUseCount || 0,
        finalFormula,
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

async function handleNoSavePath({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo, rollAttack, spellToHit, damageType, spellCastingMod }) {

    // fix#300 (#1456 magicMissile-roll-discard census): DOCUMENT — deliberate, NOT
    // a silent-zero live bug. executeMagicMissile owns the full dart pipeline and the
    // ORDER proves no damage is lost: per-target darts are rolled (rollTargetMissiles)
    // and APPLIED TO HP (applyMissileDamage → applyDamageToTarget, Shield-immunity
    // gate inside applyMissileDamage) BEFORE the rollDamage callback fires — the stub
    // swallows only the generic per-volley roll CARD, whose
    // numbers the spell already re-publishes in its own structured log entry
    // (logMagicMissileSpell: per-target rolls/rawDamage/finalDamage/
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

    // LANE GZ family extension / F4 (owner ruling 2026-12-21 — ORCHESTRATOR
    // ADJUDICATION LEDGER #4, DECIDED (a)): validate-first guard at the
    // rollAttack fabrication seam below. DISK LAW: every genuine spell-attack
    // row carries `attack_type` (census: #966/#1004 — every row reaching this
    // lane with damage && !dc && !attack_type is a zone/aura/ward/rider row
    // whose damage bytes are a trigger payload or an artifact, never a cast
    // burst; the roster lives in ./triggerSpellsGz.js, mid-flight census note
    // included). A row that reaches here via the damage arm WITHOUT
    // attack_type is NOT a spell attack — rollAttack(spell.name, spellToHit,
    // …) would FABRICATE a real d20 attack against the target and apply the
    // row's formula on hit (the bogus-instant-burst face LANE GZ fenced for
    // Guardian of Faith / Faithful Hound / Armor of Agathys). The fence legs
    // consume the adjudicated rows upstream (book-true: zone/aura spells deal
    // no cast-time burst); this guard is the class-level backstop — refuse
    // LOUDLY naming the spell and the missing field, BEFORE any write or
    // consume lane (the PP127 carrier fold, the spiritual-weapon activation,
    // the dice roll): zero writes, zero fabricated roll rows (Class A
    // no-fallback law — never a default, mirroring the savePath guard-first
    // seam contract #1494 and the honest DC-refusal faces).
    if (!spell.attack_type) {
        console.error(`[spellCast] noSavePath: "${spell.name}" reached the no-save attack lane with damage but no attack_type — refusing to fabricate a spell-attack roll (missing field: attack_type). The LANE GZ cast-burst fence consumes the adjudicated zone/aura/rider rows upstream; a row reaching this guard is an unfenced defect shape.`);
        return;
    }

    // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
    // three two-face chains below (the overchannelSpellLevel stamp, the
    // dynamic-heal token lookup and the Spiritual Weapon force slotLevel)
    // fabricated `undefined` onto a corrupt cast row. Validate-first (== null —
    // a legal level 0 flows through), loud console.error naming the defect +
    // the corrupt row, honest refusal (return — pipeline return point, the F4
    // seam shape above): BEFORE the PP127 carrier fold, the force activation
    // and the dice roll — zero writes, zero fabricated roll rows.
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error(`[spellCast] noSavePath: refusing the "${spell.name}" damage lane — slot level is missing (metaCtx.slotLevel and spell.level); corrupt spell row. No roll, no attack, no write.`);
        return;
    }

    const target = await getTargetInfo();
    // PP127 owner ruling 2026-12-19 [2] — HUB-SIDE FOLD at the roll decision
    // point (rank 87 PP127 / fixpass#820 trace / #868 carrier-helper reuse).
    // The four consumer cast seams (CharActions damage cell + spellbook modal,
    // CharBonusActions, CharReactions, CharSpells — the hit-chip lane keeps its
    // own #868 caller-side fold) deliver the LAZY carrier INLINE on metaCtx
    // (metaCtx.attackRollFlags = () => buildCtx output — the canonical carrier
    // shape). The carrier is LAZY by law: buildCtx is NOT pure (it consumes
    // endSanctuaryOnAttackRoll / consumeStunningStrikeAdvantage / WM-008
    // one-shot te), so the provider fires HERE — after the magic-missile gate
    // and the attack/damage guard — and never for casts that do not roll (#820
    // latch-theft edge stays dead: a Cure Wounds / Magic Missile / blocked cast
    // never calls the provider).
    // foldAttackRollFlags (#868's landed carrier helper) is REUSED, never
    // re-implemented: its forcedMode gate (an existing metaCtx value wins —
    // metamagic/innate-sorcery precedence) and the independent CLA-216 Lucky
    // triple ARE the canonical shape; the carrier key itself is transport,
    // stripped here so it never rides the roll ctx. A cast with NO carrier
    // folds nothing — the empty-metaCtx face stays byte-identical (falsifier,
    // T1 pins the exact key set). The executor leg stays fold-free (its
    // verbatim metaCtx pass-through, castAction.test.js:111, is the transport).
    const { attackRollFlags: rollFlagsProvider, ...castMetaCtx } = metaCtx ?? {};
    const foldedMetaCtx = foldAttackRollFlags(rollFlagsProvider ? await rollFlagsProvider() : null, castMetaCtx);
    const rollCtx = innateSorceryRollContext(playerStats, foldedMetaCtx, campaignName);
    const formulas = resolveNoSaveFormulas(spell, metaCtx, playerStats, spellCastingMod);
    // Ledger #7 Shape A corrupt-mod refusal (heal-lane applyRolledHeal :707-711
    // twin): a '+ MOD' damage byte with a non-finite spellCastingMod cannot be
    // resolved — refuse LOUDLY naming spell + the stored face, BEFORE the force
    // activation, the roll and the attack (zero writes, zero fabricated roll
    // rows; Class A no-fallback law — never a default, mirroring the F4 guard
    // seam above and the savePath guard-first contract #1494).
    if (formulas === null) {
        console.error(`[spellCast] noSavePath: refusing ${spell.name} damage roll — spellCastingMod is not a finite number (value=${String(spellCastingMod)}, type=${typeof spellCastingMod}); the disk row's 'MOD' token cannot be resolved. No roll, no attack, no write.`);
        return;
    }

    await activateSpiritualWeaponIfNeeded(spell, metaCtx, playerStats, campaignName, formulas.finalFormula);

    const damageRollResult = rollExpression(formulas.overchannelFormula);
    const attackCtx = buildNoSaveAttackContext({ spell, metaCtx, playerStats, target, damageType, rollCtx, formulas, damageRollResult });
    rollAttack(spell.name, spellToHit, attackCtx);
}

export { handleNoSavePath };
