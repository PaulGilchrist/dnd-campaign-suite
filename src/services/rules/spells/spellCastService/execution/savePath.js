import { rollExpression, rollExpressionMaximized } from '../../../../dice/diceRoller.js';
import { triggerSculptSpells } from '../../postCastRiderService.js';
import { rangeToFeet } from '../../../combat/rangeValidation.js';
import { getCombatContext } from '../../../combat/damageUtils.js';
import { computeEmpoweredEvocation } from './damageCalculation.js';
import { fetchSpellOverlays, overlayTargetId } from '../../../../maps/spellOverlayService.js';
import { endPsychicVeil } from '../../../features/psychicVeilService.js';

// CLA-037: lastAttack spellSchool for the Bewitching Magic manual gate.
function resolveStampSchool(spell, fullSpell) {
    return fullSpell?.school || spell.school || null;
}

async function handleSavePath(opts) {
    const { spell, fullSpell, metaCtx, playerStats, campaignName, mapName } = opts;

    // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
    // two-face chains at the AoE damage-row lookup (handleAoE) and the
    // single-target overchannelSpellLevel stamp (buildSingleTargetSaveContext)
    // fabricated `undefined` onto a corrupt cast row — the AoE lookup silently
    // fell through to the first damage row, and the stamp shipped undefined to
    // the save consumer. Validate-first (== null — a legal level 0 flows
    // through), loud console.error naming the defect + the corrupt row, honest
    // refusal (null — the #1494 guard-first seam contract shape below; the hub
    // consumes falsy as "lane shipped nothing"). ONE guard covers BOTH lanes:
    // handleAoE and handleSingleTargetSave are module-private and only
    // reachable through here. BEFORE triggerSculptSpells and every popup build:
    // zero writes.
    if (metaCtx?.slotLevel == null && spell?.level == null) {
        console.error(`[spellCast] savePath: refusing save dispatch — slot level is missing (metaCtx.slotLevel and spell.level); corrupt spell row "${spell?.name}". No popup, no write.`);
        return null;
    }

    // S317 — Psychic Veil's forced-save ender (2024 PHB Soulknife 13): "This
    // invisibility ends early immediately after you deal damage to a creature or
    // you force a creature to make a saving throw." handleSavePath IS the
    // save-dispatch seam: the hub only reaches it when the cast carries a dc
    // (execution/index.js:1486 main path + :1224 auto-miss, both gated
    // `spell.dc || fullSpell.dc`), so this ender is SAVE-gated, never
    // cast-gated — a non-save cast routes to handleNoSavePath and never lands
    // here (the save-gating proof). The ACT of forcing the throw ends the veil;
    // the save outcome is irrelevant (S316's rider-seam precedent,
    // attackRiderHandler.js:911). endPsychicVeil is keyed on the veil's OWN buff
    // row and is inert (zero writes/logs) for a caster who is not veiled.
    endPsychicVeil(playerStats.name, campaignName, 'target forced a creature to make a saving throw');

    // CLA-321: chooser applies the stamp before resolution; the selection list flags this
    // cast so single-target save consumers consume (clear) the stamp at cast resolution.
    let soulstitchSelection = [];
    try {
        const soulstitchResult = await triggerSculptSpells(fullSpell, metaCtx, playerStats, campaignName, mapName);
        if (Array.isArray(soulstitchResult)) {
            soulstitchSelection = soulstitchResult;
        }
    } catch (e) {
        console.error('[spellCast] Sculpt Spells trigger failed:', e);
    }

    // AoE spells without dedicated automation: show modal for creature selection
    const aoe = fullSpell.area_of_effect;
    const aoeShape = aoe?.shape || aoe?.type;
    const isAreaShape = aoeShape ? ['emanation','cone','line','sphere','cube','cylinder','square','circle','wall','cage','floor','area'].includes(String(aoeShape).toLowerCase()) : false;

    if (isAreaShape) {
        // #1494 guard-first seam contract (fix#107/#124 family) extended to the
        // AoE arm (adjudication 2026-12-27 #22) — the handleSingleTargetSave
        // twin guard further below: a cast reaching this lane with no dc it can
        // resolve is INVALID (not a save spell): loud console.error + decline
        // (null, the falsy shape the hub already consumes as "lane shipped
        // nothing — fall through to post-cast triggers"). Never a TypeError for
        // direct callers, never a fake fallback saveType. The predicate mirrors
        // the exact crash surface (see canResolveSaveDc): the bare spell.dc.
        // derefs in resolveAoeSaveType/normalizeDcSuccess never evaluate on a
        // pass. The hub gate `spell.dc || fullSpell.dc` (execution/index.js
        // main path + auto-miss twin) stays the first line — defense-in-depth,
        // not replacement. AoE-only; before handleAoE's getCombatContext and
        // every popup build: zero side effects.
        if (!canResolveSaveDc(spell, fullSpell)) {
            console.error('[spellCast] savePath: no save dc on spell or fullSpell — refusing save dispatch:', spell?.name);
            return null;
        }
        return await handleAoE({ ...opts, aoeShape });
    }

    return await handleSingleTargetSave({ ...opts, soulstitchSelection });
}

// Resolve the active spell overlay when the attacker is currently overlay-targeted.
async function resolveActiveOverlay(attackerTargetName, campaignName) {
    const overlayId = overlayTargetId(attackerTargetName);
    if (!overlayId) return null;
    const overlays = await fetchSpellOverlays(campaignName);
    return overlays.find(o => o.id === overlayId) || null;
}

// Slot-level damage expression with fallback to the highest level at or below the
// slot, then to the first defined level.
function resolveAoeDamageExpression(damageAtSlotLevel, slotLevel) {
    const damageExpression = damageAtSlotLevel[slotLevel];
    if (damageExpression) return damageExpression;
    if (Object.keys(damageAtSlotLevel).length > 0) {
        const levels = Object.keys(damageAtSlotLevel).map(Number).sort((a, b) => a - b);
        const highestBelow = levels.filter(l => l <= slotLevel).pop();
        if (highestBelow) {
            return damageAtSlotLevel[highestBelow];
        }
    }
    const firstKey = Object.keys(damageAtSlotLevel)[0];
    return damageAtSlotLevel[firstKey];
}

// CLA-279: Radiant Soul (Celestial Patron) — one target of the spell's damage roll gains CHA mod.
// Gate checked here at cast resolution; the SaveAttackAoeModal stamps the first selected eligible
// target via pendingRadiantSoulTarget and consumes the once-per-turn flag at damage application.
// Q13 signed fold (owner ruling 2026-12-19): the mod ships SIGNED — no "minimum of 0" clause in
// the book; the modal's stamp/fold gates are NONZERO (never `> 0`; SaveAttackAoeModal.jsx:637/
// :1826 twins) and a negative CHA rides the payload so the modal folds ' - N' onto the stamped
// target's roll. #798 residual producer floor REMOVED — the modal lane was already signed.
function resolveRadiantSoulChaMod(playerStats, effectiveDamageType, getRuntimeValue, campaignName) {
    const radiantSoulPassive = playerStats.automation?.passives?.find(p => p.type === 'radiant_soul');
    const radiantSoulTypes = (radiantSoulPassive?.damageTypes || []).map(dt => String(dt).toLowerCase());
    const radiantSoulFlagKey = `_radiantSoul_${playerStats.name.replace(/\s+/g, '_')}_oncePerTurn`;
    if (radiantSoulPassive?.hasAutomation
        && radiantSoulTypes.includes(String(effectiveDamageType || '').toLowerCase())
        && !getRuntimeValue(playerStats.name, radiantSoulFlagKey, campaignName)) {
        // Class A (no-fallback law) + family direct-row shape: the gate above confirms the
        // passive is armed, so a non-finite here can ONLY be a corrupt/missing Charisma row
        // (the legit absent-passive 0 is the fall-through return below). Validate-first:
        // non-finite → loud console.error + honest refusal (adder forfeited, payload ships 0
        // — the modal's NONZERO carrier gate stays byte-inert), zero writes. Rules-true
        // 0/negative CHA is finite and ships signed unchanged (Q13).
        const chaMod = Number(playerStats.abilities?.find(a => a.name === 'Charisma')?.bonus);
        if (!Number.isFinite(chaMod)) {
            console.error(`[spellCast] Radiant Soul CHA adder refused — Charisma modifier is missing or corrupt on player "${playerStats.name}"; adder forfeited, payload ships 0.`);
            return 0;
        }
        return chaMod;
    }
    return 0;
}

function resolveAoeSaveType(fullSpell, spell, fallback) {
    return fullSpell.dc?.dc_type || spell.dc.dc_type || fallback;
}

function normalizeDcSuccess(fullSpell, spell) {
    const success = fullSpell.dc?.dc_success ?? spell.dc.dc_success;
    return success === 0 ? 'none' : (success === 0.5 ? 'half' : success);
}

// #1494 guard predicate (fix#107/#124 family — adjudication 2026-12-27 #22):
// true when the cast carries a dc EITHER rung can resolve — spell.dc present,
// OR fullSpell.dc whose dc_type is truthy (the `||` chain short-circuits) AND
// dc_success is non-nullish (the `??` chain short-circuits). Mirrors the exact
// bare `spell.dc.` deref crash surface of the handleSingleTargetSave inline
// twin: resolveAoeSaveType/normalizeDcSuccess deref spell.dc only when
// fullSpell.dc cannot short-circuit them, so a pass guarantees BOTH rungs
// non-nullish and the derefs never evaluate. Consulted by the AoE dispatch
// guard in handleSavePath (the twin lane keeps its own inline copy).
function canResolveSaveDc(spell, fullSpell) {
    return !!spell?.dc || !!(fullSpell.dc?.dc_type && fullSpell.dc.dc_success != null);
}

function buildConditionOnlyAoePopup({ fullSpell, spell, metaCtx, playerStats, campaignName, aoeShape, rangeFeet,
    spellSaveDc, innateSorceryActive, automationEffects, activeOverlay, hasInvisible }) {
    const conditionNames = automationEffects.fail.map(e => e.condition || e.type).filter(Boolean);
    const includeCaster = fullSpell.name && fullSpell.name.toLowerCase() === 'grease';
    return {
        automationPopup: {
            type: 'modal',
            modalName: 'aoeCondition',
            payload: {
                action: { name: fullSpell.name, automation: fullSpell.automation },
                playerStats,
                campaignName,
                shape: aoeShape,
                range: rangeFeet,
                // SP-024: duration rides the payload so the modal can derive the
                // fail-grant expiry clock from spell data (round/instantaneous →
                // end-of-next-turn anchor; minute/hour/concentration → spell-duration lifecycle).
                duration: fullSpell.duration || spell.duration,
                saveType: resolveAoeSaveType(fullSpell, spell, 'CON'),
                saveDc: spellSaveDc + (innateSorceryActive ? 1 : 0),
                effects: automationEffects.fail,
                conditionLabel: conditionNames.join(', '),
                activeOverlay,
                metamagicCareful: metaCtx?.metamagicCareful || false,
                metamagicHeighten: !!(hasInvisible || metaCtx?.metamagicHeighten), // fix#358 (#1464): strict boolean — 'false || undefined' shipped undefined when the hub :825 pre-stamp is bypassed; !! mirrors that fold and this file's :169 coercion
                // S298 (owner ruling 2026-12-23 — Class C family-extension of
                // S296/S287): the Magical Ambush cast-seam signal (stamped
                // beside the byte-identical CLA-219 fold at the
                // execution/index.js chokepoint) rides metaCtx into the
                // condition-only picker payload — the modal folds it
                // per-creature beside the heighten source (resolveNpcTarget)
                // and onto the player prompt payload, mirroring the S296
                // saveAttackAoe threading exactly. HONEST ABSENCE: the key is
                // ABSENT when the caster carries no magical_ambush passive —
                // the same shape S287 stamps on metaCtx — so the modal fold
                // stays byte-inert for every other condition-only row.
                ...(metaCtx?.magicalAmbush ? { magicalAmbush: metaCtx.magicalAmbush } : {}),
                includeCaster,
            },
        },
    };
}

function buildSaveAttackAoePopup({ fullSpell, spell, metaCtx, playerStats, campaignName, aoeShape, rangeFeet,
    payloadDamage, effectiveDamageType, radiantSoulChaMod, empoweredEvocationIntMod, spellSaveDc, innateSorceryActive, activeOverlay,
    hasInvisible, overchannelActive, overchannelUseCount, slotLevel }) {
    return {
        automationPopup: {
            type: 'modal',
            modalName: 'saveAttackAoe',
            payload: {
                action: { name: fullSpell.name, automation: {}, spell: fullSpell },
                playerStats,
                campaignName,
                shape: aoeShape,
                range: rangeFeet,
                damage: payloadDamage,
                damageType: effectiveDamageType,
                radiantSoulChaMod,
                // CLA-120: RAW grants Empowered Evocation on ONE damage roll per spell —
                // the modal folds the INT adder onto the first selected target's roll only.
                empoweredEvocationIntMod,
                saveType: resolveAoeSaveType(fullSpell, spell, 'DEX'),
                saveDc: spellSaveDc + (innateSorceryActive ? 1 : 0),
                dcSuccess: normalizeDcSuccess(fullSpell, spell),
                activeOverlay,
                metamagicCareful: metaCtx?.metamagicCareful || false,
                metamagicHeighten: !!(hasInvisible || metaCtx?.metamagicHeighten), // fix#358 (#1464): strict boolean — 'false || undefined' shipped undefined when the hub :825 pre-stamp is bypassed; !! mirrors that fold and this file's :169 coercion
                // S296 (owner ruling 2026-12-23 — Class C family-extension of
                // S287): the Magical Ambush cast-seam signal (stamped beside
                // the byte-identical CLA-219 fold at the execution/index.js
                // chokepoint) rides metaCtx into the picker payload — the
                // modal folds it per-creature beside the heighten/corona/
                // rider/ability sources (computeNpcSave + promptDisadvantage),
                // mirroring the S287 aoeService overlay-armed fold exactly.
                // HONEST ABSENCE: the key is ABSENT when the caster carries no
                // magical_ambush passive — the same shape S287 stamps on
                // metaCtx — so the modal fold stays byte-inert for every other
                // picker row (monster cards, feature attacks, other casters).
                ...(metaCtx?.magicalAmbush ? { magicalAmbush: metaCtx.magicalAmbush } : {}),
                overchannelActive: !!overchannelActive,
                overchannelUseCount: overchannelUseCount || 0,
                overchannelSpellLevel: slotLevel,
            },
        },
    };
}

// CLA-120: INT mod when the fold would apply to this AoE spell (formula was
// raw — empEvocFormula differs from it); 0 when gated off or pre-baked. fix#1468(a) signed-fold law: the gate is `!== 0`, NEVER `> 0` — a negative-INT evoker's AoE payload ships the SIGNED scalar (damageCalculation.js:44-50 twin).
function resolveAoeEmpoweredEvocationMod(playerStats, fullSpell, damageExpression) {
    const { empEvocFormula, empEvocIntMod } = computeEmpoweredEvocation(playerStats, fullSpell, damageExpression || null);
    return (empEvocIntMod !== 0 && empEvocFormula && empEvocFormula !== (damageExpression || null)) ? empEvocIntMod : 0;
}

// CLA-120: the AoE picker rolls damage SEPARATELY per target, so the INT adder
// must NOT be baked into the shared payload formula (that folds it once per
// target). RAW: ONE damage roll per spell — ship the raw dice plus the gated
// int mod; the modal folds the adder onto the FIRST selected target's roll
// only (pendingRadiantSoulTarget per-cast stamp shape, CLA-279).
function resolveAoeDamageInfo(playerStats, fullSpell, spell, slotLevel, overchannelActive) {
    const damageAtSlotLevel = fullSpell.damage?.damage_at_slot_level || fullSpell.damage?.damage_at_character_level || spell.damage?.damage_at_slot_level || {};
    const damageExpression = resolveAoeDamageExpression(damageAtSlotLevel, slotLevel);
    // '0' guard is load-bearing; the retired `!== ''` operand was a dead-twin of
    // the !! coercion (fix#336S/#1492).
    const hasDamage = !!damageExpression && damageExpression !== '0';
    const empoweredEvocationIntMod = resolveAoeEmpoweredEvocationMod(playerStats, fullSpell, damageExpression);
    const damageFormula = damageExpression || '0';
    const payloadDamage = overchannelActive ? `${damageFormula} [Overchannel Maximize]` : damageFormula;
    return { damageExpression, hasDamage, payloadDamage, empoweredEvocationIntMod };
}

async function handleAoE({ spell, fullSpell, metaCtx, playerStats, campaignName, getRuntimeValue,
    innateSorceryActive, effectiveDamageType, spellSaveDc, aoeShape, hasInvisible,
    overchannelActive, overchannelUseCount }) {

    const cs = await getCombatContext(campaignName);
    const attackerTargetName = cs ? cs.creatures?.find(c => c.name === playerStats.name)?.targetName : null;
    const activeOverlay = await resolveActiveOverlay(attackerTargetName, campaignName);

    const rangeFeet = rangeToFeet(fullSpell.range || spell.range);
    const slotLevel = metaCtx?.slotLevel || spell.level;
    const { hasDamage, payloadDamage, empoweredEvocationIntMod } = resolveAoeDamageInfo(playerStats, fullSpell, spell, slotLevel, overchannelActive);

    // Condition-carrying automation entry: object form, or the half of a
    // multi-entry array that owns the fail-grant (Grease ships
    // [save_only, grease_area_save] on both rulesets — the area_save half
    // carries the recurring lane, this half the cast-time Prone grant).
    const automationEffects = (Array.isArray(fullSpell.automation) ? fullSpell.automation : [fullSpell.automation])
        .find(a => a && a.effects)?.effects;
    const isConditionOnlyAoe = !hasDamage && automationEffects?.fail?.length > 0;

    const radiantSoulChaMod = hasDamage ? resolveRadiantSoulChaMod(playerStats, effectiveDamageType, getRuntimeValue, campaignName) : 0;

    if (isConditionOnlyAoe) {
        return buildConditionOnlyAoePopup({ fullSpell, spell, metaCtx, playerStats, campaignName, aoeShape, rangeFeet,
            spellSaveDc, innateSorceryActive, automationEffects, activeOverlay, hasInvisible });
    }

    return buildSaveAttackAoePopup({ fullSpell, spell, metaCtx, playerStats, campaignName, aoeShape, rangeFeet,
        payloadDamage, effectiveDamageType, radiantSoulChaMod, empoweredEvocationIntMod, spellSaveDc, innateSorceryActive, activeOverlay,
        hasInvisible, overchannelActive, overchannelUseCount, slotLevel });
}

function hasStatusEffects(spell) {
    return spell.status_effects && spell.status_effects.length > 0;
}

function isViciousMockery(spell) {
    return spell.name && spell.name.toLowerCase() === 'vicious mockery';
}

function buildSingleTargetSaveContext(target, mapName, { playerStats, metaCtx, fullSpell, spell, effectiveDamageType,
    spellSaveDc, innateSorceryActive, hasInvisible, overchannelActive, overchannelUseCount, soulstitchSelection }) {
    const context = {
        targetName: target?.name,
        attackerName: playerStats.name,
        soulstitchCast: soulstitchSelection.length > 0,
        ...metaCtx,
        // CLA-037: spell-origin school stamp — threaded to the save consumer's
        // lastAttack stamp (handleNpcSaveDamage.storeSaveLastAttack) so the manual
        // Bewitching Magic row can gate on the last cast's school.
        spellSchool: resolveStampSchool(spell, fullSpell),
        damageType: effectiveDamageType,
        saveDc: spellSaveDc + (innateSorceryActive ? 1 : 0),
        saveType: fullSpell.dc?.dc_type || spell.dc.dc_type,
        dcSuccess: fullSpell.dc?.dc_success ?? spell.dc.dc_success,
        metamagicHeighten: !!(hasInvisible || metaCtx?.metamagicHeighten), // fix#358 (#1464): strict boolean — mirrors the hub :825 fold; same-bytes third site of the :112/:143 census
        isCantrip: spell.baseLevel === 0 || spell.level === 0,
        overchannelActive,
        overchannelUseCount,
        overchannelSpellLevel: metaCtx?.slotLevel || spell.level,
        playerStats,
    };
    if (hasStatusEffects(spell)) {
        context.statusEffects = spell.status_effects;
    }
    // CLA-377: Vicious Mockery disadvantage must be gated on the RESOLVED save outcome.
    // Stamp the cast in context; the save consumer (handleNpcSaveDamage / save-result
    // event handler) triggers the effect on a failed save only, mirroring the
    // statusEffects-on-fail pattern.
    if (isViciousMockery(spell)) {
        context.viciousMockerySpell = spell;
        context.viciousMockeryMapName = mapName;
    }
    return context;
}

async function handleSingleTargetSave({ spell, fullSpell, metaCtx, playerStats, mapName,
    getTargetInfo, innateSorceryActive, effectiveDamageType, spellSaveDc,
    overchannelFormula, overchannelActive, overchannelUseCount, rollDamage, formula, hasInvisible,
    soulstitchSelection = [] }) {

    // #1494 guard-first seam contract (fix#107/#124 family): this IS the
    // save-dispatch module — a cast reaching this lane with no dc it can
    // resolve is INVALID (not a save spell): loud console.error + decline
    // (null, the falsy shape hub :889 already consumes as "lane shipped
    // nothing — fall through to post-cast triggers"). Never a TypeError for
    // direct callers, never a fake 0-DC save prompt. The hub gate
    // `spell.dc || fullSpell.dc` (index.js:887, auto-miss twin :716) stays
    // the first line — defense-in-depth, not replacement. The guard mirrors
    // the exact crash surface of :222-:223: bare `spell.dc.` derefs run only
    // when fullSpell.dc cannot short-circuit them (`||` needs truthy dc_type,
    // `??` needs non-nullish dc_success).
    if (!spell?.dc && !(fullSpell.dc?.dc_type && fullSpell.dc.dc_success != null)) {
        console.error('[spellCast] savePath: no save dc on spell or fullSpell — refusing save dispatch:', spell?.name);
        return null;
    }

    const target = await getTargetInfo();
    const context = buildSingleTargetSaveContext(target, mapName, { playerStats, metaCtx, fullSpell, spell,
        effectiveDamageType, spellSaveDc, innateSorceryActive, hasInvisible, overchannelActive,
        overchannelUseCount, soulstitchSelection });

    const damageFormula = overchannelFormula || formula;
    const overchannelResult = overchannelActive
        ? rollExpressionMaximized(damageFormula)
        : rollExpression(damageFormula);

    if (overchannelResult) {
        rollDamage({ name: spell.name, formula: overchannelFormula || formula, total: overchannelResult.total, rolls: overchannelResult.rolls, modifier: overchannelResult.modifier, context: context });
    }
}

export { handleSavePath };
