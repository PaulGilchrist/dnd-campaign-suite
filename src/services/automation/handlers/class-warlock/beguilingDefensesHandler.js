import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { infoPopup } from '../../common/infoPopup.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { addCondition } from '../../../combat/conditions/conditionSaveService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { findPactSlotLevel } from './pactMagicUtils.js';

const USES_KEY = 'beguilingDefensesUses';

// No-fallback law (charter Class A — fixpass#1118 S49 face [b], the
// illusorySelfHandler resolveRowUses / searing resolveRowUsesCap sibling): the
// retired `auto.uses || 1` tail at the gate re-fabricated the honest null the
// builder passes for an UNDECLARED uses face (#1111 face-[b] resolveUsesFace
// masker retirement). S260 (book-verified 2026-12-23) split that honest null
// in two: the 2014 Archfey disk row DECLARES NO uses cap — the PHB 2014 text
// carries no uses/recharge clause (three mirrors: sage5e.wikidot.com/subclass:
// the-archfey · tgla.wikidot.com/warlock:archfey · dnd5e.wikidot.com/warlock:
// archfey; the sibling Fey Presence / Misty Escape / Dark Delirium rows DO
// carry rest clauses, Beguiling carries none) — and the landed no-limit shape
// is key-absence (census: 146 of 156 classes.json automation rows carry no
// uses key). So an absent uses face means UNLIMITED (null return) — the gate
// never fabricates a cap the row does not declare. A PRESENT uses face must
// still be a positive finite number (the 2024 row declares uses 1); anything
// else is a CORRUPT declared cap (undefined return — the Class A loud refusal
// at handle() entry). Strict typeof + finiteness + >= 1 (the searing
// resolveRowUsesCap ROW-face discipline — no pinned coercion face exists for
// the ROW uses).
function resolveRowUses(automation) {
    const uses = automation?.uses;
    if (uses == null) return null; // no declared cap — UNLIMITED (S260)
    return typeof uses === 'number' && Number.isFinite(uses) && uses >= 1 ? uses : undefined; // corrupt declared cap
}

// Uses gate. maxUses is the validate-first-proven ROW face resolved at
// handle() entry (the S49 face-[b] guard — the gate never re-derives it):
// a positive number = the declared per-rest cap (the 2024 row: uses 1 — a
// Pact Magic slot can restore a use); null = NO declared cap (the 2014 row —
// S260 book-verified unlimited). The unlimited face degrades honestly: NO
// counter read (the bucket is dead state on an unlimited row, so a stale or
// corrupt stored bucket must NOT refuse a use the book grants), no slot arm,
// no writes. Returns { popup } to refuse, { unlimited: true } to proceed
// uncapped, or { currentUses, maxUses } to proceed capped.
async function gateBeguilingUses(auto, maxUses, playerStats, featureName, campaignName) {
    if (maxUses == null) return { unlimited: true };

    // playerName is playerStats.name (the handle() entry derivation — the
    // fleet idiom; both activation lanes pass the same playerStats, so the
    // derived face is byte-identical to the retired explicit parameter and
    // keeps the gate under the max-params ceiling).
    const playerName = playerStats.name;
    const currentUses = Number(getRuntimeValue(playerName, USES_KEY, campaignName) ?? 0);

    // Validate-first guard (fixpass#842 census NaN-GATE TIER-2 FENCE W lane 6 —
    // the damageReductionHandler:179-182 twin, same provably-finite default
    // leg): the `?? 0` null leg is provably finite, so a non-finite currentUses
    // can ONLY be a corrupt stored bucket (BARE form). The base
    // `currentUses < maxUses` gate is fail-CLOSED on NaN (NaN < 1 is FALSE →
    // falls to the exhaustion leg), BUT the Pact Magic branch below would spend
    // a slot on a corrupt counter and hand the caller a proceed result whose
    // `currentUses + 1` write lands on the hole. Refuse loudly naming the
    // defect, ZERO writes (no slot spend, no uses write), no log row (developer
    // guard — a corrupt store is NOT an exhaustion face). Finiteness, not
    // typeof. The fail-closed base below stays byte-identical for honest faces.
    if (!Number.isFinite(currentUses)) {
        console.error('[beguilingDefensesHandler] Refusing Beguiling Defenses activation — stored beguilingDefensesUses is not a finite number:', playerName);
        return { popup: infoPopup(featureName, `${featureName} could not be used — its stored ${USES_KEY} counter is invalid. Nothing was spent.`, auto) };
    }

    if (currentUses < maxUses) return { currentUses, maxUses };

    if (!auto.pactMagicRecharge) {
        return { popup: infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a Long Rest.`, auto) };
    }

    // S257 census (2026-12-23): the book grants ONE pact-slot pool, and this
    // app's model maps it to the universal spell_slots_level_N ladder — the
    // pool EVERY other pact lane reads and spends (pactMagicUtils
    // findPactSlotLevel/hasPactSlotAvailable, the HurlThroughHellModal /
    // ClairvoyantCombatantModal pact spend, magicalCunningHandler's slot
    // regain, restRules-shortRest's addPactMagicUpdates warlock recovery).
    // The retired raw warlockPactMagic key was a DISTINCT counter — seeded
    // from the class row's pact-slot field, never decremented by an actual
    // slot spend, never recovered on a short rest — so this lane restored a
    // use without charging (or drawing from) the book's pool: a cross-lane
    // double-dip (spellcast + short-rest recovery run the ladder; this arm
    // ran the phantom). The two-operand read + presence guard is the landed
    // readPactSlotSpend fence shape (the modal twin, #842/#859): a PRESENT
    // non-finite stored bucket refuses loudly, ZERO writes; an absent key
    // keeps the rules-true data/0 default. findPactSlotLevel's 0 sentinel
    // (data carries no slots) folds into the same honest no-slots refusal —
    // the spell_slots_level_0 lookup is inert (nothing ever writes that key;
    // both legs resolve to 0/absent).
    const pactSlotLevel = findPactSlotLevel(playerStats);
    const slotKey = `spell_slots_level_${pactSlotLevel}`;
    const storedSlots = getRuntimeValue(playerName, slotKey, campaignName);
    const currentSlots = Number(storedSlots ?? playerStats.spellAbilities?.[slotKey] ?? 0);
    if (storedSlots != null && !Number.isFinite(currentSlots)) {
        console.error(`[beguilingDefensesHandler] Refusing Beguiling Defenses slot restore — stored ${slotKey} is not a finite number:`, playerName, storedSlots);
        return { popup: infoPopup(featureName, `${featureName} could not be used — its stored ${slotKey} counter is invalid. Nothing was spent.`, auto) };
    }
    if (pactSlotLevel <= 0 || currentSlots <= 0) {
        return { popup: infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a Long Rest, or expend a Pact Magic spell slot to restore a use. No Pact Magic slots available.`, auto) };
    }

    // Spend one Pact Magic slot from the ONE ladder pool to restore a use
    await setRuntimeValue(playerName, slotKey, currentSlots - 1, campaignName);
    await setRuntimeValue(playerName, USES_KEY, 0, campaignName);
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} expended a Pact Magic spell slot to restore a use of ${featureName}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
    return { currentUses: 0, maxUses };
}

// 4. Heal warlock for half the attack damage; logs the hp_change entry.
async function applyBeguilingHeal({ cs, halfDamage, playerName, playerStats, campaignName, featureName, attackerName }) {
    let healedAmount = 0;
    if (cs && halfDamage > 0) {
        const healResult = await applyHealingToTarget(cs, playerName, halfDamage, campaignName);
        healedAmount = healResult?.actualHeal ?? 0;
    }
    if (healedAmount > 0) {
        const currentHp = getRuntimeValue(playerName, 'currentHitPoints', campaignName) ?? playerStats.computedStats?.currentHp ?? 0;
        const maxHp = getRuntimeValue(playerName, 'hitPoints', campaignName) ?? playerStats.computedStats?.maxHp ?? 0;
        await addEntry(campaignName, {
            type: 'hp_change',
            targetName: playerName,
            delta: healedAmount,
            currentHp,
            maxHp,
            isHealing: true,
            sourceName: featureName,
            note: `Halved damage from ${attackerName}'s attack`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
    }
    return healedAmount;
}

// 5. Resolve attacker from combat context
function resolveBeguilingAttackerName(cs, playerName, attackerName) {
    if (!cs) return attackerName;
    const attackerCreature = cs.creatures?.find(c =>
        c.targetName === playerName || c.name === attackerName
    );
    return attackerCreature ? attackerCreature.name : attackerName;
}

// Save-result listener: stamps lastAttack with the save outcome, then applies
// psychic retaliation (failed) or logs the success.
function buildBeguilingSaveHandler({ promptId, cs, halfDamage, campaignName, playerName, targetName, saveDc, saveType, featureName, characters }) {
    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;
        window.removeEventListener('save-result', handleSaveResult);

        const { success, total, roll, bonus } = event.detail;

        const existing = await getRuntimeValue('campaign', 'lastAttack', campaignName);
        if (existing) {
            await setRuntimeValue('campaign', 'lastAttack', {
                ...existing,
                saveResult: success ? 'success' : 'failure',
                saveDc,
                saveType,
                saveRoll: roll,
                saveBonus: bonus,
                saveTotal: total,
                timestamp: Date.now(),
            }, campaignName);
        }

        if (!success) {
            // Apply psychic damage to attacker equal to halved damage
            let psychicDamage = 0;
            if (cs && halfDamage > 0) {
                await applyDamageToTarget(cs, targetName, halfDamage, ['Psychic'], { campaignName, characters: characters || [], ignoreResistance: false, attackerName: playerName });
                psychicDamage = halfDamage;
            }
            addEntry(campaignName, {
                type: 'roll',
                characterName: playerName,
                rollType: 'damage',
                name: featureName + ' Psychic Retaliation',
                targetName,
                damageType: 'Psychic',
                formula: `${halfDamage}`,
                total: psychicDamage,
                saveResult: 'failure',
                saveDc,
                // fixpass#1160 S94b (Class D — log-row honesty): the stamp
                // rides the ROW-SOURCED saveType (the closure's), matching the
                // description's interpolation below. The hardcoded 'WIS'
                // diverged from the row's authored type on non-WIS rows —
                // same row class → same claims. Healthy WIS rows: the stamp
                // is byte-identical to the retired hardcode.
                saveType,
                saveRoll: roll,
                saveBonus: bonus,
                description: `${targetName} failed ${saveType} save (DC ${saveDc}) against ${featureName}. Takes ${psychicDamage} Psychic damage.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
        } else {
            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                targetName,
                saveDc,
                saveType,
                success: true,
                saveRoll: roll,
                saveBonus: bonus,
                description: `${targetName} succeeded on ${saveType} save (DC ${saveDc}) — no Psychic damage from ${featureName}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
        }
    };
    return handleSaveResult;
}

// B2-9(b) (owner ruling 2026-12-20) — the 2014 charm-reflection lane, BUILT
// for 5e characters (the handler implemented the 2024 behavior only before
// this ruling). PHB 2014, Archfey 10 (the app's 2014 disk row, verbatim):
// "You are immune to being charmed, and when another creature attempts to
// charm you, you can use your reaction to attempt to turn the charm back on
// that creature. The creature must succeed on a Wisdom saving throw against
// your warlock spell save DC or be charmed by you for 1 minute or until the
// creature takes any damage."
//
// Trigger evidence: the save lane stamps the charm ATTEMPT onto lastAttack —
// saveConditions carries the effect's condition (the countercharm /
// beguilingTwist precedent reads the same face; monster rows author it via
// extractConditionsFromSaveEffect on save_effect). The trigger is the
// attempt itself — no damage, attack-roll, or save-outcome requirement.
//
// The reflection duration is the book's "1 minute" — the canonical parser
// converts it to the finite 10-round 'combat'-scoped clock (owner duration
// law). The "or until the creature takes any damage" early-ender rides as an
// advisory note in the condition row (the app's pattern for damage-end
// clauses — dominate/hypnoticPattern lanes), GM-adjudicated. Condition +
// clock application mirrors the compulsionService charm lane shape exactly;
// playerStats is OMITTED from addCondition on purpose — its immunity channel
// would consult the WARLOCK's (charm-immune by this very feature) immunities
// and self-suppress the reflection; the charmer's own immunity face is the
// isCharmedImmune oracle's lane, not this application seam's.
const CHARM_REFLECTION_DURATION = '1 minute'; // PHB 2014 Archfey Beguiling Defenses

function buildBeguilingCharmHandler({ promptId, campaignName, playerName, charmerName, saveDc, saveType, featureName }) {
    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;
        window.removeEventListener('save-result', handleSaveResult);

        const { success, total, roll, bonus } = event.detail;

        const existing = await getRuntimeValue('campaign', 'lastAttack', campaignName);
        if (existing) {
            await setRuntimeValue('campaign', 'lastAttack', {
                ...existing,
                saveResult: success ? 'success' : 'failure',
                saveDc,
                saveType,
                saveRoll: roll,
                saveBonus: bonus,
                saveTotal: total,
                timestamp: Date.now(),
            }, campaignName);
        }

        if (!success) {
            const cs = await getCombatContext(campaignName);
            const conditionDef = { key: 'charmed', label: 'Charmed' };
            addCondition({ combatSummary: cs, creatureName: charmerName, conditionDef, dc: saveDc, ability: saveType, getRuntimeValue, setRuntimeValue, campaignName });
            addExpiration({
                attackerName: playerName,
                targetName: charmerName,
                effects: [{ type: 'charmed', condition: 'charmed' }],
                campaignName,
                ...clauseDurationClock(CHARM_REFLECTION_DURATION),
            });
            addEntry(campaignName, {
                type: 'condition',
                action: 'applied',
                characterName: charmerName,
                condition: 'Charmed',
                reason: featureName,
                note: `${charmerName} is Charmed by ${playerName} — ${featureName} turned their charm back on them. The charm ends if ${charmerName} takes any damage (GM-adjudicated) or after 1 minute.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
        } else {
            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                targetName: charmerName,
                saveDc,
                saveType,
                success: true,
                saveRoll: roll,
                saveBonus: bonus,
                description: `${charmerName} succeeded on ${saveType} save (DC ${saveDc}) — ${featureName} does not impose the reflected charm.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
        }
    };
    return handleSaveResult;
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Beguiling Defenses';

    // No-fallback law (charter Class A — fixpass#1118 S49 face [b]): the row's
    // uses face is validated at handle() ENTRY — BEFORE the combat read and
    // every spend (the resolveDreadAmbushRowFaces placement canon; both
    // activations read combat state first). A CORRUPT declared cap refuses
    // loudly naming the defect: console.error + refusal row + popup, ZERO
    // writes (no heal, no save prompt, no slot spend). S260: an UNDECLARED
    // cap (resolveRowUses null — the 2014 row, book-verified unlimited) is
    // NOT a refusal face — it rides the unlimited leg of the shared gate.
    const maxUses = resolveRowUses(auto);
    if (maxUses === undefined) {
        console.error('[beguilingDefensesHandler] Refusing — automation row carries no usable uses count (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'uses_invalid', why: "the automation row's use count could not be resolved" });
        return infoPopup(featureName, `${featureName} refused: the automation row's use count could not be resolved. Nothing spent.`, auto);
    }

    // No-fallback law (charter Class A — fixpass#1160 S94a): the row's
    // saveType face is validated at handle() ENTRY alongside uses — BOTH
    // ruleset lanes consume it (the 2024 retaliation save + the 5e charm
    // reflection), so one entry guard serves both (the S49 face-[b] shape).
    // Census: BOTH disk rows (public/data/classes.json +
    // public/data/2024/classes.json Beguiling Defenses) AUTHOR saveType 'WIS'
    // → the retired `auto.saveType || 'WIS'` tails in both activation lanes
    // were corrupt-only. Truthiness guard = the exact inverse of the retired
    // tail's trigger (the tail fired on any falsy). A corrupt row refuses
    // loudly naming the defect: console.error + refusal row + popup, ZERO
    // writes (no heal, no save prompt, no slot spend), BEFORE the combat read.
    if (!auto.saveType) {
        console.error('[beguilingDefensesHandler] Refusing — automation row carries no saving throw type (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'saveType_missing', why: "the automation row's saving throw type could not be resolved" });
        return infoPopup(featureName, `${featureName} refused: the automation row's saving throw type could not be resolved. Nothing spent.`, auto);
    }

    // B2-9(b) ruleset gate (owner ruling 2026-12-20): this handler implemented
    // the 2024 behavior ONLY. The two editions' Beguiling Defenses are
    // different reactions:
    //   2014 PHB (Archfey 10): charm ATTEMPT trigger — the charmer makes a WIS
    //     save vs your warlock spell DC or is Charmed by you for 1 minute or
    //     until it takes any damage (activateBeguilingDefenses5e).
    //   2024 PHB (Archfey 10): "immediately after a creature you can see hits
    //     you with an attack roll" — halve the damage + the attacker makes a
    //     WIS save or takes Psychic damage equal to the damage you take
    //     (activateBeguilingDefenses2024, the pre-ruling lane).
    // Rules absent → '5e' (rulesFactory.js:27 app-wide canonical; #695/B5-7).
    const is2024 = (playerStats.rules || '5e') === '2024';
    if (is2024) {
        return activateBeguilingDefenses2024(action, playerStats, campaignName, _characters, maxUses);
    }
    return activateBeguilingDefenses5e(action, playerStats, campaignName, maxUses);
}

// The 2024 activation — the pre-B2-9 flow, unchanged bytes.
async function activateBeguilingDefenses2024(action, playerStats, campaignName, _characters, maxUses) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Beguiling Defenses';

    // 1. Get the last attack roll against the player
    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    if (!attackEvent || attackResult.targetName !== playerName) {
        return infoPopup(featureName, `No recent attack roll against you found. ${featureName} can only be used as a Reaction shortly after an attack roll.`, auto);
    }

    const attackerName = attackResult.attackerName || 'Attacker';
    // Validate-first guard (charter Class A — fixpass#1166 S100[a], the #842
    // NaN-GATE family idiom this file's uses gate already carries): the
    // findLastAttack producer ALWAYS authors totalDamage as a number (the null
    // stamp resolves to a zeroed record; the record leg coerces primary/
    // secondary through `|| 0`), so a non-finite face can ONLY be a corrupt
    // stored lastAttack. The retired `|| 0` tail laundered that corrupt NaN
    // into an honest-looking "0 damage" claim on the activation log + popup
    // and armed a 0-stakes retaliation save. Refuse loudly naming the defect,
    // ZERO writes (no heal, no save prompt, no use spend) — a corrupt store is
    // NOT a no-damage face, so per the refusalLog W13=A header this developer
    // data-hole guard stays console-only (no refusal row). Finiteness, not
    // typeof. The healthy zero face (totalDamage 0 — an attack that dealt no
    // damage) stays byte-identical: 0 is finite and proceeds exactly as before.
    if (!Number.isFinite(attackResult.totalDamage)) {
        console.error('[beguilingDefensesHandler] Refusing Beguiling Defenses — the last attack record carries no finite totalDamage:', playerName);
        return infoPopup(featureName, `${featureName} could not be used — the recent attack record carries no usable damage total. Nothing was spent.`, auto);
    }
    const totalDamage = attackResult.totalDamage;
    const halfDamage = Math.floor(totalDamage / 2);
    // #1152[a]/#1142 typeWord honest-absence lineage (#1154's array adaptation,
    // fixpass#1158 S92): the fabricated 'unknown' label is RETIRED — the
    // activation log-row + popup claims carry the type parenthetical ONLY when
    // the attack record is typed (byte-identical to before); a typeless record
    // (the #668 canonical [] stamp, a degenerate [null] array, or a missing
    // face — the #1138-deferred prose-only rows keep these LIVE in production)
    // claims the damage with NO type word and NO empty parens.
    const damageTypesLabel = (attackEvent.damageTypes || []).join(', ');
    const damageTypeClaim = damageTypesLabel ? ` (${damageTypesLabel})` : '';

    // 2. Uses gate — shared; maxUses is the validate-first-proven row face
    // from handle() entry. S260: a row declaring NO cap (the 2014 face) rides
    // the unlimited leg — no counter read, no writes.
    const useGate = await gateBeguilingUses(auto, maxUses, playerStats, featureName, campaignName);
    if (useGate.popup) return useGate.popup;
    const { currentUses, unlimited } = useGate;

    // 3. Increment use counter — declared-cap rows only (the unlimited face
    // has no counter to spend; a cap the row does not declare is never
    // fabricated, in either direction).
    if (!unlimited) await setRuntimeValue(playerName, USES_KEY, currentUses + 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const healedAmount = await applyBeguilingHeal({ cs, halfDamage, playerName, playerStats, campaignName, featureName, attackerName });

    const targetName = resolveBeguilingAttackerName(cs, playerName, attackerName);

    // 6. Build save DC and create save listener for the attacker
    const saveDc = buildSaveDc(auto, playerStats);
    // fixpass#1160 S94a: the `|| 'WIS'` tail is RETIRED — saveType is the
    // validate-first-proven row face from handle() entry (the S49 face-[b]
    // placement canon: single validate, single refusal; both lanes share it).
    const saveType = auto.saveType;

    const { promptId } = createSaveListener(campaignName, {
        targetName,
        saveType,
        saveDc,
    });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} activated ${featureName} against ${attackerName}. Attack dealt ${totalDamage} damage${damageTypeClaim}. Damage halved — ${playerName} healed for ${healedAmount} HP. ${targetName} must make ${saveType} save (DC ${saveDc}) or take ${halfDamage} Psychic damage.`,
        targetName,
        promptId,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });

    const handleSaveResult = buildBeguilingSaveHandler({ promptId, cs, halfDamage, campaignName, playerName, targetName, saveDc, saveType, featureName, characters: _characters });

    window.addEventListener('save-result', handleSaveResult);

    // 7. Build the popup description
    let description = `Attacker: <b>${targetName}</b><br/>`;
    description += `Attack dealt <b>${totalDamage}</b> damage${damageTypeClaim}.<br/>`;
    description += `<b>Damage Halved:</b> You heal for <b>${halfDamage}</b> HP (half of ${totalDamage}).<br/><br/>`;
    description += `<b>Psychic Retaliation:</b> ${targetName} must make a <b>${saveType}</b> saving throw (DC ${saveDc}). On a failure, they take <b>${halfDamage} Psychic damage</b>.<br/><br/>`;
    // S260: the uses-remaining claim rides the DECLARED cap only — the
    // unlimited face (the 2014 row) states no cap, so the popup states none.
    if (!unlimited) description += `<em>Uses remaining: ${maxUses - currentUses - 1} / ${maxUses} (Long Rest).</em>`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
            saveType,
            saveDc,
            damageType: 'Psychic',
            targetName,
        },
        resolved: true, // ledger #21 Design I — heal applied + retaliation save armed + use spent on a declared-cap row (committed use; the S260 unlimited row spends no use); charges the reaction
    };
}

// The 5e activation — the 2014 charm reflection built per the B2-9 ruling
// (book cites + resolution lane: buildBeguilingCharmHandler above).
async function activateBeguilingDefenses5e(action, playerStats, campaignName, maxUses) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Beguiling Defenses';

    // 1. The last event must be a charm attempt against the player.
    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    if (!attackEvent || attackResult.targetName !== playerName) {
        return infoPopup(featureName, `No recent charm attempt against you found. ${featureName} can only be used as a Reaction when a creature attempts to charm you.`, auto);
    }
    const saveConditions = (attackEvent.saveConditions || []).map(c => String(c).toLowerCase());
    if (!saveConditions.includes('charmed')) {
        return infoPopup(featureName, `The last roll against you was not a charm attempt — ${featureName} can only be used as a Reaction when a creature attempts to charm you.`, auto);
    }
    const charmerName = attackResult.attackerName;
    if (!charmerName) {
        // Validate-first: a charm attempt with no identifiable source is a
        // producer data hole — loud refusal naming the defect, zero writes
        // (no use spend, no prompt, no row).
        console.error('[beguilingDefenses] Refusing Beguiling Defenses — the charm attempt record carries no attackerName:', playerName);
        return infoPopup(featureName, `${featureName} could not be used — the charm attempt against you carries no identifiable creature. Nothing was spent.`, auto);
    }

    // 2. Uses gate — shared; maxUses is the validate-first-proven row face
    // from handle() entry. S260: the 2014 row declares NO cap — the unlimited
    // leg proceeds with no counter read and no writes.
    const useGate = await gateBeguilingUses(auto, maxUses, playerStats, featureName, campaignName);
    if (useGate.popup) return useGate.popup;
    const { currentUses, unlimited } = useGate;

    // 3. Increment use counter — shared; declared-cap rows only (the
    // unlimited face has no counter to spend).
    if (!unlimited) await setRuntimeValue(playerName, USES_KEY, currentUses + 1, campaignName);

    // 4. The reflection save — the charmer's WIS save vs your warlock spell
    // DC ("your warlock spell save DC" — the row's saveDc:'ability' +
    // saveAbility:'CHA' resolves through buildSaveDc).
    const saveDc = buildSaveDc(auto, playerStats);
    // fixpass#1160 S94a: the `|| 'WIS'` tail is RETIRED — saveType is the
    // validate-first-proven row face from handle() entry (the S49 face-[b]
    // placement canon: single validate, single refusal; both lanes share it).
    const saveType = auto.saveType;

    const { promptId } = createSaveListener(campaignName, {
        targetName: charmerName,
        saveType,
        saveDc,
    });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} turned ${charmerName}'s charm back on them. ${charmerName} must make ${saveType} save (DC ${saveDc}) or be charmed by ${playerName} for 1 minute or until it takes any damage.`,
        targetName: charmerName,
        promptId,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });

    const handleSaveResult = buildBeguilingCharmHandler({ promptId, campaignName, playerName, charmerName, saveDc, saveType, featureName });

    window.addEventListener('save-result', handleSaveResult);

    // 5. Build the popup description.
    let description = `Charmer: <b>${charmerName}</b><br/>`;
    description += `The charm is turned back on them: <b>${charmerName}</b> must make a <b>${saveType}</b> saving throw (DC ${saveDc}).<br/>`;
    description += `On a failure, they are <b>Charmed by you for 1 minute</b> — or until they take any damage (GM-adjudicated).<br/><br/>`;
    // S260: the uses-remaining claim rides the DECLARED cap only — the
    // unlimited face (the 2014 row) states no cap, so the popup states none.
    if (!unlimited) description += `<em>Uses remaining: ${maxUses - currentUses - 1} / ${maxUses} (Long Rest).</em>`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
            saveType,
            saveDc,
            targetName: charmerName,
        },
        resolved: true, // ledger #21 Design I — reflection save armed + use spent on a declared-cap row (committed use; the S260 unlimited row spends no use); charges the reaction
    };
}
