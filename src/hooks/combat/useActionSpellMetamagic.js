import { useState, useCallback } from 'react'
import { assertCanAct } from '../../services/combat/assertCanAct.js'
import { chargeSlot } from '../../services/combat/chargeEconomy.js'
import { classifyBucket } from '../../services/combat/automation/classifyBucket.js'
import { getCurrentSorceryPoints, getMaxSorceryPoints, spendSorceryPoints, logMetamagicUse } from './useMetamagic.js'
import { isPsionicSpell, hasPsionicSorcery } from '../../services/rules/spells/metamagicRules.js'
import { prepareSpellCast, isFreeCastAuthorized } from '../../services/rules/spells/spellPreparationService.js'
import { executeSpellCast } from '../../services/rules/spells/spellCastService.js'
import { routeCastModal } from './useSpellCastExecutor.js'

const AREA_SHAPES = ['emanation', 'cone', 'line', 'sphere', 'cube', 'cylinder', 'square', 'circle', 'wall', 'cage', 'floor', 'area'];

function parseAoERangeFeet(range) {
    if (range === 'Self') return 0
    if (typeof range === 'number') return range
    return parseInt(String(range).replace(/[^0-9]/g, '')) || 0
}

function showSaveAttackAoeModal(attack, playerStats, campaignName, setModalState) {
    const aoeShape = attack.area_of_effect?.shape || attack.area_of_effect?.type
    if (!aoeShape || !AREA_SHAPES.includes(String(aoeShape).toLowerCase()) || !setModalState) return false
    setModalState({ saveAttackAoeModal: {
        action: { name: attack.name, automation: {}, spell: attack },
        playerStats,
        campaignName,
        shape: aoeShape,
        range: parseAoERangeFeet(attack.range || '15 feet'),
        damage: attack.damage || '0',
        damageType: attack.damageType || '',
        saveType: attack.saveType || 'DEX',
        saveDc: attack.saveDc || playerStats.spellAbilities?.saveDc,
        dcSuccess: attack.saveSuccess === 0 ? 'none' : (attack.saveSuccess === 0.5 ? 'half' : attack.saveSuccess),
    }})
    return true
}

// ONE `spell` chronicle row per commit (improve attack-spell-double-cast-row,
// 2026-12-03): the Metamagic chooser lanes and the no-spell chip lane below
// used to stamp their OWN actor `type:'spell'` row and then hand off to
// executeSpellCast → logGenericSpellCast, which writes the canonical cast row
// (execution/index.js:276-295) that every other spell lane lands as its single
// spell row — so one commit stacked two near-identical chronicle entries. The
// chooser row was zero-information on the Skip face (`metamagic: []`,
// `spCost: 0`) and fully double-disclosed on a paid face by `logMetamagicUse`'s
// dedicated `metamagic_use` row (same options + SP cost, plus remaining); the
// no-spell chip row was a strict subset of the canonical row's bytes. All
// duplicate producers are deleted here (no-legacy); each commit now lands
// exactly ONE `spell` row, byte-identical to the non-chooser lanes' canonical
// row, and paid Metamagic stays disclosed by the `metamagic_use` audit row.
function computeMetamagicPayment(result, pending) {
    const totalMetamagicCost = result?.totalCost || 0;
    // CLA-271: the Psionic Sorcery cost counts only when its checkbox was selected.
    const psionicCost = result?.psionicActive ? (pending.psionicCost || 0) : 0;
    const totalCost = totalMetamagicCost + psionicCost;
    const metamagicOptions = result?.options || [];
    if (psionicCost > 0 && !metamagicOptions.includes('Psionic Sorcery')) {
        metamagicOptions.push('Psionic Sorcery');
    }
    return { metamagicOptions, psionicCost, totalCost };
}

function buildMetamagicCtx(metamagicOptions, result, psionicCost) {
    const metaCtx = {};
    if (metamagicOptions.includes('Heightened Spell')) metaCtx.metamagicHeighten = true;
    if (metamagicOptions.includes('Careful Spell')) metaCtx.metamagicCareful = true;
    if (metamagicOptions.includes('Twinned Spell') && result.twinTarget) metaCtx.metamagicTwinTarget = result.twinTarget;
    if (metamagicOptions.includes('Distant Spell')) metaCtx.metamagicDistant = true;
    if (psionicCost > 0) metaCtx.psionicSpell = true;
    return metaCtx;
}

export function useActionSpellMetamagic({
    playerStats,
    campaignName,
    mapName,
    cannotAct,
    setPopupHtml,
    rollAttack,
    rollDamage,
    buildCtx,
    handleAttackClick,
    setModalState,
    characters,
}) {
    const [pendingActionMetamagic, setPendingActionMetamagic] = useState(null);
    const isBonusSorcerer = playerStats.class?.name === 'Sorcerer';

    const handleActionMetamagicConfirm = useCallback((result) => {
        const pending = pendingActionMetamagic;
        setPendingActionMetamagic(null);
        if (!pending) return;

        // CLA-271: the popup confirms Metamagic-options cost only; add the Psionic
        // Sorcery cost once, and only when its checkbox was actually selected.
        const { metamagicOptions, psionicCost, totalCost } = computeMetamagicPayment(result, pending);
        if (totalCost > 0) {
            spendSorceryPoints(playerStats.name, totalCost, campaignName, getMaxSorceryPoints(playerStats));
            logMetamagicUse(campaignName, playerStats.name, pending.spellName, metamagicOptions, totalCost);
        }

        // No chooser `spell` row here (one-row law, top of file): the commit's
        // canonical cast row lands via executeSpellCast → logGenericSpellCast,
        // and paid options/SP stay disclosed by the `metamagic_use` row above.
        pending.action(buildMetamagicCtx(metamagicOptions, result, psionicCost));
    }, [pendingActionMetamagic, playerStats, campaignName]);

    const handleActionMetamagicSkip = useCallback(() => {
        const pending = pendingActionMetamagic;
        setPendingActionMetamagic(null);
        if (!pending) return;

        // Skip writes NO cast row of its own (one-row law, top of file): the
        // commit's canonical `spell` row lands via executeSpellCast.
        pending.action({});
    }, [pendingActionMetamagic]);

    // CLA-389: modal-type cast results (Wild Magic Surge chooser etc.) were
    // silently discarded here — the claimed "useSpellCastExecutor pattern" never
    // covered this lane. Route them into sheet modal state via the SAME key map
    // the verified executor lane uses; post-cast triggers also return their
    // result at the TOP level of castResult (runPostCastTriggers passthrough),
    // so unwrap automationPopup and top-level modal/popup alike.
    const showCastPopup = (castResult) => {
        const popup = castResult?.automationPopup
            || ((castResult?.type === 'modal' || castResult?.type === 'popup' || castResult?.modalName) ? castResult : null)
        if (!popup) return
        if ((popup.type === 'modal' || popup.modalName) && setModalState) {
            routeCastModal(popup, setModalState)
        } else {
            setPopupHtml(popup.payload)
        }
    }

    const castNoSpellAttack = async (attack) => {
        // No actor `spell` row here (one-row law, top of file): the canonical
        // cast row lands via executeSpellCast → logGenericSpellCast.
        const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, attack.name, attack.spellLevel || 0, playerStats, campaignName)
        const metaCtx = {};
        const result = await prepareSpellCast({ name: attack.name, level: attack.spellLevel || 0, baseLevel: 0 }, metaCtx, {
            playerName: playerStats.name,
            playerStats,
            campaignName,
            isUpcast: false,
            freeCastAuthorized,
        });
        const castResult = await executeSpellCast({ name: attack.name, level: attack.spellLevel || 0, baseLevel: 0 }, result.metaCtx, {
            rollAttack,
            rollDamage,
            playerStats,
            getTargetInfo: async () => {
                const cs = await buildCtx(attack);
                return cs?.targetName ? { name: cs.targetName } : null;
            },
            campaignName,
            mapName,
            characters,
        });
        showCastPopup(castResult)
    }

    const castKnownSpell = async (attack, spell) => {
        const spellLevel = attack.spellLevel || spell.level || 0;
        const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, attack.name, spellLevel, playerStats, campaignName)
        const metaCtx = {};
        const result = await prepareSpellCast({ ...spell, name: attack.name, level: spellLevel }, metaCtx, {
            playerName: playerStats.name,
            playerStats,
            campaignName,
            isUpcast: false,
            freeCastAuthorized,
        });
        const castResult = await executeSpellCast({ ...spell, name: attack.name, level: spellLevel }, result.metaCtx, {
            rollAttack,
            rollDamage,
            playerStats,
            getTargetInfo: async () => {
                const cs = await buildCtx(attack);
                return cs?.targetName ? { name: cs.targetName } : null;
            },
            campaignName,
            mapName,
            characters,
        });
        showCastPopup(castResult)
    }

    const resolveSpellDamage = async (attack) => {
        if (showSaveAttackAoeModal(attack, playerStats, campaignName, setModalState)) return

        const spell = playerStats.spellAbilities?.spells?.find(s => s.name === attack.name)
        if (!isBonusSorcerer) {
            // L5-002: immediate cast path — charge the economy slot at resolve
            // (no-op while enforcement off; metamagic paths charge at confirm).
            chargeSlot({ creatureName: playerStats.name, bucket: classifyBucket(spell || attack), campaignName });
            if (!spell) await castNoSpellAttack(attack)
            else await castKnownSpell(attack, spell)
            return;
        }
        if (!spell) {
            handleAttackClick(attack);
            return;
        }

        const spellLevel = attack.spellLevel || spell.level || 0;
        const currentSP = getCurrentSorceryPoints(playerStats.name, getMaxSorceryPoints(playerStats));
        const isPsionic = isPsionicSpell(playerStats, attack.name);
        const hasPsionic = hasPsionicSorcery(playerStats);

        setPendingActionMetamagic({
            spellName: attack.name,
            spellLevel: spellLevel,
            castingTime: attack.castingTime || 'Action',
            _currentSP: currentSP,
            isPsionic: isPsionic && hasPsionic,
            psionicCost: isPsionic && hasPsionic ? spellLevel : 0,
            action: async (metaCtx) => {
                // L5-002: metamagic confirm is the resolution seam — charge now.
                chargeSlot({ creatureName: playerStats.name, bucket: classifyBucket(spell), campaignName });
                const castResult = await executeSpellCast({ ...spell, level: spellLevel }, metaCtx, {
                    rollAttack,
                    rollDamage,
                    playerStats,
                    getTargetInfo: async () => {
                        const cs = await buildCtx(attack);
                        return cs?.targetName ? { name: cs.targetName } : null;
                    },
                    campaignName,
                    mapName,
                    characters,
                });
                showCastPopup(castResult)
            },
        });
    };

    const castSpellAttackWithoutMetamagic = async (attack, spell) => {
        // fixpass#348: known-spell sizing mirrors this file's damage lanes
        // (castKnownSpell / resolveSpellDamage) — the row's chosen slot level,
        // else the spell's PRINTED level; cantrips print 0, so they still size
        // to the slotless level-0 cast. The CharActions hit-chip rows spread
        // the spellbook entry (`level`, never `spellLevel`), so the old
        // `attack.spellLevel || 0` cast EVERY leveled known spell at level 0:
        // prepareSpellCast's cantrip branch then skipped slot payment AND
        // concentration tracking, and the damage resolver read the spell's
        // slot-level ladder keyed by character level.
        const spellLevel = attack.spellLevel || spell.level || 0;
        const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, attack.name, spellLevel, playerStats, campaignName);
        const metaCtx = {};
        const result = await prepareSpellCast({ ...spell, name: attack.name, level: spellLevel }, metaCtx, {
            playerName: playerStats.name,
            playerStats,
            campaignName,
            isUpcast: false,
            freeCastAuthorized,
        });
        // CLA-230: thread ctx.forcedMode (conditionAttackMode advantage/disadvantage,
        // e.g. Moonlight Step next-attack advantage) into the spell attack roll —
        // previously only getTargetInfo().name survived, so spell attacks never saw it.
        // handleNoSavePath spreads metaCtx into the attack roll ctx.
        // 2026-11-03 attribution parity: the threaded reason (resolveCoronaAura/
        // resolveWolfAura etc.) rides the same fold so the popup's forced-mode chip
        // prints the aura itself instead of the generic conditions copy — undefined
        // reason keeps every legacy face byte-identical (`advantageReason || …`).
        const attackCtx = await buildCtx(attack);
        const castMetaCtx = attackCtx?.forcedMode && result.metaCtx?.forcedMode == null
            ? { ...result.metaCtx, forcedMode: attackCtx.forcedMode, advantageReason: attackCtx.advantageReason }
            : result.metaCtx;
        const castResult = await executeSpellCast({ ...spell, name: attack.name, level: spellLevel }, castMetaCtx, {
            rollAttack,
            rollDamage,
            playerStats,
            getTargetInfo: async () => {
                const cs = await buildCtx(attack);
                return cs?.targetName ? { name: cs.targetName } : null;
            },
            campaignName,
            mapName,
            characters,
        });
        showCastPopup(castResult)
    };

    const queueSpellAttackMetamagic = (attack, spell) => {
        const currentSP = getCurrentSorceryPoints(playerStats.name, getMaxSorceryPoints(playerStats));
        const isPsionic = isPsionicSpell(playerStats, spell.name);
        const hasPsionic = hasPsionicSorcery(playerStats);

        setPendingActionMetamagic({
            spellName: attack.name,
            spellLevel: spell.level || 0,
            castingTime: spell.casting_time || 'Action',
            _currentSP: currentSP,
            isPsionic: isPsionic && hasPsionic,
            psionicCost: isPsionic && hasPsionic ? (spell.level || 0) : 0,
            action: async (metaCtx) => {
                // CLA-230: thread ctx.forcedMode through the metamagic-resolved cast too
                // (metamagic never sets forcedMode itself — an existing metaCtx value wins,
                // mirroring handleNoSavePath's innate-sorcery `!metaCtx?.forcedMode` gate).
                // Attribution parity fold for advantageReason — see castSpellAttackWithoutMetamagic.
                const attackCtx = await buildCtx(attack);
                const castMetaCtx = attackCtx?.forcedMode && metaCtx?.forcedMode == null
                    ? { ...metaCtx, forcedMode: attackCtx.forcedMode, advantageReason: attackCtx.advantageReason }
                    : metaCtx;
                // L5-002: metamagic confirm is the resolution seam — charge now.
                chargeSlot({ creatureName: playerStats.name, bucket: classifyBucket(spell), campaignName });
                const castResult = await executeSpellCast({ ...spell, level: spell.level || 0 }, castMetaCtx, {
                    rollAttack,
                    rollDamage,
                    playerStats,
                    getTargetInfo: async () => {
                        const cs = await buildCtx(attack);
                        return cs?.targetName ? { name: cs.targetName } : null;
                    },
                    campaignName,
                    mapName,
                    characters,
                });
                showCastPopup(castResult)
            },
        });
    };

    const handleSpellAttackClick = async (attack) => {
        // L5-001: enforcement gate (no-op while enforcement off). Spell attack
        // rows charge the action slot unless they are bonus-action castings.
        if (!assertCanAct({
            campaignName,
            creatureName: playerStats.name,
            bucket: attack?.type === 'Bonus Action' ? 'bonusAction' : 'action',
            cannotAct,
            setPopupHtml,
            source: 'useActionSpellMetamagic',
        }).allowed) return;
        const spell = playerStats.spellAbilities?.spells?.find(s => s.name === attack.name);
        if (!spell) {
            handleAttackClick(attack);
            return;
        }
        if (!isBonusSorcerer) {
            // L5-002: immediate cast — charge the slot at resolve (no-op off).
            chargeSlot({ creatureName: playerStats.name, bucket: classifyBucket(spell), campaignName });
            await castSpellAttackWithoutMetamagic(attack, spell);
            return;
        }
        queueSpellAttackMetamagic(attack, spell);
    };


    return {
        pendingActionMetamagic,
        isBonusSorcerer,
        handleActionMetamagicConfirm,
        handleActionMetamagicSkip,
        handleActionSpellDamageClick: resolveSpellDamage,
        handleSpellAttackClick,
    };
}
