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

// CLA-230 + CLA-216 fold — the ONE carrier of the press-time attack ctx's
// roll-riding flags into the spell-attack cast metaCtx (both hit-chip cast
// lanes call it; the carrier shape is the fence). Two independent carriers:
//  - forcedMode (+ attribution reason, 2026-11-03): gated on the ctx carrying
//    a forcedMode AND the metaCtx not already carrying one — an existing
//    metaCtx value wins (metamagic/innate-sorcery precedence, mirroring
//    handleNoSavePath's innate-sorcery `!metaCtx?.forcedMode` gate). The
//    reason rides alongside so the popup's forced-mode chip prints the aura
//    itself instead of the generic conditions copy.
//  - Halfling Lucky (CLA-216): the autoReroll triple armed by
//    applyAttackFeatureContext (CharActions.attackFeatureContext.js) rides
//    ALONGSIDE, independent of the forcedMode gate — a Lucky press with no
//    aura/Moonlight Step carries no forcedMode and must still thread. The
//    fold only CARRIES the flag; the reroll itself is consumed at the single
//    roll seam (d20RollComputation.js resolveAttackRoll reads
//    context.autoReroll/autoRerollCondition) — no re-implementation, no latch
//    duplication. Gated on the armed flag (absent when Lucky is not armed), so
//    the no-flag face passes the metaCtx through byte-identical.
function foldAttackRollFlags(attackCtx, metaCtx) {
    const carrier = {};
    if (attackCtx?.forcedMode && metaCtx?.forcedMode == null) {
        carrier.forcedMode = attackCtx.forcedMode;
        carrier.advantageReason = attackCtx.advantageReason;
    }
    if (attackCtx?.autoReroll) {
        carrier.autoReroll = attackCtx.autoReroll;
        carrier.autoRerollCondition = attackCtx.autoRerollCondition;
        carrier.autoRerollBonus = attackCtx.autoRerollBonus;
    }
    return Object.keys(carrier).length > 0 ? { ...metaCtx, ...carrier } : metaCtx;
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
        //
        // BOOK'S CATEGORY LAW (S243 / fixpass#1275): a no-spellbook feature
        // attack is NOT a spell — it carries NO spell level. The retired
        // `attack.spellLevel || 0` tail (×3) was a B5-13 silent
        // value-fabricating fallback on a face production rows NEVER stamp
        // (zero producers — the #1218 census re-verified at current bytes: the
        // only stamper in the tree is the test fixture makeAttack; the
        // production attack-row builders spread the spellbook/feature row —
        // `level`, never `spellLevel`) and that the category law says can never
        // exist on a feature attack. It laundered the row's honest level-absence
        // into a fabricated cantrip level on EVERY production row reaching the
        // lane.
        //
        // Per-face category law (the laundered-level consumer census):
        //  - isFreeCastAuthorized — LEVEL-KEYED (every free-cast grant branch
        //    keys the spell level: mastery/Signature/arcanum/featureLevel/
        //    ritual-adept/pastBaseLevel). It REFUSES a non-spell — no free-cast
        //    grant can authorize a feature attack. Consultation retired; the
        //    honest `false` rides instead. (Its output was dead anyway —
        //    prepareSpellCast's cantrip branch returns before reading
        //    freeCastAuthorized.)
        //  - prepareSpellCast / executeSpellCast — the level-keyed spell
        //    machinery receives the lane's OWN no-spell-level shape:
        //    `level: 0` = the pipeline's no-slot/no-concentration branch — the
        //    mechanically correct shape for a feature attack (it pays no slot,
        //    concentrates on nothing) — NEVER a read of the row's level face.
        //  - logGenericSpellCast — the cast CHRONICLE (S248, #1275 follow-on;
        //    owner ruling: book-accuracy reaches the chronicle, not just the
        //    mechanics). A feature attack is NOT a spell, so the chronicle must
        //    not label it a level-0 CANTRIP. The lane's not-a-spell marker
        //    (`_isFeatureAttack` — the `_deferChooserSlotPayment`/
        //    `_shapechangeFormChange` lane-stamp idiom) rides the envelope so
        //    the chronicle stamps the landed feature-use shape (ability_use):
        //    no spellLevel, no cantrip label, no spell claim.
        const metaCtx = {};
        const result = await prepareSpellCast({ name: attack.name, level: 0, baseLevel: 0, _isFeatureAttack: true }, metaCtx, {
            playerName: playerStats.name,
            playerStats,
            campaignName,
            isUpcast: false,
            freeCastAuthorized: false,
        });
        const castResult = await executeSpellCast({ name: attack.name, level: 0, baseLevel: 0, _isFeatureAttack: true }, result.metaCtx, {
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
        // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
        // retired `|| 0` tail fabricated a CANTRIP cast off a corrupt row — the
        // fixpass#348 harm class documented at castSpellAttackWithoutMetamagic
        // (prepareSpellCast's cantrip branch then skips slot payment AND
        // concentration). Validate-first (== null — a legal level 0, i.e. a
        // cantrip, flows through), loud console.error naming the defect + the
        // corrupt row, honest refusal (return — cast-lane return point; BEFORE
        // prepareSpellCast/executeSpellCast: zero writes here. The caller's
        // resolve-time economy charge follows the established charge-at-resolve
        // pattern — no-op while enforcement off, L5-002).
        if (attack.spellLevel == null && spell.level == null) {
            console.error(`[useActionSpellMetamagic] castKnownSpell: refusing ${attack.name} — slot level is missing (attack.spellLevel and spell.level); corrupt spellbook entry. No payment, no cast, no write.`);
            return;
        }
        const spellLevel = attack.spellLevel || spell.level;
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

        // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
        // retired `|| 0` tail fabricated a level-0 sorcery metamagic queue off a
        // corrupt row (the fixpass#348 harm class). Validate-first (== null — a
        // legal level 0, i.e. a cantrip, flows through), loud console.error
        // naming the defect + the corrupt row, honest refusal (return — BEFORE
        // setPendingActionMetamagic: no pending, zero writes; the sorcerer
        // confirm action charges at confirm, which never arms).
        if (attack.spellLevel == null && spell.level == null) {
            console.error(`[useActionSpellMetamagic] resolveSpellDamage: refusing the sorcery metamagic queue for ${attack.name} — slot level is missing (attack.spellLevel and spell.level); corrupt spellbook entry. No pending, no write.`);
            return;
        }
        const spellLevel = attack.spellLevel || spell.level;
        const currentSP = getCurrentSorceryPoints(playerStats.name, getMaxSorceryPoints(playerStats));
        const isPsionic = isPsionicSpell(playerStats, attack.name);
        const hasPsionic = hasPsionicSorcery(playerStats);

        // Class A #1171 (S91 F2 — casting_time synth-tail family): the retired
        // `attack.castingTime || 'Action'` tail is DELETED (INERT census, the
        // #1092/#1151[a] method). pendingActionMetamagic.castingTime has ZERO
        // consumers: the shape's sole reader (ActionMetamagicHost,
        // CharActionSpellPopups.jsx:104) forwards only spellName/spellLevel/
        // _currentSP/isPsionic/psionicCost to MetamagicPopup, and the confirm/
        // skip handlers read none of them; the cast's log row is stamped
        // separately by logGenericSpellCast (execution/index.js:364, the bare
        // `spell.casting_time` passthrough). The tail was ALSO wrong on the
        // healthy lane: the production attack row (resolveActionSpellRow,
        // CharActions.jsx:68) spreads the disk-cloned spellbook row, which
        // carries snake_case casting_time — camelCase castingTime is NEVER
        // stamped, so `|| 'Action'` fired on EVERY healthy damage-lane cast
        // (the #1151 bless entanglement class) into a field nobody reads.
        // Retiring removes both the dead field and the always-firing fabrication
        // (the #1151[a] valve: inert → retire, not guard-into-blankness).
        setPendingActionMetamagic({
            spellName: attack.name,
            spellLevel: spellLevel,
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
        // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
        // retired `|| 0` tail fabricated a CANTRIP cast off a corrupt row (the
        // fixpass#348 harm class documented above). Validate-first (== null — a
        // legal level 0, i.e. a cantrip, flows through), loud console.error
        // naming the defect + the corrupt row, honest refusal (return — BEFORE
        // prepareSpellCast/executeSpellCast: zero writes here; the caller's
        // resolve-time economy charge follows the established charge-at-resolve
        // pattern — no-op while enforcement off, L5-002).
        if (attack.spellLevel == null && spell.level == null) {
            console.error(`[useActionSpellMetamagic] castSpellAttackWithoutMetamagic: refusing ${attack.name} — slot level is missing (attack.spellLevel and spell.level); corrupt spellbook entry. No payment, no cast, no write.`);
            return;
        }
        const spellLevel = attack.spellLevel || spell.level;
        const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, attack.name, spellLevel, playerStats, campaignName);
        const metaCtx = {};
        const result = await prepareSpellCast({ ...spell, name: attack.name, level: spellLevel }, metaCtx, {
            playerName: playerStats.name,
            playerStats,
            campaignName,
            isUpcast: false,
            freeCastAuthorized,
        });
        // CLA-230 + CLA-216: thread the press-time attack ctx's roll-riding
        // flags (forcedMode + attribution reason; the Halfling Lucky autoReroll
        // triple) into the spell attack roll — previously only
        // getTargetInfo().name survived, so spell attacks never saw them.
        // handleNoSavePath spreads metaCtx into the attack roll ctx. The fold's
        // carriers and gates: see foldAttackRollFlags above.
        const attackCtx = await buildCtx(attack);
        const castMetaCtx = foldAttackRollFlags(attackCtx, result.metaCtx);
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
        // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
        // three retired `spell.level || 0` tails in this function (the pending
        // spellLevel, the psionicCost and the confirm action's executeSpellCast
        // level) fabricated a level-0 queue off a corrupt row (the fixpass#348
        // harm class). ONE validate-first guard (== null — a legal level 0, i.e.
        // a cantrip, flows through) covers all three faces: loud console.error
        // naming the defect + the corrupt row, honest refusal (return — BEFORE
        // setPendingActionMetamagic: no pending, zero writes).
        if (spell.level == null) {
            console.error(`[useActionSpellMetamagic] queueSpellAttackMetamagic: refusing the sorcery metamagic queue for ${spell.name} — spell.level is missing; corrupt spellbook entry. No pending, no write.`);
            return;
        }
        const currentSP = getCurrentSorceryPoints(playerStats.name, getMaxSorceryPoints(playerStats));
        const isPsionic = isPsionicSpell(playerStats, spell.name);
        const hasPsionic = hasPsionicSorcery(playerStats);

        // Class A #1171 (S91 F2): the retired `spell.casting_time || 'Action'`
        // tail is DELETED — same INERT census as the damage-lane twin above
        // (resolveSpellDamage): pendingActionMetamagic.castingTime has ZERO
        // consumers (ActionMetamagicHost forwards none of it; the cast's log
        // row is stamped by logGenericSpellCast from the cast row's bare
        // casting_time). The spellbook row here IS a disk clone
        // (finalizeSpellList / remapSpellRow), so the tail only ever fired on
        // unknown/bare rows — corrupt-only — but the field fed NOTHING, so
        // retiring (not guarding) is the honest shape (#1151[a] valve).
        setPendingActionMetamagic({
            spellName: attack.name,
            spellLevel: spell.level || 0,
            _currentSP: currentSP,
            isPsionic: isPsionic && hasPsionic,
            psionicCost: isPsionic && hasPsionic ? (spell.level || 0) : 0,
            action: async (metaCtx) => {
                // CLA-230 + CLA-216: the SAME fold as the non-metamagic lane —
                // foldAttackRollFlags (forcedMode gate mirrors handleNoSavePath's
                // innate-sorcery `!metaCtx?.forcedMode` gate; the Halfling Lucky
                // autoReroll triple rides alongside). See castSpellAttackWithoutMetamagic.
                const attackCtx = await buildCtx(attack);
                const castMetaCtx = foldAttackRollFlags(attackCtx, metaCtx);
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

// PP127 carrier-helper reuse (owner ruling 2026-12-19 [2] — hub-side fold):
// the roll-decision hub (spellCastService/execution/noSavePath.js) applies the
// delivered carrier through THIS landed helper — reuse, never re-implement.
// Additive seam only: #868's landed hunks above stay byte-frozen. The four
// consumer cast seams deliver the LAZY carrier INLINE (metaCtx.attackRollFlags
// = () => buildCtx output — the canonical shape the hub reads); no shared
// delivery helper is imported here, so the 18 CharActions test files that
// mock this module keep their existing (complete-for-their-imports) factories.
export { foldAttackRollFlags };
