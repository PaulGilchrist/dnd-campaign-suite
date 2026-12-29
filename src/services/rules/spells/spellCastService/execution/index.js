import { setRuntimeValue, getRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../ui/logService.js';
import { executeHandler } from '../../../../automation/index.js';
import { featureSlug } from '../../../../automation/common/refusalLog.js';
// SP-026: direct handler import (mirrors targetResolution.js:4) — keeps the heavily-mocked
// automation/index.js barrel out of the new consumer edge.
import { checkCompelledDuelAttackExpiry } from '../../../../automation/handlers/spells/compelledDuelHandler.js';
import { triggerPostCastSelfHeals, triggerPostCastAllyHeals } from '../../postCastHealService.js';
import { triggerSmiteOfProtection } from '../../../features/smiteOfProtectionService.js';
import { triggerInspiringSmite } from '../../../features/inspiringSmiteService.js';
import { triggerPrimalCompanionSpellShare } from '../../../features/primalCompanionSpellShareService.js';
import { triggerWildMagicSurge } from '../../../features/wildMagicSurgeService.js';
import { triggerBewitchingMagic, triggerPostCastRiderSaves, triggerSpellThief } from '../../postCastRiderService.js';
import { endSanctuary } from '../../../../automation/handlers/spells/sanctuaryHandler.js';
import { getCombatContext } from '../../../combat/damageUtils.js';
import { applyHealingToTarget } from '../../../combat/applyHealing.js';
import { getSilenceSource, isCreatureInSilenceZone } from '../../../features/silenceService.js';
import { endFriendsOnHostileAction } from '../../../features/friendsService.js';
import { endInvisibilityOnHostileAction } from '../../../features/invisibilityService.js';
import { getPsychicSpellsConfig } from '../../../../automation/handlers/class-warlock/psychicSpellsHandler.js';
import { isInnateSorceryActive } from '../../../../combat/buffs/buffService.js';
// S287 (owner ruling 2026-12-23, Decision 2 "model it"): the per-observer
// hidden tracking the 2014 Magical Ambush resolver keys on.
import { getHiddenState, isHiddenFromState } from '../../../../combat/conditions/hiddenStateService.js';
import { resolveSpellDamageWithTypes } from '../../../core/spellDamageUtils.js';
import { triggerConfusion } from '../../../features/confusionService.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximizationForTarget, hasRerollHealingOnes, markFortifiedHealthUsedIfGranted } from '../../../../combat/automation/automationService.js';
import { rollExpression, rollExpressionMaximized, applyHealingRerollOnes } from '../../../../dice/diceRoller.js';
import { refundSpellBreakerSlot, applyHexEffects, applyPowerWordHealToTarget, applyPowerWordKillToTarget, triggerDispelMagic, triggerExpertDivination, triggerArcaneWard, applyRegenerateSpell } from './helpers.js';
import { checkGlobeOfInvulnerability, checkForcecageBlocked, checkBlockedBySpellcastingBuff } from './blockChecks.js';
import { gateForcecageTeleportAttempt } from '../../../../automation/handlers/spells/forcecageHandler.js';
// fix#296 (#1473): handleFear import retired — its only dispatch site (the :279-era
// no-damage arm) deleted below as double-dead; the route home modalSpells.handleFear
// stays byte-stable (owner constraint) as exported surface.
import { handlePowerWordHeal, handlePowerWordKill, handleMassSuggestion, handleCalmEmotions, handleHypnoticPatternEarly, handleConfusionEarly, handleShapechange, handleConjureVolley, handleSilence, handleSleep, handleColorSpray } from './modalSpells.js';
import { handleRegenerate, handleSeeInvisibility, handleFleshToStone, handleHoldMonster, handleBanishment, handleMaze, handlePowerWordStun, handleSlow, handleBane, handleBless, handleBeaconOfHope, handleSuggestion, handleCommand, handleOttoDance, handleResilientSphere, handleBlur, handleExpeditiousRetreat, handleFriends, handleCrownOfMadness, handleAnimalFriendship, handleDominateBeast, handleDominateMonster, handleDominatePerson, handleRayOfEnfeeblement, handleCompelledDuel, handleGlobeOfInvulnerability, handleForcecage, handleStinkingCloud, handleSleetStorm, handleFaerieFire, handleTashasHideousLaughter, handleImprisonment, handleHeroism, handleLongstrider, handleSpareTheDying, handleEnhanceAbility, handleGenericAutomation } from './triggerSpells.js';
// LANE GZ (GX4=C owner ruling 2026-11-30): the hour-scale spell legs live in
// a dedicated sibling module — the 22 hub tests' exhaustive
// './triggerSpells.js' mock factories stay byte-identical (see the module
// header for the full rationale).
import { handleTrueSeeing, handleArmorOfAgathys, handleGuardianOfFaith, handleFaithfulHound, handleSymbol, handleCastBurstFence } from './triggerSpellsGz.js';
import { computeRange, computeEmpoweredEvocation, computeBlessedStrikes, computeRadiantSoul, computeOverchannel } from './damageCalculation.js';
import { normalizeCastingTime } from '../../../../shared/castingTimeUtils.js';
import { handleSavePath } from './savePath.js';
import { handleNoSavePath } from './noSavePath.js';
import { handleHolyAura as handleHolyAuraTrigger } from './triggerSpells.js';
import { handleMassCureWounds as handleMassCureWoundsTrigger } from './triggerSpells.js';
import { handleFalseLife as handleFalseLifeTrigger } from './triggerSpells.js';
import { handleRemoveCurse as handleRemoveCurseTrigger } from './triggerSpells.js';
import { getCombatSummary } from '../../../../../services/encounters/combatData.js';
// The ONE shared rules-aware undead/construct gate for the cure/heal family
// (full-RAW convergence, owner 2026-12-19 — #796 origin): the generic-heal
// path's live 5e occupants (Cure Wounds; a disk-row Healing Word cast here)
// carry "This spell has no effect on undead or constructs" on 5e; the 2024
// rows carry no clause (SRD 5.2.1 / PHB 2024 p.296). Ruling history and
// conventions live in that module.
import { is5eUndeadConstructContext, isUndeadOrConstruct } from '../../../features/undeadConstructExclusion.js';

// CLA-268: Psychic Spells damage-type swap is opt-in — honor the cast-time
// checkbox flag (_psychicSpellsOverride / usePsychicDamage); otherwise keep RAW.
function computePsychicDamageType(spell, psychicSpellsConfig, damageType) {
    const optedIn = spell._psychicSpellsOverride || spell.usePsychicDamage;
    if (psychicSpellsConfig && spell.damage && damageType && optedIn) {
        return psychicSpellsConfig.damageType || 'Psychic';
    }
    return damageType;
}

function resolveCastDamage(spell, psychicSpellsConfig, playerStats) {
    // fix#121(e) (#1454/#1462): disk law for cantrip ladders is CHARACTER level —
    // Fire Bolt 5e spells.json damage.damage_at_character_level {1:'1d10',5:'2d10',
    // 11:'3d10',17:'4d10'} (2024 stores the same ladder under damage_at_slot_level,
    // keyed from '0'). The retired `spell.level || 1` argument baked the level-1 tier
    // ('1d10') for EVERY cantrip cast, disagreeing with the caster-level-resolved
    // roll at noSavePath.js:13 (resolveSpellDamageAtLevel(spell, playerStats.level)).
    // Cantrips now resolve at caster level here too — one ladder, one level source;
    // leveled spells keep the exact previous `spell.level || 1` byte.
    const damageLevel = spell.level === 0 ? (playerStats.level || 1) : (spell.level || 1);
    const damageInfo = resolveSpellDamageWithTypes(spell, damageLevel);
    const formula = damageInfo?.formula || null;
    const damageType = damageInfo?.primaryType || spell.damage?.damage_type || '';
    return { formula, damageType, effectiveDamageType: computePsychicDamageType(spell, psychicSpellsConfig, damageType) };
}

function applyHostileCastSideEffects(spell, playerStats, campaignName) {
    if (spell.name && spell.name.toLowerCase() !== 'friends') {
        endFriendsOnHostileAction(playerStats.name, campaignName);
    }
    endInvisibilityOnHostileAction(playerStats.name, campaignName);

    // CLA-399: 2024 spells.json stores 'Action'; normalize before comparing so the
    // Battle Magic flag arms on both rulesets.
    if (normalizeCastingTime(spell.casting_time) === '1 action') {
        setRuntimeValue(playerStats.name, 'lastActionSpellCast', 1, campaignName);
    }
}

// Wrappers for the handled-trigger chain: passThrough returns the handler's
// `result` when handled; swallow returns undefined (matching bare `return;`).
const passThrough = (r) => (r.handled ? { value: r.result } : null);
const swallow = (r) => (r.handled ? { value: undefined } : null);

// fix#121(b) (#1455): automation types routed by :710 handleGenericAutomation into
// massHealUtils.createMassHealHandler, whose confirmFn owns the post-cast SELF-heal
// rider inline (CLA-038, massHealUtils.js:218-223). Both rulesets' disk rows carry
// these types (Mass Healing Word/Prayer of Healing 5e+2024; Mass Cure Wounds 2024).
const MASS_HEAL_CONFIRM_AUTOMATION_TYPES = new Set(['mass_healing_word', 'prayer_of_healing', 'mass_cure_wounds']);

// Run a chain of handled-result trigger thunks in exact order. Sync thunks
// resolve immediately; async thunks are awaited — preserving the original
// await points of each handler invocation.
async function runTriggerChain(triggers) {
    for (const trigger of triggers) {
        const outcome = trigger();
        const settled = outcome && typeof outcome.then === 'function' ? await outcome : outcome;
        if (settled) return settled;
    }
    return null;
}

// Antimagic Field: block when caster or target is inside an active field.
//
// S300 (owner ruling B, 2026-12-23 — the S286 fork): Antimagic Field
// suppresses "Spells and other magical effects" — MAGICAL effects ONLY. A
// feature attack is NOT a spell (the book's category law, S243/#1275), so
// whether the field reaches it is a property of the FEATURE, not of the lane.
// Pre-fix this gate blocked EVERY `_isFeatureAttack` envelope as if it were a
// spell — a NON-magical/martial feature attack was WRONGLY suppressed (a
// parity violation: a class/race whose feature is non-magical had its feature
// swallowed by AMF). The criterion (BOOK > DATA > CODE):
//   • 2024 — Rules Glossary "Magical Effect" (2024 PHB app. C; SRD 5.2.1,
//     verbatim): "An effect is magical if it is created by a spell, a magic
//     item, or a phenomenon that a rule labels as magical."
//   • 2014 — the book defines NO "magical effect"; the house criterion is
//     DERIVED from book principles: a feature attack is magical when its
//     SOURCE is inherently magical (a spell-like / arcane / divine / primal
//     manifestation — the effect could not exist without the magic that
//     creates it), and non-magical (martial/mundane) when its source is a
//     weapon-based or purely physical/manifold exercise. The SAME criterion
//     is applied across BOTH editions wherever the book is silent, so no
//     class/race is disadvantaged against another (owner parity law).
// The signal is DATA-DRIVEN: each feature-attack data row carries an
// `automation.magical` boolean (JSON decides, code follows); the producer
// (useActionSpellMetamagic castNoSpellAttack) threads it onto the
// `_isFeatureAttack` envelope as `_featureMagical`, and this gate consults
// it. The census's only disk resident — Wrath of the Sea (2024 Circle of the
// Sea) — is labelled `magical: false`: it fails all three 2024-glossary prongs
// (a class feature, not a spell; not a magic item; no rule labels the ocean-
// spray emanation magical — the 2024 Wild Shape text deliberately dropped the
// 2014 "magically" wording, and the feature is a Bonus Action, not a Magic
// action), and the derived house criterion lands the same way (a natural
// phenomenon manifested through a natural-transformation resource, not a
// spell-like/arcane/divine manifestation).
async function checkAntimagicField(spell, playerStats, globeTargetName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const antimagicEffects = storedEffects.filter(te => te.effect === 'antimagic_field');
    const casterAffected = antimagicEffects.some(te => te.target === playerStats.name);
    const targetAffected = globeTargetName ? antimagicEffects.some(te => te.target === globeTargetName) : false;

    // S300 feature-attack consult — runs ONLY when a field is actually in play
    // (no field ⇒ the magical question never arises ⇒ the label stays inert,
    // even when absent/corrupt; the INERT-census discipline, not a guard into
    // blankness). Non-feature spells skip this entirely (they are magical by
    // the glossary's first prong — their block faces below are unchanged).
    if (spell._isFeatureAttack && (casterAffected || targetAffected)) {
        if (spell._featureMagical === false) {
            // NON-magical feature attack: the field suppresses MAGICAL effects
            // only, so this passes through AMF UNBLOCKED — no AMF log, no popup
            // (name-neutral: there is nothing honest to disclose about a field
            // that does not reach it).
            return null;
        }
        if (spell._featureMagical !== true) {
            // Validate-first (no-fallback law, charter Class A): the envelope
            // carries NO valid boolean magical classification, so the field
            // cannot honestly render a verdict — and a silent default would
            // FABRICATE one (fail-open passes a possibly-magical effect; fail-
            // closed blocks a possibly-non-magical one). LOUD + honest refusal:
            // console.error naming the defect, then a block face whose popup and
            // log state the TRUE reason (a data defect, NOT a magical verdict).
            // The field does not guess: nothing is suppressed or released on its
            // authority.
            console.error('[spellCast] checkAntimagicField: feature attack carries no valid magical classification (_featureMagical is not a boolean) — the Antimagic Field consult refuses honestly:', spell.name);
            const defectDescription = `${spell.name} — Antimagic Field cannot be consulted: this feature attack carries no valid magical classification. The field does not guess, so nothing is suppressed or released. Fix the feature's data row (automation.magical).`;
            await addEntry(campaignName, {
                type: 'automation', creatureName: playerStats.name, name: 'Antimagic Field',
                description: defectDescription, timestamp: Date.now(),
            }).catch((e) => { console.error("[index:log-error]", e); });
            return { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Antimagic Field', description: defectDescription } } };
        }
        // `_featureMagical === true` → MAGICAL feature attack: the field
        // suppresses it exactly as it suppresses a spell. Fall through to the
        // block faces below — their name-neutral popup/log bytes are UNCHANGED
        // (S286 census falsified the "spell-flavored popup" claim: the text was
        // already name-neutral; the ONLY defect was the block decision, now
        // corrected to consult the data-driven label).
    }

    if (casterAffected) {
        await addEntry(campaignName, {
            type: 'automation', creatureName: playerStats.name, name: 'Antimagic Field',
            description: `${spell.name} blocked — caster is within Antimagic Field.`, timestamp: Date.now(),
        }).catch((e) => { console.error("[index:log-error]", e); });
        return { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Antimagic Field', description: `${spell.name} is blocked by Antimagic Field affecting ${playerStats.name}.` } } };
    }

    if (targetAffected && globeTargetName) {
        await addEntry(campaignName, {
            type: 'automation', creatureName: playerStats.name, name: 'Antimagic Field',
            description: `${spell.name} blocked — ${globeTargetName} is within Antimagic Field.`, timestamp: Date.now(),
        }).catch((e) => { console.error("[index:log-error]", e); });
        return { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Antimagic Field', description: `${spell.name} is blocked by Antimagic Field protecting ${globeTargetName}.` } } };
    }

    return null;
}

// S287 (owner ruling 2026-12-23, Decision 2 "model it") — the Magical Ambush
// cast-seam resolution, ONE pass returning the full context:
//   null                               → the caster carries no magical_ambush passive.
//   { mode: 'invisible', armed, ... }  → 2024: the Invisible CONDITION keys the
//                                        feature (2024 PHB: "If you have the
//                                        Invisible condition when you cast a spell
//                                        on a creature, it has Disadvantage on any
//                                        saving throw it makes against the spell on
//                                        the same turn").
//   { mode: 'hidden', armed, hiddenFromAll, hiddenFrom }
//                                      → 2014: being "hidden from a creature" keys
//                                        it (2014 PHB: "if you are hidden from a
//                                        creature when you cast a spell on it, the
//                                        creature has disadvantage on any saving
//                                        throw it makes against the spell this turn")
//                                        — the per-observer hidden STATE
//                                        (hiddenStateService), NOT the Invisible
//                                        condition.
// BOOK-VERIFIED 2026-12-23 (2014: dndroll/dndfifthed wikidot + mormy
// characterforge; 2024: dnd2024.wikidot + dungeonsanddragonsfan + D&D Beyond;
// the app's own disk rows public/data/classes.json:9990-9997 +
// public/data/2024/classes.json:9915-9922 byte-match both texts). Discriminant
// idiom = the fleet's `rules === '2024'` (rulesFactory.js:28,
// trackedResources.js:236) — everything else is 2014.
// fix#126 law preserved: the passives/conditions guards stay LOUD + PURE-throw
// (the exported resolveMagicalAmbushInvisible twin below wraps this).
function resolveMagicalAmbushContext(playerStats, campaignName, targetName) {
    const passives = playerStats.automation?.passives;
    if (passives == null) {
        console.error('[spellCast] magicalAmbush check: playerStats.automation.passives is missing');
        throw new Error('playerStats.automation.passives is required for magical ambush check');
    }
    const magicalAmbush = passives.some(p => p.type === 'passive_rule' && p.effect === 'magical_ambush');
    if (!magicalAmbush) return null;
    if (playerStats.rules === '2024') {
        // SP-002: a missing/null caster activeConditions key (e.g. after an
        // Admin clear) is a legitimate empty state — treat it as [] instead of
        // aborting the already-paid cast.
        const rawConditions = getRuntimeValue(playerStats.name, 'activeConditions', campaignName);
        if (rawConditions != null && !Array.isArray(rawConditions)) {
            console.error('[spellCast] casterConditions: activeConditions is not an array');
            throw new Error('activeConditions must be an array for caster');
        }
        const casterConditions = rawConditions == null ? [] : rawConditions;
        const armed = casterConditions.some(c => String(c).toLowerCase() === 'invisible');
        return { mode: 'invisible', armed, hiddenFromAll: false, hiddenFrom: [] };
    }
    // 2014 — hidden FROM THE SPELL'S TARGET CREATURE (per-observer). No target
    // creature at the cast seam (overlay-armed / area / no target): the
    // per-observer premise is not established here → armed false; the AREA lane
    // resolves per-creature from hiddenFromAll/hiddenFrom instead (Decision 1ii
    // additive signal). A GM-stamped hidden-from-all row covers the overlay
    // target name too (hidden from everyone includes it) — armed stays honest.
    const hidden = getHiddenState(playerStats.name, campaignName);
    if (hidden === null) {
        return { mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: [] };
    }
    const armed = targetName != null && isHiddenFromState(hidden, targetName);
    return { mode: 'hidden', armed, hiddenFromAll: hidden.hiddenFromAll, hiddenFrom: hidden.hiddenFrom };
}

// fix#126 (#1495): hub-side self-catch for the ambush resolver's LOUD guards
// (the resolver stays PURE-throw for its exported contract — census:
// executeSpellCast is its ONLY caller — the re-export has zero production
// importers). Unguarded at the hub the rejection killed executeSpellCast WHOLE —
// the paid slot plus every post-cast rider (surge/heals/marks, the fix#121(a)/
// CLA-389 merges). Mirrors this file's resolved-shape tail law: the fix#119
// confusion-await arm (`await r.result.catch(console.error)`) and the rider
// `.catch` family — a failing NON-CRITICAL resolution degrades to its zero-bonus
// shape (null context => hasInvisible false => the fold ships the explicit
// metamagicHeighten:false byte, index.generic-metaCtx #1495) and the cast
// proceeds. The ambush disadvantage is lost; never the spell.
// S299 (owner ruling 2026-12-23 — Class C family-extension of S287/S296):
// THIS wrapper is the exported face for the cast-less modal-open door
// (useActionSpellMetamagic's showSaveAttackAoeModal) — that door never
// reaches executeSpellCast, so it has no metaCtx and no CLA-219 stamp
// path. The exported face carries the FULL per-observer context
// { mode, armed, hiddenFromAll, hiddenFrom } (the boolean
// resolveMagicalAmbushInvisible face is insufficient for the 2014
// per-observer shape) + this wrapper's fix#126 degrade posture: a failing
// NON-CRITICAL resolution degrades to null (loud, twice-logged) and the
// door's modal still opens — the ambush disadvantage is lost; never the
// cast. The raw resolver above is untouched: still PURE-throw, still
// called only internally (this wrapper + the boolean twin); S299 adds
// exactly ONE new caller — this wrapper, at the door.
export function resolveMagicalAmbushContextOrDegrade(playerStats, campaignName, targetName) {
    try {
        return resolveMagicalAmbushContext(playerStats, campaignName, targetName);
    } catch (e) {
        console.error('[spellCast] Magical Ambush resolution failed:', e);
        return null;
    }
}

// fix#126 exported twin (:1329 re-export) — the boolean armed face. S287: the
// name's "Invisible" is the 2024 leg's key; the 2014 leg keys the hidden state
// (the ruleset discriminant lives in resolveMagicalAmbushContext). The contract
// is unchanged: pure-throw, boolean result, executeSpellCast the only caller.
function resolveMagicalAmbushInvisible(playerStats, campaignName, targetName) {
    return resolveMagicalAmbushContext(playerStats, campaignName, targetName)?.armed === true;
}

// S287 + CLA-219: the cast-seam ambush resolution + the fold + the additive
// signal stamp, hoisted as ONE unit — the §45 complexity-ceiling idiom (helper
// hoisted to hold executeSpellCast's ceiling — monsterUtilitySpellCast.js
// precedent). Returns a FRESH metaCtx (the caller object is never mutated —
// the CLA-219 caller-purity law) + the armed boolean the downstream opts
// (savePath, noDamagePath, statusEffects fallback) keep carrying. fix#126:
// the degrade (null context) ships the zero-bonus shape — the fold's explicit
// metamagicHeighten:false byte and NO signal key.
async function applyCastSeamAmbush(metaCtx, getTargetInfo, playerStats, campaignName) {
    // S287: the 2014 discriminant keys "hidden FROM A CREATURE" (per-observer),
    // so the armed check takes the cast-seam target name. The overlay-armed
    // lane's 'overlay-<id>' target is not a creature (armed stays false there
    // unless the caster is hidden from all; the area lane resolves per-creature
    // from the signal).
    const ambushTargetName = getTargetInfo ? (await getTargetInfo())?.name || null : null;
    const ambushContext = resolveMagicalAmbushContextOrDegrade(playerStats, campaignName, ambushTargetName);
    // The variable keeps the CLA-219 name so the fold expression stays
    // BYTE-IDENTICAL; since S287 it means "ambush armed per the ruleset
    // discriminant" (2024 Invisible condition / 2014 hidden-from-target).
    const hasInvisible = ambushContext?.armed === true;
    // CLA-219: Magical Ambush folds into the verified Heightened Spell transport
    // (metaCtx.metamagicHeighten) at this single choke point, so every save lane —
    // dedicated handlers, PC save prompt, NPC inline adjudicator, charm lane —
    // honours the disadvantage without per-lane threading.
    const folded = { ...metaCtx, metamagicHeighten: hasInvisible || !!metaCtx?.metamagicHeighten };
    // S287 (Decision 1ii ADDITIVE STAMP — owner ruling 2026-12-23): a SEPARATE
    // Magical Ambush signal rides beside the byte-identical fold — the shared
    // metamagicHeighten flag and its ~30 readers stay untouched. The AREA-save
    // lane (handleAoeDamage → aoeService) consumes it for per-creature save
    // disadvantage on the overlay-armed path; the single-target save lanes keep
    // consuming the folded flag. Key ABSENT when the caster carries no
    // magical_ambush passive (honest absence — one canonical shape per concept).
    if (ambushContext !== null) {
        return { metaCtx: { ...folded, magicalAmbush: ambushContext }, hasInvisible };
    }
    return { metaCtx: folded, hasInvisible };
}

// Silence: verbal components are impossible inside a Silence zone.
async function checkSilenceBlock(spell, playerStats, campaignName) {
    if (!(spell.components && spell.components.includes('V'))) return null;
    const silenceCaster = getSilenceSource(playerStats.name, campaignName);
    if (silenceCaster && isCreatureInSilenceZone(playerStats.name, silenceCaster, campaignName)) {
        await addEntry(campaignName, {
            type: 'automation',
            creatureName: playerStats.name,
            name: 'Silence',
            description: `${spell.name} blocked — ${playerStats.name} is inside ${silenceCaster}'s Silence zone; Verbal components are impossible there.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[index:silence-log-error]", e); });
        return {
            automationPopup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Silence',
                    description: `${spell.name} cannot be cast — ${playerStats.name} is inside a Silence zone and Verbal spell components are impossible there.`,
                },
            },
        };
    }
    return null;
}

function applyPsychicComponentReduction(spell, psychicSpellsConfig) {
    if (!(psychicSpellsConfig && spell.components)) return;
    const spellSchool = (spell.school || '').toLowerCase();
    const reducedSchools = (psychicSpellsConfig.spellSchools || []).map(s => s.toLowerCase());
    if (reducedSchools.includes(spellSchool)) {
        const reducedComponents = (psychicSpellsConfig.componentReduction || []).map(c => c.toUpperCase());
        spell.components = spell.components.filter(c => !reducedComponents.includes(c.toUpperCase()));
    }
}

// Full spell data lookup
async function lookupFullSpell(spell, playerStats) {
    let fullSpell = spell;
    // S281 (#1322 follow-on #1 — bounded pipeline face): a feature attack is NOT
    // a spell (book's category law, S243/#1275), so the lane's not-a-spell marker
    // (`_isFeatureAttack` — the S248 chronicle idiom, stamped by
    // useActionSpellMetamagic castNoSpellAttack) skips the spellbook consultation
    // HERE. Census at current bytes: the lookup could only MISS for a feature
    // attack (absent from spells.json by category law) and a failed lookup returns
    // the envelope UNCHANGED (:220/:237 — the merge below runs only on a hit), so
    // the skip is output-identical: it removes the noise-only false alarm (the
    // loud '[spellCast] Spell not found' console.error fired on EVERY production
    // feature-attack cast) plus the wasted spells.json fetch. Real spells never
    // carry the marker — their spellbook consultation is untouched, and the
    // data-hole alarm for a genuinely-missing spell row stays loud.
    if (spell._isFeatureAttack) return fullSpell;
    const needsLookup = !spell.area_of_effect || (spell.automation?.type && !spell.automation?.effects);
    if (!needsLookup) return fullSpell;
    try {
        const spellsUrl = playerStats.rules === '2024' ? '/data/2024/spells.json' : '/data/spells.json';
        const response = await fetch(spellsUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const allSpells = await response.json();
        const lookup = allSpells.find(s => s.name === spell.name);
        if (lookup) {
            fullSpell = { ...spell, ...lookup, index: undefined, name: spell.name };
        } else {
            console.error('[spellCast] Spell not found in spells.json:', spell.name);
        }
    } catch (e) {
        console.error('[spellCast] Failed to look up full spell data for:', spell.name, e);
    }
    return fullSpell;
}

// THEME 2.6 (owner ruling 2026-12-21 — .opencode/plans/owner-rulings-2026-12-21.md
// item 2.6b): the cast-lane hook. Magic items declaring bonuses.spell_attack_bonus /
// bonuses.spell_save_dc_bonus (Staff of Power, Robe of the Archmagi, Rod of the Pact
// Keeper, the staff/talisman family) fold into the DOMINANT cast lane HERE —
// computeSpellStats is the single choke point for a player cast's to-hit / save DC
// (executeSpellCast). Until this hook those RAW claims had ZERO consumers
// (magicItemsRawBonusAudit.test.js pins the data honesty and names this build as
// their regression backstop). File-local resolver, validate-first fleet idiom: a
// non-numeric declaration is refused loudly and contributes zero (no-fallback law).
// 5e getMagicItems returns null for an empty inventory — the canonical no-items
// shape, zero fold. Returns { attackBonus, saveDcBonus } (both 0 when nothing is
// declared — the no-modifier face folds 0 = byte-identical numbers).
function resolveSpellBonusModifiers(playerStats) {
    let attackBonus = 0;
    let saveDcBonus = 0;
    const magicItems = playerStats.inventory?.magicItems;
    if (!magicItems) return { attackBonus, saveDcBonus };
    for (const item of magicItems) {
        const attack = item.bonuses?.spell_attack_bonus;
        if (attack !== undefined) {
            if (typeof attack !== 'number') {
                console.error('[spellCast] magic item declares a non-numeric spell_attack_bonus —', item.name, attack);
            } else {
                attackBonus += attack;
            }
        }
        const saveDc = item.bonuses?.spell_save_dc_bonus;
        if (saveDc !== undefined) {
            if (typeof saveDc !== 'number') {
                console.error('[spellCast] magic item declares a non-numeric spell_save_dc_bonus —', item.name, saveDc);
            } else {
                saveDcBonus += saveDc;
            }
        }
    }
    return { attackBonus, saveDcBonus };
}

// THEME 2.6a (owner ruling 2026-12-21 — DOCUMENTED GAP, ruled OUT, no build):
// Ring of the Ram (bonuses.strength_check_bonus: 5) and Rod of Lordly Might
// (bonuses.strength_check_bonus: 10) are NOT folded into any flat "strength
// check bonus" consumer — there is deliberately NO such consumer. The RING makes
// the check itself (+5 per charge spent, break-object only, 3-charge economy);
// the ROD's +10 is gated behind button 5 of its six button modes (a +10 bonus to
// Strength (Athletics) checks made to break through barriers). A flat
// strength-check bonus would inflate EVERY Strength check = a live false grant on
// both. An honest consumer needs charge + button-mode state that does not exist.
// Census: `bonuses.strength_check_bonus` currently has ZERO readers app-wide (the
// rows' fields are inert) — this note pins that honest absence. (The conventional
// home for magic-item gap notes — the DOCUMENTED GAPS block in rules-magicItems.js
// — is byte-intact under the #992 fence this pass runs under; the note lives
// here, beside the 2.6b cast-lane hook it was ruled alongside.)
function computeSpellStats(playerStats, cantripSpellAbility) {
    let spellToHit = playerStats.spellAbilities?.toHit || 0;
    // Class A (gated item 2 — spell-save-DC formula family): the cached builder DC
    // (8 + PB + spellcasting-ability mod — computeCastingAbilityStats stamps it for
    // EVERY spellcaster) is the source, and the book-true rebuild is the ability-
    // recompute arm below (8 + ability mod + PB). The retired `8 + proficiency`
    // corrupt-row tail DROPPED the spellcasting-ability modifier — a fabricated
    // lower DC. The builder caches spellAbilities.saveDc for EVERY spellcaster, so
    // a DC-less row is corrupt-only: loud refusal, never a fabricated DC
    // (charmMonsterService.resolveCharmMonsterSaveDc sibling; the guard fires on
    // the RETIRED TAIL'S OWN condition — no DC face resolved. The corrupt-INPUT
    // NaN faces (corrupt ability bonus / proficiency feeding the recompute) are
    // the pre-existing unruled face — byte-identical to the retired shape; the
    // heal-lane MOD guard (PP159/#394) owns the MOD-face refusal).
    let spellSaveDc = playerStats.spellAbilities?.saveDc ?? null;
    if (cantripSpellAbility && playerStats.abilities) {
        const ability = playerStats.abilities.find(a => a.name === cantripSpellAbility);
        if (ability) {
            spellToHit = ability.bonus + playerStats.proficiency;
            spellSaveDc = 8 + ability.bonus + playerStats.proficiency;
        }
    }
    if (spellSaveDc == null) {
        console.error('[spellCast] executeSpellCast: spell save DC is missing (no cached builder DC, no book-true ability recompute) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for spell casting');
    }

    // THEME 2.6 cast-lane hook: fold the magic items' spell_attack_bonus /
    // spell_save_dc_bonus into the to-hit / save DC HERE — after EVERY derivation
    // path (cached spellAbilities, cantrip recompute; the `8 + proficiency`
    // corrupt-row tail is RETIRED — Class A gated item 2), so the grant is UNIFORM
    // across all of them. A character with no such items folds 0 = byte-identical
    // numbers (the no-modifier face).
    const { attackBonus, saveDcBonus } = resolveSpellBonusModifiers(playerStats);
    spellToHit += attackBonus;
    spellSaveDc += saveDcBonus;

    // fix#355(b) (#1496): the retired if/else-if shape silently shipped 0 when
    // cantripSpellAbility was TRUTHY but ABSENT from abilities (the else-if never
    // ran). Lawful default mirrors this function's OWN tolerant DC twin above
    // (:230-:238 keeps the spellAbilities-derived byte when the named row is
    // absent) plus the 5e-twin sibling massHealUtils.js getSpellCastingMod
    // (:10-:22): named row wins, else spellAbilities.modifier || 0 (:18-:21).
    // The data hole is LOUD (attackCalc2024.js:28-:33 findAbility law: absent
    // row = data hole, log loudly, never fabricate). Never silently 0.
    const cachedCastingMod = playerStats.spellAbilities?.modifier || 0;
    let spellCastingMod = cachedCastingMod;
    if (cantripSpellAbility && playerStats.abilities) {
        const ability = playerStats.abilities.find(a => a.name === cantripSpellAbility);
        if (ability) {
            spellCastingMod = ability.bonus;
        } else {
            console.error(`[spellCast] computeSpellStats: cantripSpellAbility '${cantripSpellAbility}' is absent from playerStats.abilities — defaulting to spellAbilities.modifier per the massHealUtils getSpellCastingMod twin (never a silent 0).`);
        }
    }

    return { spellToHit, spellSaveDc, spellCastingMod };
}

// Generic spell cast log
// 2026-12-04 (run-AO disclosure improve): the cast row stamps the PICKER truth
// (metaCtx.targetName) over the armed-target getTargetInfo fallback — the same
// precedence the effect resolvers already use (runGenericHealPath :658-659
// explicitTarget || getTargetInfo; castHex :718), so a Cure-Wounds radio-picker
// commit no longer logs a target-less row while its hp_change sibling names the
// healed creature. Armed stamp stays honest when no picker target exists.
async function logGenericSpellCast({ spell, fullSpell, metaCtx, playerStats, campaignName, getTargetInfo, spellSaveDc, damageType, formula }) {
    if (spell.name === 'Hex') return;
    // SP-079 (§CLA-208 pay-at-open family): Mass Suggestion's cast log is deferred to the
    // chooser's confirm so a Skip/cancel emits no phantom spell log. The open lane
    // (handleNonSorcererCast) stamps _deferChooserSlotPayment without paying.
    if (spell._deferChooserSlotPayment) return;
    // SP-103: a Shapechange form change is a free action, not a new casting —
    // confirmShapechangeTransform logs the ability_use instead.
    if (spell._shapechangeFormChange) return;
    const resolvedTarget = await getTargetInfo();
    const resolvedTargetName = metaCtx?.targetName || resolvedTarget?.name || null;
    // S248 (#1275 follow-on — owner ruling: book rules honestly + accurately):
    // a no-spellbook feature attack is NOT a spell (book's category law,
    // S243/#1275), so its chronicle row must not carry the cantrip label the
    // spell-row shape fabricates (`spellLevel: 0` renders "Level 0" = this
    // app's cantrip label). The honest landed shape is the feature-use
    // chronicle idiom every feature producer stamps — `ability_use`
    // (autoRerollHandler.js:694's targetName-carrying variant; rendered by
    // AbilityUseEntry). The castNoSpellAttack lane stamps `_isFeatureAttack`
    // on its envelope; real cantrips/spells never carry the marker, so their
    // rows stay byte-identical.
    if (spell._isFeatureAttack) {
        addEntry(campaignName, {
            type: 'ability_use', characterName: playerStats.name, targetName: resolvedTargetName,
            abilityName: spell.name, timestamp: Date.now(),
        }).catch((e) => { console.error("[index:log-error]", e); });
        return;
    }
    const spellDescription = fullSpell.description ? fullSpell.description.join(' ') : '';
    addEntry(campaignName, {
        type: 'spell', characterName: playerStats.name, targetName: resolvedTargetName,
        spellName: spell.name, spellLevel: spell.level || 0, castingTime: spell.casting_time,
        damageType: damageType || null, damageFormula: formula || null,
        saveDC: spell.dc ? spellSaveDc : null, concentration: !!spell.concentration,
        description: spellDescription || null, timestamp: Date.now(),
    }).catch((e) => { console.error("[index:log-error]", e); });
}

// Status effects fallback: route a DC-bearing spell through rollDamage.
async function runStatusEffectsFallback({ spell, fullSpell, metaCtx, playerStats, getTargetInfo, spellSaveDc, innateSorceryActive, hasInvisible, rollDamage }) {
    if (!(spell.dc && spell.status_effects && spell.status_effects.length > 0 && !fullSpell.area_of_effect)) return;
    const target = await getTargetInfo();
    const context = {
        targetName: target?.name, attackerName: playerStats.name, ...metaCtx,
        // CLA-037: spell-origin school stamp for the lastAttack producer.
        spellSchool: spell.school || fullSpell?.school || null,
        saveDc: spellSaveDc + (innateSorceryActive ? 1 : 0),
        saveType: spell.dc.dc_type, dcSuccess: spell.dc.dc_success,
        metamagicHeighten: hasInvisible || metaCtx?.metamagicHeighten,
        isCantrip: spell.baseLevel === 0 || spell.level === 0,
        statusEffects: spell.status_effects,
    };
    rollDamage({ name: spell.name, formula: '0', total: 0, rolls: [], modifier: 0, context: context });
}

// CLA-322: ability check resolves inside triggerDispelMagic — it logs
// the check, dispatches `spell-result` with `checkFailed`, and refunds
// the slot inline (keyed by cast slot level) when Spell Breaker is held.
async function runDispelMagicFallback({ spell, metaCtx, playerStats, campaignName, mapName, getTargetInfo }) {
    const isDispelMagic = spell.name && spell.name.toLowerCase() === 'dispel magic';
    if (!isDispelMagic) return;
    const dispelTarget = await getTargetInfo();
    if (!dispelTarget) return;
    await triggerDispelMagic({ ...metaCtx, targetName: dispelTarget.name }, spell, playerStats, campaignName, mapName);
}

// --- NO DAMAGE PATH: handled-trigger chain in exact original order.
// Returns { handled, value } — value is what executeSpellCast must return.
async function runNoDamagePath(spell, { fullSpell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo, spellSaveDc, innateSorceryActive, hasInvisible, spellCastingMod, rollDamage }) {
    const noDamageTriggers = [
        async () => passThrough(await handleRegenerate(spell, getTargetInfo, applyRegenerateSpell, playerStats, campaignName)),
        // fix#296 (#1473): :279-era Fear arm DELETED — DOUBLE-DEAD, both legs vs REAL bytes.
        // Leg 1 (route): disk Fear carries automation.type 'fear' on BOTH rulesets and 'fear'
        // is ABSENT from SERVICE_HANDLED_SPELLS (triggerSpells.js:42), so every disk-byte Fear
        // cast is consumed at :1021 handleGenericAutomation -> DIRECT fearHandler route
        // (automation/index.js:516 'fear: handleFear'; fearService deleted fix#294).
        // Leg 2 (guard): the only shape surviving :1021 is the lightweight :163 envelope
        // ({name, level, baseLevel} — useActionSpellMetamagic.js:163) and it carries NO
        // spell.dc, which modalSpells.handleFear's gate (name + spell.dc) required -> DECLINE.
        // No byte-honest production envelope reaches this arm (#1455 fabrication ban); the
        // route home modalSpells.handleFear was RETIRED in fix#308 (modalSpells.js:188 tombstone).
        () => passThrough(handleConjureVolley(spell, fullSpell)),
        async () => swallow(await handleSeeInvisibility(spell, metaCtx, playerStats, campaignName, mapName)),
        // LANE GZ (GX4=C 2026-11-30): True Seeing — hour-scale truesight buff
        // lane (no disk automation row; code-synthesized token, longstrider
        // twin). No formula on the row, so the no-damage chain is its home.
        async () => passThrough(await handleTrueSeeing(spell, playerStats, campaignName, mapName)),
        async () => swallow(await handleFleshToStone({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => swallow(await handleHoldMonster({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName, characters })),
        async () => swallow(await handleBanishment({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        // fix#296 (#1473): :285-era Confusion twin DELETED (COLLAPSE, no cross-gating to
        // split): the early chain's name+fullSpell.dc gates consume EVERY 'confusion' cast.
        // Disk-full: disk row carries dc (both rulesets; lookup skipped — aoe set, automation
        // null) -> handleConfusionEarly (:707-era, index.js early chain) intercepts natively.
        // Lightweight :163: lookupFullSpell (index.js:203-era) merges the disk dc in, and its
        // merge is NAME-KEYED ({...spell, ...lookup, name: spell.name}) so confusion's dc can
        // never ride a hypnotic-named envelope — the fix#166 two-carrier face is ABSENT by
        // structure; both dc bytes share one identical shape {dc_type:'WIS',dc_success:'none'}
        // -> the shared dc-check is correct-by-data -> twins deleted. Live owner:
        // earlyReturns-modal.test.js :603-era + earlyReturns-noDamage DELETED_TWINS
        // landmines. Route home modalSpells.handleConfusionEarly stays byte-stable.
        async () => swallow(await handleMaze({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => passThrough(await handlePowerWordStun({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        // fix#296 (#1473): :288-era Hypnotic Pattern twin DELETED — same merged-dc-gate
        // collapse as :285 above: handleHypnoticPatternEarly (:706-era, name+fullSpell.dc)
        // intercepts disk-byte casts on its own disk dc and lightweight casts on the
        // name-keyed merged dc; no route lets a dc-less 'hypnotic pattern' envelope reach
        // runNoDamagePath for disk-known names (a lookup miss console.errors LOUDLY first).
        // Live owner lanes: earlyReturns-modal.test.js :561-era + spellCastService.special
        // (REAL handleHypnoticPatternEarly producer bytes). Route home stays byte-stable.
        async () => swallow(await handleSlow({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => swallow(await handleBane({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => swallow(await handleBless({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => swallow(await handleBeaconOfHope({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        // fix#296 (#1473): :293-era Mass Suggestion twin DELETED — dead-by-direct-route:
        // :704-era handleMassSuggestion (modalSpells.js:45) gates on name lowercase
        // 'mass suggestion' + spellSaveDc, and computeSpellStats makes spellSaveDc ALWAYS
        // numeric (#1473 census; spellStats.test.js:384 pin) -> EVERY mass-suggestion cast
        // (disk AND lightweight :163) intercepts at :704 opening MassSuggestionModal BEFORE
        // runNoDamagePath. The :293 twin dispatched only inside mock-gap worlds. #1458
        // disposition EXECUTED at the host. 'Suggestion' (:294) below survives disk-byte-
        // honest (:704 declines non-mass names; disk hijacked at :710; lightweight route
        // live). Owner lanes: earlyReturns-modal.test.js :468-era + modalSpells
        // .massSuggestion-pay-at-confirm. Route homes stay byte-stable (fix#109).
        async () => swallow(await handleSuggestion({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName, characters })),
        async () => passThrough(await handleCommand({ spell, metaCtx, spellSaveDc, getTargetInfo, playerStats, campaignName, mapName, characters })),
        async () => swallow(await handleOttoDance({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName, characters })),
        async () => swallow(await handleResilientSphere({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => swallow(await handleBlur(spell, metaCtx, playerStats, campaignName, mapName)),
        async () => swallow(await handleExpeditiousRetreat(spell, metaCtx, playerStats, campaignName, mapName)),
        async () => passThrough(await handleFriends({ spell, metaCtx, spellSaveDc, getTargetInfo, playerStats, campaignName, mapName, characters })),
        async () => passThrough(await handleCrownOfMadness({ spell, metaCtx, spellSaveDc, getTargetInfo, playerStats, campaignName, mapName })),
        async () => passThrough(await handleAnimalFriendship({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => passThrough(await handleDominateBeast({ spell, metaCtx, spellSaveDc, getTargetInfo, playerStats, campaignName, mapName, characters })),
        async () => passThrough(await handleDominateMonster({ spell, metaCtx, spellSaveDc, getTargetInfo, playerStats, campaignName, mapName, characters })),
        async () => passThrough(await handleDominatePerson({ spell, metaCtx, spellSaveDc, getTargetInfo, playerStats, campaignName, mapName, characters })),
        async () => swallow(await handleRayOfEnfeeblement({ spell, metaCtx, spellSaveDc, getTargetInfo, playerStats, campaignName, mapName })),
        async () => passThrough(await handleCompelledDuel({ spell, metaCtx, spellSaveDc, getTargetInfo, playerStats, campaignName, mapName })),
        async () => passThrough(await handleGlobeOfInvulnerability(spell, metaCtx, playerStats, campaignName, mapName)),
        async () => passThrough(await handleForcecage(spell, metaCtx, playerStats, campaignName, mapName)),
        () => passThrough(handleSilence({ spell, metaCtx, playerStats, campaignName, getCombatSummary: (cn) => getCombatSummary(cn) })),
        async () => swallow(await handleStinkingCloud({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName, characters })),
        async () => swallow(await handleSleetStorm({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName, characters })),
        async () => passThrough(await handleFaerieFire({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => passThrough(await handleTashasHideousLaughter({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName, characters })),
        async () => passThrough(await handleImprisonment({ spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName })),
        async () => passThrough(await handleHeroism({ spell, playerStats, campaignName, mapName, characters, executeHandler })),
        async () => swallow(await handleHolyAuraTrigger(spell, metaCtx, playerStats, campaignName, mapName)),
        async () => passThrough(await handleLongstrider(spell, playerStats, campaignName, mapName, executeHandler)),
        async () => passThrough(await handleSpareTheDying({ spell, playerStats, campaignName, mapName, characters, executeHandler })),
        async () => passThrough(await handleEnhanceAbility({ spell, metaCtx, playerStats, campaignName, mapName, characters, executeHandler })),
    ];
    const earlyOutcome = await runTriggerChain(noDamageTriggers);
    if (earlyOutcome) return { handled: true, value: earlyOutcome.value };

    // Status effects fallback
    await runStatusEffectsFallback({ spell, fullSpell, metaCtx, playerStats, getTargetInfo, spellSaveDc, innateSorceryActive, hasInvisible, rollDamage });

    const massHealingOutcome = await runTriggerChain([
        // fix#121(b): Mass Cure Wounds' service forwarder fires the SELF-heal rider
        // inline (massCureWoundsService.js:122) — flag 'self' so the merged post-cast
        // block defers that leg (ally/chalice riders stay live).
        async () => { const r = await handleMassCureWoundsTrigger(spell, metaCtx, playerStats, campaignName, mapName); return r.handled ? { value: undefined, healRidersRun: 'self' } : null; },
        // fix#121(c) (#1463): the Mass Healing Word / Prayer of Healing legs were STRUCTURALLY
        // DEAD — both disk rows carry automation.type ('mass_healing_word' / 'prayer_of_healing')
        // on BOTH rulesets, so :710 handleGenericAutomation→executeHandler consumed them first;
        // these legs could only be reached by automation-free lightweight envelopes
        // ({name, level, baseLevel} — useActionSpellMetamagic.js:163 second caller), and THAT
        // shape carries no heal_at_slot_level, so the forwarded services resolved no expression
        // and silently returned null (massHealingWordService.js:141-145; prayerOfHealingService
        // :210-212) — zero produced behavior on every reachable input shape. The :710 handler
        // lane is lawful-complete (chooser modal, pay-at-confirm, SP-091 latch, CLA-038 rider —
        // massHealUtils.js:107-108/:218-223). Deleted per orphan-code rule; triggerSpells
        // forwarders stay byte-stable for any other caller (fix#109 constraint).
        async () => swallow(await handleFalseLifeTrigger(spell, metaCtx, playerStats, campaignName, mapName)),
    ]);
    if (massHealingOutcome) return { handled: true, value: massHealingOutcome.value, healRidersRun: massHealingOutcome.healRidersRun };

    // Generic healing path
    if (spell.heal_at_slot_level) {
        // fix#121(b) (#1455): runGenericHealPath is the single owner of the self/ally
        // heal riders for generic heals (:472/:475) — flag 'pair' so the CLA-389 merge
        // no longer refires them at runPostCastTriggers (:519/:522).
        return { handled: true, value: await runGenericHealPath({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo, spellCastingMod }), healRidersRun: 'pair' };
    }

    const removeCurseResult = await handleRemoveCurseTrigger(spell, metaCtx, playerStats, campaignName, mapName);
    if (removeCurseResult.handled) {
        await runDispelMagicFallback({ spell, metaCtx, playerStats, campaignName, mapName, getTargetInfo });
        // fix#358 (#1459/#1404 :447 — the one-key hub completion fix#353 flagged at
        // triggerSpells.removeCurse.test.js:17-21): the retired bare { handled:true }
        // here was the SECOND half of the DOUBLE-DISCARD — the host now returns
        // { handled:true, result:{ automationPopup } } (triggerSpells.js:473-477) and
        // this leg FORWARDS it, mirroring this file's propagation law passThrough :84
        // (`(r) => (r.handled ? { value: r.result } : null)`) and the sibling direct
        // returns (the earlyOutcome / massHealingOutcome legs' `{ handled: true,
        // value: <outcome>.value }` shape — the fixpass#1278-deleted protectionOutcome
        // sibling is gone; the chain-structure identity is unchanged).
        // Bare-handled host legs yield value:undefined — hasVisibleCastPayload (:727)
        // declines it and the surge precedence is byte-identical to the retired shape.
        return { handled: true, value: removeCurseResult.result };
    }

    await runDispelMagicFallback({ spell, metaCtx, playerStats, campaignName, mapName, getTargetInfo });

    return { handled: false };
}

function resolveHealExpression(healAtSlotLevel, slotLevel) {
    const expression = healAtSlotLevel[slotLevel];
    if (expression) return expression;
    const levels = Object.keys(healAtSlotLevel).map(Number).sort((a, b) => a - b);
    const highestBelow = levels.filter(l => l <= slotLevel).pop();
    return highestBelow ? healAtSlotLevel[highestBelow] : expression;
}

// fix#126 (#1484): parse-or-null mirror of prayerOfHealingService.js:111-115 (#1393) —
// unset/blank/non-numeric NEVER coerces to a fabricated ceiling.
function parseMaxHp(value) {
    if (value == null || value === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}

// fix#126 (#1484): TARGET-OWNED maxHp law — exact twin of fix#103's prayerOfHealing
// caster-substitution deletion (prayerOfHealingService.js:117-131 verdict: 'the old
// tail || playerStats.hitPoints || 0 substituted the CASTER's current HP — a low-HP
// caster silently capped every party member's heal; DELETED'). The retired :404 tail
// did the same here: an unstamped ally (real max 183) healed against the caster's 138
// (fix#1484 report: clamp at 138, delta truncated). Resolution law, in order:
//   1. the target's OWN runtime 'hitPoints' row (PlayerStats single source of truth);
//   2. LOUD console.error when a player target's row is unstamped (fix#113 loud-refuse
//      family), then the target's OWN characters snapshot (computedStats.hitPoints /
//      maxHp — fix#103 census: why unstamped);
//   3. MONSTER law is its own row maxHp (the promise this docblock always stated, now
//      implemented — bug-heal-spells-never-heal-board-monsters 2026-12-04): a board
//      monster/summon gets NO runtime 'hitPoints' bucket from any production lane and
//      is absent from the PC roster snapshot, so a non-player target resolves against
//      its OWN combatSummary row (CLA-303 — mirrors hpModifier.js modifyHitPoints'
//      non-player branch reading creature.maxHp, the same row the write side clamps
//      against). currentHp falls back to the row's currentHp before the `?? maxHp`
//      full-HP arm. The fetch happens ONLY when tiers 1-2 fail, so player-targeted
//      casts keep their exact pre-fix read/write census.
//   4. LOUD-SKIP unresolved (auraOfVitalityHandler.js:49-55 family): maxHp null ->
//      callers write/log/latch NOTHING (the lane adds the in-game refusal face —
//      `<slug>_refused` row + popup — so a paid cast is never silent). The caster's
//      pool never stands in (#58 NaN-chain canon: unresolvable degrades loudly,
//      never borrows a fake ceiling).
function isPlayerHealTarget(target, playerStats, characters) {
    return target.name === playerStats.name
        || target.type === 'player'
        || (characters || []).some(c => c.name === target.name && c.type === 'player');
}

// Tier 2 of the law: the target's OWN characters snapshot (computedStats.hitPoints
// / maxHp). LOUD console.error for an unstamped player row (fix#113 family).
function resolveSnapshotMaxHp(target, characters, isTargetPlayer) {
    const targetChar = (characters || []).find(c => c.name === target.name);
    const ownStats = targetChar?.computedStats || targetChar;
    if (isTargetPlayer) {
        console.error(`[spellCast] resolveTargetHpBounds: player target ${target.name} has unstamped runtime 'hitPoints' — resolving from its own characters snapshot (caster values are never adopted).`);
    }
    return parseMaxHp(ownStats?.hitPoints ?? ownStats?.maxHp);
}

// Tier 3 of the law: the target's OWN combatSummary row (fetched once, threaded
// to the write side). Returns the row, its parsed ceiling, and the summary.
function resolveBoardMaxHp(target, combatSummary) {
    const boardRow = combatSummary?.creatures?.find(c => c.name === target.name) || null;
    return { boardRow, maxHp: parseMaxHp(boardRow?.maxHp) };
}

async function resolveTargetHpBounds(target, playerStats, characters, campaignName) {
    const isTargetPlayer = isPlayerHealTarget(target, playerStats, characters);
    const ownRuntime = parseMaxHp(getRuntimeValue(target.name, 'hitPoints'));
    let maxHp = ownRuntime;
    if (maxHp == null) {
        maxHp = resolveSnapshotMaxHp(target, characters, isTargetPlayer);
    }
    let combatSummary;
    let boardRow = null;
    if (maxHp == null && !isTargetPlayer) {
        combatSummary = await getCombatContext(campaignName);
        ({ boardRow, maxHp } = resolveBoardMaxHp(target, combatSummary));
    }
    if (maxHp == null) {
        console.error(`[spellCast] Skipping heal of ${target.name}: unresolved target maxHp (runtime 'hitPoints'=${JSON.stringify(ownRuntime)}, own snapshot and combatSummary row absent). No clamp, no write, no log, no latch.`);
        return { maxHp: null, currentHp: null };
    }
    const boardCurrent = boardRow ? parseMaxHp(boardRow.currentHp) : null;
    const currentHp = getRuntimeValue(target.name, 'currentHitPoints') ?? boardCurrent ?? maxHp;
    return { maxHp, currentHp, combatSummary };
}

async function applyHealToCombat(actualHeal, targetName, campaignName, combatSummary) {
    if (!(actualHeal > 0)) return;
    // The bounds resolver threads its fetched board summary (monster-law tier 3) so a
    // clamped board heal costs ONE combatSummary read per cast; when it stayed
    // undefined (runtime/snapshot resolved) the write side keeps its own read,
    // exactly as before.
    const summary = combatSummary !== undefined ? combatSummary : await getCombatContext(campaignName);
    if (summary) {
        applyHealingToTarget(summary, targetName, actualHeal, campaignName);
    }
}

// 'max' expression branch — heals target to full.
async function applyMaxHeal({ spell, target, playerStats, characters, campaignName, bonusHeal, bonusDetails }) {
    const bounds = await resolveTargetHpBounds(target, playerStats, characters, campaignName);
    if (bounds.maxHp == null) return { healSkipped: true, targetName: target.name }; // fix#126 loud-skip (unresolved own maxHp — no 'max' write against a borrowed ceiling)
    const { maxHp, currentHp } = bounds;
    const actualHeal = maxHp - currentHp;
    const genericHealResult = { targetName: target.name, healAmount: Math.max(0, actualHeal), formula: 'max', rolls: [], rawTotal: Math.max(0, actualHeal), bonusHeal, bonusDetails };
    await applyHealToCombat(actualHeal, target.name, campaignName, bounds.combatSummary);
    addEntry(campaignName, {
        type: 'hp_change', targetName: target.name, delta: actualHeal,
        currentHp: Math.min(maxHp, currentHp + Math.max(0, actualHeal)), maxHp,
        isHealing: true, sourceName: playerStats.name, note: spell.name, timestamp: Date.now(),
    }).catch((e) => { console.error("[spellCast] Error:", e); });
    return genericHealResult;
}

// fixpass#394 (PP159 face 2) — resolve a heal expression's MOD token. Returns
// the resolved expression, or null when a MOD-bearing expression carries a
// non-finite spellCastingMod (the corrupt-data refusal: the caller console.errors
// loudly and returns null — no roll, no write, no log). Finiteness, not typeof.
// MOD-LESS expressions never read the mod (returned unchanged — no false
// refusal of the 2024 '2d8' row). The sign-aware negative fold is the #388/
// #393 landed idiom (massHealUtils.js:49-52 twin): `spellCastingMod < 0`
// consumes the authored '+' with its spacing and emits ' - N' (parseExpression
// strips whitespace BEFORE its ([+-]\d+)+ tail match — diceRoller.js:82-87 — so
// '+-' can never match); non-negative folds stay byte-identical to the String()
// substitution.
function resolveHealModToken(expression, spellCastingMod) {
    if (/\bMOD\b/.test(expression) && !Number.isFinite(spellCastingMod)) {
        return null;
    }
    if (spellCastingMod < 0) {
        expression = expression.replace(/\s*\+\s*MOD\b/g, () => ` - ${Math.abs(spellCastingMod)}`);
    }
    return expression.replace(/\bMOD\b/g, String(spellCastingMod));
}

// Landed buildHealFormula idiom (massHealUtils.js:302 / prayerOfHealingService.js
// twins): the hp_change formula is the heal expression plus any bonus details.
function buildHealFormula(expression, bonusDetails) {
    const formulaParts = [expression];
    if (bonusDetails.length > 0) {
        const bonusParts = bonusDetails.map(d => `${d.amount} ${d.name}`).join(' + ');
        formulaParts.push(`(${bonusParts})`);
    }
    return formulaParts.join(' + ');
}

// Dice-expression branch — rolls, applies maximize/reroll-ones, heals, and logs.
async function applyRolledHeal({ spell, target, playerStats, characters, campaignName, expression, spellCastingMod, bonusHeal, bonusDetails }) {
    // fixpass#394 (PP159 data-shape-leak faces, NaN-GATE family idiom —
    // healingRoll.js:22 twin): computeSpellStats :261-270 yields undefined for a
    // bonus-less ability row (the RAW stored shape; its loud arm only covers an
    // ABSENT row) or NaN for a corrupt ability input, and a MOD-bearing
    // expression String()s both into '…+ undefined' / '…+ NaN' → parseExpression
    // NULL → the :622 `if (!result) return null` silent skip (slot paid, heal
    // gone, zero log). LOUD refusal: console.error naming defect + holder +
    // stored face, return null — the SAME refusal shape as the :622 roll-NULL
    // leg, NOT the healSkipped marker (which would stamp a W13=A refusal row the
    // family law forbids on corrupt faces); no roll, no write, no log, no
    // fabricated default (console-only family law).
    const resolvedExpression = resolveHealModToken(expression, spellCastingMod);
    if (resolvedExpression === null) {
        console.error(`[spellCast] Refusing ${spell?.name} heal for ${playerStats?.name} — spellCastingMod is not a finite number (value=${String(spellCastingMod)}, type=${typeof spellCastingMod}); the 'MOD' token cannot be resolved. No roll, no write, no log.`);
        return null;
    }
    const maximize = hasHealingMaximizationForTarget(playerStats, target.name, campaignName);
    const rerollOnes = hasRerollHealingOnes(playerStats);
    const result = maximize ? rollExpressionMaximized(resolvedExpression) : rollExpression(resolvedExpression);
    let displayRolls = result?.rolls || null;
    let healingRerollOriginalRolls = null;
    if (result && rerollOnes && !maximize) {
        const { displayRolls: rerolled, originalRolls } = applyHealingRerollOnes(result.rolls, resolvedExpression);
        displayRolls = rerolled;
        healingRerollOriginalRolls = originalRolls;
    }
    if (!result) return null;
    const bounds = await resolveTargetHpBounds(target, playerStats, characters, campaignName);
    // fix#126 loud-skip: unresolvable own ceiling -> no clamp, no combat write,
    // no hp_change log, no latch. The displayed roll stays harmless memory — the
    // diceRoller mock seam (and its #1480 reroll-display law) is untouched here.
    if (bounds.maxHp == null) return { healSkipped: true, targetName: target.name };
    const { maxHp, currentHp } = bounds;
    const healAmount = result.total + bonusHeal;
    const actualHeal = Math.min(Math.max(0, healAmount), Math.max(0, maxHp - currentHp));
    await applyHealToCombat(actualHeal, target.name, campaignName, bounds.combatSummary);
    const genericHealResult = { targetName: target.name, healAmount: actualHeal, formula: resolvedExpression, rolls: displayRolls || result.rolls, rawTotal: result.total + bonusHeal, bonusHeal, bonusDetails, healingRerollOriginalRolls, healingRerollDisplayRolls: displayRolls };
    addEntry(campaignName, {
        type: 'hp_change', targetName: target.name, delta: actualHeal,
        currentHp: Math.min(maxHp, currentHp + actualHeal), maxHp,
        isHealing: true, sourceName: playerStats.name, note: spell.name,
        formula: buildHealFormula(resolvedExpression, bonusDetails),
        bonusDetails: bonusDetails && bonusDetails.length > 0 ? bonusDetails : undefined,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[spellCast] Error:", e); });
    return genericHealResult;
}

async function resolveGenericHeal({ spell, target, metaCtx, playerStats, campaignName, characters, spellCastingMod }) {
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[spellCast] executeSpellCast: slot level is missing (metaCtx.slotLevel and spell.level) for healing spell');
        throw new Error('slot level is required for healing spell');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;
    const expression = resolveHealExpression(spell.heal_at_slot_level, slotLevel);
    if (!expression) return null;
    const targetChar = (characters || []).find(c => c.name === target.name);
    const targetStats = targetChar?.computedStats || targetChar;
    const { totalBonus: bonusHeal, details: bonusDetails } = resolveHealingBonusesWithDetails(playerStats, { prof: playerStats.proficiency || 0, level: playerStats.level || 1, slotLevel, campaignName, targetStats });
    // FT-012: heal actually landed with a Fortified Health bonus folded in — stamp
    // the once-per-turn latch on the passive OWNER's store (target, not caster),
    // mirroring the healingHandler lanes (healingHandler.js markFortifiedIfHealed).
    const healResult = expression === 'max'
        ? await applyMaxHeal({ spell, target, playerStats, characters, campaignName, bonusHeal, bonusDetails })
        : await applyRolledHeal({ spell, target, playerStats, characters, campaignName, expression, spellCastingMod, bonusHeal, bonusDetails });
    if (healResult && healResult.healAmount > 0) {
        await markFortifiedHealthUsedIfGranted(bonusDetails, playerStats, targetStats, campaignName);
    }
    return healResult;
}

// W15(a) → Q13 item (4) full-RAW convergence (owner, 2026-12-19): the 5e
// "This spell has no effect on undead or constructs" clause on this lane's
// spell rows is service-law for 5e-context casters ONLY — the shared
// rules-aware gate (undeadConstructExclusion.js) branches on the caster's
// rules field (5e/unset blocks; 2024 allows — the 2024 books removed the
// clause, SRD 5.2.1 / PHB 2024 p.296). An excluded target is NOT a candidate
// at all (the factory selection law): the refusal precedes dice, bounds,
// combat writes, and the post-cast rider block — the spell simply does
// nothing to this target. The paid cast still gets the lane's honest refusal
// face (W13=A refuse-must-log law, the healSkipped twin below —
// `<slug>_refused` row + popup naming the expended slot); the maxHp
// healSkipped face keeps its rider pair because that cast ATTEMPTED the
// heal, while an RAW exclusion never engaged. The board row reads the
// SSE-synced cache — the SAME source the target picker presented
// (getCsAndTargets/getCombatSummary; the lastSpellCast round stamp below is
// the in-file precedent) — so the picker flow guarantees the row's presence
// and the lane's "no double fetch" law stands (zero extra fetches). Player
// rows carry no monsterType and never match. Helper-hoisted to hold
// runGenericHealPath's complexity ceiling (the stampSpellCastEvent idiom).
async function refuseUndeadConstructHealTarget(spell, targetName, playerStats, campaignName) {
    if (!is5eUndeadConstructContext(playerStats)) return null;
    const creature = getCombatSummary(campaignName)?.creatures?.find(c => c.name === targetName);
    if (!creature || !isUndeadOrConstruct(creature)) return null;
    await addEntry(campaignName, {
        type: 'automation',
        automationType: `${featureSlug(spell.name)}_refused`,
        reason: 'undead_or_construct_target',
        characterName: playerStats.name,
        abilityName: spell.name,
        spellName: spell.name,
        targetName,
        description: `${spell.name} refused: ${targetName} is an undead or construct — this spell has no effect on them. Spell slot expended. No healing.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[spellCast] Error:", e); });
    return {
        automationPopup: {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: spell.name,
                description: `${spell.name} has no effect on ${targetName} — undead and constructs are immune. The spell slot was expended; no healing applied.`,
            },
        },
    };
}

// Generic healing path (spell.heal_at_slot_level) — returns genericHealResult.
// Thin wrapper: target resolution + the undead/construct exclusion gate, then
// the landed heal body (runGenericHealCore). The gate refuses a 5e caster's
// excluded target BEFORE any heal work — the post-cast rider block never fires
// (the factory selection law: an excluded creature is not a candidate at all).
// Helper-hoisted shape holds this function's complexity ceiling (the
// stampSpellCastEvent idiom above).
async function runGenericHealPath(opts) {
    const explicitTarget = opts.metaCtx?.targetName ? { name: opts.metaCtx.targetName } : null;
    const target = explicitTarget || await opts.getTargetInfo();
    const exclusionRefusal = target?.name
        ? await refuseUndeadConstructHealTarget(opts.spell, target.name, opts.playerStats, opts.campaignName)
        : null;
    if (exclusionRefusal) return exclusionRefusal;
    return runGenericHealCore({ ...opts, target });
}

async function runGenericHealCore({ spell, metaCtx, playerStats, campaignName, mapName, characters, spellCastingMod, target }) {
    let genericHealResult = null;
    if (target?.name) {
        genericHealResult = await resolveGenericHeal({ spell, target, metaCtx, playerStats, campaignName, characters, spellCastingMod });
    }

    const healTargetCtx = { ...(metaCtx || {}), targetNames: target?.name ? [target.name] : undefined };
    triggerPostCastSelfHeals(spell, healTargetCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Post-cast self-heal failed:', e);
    });
    const chaliceResult = await triggerPostCastAllyHeals(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Post-cast ally-heal failed:', e);
        return null;
    });
    if (chaliceResult?.needsModal) {
        const pending = getRuntimeValue('campaign', 'pendingStarryChaliceHeal', campaignName);
        return {
            type: 'modal', modalName: 'starryChaliceHeal',
            payload: { casterName: playerStats.name, campaignName, amount: chaliceResult.amount, targetNames: pending?.targetNames || [playerStats.name] },
        };
    }
    if (genericHealResult?.healSkipped) {
        // bug-heal-spells-never-heal-board-monsters: the fix#126 last-resort loud-skip
        // keeps its zero-write mechanics but gains an in-game face (W13=A refuse-must-
        // log law, the animalFriendshipHandler dead_target post-payment idiom — the
        // slot was already spent upstream, so the copy says so instead of the
        // pre-spend refusalLog 'Nothing spent.' wording). A paid-but-dead cast can
        // never be silent again.
        const skippedName = genericHealResult.targetName;
        await addEntry(campaignName, {
            type: 'automation',
            automationType: `${featureSlug(spell.name)}_refused`,
            reason: 'unresolved_target_max_hp',
            characterName: playerStats.name,
            abilityName: spell.name,
            spellName: spell.name,
            targetName: skippedName,
            description: `${spell.name} refused: could not resolve ${skippedName}'s Hit Points maximum (no runtime row, roster snapshot, or combatSummary row) — spell slot expended. No healing.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[spellCast] Error:", e); });
        return {
            automationPopup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: spell.name,
                    description: `${spell.name} could not heal ${skippedName} — the target's Hit Points maximum is unresolvable. The spell slot was expended; no healing applied.`,
                },
            },
        };
    }
    return genericHealResult;
}

// Hex: apply effects and log the cast. CLA-107: the chosen ability is threaded
// by the chooser lane (gateHex → runHex); no silent STR default — a missing
// choice console.errors and applies nothing (applyHexEffects guards).
async function castHex(spell, metaCtx, playerStats, campaignName, getTargetInfo) {
    const ability = metaCtx?.hexAbility || null;
    const hexTarget = metaCtx?.targetName || (await getTargetInfo())?.name;
    if (!ability) {
        console.error('[spellCast] castHex: hexAbility is missing from metaCtx — chooser selection was dropped; applying zero hex effects');
    }
    applyHexEffects(spell, playerStats, campaignName, hexTarget, ability);
    const hasEldritchHex = playerStats.automation?.passives?.some(p => p.name === 'Eldritch Hex' && p.type === 'conditional_disadvantage');
    const effects = hasEldritchHex ? 'ability check disadvantage + saving throw disadvantage' : 'ability check disadvantage';
    addEntry(campaignName, { type: 'spell', characterName: playerStats.name, targetName: hexTarget, spellName: 'Hex', spellLevel: 1, castingTime: '1 bonus action', hexAbility: ability, effectsApplied: effects, timestamp: Date.now() }).catch((e) => { console.error("[index:log-error]", e); });
}

// --- Post-cast triggers — returns the Wild Magic Surge popup (if any).
// healRidersRun: 'pair' when runGenericHealPath already fired self+ally riders
// (:472/:475), 'self' when an automation-routed mass-heal producer owns the self
// rider (massHealUtils.js:218-223, massCureWoundsService.js:122) — fix#121(b).
async function runPostCastTriggers({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo, healRidersRun }) {
    triggerPostCastRiderSaves(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Post-cast rider save failed:', e);
    });

    const hexTarget = metaCtx?.targetName || (await getTargetInfo())?.name;
    // CLA-389: Hex/Hunter's Mark are resolved by runMarkedTargetSpell (castHex owns
    // the hex write + cast log) before this block can run — castHex is the SOLE
    // applyHexEffects dispatcher, so this lane never double-writes targetEffects.

    // fix#121(b): the heal-rider pair used to fire a second time here for every
    // generic heal (runGenericHealPath :472/:475 + this block) — single-owner split
    // now: producers flag healRidersRun, this shared block defers exactly the legs
    // they already fired. All other riders stay ungated and fire once per cast.
    if (healRidersRun !== 'pair' && healRidersRun !== 'self') {
        const triggerTargetCtx = { ...(metaCtx || {}), targetNames: metaCtx?.targetNames || (hexTarget ? [hexTarget] : undefined) };
        triggerPostCastSelfHeals(spell, triggerTargetCtx, playerStats, campaignName, mapName).catch(e => {
            console.error('[spellCast] Post-cast self-heal failed:', e);
        });
    }
    if (healRidersRun !== 'pair') {
        triggerPostCastAllyHeals(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
            console.error('[spellCast] Post-cast ally-heal failed:', e);
        });
    }
    triggerSmiteOfProtection(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Smite of Protection trigger failed:', e);
    });
    triggerInspiringSmite(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Inspiring Smite trigger failed:', e);
    });
    // PP18 owner ruling: the Share Spells success popup return renders through
    // the hub's awaited-trigger idiom (the wmsResult twin below) — assigned
    // before the surge, which keeps precedence by last-assignment-wins.
    // Refusal faces return null and stay silent (C-face STOP: passive-rider
    // lane, sibling fleet norm — no refusal row here).
    const shareResult = await triggerPrimalCompanionSpellShare(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Primal companion spell share failed:', e);
    });
    triggerSpellThief(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Spell Thief failed:', e);
    });
    let triggerResult = null;
    if (shareResult) triggerResult = shareResult;
    const wmsResult = await triggerWildMagicSurge(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Wild Magic Surge trigger failed:', e);
    });
    if (wmsResult) triggerResult = wmsResult;
    triggerBewitchingMagic(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Bewitching Magic trigger failed:', e);
    });

    triggerExpertDivination(spell, metaCtx, playerStats, campaignName, mapName).catch(e => {
        console.error('[spellCast] Expert Divination trigger failed:', e);
    });

    triggerArcaneWard(spell, metaCtx, playerStats, campaignName).catch(e => {
        console.error('[spellCast] Arcane Ward trigger failed:', e);
    });

    endSanctuaryOnCast(playerStats, characters, campaignName);

    return triggerResult;
}

// Sanctuary: casting any spell ends Sanctuary on the caster.
function endSanctuaryOnCast(playerStats, characters, campaignName) {
    const sanctuaryEffects = (function () {
        return (getRuntimeValue('campaign', 'targetEffects') || []).filter(
            te => te.effect === 'sanctuary' && te.target === playerStats.name
        );
    })();
    if (sanctuaryEffects.length === 0) return;
    for (const se of sanctuaryEffects) {
        const casterName = se.source;
        const caster = characters?.find(c => c.name === casterName);
        if (caster) {
            endSanctuary(casterName, playerStats.name, campaignName,
                `${playerStats.name} cast a spell, ending Sanctuary.`);
        }
    }
}

// CLA-389: whether a lane return carries its own visible payload (picker modal,
// automation popup, or heal popup) — those keep precedence over the surge popup.
function hasVisibleCastPayload(value) {
    if (!value) return false;
    if (value.automationPopup) return true;
    if (value.type === 'modal' || value.type === 'popup' || value.modalName) return true;
    if (value.targetName != null) return true;
    return false;
}

// CLA-389: early-return lanes (no-damage handled, auto-miss, save-path modal)
// paid the spell slot but never reached runPostCastTriggers — Wild Magic Surge
// and the other post-cast gates were structurally unreachable on those casts.
// Run the post-cast block post-payment on every such lane; the lane keeps its
// own visible picker/popup when it has one (the surge outcome is still logged
// and stamped by the handlers), otherwise the surge popup/modal wins.
async function runPostCastTriggersMerged(ctx, laneValue) {
    const triggerResult = await runPostCastTriggers(ctx);
    if (triggerResult && !hasVisibleCastPayload(laneValue)) return triggerResult;
    return laneValue;
}

// Auto-miss (out of range) — roll a zero-damage result ONLY; the save path
// NEVER runs. BOOK-TRUE (adjudication 2026-12-27 #23): an out-of-range spell
// has NO effect — no save prompt, no damage. Both editions: the spell's range
// bounds its effect (2024 Basic Rules "Range": "A spell's range indicates how
// far from the spellcaster the spell's effect can originate"; 2024 "Invalid
// Targets": "nothing happens to that target... the invalid target appears to
// have succeeded on its saving throw, even though it didn't attempt one";
// 2014: the spell text itself targets "a creature you can see within range").
// The retired `spell.dc || fullSpell.dc` handleSavePath dispatch (the old
// "optionally run the save path" comment) adjudicated a full CON/DEX save +
// damage at 200 ft — e.g. Blight — contradicting RAW. The zero roll still
// fires (it surfaces the out-of-range/miss; saveDc/saveType ride the context
// for the 2024 Potent Cantrip miss-half popup only). Slot consumption is
// UNCHANGED (out of scope — the cast still pays; post-cast triggers still run).
async function runAutoMissPath({ spell, fullSpell, metaCtx, playerStats,
    getTargetInfo, spellSaveDc, rollDamage, formula, rangeResult }) {
    const context = {
        targetName: (await getTargetInfo())?.name,
        attackerName: playerStats.name,
        ...metaCtx,
        isAutoMiss: true,
        rangeReason: rangeResult.rangeReason,
        saveDc: spellSaveDc,
        saveType: spell.dc?.dc_type || fullSpell.dc?.dc_type,
        dcSuccess: spell.dc?.dc_success ?? fullSpell.dc?.dc_success,
        metamagicHeighten: metaCtx?.metamagicHeighten,
        isCantrip: spell.baseLevel === 0 || spell.level === 0,
    };
    rollDamage({ name: spell.name, formula: formula || '0', total: 0, rolls: [], modifier: 0, context: context });
    return null;
}

// Hunter's Mark / Hex handled entirely by their own paths; returns true when consumed.
async function runMarkedTargetSpell(spell, metaCtx, playerStats, campaignName, getTargetInfo) {
    if (spell.name === "Hunter's Mark") return true;
    if (spell.name === 'Hex') {
        await castHex(spell, metaCtx, playerStats, campaignName, getTargetInfo);
        return true;
    }
    return false;
}

// SP-026: RAW — casting a spell on an enemy other than the duel target ends Compelled
// Duel. Generic harmful spells (a damage formula resolves against the armed target) ride
// this single hook on the damage lane; duel-te lookup + duel-target no-op live inside
// checkCompelledDuelAttackExpiry (compelledDuelHandler.js:172), mirroring the
// dominate-monster/person/ray call sites (triggerSpells.js:292/305/318).
async function expireCompelledDuelOnHarmfulCast(formula, getTargetInfo, playerStats, campaignName) {
    if (!formula) return;
    const harmfulTargetName = getTargetInfo ? (await getTargetInfo())?.name || null : null;
    checkCompelledDuelAttackExpiry(playerStats.name, harmfulTargetName, campaignName);
}

// PP169/#398 Wave 19 (a) — cast-event source: the campaign-level
// lastSpellCast record, stamped for EVERY cast that reaches this seam
// (a blocked cast already returned at the block/silence checks above;
// logGenericSpellCast is the canonical "the cast happened" log). Consumer:
// the creature_within_5ft_casts_spell trigger gate
// (reactionDamageHandler.js gateNearbySpellCast) — utility casts (Bless:
// no damage/save/roll) stamp NO lastAttack record, so the lastAttack-based
// gate was blind to them ("No recent spell cast found" on a trigger that
// DID fire — the filed PP169/#398 blind spot). The round for the gate's
// round-seam staleness guard comes from the cached board
// (getCombatSummary — sync, no per-cast fetch; the cache lags server truth,
// so a same-combat cast never over-reports its round into a false stale);
// a cold cache degrades to round 1 (the documented round-1 aliasing
// residual — the lastAttack gates always shared it). Key registered in
// CAMPAIGN_KEYS (campaignKeys.js) so the cast echo adopts campaign-level
// on every mounted tab (the casting PC's tab is not the holder's). The
// literal is mirrored in reactionDamageHandler.js — this module imports
// the automation barrel (:3), which dispatches to that handler, so a
// back-import would be circular (monsterSpellReflection.js
// MONSTER_REACTION_USES_KEY mirrored-literal precedent).
// Helper hoisted to hold executeSpellCast's complexity ceiling (§45 — the
// monsterUtilitySpellCast.js idiom).
function stampSpellCastEvent(spell, playerStats, campaignName) {
    setRuntimeValue('campaign', 'lastSpellCast', {
        casterName: playerStats.name,
        spellName: spell.name,
        round: getCombatSummary(campaignName)?.round ?? 1,
        timestamp: Date.now(),
    }, campaignName);
}

// Pre-cast blocking checks, in original evaluation order. Returns the first
// blocking result, or null when the cast proceeds.
async function runCastBlockChecks(spell, playerStats, campaignName, getTargetInfo) {
    const buffBlock = await checkBlockedBySpellcastingBuff(spell, playerStats, campaignName);
    if (buffBlock) return buffBlock;

    // W19=A (owner ruling 2026-11-30): a trapped creature's teleport/planar cast
    // is gated BEFORE the blanket barrier check — the book replaces the barrier
    // refusal for teleport-attempts with the forced CHA save (parked until
    // adjudicated, no timers). A won save removes the caster's cage te, so the
    // barrier check below passes naturally; an ethereal cast or a lost save
    // returns the block face here. Slot already paid upstream (pay-early law).
    const forcecageGate = await gateForcecageTeleportAttempt(spell, playerStats, campaignName);
    if (forcecageGate) return forcecageGate;

    const globeTargetName = getTargetInfo ? (await getTargetInfo())?.name || null : null;

    const blockers = [
        () => checkGlobeOfInvulnerability(spell, globeTargetName, playerStats, campaignName),
        () => checkForcecageBlocked(spell, globeTargetName, playerStats, campaignName),
        () => checkAntimagicField(spell, playerStats, globeTargetName, campaignName),
    ];
    for (const check of blockers) {
        const block = await check();
        if (block) return block;
    }
    return null;
}

export async function executeSpellCast(spell, metaCtx, { rollAttack, rollDamage, playerStats, getTargetInfo, attackerPos, targetPos, featEffects, campaignName, mapName, characters }) {
    // --- Block checks ---
    const block = await runCastBlockChecks(spell, playerStats, campaignName, getTargetInfo);
    if (block) return block;

    // --- Spell resolution (inline) ---
    // fix#126 (#1495) + S287: the cast-seam ambush resolution + the CLA-219
    // fold + the S287 additive signal stamp — hoisted as ONE unit
    // (applyCastSeamAmbush, §45 ceiling idiom; the degrade ships the
    // zero-bonus shape). The folded metaCtx is a FRESH object (caller purity);
    // hasInvisible keeps feeding the downstream opts (savePath, noDamagePath,
    // statusEffects fallback) exactly as before.
    const castSeamAmbush = await applyCastSeamAmbush(metaCtx, getTargetInfo, playerStats, campaignName);
    metaCtx = castSeamAmbush.metaCtx;
    const hasInvisible = castSeamAmbush.hasInvisible;

    const silenceBlock = await checkSilenceBlock(spell, playerStats, campaignName);
    if (silenceBlock) return silenceBlock;

    const psychicSpellsConfig = getPsychicSpellsConfig(playerStats);
    applyPsychicComponentReduction(spell, psychicSpellsConfig);
    applyHostileCastSideEffects(spell, playerStats, campaignName);

    const fullSpell = await lookupFullSpell(spell, playerStats);

    // Spell stats
    const innateSorceryActive = isInnateSorceryActive(playerStats.name, campaignName);
    const { formula, damageType, effectiveDamageType } = resolveCastDamage(spell, psychicSpellsConfig, playerStats);

    const cantripSpellAbility = spell.spellCastingAbility || playerStats.spellAbilities?.spellCastingAbility;
    const { spellToHit, spellSaveDc, spellCastingMod } = computeSpellStats(playerStats, cantripSpellAbility);

    await logGenericSpellCast({ spell, fullSpell, metaCtx, playerStats, campaignName, getTargetInfo, spellSaveDc, damageType, formula });

    // PP169/#398 Wave 19 (a) — the cast-event source stamp (helper above).
    stampSpellCastEvent(spell, playerStats, campaignName);

    // --- Power Word Heal/Kill, modal spells, generic automation (early returns) ---
    const earlyResult = await runTriggerChain([
        async () => passThrough(await handlePowerWordHeal({ spell, metaCtx, getTargetInfo, playerStats, campaignName, applyPowerWordHealToTarget })),
        async () => passThrough(await handlePowerWordKill({ spell, metaCtx, getTargetInfo, playerStats, campaignName, applyPowerWordKillToTarget })),
        // #34(ii) roster transport (the #1002 shape, the handleSleep idiom below):
        // the App roster rides into the modal payload so MassSuggestionModal's
        // inline charm-immunity gate can consult the PLAYER face (not just the
        // bestiary). Undefined when the cast flow supplies no roster.
        () => passThrough(handleMassSuggestion(spell, spellSaveDc, playerStats, campaignName, characters)),
        () => passThrough(handleCalmEmotions(fullSpell, spellSaveDc, playerStats, campaignName, metaCtx)),
        // #35: the roster rides the SAME transport into HypnoticPatternModal's
        // inline condition-immunity gate (ruling 5.7 — see the modalSpells.js
        // payload comment; the handler lane's gate is the mirror).
        () => passThrough(handleHypnoticPatternEarly({ fullSpell, spellSaveDc, playerStats, campaignName, metaCtx, innateSorceryActive, characters })),
        // fix#121(d) (#1458): handleConfusionEarly returns { handled: true, result: <Promise> }
        // (modalSpells.js:151-157) — the retired sync thunk read r.result?.result, i.e. `.result`
        // off a Promise: undefined EVERY time, with the IIFE detached, untracked, never awaited
        // (fix#116 await family). The chain outcome is now awaited; a rejection fails LOUDLY
        // (fix#9 family) so the confusion effect either lands or console.errors before the cast
        // is consumed. Swallow semantics preserved: consumed lane resolves undefined.
        async () => {
            const r = handleConfusionEarly({ fullSpell, spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName, characters, triggerConfusion: (s, m, p, c, mp) => triggerConfusion(s, m, p, c, mp) });
            if (!r.handled) return null;
            if (r.result && typeof r.result.then === 'function') {
                await r.result.catch(e => {
                    console.error('[spellCast] Confusion early trigger failed:', e);
                });
            }
            return { value: undefined };
        },
        () => passThrough(handleShapechange({ fullSpell, metaCtx, playerStats, campaignName, mapName, characters })),
        () => passThrough(handleSleep({ fullSpell, spellSaveDc, playerStats, campaignName, metaCtx, characters })),
        // S291 (owner ruling 2026-12-23 — "all book written rules to be honestly
        // implemented"; Class C family-extension of S247's #1337): the 5e Color
        // Spray HP-pool face — the no-dc 5e row routes to ColorSprayModal (the
        // book-true 6d10 ascending-HP-pool model, mirror of 5e Sleep's no-dc
        // branch above); the 2024 row carries dc CON so handleColorSpray DECLINES
        // here (!fullSpell.dc) and keeps its landed save-path lane. Sits beside
        // the handleSleep leg, before the generic save/no-save paths.
        () => passThrough(handleColorSpray({ fullSpell, playerStats, campaignName })),
        // fix#121(b) integrity (#1455): mass heals routed through automation land inside
        // massHealUtils.confirmFn, which fires the post-cast SELF-heal rider itself
        // (CLA-038, massHealUtils.js:218-223). The chain outcome flags 'self' so the
        // merged post-cast block at :712 rolls the surge and every other rider exactly
        // once without refiring the self rider. Mass Cure Wounds' 5e :329 forwarder
        // (massCureWoundsService.js:122) carries the same self-heal ownership stamp.
        async () => {
            const r = await handleGenericAutomation({ spell, executeHandler, playerStats, campaignName, mapName, characters, metaCtx });
            if (!r.handled) return null;
            const automationType = (spell.automation?.type || '').toLowerCase();
            const ownsSelfHeal = MASS_HEAL_CONFIRM_AUTOMATION_TYPES.has(automationType);
            return { value: r.result || undefined, healRidersRun: ownsSelfHeal ? 'self' : undefined };
        },
        // LANE GZ (GX4=C 2026-11-30): the three formula-bearing zones/buffs —
        // their disk damage/dc/attack_type bytes are ZONE/TURN triggers, not
        // cast bursts, so these early-chain legs must consume the cast
        // BEFORE the generic save/attack paths (which today roll a bogus
        // instant burst against the armed target: Guardian of Faith → save
        // path 20 Radiant, Faithful Hound → no-save 4d8 attack, Armor of
        // Agathys → no-save 5 Cold attack).
        async () => passThrough(await handleArmorOfAgathys(spell, playerStats, campaignName, mapName, characters)),
        async () => passThrough(await handleGuardianOfFaith(spell, playerStats, campaignName, mapName, characters)),
        async () => passThrough(await handleFaithfulHound(spell, playerStats, campaignName, mapName, characters)),
        // THEME 3 (owner ruling 2026-12-21 — Symbol build): the 2024 row's
        // dc+damage bytes are the GLYPH's trigger payload, never a cast burst
        // — the early leg consumes the cast before the generic save path
        // (which would roll the bogus 10d10-Necrotic AOE save at inscription)
        // and routes to the arm-glyph chooser lane.
        async () => passThrough(await handleSymbol(spell, playerStats, campaignName, mapName, characters)),
        // LANE GZ family extension (owner ruling 2026-12-21 — ORCHESTRATOR
        // ADJUDICATION LEDGER #4, DECIDED (a)): the cast-time-burst fence —
        // every census row whose damage bytes are a ZONE/AURA/WARD/RIDER
        // trigger payload (never a cast burst; BOOK: zone/aura spells deal
        // no cast-time burst) is consumed here, BEFORE the generic save/
        // no-save paths can fabricate an attack roll. Zone rows with no
        // engine subsystem end at ZERO in-app cast-time damage
        // (GM-adjudicated — the #946 documented honest state); the
        // noSavePath seam guard (F4, same ruling) is the class backstop for
        // any row still reaching it. Magic Missile / Power Word Kill are
        // deliberately ABSENT — their own consumers run upstream.
        // fixpass #1011: the caster's PlayerStats rides along as the edition
        // discriminator for the EDITION-QUALIFIED roster in ./triggerSpellsGz.js
        // (the unqualified Set stays edition-agnostic) — the hub's fence point
        // is where the cast's edition is honestly knowable: playerStats.rules,
        // the same field lookupFullSpell (:224) reads for the data path.
        () => passThrough(handleCastBurstFence(spell, playerStats)),
    ]);
    if (earlyResult) {
        // fix#121(a) (#1455): the retired bare `return earlyResult.value` meant every early-handled
        // cast paid its slot while the post-cast rider block + Wild Magic chain (fix#114 live
        // producer at :538) stayed STRUCTURALLY UNREACHABLE. Mirrors the verified CLA-389 merge
        // lanes (:720/:727/:751/:759): run the post-cast block exactly once post-payment; the
        // lane keeps its own visible picker/popup via hasVisibleCastPayload precedence.
        return await runPostCastTriggersMerged({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo, healRidersRun: earlyResult.healRidersRun }, earlyResult.value);
    }

    // --- NO DAMAGE PATH ---
    if (!formula) {
        const noDamage = await runNoDamagePath(spell, { fullSpell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo, spellSaveDc, innateSorceryActive, hasInvisible, spellCastingMod, rollDamage });
        if (noDamage.handled) {
            // CLA-389: handled no-damage lanes (e.g. Expeditious Retreat) paid the
            // slot but previously swallowed the post-cast triggers entirely.
            return await runPostCastTriggersMerged({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo, healRidersRun: noDamage.healRidersRun }, noDamage.value);
        }
    }

    // --- Hunter's Mark / Hex ---
    if (await runMarkedTargetSpell(spell, metaCtx, playerStats, campaignName, getTargetInfo)) {
        // CLA-389: marked-target spells pay their slot too — run post-cast triggers.
        return await runPostCastTriggersMerged({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo }, undefined);
    }

    // --- Damage path ---
    await expireCompelledDuelOnHarmfulCast(formula, getTargetInfo, playerStats, campaignName);

    const rangeResult = computeRange(spell, metaCtx, attackerPos, targetPos, featEffects);
    const { empEvocFormula } = computeEmpoweredEvocation(playerStats, spell, formula);
    let finalFormula = computeBlessedStrikes(spell, empEvocFormula, playerStats, campaignName, getRuntimeValue);
    finalFormula = computeRadiantSoul(spell, playerStats, campaignName, getRuntimeValue, finalFormula);
    // CLA-134: stamp the Feats of Chaos armed state at CAST time (before the
    // attack roll consumes it at the computeD20Roll seam) so the post-cast
    // surge/re-arm clause still sees an armed cast. metaCtx threading only —
    // no new persistence.
    metaCtx = { ...metaCtx, finalFormula, featsOfChaosArmedAtCast: getRuntimeValue(playerStats.name, 'featsOfChaosActive', campaignName) === true };
    const { overchannelFormula, overchannelActive, overchannelUseCount } = computeOverchannel({ spell, metaCtx, playerStats, campaignName, getRuntimeValue, empEvocFormula, baseFormula: finalFormula });

    const savePathOpts = { spell, fullSpell, metaCtx, playerStats, campaignName, mapName, characters,
        getTargetInfo, getRuntimeValue, innateSorceryActive, effectiveDamageType, spellSaveDc,
        overchannelFormula, overchannelActive, overchannelUseCount, rollAttack, rollDamage, formula, hasInvisible };

    if (rangeResult.isAutoMiss) {
        // CLA-389: an out-of-range cast still pays the slot — run post-cast triggers.
        const autoMissResult = await runAutoMissPath({ ...savePathOpts, rangeResult });
        return await runPostCastTriggersMerged({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo }, autoMissResult);
    }

    if (spell.dc || fullSpell.dc) {
        const savePathResult = await handleSavePath(savePathOpts);
        if (savePathResult) {
            // CLA-389: the save-path early return previously skipped the post-cast
            // trigger block — the slot was paid and no gate ever rolled.
            return await runPostCastTriggersMerged({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo }, savePathResult);
        }
    } else {
        // CLA-200: no-save spells (e.g. Divine Smite — no `dc` in spells.json) must fall
        // through to the post-cast trigger block below instead of early-returning.
        // handleNoSavePath only ever resolves null/undefined, and the dc/no-dc
        // branches are mutually exclusive, so the gated post-cast triggers
        // (Inspiring Smite, Wild Magic Surge, Sanctuary break, etc.) run exactly once.
        await handleNoSavePath({ spell: spell, metaCtx: metaCtx, playerStats: playerStats, campaignName: campaignName, mapName: mapName, characters: characters, getTargetInfo: getTargetInfo, rollAttack: rollAttack, spellToHit: spellToHit, damageType: effectiveDamageType, spellCastingMod: spellCastingMod });
    }

    // --- Post-cast triggers ---
    return await runPostCastTriggers({ spell, metaCtx, playerStats, campaignName, mapName, characters, getTargetInfo });
}

// fix#300 (#1462): barrel keep-with-cite — refundSpellBreakerSlot has ZERO production
// importers of THIS re-export; the refund path itself is live via the internal dispel
// chain (index.js:307 → helpers.js:219→:186/:188→:135, disk producer
// 2024/classes.json:13366 Spell Breaker — full QED in helpers.js:113 comment).
// Surface pinned by spellCastService.test.js:233 'barrel surface + zero boundary';
// kept per run2#1462 liveness-proof precedent. resolveMagicalAmbushInvisible twin
// (above — S287: the boolean face of resolveMagicalAmbushContext) stays pure-throw
// for its exported contract — hub self-catches via resolveMagicalAmbushContextOrDegrade (fix#126).
export { refundSpellBreakerSlot, resolveMagicalAmbushInvisible };
