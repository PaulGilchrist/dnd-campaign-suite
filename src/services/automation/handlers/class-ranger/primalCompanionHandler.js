import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import cloneDeep from 'lodash/cloneDeep.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { getMonsterSaveBonuses } from '../../../encounters/encounterToInitiative.js';
import { rollExpression, rollD20 } from '../../../dice/diceRoller.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

export const BESTIAL_FURY_STRIKES_KEY = 'bestialFuryStrikes';
export const BESTIAL_FURY_MARK_LATCH_KEY = '_BestialFury_markBonusRound';

function getTargetEffects() {
    const stored = getRuntimeValue('campaign', 'targetEffects');
    return stored || [];
}

function getWisdomModifier(playerStats) {
    const wis = playerStats.abilities?.find(a => a.name === 'Wisdom');
    // Class A (no-fallback law) + family direct-row shape: return the raw SIGNED modifier
    // (Number-normalized) — the `|| 0` tail FABRICATED a 0 on a corrupt/missing Wisdom row.
    // The caller validates finiteness and refuses loudly (the level/proficiency guard shape
    // in confirmPrimalCompanionSummon); rules-true 0/negative WIS passes through finite.
    return Number(wis?.bonus);
}

function getSpellAttackModifier(playerStats) {
    return playerStats.spellAbilities?.toHit || 0;
}

const TYPE_TO_MONSTER_INDEX = {
    'Beast of the Land': 'primal-companion-beast-of-the-land',
    'Beast of the Sea': 'primal-companion-beast-of-the-sea',
    'Beast of the Sky': 'primal-companion-beast-of-the-sky',
};

function hasFeature(playerStats, featureName) {
    const classLevels = playerStats?.class?.class_levels || [];
    const subclassLevels = playerStats?.class?.subclass?.class_levels || [];
    const majorFeatures = playerStats?.class?.major?.features || [];
    const allFeatureNames = [
        ...classLevels.flatMap(cl => (cl.features || []).map(f => f.name)),
        ...subclassLevels.flatMap(cl => (cl.features || []).map(f => f.name)),
        ...majorFeatures.map(f => f.name),
    ];
    return allFeatureNames.includes(featureName);
}

function buildPrimalCompanionCreature({ monster, companionTypeConfig, displayName, initiativeValue, rangerLevel, wisModifier, spellAttackMod, proficiencyBonus, hasBestialFury, casterName = null, bestialFuryBonus = null }) {
    const hp = companionTypeConfig.hpBase + (companionTypeConfig.hpPerLevel * rangerLevel);

    const baseSaves = getMonsterSaveBonuses(monster);
    const adjustedSaves = {};
    for (const [key, value] of Object.entries(baseSaves)) {
        adjustedSaves[key] = value + proficiencyBonus;
    }

    const actions = resolveMonsterActions(monster, wisModifier, spellAttackMod, { hasBestialFury, proficiencyBonus, bestialFuryBonus });

    const speed = {};
    const baseSpeed = companionTypeConfig.speed || '30 ft';
    if (companionTypeConfig.specialSpeed) {
        speed.walk = baseSpeed;
        const speedType = companionTypeConfig.specialSpeed.split(' ')[0];
        speed[speedType] = companionTypeConfig.specialSpeed;
    } else {
        speed.walk = baseSpeed;
    }

    return {
        name: displayName,
        type: 'npc',
        monsterType: monster.type,
        initiative: String(initiativeValue - 0.1),
        targetName: null,
        ac: 13 + wisModifier,
        resistances: monster.damage_resistances || [],
        immunities: monster.damage_immunities || [],
        concentration: null,
        maxHp: hp,
        currentHp: hp,
        saveBonuses: adjustedSaves,
        monsterIndex: monster.index,
        size: companionTypeConfig.size || monster.size || 'Medium',
        speed,
        actions,
        // CLA-036: machine provenance for the Bestial Fury lanes — `summonedBy`
        // feeds the Hunter's Mark rider (ranger cs concentration lookup);
        // `bestialFury` marks the combatant as double-strike eligible.
        summonedBy: casterName,
        bestialFury: hasBestialFury,
    };
}

// MA-0551 twin-law copy (76fd3104b two-copies decision — module-local mirror
// of the unexported summonSpiritHandler.js normalizeSigns): a negative caster
// modifier folds the authored "1d8+2+WIS modifier" token to "1d8+2+-1" —
// parseExpression's ([+-]\d+)+ tail rejects the "+-" collision,
// canRollExpression goes false and the damage chip dies silently. Collapse
// double-sign runs to their arithmetic total ("+2+-1" → "+1"; lone "+-1" →
// "-1"; "+0" folds are kept).
function normalizeSigns(text) {
    let out = String(text);
    out = out.replace(/([+-]\d+)((?:\+-\d+)+)/g, (run) => {
        const sum = (run.match(/[+-]\d+/g) || []).reduce((acc, seg) => acc + parseInt(seg, 10), 0);
        return sum < 0 ? `-${Math.abs(sum)}` : `+${sum}`;
    });
    out = out.replace(/\+-(\d+)/g, '-$1');
    return out;
}

// MA-0551 twin law (run2#3423, mirrored in summonSpiritHandler): the fold
// may only REWRITE keys the row already authors — it never invents them.
// Stamping/stomp law at the tail of the map: ONLY the disk's explicit
// `attack_bonus: null` placeholder is stamped; pure-save rows (no key) fold
// byte-identical; the save_dc===20 sentinel is RETIRED (authored DC wins).
function resolveMonsterActions(monster, wisModifier, spellAttackMod, { hasBestialFury = false, proficiencyBonus = 0, bestialFuryBonus = null } = {}) {
    const actions = (monster.actions || []).map(action => {
        const resolved = { ...action };
        // MA-0551 twin law (run2#3423, mirrored in summonSpiritHandler): the fold
        // may only REWRITE keys the row already authors — it never invents them.
        if (resolved.damage_dice_primary != null) {
            resolved.damage_dice_primary = normalizeSigns(String(resolved.damage_dice_primary).replace(/WIS modifier/gi, String(wisModifier)));
        }
        let desc = null;
        if (resolved.description != null) {
            desc = String(resolved.description);
            desc = desc.replace(/WIS modifier/gi, String(wisModifier));
            // Sign-aware fold (parity with summonSpiritHandler.js:91): consume the
            // authored '+' so the prose renders '+6'/'-3' — never the '++6' artifact.
            desc = desc.replace(/\+?spell attack modifier/gi, () => (spellAttackMod < 0 ? `-${Math.abs(spellAttackMod)}` : `+${spellAttackMod}`));
            desc = normalizeSigns(desc);
        }
        // MA-1344: caster-dependent grapple escape DC (Beast of the Sea —
        // "escape DC = 8 + Proficiency Bonus + WIS modifier"). Same caster-
        // fold seam as the WIS / spell-attack tokens above; the disk row
        // authors hit_conditions only (never a baked escape_dc — the row is
        // merged per-caster here). The MA-0010 hit-clause consumer
        // (buildHitConditionClause → handlePlainDamage.applyHitClause-
        // Conditions) reads escape_dc + grants Grappled with
        // meta {dc, ability:'str', source}. Rows without authored
        // hit_conditions stay byte-inert.
        if (Array.isArray(resolved.hit_conditions) && resolved.hit_conditions.length > 0 && resolved.escape_dc == null) {
            resolved.escape_dc = 8 + proficiencyBonus + wisModifier;
        }
        // CLA-036: Bestial Fury structured stamps. The prose "(can be used twice
        // per turn)" concat alone was inert — the double-strike economy and the
        // Hunter's Mark extra-Force rider need machine keys. The Beast's Strike cs
        // row is folded per-caster here (same seam as the WIS / spell-attack /
        // escape_dc folds), so `bestial_fury_double_strike` + `bestial_fury_bonus`
        // ride the action into MonsterCardModal's chip press (strike gate) and the
        // hit-confirmed auto-damage seam (mark rider transport). Non-Fury companions
        // and every non-Strike row stay byte-inert.
        // run2#1766: the gate covers the WHOLE treatment — the name match alone
        // also caught the save-row twins ("Beast's Strike — Charge/Grapple") and
        // leaked the twice-per-turn prose + Force type onto save rows,
        // contradicting the chip-press law below. Save rows fold BYTE-IDENTICAL
        // (mirrors the CLA-066 thrall gate's save_dc == null arm in
        // summonSpiritHandler).
        if (hasBestialFury && resolved.name && resolved.name.includes("Beast's Strike") && resolved.save_dc == null) {
            resolved.damage_type_primary = 'Force';
            if (desc != null) {
                desc += ' (can be used twice per turn)';
                desc = desc.replace(/Bludgeoning\/Piercing\/Slashing/gi, 'Force')
                    .replace(/Bludgeoning\/Piercing/gi, 'Force')
                    .replace(/Slashing/gi, 'Force')
                    .replace(/Piercing/gi, 'Force')
                    .replace(/Bludgeoning/gi, 'Force');
            }
            // Weapon attack row ONLY — save rows are gated out above, so they
            // never pass through the attack-chip press or hit-confirmed
            // auto-damage seam.
            resolved.bestial_fury_double_strike = true;
            resolved.bestial_fury_bonus = bestialFuryBonus || { expression: '1d6', damageType: 'Force' };
        }
        if (desc != null) {
            resolved.description = desc;
        }
        // MA-0551 twin law (mirror of the summonSpiritHandler copy): stamp ONLY
        // the disk's explicit `attack_bonus: null` placeholder (caster-dependent
        // attack rows). Rows that never authored the key (pure-save rows) stay
        // BYTE-IDENTICAL — a fabricated attack_bonus beside a save_dc trips
        // isCompositeAttackSaveRow (MonsterCardModal.jsx:1530-1531). The retired
        // `save_dc === 20` sentinel stomped authored DCs — disk rows are
        // canonical, the authored DC wins.
        if (resolved.attack_bonus === null) {
            resolved.attack_bonus = spellAttackMod;
        }
        return resolved;
    });

    actions.push({
        name: "Exceptional Training",
        description: `Bonus Action: The beast can take the Dash, Disengage, Dodge, or Help action. It can deal Force damage instead of its normal damage type.`,
    });

    return actions;
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const companionKey = 'primalCompanionType';
    const stored = getRuntimeValue(playerName, companionKey, campaignName);

    if (!stored) {
        return {
            type: 'modal',
            modalName: 'primalCompanionSummon',
            payload: { action, playerStats, campaignName },
        };
    }

    const combatSummary = getCombatSummary(campaignName);
    const companionInCombat = combatSummary?.creatures?.some(
        c => c.name === `Primal Companion (${stored})`
    );

    if (!companionInCombat) {
        return {
            type: 'modal',
            modalName: 'primalCompanionSummon',
            payload: { action, playerStats, campaignName },
        };
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name}: ${stored} companion is active.`,
            automation: auto,
        },
    };
}

function resolveCompanionInitiative(casterCreature) {
    let initiativeValue = 0;
    if (casterCreature?.initiative !== '' && casterCreature?.initiative !== undefined) {
        initiativeValue = parseInt(casterCreature.initiative, 10) || 0;
    }
    const casterInitBonus = casterCreature?.initiativeBonus || 0;
    // Canonical d20 lane (fix#169 recipe): companion initiative fallback
    // rolls through diceRoller so global dice-seeding and the GM overlay see it.
    return initiativeValue || (rollD20() + casterInitBonus);
}

export async function confirmPrimalCompanionSummon(action, playerStats, campaignName, selectedType) {
    const auto = action.automation;
    const playerName = playerStats.name;

    if (!selectedType) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No companion type selected.',
                automation: auto,
            },
        };
    }

    const monsterIndex = TYPE_TO_MONSTER_INDEX[selectedType];
    if (!monsterIndex) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Unknown companion type: ${selectedType}.`,
                automation: auto,
            },
        };
    }

    const casterName = playerStats.name;
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Failed to load combat summary.',
                automation: auto,
            },
        };
    }

    const monsters = await loadMonsters();
    const monster = monsters.find(m => m.index === monsterIndex);
    if (!monster) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Failed to load ${selectedType} monster data.`,
                automation: auto,
            },
        };
    }

    const companionTypeConfig = auto.companionTypes?.find(ct => ct.name === selectedType);
    if (!companionTypeConfig) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Unknown companion type: ${selectedType}.`,
                automation: auto,
            },
        };
    }

    // Class A (Batch #481 🔴 — companion-scaling face, B5-13 no-fallback):
    // the retired `|| 3` tail FABRICATED ranger level 3 on a corrupt/missing-
    // level row, and the companion's HP (hpBase + hpPerLevel × ranger level)
    // then scaled off the fabricated face. Validate-first (the proficiency
    // gate below — sibling shape): integer-and-positive (isInteger subsumes
    // isFinite), corrupt → loud console.error + refusal popup, ZERO creature
    // writes — never a fabricated 3.
    const rangerLevel = Number(playerStats.level);
    if (!Number.isInteger(rangerLevel) || rangerLevel <= 0) {
        console.error('[primalCompanion] playerStats.level is missing or corrupt — refusing to summon with a fabricated ranger level (companion HP scales hpBase + hpPerLevel × level):', playerStats.name, playerStats.level);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires a valid character level — the character row is corrupt. Summon refused.`,
                automation: auto,
            },
        };
    }
    const wisModifier = getWisdomModifier(playerStats);
    // Class A (no-fallback law): the companion's AC (13 + WIS), grapple escape DC
    // (8 + PB + WIS) and damage-dice folds all ride this validated face — a corrupt/missing
    // Wisdom row must refuse loudly with ZERO creature writes, never a fabricated 0 (the
    // level/proficiency guard shape directly below). Rules-true 0/negative WIS is finite.
    if (!Number.isFinite(wisModifier)) {
        console.error('[primalCompanion] Wisdom modifier is missing or corrupt — refusing to summon with a fabricated WIS modifier (companion AC 13+WIS, escape DC 8+PB+WIS and damage folds ride the validated face):', playerStats.name, playerStats.abilities);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires a valid Wisdom modifier — the character row is corrupt. Summon refused.`,
                automation: auto,
            },
        };
    }
    const spellAttackMod = getSpellAttackModifier(playerStats);
    // Class A (gated item 2 — DC-formula family): the retired `|| 2` tail
    // FABRICATED a proficiency bonus on a corrupt row (PB is derived from
    // level, +2..+6 — never a fabricated 2). The companion's escape DC
    // (8 + PB + WIS) and save bonus ride the validated face; corrupt → loud
    // refusal popup, ZERO creature writes.
    const proficiencyBonus = Number(playerStats.proficiency);
    if (!Number.isInteger(proficiencyBonus) || proficiencyBonus <= 0) {
        console.error('[primalCompanion] playerStats.proficiency is missing or corrupt — refusing to summon with a fabricated proficiency bonus (derived from level, +2..+6):', playerStats.name, playerStats.proficiency);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires a valid proficiency bonus — the character row is corrupt. Summon refused.`,
                automation: auto,
            },
        };
    }

    const casterCreature = combatSummary.creatures.find(c => c.name === casterName);
    const initiativeValue = resolveCompanionInitiative(casterCreature);

    const displayName = `Primal Companion (${selectedType})`;

    const hasBestialFury = hasFeature(playerStats, 'Bestial Fury');
    const bestialFuryBonus = resolveBestialFuryBonus(playerStats);

    const creature = buildPrimalCompanionCreature({ monster, companionTypeConfig, displayName, initiativeValue, rangerLevel, wisModifier, spellAttackMod, proficiencyBonus, hasBestialFury, casterName, bestialFuryBonus });
    combatSummary.creatures.push(creature);

    let targetEffects = getTargetEffects();
    const existingSummoned = targetEffects.find(
        te => te.target === creature.name && te.effect === 'summoned' && te.source === casterName
    );
    if (!existingSummoned) {
        targetEffects.push({ target: creature.name, source: casterName, effect: 'summoned' });
    }

    combatSummary.creatures.sort((a, b) => {
        const aInit = a.initiative === '' || a.initiative === undefined ? 0 : Number(a.initiative);
        const bInit = b.initiative === '' || b.initiative === undefined ? 0 : Number(b.initiative);
        return bInit - aInit;
    });

    storage.set('combatSummary', cloneDeep(combatSummary), campaignName);
    writeTargetEffectsBucket(targetEffects, campaignName);
    await setRuntimeValue(playerName, 'primalCompanionType', selectedType, campaignName);
    await setRuntimeValue(playerName, 'primalCompanionAlive', true, campaignName);
    // Mid-combat summon = PURE board refresh (owner decision 2026-11-10):
    // NOT a new-combat seam — `combat-summary-updated` adopts the board
    // without the mount-scoped initiative-rolled wipes (mirrors
    // summonedCreatureService.js).
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    await addEntry(campaignName, {
        type: 'summons',
        characterName: casterName,
        summonName: 'Primal Companion',
        description: `${casterName} summons a Primal Companion (${selectedType}).`,
        summonedCreatures: [creature.name],
        timestamp: Date.now(),
    }).catch((e) => { console.error("[primalCompanionHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${casterName} summons a Primal Companion (${selectedType}). It acts on your turn, right after you.`,
            automation: auto,
        },
        logEntries: [{
            type: 'summons',
            characterName: casterName,
            summonName: 'Primal Companion',
            description: `${casterName} summons a Primal Companion (${selectedType}).`,
            summonedCreatures: [creature.name],
            timestamp: Date.now(),
        }],
    };
}

export async function handleCommand(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const companionType = getRuntimeValue(playerName, 'primalCompanionType', campaignName);
    if (!companionType) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No primal companion summoned.',
                automation: auto,
            },
        };
    }

    let description = `${action.name}: Commanded ${companionType} to use Beast's Strike.`;

    const hasBestialFury = hasFeature(playerStats, 'Bestial Fury');
    if (hasBestialFury) {
        description += ' Bestial Fury: beast attacks twice!';
        // CLA-036 lane (a): the command ARMS the companion's double-strike
        // economy — counter keyed on companion name + round (threaded FRESH
        // getCurrentCombatRound per playbook §40; re-issue resets within the
        // round). MonsterCardModal's Beast's Strike chip press consumes via
        // resolveBestialFuryStrikeGate; a third press refuses zero-roll.
        const companionName = `Primal Companion (${companionType})`;
        const round = getCurrentCombatRound(campaignName);
        await setRuntimeValue(companionName, BESTIAL_FURY_STRIKES_KEY, { round, used: 0 }, campaignName);
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'bestial_fury_command',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} commands ${companionName} to take Beast's Strike — Bestial Fury grants 2 strikes this turn.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[primalCompanionHandler:command-log-error]', e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: description,
            automation: auto,
        },
    };
}

// fixpass#849 census F3 — ROUND-LATCH FAMILY FIX WAVE BATCH C: the canonical
// { round, ... } latch read (null leg = provably finite 0; a non-record face
// or corrupt .round resolves non-finite). File-local reader: SHARED by the
// strike-economy gate and the Hunter's Mark rider below, and
// resolveBestialFuryMarkStrike sits AT the complexity ratchet (14), so the
// ternary lives here instead of inline (Batch A/B precedent:
// assassinate/crusher) — semantics identical to the inline fleet shape.
function readLatchRound(storedLatch) {
    return Number(storedLatch == null ? 0 : storedLatch.round);
}

// CLA-036 lane (a): double-strike economy gate for the companion card's
// Beast's Strike chip press (MonsterCardModal.handleAttack). Byte-inert for
// every row without the structured `bestial_fury_double_strike` stamp.
// Counter `{ round, used }` lives on the companion's runtime key; a stale
// round reads as freshly armed (implicit command), handleCommand re-issues
// reset the same-round count. Third press in the round refuses with popup +
// `bestial_fury_refused` automation log, zero roll (§41 refusal convention).
export function resolveBestialFuryStrikeGate({ campaignName, monsterName, action, setPopupHtml }) {
    if (action?.bestial_fury_double_strike !== true) return false;
    const round = getCurrentCombatRound(campaignName);
    const stored = getRuntimeValue(monsterName, BESTIAL_FURY_STRIKES_KEY, campaignName);
    const latchRound = readLatchRound(stored);
    // Validate-first guard (fixpass#849 census F3 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH C, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): a corrupt stored strike counter resolves to a non-finite round
    // (a non-record face has no .round; a record's .round can be NaN/'abc'/
    // Infinity), and the old `(stored && stored.round === round) ? stored :
    // { round, used: 0 }` face FAILED OPEN TO FRESH — the strike counter
    // RESET to zero and granted 2 MORE strikes this round (a DECISION leak,
    // not a NaN write — the writer stamps a finite record). The null-leg 0
    // default is provably finite, so non-finite can ONLY be a corrupt stored
    // bucket. FAIL CLOSED: loud console.error + this lane's popup refusal
    // face naming the defect; the strike does NOT fire (return true — NOT a
    // fresh reset), ZERO writes (no counter stamp, corrupt face never
    // repaired), NO bestial_fury_refused row (a corrupt store is NOT a
    // 2-strikes-already-used row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[primalCompanionHandler] Refusing Bestial Fury strike — stored round latch is not a finite number:', monsterName, BESTIAL_FURY_STRIKES_KEY);
        if (setPopupHtml) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Bestial Fury',
                description: `${monsterName} cannot strike — its stored round latch is invalid. Nothing was spent.`,
            });
        }
        return true;
    }
    const state = (stored && stored.round === round) ? stored : { round, used: 0 };
    if (state.used >= 2) {
        if (setPopupHtml) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Bestial Fury',
                description: `${monsterName} has already taken both Beast's Strike attacks granted by the command this turn — attack refused.`,
            });
        }
        // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
        // the hand-rolled row (token embedded in the description, no machine
        // `reason` field, no 'Nothing spent.') is replaced by the fleet
        // logFeatureRefusal row — featureName 'Bestial Fury' PRESERVES the
        // automationType (featureSlug('Bestial Fury') = bestial_fury; the attack
        // name moves into the why clause); popup unchanged; nothing spent (the
        // refusal sits BEFORE the counter stamp).
        logFeatureRefusal(campaignName, { featureName: 'Bestial Fury', characterName: monsterName, reason: 'already_used_this_turn', why: `both Beast's Strike attacks granted by the command this turn are already spent — the third press of ${action.name || "Beast's Strike"} refuses (2-strike economy).` });
        return true;
    }
    setRuntimeValue(monsterName, BESTIAL_FURY_STRIKES_KEY, { round, used: state.used + 1 }, campaignName);
    return false;
}

// CLA-036: read the app-data Bestial Fury bonus (Hunter's Mark is a flat
// 1d6 Force at every slot level — the feature automation damageExpression is
// the builder read; never hunterMarkStrikeExpression's upcast ladder).
export function resolveBestialFuryBonus(playerStats) {
    const furyAuto = (playerStats.class?.major?.features || []).find(f => f.name === 'Bestial Fury')?.automation || [];
    const furyDamageAuto = furyAuto.find(a => a.type === 'primal_companion_double_strike_damage');
    return {
        expression: furyDamageAuto?.damageExpression || '1d6',
        damageType: furyDamageAuto?.damageType || 'Force',
    };
}

// CLA-036 lane (b): is the summoner's cs concentration Hunter's Mark on this
// target? cs `concentration` is the machine channel (spellPreparationService
// .applyNewConcentration carries target; CreatureCard.jsx mark-badge twin).
function hunterMarkArmedOnTarget(campaignName, monsterName, targetName) {
    const cs = getCombatSummary(campaignName);
    const companion = cs?.creatures?.find(c => c.name === monsterName);
    const caster = cs?.creatures?.find(c => c.name === companion?.summonedBy);
    const conc = caster?.concentration;
    if (conc?.spell !== "Hunter's Mark") return false;
    // RAW (2014 PHB + 2024 PHB): the bonus die lands only on the MARKED
    // target. A targetless mark (addConcentration default null / honest-null
    // cast) never arms Bestial Fury — Q13 rules fidelity 2026-12-19.
    return !!conc.target && conc.target === targetName;
}

// CLA-036 lane (b): Hunter's Mark extra-Force rider on a HIT companion
// Beast's Strike (hit-confirmed auto-damage seam, MA-0007 charge-bonus
// separate-leg template). The trigger event `companion_beasts_strike_hit`
// logs EVERY fury hit; the bonus folds ONCE per companion per round
// (`_BestialFury_markBonusRound` latch, sneak-step convention) when the
// summoner's cs concentration is Hunter's Mark on this target. Separate roll
// + own `roll damage` log leg (1d6 Force); dice NEVER doubled on crit
// (mirrors verified huntersMarkDamage sibling).
export async function resolveBestialFuryMarkStrike({ campaignName, monsterName, autoDamage, rollDamage }) {
    if (autoDamage?.bestialFuryRider !== true) return null;
    const round = getCurrentCombatRound(campaignName);
    const attackName = autoDamage.name || "Beast's Strike";
    const targetName = autoDamage.targetName || null;

    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'companion_beasts_strike_hit',
        characterName: monsterName,
        abilityName: attackName,
        description: `${monsterName} hits ${targetName || 'its target'} with ${attackName} (companion_beasts_strike_hit).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[primalCompanionHandler:trigger-log-error]', e); });

    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    const usedRound = getRuntimeValue(monsterName, BESTIAL_FURY_MARK_LATCH_KEY, campaignName);
    const latchRound = readLatchRound(usedRound);
    // Validate-first guard (fixpass#849 census F3 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH C, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): a corrupt stored latch resolves to a non-finite round, and the
    // old `usedRound?.round === round` FAILED OPEN — the extra 1d6 Force
    // re-applied to a later qualifying hit the same round (a DECISION leak,
    // not a NaN write — the stamp below writes a finite record). The null-leg
    // 0 default is provably finite, so non-finite can ONLY be a corrupt
    // stored bucket. FAIL CLOSED: loud console.error + this lane's null
    // refusal face (the bonus does not fold), ZERO writes (no latch stamp,
    // corrupt face never repaired), NO bestial_fury_refused row (a corrupt
    // store is NOT an already-applied row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[primalCompanionHandler] Refusing Bestial Fury Hunter\'s Mark bonus — stored round latch is not a finite number:', monsterName, BESTIAL_FURY_MARK_LATCH_KEY);
        return null;
    }
    if (latchRound === round) {
        // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
        // the hand-rolled row (token embedded in the description, no machine
        // `reason` field, no 'Nothing spent.') is replaced by the fleet
        // logFeatureRefusal row — featureName 'Bestial Fury' PRESERVES the
        // automationType; nothing spent (the rider declines the second fold —
        // no roll, no damage).
        logFeatureRefusal(campaignName, { featureName: 'Bestial Fury', characterName: monsterName, reason: 'already_used_this_turn', why: "Hunter's Mark bonus already applied this turn (once per turn) — no extra damage." });
        return null;
    }

    if (!hunterMarkArmedOnTarget(campaignName, monsterName, targetName)) return null;

    const expression = autoDamage.bestialFuryBonus?.expression || '1d6';
    const damageType = autoDamage.bestialFuryBonus?.damageType || 'Force';
    const result = rollExpression(expression);
    if (!result) {
        console.error('[primalCompanionHandler] Bestial Fury bonus roll failed for formula', expression);
        return null;
    }

    await rollDamage({
        name: `${attackName} — Bestial Fury`,
        formula: expression,
        total: result.total,
        rolls: result.rolls,
        modifier: 0,
        context: { damageType, targetName, attackerName: monsterName },
    });
    // Latch stamp awaited BEFORE the next rider read consumes it (§40).
    // W11(a): canonical { round, activeCreature } record shape (holder = the companion).
    await setRuntimeValue(monsterName, BESTIAL_FURY_MARK_LATCH_KEY, { round, activeCreature: monsterName }, campaignName);

    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'bestial_fury_mark_bonus',
        characterName: monsterName,
        abilityName: attackName,
        description: `${monsterName} deals extra ${expression} ${damageType} (Hunter's Mark on ${targetName}) — Bestial Fury ${result.total} ${damageType}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[primalCompanionHandler:grant-log-error]', e); });

    return result;
}

export async function handleRestore(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const companionType = getRuntimeValue(playerName, 'primalCompanionType', campaignName);
    if (!companionType) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No primal companion to restore.',
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, 'primalCompanionAlive', true, campaignName);
    // Every-automation-logs: the restore's only write (the alive flip) gets its
    // audit leg — event-token style like the Bestial Fury rows, description
    // mirroring the feature copy ("returns after 1 minute with all HP restored").
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'primal_companion_restored',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} restores the ${companionType} companion — it returns after 1 minute with all HP restored.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[primalCompanionHandler:restore-log-error]', e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name}: ${companionType} restored with full HP after 1 minute.`,
            automation: auto,
        },
    };
}

export async function handleBonusActionCommand(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const companionType = getRuntimeValue(playerName, 'primalCompanionType', campaignName);
    if (!companionType) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No primal companion to command.',
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'primalCompanionBonusActionCommand',
        payload: {
            action,
            playerStats,
            campaignName,
            companionType,
        },
    };
}

const BONUS_ACTION_COMMANDS = [
    { name: 'Dash', description: 'Double movement speed this turn' },
    { name: 'Disengage', description: 'Movement doesn\'t trigger opportunity attacks' },
    { name: 'Dodge', description: 'Attackers have disadvantage against the companion' },
    { name: 'Help', description: 'Next ally attack against a target has advantage' },
];

export async function applyBonusActionCommand(action, playerStats, campaignName, selectedAction, useForceDamage) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const companionType = getRuntimeValue(playerName, 'primalCompanionType', campaignName);

    if (!companionType) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No primal companion to command.',
                automation: auto,
            },
        };
    }

    const commandAction = BONUS_ACTION_COMMANDS.find(c => c.name === selectedAction);
    if (!commandAction) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No action selected.',
                automation: auto,
            },
        };
    }

    const forceDamage = useForceDamage && auto.forceDamageOption;
    let message = `${action.name}: Commanded ${companionType} to take a ${selectedAction} action as a Bonus Action.`;
    if (forceDamage) {
        message += ` Companion deals Force damage instead of its normal damage type.`;
    }

    // PP173/#402 Wave 19: the Disengage command stamps the Disengage-action
    // EVENT (common/disengageEvent.js — the 2024 Sentinel Guardian disjunct's
    // read path). The disengager is the COMPANION (the creature that takes the
    // action — RAW: "a creature within 5 feet of you takes the Disengage
    // action"), not the ranger who commanded it. This is the lane's commit
    // seam (the modal is the chooser; "the row is the commit" — the modal's
    // own #481-family comment), stamped alongside the command row below.
    // W-COND-OA #32 (owner ruling 2026-12-20): the stamp carries the BOARD
    // NAME — `Primal Companion (<type>)`, the exact name the summon lane
    // gives the combatSummary creature (:328/:416) and the 'summoned' te
    // target. The pre-#32 bare-type stamp ("Beast of the Land") matched no
    // board creature, so the Guardian disjunct's isWithinRange saw the name as
    // unplaced — under the retired refuse-unplaced law that resolved FALSE on
    // tokened maps (the Guardian never fired on a companion Disengage) / TRUE
    // gridless; the current fail-open law (2026-12-29: unplaced → in range,
    // pinned by rangeCheck.theater-of-the-mind-rule.test.js) resolves an
    // unmatched name TRUE everywhere.
    // Owner-rider B4-7b trace verdict (2026-12-20, Charter Class-C AUTO-WAVE
    // follow-on #2): the no_opportunity_attacks te is deliberately NOT written
    // here — the companion exists only as a combatSummary creature (never a map
    // token; the summon lane writes combatSummary + the 'summoned' te +
    // storage only), so it never becomes an OA-consumption target:
    // CharReactions.buildProtectedRefusal reads te rows by the OA press's
    // target (an armed target / marked mover — the companion is never one),
    // and opportunityTrigger.defenderBlockedReason reads defender map TOKENS
    // (the companion is never a token; NPC-to-NPC never provokes). A companion
    // te row would have no honest reader — do NOT force one (an inert-state
    // fabrication); the event stamp is this lane's only runtime write.
    if (selectedAction === 'Disengage') {
        stampDisengageActionEvent({ creatureName: `Primal Companion (${companionType})`, sourceName: action.name, campaignName });
    }

    // Every-automation-logs: the applied command (chosen in the modal) commits
    // a campaign row — actor-named like the bestial_fury_command grant row,
    // Force note folded only when BOTH the toggle and the authored option are on.
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'primal_companion_bonus_action_command',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} commands the ${companionType} companion to take a ${selectedAction} action as a Bonus Action.`
            + (forceDamage ? ' The companion deals Force damage instead of its normal damage type.' : ''),
        timestamp: Date.now(),
    }).catch((e) => { console.error('[primalCompanionHandler:bonus-action-log-error]', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: message,
            automation: auto,
        },
    };
}
