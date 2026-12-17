import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { applyDamageToTarget } from '../combat/applyDamage.js';
import { registerTargetEffect } from '../../combat/conditions/targetEffectDefinitions.js';
import storage from '../../ui/storage.js';

// MA-1489: Specter "Life Drain" HP-max consumers — standing ledger lookup +
// base-max resolution (§947 family: hpMaxReduction consumers were
// reset-only readers, this is the first producer). NPC/combatant victims
// resolve max from the canonical cs entry; PC victims from the runtime
// hitPoints base the greaterRestorationHandler restore math consumes
// (hitPoints + hpMaxReduction). Unresolvable = null — honest refusal,
// console.error, never fabricated (MA-1451 refuseAbilityDrain twin).
function findStandingHpMaxReduce(targetName) {
    return (getRuntimeValue('campaign', 'targetEffects') || [])
        .find(te => te.target === targetName && te.effect === 'hp_max_reduce');
}

function resolveHpMaxBase({ target, combatSummary, campaignName }) {
    if (target.type === 'player') {
        const raw = Number(getRuntimeValue(target.name, 'hitPoints', campaignName));
        return Number.isInteger(raw) && raw > 0 ? raw : null;
    }
    const csCreature = combatSummary?.creatures?.find(c => c.name === target.name);
    const raw = Number(csCreature?.maxHp ?? target?.maxHp);
    return Number.isInteger(raw) && raw > 0 ? raw : null;
}

function refuseHpMaxReduce({ attackName, target, attackerName, logEntry }) {
    console.error(`[MA-1489] max HP not resolvable for ${target.name} — HP max drain not applied`);
    logEntry({
        type: 'automation',
        automationType: 'hp_max_reduce_refused',
        characterName: attackerName,
        abilityName: attackName,
        targetName: target.name,
        description: `${attackerName} ${attackName} landed, but ${target.name}'s Hit Point maximum is not resolvable — drain recorded advisory only (GM-enforced).`,
        timestamp: Date.now(),
    });
}

// Corrupt-bucket face of the refuse-before-write leg (#362's writeHpMaxDrain
// propagation): a corrupt PC HP bucket is NOT an unresolvable Hit Point
// maximum — riding the existing "not resolvable" copy misattributes the
// defect (log-accuracy dispatch 2026-12-16; family law: corrupt ≠
// exhaustion/unresolvable row). This lane's refusal row IS its only surface
// (advisory — no popup in this service), so the row stays (same
// 'hp_max_reduce_refused' token) but names the actual defect. Zero writes +
// no ledger stamp are already achieved by pcHpMaxDrainWrite's guard.
function refuseHpMaxReduceCorruptBuckets({ attackName, target, attackerName, logEntry }) {
    console.error(`[MA-1489] corrupt stored HP buckets for ${target.name} — HP max drain not applied`);
    logEntry({
        type: 'automation',
        automationType: 'hp_max_reduce_refused',
        characterName: attackerName,
        abilityName: attackName,
        targetName: target.name,
        description: `${attackerName} ${attackName} landed, but ${target.name}'s stored HP buckets are corrupt (not finite numbers) — drain not applied, nothing was written (GM-enforced).`,
        timestamp: Date.now(),
    });
}

// EB-NPC victims: cs maxHp is the canonical monster HP truth (§17) —
// mutate via the canonical storage.set combatSummary channel (applyDamage.
// persistAndLogDamageOutcome twin) and stamp every HP variant the entry
// carries (§296/§298 four-key discipline); currentHp clamps down only when
// it exceeds the NEW max, never below 0 (a zero/negative max rides the
// canonical lethal clamp below instead).
function npcHpMaxDrainWrite({ target, combatSummary, newMax, campaignName }) {
    const csCreature = combatSummary?.creatures?.find(c => c.name === target.name);
    if (!csCreature) return false;
    const clampedMax = Math.max(0, newMax);
    csCreature.maxHp = clampedMax;
    if ('maxHitPoints' in csCreature) csCreature.maxHitPoints = clampedMax;
    if (clampedMax > 0 && Number(csCreature.currentHp) > clampedMax) {
        csCreature.currentHp = clampedMax;
        if ('currentHitPoints' in csCreature) csCreature.currentHitPoints = clampedMax;
    }
    storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    return true;
}

// PC victims: stamp the exact per-char key shape greaterRestorationHandler
// consumes (numeric hpMaxReduction accumulating the total, its restore is
// hitPoints + hpMaxReduction — byte-symmetric with the reduction below).
// §39 same-tick multi-key discipline: sequential awaits, one key at a time.
async function pcHpMaxDrainWrite({ target, damage, newMax, campaignName }) {
    const standingReduction = Number(getRuntimeValue(target.name, 'hpMaxReduction', campaignName) || 0);
    const currentHp = Number(getRuntimeValue(target.name, 'currentHitPoints', campaignName) || 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom): the
    // `|| 0` default sits INSIDE Number(), so a truthy non-numeric stored bucket
    // ('abc' / {}) coerces to NaN — Math.min/Math.max RETURN NaN with a NaN
    // argument, so :70 would store Math.max(0, NaN) = NaN and :71 NaN + damage.
    // (newMax itself is finite — baseMax is integer-validated and reduced is
    // || 0-coerced — so the census's "origin of newMax" is really these two
    // buckets.) The default leg (literal 0 for null/''/0/NaN stored) is
    // provably finite, so non-finite can ONLY be a corrupt stored bucket. Refuse
    // the WHOLE drain all-or-nothing (a partial stamp desyncs the te ledger from
    // the HP keys), ZERO writes; false rides writeHpMaxDrain's existing
    // refuse-before-write contract. Finiteness, not typeof.
    if (!Number.isFinite(standingReduction) || !Number.isFinite(currentHp)) {
        console.error('[hpMaxReduceService] Refusing HP-max drain write — stored bucket is not a finite number:', target.name);
        return false;
    }
    await setRuntimeValue(target.name, 'hitPoints', Math.max(0, newMax), campaignName);
    await setRuntimeValue(target.name, 'currentHitPoints', Math.max(0, Math.min(currentHp, newMax)), campaignName);
    await setRuntimeValue(target.name, 'hpMaxReduction', standingReduction + damage, campaignName);
    return true;
}

// RAW death-at-0: the max reaching 0 or below drops the victim via the
// canonical applyDamageToTarget lethal clamp (MA-1451 lethalStrengthDrop
// twin — currentHp captured BEFORE any drain-side clamp rides the call).
async function lethalHpMaxDrop({ target, combatSummary, characters, campaignName, attackerName, attackName, baseMax, reduced, logEntry }) {
    const csCreature = combatSummary?.creatures?.find(c => c.name === target.name);
    const currentHp = target.type === 'player'
        ? Number(getRuntimeValue(target.name, 'currentHitPoints', campaignName) ?? csCreature?.currentHp ?? 0)
        : Number(csCreature?.currentHp ?? 0);
    if (currentHp > 0) {
        await applyDamageToTarget(combatSummary, target.name, currentHp, ['Necrotic'], { campaignName, characters, ignoreResistance: true, attackerName });
    }
    logEntry({
        type: 'automation',
        automationType: 'hp_max_reduce_lethal',
        characterName: target.name,
        sourceName: attackerName,
        abilityName: attackName,
        description: `${target.name}'s Hit Point maximum was drained to 0 or below (base ${baseMax}, total reduced ${reduced}) by ${attackerName}'s ${attackName} — the target falls (Life Drain death clamp).`,
        timestamp: Date.now(),
    });
}

function logHpMaxReduceZero({ attackName, target, attackerName, logEntry }) {
    logEntry({
        type: 'automation',
        automationType: 'hp_max_reduce',
        characterName: attackerName,
        abilityName: attackName,
        targetName: target.name,
        description: `${attackerName}'s ${attackName} dealt 0 damage — ${target.name}'s Hit Point maximum is reduced by 0 (equal to damage taken). No change.`,
        timestamp: Date.now(),
    });
}

function buildHpMaxReduceNote({ target, damage, newMax }) {
    // W22=A (owner ruling 2026-11-30): no seam auto-ends the drain (class 5,
    // indeterminate RAW) — the copy never may claim a long-rest ender.
    return `${target.name}'s Hit Point maximum decreased by ${damage} — persists until cured, no rest ends it automatically${target.type === 'player' ? ' (Greater Restoration can restore early; GM badge ✕ refunds any victim)' : ''}; ${newMax <= 0 ? 'maximum reached 0 — death clamp fires' : 'dies if the maximum reaches 0'}.`;
}

// MA-1547: save-face detail entry — the RAW "Failure or Success:" rider pays
// BOTH faces, so every Draining Kiss resolution records its face + numerics
// under grep-able automationType hp_max_reduce (§216 ledger truth). Attack-lane
// producers never pass saveOutcome → this helper stays unscheduled for them.
function logSaveFaceHpMaxReduce({ saveOutcome, target, attackerName, attackName, amount, prevMax, newMax, logEntry }) {
    logEntry({
        type: 'automation',
        automationType: 'hp_max_reduce',
        characterName: target.name,
        sourceName: attackerName,
        abilityName: attackName,
        description: `${target.name} ${saveOutcome === 'success' ? 'succeeded' : 'failed'} the save against ${attackerName}'s ${attackName} and took ${amount} damage — Hit Point maximum reduced by ${amount} (equal to damage taken): ${prevMax} → ${newMax}. Ends only on a GM-adjudicated cure — Greater Restoration or a manual clear (no combat clock, no rest auto-restore — W22=A).`,
        timestamp: Date.now(),
    });
}

// SP-008: Aura of Life RAW — "your Hit Point maximums can't be reduced"
// while inside the aura. Producer-side gate at the shared hp-max-drain
// core (MA-1489 attack lane + MA-1547 save lane ride this same seam):
// while the target's auraOfLifeHpMaxProtected flag is set (granted by
// auraOfLifeHandler, cleared by its expiry/concentration-break legs), the
// drain is refused honestly — damage itself still resolves upstream.
function isAuraOfLifeHpMaxProtected(targetName, campaignName) {
    return getRuntimeValue(targetName, 'auraOfLifeHpMaxProtected', campaignName) === true;
}

function logAuraOfLifeBlock({ attackName, target, attackerName, damage, logEntry }) {
    logEntry({
        type: 'automation',
        automationType: 'hp_max_reduce_blocked',
        characterName: target.name,
        sourceName: attackerName,
        abilityName: attackName,
        description: `${target.name}'s Hit Point maximum can't be reduced — protected by Aura of Life (Necrotic drain of ${damage} blocked on the maximum; GM-enforced RAW).`,
        timestamp: Date.now(),
    });
}

// Early-return legs of applyHpMaxReduce: zero-damage log and the SP-008
// Aura of Life block (hoisted to hold the complexity cap, §45).
function preGateHpMaxReduce({ attackName, target, amount, attackerName, logEntry, campaignName }) {
    if (amount <= 0) {
        logHpMaxReduceZero({ attackName, target, attackerName, logEntry });
        return 'zero';
    }
    if (isAuraOfLifeHpMaxProtected(target.name, campaignName)) {
        logAuraOfLifeBlock({ attackName, target, attackerName, damage: amount, logEntry });
        return null;
    }
    return undefined;
}

async function writeHpMaxDrain({ target, combatSummary, damage, newMax, campaignName }) {
    if (target.type === 'player') {
        // Propagate pcHpMaxDrainWrite's refuse-before-write result so a corrupt
        // PC bucket refusal (NaN-GATE guard) reaches applyHpMaxReduce's existing
        // refusal leg instead of stamping the te ledger on unwritten keys.
        return await pcHpMaxDrainWrite({ target, damage, newMax, campaignName });
    }
    return npcHpMaxDrainWrite({ target, combatSummary, newMax, campaignName });
}

// The write-refusal leg of applyHpMaxReduce (hoisted to hold the §45
// complexity cap): writeHpMaxDrain's false leg is face-specific by target
// type — a PC refusal is ONLY pcHpMaxDrainWrite's corrupt-bucket guard (its
// sole false return — #362), an NPC refusal is ONLY npcHpMaxDrainWrite's
// missing-cs-row check. A corrupt bucket is NOT an unresolvable max (family
// law) — the PC face gets the defect-naming refusal; the NPC missing-row
// face keeps the existing copy byte-identical.
function refuseWriteHpMaxDrain({ attackName, target, attackerName, logEntry }) {
    if (target.type === 'player') {
        refuseHpMaxReduceCorruptBuckets({ attackName, target, attackerName, logEntry });
    } else {
        refuseHpMaxReduce({ attackName, target, attackerName, logEntry });
    }
}

// MA-1489 (Specter Life Drain, attack-hit lane) + MA-1547 (Succubus Draining
// Kiss, SAVE lane — §1096 save-path twin): the shared numeric HP-max-drain
// core. On every resolved application the victim's max HP decreases by the
// damage TAKEN, accumulating on the registered hp_max_reduce te ledger
// {baseMax, reduced, max} (single registerTargetEffect write, §39), with the
// old→new max logged. RAW rows state no end for the reduction — class 5
// on the AGENTS.md duration law (owner ruling W22=A, 2026-11-30, superseding
// the MA-1489 'long-rest restore te convention'): NO seam auto-clears it.
// Manual GM paths only: Greater Restoration early-restore on PCs via
// hpMaxReduction, hpMaxReduceManualEnd.js manualEndHpMaxReduce (badge ✕)
// refunding the ledger for any victim; NO addExpiration clock. A
// zero-damage application reduces nothing but still logs (equal-to-damage
// is 0). saveOutcome ('success'|'failure', MA-1547): when provided the RAW
// "Failure or Success:" rider pays BOTH faces, and the drain log names the
// save face — omit it on the attack lane and every MA-1489 byte stays
// identical. Returns 'zero' | null (refused) | the post-drain ledger so
// producers can compose their own face detail.
export async function applyHpMaxReduce({ attackName, target, damage, combatSummary, characters, campaignName, attackerName, logEntry, saveOutcome = null }) {
    const amount = Number(damage) || 0;
    const gate = preGateHpMaxReduce({ attackName, target, amount, attackerName, logEntry, campaignName });
    if (gate !== undefined) return gate;
    const existing = findStandingHpMaxReduce(target.name);
    const baseMax = Number.isInteger(existing?.baseMax) ? existing.baseMax : resolveHpMaxBase({ target, combatSummary, campaignName });
    if (!Number.isInteger(baseMax) || baseMax <= 0) {
        refuseHpMaxReduce({ attackName, target, attackerName, logEntry });
        return null;
    }
    const prevMax = Number.isInteger(existing?.max) ? existing.max : baseMax;
    const reduced = (Number(existing?.reduced) || 0) + amount;
    const newMax = baseMax - reduced;
    if (!await writeHpMaxDrain({ target, combatSummary, damage: amount, newMax, campaignName })) {
        refuseWriteHpMaxDrain({ attackName, target, attackerName, logEntry });
        return null;
    }
    registerTargetEffect(campaignName, target.name, 'hp_max_reduce', attackerName, {
        // 'until_cured' stamp (W22=A cold migration 2026-11-30: replaces the
        // old 'until_long_rest' label — no seam ends this te; producers are
        // the ONLY writers and no standing campaign rows carried the old
        // value, so the shape moves in one step per the no-legacy law).
        baseMax, reduced, max: newMax, duration: 'until_cured',
    });
    logEntry({
        type: 'condition',
        action: 'applied',
        characterName: target.name,
        condition: 'Max HP Reduced',
        reason: `${attackName} — max HP ${prevMax} → ${newMax} (−${amount}, equal to damage taken)`,
        note: buildHpMaxReduceNote({ target, damage: amount, newMax }),
        timestamp: Date.now(),
    });
    if (saveOutcome) logSaveFaceHpMaxReduce({ saveOutcome, target, attackerName, attackName, amount, prevMax, newMax, logEntry });
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    if (newMax > 0) return { baseMax, reduced, max: newMax };
    await lethalHpMaxDrop({ target, combatSummary, characters, campaignName, attackerName, attackName, baseMax, reduced, logEntry });
    return { baseMax, reduced, max: newMax };
}
