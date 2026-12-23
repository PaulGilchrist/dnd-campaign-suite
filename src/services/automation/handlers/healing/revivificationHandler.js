import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import storage from '../../../ui/storage.js';
import { resolveReviveTargetHp, reviveTargetIsLiving, stripUnconsciousOnRevive } from '../../../shared/reviveTargetHp.js';

// S279 census — the zealousPresenceHandler/saveAttackHandler rage-twin canon:
// an ABSENT bucket is the legitimate unseeded state (#1317 mid-session add),
// so the gate falls back to the book-granted pool
// (_trackedResources.ragePoints.current — rulesFactory computes it fresh for
// EVERY character), never a fabricated 0 that refuses a rested Barbarian's
// Revivification until reload. EXTRACTED to hold handle() under the
// complexity ratchet (#295 law — the fleet's own idiom).
function resolveRageFallback(playerStats) {
    return playerStats._trackedResources?.ragePoints?.current ?? 0;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const storedRage = getRuntimeValue(playerName, 'ragePoints', campaignName);
    const currentRage = storedRage != null ? Number(storedRage) : resolveRageFallback(playerStats);
    // Validate-first guard (vowOfEnmityHandler fix#354(b) idiom): a
    // non-numeric ragePoints bucket coerces to NaN through Number(), and
    // `NaN <= 0` is FALSE — the exhaustion gate below would PASS and the
    // commit would spend NaN into the runtime store (run2#1831). Refuse
    // loudly naming the defect, ZERO writes; never repair or silently
    // coerce the corrupt bucket. Finite faces (numeric strings included)
    // are untouched — this checks finiteness, not typeof.
    if (storedRage != null && !Number.isFinite(currentRage)) {
        console.error('[revivification] Refusing Revivification — stored ragePoints is not a finite number:', playerName, storedRage);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No Rage remaining to power Revivification.',
                automation: auto,
            },
        };
    }
    if (currentRage <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No Rage remaining to power Revivification.',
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
                name: action.name,
                description: 'No combat active.',
                automation: auto,
            },
        };
    }

    const target = getTargetFromAttacker(cs, playerName);
    if (!target) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Select a target in the combat tracker first.',
                automation: auto,
            },
        };
    }

    // Pre-payment revive invariant (shared family law, reviveTargetHp.js): the
    // commit delta is `healAmount - targetHp`, so a positive targetHp would bill
    // a Rage point to resurrect a living creature — refuse BEFORE spending.
    const targetHp = resolveReviveTargetHp(target);

    if (reviveTargetIsLiving(targetHp)) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${target.name} is not at 0 Hit Points.`,
                automation: auto,
            },
        };
    }

    const healAmount = playerStats.level || 1;

    await setRuntimeValue(playerName, 'ragePoints', currentRage - 1, campaignName);

    // The gate above already refused any living target, so reaching the commit
    // IS the death→life crossing: fold the interceptor-parity `unconscious`
    // strip (reviveTargetHp.stripUnconsciousOnRevive) into the ONE merged POST
    // below — null (nothing shed) keeps the historical four-key bytes.
    const strippedConditions = stripUnconsciousOnRevive(target.name, campaignName);

    if (target.type === 'player') {
        // Resurrection always lifts the bucket from 0 to positive, so it must
        // carry the app-wide death-state reset — the same merged one-POST idiom
        // the HoUoM resurrection commit (handOfUltimateMercyHandler
        // .applyResurrectionHeal, 7d64885e3) and the sheet-revive lane commit,
        // and the CLA-092 heal choke (applyHealing.js) performs for its
        // oldHp<=0 -> newHp>0 transition. The old currentHitPoints-only write
        // left isDead:1 + stale death-save arrays on a living creature
        // (bug-revivification-handler-leaves-isdead-stuck), so every downstream
        // death gate (isCreatureDead, Revivify corpse census) still read the
        // resurrected ally as a corpse. One setRuntimeBatch POST writes the
        // whole set.
        setRuntimeBatch(target.name, {
            currentHitPoints: healAmount,
            deathSaves: [false, false, false],
            deathFailures: [false, false, false],
            isDead: 0,
            ...(strippedConditions ? { activeConditions: strippedConditions } : null),
        }, campaignName);
    } else {
        target.currentHp = healAmount;
        const summary = cs;
        storage.set('combatSummary', summary, campaignName);
        // Monster revive crossing: the condition bucket is a separate channel
        // from the summary row, so it gets its own (only-when-something-shed)
        // bucket write — see applyHealing.js's monster leg.
        if (strippedConditions) {
            setRuntimeValue(target.name, 'activeConditions', strippedConditions, campaignName);
        }
    }

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    // Log-family parity (2026-11-14 resurrection log-family split): this revive
    // writer used to commit `type:'heal'` — an unregistered log type that fell
    // back to GenericEntry and escaped every hp_change-keyed HP audit. It now
    // rides the hp_change heal-family field set (revivifyService.js:105 twin).
    const maxHp = target.type === 'player'
        ? (getRuntimeValue(target.name, 'hitPoints', campaignName) ?? target.maxHp)
        : target.maxHp;
    addEntry(campaignName, {
        type: 'hp_change',
        characterName: playerName,
        targetName: target.name,
        delta: healAmount - targetHp,
        currentHp: healAmount,
        maxHp,
        isHealing: (healAmount - targetHp) > 0,
        sourceName: playerName,
        note: action.name,
        timestamp: Date.now(),
        // W11(a) ruling (2026-12-18): the resurrection discriminator — the HoUoM
        // idiom (handOfUltimateMercyHandler commitResurrection). The pre-payment
        // gate above refuses every living target, so EVERY commit here is the
        // death→life crossing: the literal true is honest, exactly the
        // gate-proven unconditional stamp HoUoM commits.
        resurrection: true,
    }).catch((e) => { console.error("[revivification] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${playerName} uses Revivification to save ${target.name}, setting their Hit Points to ${healAmount} and expending 1 Rage.`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — Rage spent + the death→life crossing committed; charges the reaction
    };
}
