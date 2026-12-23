import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';

const HOLY_NIMBUS_KEY = 'holyNimbusActive';

// B5-13 no-fallback resolver (fixpass#1259): the retired `?? 2` default
// FABRICATED 2 Channel Divinity uses on any row that authors none — levels the
// book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd) received
// a fake grant. Absent authorship is a corrupt row, not a grant: loud
// console.error + honest refusal (max 0 → the exhaustion gate refuses with
// no_channel_divinity_charges, zero writes). Never fabricate.
function resolveMaxChannelDivinityCharges(playerStats) {
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
    if (authoredCharges == null) {
        console.error('[holyNimbusHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
        return 0;
    }
    return authoredCharges;
}

// LANE WW2 PRE-ITEM P3 (owner dispatch 2026-11-30, Duration law): the toggle
// lane previously had NO elapsed-time ender — the flag stood until a manual
// toggle-off or the rest/initiative seam lists. The law-required FINITE clock
// is DERIVED off the DISK byte via the canonical clauseDurationClock parser:
// 5e '1_minute' ⇒ {10,'combat'}, 2024 '10_minutes' ⇒ {100,'combat'} (which-ever-
// first: count maturity OR the class sweeps — 'combat' drains at a new
// initiative roll, a short rest, AND a long rest, all enders kept intact).
// The effect legs are the EXACT inverse of the ON leg's two stamps (flag +
// buff row; the lane writes no targetEffects row — verified by reading the
// toggle before wiring). An unparseable/absent duration byte is LOUD and arms
// NO clock (MA-1215 never-fabricate). Re-activating cancels the stale clock
// first (SF3 cancel shape: getRuntimeValue → filter → setRuntimeValue on the
// character's own 'pendingExpirations' store; non-array reads inert), and a
// manual toggle-off cancels too.
function cancelHolyNimbusClock(playerName, campaignName, actionName) {
    const armed = getRuntimeValue(playerName, 'pendingExpirations', campaignName);
    if (!Array.isArray(armed)) return;
    const kept = armed.filter(en => !(en?.target === playerName
        && Array.isArray(en.effects)
        && en.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === actionName)));
    if (kept.length !== armed.length) {
        setRuntimeValue(playerName, 'pendingExpirations', kept, campaignName);
    }
}

// Arm the elapsed-time ender off the disk byte (clauseDurationClock is the
// ONLY class source: 5e '1_minute' ⇒ {10,'combat'}, 2024 '10_minutes' ⇒
// {100,'combat'}). An absent/unparseable byte is LOUD and arms nothing —
// MA-1215 never-fabricate; the seam lists + manual toggle stay as-is.
function armHolyNimbusClock(playerName, campaignName, actionName, duration) {
    const clock = clauseDurationClock(duration);
    if (!clock) {
        console.error(`[holyNimbusHandler] Duration byte "${duration}" yields no law clock — elapsed-time ender NOT armed (seam lists + manual toggle remain)`);
        return;
    }
    addExpiration({
        attackerName: playerName,
        targetName: playerName,
        effects: [
            { type: 'remove_active_buff', buffName: actionName },
            { type: 'clear_runtime_value', creatureName: playerName, key: HOLY_NIMBUS_KEY },
        ],
        campaignName,
        rounds: clock.rounds,
        until: clock.until,
    });
}

// BATCH-D (lane G12d, G12c-1=A): the copy time-words (" for 1 minute" /
// " for 10 minutes") derive from the DISK byte — absent authors no words
// (never invent, MA-1215). Snake token → words mirrors the W11=A display
// re-pluralization idiom (CharClassFeatures.formatDuration).
function nimbusDurationPhrase(duration) {
    return duration ? ` for ${String(duration).replace(/_/g, ' ')}` : '';
}

// BATCH-D (lane G12d, G12c-1=A): the old buff stamp hardcoded '10_minutes' —
// the same code-over-data defect class the sacredWeaponHandler G5 W4=A kill
// retired. The disk rows are the single authority: 5e classes.json now
// authors '1_minute' (cold-disk flip this same change — the row's own prose
// 'For 1 minute' + the SRD agree), 2024 keeps '10_minutes'. Absent byte ⇒
// LOUD (G4 idiom) + stamp honestly (undefined), never invent.
function nimbusBuffEntry(action, auto) {
    if (!auto.duration) {
        console.error(`[holyNimbusHandler] Missing disk automation.duration byte on ${action.name} — buff stamped with NO duration (5e + 2024 classes.json both always author a duration; investigate the row)`);
    }
    return { name: action.name, effect: 'sunlight_aura', duration: auto.duration, distance: '10_ft' };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check if already active
    const isActive = getRuntimeValue(playerName, HOLY_NIMBUS_KEY, campaignName);
    if (isActive) {
        // Toggle off - remove sunlight_aura buff
        const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
        const activeBuffs = Array.isArray(stored) ? stored : [];
        const newBuffs = activeBuffs.filter(b => b.name !== action.name);
        await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);
        await setRuntimeValue(playerName, HOLY_NIMBUS_KEY, false, campaignName);
        // P3: a manual toggle-off cancels the elapsed-time clock too — a stale
        // clock maturing later would clear_runtime_value the flag mid RE-USE
        // window (the legs are source-self, so it could also strip a fresh
        // activation armed after the toggle; SF3 cancel keeps the store clean).
        cancelHolyNimbusClock(playerName, campaignName, action.name);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} ended.`,
                automation: auto,
            },
        };
    }

    // Check Channel Divinity charges
    const maxCharges = resolveMaxChannelDivinityCharges(playerStats);
    const storedCharges = getRuntimeValue(playerName, 'channelDivinityCharges', campaignName);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric channelDivinityCharges bucket coerces
    // to NaN through Number(), and `NaN <= 0` is FALSE — the gate below would
    // PASS and the spend would write NaN into the runtime store. Refuse loudly
    // naming the defect, ZERO writes, no refusal-log row (a corrupt store is NOT
    // a W13=A exhaustion row). No `storedCharges != null` antecedent: the default
    // leg (authored charges, guarded to 0 — fixpass#1259) is provably finite, so
    // can ONLY be a corrupt stored bucket — and the single-operand test keeps this
    // ratchet-capped handle() within the complexity ceiling (#295 law). Finiteness,
    // not typeof.
    if (!Number.isFinite(currentCharges)) {
        console.error('[holyNimbusHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerName, storedCharges);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): holy_nimbus_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    // Spend a charge
    await setRuntimeValue(playerName, 'channelDivinityCharges', currentCharges - 1, campaignName);

    // Re-activation shape (SF3): a prior activation's clock that has not yet
    // matured is stale from the moment this new one takes over — cancel it
    // BEFORE arming the fresh one (identity filter, own store only).
    cancelHolyNimbusClock(playerName, campaignName, action.name);

    // Activate
    await setRuntimeValue(playerName, HOLY_NIMBUS_KEY, true, campaignName);

    const durationPhrase = nimbusDurationPhrase(auto.duration);

    // Add sunlight_aura buff (aura filled with bright light that is sunlight)
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const newBuffs = activeBuffs.some(b => b.name === action.name)
        ? activeBuffs
        : [...activeBuffs, nimbusBuffEntry(action, auto)];
    await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    // P3 elapsed-time ender: clock DERIVED off the disk byte via the canonical
    // law parser (legs = exact inverse of the stamps above; the lane writes no
    // targetEffects row).
    armHolyNimbusClock(playerName, campaignName, action.name, auto.duration);

    // Log the ability use
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated ${action.name}. Aura of Protection gains holy power${durationPhrase}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[holyNimbus] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! Aura of Protection is imbued with holy power${durationPhrase}.`,
            automation: auto,
        },
    };
}
