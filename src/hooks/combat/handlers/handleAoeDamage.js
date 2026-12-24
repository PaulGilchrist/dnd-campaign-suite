import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { getAffectedCreatures, processAoeNpcs, sendAoePlayerSaves } from '../../../services/rules/combat/aoeService.js';
import { setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { getAllyList } from '../../useAllySelection.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { readAoeContext, hasSoulstitchProtection, clearSoulstitchStamp } from '../loggedDiceRollUtils.js';
import { resolveAppliedDamage } from './damageHandlerUtils.js';
import { handleOverchannelSelfDamage } from './handleOverchannelSelfDamage.js';

function reducedAllyResult(creatureName, applyResult, extra) {
    return {
        creatureName,
        // saveSuccess-unification ruling (Q14, 2026-12-19, #752 family): canonical
        // saveResult string — this lane rolls NO save (Careful Spell / Soulstitch
        // auto-pass semantics; the 'auto' roll leg renders downstream).
        saveResult: 'success',
        saveRoll: null,
        saveBonus: null,
        finalDamage: 0,
        newHp: applyResult?.newHp,
        damageReduced: true,
        ...extra,
    };
}

async function applyZeroDamageResults({ combatSummary, creatures, damageType, campaignName, characters, casterName, results, extra }) {
    for (const { creature } of creatures) {
        const applyResult = await applyDamageToTarget(combatSummary, creature.name, 0, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: casterName });
        results.push(reducedAllyResult(creature.name, applyResult, extra));
    }
}

async function processSaveNpcs({ combatSummary, affected, isCarefulAlly, adjustedTotal, damageType, saveDc, saveType, dcSuccess, campaignName, casterName, characters, npcResults, mapData, magicalAmbush }) {
    const nonCarefulAffected = affected.filter(a => !isCarefulAlly(a.creature.name));
    const carefulAffected = affected.filter(a => isCarefulAlly(a.creature.name));
    // fixpass#649: processAoeNpcs is async (awaits the engine per NPC) — awaited
    // here so the spread lands the resolved results, not a Promise.
    npcResults.push(...await processAoeNpcs({ combatSummary, affected: nonCarefulAffected, rawDamage: adjustedTotal, damageType, saveDc, saveType, dcSuccess, campaignName, attackerName: casterName, characters, mapData, magicalAmbush }));
    return carefulAffected.filter(a => a.creature.type === 'npc');
}

async function processNonSaveCreatures({ combatSummary, affected, isCarefulAlly, adjustedTotal, damageType, campaignName, characters, casterName, npcResults, carefulAllyResults }) {
    const nonCarefulAffected = affected.filter(a => !isCarefulAlly(a.creature.name));
    const carefulAffected = affected.filter(a => isCarefulAlly(a.creature.name));

    for (const { creature } of nonCarefulAffected) {
        const applyResult = await applyDamageToTarget(combatSummary, creature.name, adjustedTotal, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: casterName });
        // fixpass#671 (INTERCEPT-BLIND census site 2): the old raw gate
        // `applyResult.finalDamage > 0` read the DECOY `finalDamage: 0` the
        // interceptors stamp onto an INTERCEPTED row (applyDamage.js:852 — the
        // applied amount rides damageDealt on EVERY intercept row; Relentless
        // Rage carries NO finalDamage key), so the invisibility break
        // under-claimed whenever a zero-HP interceptor absorbed the hit. This
        // non-save lane applies to EVERY affected creature — the loop has NO
        // type filter and `affected` includes players (getAffectedCreatures
        // takes players + npcs), so every interceptor is reachable here.
        const appliedDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);
        if (appliedDamage > 0) {
            endInvisibilityOnHostileAction(casterName, campaignName);
        }
        npcResults.push({ creatureName: creature.name, finalDamage: applyResult?.finalDamage, newHp: applyResult?.newHp, damageReduced: applyResult?.damageReduced, saveResult: null });
    }

    await applyZeroDamageResults({ combatSummary, creatures: carefulAffected, damageType, campaignName, characters, casterName, results: carefulAllyResults, extra: { carefulSpell: true } });
}

function buildPendingSaveEntry({ pp, name, formula, modifier, rolls, context, adjustedTotal, saveDc, saveType, dcSuccess, damageType, casterName, campaignName, setPopupHtml }) {
    return {
        targetName: pp.targetName, rawDamage: adjustedTotal, saveDc, saveType, dcSuccess,
        damageType, attackerName: casterName,
        name, formula, modifier, rolls, campaignName, setPopupHtml, isAoe: true,
        isCantrip: context?.isCantrip || false,
        overchannelActive: context?.overchannelActive || false,
        overchannelUseCount: context?.overchannelUseCount || 0,
        overchannelSpellLevel: context?.overchannelSpellLevel || 1,
        playerStats: context?.playerStats,
    };
}

function buildAoeResultRow(r) {
    const soulstitchNote = r.soulstitchProtected ? ' <em>(Soulstitch)</em>' : '';
    const carefulNote = r.carefulSpell ? ' <em>(Careful Spell)</em>' : '';
    const saveInfo = r.saveResult === null ? '' : (r.saveResult === 'success'
        ? `<span class="aoe-save-success">SAVE ${r.saveRoll !== null ? r.saveRoll + '+' + r.saveBonus : 'auto'} PASS</span>`
        : `<span class="aoe-save-fail">SAVE ${r.saveRoll}+${r.saveBonus} FAIL</span>`);
    const reduced = r.damageReduced ? ' <em>(reduced)</em>' : '';
    return `<div class="aoe-result-row"><strong>${r.creatureName}</strong>: ${r.finalDamage} dmg${reduced} → ${r.newHp !== undefined ? `HP ${r.newHp}` : ''} ${saveInfo}${soulstitchNote}${carefulNote}</div>`;
}

function buildAoeSummaryHtml({ overlayLabel, name, formula, adjustedTotal, total, damageType, saveDc, saveType, allResults, playersNeedingSave }) {
    const resultRows = allResults.map(buildAoeResultRow).join('');
    const pendingList = playersNeedingSave.length
        ? `<div class="aoe-pending"><i class="fa-solid fa-spinner fa-spin"></i> Waiting for saves: ${playersNeedingSave.map(a => a.creature.name).join(', ')}</div>`
        : '';
    const displayTotal = adjustedTotal !== total ? `${total} (+${adjustedTotal - total} Elemental Adept)` : String(total);
    return `<div class="aoe-summary"><h3><i class="fa-solid fa-wand-magic-sparkles"></i> ${overlayLabel} — ${name}</h3><div class="aoe-damage-info">${formula}: <strong>${displayTotal}</strong> ${damageType || 'untyped'}${saveDc ? ` — ${saveType ? saveType.toUpperCase() : ''} save DC ${saveDc}` : ''}</div><div class="aoe-results">${resultRows || '<em>No creatures affected</em>'}</div>${pendingList}</div>`;
}

function buildAoeLastAttackData({ casterName, overlayLabel, saveType, saveDc, formula, name, damageType, adjustedTotal, context, affected }) {
    return {
        attackerName: casterName,
        targetName: overlayLabel,
        // fixpass#1214 (S188 — the AOE-cast face of the Counterspell producer-lane
        // stamping, #1211's follow-on 1 true-fix; the save-lane twin is
        // handleNpcSaveDamage buildSaveLastAttackEntry). The overlay-cast summary
        // row carried NO attackName and NO overchannelSpellLevel, so a Counterspell
        // press on an overlay cast refused level_corrupt on a level the producer
        // knew — the cast context (savePath buildSingleTargetSaveContext, the
        // overlay-armed dispatch) carries the slot level (metaCtx.slotLevel ||
        // spell.level) and the spell name. SRD 5.1: the resolver reads "the
        // spell's level" — the SLOT used for an upcast — so the slot level rides
        // ?? null (the #495/#613 honest-null law this row's saveDc stamp already
        // follows): an authored 0 (cantrip) rides, absence stays the honest null
        // that falls to the attackName lookup — never a fabricated 0 (#1211).
        attackName: name || null,
        overchannelSpellLevel: context?.overchannelSpellLevel ?? null,
        rollType: 'aoe-damage',
        saveType: saveType || null,
        // ?? not ||: an authored numeric saveDc: 0 must ride into the lastAttack
        // record — the aoe-damage log row stamps saveDc raw, and the lastAttack
        // consumers (MonsterCardHelpers / monsterSpellReflection /
        // reactionBonusHandler) read it with != null, so 0 stays distinguishable
        // from the honest null absence (#495; #613 honest-null contract).
        saveDc: saveDc ?? null,
        damageFormula: formula || null,
        damageName: name || null,
        damageType: damageType || null,
        rawDamage: adjustedTotal,
        primaryDamage: adjustedTotal,
        primaryDamageType: damageType || null,
        // fixpass#661 (attack-lane stamp law mirrored — the AOE-cast summary
        // face of #658's plural census): this stamp OVERWRITES lastAttack
        // AFTER applyDamageToTarget already stamped the PLURAL damageTypes per
        // affected creature (applyDamage.js stampLastAttack /
        // buildLastAttackUpdate), so the summary must carry the plural itself —
        // without it, strict readers (Thought Shield gate
        // reactionDamageHandler.js:1050, feature text "whenever a creature
        // deals psychic damage to you"; Energy Redirection :1251;
        // damageReductionHandler matchesTrigger) see NO type on the AOE hit
        // and refuse. Canonical shape: the array whose [0] IS the singular
        // stamp (same falsy leg as the `|| null` above); filter(Boolean)
        // drops a missing type to [] — honest, never [null].
        damageTypes: [damageType].filter(Boolean),
        actualDamage: adjustedTotal,
        damageApplied: adjustedTotal > 0,
        statusEffects: context?.statusEffects || null,
        affectedTargets: affected.map(a => a.creature.name),
        timestamp: Date.now(),
    };
}

async function resolveOverlayContext(context, campaignName) {
    const overlayId = context?.targetName?.startsWith('overlay-') ? context.targetName.slice('overlay-'.length) : null;
    return overlayId ? readAoeContext(campaignName, overlayId) : null;
}

// S287 (Decision 1ii loose end — the "paid Heighten silently lost" warning
// adjudication, owner ruling 2026-12-23): the CLA-219-folded metamagicHeighten
// flag can now be EXPLAINED by Magical Ambush. When the cast-seam ambush is
// ARMED the flag's source is the fold — an ambush-only cast spent nothing (the
// pre-S287 warning mis-claimed a paid heighten), and a hidden/invisible + paid
// cast is mechanically redundant (Magical Ambush already disadvantages EVERY
// creature in the area — the brief's adjudication: SUPPRESS). The warning fires
// ONLY when the flag is set WITHOUT an armed ambush — i.e. it can only be a
// paid Heightened Spell this lane cannot apply (no heighten target picker).
// Source-accurate: the paid resource was genuinely lost in that case alone.
function heightenWarnApplicable(context, magicalAmbush) {
    return !!context?.metamagicHeighten && magicalAmbush?.armed !== true;
}

function queuePlayerSavePrompts({ playersNeedingSave, saveDc, saveType, adjustedTotal, damageType, dcSuccess, campaignName, name, casterName, rolls, formula, modifier, context, pendingSaves, setPopupHtml, mapData, magicalAmbush }) {
    if (!playersNeedingSave.length || !saveDc || !saveType) return;
    const playerPrompts = sendAoePlayerSaves({ affected: playersNeedingSave, rawDamage: adjustedTotal, damageType, saveDc, saveType, dcSuccess, campaignName, spellName: name, attackerName: casterName, formula, mapData, magicalAmbush });
    for (const pp of playerPrompts) {
        pendingSaves[pp.promptId] = buildPendingSaveEntry({ pp, name, formula, modifier, rolls, context, adjustedTotal, saveDc, saveType, dcSuccess, damageType, casterName, campaignName, setPopupHtml });
    }
}

function buildAoeLogEntry({ characterName, name, formula, adjustedTotal, modifier, displayRolls, damageType, overlayLabel, affected, allResults, saveType, saveDc, dcSuccess, gwfBaseRolls, gwfDisplayRolls }) {
    return {
        type: 'aoe-damage',
        characterName,
        rollType: 'aoe-damage',
        name,
        formula, rolls: displayRolls, total: adjustedTotal, modifier, damageType,
        targetName: overlayLabel,
        affectedCount: affected.length,
        npcResults: allResults.map(r => r.creatureName),
        saveType, saveDc, dcSuccess,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: gwfDisplayRolls,
    };
}

export function createAoeDamageHandler(deps) {
    const { characterName, campaignName, characters, setPopupHtml, logEntry, pendingSaves } = deps;

    return async function handleAoeDamage({ name, formula, total, rolls, modifier, context, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls }) {
        // S287 (Decision 1ii additive stamp — owner ruling 2026-12-23): magicalAmbush
        // destructures from the SAME context the lane already reads — the
        // Magical Ambush cast-seam signal (execution/index.js chokepoint) rides
        // the metaCtx spread through buildSingleTargetSaveContext into this
        // lane. The shared metamagicHeighten flag stays byte-identical; THIS
        // signal is what the area-save lanes fold per creature — the
        // overlay-armed path no longer silently drops the rogue's own
        // subclass feature. Absent (undefined) for casters without the passive.
        const { saveDc, saveType, dcSuccess, damageType, attackerName, magicalAmbush } = context || {};
        const aoeCtx = await resolveOverlayContext(context, campaignName);
        const combatSummary = await loadCombatSummary(campaignName);
        if (!aoeCtx || !combatSummary) return;

        const { overlay, players, npcs } = aoeCtx;
        const affected = getAffectedCreatures(overlay, players, npcs, combatSummary);
        // Corona 60 ft gate (2026-11-04): the sync save lane measures bearer↔
        // victim distance from these tokens — hand the live map document down.
        const mapData = { players, placedItems: npcs };
        const casterName = attackerName || characterName;
        const isCarefulSpell = context?.metamagicCareful || false;
        const allyList = isCarefulSpell ? getAllyList(casterName) : null;
        // S270 — dead context.heightenTarget read removed (B7-A #30 family, the
        // AoE-dice lane): this lane's only production door is the overlay-armed
        // SP-097 cast (savePath.js buildSingleTargetSaveContext spreads metaCtx),
        // and the cast flow (buildMetamagicCtx) stamps metamagicHeighten (a
        // boolean), never a heightenTarget name. Heightened Spell for AoE rides
        // SaveAttackAoeModal's picker lane; Sleep rides sleepHandler's metaCtx.
        //
        // S277 census verdict (2026-12-23 — charge-and-drop PROVEN, warn face):
        // the cast flow CHARGES Heightened Spell at metamagic-confirm
        // (spendSorceryPoints + logMetamagicUse — useActionSpellMetamagic
        // .handleActionMetamagicConfirm / useMetamagicHandler.handleConfirm)
        // BEFORE the target is resolved, so a pre-charge refusal is unreachable
        // at this seam; the CLA-219-folded metamagicHeighten (paid Heightened
        // Spell OR Magical Ambush — execution/index.js chokepoint) then rides
        // buildSingleTargetSaveContext into THIS lane, which consumes NO heighten
        // (S270 deleted the dead heightenTarget read) — the paid resource was
        // silently lost. The Class A honest shape here is the WARN face: loud
        // console.error + player-visible popup copy (global .warning token,
        // index.css:279). The cast itself proceeds — the spell is valid, only
        // the heighten rider is refused; do NOT re-thread Heightened Spell into
        // this lane (no producer/picker exists — slowHandler B7-A #30 precedent).
        // S287 (owner ruling 2026-12-23, Decision 1ii loose end) ADJUDICATED the
        // gate: an ARMED Magical Ambush explains the flag (ambush-only spent
        // nothing; hidden/invisible + paid is mechanically redundant — Ambush
        // already disadvantages EVERY creature in the area), so the warning
        // fires only for a genuinely-lost paid Heighten — see the hoisted
        // heightenWarnApplicable above for the full rationale.
        const heightenInapplicable = heightenWarnApplicable(context, magicalAmbush);
        if (heightenInapplicable) {
            console.error(`[handleAoeDamage] overlay-armed cast "${name}" carries the heighten flag but this lane has NO heighten consumer — no picker to choose a heighten target (AoE Heightened lives in SaveAttackAoeModal's picker). A Heightened Spell paid at metamagic-confirm (spendSorceryPoints fires BEFORE the target is resolved) is silently lost here; S277 verdict — honest warn, the cast proceeds.`);
        }

        const isCarefulAlly = (creatureName) => {
            if (!allyList) return false;
            return allyList.includes(creatureName);
        };

        const npcResults = [];
        const carefulAllyResults = [];

        if (saveDc && saveType) {
            const carefulNpcs = await processSaveNpcs({ combatSummary, affected, isCarefulAlly, adjustedTotal, damageType, saveDc, saveType, dcSuccess, campaignName, casterName, characters, npcResults, mapData, magicalAmbush });
            await applyZeroDamageResults({ combatSummary, creatures: carefulNpcs, damageType, campaignName, characters, casterName, results: carefulAllyResults, extra: { carefulSpell: true } });
        } else {
            await processNonSaveCreatures({ combatSummary, affected, isCarefulAlly, adjustedTotal, damageType, campaignName, characters, casterName, npcResults, carefulAllyResults });
        }

        const playerAffected = affected.filter(a => a.creature.type === 'player');
        const playersNeedingSave = playerAffected.filter(a => !hasSoulstitchProtection(a.creature.name, casterName, campaignName) && !isCarefulAlly(a.creature.name));
        const soulstitchProtectedPlayers = playerAffected.filter(a => hasSoulstitchProtection(a.creature.name, casterName, campaignName) && !isCarefulAlly(a.creature.name));
        const carefulSpellPlayers = playerAffected.filter(a => isCarefulAlly(a.creature.name));

        await applyZeroDamageResults({ combatSummary, creatures: soulstitchProtectedPlayers, damageType, campaignName, characters, casterName, results: carefulAllyResults, extra: { soulstitchProtected: true } });
        await applyZeroDamageResults({ combatSummary, creatures: carefulSpellPlayers, damageType, campaignName, characters, casterName, results: carefulAllyResults, extra: { carefulSpell: true } });

        queuePlayerSavePrompts({ playersNeedingSave, saveDc, saveType, adjustedTotal, damageType, dcSuccess, campaignName, name, casterName, rolls, formula, modifier, context, pendingSaves, setPopupHtml, mapData, magicalAmbush });
        const overlayLabel = overlay.label || overlay.shape || 'AoE';
        const allResults = [...npcResults, ...carefulAllyResults];
        // S277 warn face, player-visible leg: the honest copy rides beside the
        // summary (global .warning token — no new CSS, no inline style).
        const heightenNote = heightenInapplicable
            ? '<div class="warning"><i class="fa-solid fa-triangle-exclamation"></i> Heightened Spell is not applied — an overlay-armed cast resolves against every creature in the area, and this lane has no heighten target picker.</div>'
            : '';
        const html = buildAoeSummaryHtml({ overlayLabel, name, formula, adjustedTotal, total, damageType, saveDc, saveType, allResults, playersNeedingSave });
        logEntry(buildAoeLogEntry({ characterName, name, formula, adjustedTotal, modifier, displayRolls, damageType, overlayLabel, affected, allResults, saveType, saveDc, dcSuccess, gwfBaseRolls, gwfDisplayRolls }));
        setPopupHtml(html + heightenNote);

        // Write lastAttack for AoE — coverspell needs this for rollback
        setRuntimeValue('campaign', 'lastAttack', buildAoeLastAttackData({ casterName, overlayLabel, saveType, saveDc, formula, name, damageType, adjustedTotal, context, affected }), campaignName);

        handleOverchannelSelfDamage(characterName, campaignName, context, logEntry, characters);

        // CLA-321: Soulstitch protection lasts only for the cast that wrote the stamp.
        clearSoulstitchStamp(casterName, campaignName);
    };
}
