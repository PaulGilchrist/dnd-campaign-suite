
import React from 'react'
import { getRuntimeValue, setRuntimeValue, useRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js'
import useTrackedResource from '../../../../hooks/runtime/useTrackedResource.js'
import { addEntry } from '../../../../services/ui/logService.js'
import { getCombatContext } from '../../../../services/rules/combat/damageUtils.js'
import { applyHealingToTarget } from '../../../../services/rules/combat/applyHealing.js'
import { healTargetIsDead } from '../../../../services/shared/hpModifier.js'
import { reanchorTargetsToLiveBoard } from '../../../../services/automation/handlers/healing/liveTargetHp.js'
import { CONDITIONS } from '../../../../services/combat/conditions/conditionUtils.js'
import utils from '../../../../services/ui/utils.js'
import SecondaryTargetModal from '../shared/SecondaryTargetModal.jsx'
import { resolveChannelDivinityCharges } from '../../../../services/automation/handlers/healing/healingPoolHandler.js'
import '../../CharSheet.css'

function conditionMatches(c, targetCondition) {
    return (typeof c === 'string' ? c.toLowerCase() : '').trim() === (typeof targetCondition === 'string' ? targetCondition.toLowerCase() : '').trim();
}

function mergeConditionKeys(runtimeConditions, creatureConditions) {
    const csKeys = creatureConditions.map(c => c.key);
    const seen = new Set(runtimeConditions.map(c => String(c).toLowerCase()));
    const merged = [...runtimeConditions];
    for (const key of csKeys) {
        if (!seen.has(key.toLowerCase())) {
            merged.push(key);
            seen.add(key.toLowerCase());
        }
    }
    return merged;
}

function resolveConditionKey(name) {
    const lower = typeof name === 'string' ? name.toLowerCase().trim() : '';
    for (const c of CONDITIONS) {
        if (c.key.toLowerCase() === lower || c.label.toLowerCase() === lower) {
            return c.key;
        }
    }
    return typeof name === 'string' ? lower : name;
}

function conditionLabel(name) {
    const key = resolveConditionKey(name);
    for (const c of CONDITIONS) {
        if (c.key === key) return c.label;
    }
    return name;
}

function ConditionCureSections({ hasRestoringTouch, curableEntries, selectedConditions, toggleCondition, applyBatchCure, applyCure, safePool, batchTotalCost, resolvedTargetName, cureCost, alsoCures, cureRefusal }) {
    return (
        <>
            {hasRestoringTouch && curableEntries.length > 0 && (
                <div className="short-rest-section">
                    <h4>Cure Conditions ({cureCost} HP each)</h4>
                    <p>Select conditions affecting {resolvedTargetName} to cure:</p>
                    <div className="healing-cure-options">
                        {curableEntries.map((entry) => {
                            const isSelected = selectedConditions.includes(entry.key);
                            return (
                                <button
                                    key={entry.key}
                                    className={`char-btn ct-btn${isSelected ? ' cure-btn-active' : ''}`}
                                    onClick={() => toggleCondition(entry.key)}
                                >
                                    <i className={`fa-solid fa-${isSelected ? 'check-circle' : 'circle'}`}></i> {entry.label}
                                </button>
                            );
                        })}
                    </div>
                    <div className="short-rest-dice-row">
                        <button
                            className="char-btn ct-btn ct-btn-primary"
                            onClick={applyBatchCure}
                            disabled={selectedConditions.length === 0 || safePool < batchTotalCost}
                        >
                            <i className="fas fa-shield-alt"></i> Cure Selected ({selectedConditions.length} for {batchTotalCost} HP)
                        </button>
                        {selectedConditions.length > 0 && safePool >= batchTotalCost && (
                            <span className="short-rest-total">
                                Pool after: {safePool - batchTotalCost} HP
                            </span>
                        )}
                        {selectedConditions.length > 0 && safePool < batchTotalCost && (
                            <span className="short-rest-total short-rest-warning">
                                Not enough pool! Need {batchTotalCost - safePool} more HP
                            </span>
                        )}
                    </div>
                </div>
            )}

            {/* Single-cure tier (no Restoring Touch): renders the SAME
                target-filtered curableEntries as the batch tier — an alsoCures
                entry the target doesn't actually have never renders (it could
                only cost pool HP for nothing and log a fake `condition broken`
                row). Keys are deduped + labels catalog-cased inside
                buildCurableEntries. */}
            {!hasRestoringTouch && alsoCures && alsoCures.length > 0 && curableEntries.length > 0 && (
                <div className="short-rest-section">
                    <h4>Cure Conditions ({cureCost} HP each)</h4>
                    <div className="short-rest-dice-row">
                        {curableEntries.map((entry) => (
                            <button key={entry.key} className="char-btn ct-btn" onClick={() => applyCure(entry.key)} disabled={safePool < cureCost}>
                                <i className="fas fa-shield-alt"></i> {entry.label}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {/* Sibling of the section (not inside it): after a refusal the
                re-render filters the whole section away — the note must still
                surface why nothing happened. */}
            {cureRefusal && (
                <p className="healing-restriction-note">{cureRefusal}</p>
            )}
        </>
    );
}

function HealingApplySection({ resolvedTargetName, targetCurrentHp, targetMaxHp, bloodiedOnly, isTargetBloodied, safePool, healAmount, setHealAmount, noHealCapacity, healRefusal, applyHeal }) {
    return (
        <div className="short-rest-section">
            <h4>Heal — {resolvedTargetName} ({targetCurrentHp} / {targetMaxHp} HP){bloodiedOnly && <span className="bloodied-badge"> (Bloodied only)</span>}</h4>
            <div className="short-rest-dice-row">
                <label>
                    Amount:
                    <input
                        type="number"
                        min="0"
                        max={safePool}
                        value={Math.min(healAmount, safePool)}
                        onChange={(e) => {
                            const raw = Number(e.target.value);
                            setHealAmount(raw >= 0 ? raw : 0);
                        }}
                        className="healing-amount-input"
                    />
                </label>
                <button className="char-btn ct-btn ct-btn-primary" onClick={applyHeal} disabled={safePool <= 0 || healAmount <= 0 || (bloodiedOnly && !isTargetBloodied) || noHealCapacity}>
                    <i className="fas fa-heart"></i> Apply Heal
                </button>
            </div>
            {bloodiedOnly && !isTargetBloodied && (
                <p className="healing-restriction-note">This feature can only heal Bloodied creatures (at half HP or less).</p>
            )}
            {/* Render-gate note + commit-time refusal note share one seam (the
                dice lane's noHealCapacity pattern / the f3950317c-615a7580a
                refusal copy family). This section never re-filters away, so an
                inside note is safe here. */}
            {(noHealCapacity || healRefusal) && (
                <p className="healing-restriction-note">{healRefusal || `${resolvedTargetName} is already at full HP. No pool spent.`}</p>
            )}
            {/* Amount-lane honesty (backlog 2026-11-14 IZ silent-clamp): the
                display above already clamps (value={Math.min(healAmount, safePool)},
                max={safePool}) — this note surfaces WHY a typed number changed
                instead of rewriting it invisibly. Shares the one note seam. */}
            {safePool > 0 && healAmount > safePool && (
                <p className="healing-restriction-note">
                    Amount clamped to the remaining pool of {safePool} HP.
                </p>
            )}
            {safePool <= 0 && (
                <p className="healing-restriction-note">
                    Healing pool exhausted — no HP left to spend, so Apply Heal is disabled until the pool recovers.
                </p>
            )}
        </div>
    );
}

// Target-current-HP resolution shared by render (header/gate) and commit.
// MUST be called at COMMIT time too, not only at render: a mounted modal never
// re-renders when another writer (tab/AI-referee) changes the target's bucket,
// so committing from the render closure can overwrite a HIGHER current HP with
// a stale + roll value (bug-healing-pool-dice-commit-stale-closure-damages-hp).
// Mirrors the commit-time getRuntimeValue re-read in hpModifier.modifyHitPoints.
function resolveTargetCurrentHp(combatSummary, resolvedTargetName, playerStats) {
    const creature = combatSummary?.creatures?.find(c => c.name === resolvedTargetName);
    if (creature) {
        if (creature.type === 'player') {
            const stored = getRuntimeValue(creature.name, 'currentHitPoints');
            if (stored != null && stored !== '') return Number(stored);
        } else {
            return creature.currentHp;
        }
    }
    const stored = getRuntimeValue(playerStats.name, 'currentHitPoints');
    return stored != null && stored !== '' ? Number(stored) : playerStats.hitPoints;
}

// Behavior-preserving extraction from applyHeal (the NaN-GATE family complexity
// ratchet, #360/#361 precedent — the per-directory baseline is NEVER raised): the
// commit-time fresh-HP/max resolution moved verbatim. Returns the board creature
// (null for the off-board/self lane) plus the freshly resolved current/max values.
function resolveFreshHealTarget(combatSummary, resolvedTargetName, playerStats, fallbackCurrentHp) {
    const targetCreature = combatSummary?.creatures?.find(c => c.name === resolvedTargetName);
    if (targetCreature) {
        const freshCurrentHp = resolveTargetCurrentHp(combatSummary, resolvedTargetName, playerStats);
        const targetMax = targetCreature.type === 'player'
            ? (getRuntimeValue(targetCreature.name, 'hitPoints') ?? 0)
            : targetCreature.maxHp;
        return { targetCreature, freshCurrentHp, targetMax };
    }
    const stored = getRuntimeValue(resolvedTargetName, 'currentHitPoints');
    const freshCurrentHp = stored != null && stored !== '' ? Number(stored) : fallbackCurrentHp;
    return { targetCreature: null, freshCurrentHp, targetMax: playerStats.hitPoints };
}

function resolveHealCapacity(targetMaxHp, targetCurrentHp, accumulatedTotal) {
    if (targetMaxHp <= 0) return null; // HP truth unavailable — keep the roll gate open
    return Math.max(0, targetMaxHp - targetCurrentHp - accumulatedTotal);
}

function resolveRestorableTotal(targetMaxHp, targetCurrentHp, accumulatedTotal) {
    if (targetMaxHp <= 0) return accumulatedTotal;
    return Math.min(accumulatedTotal, Math.max(0, targetMaxHp - targetCurrentHp));
}

function resolveDiceActualHeal(targetMax, targetCurrentHp, newHp, accumulatedTotal) {
    if (targetMax <= 0) return accumulatedTotal; // HP truth unavailable — legacy fallback
    return Math.max(0, newHp - targetCurrentHp);
}

function HealingDiceSection({ resolvedTargetName, targetCurrentHp, targetMaxHp, effectiveMaxDicePerUse, safePool, rolledFaces, restorableTotal, noHealCapacity, dieType, applyDiceHeal }) {
    return (
        <div className="short-rest-section">
            <h4>Roll Dice — {resolvedTargetName} ({targetCurrentHp} / {targetMaxHp} HP){effectiveMaxDicePerUse < Infinity && <span className="bloodied-badge"> (Max {effectiveMaxDicePerUse} dice)</span>}</h4>
            <div className="short-rest-dice-row">
                <button className="char-btn ct-btn ct-btn-primary" onClick={applyDiceHeal} disabled={safePool <= 0 || (effectiveMaxDicePerUse < Infinity && rolledFaces.length >= effectiveMaxDicePerUse) || noHealCapacity}>
                    <i className="fas fa-dice"></i> Roll a d{dieType}
                </button>
            </div>
            {noHealCapacity && (
                <p className="healing-restriction-note">
                    {rolledFaces.length === 0
                        ? `${resolvedTargetName} is already at full HP. No die spent.`
                        : `These rolls already fill ${resolvedTargetName} to maximum HP — further dice would restore nothing.`}
                </p>
            )}
            {rolledFaces.length > 0 && (
                <div className="healing-roll-details healing-roll-details-spaced">
                    <span className="healing-formula">Rolled {rolledFaces.length}d{dieType}: </span>
                    <span className="healing-dice-rolled">{rolledFaces.join(' + ')}</span>
                    <span className="healing-total"> = <strong>{restorableTotal}</strong> HP to restore</span>
                    <div className="healing-roll-remaining">
                        Remaining: {safePool} dice
                    </div>
                </div>
            )}
        </div>
    );
}

function HealingLogSection({ log }) {
    return (
        <div className="short-rest-section">
            <h4>Log</h4>
            <div className="short-rest-roll-log">
                <table>
                    <thead>
                        <tr><th>Action</th><th>Target</th><th>Pool Used</th><th>Pool Left</th></tr>
                    </thead>
                    <tbody>
                        {log.map((entry, i) => (
                            <tr key={i}>
                                <td>{entry.action}</td>
                                <td>{entry.target}</td>
                                <td>{entry.amount}</td>
                                <td>{entry.poolAfter}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function HealingPoolMain({ loading, safePool, safeMax, isDicePool, dieType, resolvedTargetName, targetCurrentHp, targetMaxHp, bloodiedOnly, isTargetBloodied, healAmount, setHealAmount, noHealCapacity, healRefusal, applyHeal, effectiveMaxDicePerUse, rolledFaces, restorableTotal, applyDiceHeal, hasRestoringTouch, curableEntries, selectedConditions, toggleCondition, applyBatchCure, applyCure, batchTotalCost, cureCost, alsoCures, cureRefusal, log, handleClose, featureName }) {
    return (
        // Dialog semantics per the shared DeleteConfirmModal-class tier
        // (backlog 2026-11-10 HD, ShortRestModal bc409413d pattern): the existing
        // borrowed .short-rest-modal shell IS the dialog root — role + aria-modal
        // + aria-labelledby → its visible <h3> heading. The .short-rest-overlay
        // backdrop above it stays role-free, mirroring ShortRestModal.
        <div
            className="short-rest-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="healing-pool-modal-title"
        >
            <h3 id="healing-pool-modal-title"><i className="fas fa-hands-helping"></i> {featureName}</h3>

            {loading && (
                <div className="short-rest-section healing-loading-row">
                    <i className="fas fa-spinner fa-spin"></i> Loading...
                </div>
            )}

            {!loading && <>
            <div className="short-rest-section">
                <p>Pool: <b>{safePool}</b> / {safeMax} {isDicePool ? `d${dieType}` : 'HP'}</p>
            </div>

            {!isDicePool && (
                <HealingApplySection
                    resolvedTargetName={resolvedTargetName}
                    targetCurrentHp={targetCurrentHp}
                    targetMaxHp={targetMaxHp}
                    bloodiedOnly={bloodiedOnly}
                    isTargetBloodied={isTargetBloodied}
                    safePool={safePool}
                    healAmount={healAmount}
                    setHealAmount={setHealAmount}
                    noHealCapacity={noHealCapacity}
                    healRefusal={healRefusal}
                    applyHeal={applyHeal}
                />
            )}

            {isDicePool && (
                <HealingDiceSection
                    resolvedTargetName={resolvedTargetName}
                    targetCurrentHp={targetCurrentHp}
                    targetMaxHp={targetMaxHp}
                    effectiveMaxDicePerUse={effectiveMaxDicePerUse}
                    safePool={safePool}
                    rolledFaces={rolledFaces}
                    restorableTotal={restorableTotal}
                    noHealCapacity={noHealCapacity}
                    dieType={dieType}
                    applyDiceHeal={applyDiceHeal}
                />
            )}

            <ConditionCureSections
                hasRestoringTouch={hasRestoringTouch}
                curableEntries={curableEntries}
                selectedConditions={selectedConditions}
                toggleCondition={toggleCondition}
                applyBatchCure={applyBatchCure}
                applyCure={applyCure}
                safePool={safePool}
                batchTotalCost={batchTotalCost}
                resolvedTargetName={resolvedTargetName}
                cureCost={cureCost}
                alsoCures={alsoCures}
                cureRefusal={cureRefusal}
            />

            {log.length > 0 && <HealingLogSection log={log} />}

            <div className="short-rest-actions">
                <button className="char-btn ct-btn" onClick={handleClose}>
                    <i className="fa-solid fa-check"></i> Done
                </button>
            </div>
            </>}
        </div>
    );
}

function resolveHealingPoolResourceKey(resourceKeyProp, isDicePool, featureName) {
    return resourceKeyProp || (isDicePool ? featureName.toLowerCase().replace(/\s+/g, '') + 'Pool' : 'layOnHandsPool');
}

function buildCurableEntries(alsoCures, restoringTouchConditions, targetConditions) {
    const allCurableEntries = [...(alsoCures || []), ...(restoringTouchConditions || [])];
    // Dedupe by resolved key (an entry listed in both alsoCures and Restoring
    // Touch's cureConditions, or repeated there, renders one button/checkbox)
    // and keep only conditions the target actually has — both tiers render
    // exclusively from this filtered list.
    const seen = new Set();
    const entries = [];
    for (const name of allCurableEntries) {
        const entry = { key: resolveConditionKey(name), label: conditionLabel(name) };
        if (!entry.key || seen.has(entry.key)) continue;
        if (targetConditions.some(c => conditionMatches(c, entry.key))) {
            seen.add(entry.key);
            entries.push(entry);
        }
    }
    return entries;
}

// CHA contribution to the dice-per-use cap. Disk law (2024 classes.json —
// Celestial Patron "Healing Light", the ONLY maxDicePerUse authoring):
// "expending dice (max = Charisma modifier)". The canonical abilities ARRAY
// already carries the rules modifier as .bonus (abilityCalc:
// floor((totalScore - 10) / 2)) — read it, never re-derive it. The former
// `abilities?.CHA` object-read on the array always missed, and `|| 10` fed
// a fabricated score through a non-D&D floor((score - 1) / 2) — a constant
// cap of 4 for EVERY character (fixpass⚠#20). Absent-Charisma is loud (the
// lane's consumeChannelDivinity guard shape), never a silent fallback.
function computeCharismaMod(playerStats) {
    const charisma = playerStats.abilities?.find(a => a.name === 'Charisma');
    if (!charisma) {
        console.error(`[HealingPoolModal] ${playerStats.name} has no Charisma ability row — the dice-per-use cap is unresolved; rolls are disabled.`);
        return 0;
    }
    return charisma.bonus;
}

function resolveEffectivePoolMax(isDicePool, poolMaxProp, level) {
    if (isDicePool) return poolMaxProp;
    return 5 * (level || 1);
}

function resolveMaxDicePerUse(maxDicePerUseProp, playerStats) {
    return maxDicePerUseProp ? computeCharismaMod(playerStats) : Infinity;
}

function hasRestoringTouchRow(restoringTouchConditions) {
    return !!restoringTouchConditions && restoringTouchConditions.length > 0;
}

// Zero-heal refusal copy (bug-heal-lanes-revive-dead-creatures): the shared
// dead-target gate lands on the same zero-heal branch as the full-HP clamp
// when a picked ally died during the picker dwell — name the real cause,
// never the full-HP face. Hoisted module-scope so the commit handler stays
// within the complexity budget (mirror the resolve* helpers above).
function zeroHealPoolRefusalCopy(combatSummary, resolvedTargetName, campaignName) {
    return healTargetIsDead(combatSummary, resolvedTargetName, campaignName)
        ? `${resolvedTargetName} is dead — healing does not revive the dead. No pool spent.`
        : `${resolvedTargetName} is already at full HP. No pool spent.`;
}

function HealingPoolModal({ playerStats, campaignName, name: featureName = 'Lay On Hands', poolMax: poolMaxProp = 0, _poolExpression, isDicePool = false, dieType = null, resourceKey: resourceKeyProp, alsoCures, cureCost, restoringTouchConditions, bloodiedOnly = false, maxDicePerUse: maxDicePerUseProp = '', creatureTargets, resourceCost = '', onClose }) {
    const effectivePoolMax = resolveEffectivePoolMax(isDicePool, poolMaxProp, playerStats.level);
    const effectiveResourceKey = resolveHealingPoolResourceKey(resourceKeyProp, isDicePool, featureName);

    const { current: poolRemaining, max: poolMaxFromHook, update: setPoolRemaining } = useTrackedResource({
        storageKey: effectiveResourceKey,
        playerName: playerStats.name,
        maxGetter: () => effectivePoolMax,
        deps: [playerStats, isDicePool ? poolMaxProp : playerStats.level],
        campaignName,
        playerStats
    });
    const [healAmount, setHealAmount] = React.useState(1);
    const [log, setLog] = React.useState([]);
    const [selectedConditions, setSelectedConditions] = React.useState([]);
    const [combatSummary, setCombatSummary] = React.useState(null);
    const [loading, setLoading] = React.useState(true);
    const [accumulatedTotal, setAccumulatedTotal] = React.useState(0);
    const [rolledFaces, setRolledFaces] = React.useState([]);
    const [selectedTargetName, setSelectedTargetName] = React.useState(null);
    const [cureRefusal, setCureRefusal] = React.useState(null);
    const [healRefusal, setHealRefusal] = React.useState(null);
    const [showTargetSelection, setShowTargetSelection] = React.useState(!!(creatureTargets && creatureTargets.length > 1));

    const effectiveMaxDicePerUse = resolveMaxDicePerUse(maxDicePerUseProp, playerStats);

    const safePool = Number(poolRemaining) || 0;
    const safeMax = Number(poolMaxFromHook) || 0;

    const channelDivinityConsumedRef = React.useRef(false);

    const consumeChannelDivinity = () => {
        if (resourceCost !== 'channel_divinity' || channelDivinityConsumedRef.current) return;
        channelDivinityConsumedRef.current = true;

        const { currentCharges, maxCharges } = resolveChannelDivinityCharges(playerStats);
        if (currentCharges <= 0) {
            console.error(`[HealingPoolModal] ${playerStats.name} has no Channel Divinity charges to expend for ${featureName}.`);
            return;
        }

        const newCharges = currentCharges - 1;
        setRuntimeValue(playerStats.name, 'channelDivinityCharges', newCharges, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: featureName,
            description: `${playerStats.name} expended 1 Channel Divinity to use ${featureName} (${newCharges}/${maxCharges} remaining).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[HealingPoolModal] Channel Divinity log error:", e); });
    };

    React.useEffect(() => {
        setLoading(true);
        getCombatContext(campaignName).then(cs => {
            if (cs) setCombatSummary(cs);
            setLoading(false);
        });
    }, [campaignName]);

    const handleTargetSelected = (targetName) => {
        setSelectedTargetName(targetName);
        setShowTargetSelection(false);
    };

    const handleTargetSkip = () => {
        setSelectedTargetName(playerStats.name);
        setShowTargetSelection(false);
    };

    const resolvedTargetName = selectedTargetName || playerStats.name;

    // Display echo subscription (improve heal-modal-live-hp-echo): the header,
    // capacity gate and bloodied badge below all resolve HP via
    // resolveTargetCurrentHp — an imperative getRuntimeValue read that only
    // re-runs when the modal re-renders, so an external bucket write mid-dwell
    // left `100 / 143` on screen until reopen. Subscribing here makes every
    // target-bucket SSE echo re-render the modal and re-resolve the display.
    // Display-only: the return values are deliberately unused (the single HP
    // truth stays resolveTargetCurrentHp) and this path writes nothing; the
    // commit-time re-reads (88daae2be) remain the integrity gate.
    useRuntimeValue(resolvedTargetName, 'currentHitPoints', campaignName)
    useRuntimeValue(resolvedTargetName, 'hitPoints', campaignName)
    // Same wake seam for the Cure Conditions sections (both tiers, backlog
    // 2026-11-14 HZ cure-conditions-echo): targetConditions below is an
    // imperative getRuntimeValue read feeding buildCurableEntries, so without
    // this subscription the sections snapshotted the bucket at open — an
    // externally applied condition stayed invisible mid-dwell and an
    // externally cured one left a stale clickable button. Subscribing re-runs
    // getTargetConditions on every activeConditions echo; the selection-
    // pruning effect keeps selectedConditions in step with the live entries.
    useRuntimeValue(resolvedTargetName, 'activeConditions', campaignName)

    const targetMaxHp = (() => {
        const creature = combatSummary?.creatures?.find(c => c.name === resolvedTargetName);
        if (creature) {
            return creature.type === 'player' ? (getRuntimeValue(creature.name, 'hitPoints') ?? 0) : creature.maxHp;
        }
        return playerStats.hitPoints;
    })();
    const targetCurrentHp = resolveTargetCurrentHp(combatSummary, resolvedTargetName, playerStats);

    const isTargetBloodied = targetCurrentHp > 0 && targetCurrentHp <= Math.floor(targetMaxHp / 2);

    // Heal-lane honesty (both lanes): how much of the pending rolls/requested
    // amount can actually restore HP (null = HP truth unknown, gate stays
    // open). The "N HP to restore" copy is clamped so it can never promise
    // restoration the commit cannot deliver.
    const healCapacity = resolveHealCapacity(targetMaxHp, targetCurrentHp, accumulatedTotal);
    const noHealCapacity = healCapacity === 0;
    const restorableTotal = resolveRestorableTotal(targetMaxHp, targetCurrentHp, accumulatedTotal);

    const getTargetConditions = React.useCallback(() => {
        const runtimeConditions = getRuntimeValue(resolvedTargetName, 'activeConditions') || [];

        if (combatSummary) {
            try {
                const creature = combatSummary.creatures?.find(c => utils.getName(c.name) === utils.getName(resolvedTargetName));
                if (creature && Array.isArray(creature.conditions)) {
                    return mergeConditionKeys(runtimeConditions, creature.conditions);
                }
            } catch { /* ignore */ }
        }

        return runtimeConditions;
    }, [resolvedTargetName, combatSummary]);

    const targetConditions = getTargetConditions();
    const curableEntries = buildCurableEntries(alsoCures, restoringTouchConditions, targetConditions);

    const hasRestoringTouch = hasRestoringTouchRow(restoringTouchConditions);

    React.useEffect(() => {
        const validKeys = new Set(curableEntries.map(e => e.key));
        setSelectedConditions(prev => {
            const valid = prev.filter(k => validKeys.has(k));
            return valid.length === prev.length ? prev : valid;
        });
    }, [curableEntries]);

    const toggleCondition = (conditionKey) => {
        setSelectedConditions(prev =>
            prev.includes(conditionKey)
                ? prev.filter(c => c !== conditionKey)
                : [...prev, conditionKey]
        );
    };

    const applyHeal = () => {
        const requested = Math.min(healAmount, safePool);
        if (requested <= 0) return;

        // Integrity: re-read the target's live HP at COMMIT time — the modal
        // dwells open across external bucket writes. Same honesty law as the
        // dice commit (88daae2be), the HoH pre-spend gate (f3950317c) and the
        // single-cure refusal (615a7580a): a heal that can restore nothing
        // costs zero pool, writes zero HP and logs zero audit row.
        const { targetCreature, freshCurrentHp, targetMax } = resolveFreshHealTarget(combatSummary, resolvedTargetName, playerStats, targetCurrentHp);
        // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
        // corrupt currentHitPoints bucket coerces to NaN through the stored-truth
        // selectors above (they only catch null/''); the capacity gate below
        // (`amount <= 0`) is an ordering comparison NaN PASSES (NaN <= 0 is false),
        // and the off-board commit's Math.min(targetMax, NaN + amount) RETURNS NaN →
        // NaN written to currentHitPoints. Refuse loudly naming the defect with the
        // lane's own refusal shape (setHealRefusal + return — zero writes, zero pool
        // spent, zero log rows), no W13=A refusal row. Covers BOTH lanes below (the
        // on-board applyHealingToTarget route included — earliest choke point).
        // Finite faces (numeric strings included) are untouched.
        if (!Number.isFinite(freshCurrentHp)) {
            console.error('[HealingPoolModal] Refusing heal — stored currentHitPoints bucket is not a finite number:', resolvedTargetName, freshCurrentHp);
            setHealRefusal(`${resolvedTargetName}'s stored HP is invalid — heal refused, no pool spent.`);
            return;
        }
        // Unknown HP truth (max <= 0) keeps the gate open — same stance as resolveHealCapacity.
        const amount = targetMax > 0 ? Math.min(requested, Math.max(0, targetMax - freshCurrentHp)) : requested;
        if (amount <= 0) {
            setHealRefusal(`${resolvedTargetName} is already at full HP. No pool spent.`);
            return;
        }
        setHealRefusal(null);

        if (targetCreature && combatSummary) {
            const result = applyHealingToTarget(combatSummary, resolvedTargetName, amount, campaignName);
            // The engine re-reads and clamps at its own commit — its delta is the
            // ground truth for what restored. Losing the race to another writer
            // between the capacity check and this call must still charge and log
            // only the HP that really restored (zero → charged-with-no-ledger fix).
            const actualHeal = result ? result.actualHeal : 0;
            if (actualHeal <= 0) {
                setHealRefusal(zeroHealPoolRefusalCopy(combatSummary, resolvedTargetName, campaignName));
                return;
            }
            consumeChannelDivinity();
            const newPool = safePool - actualHeal;
            setPoolRemaining(newPool);
            addEntry(campaignName, {
                type: 'healing_pool',
                sourceName: playerStats.name,
                featureName,
                targetName: resolvedTargetName,
                amount: actualHeal,
                poolAfter: newPool,
            }).catch((e) => { console.error("[HealingPoolModal] Error:", e); });
            setLog(prev => [...prev, { action: 'Heal', target: resolvedTargetName, amount: actualHeal, poolAfter: newPool }]);
            setHealAmount(Math.min(healAmount, newPool));
        } else {
            // Off-board/self lane writes the bucket itself; `amount` is already
            // clamped to the fresh capacity, so newHp never exceeds the maximum
            // nor drops below the freshly-read current HP.
            consumeChannelDivinity();
            const newHp = Math.min(targetMax, freshCurrentHp + amount);
            setRuntimeValue(resolvedTargetName, 'currentHitPoints', newHp, campaignName);
            const newPool = safePool - amount;
            setPoolRemaining(newPool);
            addEntry(campaignName, {
                type: 'healing_pool',
                sourceName: playerStats.name,
                featureName,
                targetName: resolvedTargetName,
                amount,
                poolAfter: newPool,
            }).catch((e) => { console.error("[HealingPoolModal] Error:", e); });
            setLog(prev => [...prev, { action: 'Heal', target: resolvedTargetName, amount, poolAfter: newPool }]);
            setHealAmount(Math.min(healAmount, newPool));
        }
    };

    const applyDiceHeal = () => {
        if (safePool <= 0) return;
        if (effectiveMaxDicePerUse < Infinity && rolledFaces.length >= effectiveMaxDicePerUse) return;
        if (noHealCapacity) return;

        // Validate-first guard (B5-13 no-fallback family — the B7-A residual
        // wave's filed NaN face): a non-integer dieType rides into
        // Math.floor(Math.random() * dieType) → NaN roll faces that poison the
        // accumulated total, the "HP to restore" copy and the commit log rows
        // (NaN passes `<= 0` gates and fails `> 0` gates — the asymmetry the
        // HP-bucket guards name). Disk law: every dice-pool producer authors an
        // integer die (2024 Healing Light dieType 6; the NdN-expression rows
        // parse to integers), so integer strictness IS the contract — a numeric
        // string is still corrupt, never coerced through. Refuse loudly naming
        // the defect, ZERO writes (the guard sits BEFORE consumeChannelDivinity),
        // the roll never fires. No refusal note rides here — the dice lane
        // renders none (the commit-time refund refusal below is the same stance).
        if (!Number.isInteger(dieType) || dieType <= 0) {
            console.error('[HealingPoolModal] Refusing dice roll — dieType is not a finite positive integer:', dieType);
            return;
        }

        consumeChannelDivinity();
        const roll = Math.floor(Math.random() * dieType) + 1;
        const newPool = safePool - 1;
        setPoolRemaining(newPool);

        const newFaces = [...rolledFaces, roll];
        const newTotal = accumulatedTotal + roll;
        setRolledFaces(newFaces);
        setAccumulatedTotal(newTotal);
    };

    const applyAccumulatedHealing = React.useCallback(() => {
        if (accumulatedTotal <= 0) return;

        let newPool = safePool;

        const targetCreature = combatSummary?.creatures?.find(c => c.name === resolvedTargetName);
        const targetMax = targetCreature ? (targetCreature.type === 'player' ? (getRuntimeValue(targetCreature.name, 'hitPoints') ?? 0) : targetCreature.maxHp) : playerStats.hitPoints;
        // Integrity: re-read the target's CURRENT HP at commit time — the modal can
        // dwell open across external bucket writes, and committing from the render
        // closure turned a "heal" into silent HP LOSS (stale 100 + rolls overwrote a
        // bucket another tab had already filled to max).
        const freshCurrentHp = resolveTargetCurrentHp(combatSummary, resolvedTargetName, playerStats);
        // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
        // corrupt currentHitPoints bucket coerces to NaN; with an unresolvable max
        // (targetMax <= 0) resolveDiceActualHeal returns the FINITE accumulatedTotal,
        // the `actualHeal > 0` gate below then PASSES, and the commit's
        // Math.min(targetMax, NaN + total) RETURNS NaN → NaN written to
        // currentHitPoints. Refuse loudly naming the defect + refund the dice (the
        // lane's own "dice that restore nothing" shape — pool returned, dice state
        // reset, ZERO writes, zero log rows), no W13=A refusal row. Finite faces
        // (numeric strings included) are untouched.
        if (!Number.isFinite(freshCurrentHp)) {
            console.error('[HealingPoolModal] Refusing dice heal — stored currentHitPoints bucket is not a finite number:', resolvedTargetName, freshCurrentHp);
            setPoolRemaining(safePool + rolledFaces.length);
            setAccumulatedTotal(0);
            setRolledFaces([]);
            return;
        }
        const newHp = Math.min(targetMax, freshCurrentHp + accumulatedTotal);
        const actualHeal = resolveDiceActualHeal(targetMax, freshCurrentHp, newHp, accumulatedTotal);
        // Ledger honesty mirroring the amount lane's `result.actualHeal` and the monk
        // lane's "Already at full HP … No use spent." refusal: only the HP that really
        // restores is written and logged, and dice that can restore nothing (target
        // filled by another tab after the rolls) are returned to the pool.
        if (actualHeal > 0) {
            setRuntimeValue(resolvedTargetName, 'currentHitPoints', newHp, campaignName);
        } else {
            newPool = safePool + rolledFaces.length;
            setPoolRemaining(newPool);
        }
        addEntry(campaignName, {
            type: 'healing_pool',
            sourceName: playerStats.name,
            featureName,
            targetName: resolvedTargetName,
            amount: actualHeal,
            diceUsed: rolledFaces.length,
            dieType: dieType,
            rolls: rolledFaces,
            poolAfter: newPool,
        }).catch((e) => { console.error("[HealingPoolModal] Error:", e); });
        setLog(prev => [...prev, {
            action: `Roll ${rolledFaces.length}d${dieType}`,
            target: resolvedTargetName,
            amount: actualHeal,
            poolAfter: newPool,
            rolls: rolledFaces.join(' + ')
        }]);
        setAccumulatedTotal(0);
        setRolledFaces([]);
    }, [accumulatedTotal, safePool, rolledFaces, playerStats, campaignName, featureName, dieType, resolvedTargetName, combatSummary, setPoolRemaining]);

    const handleClose = () => {
        if (isDicePool && accumulatedTotal > 0) {
            applyAccumulatedHealing();
        }
        onClose();
    };

    const applyCure = (condition) => {
        if (safePool < cureCost) return;

        // Integrity: re-read the live bucket at commit time and refuse when the
        // target doesn't actually have the condition — the render filter above
        // can go stale while the modal dwells (another tab cured it). Same
        // honesty law as the HoH pre-spend refusal (f3950317c): a cure that
        // removes nothing costs zero pool and logs zero audit row.
        const conditions = getRuntimeValue(resolvedTargetName, 'activeConditions') || [];
        const filtered = conditions.filter(c => !conditionMatches(c, condition));
        // Unified audit convention (backlog 2026-11-13 FX cure-casing split): the
        // condition field carries the CONDITIONS-catalog display label
        // ("Poisoned"), matching the Physician's Touch reference lane — never the
        // raw key. The filter above stays conditionMatches (key-insensitive).
        const label = conditionLabel(condition);
        if (filtered.length === conditions.length) {
            setCureRefusal(`${resolvedTargetName} is not affected by ${label}. No pool spent.`);
            return;
        }
        setCureRefusal(null);

        consumeChannelDivinity();
        const newPool = safePool - cureCost;
        setPoolRemaining(newPool);
        setRuntimeValue(resolvedTargetName, 'activeConditions', filtered, campaignName);

        addEntry(campaignName, {
            type: 'condition',
            characterName: resolvedTargetName,
            condition: label,
            action: 'broken',
            sourceName: playerStats.name,
            featureName,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[HealingPoolModal] Error:", e); });

        setLog(prev => [...prev, { action: `Cure ${label}`, target: resolvedTargetName, amount: cureCost, poolAfter: newPool }]);
        setHealAmount(Math.min(healAmount, newPool));
    };

    const applyBatchCure = () => {
        if (selectedConditions.length === 0) return;
        const totalCost = selectedConditions.length * cureCost;
        if (safePool < totalCost) return;
        consumeChannelDivinity();
        const newPool = safePool - totalCost;
        setPoolRemaining(newPool);

        // Display-layer running pool: each modal log row shows the pool after
        // ITS OWN cost (mirroring the amount lane's per-commit poolAfter), while
        // the store write stays the single full-batch setPoolRemaining above.
        // Computed per-index — the setLog functional updaters run deferred at
        // re-render, so a mutable captured counter would read its final value
        // in every row (witnessed live: React's eager-state path only fires for
        // the first updater, leaving the rest stale).
        //
        // One merged target write (backlog 2026-11-13 GZ batch-cure-single-write):
        // re-read the live bucket ONCE at commit time and remove every selected
        // condition in a single setRuntimeValue — mirroring the pool side's one
        // full-batch write above. The old per-condition loop POSTed the whole
        // bucket once PER cured condition (N full-store writes where one merged
        // write yields byte-identical final state).
        const conditions = getRuntimeValue(resolvedTargetName, 'activeConditions') || [];
        const filtered = conditions.filter(c => !selectedConditions.some(sel => conditionMatches(c, sel)));
        setRuntimeValue(resolvedTargetName, 'activeConditions', filtered, campaignName);

        selectedConditions.forEach((condition, index) => {
            // selectedConditions entries are raw catalog keys; the audit row
            // carries the display label ("Poisoned") — same unified convention
            // as applyCure and the Physician's Touch lane (see note there).
            const label = conditionLabel(condition);
            addEntry(campaignName, {
                type: 'condition',
                characterName: resolvedTargetName,
                condition: label,
                action: 'broken',
                sourceName: playerStats.name,
                featureName,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[HealingPoolModal] Error:", e); });

            const poolAfter = safePool - cureCost * (index + 1);
            setLog(prev => [...prev, { action: `Cure ${label}`, target: resolvedTargetName, amount: cureCost, poolAfter }]);
        });

        setSelectedConditions([]);
    };

    React.useEffect(() => {
        const handleKey = (e) => {
            if (e.key === 'Escape') {
                if (isDicePool && accumulatedTotal > 0) {
                    applyAccumulatedHealing();
                }
                // preventDefault marks this Escape handled so the stacked
                // target-chooser's SecondaryTargetModal WINDOW lane stands
                // down — here Skip is the self-heal face, NOT a cancel, so
                // this host keeps sole ownership (single-fire, unchanged).
                e.preventDefault();
                onClose();
            }
        };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onClose, accumulatedTotal, isDicePool, applyAccumulatedHealing]);

    const batchTotalCost = selectedConditions.length * cureCost;

    if (showTargetSelection) {
        return (
            <div className="short-rest-overlay no-print">
                <div
                    className="short-rest-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="healing-pool-target-modal-title"
                >
                    {/* Heal-lane vacancy cue (owner ruling Q13 2026-12-19, the
                        #686 HoH precedent): arm fullHpCue like EVERY sibling
                        heal picker (HandOfHealingModal/TargetSpellPopups/
                        CharBonusActions/MassCureWoundsModal) — this modal's
                        commit lane refuses at full HP (the amount-clamp gate
                        + `already at full HP. No pool spent.` refusal note),
                        exactly the contract SecondaryTargetModal's cue names.
                        The cue INFORMS ONLY (chip + aria segment on full-HP
                        rows); rows, CTA and the refusal behavior are
                        untouched. Producer folded onto the canonical
                        reanchorTargetsToLiveBoard (a strict superset of
                        markDeadHealTargets — it folds the dead stamp in AND
                        re-anchors each candidate's HP pair bucket-first, so
                        the cue can never contradict the live board). */}
                    <SecondaryTargetModal
                        title={`Choose target for ${featureName}`}
                        titleId="healing-pool-target-modal-title"
                        targets={reanchorTargetsToLiveBoard(creatureTargets, campaignName)}
                        onTargetSelected={handleTargetSelected}
                        onSkip={handleTargetSkip}
                        featureDescription={`Choose a creature within range to heal with ${featureName}.`}
                        confirmLabel="Heal"
                        confirmIcon="fa-hand-holding-heart"
                        showHp={true}
                        liveHp={true}
                        fullHpCue={true}
                        campaignName={campaignName}
                    />
                </div>
            </div>
        );
    }

    return (
        <div className="short-rest-overlay no-print">
            <HealingPoolMain
                loading={loading}
                safePool={safePool}
                safeMax={safeMax}
                isDicePool={isDicePool}
                dieType={dieType}
                resolvedTargetName={resolvedTargetName}
                targetCurrentHp={targetCurrentHp}
                targetMaxHp={targetMaxHp}
                bloodiedOnly={bloodiedOnly}
                isTargetBloodied={isTargetBloodied}
                healAmount={healAmount}
                setHealAmount={setHealAmount}
                noHealCapacity={noHealCapacity}
                healRefusal={healRefusal}
                applyHeal={applyHeal}
                effectiveMaxDicePerUse={effectiveMaxDicePerUse}
                rolledFaces={rolledFaces}
                restorableTotal={restorableTotal}
                noHealCapacity={noHealCapacity}
                applyDiceHeal={applyDiceHeal}
                hasRestoringTouch={hasRestoringTouch}
                curableEntries={curableEntries}
                selectedConditions={selectedConditions}
                toggleCondition={toggleCondition}
                applyBatchCure={applyBatchCure}
                applyCure={applyCure}
                batchTotalCost={batchTotalCost}
                cureCost={cureCost}
                alsoCures={alsoCures}
                cureRefusal={cureRefusal}
                log={log}
                handleClose={handleClose}
                featureName={featureName}
            />
        </div>
    );
}

export default HealingPoolModal
