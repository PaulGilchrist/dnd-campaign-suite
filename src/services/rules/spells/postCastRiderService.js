import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { executeHandler } from '../../automation/index.js';
import { usesSpellSlot } from '../features/spellUtils.js';

let soulstitchResolve = null;

const ENCHANTMENT_SCHOOL = 'enchantment';
const ILLUSION_SCHOOL = 'illusion';

// CLA-037: casting_time casing normalization (spellSectionUtils actionCastingTimes
// precedent). 2024 spells.json spells the field 'Action'; 5e spells.json spells it
// '1 action' — the raw equality gate never passed for 2024 data. Bonus-action and
// reaction spellings stay excluded; a missing casting_time stays excluded.
const ACTION_CASTING_TIMES = ['1 action', 'action'];

function isActionCastingTime(spell) {
    const castingTime = String(spell.casting_time || '').trim().toLowerCase();
    return ACTION_CASTING_TIMES.includes(castingTime);
}

function isEnchantmentOrIllusion(spell) {
    const school = (spell.school || '').toLowerCase();
    return school === ENCHANTMENT_SCHOOL || school === ILLUSION_SCHOOL;
}

export function getPostCastRiderSaves(playerStats) {
    const rawPassives = playerStats.automation?.passives;
    if (rawPassives == null) {
        console.error('[postCastRiderService] Missing array:', rawPassives);
        throw new Error('Expected array, got ' + rawPassives);
    }
    const passives = rawPassives;
    return passives.filter(p => p.type === 'post_cast_rider' || (p.type === 'passive_rule' && p.riderSave));
}

// fix#356(c): disk-nested shape reaches the rider. 2024/classes.json Bard
// "Words of Creation" nests the spread INSIDE its automation:
// {type:'passive_rule', effect:'always_prepared_spells', spells:[
//  'Power Word Heal','Power Word Kill'], multi_target_spread:{
//  spellFilter:['Power Word Heal','Power Word Kill'], range:'10 ft'},
//  casting_time:'passive'} — the old flat type==='multi_target_spread'
// filter matched only the builder envelope for a FLAT disk automation
// (automationInfoBuilder/core-handlers.js:425-433, DELETED by fix#17), a
// dispatch key with ZERO disk producers (#1916 liveness audit,
// core-handlers-more.test.js :29-36: "Disk routes them via passive_rule...
// Words of Creation nests multi_target_spread inside a passive_rule"), so the
// rider was custom-data-only and never fired on disk-byte casts. The flat
// clause was retired 2026-11-29 with that builder's last producer gone —
// this selector is now the NESTED disk shape only. Traversal idiom reused
// from the sibling riderSave dig in this same file (:32
// `p.type === 'passive_rule' && p.riderSave`) and automationPassives.js:234
// (`p.type === 'passive_rule' && ... && p.alsoSelfHealing?.extraHealing-
// Expression`). Census of this file's other passives selectors: empowered_evocation
// and bewitching_magic are FLAT disk automation.type rows (2024/classes.json,
// 5e classes.json) — no same-class nesting-blindness remains here. The
// soulstitch flat selector was RETIRED by the B1-1 rename (2026-12-20): the
// 2024 Evoker row migrated onto the nested passive_rule
// sculpt_spells_allies_auto_save shape (getSculptSpellsFeatures below), the
// same shape family as this selector.
// RESIDUAL (builder owner, outside this row's home): the collector's
// passive_rule builder (automationInfoBuilder/conditional.js:94-110) copies
// riderSave/spells by whitelist and still DROPS the nested multi_target_spread
// key, so disk-built WoC characters need that one-key whitelist before this
// traversal sees the row in production; live gameplay stays covered by the
// CLA-392 native Power Word lane (useSpellMetamagicGates.js:391).
export function getMultiTargetSpreads(playerStats) {
    const rawPassives = playerStats.automation?.passives;
    if (rawPassives == null) {
        console.error('[postCastRiderService] Missing array:', rawPassives);
        throw new Error('Expected array, got ' + rawPassives);
    }
    const passives = rawPassives;
    return passives.filter(p => p.type === 'passive_rule' && p.multi_target_spread != null);
}

export function getMultiTargetSpreadForSpell(playerStats, spellName) {
    const spreads = getMultiTargetSpreads(playerStats);
    for (const spread of spreads) {
        // Retirement 2026-11-29: with the flat filter clause gone (fix#17
        // deleted its last builder producer), every matching row is a
        // passive_rule, so the envelope is always the nested
        // spread.multi_target_spread — the old flat-top-level identity arm of
        // fix#356(c) was dropped with it. Consumers read only .range off the
        // return (useSpellMetamagicGates.js:331/:72).
        const envelope = spread.multi_target_spread;
        const rawFilter = envelope.spellFilter;
        if (rawFilter == null) {
            console.error('[postCastRiderService] Missing array:', rawFilter);
            throw new Error('Expected array, got ' + rawFilter);
        }
        const filter = rawFilter;
        if (filter.includes(spellName)) {
            return envelope;
        }
    }
    return null;
}

export async function triggerPostCastRiderSaves(spell, metaCtx, playerStats, campaignName, mapName) {
    if (!isEnchantmentOrIllusion(spell)) {
        return null;
    }

    if (!usesSpellSlot(spell, metaCtx)) {
        return null;
    }

    const riderSaves = getPostCastRiderSaves(playerStats);
    if (riderSaves.length === 0) {
        return null;
    }

    const results = [];
    for (const rider of riderSaves) {
        const riderName = rider.riderSave ? rider.name : rider.name;
        const usesKey = `postCastRider_${riderName.replace(/\s+/g, '_')}`;
        const uses = getRuntimeValue(playerStats.name, usesKey, campaignName) ?? 1;

        if (uses <= 0) {
            continue;
        }
        let riderConfig;
        if (rider.riderSave) {
            riderConfig = {
                saveType: rider.riderSave.type,
                saveDc: 'ability',
                saveAbility: 'CHA',
                condition: rider.riderSave.condition,
                duration: rider.riderSave.duration,
                range: rider.riderSave.range,
                recharge: rider.riderSave.recharge,
            };
        } else {
            riderConfig = {
                saveType: rider.saveType,
                saveDc: rider.saveDc,
                saveAbility: rider.saveAbility,
                condition: rider.condition,
                duration: rider.duration,
                range: rider.range,
                spellSchools: rider.spellSchools,
                recharge: rider.recharge,
            };
        }

        const action = {
            name: riderName,
            automation: {
                type: 'post_cast_rider',
                ...riderConfig,
            },
        };

        try {
            const result = await executeHandler(action, playerStats, campaignName, mapName);
            if (result) {
                results.push(result);
            }
        } catch (e) {
            console.error(`[postCastRider] Failed to execute rider save for ${riderName}:`, e);
            throw e;
        }
    }

    return results.length > 0 ? results : null;
}

const EVOCATION_SCHOOL = 'evocation';

// Sculpt Spells (B1-1 rename 2026-12-20 — the 2024 row's misnomer key
// soulstitch_spells migrated onto the shared sculpt_spells_allies_auto_save
// effect, owner ruling). The selector reads the NESTED passive_rule disk shape
// (the same shape family as the multi_target_spread selector above — the
// dedicated buildSculptSpellsEnvelope builder copies the row's
// count_expression into the passive envelope, so the cast lane can hand the
// ONE canonical count shape to the handler verbatim).
export function getSculptSpellsFeatures(playerStats) {
    const rawPassives = playerStats.automation?.passives;
    if (rawPassives == null) {
        console.error('[postCastRiderService] Missing array:', rawPassives);
        throw new Error('Expected array, got ' + rawPassives);
    }
    const passives = rawPassives;
    return passives.filter(p => p.type === 'passive_rule' && p.effect === 'sculpt_spells_allies_auto_save');
}

// Charter Class A (B5-13 no-fallback law — #1080 slot-level family) + complexity
// extraction (#1002/#1063 precedent): the validate-first guard + the two-face
// resolution moved to module level so triggerSculptSpells' branch budget stays
// under the cap; the log string is byte-identical. The retired `|| 0` tail
// fabricated a cantrip level onto a corrupt cast row, and the count_expression's
// spell_level token then bound the sculpt count at 0. (== null — a legal level
// 0, i.e. a cantrip cast, flows through.) Refusal (throw — service convention;
// getSculptSpellsFeatures :179-182 twin; the caller handleSavePath catches and
// degrades loud). BEFORE executeHandler: zero writes.
function resolveSculptSpellsSlotLevel(spell, metaCtx) {
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error(`[postCastRiderService] triggerSculptSpells: refusing the Sculpt Spells trigger — slot level is missing (metaCtx.slotLevel and spell.level); corrupt spell row "${spell.name}". No handler, no write.`);
        throw new Error('slot level is required for Sculpt Spells');
    }
    return metaCtx?.slotLevel || spell.level;
}

export async function triggerSculptSpells(spell, metaCtx, playerStats, campaignName, mapName) {
    if (getSculptSpellsFeatures(playerStats).length === 0) {
        return null;
    }

    const school = (spell.school || '').toLowerCase();
    if (school !== EVOCATION_SCHOOL) {
        return null;
    }

    // Only applies to spells with saves
    if (!spell.dc) {
        return null;
    }

    const sculptFeatures = getSculptSpellsFeatures(playerStats);
    if (sculptFeatures.length === 0) {
        return null;
    }

    const feature = sculptFeatures[0];
    const spellSlotLevel = resolveSculptSpellsSlotLevel(spell, metaCtx);

    const action = {
        name: feature.name,
        // The row's own automation shape, verbatim: resolveHandler routes
        // passive_rule + the registered effect to handleSculptSpells, which
        // binds the count through the cast-context spell_level token (the
        // trigger's spellSlotLevel carries the cast level — cantrips stay 0,
        // NO ||1 coercion anywhere in the lane).
        automation: {
            type: 'passive_rule',
            effect: 'sculpt_spells_allies_auto_save',
            count_expression: feature.count_expression,
            casting_time: feature.casting_time,
        },
        spell,
        spellSlotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        if (result && result.type === 'modal') {
            const confirmationPromise = new Promise(resolve => {
                soulstitchResolve = resolve;
            });
            window.dispatchEvent(new CustomEvent('soulstitch-modal-show', { detail: result.payload }));
            // CLA-321: the modal applies the selection (single writer); cancel resolves [] (decline).
            const selectedNames = await confirmationPromise;
            return Array.isArray(selectedNames) ? selectedNames : [];
        }
        if (result) {
            return result;
        }
    } catch (e) {
        console.error(`[sculptSpells] Failed to execute ${feature.name}:`, e);
        throw e;
    }

    return null;
}

export function getEmpoweredEvocationFeatures(playerStats) {
    const rawPassives = playerStats.automation?.passives;
    if (rawPassives == null) {
        console.error('[postCastRiderService] Missing array:', rawPassives);
        throw new Error('Expected array, got ' + rawPassives);
    }
    const passives = rawPassives;
    return passives.filter(p => p.type === 'empowered_evocation');
}

export function getEmpoweredEvocationIntModifier(playerStats) {
    const intAbility = playerStats.abilities.find(a => a.name === 'Intelligence');
    // Class A (no-fallback law) + family direct-row shape: every production caller gates on
    // hasEmpoweredEvoc BEFORE this call (damageCalculation.js:71, attackPostProcessing.js:525,
    // spellCastHandler.js:436, useAttackDamageResolution.js:670), so a non-finite here can
    // ONLY be a corrupt/missing Intelligence row — never a never-earned passive. Validate-first:
    // non-finite → loud console.error + honest refusal (return 0: the EE bake gate `!== 0` and
    // savePath's carrier gate both skip the fold — adder forfeited, base formula rides,
    // fix#126 law), zero writes. Rules-true 0/negative INT is finite and ships signed
    // unchanged (fix#1468(a)).
    const intMod = Number(intAbility?.bonus);
    if (!Number.isFinite(intMod)) {
        console.error(`[postCastRiderService] getEmpoweredEvocationIntModifier: Intelligence modifier is missing or corrupt on player "${playerStats.name}"; EE adder forfeited.`);
        return 0;
    }
    return intMod;
}

export async function triggerSpellThief(_spell, _metaCtx, _playerStats, _campaignName, _mapName) {
    // CLA-325: self-misfire removed. Spell Thief reacts to ANOTHER creature's spell
    // cast targeting the thief, but this auto-trigger runs inside the CASTER's own
    // cast-execution context — firing here made the thief save against their own
    // spell save DC and steal/blocked their own spells. The feature is driven by the
    // manual Reactions row, which gates against the enemy-cast lastAttack stamp
    // (see spellThiefHandler.js).
    return null;
}

export function confirmSoulstitchSelection(selectedNames) {
    if (soulstitchResolve) {
        soulstitchResolve(selectedNames);
        soulstitchResolve = null;
    }
}

export function getBewitchingMagicFeatures(playerStats) {
    const rawPassives = playerStats.automation?.passives;
    if (rawPassives == null) {
        console.error('[postCastRiderService] Missing array:', rawPassives);
        throw new Error('Expected array, got ' + rawPassives);
    }
    const passives = rawPassives;
    return passives.filter(p => p.type === 'bewitching_magic');
}

export async function triggerBewitchingMagic(spell, metaCtx, playerStats, campaignName, mapName) {
    if (!isEnchantmentOrIllusion(spell)) {
        return null;
    }

    if (!usesSpellSlot(spell, metaCtx)) {
        return null;
    }

    if (!isActionCastingTime(spell)) {
        return null;
    }

    const bewitchingFeatures = getBewitchingMagicFeatures(playerStats);
    if (bewitchingFeatures.length === 0) {
        return null;
    }

    const results = [];
    for (const feature of bewitchingFeatures) {
        const result = await runBewitchingFeature(feature, spell, playerStats, campaignName, mapName);
        if (result) {
            results.push(result);
        }
    }

    return results.length > 0 ? results : null;
}

async function runBewitchingFeature(feature, spell, playerStats, campaignName, mapName) {
    const action = {
        name: feature.name,
        automation: {
            type: 'bewitching_magic',
            casting_time: 'passive',
        },
        school: spell.school,
        // CLA-037: auto-lane marker — the trigger runs inside the CASTER's own
        // cast resolution, so the school/slot/casting_time gates above are the
        // authoritative gate; the handler skips the lastAttack re-gate here.
        autoTrigger: true,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        if (result?.type === 'modal') {
            // CLA-037: the auto lane discards its return value, so bridge the
            // modal to the sheet via window event (soulstitch-modal-show precedent).
            window.dispatchEvent(new CustomEvent('bewitching-modal-show', { detail: result.payload }));
        }
        return result || null;
    } catch (e) {
        console.error(`[bewitchingMagic] Failed to execute ${feature.name}:`, e);
        throw e;
    }
}
