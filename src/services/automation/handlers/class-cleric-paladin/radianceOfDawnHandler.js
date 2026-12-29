import { rollExpression } from '../../../dice/diceRoller.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { registerPendingSavePrompt } from '../../../combat/auras/pendingSaveRegistry.js';
import { addEntry } from '../../../ui/logService.js';
import { loadCombatSummary } from '../../../encounters/combatData.js';
import { applyDamageToTarget, computeDamageAfterSave, normalizeSaveType } from '../../../rules/combat/applyDamage.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { hasIgnoreResistance } from '../../../combat/automation/automationService.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { resolveChannelDivinityCharges } from '../healing/healingPoolHandler.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import storage from '../../../../services/ui/storage.js';

// ONE DC derivation shared by BOTH seams: handle()'s modal announce and
// confirmRadianceOfDawn()'s save resolution must feed buildSaveDc the SAME
// input. The real 5e classes.json Radiance row carries NO saveDc, so a missing
// saveDc coerces to the ability DC here — once — instead of one seam coercing
// while the other resolves raw against buildSaveDc's error-path 10.
function resolveRadianceSaveDc(auto, playerStats) {
    // ?? not ||: an authored numeric saveDc: 0 must ride through to
    // buildSaveDc as 0 (savePrompt.js contract — #495 idiom); only
    // null/undefined take the declared 'ability' default.
    return buildSaveDc({ ...auto, saveDc: auto.saveDc ?? 'ability' }, playerStats);
}

// No-fallback law (charter Class A — the #1098 automation-row Radiant family,
// the searingVengeanceHandler resolveAutomationDamageType twin): the retired
// `|| 'Radiant'` tails (handle's modal payload + confirm's damage resolution)
// laundered a fabricated type for a typeless automation row. BOTH disk rows
// author the type (classes.json:2777 5e + 2024/classes.json:2859 — each
// declares damageType "Radiant"), so a typeless row is corrupt-only.
// Validate-first: null = corrupt/missing — the callers refuse loudly, never
// fabricate (out-of-line to keep both seams inside the eslint complexity
// budget — the #1102 hoist precedent).
function resolveRadianceDamageType(auto) {
    const damageType = auto?.damageType;
    return typeof damageType === 'string' && damageType.trim() !== '' ? damageType : null;
}

// Class A (B5-13 no-fallback; the ?30:10 family S3 lane — mirrors the landed
// saveAttackHandler / warpingImplosionHandler getEmanationRange shape): ONE
// resolution order — the row's AUTHORED range first (validated finite/>0),
// then the feet the shape token itself carries. The retired universal
// `emanation_30ft ? 30 : 10` tail FABRICATED a range the book never grants as
// a universal default (every book emanation range is per-feature authored).
// Both disk rows now AUTHOR the book's 30 feet ("within 30 feet of you" 5e /
// "a 30-foot Emanation" 2024) as range '30_ft' — the Intimidating Presence
// precedent. rangeToFeet resolves ONLY feet-parseable tokens — the shape token
// 'emanation_30ft' itself is NOT one — so a rangeless row is a corrupt row,
// not a default: loud console.error + null — handle() refuses honestly (zero
// writes; the picker-open leg has only GATEd at this point), never a silent
// 30/10. The corrupt-row face carries NO W13=A refusal row — this file's
// NaN-GATE idiom: a corrupt row is not an in-game exhaustion face.
// Out-of-line to keep handle() inside the eslint complexity budget (the
// #1102 hoist precedent).
function resolveRadianceRange(auto, playerName) {
    if (auto.range) {
        const authored = rangeToFeet(auto.range);
        if (authored != null && Number.isFinite(authored) && authored > 0) return authored;
        console.error('[radianceOfDawnHandler] Refusing emanation range — authored range is unparseable or non-positive (corrupt row, never fabricate, B5-13):', auto.range);
        return null;
    }
    const baseRange = rangeToFeet(auto.shape);
    if (baseRange && baseRange > 0) return baseRange;
    console.error('[radianceOfDawnHandler] Refusing emanation range — automation block authors no usable range (no parseable feet on the shape; corrupt row, never fabricate, B5-13):', playerName, auto);
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check Channel Divinity charges
    const { currentCharges } = resolveChannelDivinityCharges(playerStats);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): the shared resolver coerces a non-numeric
    // channelDivinityCharges bucket to NaN through Number(), and `NaN <= 0` is
    // FALSE — the gate below would PASS and the spend line would write NaN−1
    // into the charge bucket. The default leg is provably finite (authored
    // charges, guarded to 0 when absent — fixpass#1259), so non-finite can
    // ONLY be a corrupt stored bucket.
    // Refuse loudly naming the defect with the leg's own popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a uses-exhausted row).
    // Finiteness, not typeof.
    if (!Number.isFinite(currentCharges)) {
        console.error('[radianceOfDawnHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): radiance_of_dawn_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    // No-fallback law (charter Class A — the #1098 automation-row Radiant
    // family, handle-leg face; the searingVengeanceHandler data-hole twin): a
    // typeless automation row is corrupt-only — refuse LOUDLY with the
    // press-facing idiom (console.error + refusal row + popup), ZERO
    // fabricated writes (no modal, no spend).
    const damageType = resolveRadianceDamageType(auto);
    if (!damageType) {
        console.error('[radianceOfDawnHandler] Refusing modal open — automation row carries no damageType (never fabricate):', action.name);
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'damage_type_missing', why: "the automation row's damage type could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: the automation row's damage type could not be resolved. Nothing spent.`,
                automation: auto,
            },
        };
    }

    // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): the charge
    // is NOT spent here — handle() only GATES. The picker opening and a
    // cancelled pick (onSkip) must waste NOTHING; the decrement lives in
    // confirmRadianceOfDawn(), which re-reads the bucket fresh at confirm.
    // Canonical idiom: celestialRevelationGates(consumeUses) /
    // confirmVitalityOfTheTree's confirm-leg spend.

    // Get combat summary for target selection
    const combatSummary = await loadCombatSummary(campaignName);
    const creatures = combatSummary?.creatures || [];

    // The row's authored range is the first authority; the corrupt/absent
    // face refuses HERE with zero writes (Class A B5-13 — the helper already
    // logged loudly; the picker-open leg has only GATEd, the W10(a) spend
    // lives at confirm). Never a silent 30/10.
    const rangeFeet = resolveRadianceRange(auto, playerName);
    if (rangeFeet == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: its automation block carries no usable range. Nothing spent.`,
                automation: auto,
            },
        };
    }

    // Build creature targets list (exclude self)
    const creatureTargets = creatures.filter(c => c.name !== playerName);

    // Return modal request
    return {
        type: 'modal',
        modalName: 'radianceOfDawn',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            saveDc: resolveRadianceSaveDc(auto, playerStats),
            featureName: action.name,
            saveType: auto.saveType || 'CON',
            rangeFeet,
            damageExpression: auto.damage || '',
            damageType,
        },
    };
}

async function processRadianceNpcTarget(combatSummary, target, targetName, ctx) {
    const { saveType, saveDc, dcSuccess, damageType, totalDamage, damageExpression, rolls, modifier, playerName, featureName, campaignName, playerStats, ignoreResistance } = ctx;

    // Roll save for NPC
    const saveBonus = target?.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;
    const saveRoll = Math.floor(Math.random() * 20) + 1;
    const saveTotal = saveRoll + saveBonus;
    const success = saveTotal >= saveDc;

    // Calculate damage
    const finalDamage = computeDamageAfterSave(totalDamage, success, dcSuccess);
    // fixpass#630 (census :1163): ASYNC engine (applyDamage.js:1286) — un-awaited,
    // the `?? finalDamage` / `?? target.currentHp` fallbacks below ALWAYS fired
    // (Promise.finalDamage is undefined), so results carried pre-resistance damage
    // and pre-damage HP. Awaited, the fallbacks stay only for the null-refusal leg.
    const applyResult = await applyDamageToTarget(combatSummary, targetName, finalDamage, [damageType], { campaignName, characters: playerStats ? [playerStats] : null, ignoreResistance: ignoreResistance, attackerName: playerName, suppressHpLog: true });

    const actualDamage = applyResult?.finalDamage ?? finalDamage;
    const newHp = applyResult?.newHp ?? target.currentHp;

    if (actualDamage > 0) {
        endInvisibilityOnHostileAction(playerName, campaignName);
    }

    const result = {
        targetName,
        success,
        roll: saveRoll,
        total: saveTotal,
        saveBonus,
        damage: actualDamage,
        newHp,
    };
    ctx.results.push(result);

    // Log the save
    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'save-damage',
        name: featureName,
        formula: damageExpression,
        rolls,
        total: totalDamage,
        modifier,
        damageType,
        targetName,
        saveType,
        saveDc,
        dcSuccess,
        saveResult: success ? 'success' : 'failure',
        saveRoll,
        saveBonus,
        saveRawRolls: [saveRoll],
        finalDamage: actualDamage,
        note: 'combined_save_damage_roll',
        timestamp: Date.now(),
    }).catch((e) => { console.error('[radianceOfDawn] Log error:', e); });

    return result;
}

async function promptRadiancePlayerTarget(targetName, ctx) {
    const { saveType, saveDc, dcSuccess, damageType, totalDamage, damageExpression, rolls, modifier, playerName, featureName, campaignName } = ctx;

    // Send save prompt for player targets
    const promptId = `${featureName.replace(/\s+/g, '_')}_${targetName}_${Date.now()}`;

    // Store pending save for damage application
    registerPendingSavePrompt(promptId, {
        targetName,
        rawDamage: totalDamage,
        saveDc,
        saveType,
        dcSuccess,
        damageType,
        attackerName: playerName,
        name: featureName,
        formula: damageExpression,
        modifier,
        rolls,
        campaignName,
        setPopupHtml: () => { },
    });

    // Send save prompt via SSE
    const key = `savePrompt-${targetName}`;
    fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            value: {
                promptId,
                targetName,
                saveType,
                saveDc,
                dcSuccess,
                damageFormula: damageExpression,
                damageType,
                sourceName: featureName,
                rawDamage: totalDamage,
            },
        }),
    }).catch((e) => { console.error('[radianceOfDawn] Save prompt error:', e); });

    ctx.playerPrompts.push({ promptId, targetName });

    // Log the pending save
    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'save-prompt',
        name: featureName,
        formula: damageExpression,
        rolls,
        total: totalDamage,
        modifier,
        damageType,
        targetName,
        saveType,
        saveDc,
        dcSuccess,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[radianceOfDawn] Log error:', e); });
}

function buildRadianceResultsHtml({ results, playerCount, featureName, saveType, saveDc, dcSuccess, damageExpression, totalDamage, damageType }) {
    let resultsHtml = `<b>${featureName} used!</b><br/><br/>`;
    // The label renders the SAME resolved saveType the modal announce and the
    // save prompts carry (confirm's `auto.saveType || 'CON'`) — fleet idiom:
    // `${saveType}` verbatim in display strings (beguilingDefenses, massFear).
    resultsHtml += `<b>Save DC: ${saveDc}</b> (${saveType})<br/><br/>`;
    resultsHtml += `<b>Rolls:</b> ${damageExpression} = ${totalDamage} ${damageType} damage<br/><br/>`;

    for (const r of results) {
        const saveResult = r.success ? '<span style="color: #4caf50;">Passed</span>' : '<span style="color: #f44336;">Failed</span>';
        // Three-state wording per the row's dcSuccess token (fixpass#405): the 5e
        // disk row promises "half as much damage on a successful one" → dcSuccess
        // 'half' and r.damage is the already-halved amount ("half damage: N");
        // the 2024 row carries no half clause → 'none' → success pays 0. A failed
        // save always pays full. dcSuccess is only ever 'half'/'none' here (:290).
        const damageWord = r.success ? (dcSuccess === 'half' ? 'half' : 'no') : 'full';
        resultsHtml += `<b>${r.targetName}</b>: ${saveResult} (${r.roll}+${r.saveBonus}=${r.total} vs DC ${saveDc}) — ${damageWord} damage: ${r.damage}<br/>`;
    }

    if (playerCount > 0) {
        resultsHtml += `<br/><b>${playerCount} player${playerCount !== 1 ? 's' : ''} rolling saves...</b>`;
    }
    return resultsHtml;
}

// W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): the ONE
// charge decrement for the whole press lives HERE — handle() only gates
// (its spend was the cancelled-pick waste class). Re-reads the bucket fresh
// at confirm (the picker dwell may have drained it — the
// confirmVitalityOfTheTree re-gate precedent). FT-046 slice-then-gate
// (owner ruling 2026-12-17; naturesSanctuary activateNaturesSanctuary
// shape): the gate AND the spend both sit inside the NON-EMPTY target
// branch — a zero-target confirm spends nothing and never touches the
// bucket. Corrupt bucket refuses loudly with ZERO writes and no refusal
// row; exhaustion refuses with the W13=A row. EXTRACTED from
// confirmRadianceOfDawn to keep it decision-neutral under the complexity
// ratchet (#295 law). Returns the refusal popup, or null when paid/skipped.
async function payRadianceChargeOnConfirm({ auto, playerStats, campaignName, featureName, playerName, selectedTargets }) {
    if (selectedTargets.length === 0) return null;

    const { currentCharges } = resolveChannelDivinityCharges(playerStats);
    if (!Number.isFinite(currentCharges)) {
        console.error('[radianceOfDawnHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }
    if (currentCharges <= 0) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }
    await setRuntimeValue(playerName, 'channelDivinityCharges', currentCharges - 1, campaignName);
    return null;
}

export async function confirmRadianceOfDawn(action, playerStats, campaignName, selectedTargets) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name;
    const saveType = auto.saveType || 'CON';
    const damageExpression = auto.damage || '';
    // No-fallback law (charter Class A — the #1098 automation-row Radiant
    // family, confirm-leg face): a typeless automation row is corrupt-only —
    // refuse LOUDLY BEFORE the roll and BEFORE the charge spend (zero
    // fabricated writes: no charge decrement, no damage, no save prompts, no
    // log rows beyond the refusal row).
    const damageType = resolveRadianceDamageType(auto);
    if (!damageType) {
        console.error('[radianceOfDawnHandler] Refusing confirm — automation row carries no damageType (never fabricate):', featureName);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'damage_type_missing', why: "the automation row's damage type could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} refused: the automation row's damage type could not be resolved. Nothing spent.`,
                automation: auto,
            },
        };
    }

    // Resolve variable damage expressions (e.g. "2d10 + cleric level" -> "2d10+8")
    const clericLevel = playerStats.level || 1;
    let resolvedExpression = damageExpression
        .replace(/\bcleric level\b/gi, String(clericLevel))
        .replace(/\s+/g, '');

    // Roll damage once for all targets
    const damageResult = rollExpression(resolvedExpression);
    if (!damageResult) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: Failed to roll damage.`,
                automation: auto,
            },
        };
    }

    const totalDamage = damageResult.total;
    const rolls = damageResult.rolls;
    const modifier = damageResult.modifier;

    // Get combat summary and process targets
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No active combat.`,
                automation: auto,
            },
        };
    }

    const saveDc = resolveRadianceSaveDc(auto, playerStats);
    // dcSuccess is ruleset-dependent per the disk text: the 5e classes.json row
    // promises "half as much damage on a successful one" → 'half'; the 2024 row
    // ("...saving throw or take Radiant damage equal to 2d10 plus your Cleric
    // level") carries no half clause → 'none'. Canonical discriminator: the
    // character rules field (rulesFactory defaults a missing rules to '5e').
    const dcSuccess = playerStats.rules === '2024' ? 'none' : 'half';
    const ignoreResistance = hasIgnoreResistance(playerStats, damageType);

    // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): the ONE
    // charge decrement for the whole press — the extracted gate+spend leg
    // (FT-046 slice-then-gate: a zero-target confirm spends nothing).
    const chargeRefusal = await payRadianceChargeOnConfirm({
        auto, playerStats, campaignName, featureName, playerName, selectedTargets,
    });
    if (chargeRefusal) return chargeRefusal;

    const results = [];
    const playerPrompts = [];
    const ctx = {
        saveType,
        saveDc,
        dcSuccess,
        damageType,
        damageExpression,
        totalDamage,
        rolls,
        modifier,
        playerName,
        featureName,
        campaignName,
        playerStats,
        ignoreResistance,
        results,
        playerPrompts,
    };

    for (const targetName of selectedTargets) {
        const target = combatSummary.creatures.find(c => c.name === targetName);
        if (!target) continue;

        const isNpc = !targetName.startsWith('player-') || target.type === 'npc';

        if (isNpc) {
            await processRadianceNpcTarget(combatSummary, target, targetName, ctx);
        } else {
            await promptRadiancePlayerTarget(targetName, ctx);
        }
    }

    // Save combat summary and notify
    if (combatSummary) {
        storage.set('combatSummary', combatSummary, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    const playerCount = playerPrompts.length;

    // Build detailed results HTML for popup
    const resultsHtml = buildRadianceResultsHtml({ results, playerCount, featureName, saveType, saveDc, dcSuccess, damageExpression, totalDamage, damageType });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: resultsHtml,
            automation: auto,
            results,
        },
    };
}
