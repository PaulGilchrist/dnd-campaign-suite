import { rollD20, rollExpression } from '../../services/dice/diceRoller.js'

// Pure: first-ability-based Cleave attack bonus.
function computeCleaveAttackBonus(playerStats) {
    const abilityName = playerStats?.abilities?.[0]?.name || 'STR';
    const ability = playerStats?.abilities?.find(a => a.name === abilityName);
    const abilityMod = ability?.bonus || 0;
    return abilityMod + (playerStats.proficiency || 0);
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
        const weaponAttack = playerStats.attacks?.find(a => a.name === attackName);
        const abilityName = weaponAttack?.abilityName || 'Strength';
        const ability = playerStats.abilities?.find(a => a.name === abilityName);
        const abilityMod = ability?.bonus || 0;
        const prof = playerStats.proficiency || 0;
        const saveDc = 8 + abilityMod + prof;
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
