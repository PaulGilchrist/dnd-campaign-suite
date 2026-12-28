import React from 'react'
import { cloneDeep } from 'lodash';
import { getRuntimeValue, setRuntimeValue, useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import rulesFactory from '../../services/rules/rulesFactory.js'
import { computeToggledBuffs } from '../../services/automation/common/buffToggle.js'
import { applyShieldOfFaith } from '../../services/automation/handlers/shieldOfFaithHandler.js'
import useSharedPopup from '../../hooks/combat/useSharedPopup.js'

import CharAbilities from './CharAbilities.jsx'
import CharActions from './CharActions.jsx'
import CharInventory from './CharInventory.jsx'
import CharReactions from './CharReactions.jsx'
import CharSpecialActions from './CharSpecialActions.jsx'
import CharCharacterAdvancement from './CharCharacterAdvancement.jsx'
import CharSpells from './char-spells/CharSpells.jsx'
import CharSummary from './char-summary/CharSummary.jsx'
import { computeAuraComboEffects } from '../../services/combat/auras/auraComboEffects.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { computeCharConditionEffects } from './CharSheet.conditionEffects';
import { handleReroll, handleStrokeOfLuck, handleBardicInspiration, handleBiDefenseCombatSummary, handleBardicInspirationOffense, handleEmpoweredSpell, handlePuncture, handleSavageAttacker, handleSavageAttackerChoice, handleTacticalMind, handleDarkOnesLuck, handleSuperiorityManeuver, handlePsiBolsteredKnack } from './CharSheet.handlers';
import { ShieldOfFaithTargetSelectionModal, renderPopup } from './CharSheet.modals.jsx';
import { activateWildShape } from '../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js'
import { confirmPolymorphTransform } from '../../services/automation/handlers/spells/polymorphService.js'
import { confirmShapechangeTransform } from '../../services/automation/handlers/spells/shapechangeService.js'
import { applyAnimalShapes } from '../../services/automation/handlers/spells/animalShapesService.js'
import { confirmTruePolymorphTransform, applyObjectTransform } from '../../services/automation/handlers/spells/truePolymorphService.js'
import './CharSheet.css'
import './CharSheet.shieldOfFaith.css'
import DenialExplainer from '../GMCopilot/DenialExplainer.jsx'

function findPassive(stats, predicate) {
    return (stats.automation?.passives || []).find(predicate);
}

function baseRaceSpeed(stats) {
    return stats.race?.subrace?.speed || stats.race?.speed || 30;
}

function fallbackSpeed(stats) {
    return stats.speed || baseRaceSpeed(stats);
}

function applyCotlLandType(processingSummary, cotlLandTypeRuntime) {
    if (!cotlLandTypeRuntime || !processingSummary.class) return;
    if (processingSummary.class.subclass) {
        processingSummary.class.subclass.type = cotlLandTypeRuntime;
    } else if (processingSummary.class.major) {
        processingSummary.class.major.type = cotlLandTypeRuntime;
    }
}

// Load prepared spells from runtime state (2024: only wizards track prepared vs known)
function applyPreparedSpells(stats, playerSummary) {
    if (playerSummary.rules !== '2024' || playerSummary.class?.name === 'Wizard') {
        const preparedSpells = getRuntimeValue(playerSummary.name, 'preparedSpells');
        const preparedSpellsArray = Array.isArray(preparedSpells) ? preparedSpells : [];

        if (preparedSpellsArray.length && stats.spellAbilities?.spells?.length) {
            try {
                const mutableSpells = stats.spellAbilities.spells.map(spell => cloneDeep(spell));
                mutableSpells.forEach(spell => {
                    if (preparedSpellsArray.includes(spell.name)) {
                        if (spell.prepared === '') {
                            spell.prepared = 'Prepared';
                        }
                    } else {
                        if (spell.prepared === 'Prepared') {
                            spell.prepared = '';
                        }
                    }
                });
                stats.spellAbilities = { ...stats.spellAbilities, spells: mutableSpells };
            } catch (e) {
                console.error('Error applying preparedSpells:', e, { preparedSpells, spellsLength: stats.spellAbilities?.spells?.length });
            }
        }
    }
}

// Apply Aspect of the Wilds passive effects
function applyAspectOfTheWilds(stats, aspectOption) {
    if (!aspectOption || stats.rules !== '2024') return;
    if (aspectOption === 'Owl') {
        const existingDv = stats.senses?.find(s => s.name === 'Darkvision');
        if (existingDv) {
            const rangeMatch = existingDv.value.match(/(\d+)/);
            if (rangeMatch) {
                existingDv.value = `${parseInt(rangeMatch[1], 10) + 60} ft.`;
            }
        } else {
            if (!stats.senses) stats.senses = [];
            stats.senses.push({ name: 'Darkvision', value: '60 ft.' });
        }
    } else if (aspectOption === 'Panther') {
        stats.climbSpeed = baseRaceSpeed(stats);
    } else if (aspectOption === 'Salmon') {
        stats.swimSpeed = baseRaceSpeed(stats);
    }
}

// Apply Roving (Ranger level 6): climb speed and swim speed equal to walking speed
// Roving increases speed by 10 and sets climb/swim speeds when not wearing heavy armor
function applyRovingSpeeds(stats) {
    const equippedItems = stats.inventory?.equipped || [];
    const allEquipmentList = stats.equipment || [];
    let isWearingHeavyArmor = false;
    for (const itemName of equippedItems) {
        const parsedName = itemName.includes('(') ? itemName.substring(0, itemName.indexOf('(')).trim() : itemName;
        const item = allEquipmentList.find(eq => eq.name === parsedName || eq.name === itemName);
        if (item && item.armor_category === 'Heavy') {
            isWearingHeavyArmor = true;
            break;
        }
    }
    if (isWearingHeavyArmor) return;
    // CLA-300: climb/swim equal your SPEED — stats.speed already carries the
    // Roving +10 (and any other speed passives) folded by the rules layer
    // (rules.js applySpeedIncreasePassives), so re-adding 10 double-counted it.
    if (!stats.climbSpeed) {
        stats.climbSpeed = fallbackSpeed(stats);
    }
    if (!stats.swimSpeed) {
        stats.swimSpeed = fallbackSpeed(stats);
    }
}

// Inject synthetic "Use Bardic Inspiration" feature if this character has an active BI die
function injectBardicInspirationFeatures(stats, playerSummary, campaignName) {
    const biDie = getRuntimeValue(playerSummary.name, 'bardicInspirationDie', campaignName);
    if (!biDie) return;
    if (!stats.specialActions) stats.specialActions = [];
    const grantedBy = getRuntimeValue(playerSummary.name, 'bardicInspirationGrantedBy', campaignName) || 'unknown';

    if (!stats.specialActions.some(f => f.name === 'Use Bardic Inspiration')) {
        stats.specialActions.unshift({
            name: 'Use Bardic Inspiration',
            description: `Roll your Bardic Inspiration die (1d${biDie}) and add the result to an ability check. Die granted by ${grantedBy}.`,
            automation: {
                type: 'bardic_inspiration_use',
            },
        });
    }

    // Combat Inspiration (College of Valor) options:
    // Defense — reaction to add BI die to AC when hit
    // Offense — add BI die to damage after hitting
    const combatOptRaw = getRuntimeValue(playerSummary.name, 'bardicInspirationCombatOptions', campaignName);
    let combatOpts = [];
    try { combatOpts = JSON.parse(combatOptRaw) || []; } catch (_e) { /* combatOpts is not valid JSON, ignore */ }

    if (!stats.reactions) stats.reactions = [];

    if (combatOpts.includes('defense_add_to_ac') &&
        !stats.reactions.some(f => f.name === 'Combat Inspiration - Defense')) {
        stats.reactions.unshift({
            name: 'Combat Inspiration - Defense',
            description: `Use your Reaction when hit by an attack roll to roll your Bardic Inspiration die (1d${biDie}) and add the number rolled to your AC. Die granted by ${grantedBy}.`,
            automation: {
                type: 'bardic_inspiration_defense',
            },
        });
    }

    if (combatOpts.includes('offense_add_to_damage') &&
        !stats.reactions.some(f => f.name === 'Combat Inspiration - Offense')) {
        stats.reactions.unshift({
            name: 'Combat Inspiration - Offense',
            description: `Use your Reaction after hitting a target with an attack roll to roll your Bardic Inspiration die (1d${biDie}) and add the number rolled to the attack's damage. Die granted by ${grantedBy}.`,
            automation: {
                type: 'bardic_inspiration_offense',
            },
        });
    }
}

// Movement-affecting passives: Aquatic Affinity, Second-Storywork, Athlete, Roving
async function applyMovementPassives(stats, playerName, campaignName) {
    // Apply Aquatic Affinity passive (Circle of the Sea level 6 swim speed + emanation range)
    const aquaticAffinityPassive = findPassive(stats, p => p.effect === 'aquatic_affinity');
    if (aquaticAffinityPassive) {
        if (!stats.swimSpeed) {
            stats.swimSpeed = baseRaceSpeed(stats);
        }
        await setRuntimeValue(playerName, 'aquaticAffinityEmanationRange', 10, campaignName);
    }

    // Apply Second-Storywork passive (Rogue level 3: climb speed = walk speed, jump uses DEX)
    const secondStoryworkPassive = findPassive(stats, p => p.effect === 'second_storywork');
    if (secondStoryworkPassive) {
        const speed = baseRaceSpeed(stats);
        if (!stats.climbSpeed) {
            stats.climbSpeed = speed;
        }
    }

    // Apply Athlete feat: climb speed equal to speed
    const athleteClimbPassive = findPassive(stats, p => p.effect === 'climb_speed');
    if (athleteClimbPassive && !stats.climbSpeed) {
        stats.climbSpeed = fallbackSpeed(stats);
    }

    // Apply Roving (Ranger level 6): climb speed and swim speed equal to walking speed
    if (findPassive(stats, p => p.name === 'Roving')) {
        applyRovingSpeeds(stats);
    }

    // Expose Athlete Hop Up flag: stand from prone with only 5 ft of movement
    if (findPassive(stats, p => p.effect === 'stand_from_prone')) {
        stats.athleteStandFromProne = true;
    }

    // Expose Athlete Jumping flag: running jump requires only 5 ft of movement
    if (findPassive(stats, p => p.effect === 'reduced_running_jump_requirement')) {
        stats.athleteReducedJumpRequirement = true;
    }
}

// B4-6d (PP169/#398 Wave 19 — B4-6c's follow-on #1): the ANIMAL SHAPES CAST
// face — the last PC-side gap of the Wave-19 cast-event class (#789 → B4-6 →
// B4-6b → B4-6c → this). The gate-confirm lane (useComplexSpellHandlers
// handleAnimalShapesTargetConfirm) is a picker-OPENER only — it pays the slot
// and opens the beast chooser, and a Cancel after it must leave NO record —
// and the CAST face lives here: handleAnimalShapesBeastConfirm →
// applyAnimalShapes, a path that never reaches executeSpellCast's central
// lastSpellCast stamp (#789), so the creature_within_5ft_casts_spell trigger
// gate (reactionDamageHandler.js gateNearbySpellCast — the Mage Slayer face)
// stayed blind to an Animal Shapes cast. PROCEEDING-FACE-ONLY stamp mirroring
// the B4-6b/c lane-local copies (the blessHandler.js circular-import
// precedent: the key literal is mirrored locally; it is registered in
// CAMPAIGN_KEYS (campaignKeys.js) so the SSE echo adopts campaign-level on
// every mounted tab). Round from the SYNC cached board (getCombatSummary — no
// per-cast fetch; a cold cache degrades to round 1, the documented round-1
// aliasing residual). The {ok:false} faces (B3-3's no_targets / aggregate
// refuse) stamp NOTHING — a refused cast is not a cast.
const LAST_SPELL_CAST_KEY = 'lastSpellCast';

function stampAnimalShapesSpellCast(playerStats, campaignName) {
    setRuntimeValue('campaign', LAST_SPELL_CAST_KEY, {
        casterName: playerStats.name,
        spellName: 'Animal Shapes',
        round: getCombatSummary(campaignName)?.round ?? 1,
        timestamp: Date.now(),
    }, campaignName);
}

function CharSheet({ allAbilityScores, allClasses, allClasses2024, allEquipment, allMagicItems, allRaces, allSpells, allSpells2024, playerSummary, allRaces2024, allMagicItems2024, onDeleteCharacter, onEditCharacter, onUploadClick, onSaveClick, onViewInitiative, campaignName, activeMapName, characters }) {
    const [playerStats, setPlayerStats] = React.useState(null);
    // bug-charsheet-stale-body-minimal-payload: when the rules engine rejects
    // this character's file (e.g. an API-created file missing class/inventory
    // sections) the sheet must show an honest error card for the SELECTED
    // character — never keep rendering the PREVIOUS character's live body.
    const [statsLoadError, setStatsLoadError] = React.useState(null);
    const [charActionsModalState, setCharActionsModalState] = React.useState({});
    const setModalState = React.useCallback((state) => {
        setCharActionsModalState(state);
    }, []);

    const { popupHtml, setPopupHtml, value, Provider } = useSharedPopup();

    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    // Confirm is the ONLY writer of the Wild Shape buff (the feature-row click is
    // zero-write so a chooser Cancel leaves nothing behind). Filter-then-append via
    // the shared computeToggledBuffs (same byte shape toggleBuff wrote when it
    // pre-armed) keeps this idempotent against a double-confirm; activateWildShape
    // then applies the form, spends the use and logs the activation.
    const handleWildShapeConfirm = React.useCallback(async (action, beast, stats, campName) => {
        const storedBuffs = getRuntimeValue(stats.name, 'activeBuffs', campName);
        const cleaned = (Array.isArray(storedBuffs) ? storedBuffs : []).filter(b => b.name !== action.name);
        const { buffs } = computeToggledBuffs(cleaned, action.name, action.automation, stats.name);
        setRuntimeValue(stats.name, 'activeBuffs', buffs, campName);
        await activateWildShape(stats.name, beast, stats, campName);
    }, []);

    // Q14 (#696 family, 2026-12-19): the service's {ok:false, reason:'no_target'}
    // settle must SURFACE — the transform stays unexecuted and the player learns
    // why. Same refusal idiom as handleObjectTransformConfirm below (Grapple's
    // no-target popup, useCharActionsBaseActions.js:451); the copy only states
    // what happened.
    const handlePolymorphConfirm = React.useCallback(async (beast, popupData) => {
        const result = await confirmPolymorphTransform({
            targetName: popupData.targetName,
            beast,
            casterName: popupData.casterName,
            spell: popupData.spell,
            spellLevel: popupData.spellLevel,
            playerStats,
            campaignName: popupData.campaignName,
        });
        if (!result.ok) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Polymorph',
                description: `${popupData.targetName} is not in combat — the transformation was not applied. Add them to the initiative tracker first.`,
            });
        }
    }, [playerStats, setPopupHtml]);

    // Q14 (#696 family): the service's {ok:false} settles must SURFACE — the
    // transform stays unexecuted and the player learns why. Two refusal reasons,
    // each with honest copy: no_target (the shared not-in-combat copy) and
    // not_shapechanged (a form change at a target that is not transformed —
    // never the combat claim over that cause).
    const handleShapechangeConfirm = React.useCallback(async (form, popupData) => {
        const result = await confirmShapechangeTransform({
            targetName: popupData.targetName,
            form,
            casterName: popupData.casterName,
            spell: popupData.spell,
            spellLevel: popupData.spellLevel,
            playerStats,
            campaignName: popupData.campaignName,
            formChange: !!popupData.formChange,
        });
        if (!result.ok) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Shapechange',
                description: result.reason === 'not_shapechanged'
                    ? `${popupData.targetName} is not transformed — the form change was not applied. Cast Shapechange on them first.`
                    : `${popupData.targetName} is not in combat — the transformation was not applied. Add them to the initiative tracker first.`,
            });
        }
    }, [playerStats, setPopupHtml]);

    // Q14 (#696 family): the service's {ok:false} settles must SURFACE — nothing
    // transformed, and the player learns why. Two refusal shapes: no_targets (no
    // ally map arrived) and the aggregate refuse ({ok:false, results} — one or
    // more targets refused; the underlying per-target cause is no_target, so the
    // remedial mirrors the shared not-in-combat step).
    const handleAnimalShapesBeastConfirm = React.useCallback(async (targetBeastMap) => {
        setPopupHtml(null);
        const result = await applyAnimalShapes({
            targetBeastMap,
            casterName: playerStats.name,
            spell: { name: 'Animal Shapes', level: 8 },
            playerStats,
            campaignName,
        });
        if (!result.ok) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Animal Shapes',
                description: result.reason === 'no_targets'
                    ? 'No allies were selected — the transformation was not applied. Choose at least one ally to transform.'
                    : 'One or more allies could not be transformed. Add them to the initiative tracker first.',
            });
            // B4-6d: the {ok:false} faces (B3-3's no_targets / aggregate
            // refuse) stamp NOTHING — a refused cast is not a cast.
            return;
        }
        // B4-6d: the CAST face — the campaign lastSpellCast record stamps ONLY
        // on the {ok:true} proceeding face (#789: a blocked cast is not a
        // cast). The gate-confirm opener pays + opens the beast chooser and
        // stamps NOTHING (a Cancel after it would leave a phantom record —
        // pinned in useSpellMetamagicFlow.animal-shapes-replace.test.js).
        stampAnimalShapesSpellCast(playerStats, campaignName);
    }, [playerStats, campaignName, setPopupHtml]);

    // Q14 (#696 family): the service's {ok:false} settles must SURFACE — the
    // transform stays unexecuted and the player learns why. Three refusal
    // shapes: no_target (main path, the shared not-in-combat copy) and the
    // object_into_creature summon leg's no_combat / no_monster (the contract is
    // closed at these three; the summon copy never claims a transform).
    const handleTruePolymorphConfirm = React.useCallback(async (creature, popupData) => {
        const result = await confirmTruePolymorphTransform({
            targetName: popupData.targetName,
            creature,
            casterName: popupData.casterName,
            spell: popupData.spell,
            spellLevel: popupData.spellLevel,
            playerStats,
            campaignName: popupData.campaignName,
            mode: popupData.mode || 'creature_to_creature',
        });
        if (!result.ok) {
            setPopupHtml({
                type: 'automation_info',
                name: 'True Polymorph',
                description: result.reason === 'no_target'
                    ? `${popupData.targetName} is not in combat — the transformation was not applied. Add them to the initiative tracker first.`
                    : result.reason === 'no_combat'
                        ? 'No combat is active — the creature was not summoned. Start combat first.'
                        : 'The chosen creature form could not be found — the creature was not summoned. Choose a different form.',
            });
        }
    }, [playerStats, setPopupHtml]);

    const handleObjectTransformConfirm = React.useCallback(async (objectType, popupData) => {
        const targetName = popupData.targetName || popupData.casterName;
        // W13(a) ruling (test-maintain-gated Wave 13): the service's
        // {ok:false, reason:'no_target'} settle must SURFACE — the transform
        // stays unexecuted and the player learns why. The automation_info
        // popup is the char-sheet lane's established refusal idiom (Grapple's
        // no-target popup, useCharActionsBaseActions.js:450); the copy only
        // states what happened.
        const result = await applyObjectTransform({
            targetName,
            objectType,
            casterName: popupData.casterName,
            spell: popupData.spell,
            campaignName: popupData.campaignName,
            playerStats,
        });
        if (!result.ok) {
            setPopupHtml({
                type: 'automation_info',
                name: 'True Polymorph',
                description: `${targetName} is not in combat — the transformation was not applied. Add them to the initiative tracker first.`,
            });
        }
    }, [playerStats, setPopupHtml]);

    const biDieRuntime = useRuntimeValue(playerSummary?.name, 'bardicInspirationDie', campaignName);
    const biCombatOptRuntime = useRuntimeValue(playerSummary?.name, 'bardicInspirationCombatOptions', campaignName);
    const spellThiefStolenRuntime = useRuntimeValue(playerSummary?.name, '_spellThiefStolenList', campaignName);
    const spellThiefCasterBlockRuntime = useRuntimeValue(playerSummary?.name, '_spellThiefCasterBlock', campaignName);
    const cotlLandTypeRuntime = useRuntimeValue(playerSummary?.name, '_circleOfTheLandType', campaignName);
    const fiendishResilienceType = useRuntimeValue(playerSummary?.name, '_Fiendish_Resilience_chosenType', campaignName);
    const boonEnergyResistanceTypes = useRuntimeValue(playerSummary?.name, '_Energy_Resistances_chosenTypes', campaignName);
    // WM-003: the Nick latch and the weapon-kind mastery bucket are inputs to
    // getAttacks' off-hand Nick branch (attackCalc2024 resolveOffHandActionType
    // reads both at compute time). Subscribe so the full attack list recomputes
    // the moment Nick is stamped or kinds are armed — same seam as
    // cotlLandTypeRuntime / fiendishResilienceType above. Without this the live
    // playerStats.attacks keeps stale 'Bonus Action' off-hand rows after Nick.
    const nickUsedRoundRuntime = useRuntimeValue(playerSummary?.name, '_Nick_UsedRound', campaignName);
    const weaponKindMasteryWeapons = useRuntimeValue(playerSummary?.name, '_Weapon_Kind_Mastery_chosenWeapons', campaignName);
    React.useEffect(() => {
        const fetchData = async () => {
            try {
                const spellData = playerSummary.rules === '2024' ? allSpells2024 : allSpells;
                const effectiveClasses = playerSummary.rules === '2024' ? allClasses2024 : allClasses;
                const effectiveRaces = playerSummary.rules === '2024' ? allRaces2024 : allRaces;
                const effectiveMagicItems = playerSummary.rules === '2024' ? allMagicItems2024 : allMagicItems;
                const processingSummary = cloneDeep(playerSummary);
                // WM-003: attackCalc reads playerStats.campaignName to honor the Nick
                // latch in resolveOffHandActionType — without it the off-hand row can
                // never promote from Bonus Action to Action.
                processingSummary.campaignName = campaignName;
                applyCotlLandType(processingSummary, cotlLandTypeRuntime);
                const stats = await rulesFactory.getPlayerStats({ allClasses: effectiveClasses, allEquipment, allMagicItems: effectiveMagicItems, allRaces: effectiveRaces, allSpells: spellData, playerSummary: processingSummary });

                applyPreparedSpells(stats, playerSummary);
                applyAspectOfTheWilds(stats, getRuntimeValue(playerSummary.name, 'aspectOfTheWildsOption'));

                await applyMovementPassives(stats, playerSummary.name, campaignName);

                injectBardicInspirationFeatures(stats, playerSummary, campaignName);

                setPlayerStats(stats);
                setStatsLoadError(null);
            } catch (error) {
                // A character file missing sections the rules engine requires
                // throws here (rules-magicItems / rules-proficiencies / class
                // & race lookups). Without this catch the rejection is silently
                // swallowed, setPlayerStats never runs, and the sheet keeps
                // showing the PREVIOUS character's full body — with its LIVE
                // Edit/Delete buttons — under the newly-selected header
                // (wrong-entity mutation hazard). Show an honest error card
                // for the selected character instead.
                console.error(`CharSheet: could not load stats for "${playerSummary?.name}":`, error);
                setPlayerStats(null);
                setStatsLoadError(error?.message || 'Unknown error while computing character stats');
            }
        };
        fetchData();
    }, [allAbilityScores, allClasses, allClasses2024, allEquipment, allMagicItems, allRaces, allSpells, allSpells2024, playerSummary, allRaces2024, allMagicItems2024, biDieRuntime, biCombatOptRuntime, spellThiefStolenRuntime, spellThiefCasterBlockRuntime, cotlLandTypeRuntime, fiendishResilienceType, boonEnergyResistanceTypes, nickUsedRoundRuntime, weaponKindMasteryWeapons, campaignName]);

    React.useEffect(() => {
        if (!playerStats) return;
        setRuntimeValue(playerStats.name, 'hitPoints', playerStats.hitPoints, campaignName);
    }, [playerStats, campaignName]);

    const handleTogglePreparedSpells = (spellName) => {
        const spell = playerStats.spellAbilities.spells.find(spell => spell.name === spellName);
        if (spell) {
            const mutableStats = cloneDeep(playerStats);
            const mutableSpell = mutableStats.spellAbilities.spells.find(s => s.name === spellName);
            if (mutableSpell) {
                if (mutableSpell.prepared === 'Prepared') {
                    mutableSpell.prepared = '';
                } else if (mutableSpell.prepared === '') {
                    const preparedSpellCount = mutableStats.spellAbilities.spells.filter(s => s.prepared === 'Prepared').length;
                    if (preparedSpellCount < mutableStats.spellAbilities.maxPreparedSpells) {
                        mutableSpell.prepared = 'Prepared';
                    }
                }
            }
            const preparedSpells = [];
            mutableStats.spellAbilities.spells.forEach(s => {
                if (s.prepared === 'Prepared') {
                    preparedSpells.push(s.name);
                }
            });
            setRuntimeValue(mutableStats.name, 'preparedSpells', preparedSpells, campaignName);
            setPlayerStats(mutableStats);
        }
    }

    // Honest degraded card when this character's file cannot be computed —
    // placed BEFORE the !playerStats guard so a load failure replaces any
    // previously-rendered body (and its live Edit/Delete affordances) rather
    // than silently leaving the previous character on screen. Reuses the
    // global .ct-container/.ct-empty-state card pattern (ErrorBoundary twin).
    if (statsLoadError) {
        return (
            <div className="ct-container char-sheet-load-error" role="alert">
                <div className="ct-empty-state">
                    <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                    <span>Could not load "{playerSummary?.name}" — this character file is missing data the sheet needs.</span>
                    <span>Character data invalid: {statsLoadError}</span>
                    <span>Open this character in the creation wizard (Edit) and fill in what it asks for, or ask the GM to repair or delete it.</span>
                </div>
            </div>
        );
    }

    // Don't render hooks or content until playerStats is ready
    if (!playerStats) {
        return null;
    }

    return (
        <>
            {/* First-denial explainer (deferred plan A): the character sheet
                IS the offending screen for wrong-turn/economy button presses.
                Self-gated: GM tabs only (hostname), players keep the denial
                popup + log row only. */}
            <DenialExplainer campaignName={campaignName} />
            <CharSheetContent
            playerStats={playerStats}
            allAbilityScores={allAbilityScores}
            allClasses={allClasses}
            allClasses2024={allClasses2024}
            allEquipment={allEquipment}
            allMagicItems={allMagicItems}
            allRaces={allRaces}
            allSpells={allSpells}
            allSpells2024={allSpells2024}
            allRaces2024={allRaces2024}
            allMagicItems2024={allMagicItems2024}
            playerSummary={playerSummary}
            onDeleteCharacter={onDeleteCharacter}
            onEditCharacter={onEditCharacter}
            onUploadClick={onUploadClick}
            onSaveClick={onSaveClick}
            onViewInitiative={onViewInitiative}
            campaignName={campaignName}
            activeMapName={activeMapName}
            characters={characters}
            setCharActionsModalState={setCharActionsModalState}
            charActionsModalState={charActionsModalState}
            setModalState={setModalState}
            popupHtml={popupHtml}
            setPopupHtml={setPopupHtml}
            Provider={Provider}
            value={value}
            isLocalhost={isLocalhost}
            handleWildShapeConfirm={handleWildShapeConfirm}
            handlePolymorphConfirm={handlePolymorphConfirm}
            handleShapechangeConfirm={handleShapechangeConfirm}
            handleAnimalShapesBeastConfirm={handleAnimalShapesBeastConfirm}
            handleTruePolymorphConfirm={handleTruePolymorphConfirm}
            handleObjectTransformConfirm={handleObjectTransformConfirm}
            handleTogglePreparedSpells={handleTogglePreparedSpells}
        />
        </>
    );
}

function CharSheetContent({
    playerStats,
    allAbilityScores,
    playerSummary,
    campaignName,
    activeMapName,
    characters,
    setCharActionsModalState,
    charActionsModalState,
    setModalState,
    popupHtml,
    setPopupHtml,
    Provider,
    value,
    isLocalhost,
    handleWildShapeConfirm,
    handlePolymorphConfirm,
    handleShapechangeConfirm,
    handleAnimalShapesBeastConfirm,
    handleTruePolymorphConfirm,
    handleObjectTransformConfirm,
    handleTogglePreparedSpells,
    onDeleteCharacter,
    onEditCharacter,
    onUploadClick,
    onSaveClick,
    onViewInitiative,
}) {
    const handleConditionsChange = () => { }
    const handleBuffsChange = () => { }

    const activeBuffs = useRuntimeValue(playerSummary?.name, 'activeBuffs', campaignName) ?? [];
    // SP-109: subscribe to own activeConditions so the header Speed/AC recompute the moment
    // a condition (e.g. Slow) is applied or removed — no forced unrelated re-render needed.
    void useRuntimeValue(playerSummary?.name, 'activeConditions', campaignName);

    // CLA-230: subscribe to campaign targetEffects so that a one-shot next_attack_advantage
    // te consumed by attackPostProcessing after an attack roll recomputes
    // conditionAttackMode immediately (no sheet remount needed for the next attack).
    void useRuntimeValue('campaign', 'targetEffects', campaignName);
    // FT-107: subscribe to mountName so Mounted Strike's
    // mounted_and_target_one_size_smaller modifier recomputes the moment the
    // sheet Mount/Dismount affordance stamps the rider (the cs stamp rides
    // the same event loop via setCombatSummaryCache).
    void useRuntimeValue(playerSummary?.name, 'mountName', campaignName);
    const { conditionEffects, cannotAct, cannotActActions, cannotActReason, conditionAttackMode, isRaging, exhaustionPenalty } = computeCharConditionEffects(playerSummary, playerStats, campaignName, activeBuffs);

    const luckyAdvantageActive = useRuntimeValue(playerStats?.name, 'luckyAdvantageActive', campaignName);
    const luckyDisadvantageActive = useRuntimeValue(playerStats?.name, 'luckyDisadvantageActive', campaignName);
    const effectiveAttackMode = luckyAdvantageActive ? 'advantage' : conditionAttackMode;

    if (luckyAdvantageActive && conditionEffects) {
        conditionEffects.saveAdvantageCount = (conditionEffects.saveAdvantageCount || 0) + 1;
    }

    if (luckyDisadvantageActive && conditionEffects) {
        conditionEffects.luckyDisadvantage = true;
    }

    // #12/#13 parity (the B6-5 drop-return family — handleDarkOnesLuckWrapped
    // twin below): the `return` forwards the engine's refusal payload (#13's
    // W13=A loud-refusal work — zero Indomitable uses / Focus Points returns
    // the infoPopup) so the consuming wrapper (DiceRollResult.handlers.js
    // handleReroll) can tell a refusal from a spend. The engine is synchronous
    // (unlike the async handleDarkOnesLuck the twin wraps), so the wrapper
    // stays synchronous — the consumer awaits either face. The spend path
    // returns nothing.
    const handleRerollWrapped = React.useCallback((rerollInfo) => {
        return handleReroll(playerStats, campaignName, conditionEffects, rerollInfo);
    }, [playerStats, campaignName, conditionEffects]);

    const handleStrokeOfLuckWrapped = React.useCallback((featureKey) => {
        handleStrokeOfLuck(playerStats, campaignName, popupHtml, featureKey);
    }, [playerStats, campaignName, popupHtml]);

    const handleBardicInspirationWrapped = React.useCallback(async (dieValue, dieSize) => {
        await handleBardicInspiration(playerStats, campaignName, popupHtml, dieValue, dieSize);
    }, [playerStats, campaignName, popupHtml]);

    const handleBiDefenseCombatSummaryWrapped = React.useCallback(async ({ dieValue: _dieValue, newAc: _newAc, willMiss: _willMiss }) => {
        await handleBiDefenseCombatSummary(playerStats, campaignName, { dieValue: _dieValue, newAc: _newAc, willMiss: _willMiss });
    }, [playerStats, campaignName]);

    const handleBardicInspirationOffenseWrapped = React.useCallback(async (dieValue, dieSize) => {
        await handleBardicInspirationOffense(playerStats, campaignName, characters, dieValue, dieSize);
    }, [playerStats, campaignName, characters]);

    const handleEmpoweredSpellWrapped = React.useCallback(async (lastEventData) => {
        return await handleEmpoweredSpell(playerStats, campaignName, characters, popupHtml, lastEventData);
    }, [playerStats, campaignName, characters, popupHtml]);

    const handlePunctureWrapped = React.useCallback(async (punctureData) => {
        return await handlePuncture({ playerStats, campaignName, characters, popupHtml, setPopupHtml, punctureData });
    }, [playerStats, campaignName, characters, popupHtml, setPopupHtml]);

    const handleSavageAttackerWrapped = React.useCallback(async (savageData) => {
        return await handleSavageAttacker({ playerStats, campaignName, savageData });
    }, [playerStats, campaignName]);

    const handleSavageAttackerChoiceWrapped = React.useCallback(async (choiceData) => {
        return await handleSavageAttackerChoice({ playerStats, campaignName, characters, popupHtml, setPopupHtml, choiceData });
    }, [playerStats, campaignName, characters, popupHtml, setPopupHtml]);

    const handleTacticalMindWrapped = React.useCallback(async ({ dieValue, success }) => {
        return await handleTacticalMind(playerStats, campaignName, { ...popupHtml, tacticalMindDie: dieValue, tacticalSuccess: success }, setPopupHtml);
    }, [playerStats, campaignName, popupHtml, setPopupHtml]);

    const handleDarkOnesLuckWrapped = React.useCallback(async (dieValue) => {
        return handleDarkOnesLuck(playerStats, campaignName, { ...popupHtml, darkOnesLuckValue: dieValue });
    }, [playerStats, campaignName, popupHtml]);

    // Q12 manual-popup parity (owner ruling 2026-12-19): the popup lane hands
    // the maneuver to the canonical executor — it rolls + expends through
    // rollManeuverDie/checkSuperiorityDice (no client-side die face) — and the
    // executor's honest result flows back so the popup's result row lands from
    // it (one arithmetic source).
    const handleSuperiorityManeuverWrapped = React.useCallback(async (maneuver) => {
        return await handleSuperiorityManeuver({ playerStats, campaignName, setPopupHtml, popupHtml, maneuverName: maneuver.name });
    }, [playerStats, campaignName, setPopupHtml, popupHtml]);

    // B6-8 (owner ruling 2026-12-20 — the #791/Q12 template): the popup lane
    // hands the Knack roll to the canonical executor — it rolls the Psionic
    // Energy die through the canonical lane (no client-side die face) — and the
    // executor's honest result flows back so the popup's result row lands from
    // it (one arithmetic source). The `return` mirrors
    // handleSuperiorityManeuverWrapped above (the B6-5 drop-return family).
    const handlePsiBolsteredKnackWrapped = React.useCallback(async ({ dieValue, dieSize, success }) => {
        return await handlePsiBolsteredKnack({ playerStats, campaignName, popupHtml, dieValue, dieSize, success, setPopupHtml });
    }, [playerStats, campaignName, popupHtml, setPopupHtml]);

    const handleShieldOfFaithTargetSelected = React.useCallback(async (targetName) => {
        const action = {
            name: 'Shield of Faith',
            spell: { duration: popupHtml.duration, range: popupHtml.range },
            automation: { type: 'shield_of_faith' },
        };
        const result = await applyShieldOfFaith(action, playerStats, campaignName, null, [targetName]);
        if (result) {
            setPopupHtml(result.payload);
        } else {
            setPopupHtml(null);
        }
    }, [playerStats, campaignName, popupHtml, setPopupHtml]);

    // Update Counterspell popup when save result is received
    React.useEffect(() => {
        const handler = (event) => {
            const { attackerName, spellName, saveDc, spellResult, counterspellResult } = event.detail;
            if (!attackerName || !spellName) return;
            setPopupHtml({
                type: 'automation_info',
                name: 'Counterspell',
                description: `${attackerName}'s '${spellName}' ${counterspellResult} — ${attackerName} ${spellResult} their CON save (DC ${saveDc}).`,
            });
        };
        window.addEventListener('counterspell-save-result', handler);
        return () => window.removeEventListener('counterspell-save-result', handler);
    }, [setPopupHtml]);

    // CLA-322: Update popup when the Dispel Magic ability check resolves on this caster
    React.useEffect(() => {
        if (!playerStats) return;
        const handler = (event) => {
            const { casterName, targetName, checkBonus, targetDC, total, checkFailed } = event.detail;
            if (casterName !== playerStats.name) return;
            setPopupHtml({
                type: 'automation_info',
                name: 'Dispel Magic',
                description: `${targetName}: ability check ${total} (${checkBonus >= 0 ? '+' : ''}${checkBonus}) vs DC ${targetDC} — ${checkFailed ? 'failed, spell not stopped' : 'spell ended'}.`,
            });
        };
        window.addEventListener('spell-result', handler);
        return () => window.removeEventListener('spell-result', handler);
    }, [playerStats, setPopupHtml]);

    // Reroll-latch reset (Fanatical Focus / Disciplined Survivor / Living Legend):
    // write-only-if-changed (mirrors the ee3c3e7a7 ownership-gating intent without
    // touching the key name). Every reader of `fanaticalFocusUsed` defaults
    // absent/false to "latch unused" (SavePromptModal readRerollResourceState,
    // CharSheet.conditionEffects.js applyRerollKillSwitches,
    // handlePlayerSaveDamage.js), so the reset POST now fires ONLY when the latch
    // was actually consumed — the old unconditional false write seeded this
    // paladin-flavored ghost key into every non-barbarian bucket on every sheet
    // open. Subscribed via useRuntimeValue (not an effect-time one-shot read) so
    // a consumed latch that hydrates/echoes in AFTER an un-hydrated mount is
    // still cleared the moment the sheet is open and not raging. Premature-clear
    // safety: all three true-writers are rage-gated (handleReroll 'raging'
    // branch, useSaveRerollHandlers/savePromptHandlers Fanatical Focus handlers
    // behind fanaticalFocusAvailable = isRaging && !used), and the rage buff
    // rides the same bucket echo, so a freshly consumed latch never reads
    // truthy while isRaging is false — the once-per-rage hold is intact and
    // rage-off still rearms exactly as before (isRaging dep). The wrapper
    // mounts CharSheetContent only with a real playerStats (:402) and a truthy
    // latch only ever exists under a real character key, so no null guard is
    // needed here.
    const fanaticalFocusLatchUsed = useRuntimeValue(playerStats.name, 'fanaticalFocusUsed', campaignName);
    React.useEffect(() => {
        if (isRaging || !fanaticalFocusLatchUsed) return;
        setRuntimeValue(playerStats.name, 'fanaticalFocusUsed', false, campaignName);
    }, [isRaging, playerStats, campaignName, fanaticalFocusLatchUsed]);

    const [auraComboEffects, setAuraComboEffects] = React.useState(null);
    React.useEffect(() => {
        if (!playerStats || !characters?.length) { setAuraComboEffects(null); return; }
        const combatSummary = getCombatSummary(campaignName);
        computeAuraComboEffects({
            targetName: playerStats.name,
            characters,
            campaignName,
            activeMapName,
            allCreatures: combatSummary?.creatures,
        }).then(setAuraComboEffects);
    }, [playerStats, characters, campaignName, activeMapName]);

    const popupHandlers = {
        onWildShapeConfirm: handleWildShapeConfirm,
        onPolymorphConfirm: handlePolymorphConfirm,
        onShapechangeConfirm: handleShapechangeConfirm,
        onAnimalShapesBeastConfirm: handleAnimalShapesBeastConfirm,
        onTruePolymorphConfirm: handleTruePolymorphConfirm,
        onObjectTransformConfirm: handleObjectTransformConfirm,
        onSuperiorityManeuver: handleSuperiorityManeuverWrapped,
        onTacticalMind: handleTacticalMindWrapped,
        onDarkOnesLuck: handleDarkOnesLuckWrapped,
        onPsiBolsteredKnack: handlePsiBolsteredKnackWrapped,
        onBardicInspiration: handleBardicInspirationWrapped,
        onBardicInspirationOffense: handleBardicInspirationOffenseWrapped,
        onEmpoweredSpell: handleEmpoweredSpellWrapped,
        onPuncture: handlePunctureWrapped,
        onSavageAttacker: handleSavageAttackerWrapped,
        onSavageAttackerChoice: handleSavageAttackerChoiceWrapped,
        onBiDefenseCombatSummary: handleBiDefenseCombatSummaryWrapped,
        onStrokeOfLuck: handleStrokeOfLuckWrapped,
        onReroll: handleRerollWrapped,
    };

    return (<Provider value={value}>
        <React.Fragment>
            {/* .ct-* kit convergence (tranche 2): the view root carries
                .ct-container so every App.css kit tier (.ct-btn / .ct-btn-primary /
                .ct-btn-danger / .ct-btn-sm — all descendant-scoped under
                .ct-container) styles the sheet toolbar, rest buttons and the
                feature-modal action buttons that mount inside this subtree. */}
            <div className='char-sheet ct-container' data-testid='char-sheet'>
                <CharSummary
                    playerStats={playerStats}
                    onDeleteCharacter={onDeleteCharacter}
                    onEditCharacter={onEditCharacter}
                    onUploadClick={onUploadClick}
                    onSaveClick={onSaveClick}
                    campaignName={campaignName}
                    activeMapName={activeMapName}
                    characters={characters}
                    onLongRest={() => { }}
                    exhaustionLevel={exhaustionPenalty / 2}
                    conditionEffects={conditionEffects}
                    onConditionsChange={handleConditionsChange}
                    auraComboEffects={auraComboEffects}
                ></CharSummary>
                  <CharAbilities
                      allAbilityScores={allAbilityScores}
                      playerStats={playerStats}
                      campaignName={campaignName}
                      exhaustionPenalty={exhaustionPenalty}
                      conditionEffects={conditionEffects}
                      isRaging={isRaging}
                      characters={characters}
                      luckyDisadvantageActive={luckyDisadvantageActive}
                  ></CharAbilities>

                <CharActions
                    playerStats={playerStats}
                    campaignName={campaignName}
                    exhaustionPenalty={exhaustionPenalty}
                    conditionAttackMode={effectiveAttackMode}
                    conditionEffects={conditionEffects}
                    cannotAct={cannotActActions}
                    cannotActReason={cannotActReason}
                    mapName={activeMapName}
                    onBuffsChange={handleBuffsChange}
                    characters={characters}
                    onSpellModalStateChange={(state) => setCharActionsModalState(state)}
                    spellModalState={charActionsModalState}
                ></CharActions>
                <CharReactions
                    playerStats={playerStats}
                    campaignName={campaignName}
                    cannotAct={cannotAct}
                    mapName={activeMapName}
                    characters={characters}
                    conditionAttackMode={effectiveAttackMode}
                    conditionEffects={conditionEffects}
                ></CharReactions>
                <CharSpells playerStats={playerStats} handleTogglePreparedSpells={(spellName) => handleTogglePreparedSpells(spellName)} campaignName={campaignName} exhaustionPenalty={exhaustionPenalty} conditionAttackMode={effectiveAttackMode} conditionEffects={conditionEffects} cannotAct={cannotActActions} mapName={activeMapName} characters={characters} setModalState={setModalState}></CharSpells>
                <CharInventory playerStats={playerStats}></CharInventory>
                <CharSpecialActions playerStats={playerStats} campaignName={campaignName} cannotAct={cannotActActions} characters={characters} mapName={activeMapName} conditionAttackMode={effectiveAttackMode}></CharSpecialActions>
                <div className='no-print'><CharCharacterAdvancement playerStats={playerStats} campaignName={campaignName}></CharCharacterAdvancement></div>
            </div>
        </React.Fragment>
                {renderPopup({ popupHtml, setPopupHtml, isLocalhost, playerStats, campaignName, characters, popupHandlers, onViewInitiative })}
                {popupHtml?.type === 'shield_of_faith_target_selection' && (
                    <ShieldOfFaithTargetSelectionModal popupHtml={popupHtml} setPopupHtml={setPopupHtml} playerStats={playerStats} campaignName={campaignName} handleShieldOfFaithTargetSelected={handleShieldOfFaithTargetSelected} />
                )}
    </Provider>)
}

export default CharSheet
