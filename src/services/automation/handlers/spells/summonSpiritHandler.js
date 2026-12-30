import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { setTempHpOnKey } from '../buffs/tempHpService.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { rollExpression, rollD20 } from '../../../dice/diceRoller.js';
import storage from '../../../ui/storage.js';
import cloneDeep from 'lodash/cloneDeep.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { getMonsterSaveBonuses, getNextUniqueMonsterName } from '../../../encounters/encounterToInitiative.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

function getTargetEffects() {
    const stored = getRuntimeValue('campaign', 'targetEffects');
    return stored || [];
}

function getSlotLevel(action) {
    const auto = action.automation;
    if (auto?.slotLevel) return auto.slotLevel;
    if (action.metaCtx?.slotLevel) return action.metaCtx.slotLevel;
    if (action.spell?.level) return action.spell.level;
    return auto?.baseLevel || 3;
}

function getSpellSaveDc(playerStats) {
    // Class A (gated item 2 / ledger #479): the retired `|| (8 + (proficiency || 2))`
    // tail FABRICATED a DC on a corrupt row — the raw cached builder value rides;
    // the caller (applySummonDuration) refuses loudly on its absence.
    return playerStats.spellAbilities?.saveDc;
}

function getSpellAttackModifier(playerStats) {
    return playerStats.spellAbilities?.toHit || 0;
}

function getSpellcastingModifier(playerStats) {
    return playerStats.spellAbilities?.modifier || 0;
}

function getWisdomModifier(playerStats) {
    const wis = playerStats.abilities?.find(a => a.name === 'Wisdom');
    // Class A (no-fallback law) + family direct-row shape: return the raw SIGNED modifier
    // (Number-normalized) — the `|| 0` tail FABRICATED a 0 on a corrupt/missing Wisdom row,
    // which foldRowDice (:81/:87/:93) bakes into the spirit's damage_dice_primary/secondary
    // + description ("1d8+2+0") as a resolving creature write. The caller (performSummon)
    // validates finiteness and refuses loudly; rules-true 0/negative WIS passes finite.
    return Number(wis?.bonus);
}

function getCharismaModifier(playerStats) {
    const cha = playerStats.abilities?.find(a => a.name === 'Charisma');
    // Class A (no-fallback law) + family direct-row shape: return the raw SIGNED modifier
    // (Number-normalized) — the `|| 0` tail FABRICATED a 0 on a corrupt/missing Charisma
    // row, which rides the spirit creature's chaModifier field (buildSpiritCreature →
    // spiritWarlockOptions — a resolving creature write) AND bakes into Create Thrall temp
    // HP (applyThrallTempHp: warlock level + CHA). The caller (performSummon) validates
    // finiteness and refuses loudly; rules-true 0/negative CHA passes finite.
    return Number(cha?.bonus);
}

async function loadMonsterData(monsterIndex) {
    const monsters = await loadMonsters();
    const monster = monsters.find(m => m.index === monsterIndex);
    if (!monster) {
        console.error(`[summonSpirit] Monster "${monsterIndex}" not found in monsters.json`);
        return null;
    }
    return monster;
}

// Negative caster modifiers fold tokens like "2d12+3+spellcasting modifier"
// to "2d12+3+-1" — parseExpression's ([+-]\d+)+ tail rejects the "+-"
// collision, canRollExpression goes false and the damage chip dies silently.
// Collapse double-sign runs to their arithmetic total ("+3+-1" → "+2";
// lone "+-3" → "-3"; "+0" folds are kept).
function normalizeSigns(text) {
    let out = String(text);
    out = out.replace(/([+-]\d+)((?:\+-\d+)+)/g, (run) => {
        const sum = (run.match(/[+-]\d+/g) || []).reduce((acc, seg) => acc + parseInt(seg, 10), 0);
        return sum < 0 ? `-${Math.abs(sum)}` : `+${sum}`;
    });
    out = out.replace(/\+-(\d+)/g, '-$1');
    return out;
}

// MA-0551 twin law (run2#3423, mirrored in primalCompanionHandler): the fold
// may only REWRITE keys the row already authors — it never invents them. A
// pure-save row (no damage_dice_primary/description keys) has nowhere to fold
// tokens and stays byte-identical.
function foldRowDice(row, { slotLevel, spellAttackMod, wisModifier, spellcastingModifier }) {
    const resolved = { ...row };
    if (resolved.damage_dice_primary != null) {
        resolved.damage_dice_primary = normalizeSigns(String(resolved.damage_dice_primary)
            .replace(/WIS modifier/gi, String(wisModifier))
            .replace(/spellcasting modifier/gi, String(spellcastingModifier))
            .replace(/spell level/gi, String(slotLevel)));
    }
    if (resolved.damage_dice_secondary != null) {
        resolved.damage_dice_secondary = normalizeSigns(String(resolved.damage_dice_secondary)
            .replace(/WIS modifier/gi, String(wisModifier))
            .replace(/spellcasting modifier/gi, String(spellcastingModifier))
            .replace(/spell level/gi, String(slotLevel)));
    }
    if (resolved.description != null) {
        let desc = String(resolved.description);
        desc = desc.replace(/WIS modifier/gi, String(wisModifier));
        desc = desc.replace(/\+?spell attack modifier/gi, () => (spellAttackMod < 0 ? `-${Math.abs(spellAttackMod)}` : `+${spellAttackMod}`));
        desc = desc.replace(/spell level/gi, String(slotLevel));
        desc = desc.replace(/spellcasting modifier/gi, String(spellcastingModifier));
        resolved.description = normalizeSigns(desc);
    }
    return resolved;
}

// MA-0551 twin law (run2#3423, mirrored in primalCompanionHandler): the disk
// authors caster-dependent attack rows with an EXPLICIT `attack_bonus: null`
// placeholder — stamping those with the caster's spell attack modifier is the
// fold's real contract. Rows that never authored the key (disk pure-save rows:
// bestial-spirit-land "— Charge" / bestial-spirit-water "— Grapple" /
// giant-spider "Web") stay BYTE-IDENTICAL: a fabricated attack_bonus beside a
// save_dc trips isCompositeAttackSaveRow (MonsterCardModal.jsx:1530-1531) and
// reclassifies the pure-save row as an attack+save fork, violating MA-0551's
// "Pure-save rows (no attack_bonus) … are byte-identical" invariant. The
// retired `save_dc === 20` magic sentinel stomped the disk's self-consistent
// "DC 20" prose+data rows to the caster DC — disk rows are canonical, the
// authored DC wins; no placeholder convention ever justified the swap.
function resolveMonsterActions(monster, mods) {
    return (monster.actions || []).map(action => {
        const resolved = foldRowDice(action, mods);
        if (resolved.attack_bonus === null) {
            resolved.attack_bonus = mods.spellAttackMod;
        }
        return resolved;
    });
}

// MA-0467: reactions fold the SAME dice tokens as actions ("spell level" →
// slotLevel, WIS/spellcasting mod) — previously omitted entirely, leaving
// summoned combatants with reactions:None and unnormalized "+spell level"
// prose (stricter block than MA-0465's action-dice gap). attack_bonus/
// save_dc stay untouched: a reaction row must never gain a false auto-hit
// attack affordance. automation/usage ride the row byte-shape unchanged.
function resolveMonsterReactions(monster, mods) {
    return (monster.reactions || []).map(row => foldRowDice(row, mods));
}

function resolveSummonedHp({ baseHp, auto, slotLevel, scale, halveHp }) {
    let hp = scale
        ? baseHp + (auto.hpPerLevelAbove || 0) * Math.max(0, slotLevel - (auto.baseLevel || slotLevel))
        : baseHp;
    // CLA-252: the Phantasmal Creatures free (spectral) cast halves the summoned creature's HP.
    if (halveHp) {
        hp = Math.max(1, Math.floor(hp / 2));
    }
    return hp;
}

function spiritWarlockOptions(options, playerStats) {
    return {
        warlockLevel: options.warlockLevel || playerStats.level,
        chaModifier: options.chaModifier || 0,
    };
}

function buildSpiritCreature({ monster, displayName, casterName, initiativeValue, slotLevel, auto, playerStats, options = {} }) {
    const baseAc = typeof monster.armor_class === 'number' ? monster.armor_class : 10;
    const baseHp = monster.hit_points || 10;
    const scale = auto.scale !== false;

    // SP-114: canonical summon stat blocks with a fixed block AC (Summon
    // Aberration et al.) scale Hit Points only — AC stays the base
    // armor_class from monsters.json. SP-015: a block that spells its AC as
    // "11 + the spell's level" opts in via armor_class_scales_with_slot
    // (bestial-spirit-* only) — every unflagged summon is byte-identical.
    const acScales = scale && monster.armor_class_scales_with_slot === true;
    const ac = baseAc + (acScales ? slotLevel : 0);
    const hp = resolveSummonedHp({ baseHp, auto, slotLevel, scale, halveHp: options.halveHp });

    const spellAttackMod = getSpellAttackModifier(playerStats);
    const wisModifier = getWisdomModifier(playerStats);
    const spellcastingModifier = getSpellcastingModifier(playerStats);

    const actions = resolveMonsterActions(monster, { slotLevel, spellAttackMod, wisModifier, spellcastingModifier });

    if (options.createThrall) {
        // CLA-066: Hex rider transport (CLA-036 Bestial Fury byte-shape) —
        // the thrall's weapon attack rows arm the hit-confirmed extra-Psychic
        // leg (resolveCreateThrallRiderHit) when the target is under the
        // warlock's Hex; once per thrall per round (`_CreateThrall_usedRound`
        // latch, sneak-step convention). Save rows stay inert (never pass
        // through the attack-chip press).
        const thrallHexBonus = options.thrallHexBonus || { expression: '1d6', damageType: 'Psychic' };
        actions.forEach(row => {
            if (row.attack_bonus != null && row.save_dc == null) {
                row.thrall_hex_rider = true;
                row.thrall_hex_bonus = thrallHexBonus;
            }
        });
        actions.push({
            name: "Psychic Strike",
            casting_time: "Bonus Action",
            description: `The thrall lashes out with psychic energy. Make a spell attack roll. On a hit, the target takes 1d6 Psychic damage. This bonus action can only be used on a creature under the warlock's Hex spell.`,
            attack_bonus: spellAttackMod,
            damage_dice_primary: "1d6",
            damage_type_primary: "Psychic",
        });
    }

    return {
        name: displayName,
        type: 'npc',
        monsterType: monster.type,
        initiative: String(initiativeValue - 0.1),
        targetName: null,
        ac,
        resistances: monster.damage_resistances || [],
        immunities: monster.damage_immunities || [],
        concentration: null,
        maxHp: hp,
        currentHp: hp,
        saveBonuses: getMonsterSaveBonuses(monster),
        monsterIndex: monster.index,
        size: monster.size || 'Medium',
        speed: monster.speed || { walk: '30 ft.' },
        actions,
        reactions: resolveMonsterReactions(monster, { slotLevel, spellAttackMod, wisModifier, spellcastingModifier }),
        summonedBy: casterName,
        summonSource: 'spell',
        createThrall: options.createThrall === true,
        ...spiritWarlockOptions(options, playerStats),
    };
}

function infoPopup(action, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation?.type,
            description,
            automation: action.automation,
        },
    };
}

function getCasterInitiativeValue(combatSummary, casterName) {
    const casterCreature = combatSummary.creatures.find(c => c.name === casterName);
    let initiativeValue = 0;
    if (casterCreature?.initiative !== '' && casterCreature?.initiative !== undefined) {
        initiativeValue = parseInt(casterCreature.initiative, 10) || 0;
    }
    const casterInitBonus = casterCreature?.initiativeBonus || 0;
    // Canonical d20 lane (fix#169 recipe, primalCompanionHandler twin): the
    // summon initiative fallback rolls through diceRoller so global
    // dice-seeding and the GM overlay see it — never raw Math.random
    // (backlog ⚠ run2#1930; the value IS a d20 roll, the engine is the lane).
    return initiativeValue || (rollD20() + casterInitBonus);
}

// SP-114: Create Thrall (2024 Warlock lv14 major) is the ONLY data source that
// modifies Summon Aberration (no Concentration, 1 minute, temp HP, Hex rider).
// Gate every thrall-specific behavior on the caster actually holding the feature —
// never on the spell name alone (a Wizard's Summon Aberration is canonical).
function featureHasThrallAutomation(f, spellName) {
    const autos = Array.isArray(f.automation) ? f.automation : [f.automation].filter(Boolean);
    return autos.some(a => a && a.type === 'create_thrall' && a.spell === spellName);
}

function rawThrallFeatures(playerStats) {
    const klasses = playerStats?.class || {};
    const subclass = klasses.subclass || {};
    return [
        ...(klasses.class_levels || []).flatMap(cl => cl.features || []),
        ...(subclass.class_levels || []).flatMap(cl => cl.features || []),
        // CLA-066 hydration: 2024 majors store features FLAT (classes.json
        // majors[].features; subclasses=[]) — scan them here too.
        ...(subclass.features || []),
        ...(klasses.major?.features || []),
    ];
}

function hasCreateThrallFor(playerStats, spellName) {
    // CLA-066: runtime automation.specialActions is the canonical shape for
    // 2024 — the automationCollector flattens majors correctly, while
    // runtime class.subclass is `{ name }` only. Gate on the collected
    // automation first, then fall back to raw feature scans (legacy 5e
    // class_levels + hydrated flat major/subclass features).
    const specialActions = (playerStats?.automation || {}).specialActions || [];
    if (specialActions.some(a => a && a.type === 'create_thrall' && a.spell === spellName)) {
        return true;
    }
    return rawThrallFeatures(playerStats).some(f => featureHasThrallAutomation(f, spellName));
}

// CLA-066: rider die/damage type authored on the feature's attack_rider
// automation (collected into playerStats.automation.passives); canonical
// fallback is the lv1-4 Hex bonus die.
function resolveThrallHexBonus(playerStats) {
    const rider = (playerStats?.automation?.passives || []).find(p => p.type === 'attack_rider' && p.trigger === 'companion_aberration_hit');
    return {
        expression: rider?.damageExpression || '1d6',
        damageType: rider?.damageType || 'Psychic',
    };
}

// Duration → expiry-clock verdict (owner duration law, AGENTS.md restated
// 2026-11-29 — supersedes policy T3: ≥1-minute durations ride the UNIVERSAL
// ELAPSED-TIME LADDER class via sweepClassForRounds — 1 min 'combat',
// 1 hour 'rest'). Re-uses the canonical parsers from zoneDurationClock.js
// (webAreaSaveHandler.parseWebDurationExpiry twin): sub-minute "N rounds"
// arms a finite rounds:N clock; ≥1-minute durations ride
// clauseDurationClock's canonical finite+class shape — the disk
// 'Concentration, up to 1 hour' Summon spells convert to 1×600 = 600 rounds
// carrying until:'rest' (expirationQueue.js, zoneDurationClock.js canonical).
// The 2026-10
// rounds: Infinity sentinel is RETIRED — never emitted or shadowed here.
// Indefinite/unparseable ⇒ null (MA-1215: never invent a clock). The verdict
// also carries `clause` — the authored display time-word ('1 minute',
// '10 minutes', '2 rounds') for the marker/label duration claim (run2#1972):
// the claim exists exactly when the clock does, from the same parse.
function summonDurationExpiry(duration) {
    const lower = String(duration || '').toLowerCase();
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null, clause: `${rounds} round${rounds === 1 ? '' : 's'}` };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) {
        // Display clause = the authored count+unit as stamped ('10 minutes');
        // the clock arms the law-converted count. Same pattern
        // clauseDurationClock just matched (zoneDurationClock.js read-only).
        const clause = lower.match(/(\d+)\s*_?\s*(minute|hour)/);
        return { ...combatScoped, clause: `${clause[1]} ${clause[2]}${clause[1] === '1' ? '' : 's'}` };
    }
    return null;
}

// run2#1972 honest duration claim: the no-Concentration te marker and the cast
// log label must state the STAMPED duration — never a hardcoded '1_minute'
// (pre-fix, 10-minute AND Instantaneous casts also wrote '1_minute'). The
// claim rides the SAME parser verdict as the expiry clock
// (summonDurationExpiry): a duration the clock refuses gets NO claim either —
// 'Instantaneous' (the spell ends as cast; disk Find Steed) and unparseable
// text (the LOUD-refusal seam) both fall out of the parser, no-fallback law.
// CLA-066 Create Thrall rides the feature-law override ("Duration becomes
// 1 minute", 2024 classes.json) exactly as the clock branch does. The
// Concentration face keeps the canonical 'concentration' latch (the one live
// duration consumer — concentrationService filters on it verbatim).
function resolveSummonDurationClaim({ noConcentration, createThrall, durationText }) {
    if (!noConcentration) return { marker: 'concentration', clause: null };
    const effective = createThrall ? '1 minute' : String(durationText || '');
    const expiry = summonDurationExpiry(effective);
    return expiry
        ? { marker: expiry.clause.replace(/\s+/g, '_'), clause: expiry.clause }
        : { marker: undefined, clause: null };
}

function resolveSummonFlags(playerStats, action) {
    // CLA-252: a Phantasmal Creatures free cast (spellPreparationService stamps the spell)
    // summons a spectral creature with halved HP; a normal slotted cast keeps full HP.
    const phantasmalPassive = (playerStats.automation?.passives || []).find(p => p.type === 'phantasmal_creatures');
    const isPhantasmalFreeCast = !!action.spell?._phantasmalCreatures;
    const halveHp = isPhantasmalFreeCast && !!(phantasmalPassive?.halvesHp ?? action.spell?._phantasmalHalvesHp);
    return { isPhantasmalFreeCast, halveHp };
}

function applyThrallTempHp(creature, playerStats, campaignName) {
    // Class A (modifier-laundering family): BOTH consumed faces of the Create Thrall
    // temp-HP grant (warlock level + CHA) are guarded at the caller (performSummon) —
    // the chaModifier face (the retired `|| 0` tail FABRICATED a 0 CHA term) and the
    // LEVEL face (the retired `(level || 0)` tail FABRICATED a 0 level term, and a
    // string level string-concatenated tempHp). The resolvers are raw/Number-normalized
    // and the caller validates finiteness, refusing the WHOLE summon loudly BEFORE this
    // grant (zero writes: no creature push, no temp HP), so a corrupt/missing row never
    // reaches setTempHpOnKey. Rules-true 0/negative CHA and finite levels fold signed
    // unchanged.
    const chaMod = getCharismaModifier(playerStats);
    const tempHp = playerStats.level + chaMod;
    setTempHpOnKey(creature.name, 'tempHp', tempHp, campaignName);
    return tempHp;
}

// SP-005: unique combatant name + one 'summoned' te marker PER spawn.
// The old dedup-by-name silently dropped markers for repeat same-variant
// summons (all sharing the bare variant name), emptying te across multi-cast.
// SP-004 mirrors this: unique name first, then a FRESH marker array appended
// with spread (never mutated in place — dirty-check new===old skips the POST).
// The duration token rides the stamped-duration claim (run2#1972 —
// resolveSummonDurationClaim); an Instantaneous or refused cast claims NO
// duration and the key is omitted.
function buildSummonedMarker(creatureName, casterName, durationMarker) {
    const marker = {
        target: creatureName,
        source: casterName,
        effect: 'summoned',
        summonSource: 'spell',
    };
    if (durationMarker !== undefined) marker.duration = durationMarker;
    return marker;
}

// SP-005 defect A: a leveled summon whose slot could NOT be paid (popup
// advisory, base lv exhausted) must REFUSE — zero spawn, zero `summons` log,
// no higher-slot auto-upcast. Driven by the payment outcome stamped onto
// metaCtx by prepareSpellCast so PASS casts (which paid at stage 1) are never
// blocked; free/psionic/quick-ritual casts stay allowed. Only fires when
// slotConsumed is explicitly false (undefined = unstamped legacy callers/tests).
function resolveUnpaidSummonRefusal(action) {
    const mc = action.metaCtx || {};
    if (mc.freeCastUsed === true || mc.quickRitualUsed === true || mc._psionicUsed === true) return null;
    if (mc.slotConsumed === false) {
        return `No spell slot available at level ${getSlotLevel(action)} — ${action.name} summon refused.`;
    }
    return null;
}

async function refuseUnpaidSummon(action, playerStats, campaignName, reason) {
    const casterName = playerStats.name;
    await addEntry(campaignName, {
        type: 'automation',
        characterName: casterName,
        automationType: 'summon_refused',
        name: action.name,
        description: `${casterName} — ${reason}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[summonSpiritHandler:refused-log-error]', e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation?.type,
            description: reason,
            automation: action.automation,
        },
    };
}

// SP-114: spell-end removal clock. OWNER DURATION LAW (AGENTS.md restated
// 2026-11-29 — supersedes policy T3): sub-minute "N rounds" durations arm
// finite clocks; ≥1-minute durations ("Concentration, up to 1 hour" et al.)
// arm the canonical FINITE count at 1 round = 6 seconds (1 hour ⇒ 600
// rounds) carrying the until:'combat' sweep marker — a new initiative roll,
// short rest, or long rest drains the clock even before the count matures.
// The 2026-10 rounds: Infinity sentinel is RETIRED; the retired CLA-334
// bare minutes×10/hours×600 countdown must not be re-armed HERE either — the
// parser's finite+marker shape is the only ≥1-minute arm.
// cleanupConcentrationEffects consumes (and drains) this same entry on an
// earlier concentration break. CLA-066: a Create Thrall caster drops
// Concentration but keeps the feature-law "Duration becomes 1 minute"
// (2024 classes.json Create Thrall description) — ≥1 minute ⇒ 10 rounds +
// the until:'combat' marker (§38 — no competing clocks).
function applySummonDuration({ noConcentration, createThrall, casterName, action, auto, playerStats, combatSummary, campaignName }) {
    const effects = [{ type: 'remove_summoned_creatures', spell: action.name }];
    if (!noConcentration) {
        // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration DC
        // IS the caster's spell-save DC (the cached builder value), never an invented
        // formula. Class A (gated item 2): the retired `|| 8 + (proficiency || 2)`
        // tail (struck in getSpellSaveDc) FABRICATED a DC on a corrupt row — loud
        // refusal + skip the stamp, never a fabricated concentration DC.
        const concentrationDc = getSpellSaveDc(playerStats);
        if (!concentrationDc) {
            console.error('[summonSpirit] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', casterName);
        } else {
            addConcentration(combatSummary, casterName, action.name, concentrationDc);
        }
        const durationText = String(action.spell?.duration || auto.duration || '');
        const expiry = summonDurationExpiry(durationText);
        // LOUD-refusal symmetry (no-fallback law / MA-1215, same verdict as the
        // no-Concentration face below): an absent or unparseable duration must
        // NOT silently register the undefined-rounds hold — addExpiration's
        // `rounds ?? Infinity` would land a dead entry (no expireOnCreatureName
        // anchor, no sweep marker) that never matures and never despawns. Refuse
        // the clock LOUD; the summon is still removed on a concentration break by
        // cleanupConcentrationEffects' removeSummonedCreatures (summonedBy /
        // summonSource filter), which never reads pendingExpirations — no orphan.
        if (!expiry) {
            console.error(`[summonSpiritHandler] Unparseable Concentration summon duration "${durationText}" for ${action.name} — expiry clock refused, no fabricated default`);
            return;
        }
        addExpiration({ attackerName: casterName, targetName: casterName, effects, campaignName, rounds: expiry.rounds, until: expiry.until });
        return;
    }
    // CLA-138: any no-Concentration summon with a FINITE duration carries a
    // hard expiry clock (§38: ONE addExpiration) — the no-Concentration option
    // shortens duration to 1 minute, and an unclocked finite summon never
    // despawns. Create Thrall's feature-law 1 minute is ≥1 minute ⇒ the
    // canonical finite+marker arm (10 rounds + until:'combat', owner duration
    // law 2026-11-29); every other lane honors the stamped/disk duration value.
    // fix#351(b) RAW adjudication — the `|| 10` fallback is deleted: an
    // INSTANTaneous-duration summon carries NO expiry clock. Disk BY-name law:
    // public/data/spells.json 'Find Steed' duration: "Instantaneous" AND
    // public/data/2024/spells.json 'Find Steed' duration: "Instantaneous" —
    // Instantaneous means the spell resolves as it is cast and ENDS; the steed
    // persists until dismissed (RAW 'until dismissed', no duration buff to
    // clock). Fabricating a 10-round despawn clock on it violated RAW
    // (fix#337S stamp / #951 FLAGGED pin). An unparseable, NON-instantaneous
    // duration is LOUD-refused with no clock rather than given a fabricated
    // default (no-fallback law).
    const durationText = String(action.spell?.duration || '');
    if (/instantaneous/i.test(durationText)) return;
    // CLA-066 Create Thrall rides the canonical parser too — BY-name disk law
    // public/data/2024/classes.json 'Create Thrall' description: "Duration
    // becomes 1 minute" ⇒ clauseDurationClock('1 minute') = finite 10
    // rounds + until:'combat' sweep marker (the hand-rolled retired Infinity
    // sentinel is GONE — Lane 1 ×10 flip, 2026-11-29).
    const expiry = createThrall
        ? clauseDurationClock('1 minute')
        : summonDurationExpiry(durationText);
    if (!expiry) {
        console.error(`[summonSpiritHandler] Unparseable no-Concentration summon duration "${durationText}" for ${action.name} — expiry clock refused, no fabricated default`);
        return;
    }
    addExpiration({
        attackerName: casterName,
        targetName: casterName,
        effects,
        campaignName,
        rounds: expiry.rounds,
        until: expiry.until,
    });
}

// CLA-066: modification spend log — the no-Concentration/1-minute + temp HP
// modification is a resolved automation event, not silence.
async function logCreateThrallApplied({ createThrall, campaignName, casterName, creatureName, thrallTempHp }) {
    if (!createThrall) return;
    await addEntry(campaignName, {
        type: 'automation',
        characterName: casterName,
        automationType: 'create_thrall_applied',
        name: 'Create Thrall',
        description: `Create Thrall: ${creatureName} is summoned without Concentration (duration 1 minute) with ${thrallTempHp} Temporary Hit Points (Warlock level + Charisma modifier).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[summonSpiritHandler:thrall-log-error]", e); });
    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
    // digest #7; ruling 4.5 conversion — composite split): the thrall grant
    // rides temp_hp with the family's canonical stamps; the
    // create_thrall_applied row above keeps the modification event (sibling
    // row — no context lost).
    await addEntry(campaignName, {
        type: 'temp_hp',
        targetName: creatureName,
        amount: thrallTempHp,
        sourceName: 'Create Thrall',
        description: `${creatureName} gains ${thrallTempHp} Temporary Hit Points from Create Thrall (Warlock level + Charisma modifier).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[summonSpiritHandler:thrall-log-error]", e); });
}

// CLA-138: a no-Concentration feature free cast logs its payment truth and the
// STAMPED duration clause (runtime + log parity; run2#1972 — the prose claims
// what was actually stamped, never a hardcoded '1 minute'). Unstamped lanes
// stay byte-identical.
function buildSummonCastLabel({ casterName, action, variant, creature, isPhantasmalFreeCast, featureNoConcentration, durationClause, slotLevel }) {
    if (isPhantasmalFreeCast) {
        return `${casterName} casts ${action.name} — Phantasmal Creatures free cast (spectral, half HP), summoning ${variant.name} (${creature.maxHp}/${creature.maxHp} HP).`;
    }
    const payLabel = featureNoConcentration ? 'free cast — no spell slot consumed' : `slot level ${slotLevel}`;
    const noConcLabel = featureNoConcentration
        ? ` — does not require Concentration${durationClause ? ` (duration ${durationClause})` : ''}`
        : '';
    return `${casterName} casts ${action.name} (${payLabel}), summoning ${variant.name} (${creature.maxHp}/${creature.maxHp} HP)${noConcLabel}.`;
}

async function performSummon(action, playerStats, campaignName, variant) {
    const auto = action.automation;
    const casterName = playerStats.name;
    const slotLevel = getSlotLevel(action);

    const refusalReason = resolveUnpaidSummonRefusal(action);
    if (refusalReason) {
        return refuseUnpaidSummon(action, playerStats, campaignName, refusalReason);
    }

    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        return infoPopup(action, 'Failed to load combat summary.');
    }

    const monster = await loadMonsterData(variant.monsterIndex);
    if (!monster) {
        return infoPopup(action, `Failed to load monster data for ${variant.name}.`);
    }

    // SP-114: concentration comes from the spell's data (auto.noConcentration is
    // only stamped by feature flows that explicitly drop it — phantasmal/free-cast
    // options). A caster holding the Create Thrall feature gets its verified
    // no-Concentration/1-minute thrall modification; everyone else concentrates.
    // CLA-138: Fey Reinforcements' arm-time "Skip Concentration" choice rides the
    // modified spell stamp (_noConcentrationChoice) from prepareSpellCast.
    const createThrall = hasCreateThrallFor(playerStats, action.name);
    const featureNoConcentration = action.spell?._noConcentrationChoice === true;
    const noConcentration = !!auto.noConcentration || createThrall || featureNoConcentration;
    // run2#1972: ONE honest duration claim for the whole cast — the te marker's
    // duration token and the cast label's duration prose both ride the STAMPED
    // duration (the same parser verdict the expiry clock arms); an
    // Instantaneous or refused cast claims none.
    const durationClaim = resolveSummonDurationClaim({ noConcentration, createThrall, durationText: action.spell?.duration });
    const initiativeValue = getCasterInitiativeValue(combatSummary, casterName);

    const { isPhantasmalFreeCast, halveHp } = resolveSummonFlags(playerStats, action);

    // SP-005 defect B: reuse the EB unique-name helper so repeat same-variant
    // summons never collide on the bare name ("Animated Object (Medium) 1/2/3").
    const displayName = getNextUniqueMonsterName(variant.name, combatSummary.creatures);

    // Class A (no-fallback law): the spirit's damage_dice_primary/secondary + description
    // fold the caster's WIS modifier (foldRowDice :81/:87/:93 — 6 disk monster rows author
    // "WIS modifier" tokens). A corrupt/missing Wisdom row would bake a fabricated "0" into
    // those resolving creature-write dice. Refuse loudly BEFORE the creature is built —
    // zero writes (no creature push, no combatSummary storage). Rules-true 0/negative WIS
    // is finite and folds signed unchanged. (The chaModifier face is a SEPARATE lane —
    // guarded immediately below.)
    const wisModifier = getWisdomModifier(playerStats);
    if (!Number.isFinite(wisModifier)) {
        console.error('[summonSpirit] Wisdom modifier is missing or corrupt — refusing to summon with a fabricated WIS modifier (the spirit action rows fold the caster WIS into damage dice):', casterName, playerStats.abilities);
        return infoPopup(action, `${action.name} requires a valid Wisdom modifier — the character row is corrupt. Summon refused.`);
    }

    // Class A (no-fallback law) + family direct-row shape — the CHA twin of the WIS
    // guard above: the chaModifier face rides EVERY spirit creature (buildSpiritCreature
    // → spiritWarlockOptions — a resolving creature write) AND Create Thrall temp HP
    // bakes it (applyThrallTempHp: warlock level + CHA). The retired `|| 0` tails
    // FABRICATED a 0 into both. Refuse loudly BEFORE the creature is built — zero
    // writes (no creature push, no temp HP, no combatSummary storage, no log rows,
    // NO refusal-log row — W13-A: a corrupt row is NOT a cast face). Rules-true
    // 0/negative CHA is finite and rides unchanged. (The WIS face above owns the
    // damage-dice fold — separate lane.)
    const chaModifier = getCharismaModifier(playerStats);
    if (!Number.isFinite(chaModifier)) {
        console.error('[summonSpirit] Charisma modifier is missing or corrupt — refusing to summon with a fabricated CHA modifier (the spirit creature carries the caster CHA and Create Thrall temp HP bakes it):', casterName, playerStats.abilities);
        return infoPopup(action, `${action.name} requires a valid Charisma modifier — the character row is corrupt. Summon refused.`);
    }

    // Class A (no-fallback law) — the LEVEL face of the same corrupt-row family:
    // applyThrallTempHp bakes the caster's level into the Create Thrall temp-HP grant
    // (warlock level + CHA — a committed setTempHpOnKey write + two create_thrall log
    // rows), and the retired `(level || 0)` tail FABRICATED a 0 level term on a missing
    // level (a string level string-concatenated tempHp). The census proved level CAN be
    // missing in practice: the UPLOAD lane persisted a character with NO level validation
    // (readAndParseUploads checks only JSON+name) and the server guard
    // missingCharacterSections omitted level until the 2026-12-29 boundary extension — pre-fix on-disk rows keep a level-less character persistable,
    // loadable, and playable. Refuse loudly BEFORE the creature is built — zero writes
    // (no creature push, no temp HP, no combatSummary storage, no log rows, NO
    // refusal-log row — W13-A: a corrupt row is NOT a cast face). Rules-true finite
    // levels ride unchanged.
    if (!Number.isFinite(playerStats.level)) {
        console.error('[summonSpirit] Character level is missing or corrupt — refusing to summon with a fabricated level term (Create Thrall temp HP bakes warlock level + Charisma modifier):', casterName, playerStats.level);
        return infoPopup(action, `${action.name} requires a valid character level — the character row is corrupt. Summon refused.`);
    }

    const creature = buildSpiritCreature({ monster, displayName, casterName, initiativeValue, slotLevel, auto, playerStats, options: { noConcentration, createThrall, thrallHexBonus: resolveThrallHexBonus(playerStats), warlockLevel: playerStats.level, chaModifier, halveHp } });
    if (isPhantasmalFreeCast) {
        creature.phantasmal = true;
        creature.spectral = true;
    }
    combatSummary.creatures.push(creature);

    const thrallTempHp = createThrall ? applyThrallTempHp(creature, playerStats, campaignName) : 0;

    const targetEffects = [...getTargetEffects(), buildSummonedMarker(creature.name, casterName, durationClaim.marker)];

    combatSummary.creatures.sort((a, b) => {
        const aInit = a.initiative === '' || a.initiative === undefined ? 0 : Number(a.initiative);
        const bInit = b.initiative === '' || b.initiative === undefined ? 0 : Number(b.initiative);
        return bInit - aInit;
    });

    applySummonDuration({ noConcentration, createThrall, casterName, action, auto, playerStats, combatSummary, campaignName });
    await storage.set('combatSummary', cloneDeep(combatSummary), campaignName);
    await writeTargetEffectsBucket(targetEffects, campaignName);
    // Mid-combat summon = PURE board refresh (owner decision 2026-11-10,
    // see monsterSummon.js): benign adoption event, never `initiative-rolled`.
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    const summonLabel = auto.typeLabel || variant.name;
    const castLabel = buildSummonCastLabel({ casterName, action, variant, creature, isPhantasmalFreeCast, featureNoConcentration, durationClause: durationClaim.clause, slotLevel });

    await addEntry(campaignName, {
        type: 'summons',
        characterName: casterName,
        summonName: summonLabel,
        description: castLabel,
        summonedCreatures: [creature.name],
        timestamp: Date.now(),
    }).catch((e) => { console.error("[summonSpiritHandler:log-error]", e); });

    await logCreateThrallApplied({ createThrall, campaignName, casterName, creatureName: creature.name, thrallTempHp });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${casterName} casts ${action.name}, summoning ${variant.name}. It acts right after ${casterName}.`,
            automation: auto,
        },
        logEntries: [{
            type: 'summons',
            characterName: casterName,
            summonName: summonLabel,
            description: castLabel,
            summonedCreatures: [creature.name],
            timestamp: Date.now(),
        }],
    };
}

// CLA-066: Create Thrall Hex rider — hit-confirmed extra-Psychic leg on the
// thrall's attack rows (CLA-036 Bestial Fury / MA-0007 separate-leg template).
// The attack_rider automation's trigger `companion_aberration_hit` has no
// generic trigger bus; the card-row transport is the sanctioned consumer.
// Bonus folds ONCE per thrall per round (`_CreateThrall_usedRound` latch,
// sneak-step convention, round from FRESH getCurrentCombatRound) when the
// target carries the hex te (top-level targetEffects channel). Separate roll
// + own `roll damage` log leg; dice NEVER doubled on crit.
const THRALL_HEX_RIDER_LATCH_KEY = '_CreateThrall_usedRound';

// fixpass#849 census F3 — ROUND-LATCH FAMILY FIX WAVE BATCH C: the canonical
// { round, activeCreature } latch read (null leg = provably finite 0; a
// non-record face or corrupt .round resolves non-finite). File-local reader:
// resolveCreateThrallRiderHit sits AT the complexity ratchet (14), so the
// ternary lives here instead of inline (Batch A/B precedent:
// assassinate/crusher) — semantics identical to the inline fleet shape.
function readLatchRound(storedLatch) {
    return Number(storedLatch == null ? 0 : storedLatch.round);
}

export async function resolveCreateThrallRiderHit({ campaignName, monsterName, autoDamage, rollDamage }) {
    if (autoDamage?.thrallHexRider !== true) return null;
    const round = getCurrentCombatRound(campaignName);
    const attackName = autoDamage.name || 'Slam';
    const targetName = autoDamage.targetName || null;

    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    const usedRound = getRuntimeValue(monsterName, THRALL_HEX_RIDER_LATCH_KEY, campaignName);
    const latchRound = readLatchRound(usedRound);
    // Validate-first guard (fixpass#849 census F3 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH C, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): a corrupt stored latch resolves to a non-finite round, and the
    // old `usedRound?.round === round` FAILED OPEN — the extra 1d6 Psychic
    // re-applied to a later qualifying thrall hit the same round (a DECISION
    // leak, not a NaN write — the stamp below writes a finite record). The
    // null-leg 0 default is provably finite, so non-finite can ONLY be a
    // corrupt stored bucket. FAIL CLOSED: loud console.error + this lane's
    // null refusal face (the bonus does not fold), ZERO writes (no latch
    // stamp, corrupt face never repaired), NO create_thrall_refused row (a
    // corrupt store is NOT an already-applied row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[summonSpiritHandler] Refusing Create Thrall Hex bonus — stored round latch is not a finite number:', monsterName, THRALL_HEX_RIDER_LATCH_KEY);
        return null;
    }
    if (latchRound === round) {
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'create_thrall_refused',
            characterName: monsterName,
            abilityName: attackName,
            description: `${monsterName}: Create Thrall Hex bonus already applied this turn (once per turn) — no extra damage.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[summonSpiritHandler:rider-refusal-log-error]', e); });
        return null;
    }

    if (!targetName) return null;
    const hexed = getTargetEffects().some(te => te.target === targetName && te.effect === 'hex_ability_check_disadvantage');
    if (!hexed) return null;

    const expression = autoDamage.thrallHexBonus?.expression || '1d6';
    const damageType = autoDamage.thrallHexBonus?.damageType || 'Psychic';
    const result = rollExpression(expression);
    if (!result) {
        console.error('[summonSpiritHandler] Create Thrall Hex bonus roll failed for formula', expression);
        return null;
    }

    await rollDamage({
        name: `${attackName} — Create Thrall`,
        formula: expression,
        total: result.total,
        rolls: result.rolls,
        modifier: 0,
        context: { damageType, targetName, attackerName: monsterName },
    });
    // Latch stamp awaited BEFORE the next rider read consumes it (§40).
    // W11(a): canonical { round, activeCreature } record shape (holder = the thrall).
    await setRuntimeValue(monsterName, THRALL_HEX_RIDER_LATCH_KEY, { round, activeCreature: monsterName }, campaignName);

    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'create_thrall_hex_bonus',
        characterName: monsterName,
        abilityName: attackName,
        description: `${monsterName} deals extra ${expression} ${damageType} (Hex on ${targetName}) — Create Thrall ${result.total} ${damageType}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[summonSpiritHandler:rider-grant-log-error]', e); });

    return result;
}

export async function handle(action, playerStats, campaignName) {
    const variants = action.automation?.variants || [];
    if (variants.length === 1) {
        return performSummon(action, playerStats, campaignName, variants[0]);
    }
    return {
        type: 'modal',
        modalName: 'summonSpirit',
        payload: { action, playerStats, campaignName },
    };
}

export async function confirmSummonSpirit(action, playerStats, campaignName, variantName) {
    const auto = action.automation;
    const variant = auto?.variants?.find(v => v.name === variantName);
    if (!variant) {
        return infoPopup(action, 'No summon variant selected.');
    }
    return performSummon(action, playerStats, campaignName, variant);
}

export { resolveMonsterActions, resolveMonsterReactions };
