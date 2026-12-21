import { createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { sendDeathSavePrompt } from '../../../combat/conditions/savePromptService.js';
import utils from '../../../ui/utils.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { isRageActive } from '../../../shared/isRageActive.js';

function barbarianLevelOf(playerStats) {
    return playerStats.class?.class_levels?.find(cl => cl.name === 'Barbarian')?.level || playerStats.level || 1;
}

function evaluateHealExpression(expression, playerStats) {
    if (typeof expression === 'number') return expression;
    if (!expression) return playerStats.barbarianLevel || playerStats.level || 1;

    const match = String(expression).match(/2\s*\*\s*barbarian_level/i);
    if (match) {
        return 2 * barbarianLevelOf(playerStats);
    }

    const numericMatch = String(expression).match(/^(\d+)\s*\*\s*(\w+)$/);
    if (numericMatch) {
        const multiplier = parseInt(numericMatch[1], 10);
        const field = numericMatch[2].toLowerCase();
        if (field === 'barbarian_level') return multiplier * barbarianLevelOf(playerStats);
        if (field === 'level') return multiplier * (playerStats.level || 1);
        // fixpass#422: the generic regex accepts ANY '<n> * <word>', so an
        // unresolvable field must NOT silently heal multiplier×0 — at 0 HP that
        // writes currentHitPoints 0, logs "sets Hit Points to 0" and spends the
        // use. Loud error + the SAME fallback a genuinely unparseable expression
        // takes below (no-fallback constitution: loud honest path beats silent 0).
        console.error(`[reactionSaveHeal] Unknown heal-expression field "${field}" in "${expression}" — falling back to player level.`);
    }

    // fixpass#424 (#1399 sibling idiom — relentlessRageService.js:46-48): a
    // STRING-numeric expression ('1' — the lawful drop-to-1 literal) is the
    // EXACT value, NOT the level fallback; a level-5 character previously
    // healed 5. The JSON-number early return at the top already grants exact
    // numbers — this extends the same law to the string shape (no overlap with
    // the regex branches above: any '<n> * <word>' string is NaN under
    // Number(), so it still takes the console.error + fallback path).
    const numericLiteral = Number(String(expression));
    if (Number.isFinite(numericLiteral)) return numericLiteral;

    return playerStats.level || 1;
}

function getPlayersLastKnownHp(cs, playerName, campaignName) {
    const playerCreature = cs.creatures?.find(c => c.name === playerName || c.name.startsWith(playerName + ' '));
    if (playerCreature?.type === 'player') {
        return getRuntimeValue(playerName, 'currentHitPoints', campaignName) ?? 0;
    }
    return playerCreature?.currentHp ?? 0;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Relentless Rage';
    const saveType = auto.saveType || 'CON';

    const rawBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(rawBuffs) ? rawBuffs : [];
    const rageActive = isRageActive(activeBuffs);
    if (!rageActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: 'Rage is not active. Relentless Rage requires an active Rage.',
                automation: auto,
            },
        };
    }

    const cs = await getCombatContext(campaignName);
    if (!cs) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: 'No combat active.',
                automation: auto,
            },
        };
    }

    const playerHp = getPlayersLastKnownHp(cs, playerName, campaignName);

    if (playerHp > 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${playerName} is not at 0 Hit Points.`,
                automation: auto,
            },
        };
    }

    const usesKey = getRuntimeUsesKey(featureName);
    const storedUses = getRuntimeValue(playerName, usesKey);
    const currentUses = Number(storedUses ?? 0);

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE B lane 6 —
    // the ESCALATING-DC lane): a corrupt stored bucket coerces to NaN, and
    // this handler has NO zero gate — the NaN would flow straight into the
    // DC scaling below (saveDc = baseDc + NaN × scaling = a FABRICATED NaN
    // save DC reaching the prompt) and into the commit-time `currentUses + 1`
    // write (NaN+1 = NaN wiping the escalation ladder). The default leg is
    // the literal 0 — provably finite — so non-finite can ONLY be a corrupt
    // stored bucket: the BARE single-operand form applies (the
    // useLoggedDiceRollSaves gloriousDefenseUses twin is the same shape).
    // The guard sits BEFORE the DC scaling: a corrupt face refuses with a
    // defect-naming popup, ZERO writes, NO save prompt (no NaN DC ever
    // reaches it), no log row (developer guard — a corrupt store is NOT an
    // exhaustion face). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error(`[reactionSaveHeal] Refusing ${featureName} — stored ${usesKey} bucket is not a finite number:`, playerName, storedUses);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    // No uses cap: the disk automation block declares no uses/usesMax — the
    // feature text makes the escalating DC the only limiter ("Each time you use
    // this feature after the first, the DC increases by 5. When you finish a
    // short or long rest, the DC resets to 10."), and the uses key re-arms on
    // either rest. (The former hardcoded maxUses=1 gate refused every repeat
    // and made dcScaling dead — removed with the fix.)
    const baseDc = auto.saveDc || 10;
    const scaling = auto.dcScaling || 0;
    const saveDc = baseDc + (currentUses * scaling);

    const { promptId } = createSaveListener(campaignName, {
        targetName: playerName,
        saveType: saveType,
        saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${featureName} triggered — ${playerName} must make ${saveType} save (DC ${saveDc})`,
        source: featureName,
        promptId,
    }).catch((e) => { console.error("[reactionSaveHeal] Error:", e); });

    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;

        const healAmount = evaluateHealExpression(auto.healExpression, playerStats);
        const saveRoll = event.detail.roll;
        const saveBonus = event.detail.saveBonus;
        const saveTotal = event.detail.total;

        if (event.detail.success) {
            // maxHp for the hp_change row — read from the runtime 'hitPoints'
            // bucket exactly like the B3-11 interceptor twin and the #831/#832
            // siblings (the bucket is the authority, not the combat-summary
            // row). Absent bucket = corrupt store: refuse loudly BEFORE any
            // write — named console.error, zero writes, no row, no uses bump
            // (this file's guard idiom; the no-fallback law forbids
            // fabricating a maxHp for the row).
            const storedMaxHp = getRuntimeValue(playerName, 'hitPoints', campaignName);
            if (storedMaxHp == null) {
                console.error(`[reactionSaveHeal] Refusing resurrection commit — hitPoints not found for ${playerName} in ${campaignName}`);
                return;
            }
            const maxHp = storedMaxHp;

            await setRuntimeValue(playerName, 'currentHitPoints', healAmount, campaignName);

            // Coherent stabilization (owner ruling 2026-12-20 WAVE 80 #15
            // fix-#2-only — the sibling's exact shape, the B3-11 interceptor
            // twin relentlessRageService.js:233-241 + the RE/Death Ward
            // writers): a save-gated death-prevention crossing clears the FULL
            // death bucket — without this, a stale death-save track survived
            // when this reaction saved the character (the only gameplay-visible
            // gap; drops to 0 again inherited the old track). Clears land only
            // AFTER the HP write commits. Gap (1) max-HP cap stays book-faithful
            // (2024 "HP becomes 2× barbarian level" is uncapped BY THE BOOK;
            // 2014 "drop to 1" never exceeds) and gap (3) listener teardown is
            // inert — BOTH left untouched per the ruling.
            await setRuntimeValue(playerName, 'deathSaves', [false, false, false], campaignName);
            await setRuntimeValue(playerName, 'deathFailures', [false, false, false], campaignName);
            await setRuntimeValue(playerName, 'isDead', 0, campaignName);

            const rawConditions = getRuntimeValue(playerName, 'activeConditions', campaignName);
            const conditions = rawConditions || [];
            const filtered = conditions.filter(c => String(c).toLowerCase() !== 'unconscious');
            await setRuntimeValue(playerName, 'activeConditions', filtered, campaignName);

            // Log-family parity + W11(a) stamp (owner ruling 2026-12-20 BATCH 3
            // B3-11 — reaction-lane TWIN): this save-SUCCESS row is a
            // save-gated death-prevention HP change (manual use at 0 HP — the
            // playerHp > 0 gate above), so it rides the hp_change resurrection
            // family exactly like the interceptor twin and the Undying
            // Sentinel/Last Stand siblings (resurrection is audit/display-only
            // — no logic branch reads it; HpChangeEntry dove/badge face).
            // SAVE-GATE SEMANTICS: unlike the siblings' AUTOMATIC intercepts,
            // this crossing is save-gated — the row lands only on a successful
            // save, and the saveRoll/saveBonus/saveTotal/saveDc/saveResult
            // bytes below record that gate (the trigger + failure rows stay
            // ability_use — no HP change on those legs).
            // Sign stamp (owner ruling 2026-12-20 B3-5, healingRoll.js law):
            // isHealing mirrors the delta sign — never claimed beside a
            // non-heal.
            addEntry(campaignName, {
                type: 'hp_change',
                targetName: playerName,
                delta: healAmount,
                currentHp: healAmount,
                maxHp: maxHp,
                isHealing: healAmount > 0,
                isUnconscious: false,
                sourceName: featureName,
                resurrection: true,
                saveRoll,
                saveBonus,
                saveTotal,
                saveDc,
                saveResult: 'success',
            }).catch((e) => { console.error("[reactionSaveHeal] Error:", e); });

            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
        } else {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: featureName,
                description: `${playerName} failed ${saveType} save. ${featureName} did not activate.`,
                saveRoll,
                saveBonus,
                saveTotal,
                saveDc,
                saveResult: 'failure',
                source: featureName,
            }).catch((e) => { console.error("[reactionSaveHeal] Error:", e); });

            const currentHp = getRuntimeValue(playerName, 'currentHitPoints', campaignName);
            if (currentHp != null && Number(currentHp) <= 0) {
                const deathSavePromptId = utils.guid();
                sendDeathSavePrompt(campaignName, {
                    promptId: deathSavePromptId,
                    targetName: playerName,
                });

                const handleDeathSaveResult = (deathEvent) => {
                    if (deathEvent.detail?.promptId !== deathSavePromptId) return;
                    window.removeEventListener('death-save-result', handleDeathSaveResult);

                    const dsResult = deathEvent.detail;
                    const currentSaves = getRuntimeValue(playerName, 'deathSaves', campaignName) || [false, false, false];
                    const currentFailures = getRuntimeValue(playerName, 'deathFailures', campaignName) || [false, false, false];

                    let newSaves = [...currentSaves];
                    let newFailures = [...currentFailures];

                    if (dsResult.isNat20) {
                        newSaves = [false, false, false];
                        newFailures = [false, false, false];
                        setRuntimeValue(playerName, 'currentHitPoints', 1, campaignName);
                    } else if (dsResult.success) {
                        const firstEmpty = newSaves.indexOf(false);
                        if (firstEmpty !== -1) newSaves[firstEmpty] = true;
                    } else {
                        const failMultiplier = dsResult.isNat1 ? 2 : 1;
                        for (let i = 0; i < failMultiplier; i++) {
                            const firstEmpty = newFailures.indexOf(false);
                            if (firstEmpty !== -1) newFailures[firstEmpty] = true;
                        }
                    }

                    setRuntimeValue(playerName, 'deathSaves', newSaves, campaignName);
                    setRuntimeValue(playerName, 'deathFailures', newFailures, campaignName);

                    addEntry(campaignName, {
                        type: 'death_save',
                        characterName: playerName,
                        roll: dsResult.roll,
                        isNatural20: dsResult.isNat20,
                        isNatural1: dsResult.isNat1,
                        // #1400 sibling idiom (relentlessRageService): the log matches the
                        // slot machine's boolean decision — the dispatcher always sets boolean
                        // success, so the former result==='nat20'/'stable' fallback was dead.
                        success: dsResult.success === true,
                    }).catch((e) => { console.error("[reactionSaveHeal] Error:", e); });
                };

                window.addEventListener('death-save-result', handleDeathSaveResult);
            }
        }

        await setRuntimeValue(playerName, usesKey, currentUses + 1, campaignName);

        window.removeEventListener('save-result', handleSaveResult);
    };

    window.addEventListener('save-result', handleSaveResult);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            targetName: playerName,
            description: `${playerName} must make a ${saveType} saving throw (DC ${saveDc}).`,
            automation: auto,
        },
    };
}
