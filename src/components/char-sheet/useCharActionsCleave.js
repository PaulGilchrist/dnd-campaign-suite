import { rollD20, rollExpression } from '../../services/dice/diceRoller.js'

// Cleave attack-bonus resolver — no-fallback law (charter Class A; the
// attack-bonus class ruling 2026-12-29 joins the settled PB-tail family — the
// same validation intent as resolveToppleSaveDc below and the
// attackRollPostDamage.js rollCleaveAttack twin): the retired
// `ability?.bonus || 0` / `playerStats.proficiency || 0` tails FABRICATED on a
// corrupt character row — `|| 0` invented a +0 weapon-ability modifier (the
// real face of a missing ability row is `undefined`, probed:
// `Number(undefined)` = NaN, never a rules-true 0) and a PB-0 term (PB is
// derived from level, +2..+6 — never 0 or absent), silently LOWERING the
// Cleave attack bonus → a potentially-missed hit plus a fabricated roll/log
// row. NO rules-true fallback → validate-first: loud console.error + null;
// the caller refuses BEFORE any roll/log (zero writes — no d20, no hit/miss
// verdict, no damage, no roll/log row; NO refusal-log row per refusalLog.js:7-8
// — a corrupt row is NOT a feature-refusal row). Finiteness for the
// weapon-ability modifier (0 and negative are rules-true); the +2..+6 integer
// census for PB (the same census as resolveToppleSaveDc). The `|| 'STR'`
// first-ability default only picks the probe target — a missing row still
// coerces to NaN and refuses, so the default fabricates nothing and stays.
function computeCleaveAttackBonus(playerStats) {
    const abilityName = playerStats?.abilities?.[0]?.name || 'STR';
    const ability = playerStats?.abilities?.find(a => a.name === abilityName);
    const abilityMod = Number(ability?.bonus);
    const prof = Number(playerStats?.proficiency);
    if (!Number.isFinite(abilityMod) || !(Number.isInteger(prof) && prof > 0)) {
        console.error('[useCharActionsCleave] Refusing Cleave attack — weapon ability modifier or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', playerStats?.name, { abilityName, abilityBonus: ability?.bonus, proficiency: playerStats?.proficiency });
        return null;
    }
    return abilityMod + prof;
}

// Pure: weapon damage without ability modifier to damage; fall back to raw formula.
function resolveCleaveDamageFormula(lastAttack) {
    const stripped = lastAttack.damageFormula
        .replace(/\+\s*\d+/g, '')
        .trim();
    if (!stripped || !/d\d/.test(stripped)) {
        return lastAttack.damageFormula;
    }
    return stripped;
}

// Topple CON-save DC resolver — no-fallback law (charter Class A; the PB-tail
// Topple-pair family lane, owner self-adjudication 2026-12-29): the retired
// `ability?.bonus || 0` / `playerStats.proficiency || 0` tails FABRICATED on a
// corrupt character row — `|| 0` invented a +0 weapon-ability modifier (the
// real face of a missing ability row is `undefined`, probed:
// `Number(undefined)` = NaN, never a rules-true 0) and a PB-0 term (PB is
// derived from level, +2..+6 — never 0 or absent), silently LOWERING the CON
// DC instead of refusing. There is NO rules-true fallback → validate-first:
// loud console.error + null. BOTH sides of the pair consume it — the caller's
// guard (handleTacticalMasterConfirm, ABOVE the mastery row: a corrupt-row
// Topple refusal must not orphan an "applied Topple mastery" claim row —
// Class D B2-3 no-save-no-claim) and the callee (applyToppleMastery, defense
// in depth). ZERO writes on null (no mastery row, no save prompt, no
// save_result row, no prone), NO refusal-log row (console-only per
// refusalLog.js:7-8 — a corrupt row is NOT a feature-refusal row).
// Finiteness for the weapon-ability modifier (0 and negative are rules-true);
// the +2..+6 integer census for PB (the same census as wrathOfTheSeaHandler's
// caster branch). The `|| 'Strength'` weapon-ability default is rules-true
// (an ability-less melee weapon resolves Strength) and stays.
function resolveToppleSaveDc(playerStats, attackName) {
    const weaponAttack = playerStats.attacks?.find(a => a.name === attackName);
    const abilityName = weaponAttack?.abilityName || 'Strength';
    const ability = playerStats.abilities?.find(a => a.name === abilityName);
    const abilityMod = Number(ability?.bonus);
    const prof = Number(playerStats.proficiency);
    if (!Number.isFinite(abilityMod) || !(Number.isInteger(prof) && prof > 0)) {
        console.error('[useCharActionsCleave] Refusing Topple mastery — weapon ability modifier or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', playerStats.name, { abilityName, abilityBonus: ability?.bonus, proficiency: playerStats.proficiency });
        return null;
    }
    return { abilityName, saveDc: 8 + abilityMod + prof };
}

export default function useCharActionsCleave({
    setShowCleaveTargetSelection,
    setTacticalMasterModal,
    campaignName,
    playerStats,
    rollDamage,
    getRuntimeValue,
    setRuntimeValue,
    addEntry,
    getCombatContext,
    createSaveListener,
    applyMasteryEffect,
}) {
    async function handleCleaveAttack(cleaveTargetName) {
        if (!cleaveTargetName) {
            setShowCleaveTargetSelection(false);
            return;
        }
        setShowCleaveTargetSelection(false);

        const combatSummary = await getCombatContext(campaignName);
        const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
        if (!lastAttack) return;

        const attackBonus = computeCleaveAttackBonus(playerStats);
        // Corrupt-row guard (attack-bonus class ruling 2026-12-29): the resolver
        // refuses a corrupt/missing PB or first-ability modifier with null → the
        // Cleave attack is refused BEFORE any roll/log (zero writes: no d20, no
        // hit/miss verdict, no damage, no roll/log row). `=== null` is exact — a
        // healthy bonus CAN be 0 or negative (PB +2..+6 plus a negative ability
        // modifier), so a falsy check would wrongly refuse a rules-true face.
        // The WM-003 F3 payload mirrors the Topple pair's refusal shape
        // (handleTacticalMasterConfirm below).
        if (attackBonus === null) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Cleave',
                    refused: true,
                    description: 'Cleave could not be used — the weapon ability modifier or proficiency bonus is invalid. Nothing was spent.',
                },
            };
        }

        const target = combatSummary?.creatures?.find(c => c.name === cleaveTargetName);
        const targetAc = target?.ac || 0;

        // Canonical attack-d20 lane (rollD20, not raw Math.random): routes the
        // cleave attack roll through diceRoller so global dice-seeding, the GM
        // dice-overlay, and reproducible tests see it (#334-era finding).
        const d20Roll = rollD20();
        const totalRoll = d20Roll + attackBonus;
        const hit = totalRoll >= targetAc;

        // Cleave deals weapon damage without ability modifier to damage
        const cleaveDamageFormula = resolveCleaveDamageFormula(lastAttack);

        let damageResult = null;
        if (hit) {
            damageResult = rollExpression(cleaveDamageFormula);
        }

        if (hit && damageResult) {
            // fixpass#1159 (S87 cleave/option-modal token family — #1148's 6a
            // ruling on the stamp face): the retired `|| 'same_as_weapon'` tail
            // FABRICATED the declaration token as the cleave context's damageType
            // whenever lastAttack lacked one. A token is a DECLARATION, never a
            // default — and this lane carries NO authored resolution legs (no
            // rider; the record's own damageType IS the source field, so there is
            // nothing to borrow — the 6a ruling forbids borrow-on-absent). Census:
            // the cleave lane fires only after a typed weapon hit (attack rows
            // derive damage_type from equipment.json — #1123 census) and the
            // attack-roll lane stamps lastAttack.damageType from the attack
            // context, so the absent face is a malformed/overwritten record
            // (corrupt-only). The honest face is null — #628's absent-face idiom
            // on this exact read (attackRollPostDamage.js poisonSavePromptData
            // twin) — the downstream #1154 resolver refuses the fold loudly when
            // a sticky is armed, and typeless damage resolves exactly like the
            // token did (nothing resists it). Explicit types ride VERBATIM
            // (byte-identical healthy face). The miss-face twin sits below.
            const context = {
                targetName: cleaveTargetName,
                damageType: lastAttack.damageType || null,
                attackerName: playerStats.name,
            };
            rollDamage({ name: `${lastAttack.attackName} (Cleave)`, formula: cleaveDamageFormula, total: damageResult.total, rolls: damageResult.rolls, modifier: 0, context: context });
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: 'Cleave',
                description: `${playerStats.name} used Cleave on ${lastAttack.attackName} against ${cleaveTargetName}`,
                targetName: cleaveTargetName,
            }).catch((e) => { console.error("[useCharActionsCleave:log-error]", e); });
        } else {
            // fixpass#1159 S87 honest-absence twin — see the hit-face comment above.
            const context = {
                targetName: cleaveTargetName,
                damageType: lastAttack.damageType || null,
                attackerName: playerStats.name,
                isAutoMiss: true,
            };
            rollDamage({ name: `${lastAttack.attackName} (Cleave)`, formula: cleaveDamageFormula || '0', total: 0, rolls: [], modifier: 0, context: context });
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: 'Cleave',
                description: `${playerStats.name} used Cleave on ${lastAttack.attackName} against ${cleaveTargetName} — Miss`,
                targetName: cleaveTargetName,
            }).catch((e) => { console.error("[useCharActionsCleave:log-error]", e); });
        }
    }

    async function applyToppleMastery(attackName, actualTargetName) {
        // Defense in depth: the caller's guard (handleTacticalMasterConfirm,
        // ABOVE the mastery row) already refused a corrupt DC before ANY write —
        // a null here is unreachable in practice; refuse the same way (no
        // fabricated DC, zero writes) rather than trust the caller.
        const toppleDc = resolveToppleSaveDc(playerStats, attackName);
        if (!toppleDc) return;
        const { abilityName, saveDc } = toppleDc;
        const { promise } = createSaveListener(campaignName, {
            targetName: actualTargetName,
            saveType: 'CON',
            saveDc,
        });
        await addEntry(campaignName, {
            type: 'save_result',
            characterName: playerStats.name,
            targetName: actualTargetName,
            saveType: 'CON',
            saveDc,
            description: `Topple: ${actualTargetName} must make a DC ${saveDc} CON save (weapon ${abilityName}) or fall Prone.`,
            success: null,
        }).catch((e) => { console.error("[useCharActionsCleave:log-error]", e); });
        const result = await promise;
        if (!result || result.success) return;
        await applyToppleProne(actualTargetName, saveDc, abilityName);
    }

    async function applyToppleProne(actualTargetName, saveDc, abilityName) {
        const storedConditions = getRuntimeValue(actualTargetName, 'activeConditions') || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        if (!conditions.includes('prone')) {
            await setRuntimeValue(actualTargetName, 'activeConditions', [...conditions, 'prone'], campaignName);
        }
        await addEntry(campaignName, {
            type: 'save_result',
            characterName: playerStats.name,
            rollType: 'save-topple',
            targetName: actualTargetName,
            saveDc,
            saveType: 'CON',
            success: false,
            description: `${actualTargetName} failed CON save vs Topple. Gains Prone condition.`,
        }).catch((e) => { console.error("[useCharActionsCleave:log-error]", e); });
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Topple',
            description: `${playerStats.name} used Topple on ${actualTargetName} — target failed CON save (DC ${saveDc}, weapon ${abilityName}), fell Prone.`,
            targetName: actualTargetName,
        }).catch((e) => { console.error("[useCharActionsCleave:log-error]", e); });
    }

    async function handleTacticalMasterConfirm(chosenMastery) {
        const pending = getRuntimeValue('campaign', 'tacticalMasterPending', campaignName) || {};
        const oldMastery = pending.baseMastery;
        const attackName = pending.attackName;
        const targetName = pending.targetName;
        const featureName = pending.featureName || 'Tactical Master';
        const isReplaceMode = featureName === 'Tactical Master';
        setTacticalMasterModal(null);
        if (!chosenMastery) return;
        // Topple DC guard (PB-tail pair ruling 2026-12-29 — HOISTED ABOVE the
        // mastery row): a corrupt-row Topple refusal must not orphan an
        // "applied Topple mastery" claim row (Class D B2-3 no-save-no-claim).
        // Refuse BEFORE ANY addEntry — zero writes (no mastery row, no save
        // prompt, no save_result row, no prone) — and return the WM-003 F3
        // refusal payload so TacticalMasterModal surfaces the defect instead of
        // mislabeling it "Mastery applied successfully."
        if (chosenMastery === 'Topple' && !resolveToppleSaveDc(playerStats, attackName)) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Topple',
                    refused: true,
                    description: 'Topple could not be used — the weapon ability modifier or proficiency bonus is invalid. Nothing was spent.',
                },
            };
        }
        if (targetName) {
            const description = isReplaceMode
                ? `${playerStats.name} used Tactical Master on ${attackName} against ${targetName} — changed mastery from ${oldMastery} to ${chosenMastery}`
                : `${playerStats.name} used ${featureName} on ${attackName} against ${targetName} — applied ${chosenMastery} mastery in addition to ${oldMastery || "the weapon's mastery"}`;
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: featureName,
                description,
                targetName: targetName,
            }).catch((e) => { console.error("[useCharActionsCleave:log-error]", e); });
        }
        const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
        const actualTargetName = lastAttack?.targetName;
        if (!actualTargetName) return;
        if (chosenMastery === 'Topple') {
            await applyToppleMastery(attackName, actualTargetName);
            return null;
        }
        // WM-003 F3: return the mastery result so TacticalMasterModal can surface
        // once-per-turn refusal payloads ("Nick ... only once per turn") instead of
        // mislabeling a refusal as "Mastery applied successfully."
        return await applyMasteryEffect(chosenMastery, playerStats, campaignName, actualTargetName);
    }

    function handleTacticalMasterDismiss() {
        setTacticalMasterModal(null);
    }

    return {
        handleCleaveAttack,
        handleTacticalMasterConfirm,
        handleTacticalMasterDismiss,
    };
}
