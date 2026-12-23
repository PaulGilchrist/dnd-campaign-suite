import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { markOncePerTurn } from '../../common/oncePerTurn.js';
import { findLastAttack, rollbackSpellEffects } from '../../common/damageRollback.js';
import { infoPopup } from '../../common/infoPopup.js';
// fixpass#401: the spell-origin event-class predicate (monsterSpellReflection
// MA-1488 byte-mirror — the #398 gateNearbySpellCast in-family precedent).
// Graph-neutral import: reactionDamageHandler.js:18 already imports it; none
// of monsterSpellReflection's imports touch this lane (no cycle).
import { spellOriginLastAttack } from '../../../encounters/monsterSpellReflection.js';

// Charter Class A (B5-13 no-fallback law — fixpass#1254 S207 batch 4, the
// #1248 §8.3(a) candidate): the retired `|| 3` tail in BOTH slot-return faces
// (:49 round-refusal + :162 Spell Breaker refund) FABRICATED a level-3 refund
// on a corrupt cast row. NOTE — the `|| 3` does NOT sit at the Counterspell
// auto-counter boundary (#1207's ≤3 auto / ≥4 check): that boundary is the
// MONSTER-side resolveCounterspellCheck (MonsterCardHelpers.js), which reads
// the COUNTERED spell's level and is guarded upstream by #1209; this PLAYER-
// side handler has NO auto-counter path at all (pinned by the spell-level-
// honesty lane — handle() always arms the CON save). The `|| 3` here feeds the
// SLOT-RETURN ledger (`spell_slots_level_N`), where a laundered 3 is an
// unearned level-3 slot credit. Producer census: the live lane authors the
// level — handleGenericAutomation (triggerSpells.js:516-521) stamps
// `action.spell = spell` (the disk row), and the Counterspell row authors
// level 3 in BOTH rulesets (5e spells.json:2333, 2024 spells.json:3086); the
// upcast lane authors isUpcast+upcastLevel (SpellDetailPopup). A missing level
// is corrupt-only. The #1218 refuseCorruptPendingSpellLevel template (the same
// slot-level family). Validate-first (a Counterspell slot level is a positive
// integer — 0 is NOT a legal refund here: the spell is never a cantrip), loud
// console.error naming the defect + the corrupt spell, honest refusal (null —
// the caller skips the refund; zero writes).
function resolveCastSlotLevel(action) {
    const level = (action.spell?.isUpcast && action.spell?.upcastLevel) || action.spell?.level;
    if (!Number.isInteger(level) || level <= 0) {
        console.error('[counterSpellHandler] Refusing the slot return — the cast spell authors no valid slot level (B5-13):', action.spell);
        return null;
    }
    return level;
}

// CLA-322: reaction-spent round latch check + slot refund. Returns a refusal
// popup when this round's Reaction is spent, null otherwise.
function counterspellRoundRefusal({ playerName, featureName, auto, action, campaignName, currentRound }) {
    const usedRoundKey = '_Counterspell_usedRound';
    // W11(a) single-shape read: the stamp is the markOncePerTurn { round,
    // activeCreature } record (or absent); the null face keeps the provably
    // finite 0 default leg.
    const storedLatch = getRuntimeValue(playerName, usedRoundKey, campaignName);
    const usedRound = storedLatch == null ? 0 : storedLatch.round;

    // fixpass#401: validate-first guard (fixpass⚠#369/#373 NaN-GATE family
    // idiom, landed unanimously 4/4 in the reactionDamage family at
    // fixpass⚠#399): a corrupt stored latch resolves to a non-finite round (a
    // non-record face has no .round), and this lane's INVERTED reader
    // (`usedRound !== currentRound` ⇒ NOT spent) FAILS OPEN on a corrupt bucket
    // — same-round re-use admitted (the PP140 family class; counterSpellHandler
    // was not in PP140's 8+1 census). The null-leg 0 default is provably finite,
    // so non-finite can ONLY be a corrupt stored bucket. FAIL CLOSED: loud
    // console.error +
    // defect-naming popup; the refusal still pays the lane's slot-return canon
    // (the cast path prepaid the slot and the reaction was not used —
    // ledger-neutral, the same refund the already-used refusal returns; the
    // free-cast and corrupt-slot guards below apply unchanged). Finiteness,
    // not typeof.
    const corruptLatch = !Number.isFinite(usedRound);
    if (corruptLatch) {
        console.error('[counterSpellHandler] Refusing Counterspell — stored round latch is not a finite number:', playerName, usedRoundKey);
    } else if (usedRound !== currentRound) {
        return null;
    }

    // The cast path paid the slot before this handler ran — the reaction was
    // not used, so return the charge to keep the slot ledger neutral. The
    // B5-13 guard (resolveCastSlotLevel) refuses a corrupt level: NO refund
    // (zero writes) + an honest copy (never "level 3 returned" for an
    // unreadable level). Healthy faces are byte-identical.
    const refusedLevel = resolveCastSlotLevel(action);
    const slotReturnClause = refusedLevel == null
        ? 'The spell slot level is unreadable — no slot returned.'
        : `Spell slot level ${refusedLevel} returned.`;
    if (refusedLevel != null && !action.spell?.freeCastAuthorized) {
        const refusedKey = `spell_slots_level_${refusedLevel}`;
        const paidSlots = getRuntimeValue(playerName, refusedKey, campaignName);
        if (paidSlots != null && paidSlots >= 0) {
            setRuntimeValue(playerName, refusedKey, paidSlots + 1, campaignName);
        }
    }
    return infoPopup(featureName, corruptLatch
        ? `${featureName} could not be used — its stored round latch is invalid. ${slotReturnClause}`
        : `${featureName} — Reaction already used this round. ${slotReturnClause}`, auto);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Counterspell';

    const cs = await getCombatContext(campaignName);
    if (!cs) {
        return infoPopup(featureName, `${featureName} requires an active combat. Select a creature in combat and try again.`, auto);
    }

    const lastAttack = await findLastAttack(campaignName);
    if (!lastAttack.attackEvent) {
        return infoPopup(featureName, `${featureName} — No recent attack to counter.`, auto);
    }

    // fixpass#401: the spell-origin probe — this reaction answers SPELLS, not
    // weapon swings. Pre-fix looksLikeSpellAttack admitted ANY event carrying
    // damageFormula/attackName/saveType/rollType 'spell-save', and EVERY attack
    // stamp carries attackName (storeCampaignLastAttack stamps the weapon
    // name), so a plain weapon-attack press passed the probe and burned the
    // reaction + slot against a non-spell (the #398-trace fail-open, event-
    // class absence). Predicate = spellOriginLastAttack — the landed
    // spell-cast event-class probe (rollType spell-attack/spell-save,
    // attackType 'spell', isSpellDamage, damageSchool, saveType+saveDc).
    if (!spellOriginLastAttack(lastAttack.attackEvent)) {
        return infoPopup(featureName, `${featureName} — No spell detected in the most recent attack.`, auto);
    }

    const attackerName = lastAttack.attackEvent.attackerName;
    if (!attackerName) {
        return infoPopup(featureName, `${featureName} — Could not identify the spellcaster.`, auto);
    }

    // fixpass#401 remainder 1 (PP172 filing): the SELF-CAST leg — the #398
    // event-class/actor-identity face (canon: gateNearbySpellCast's self leg,
    // reactionDamageHandler.js — the SAME trigger event class, a creature
    // casting a spell). Reachable pre-fix: a PC's own save-cast stamps
    // lastAttack with the PC as attackerName (savePath's
    // buildSingleTargetSaveContext, CLA-037 school carry) and the PC is in
    // combat, so the holder could press Counterspell against their OWN spell
    // stamp and roll their own spell back. Ordered before the latch stamp —
    // a refused press spends nothing.
    if (attackerName === playerName) {
        return infoPopup(featureName, `${featureName} — you cannot trigger this reaction on yourself — the triggering spell must come from another creature.`, auto);
    }

    const attackerCreature = cs.creatures.find(c => c.name === attackerName);
    if (!attackerCreature) {
        return infoPopup(featureName, `${featureName} — ${attackerName} is not in combat.`, auto);
    }

    // fixpass#401 remainder 1 (PP172 filing): the RANGE leg — the #398
    // proximity face (canon: gateNearbySpellCast's adjacency leg + the §42
    // gridless-lenient isWithinRange idiom). The row declares 60 ft in BOTH
    // rulesets (5e/2024 spells.json — automation.range "60 ft", parsed by
    // rangeToFeet; the ?? 60 default is the rules-known lane figure). Pre-fix
    // isWithinRange was NEVER consulted in this lane — a press from ANY
    // distance admitted. Gridless/unpositioned rigs stay lenient
    // (isWithinRange passes them). Ordered before the latch (family order: a
    // trigger-invalid press never reaches the already-used face) — nothing
    // spent on refusal.
    const rangeFt = rangeToFeet(auto.range) ?? 60;
    const withinRange = await isWithinRange(playerName, attackerName, rangeFt);
    if (!withinRange) {
        return infoPopup(featureName, `${featureName} — ${attackerName} is not within ${rangeFt} feet of you. ${featureName} requires the spellcaster to be within ${rangeFt} feet.`, auto);
    }

    // CLA-322: reaction-spent round latch (CLA-297 house pattern, stamped on
    // playerStats.name) — a used Counterspell must not re-trigger repeatedly
    // against the same lastAttack; re-arms when the round advances.
    const refusal = counterspellRoundRefusal({ playerName, featureName, auto, action, campaignName, currentRound: cs.round || 1 });
    if (refusal) return refusal;
    // W11(a): canonical markOncePerTurn writer ({ round, activeCreature }) —
    // fire-and-forget as before (the latch re-arms at the round wrap/roll seams).
    markOncePerTurn(featureName, '_Counterspell_usedRound', playerStats, campaignName);

    const saveDc = buildSaveDc(auto, playerStats);

    const { promptId } = createSaveListener(campaignName, {
        targetName: attackerName,
        saveType: 'CON',
        saveDc,
        disadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    const spellName = lastAttack.attackEvent.attackName || 'unknown spell';
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${featureName} triggered — Countering ${attackerName}'s '${spellName}'. ${attackerName} must make CON save (DC ${saveDc})`,
        promptId,
    }).catch((e) => { console.error("[counterSpell] Error:", e); });

    async function refundSpellBreakerSlot() {
        const spellBreaker = playerStats.automation?.passives?.find(p => p.type === 'spell_breaker');
        if (!(spellBreaker && spellBreaker.slotRetentionSpells?.includes('Counterspell'))) return;

        // CLA-322: refund keyed by the ACTUAL cast slot level (upcast-safe),
        // not hardcoded level 3, and logged (house rule: every automation logs).
        // The B5-13 guard (resolveCastSlotLevel) refuses a corrupt level: no
        // refund, no log row (the #1218 honest-refusal shape — zero writes).
        const castLevel = resolveCastSlotLevel(action);
        if (castLevel == null) return;
        const slotKey = `spell_slots_level_${castLevel}`;
        const currentSlots = getRuntimeValue(playerName, slotKey);
        if (currentSlots != null && currentSlots >= 0) {
            setRuntimeValue(playerName, slotKey, currentSlots + 1, campaignName);
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Spell Breaker',
                description: `Spell Breaker: Counterspell failed to counter '${spellName}' — spell slot level ${castLevel} refunded.`,
            }).catch((e) => { console.error('[counterSpell] Error:', e); });
        }
    }

    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;

        const spellResult = event.detail.success ? 'succeeded' : 'failed';
        const counterspellResult = event.detail.success ? 'fails to counter' : 'counters';

        window.dispatchEvent(new CustomEvent('counterspell-save-result', {
            detail: {
                promptId,
                attackerName,
                spellName,
                saveDc,
                success: event.detail.success,
                spellResult,
                counterspellResult,
            },
        }));

        if (!event.detail.success) {
            const rolledBack = await rollbackSpellEffects(lastAttack.attackEvent, campaignName, featureName, cs);

            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                rollType: `save-${auto.type}`,
                targetName: attackerName,
                saveDc,
                saveType: 'CON',
                success: false,
                description: `${attackerName} failed CON save. ${featureName} counters '${spellName}'!`,
            }).catch((e) => { console.error("[counterSpell] Error:", e); });

            if (rolledBack.logDescription) {
                addEntry(campaignName, {
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: featureName,
                    description: rolledBack.logDescription,
                }).catch((e) => { console.error("[counterSpell] Error:", e); });
            }
        } else {
            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                rollType: `save-${auto.type}`,
                targetName: attackerName,
                saveDc,
                saveType: 'CON',
                success: true,
                description: `${attackerName} succeeded on CON save. ${featureName} fails to counter '${spellName}'.`,
            }).catch((e) => { console.error("[counterSpell] Error:", e); });

            await refundSpellBreakerSlot();
        }

        window.removeEventListener('save-result', handleSaveResult);
    };

    window.addEventListener('save-result', handleSaveResult);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            targetName: attackerName,
            description: `${attackerName}'s '${spellName}' is being countered — ${attackerName} must make a CON saving throw (DC ${saveDc}).`,
            automation: auto,
        },
        // ledger #21 Design I: the counter COMMITTED (latch stamped, save prompt
        // armed, log row written) — the resolution marker charges the reaction at
        // CharReactions' result seam. The 8 infoPopup refusals above stay
        // unmarked ("a refused press spends nothing" → no charge by default).
        resolved: true,
    };
}
