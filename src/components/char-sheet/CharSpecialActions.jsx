import { useState, useCallback, useEffect, useRef } from 'react';
import { assertCanAct } from '../../services/combat/assertCanAct.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { useCombatSuperiorityModal } from '../../hooks/combat/useCombatSuperiorityModal.js';
import { normalizeAutoDamage, resolveAttackDamageStandalone } from './useAttackDamageResolution.js';
import { applyTargetChoice as applyDestructiveStrideTargetChoice } from '../../services/automation/handlers/combat/destructiveStrideHandler.js';
import { getCategories } from '../../services/character/featureCategories.js';
import { renderMarkdownInline } from '../../services/ui/sanitize.js';
import { loadFightingStyles } from '../../services/ui/dataLoader.js';
import { executeHandler } from '../../services/automation/index.js';
import { isInteractiveAutomation } from '../../services/combat/automation/automationService.js';
import { getRuntimeValue, setRuntimeValue, useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js';
import { applyChoice } from '../../services/automation/handlers/class-ranger/defensiveTacticsHandler.js';
import { applyChoice as applyHunterPreyChoice } from '../../services/automation/handlers/class-ranger/hunterPreyHandler.js';
import { confirmTeleport } from '../../services/automation/handlers/class-warlock/tempTeleportHandler.js';
import { onSignatureSpellsSelected } from '../../services/automation/handlers/class-wizard/signatureSpellsHandler.js';
import { onSpellMasterySelected } from '../../services/automation/handlers/class-wizard/spellMasteryHandler.js';
import { onSavantSelected } from '../../services/automation/handlers/class-wizard/SavantHandler.js';
import { applyPortentChoice } from '../../services/automation/handlers/class-wizard/portentHandler.js';
import { addEntry } from '../../services/ui/logService.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import { confirmBolsteringPerformance } from '../../services/automation/handlers/buffs/tempHpBuffHandler.js';
import { confirmEncouragingSong, skipEncouragingSong } from '../../services/automation/handlers/buffs/encouragingSongHandler.js';
import { confirmElfisLineage } from '../../services/automation/handlers/class-other/elfishLineageHandler.js';
import { confirmGnomishLineage } from '../../services/automation/handlers/class-other/gnomishLineageHandler.js';
import CharSpecialActionsModals from './CharSpecialActionsModals.jsx';
// #38 (owner-ordered W-BUILDS resume-wiring): the tacticalMaster RESUME pause host
// for this lane's Riposte face — the seam routes the pause's wired payload into the
// local damageSeamModalState bag; the whole-config spread fulfills the modal.
import TacticalMasterModal from './modals/TacticalMasterModal.jsx';
// B2 (fixpass#1133 — EA fu1 row-economy re-route): the Elemental Attunement
// activation modal is hosted by THIS lane — the row is a start-of-turn
// activation (PHB 2024 pp.106-107), not a bonus action, so its hosting left
// the bonus-action economy (CharActionModals.SecondaryModals) for the
// specialActions lane (the Superior Defense precedent).
import ElementalAttunementModal from './modals/ElementalAttunementModal.jsx';
import { handle as runShapechangeHandler } from '../../services/automation/handlers/spells/shapechangeHandler.js';
import './CharSpecialActions.css';

// SP-103: runtime-only row shown while a shapechange targetEffect is active.
// Click reopens the shapechange chooser UNPAID (form change is a free RAW action).
const SHAPE_SHIFT_ACTION = {
    name: 'Shape-Shift',
    automation: { type: 'shapechange_form_change' },
    description: 'Shape-shift into a different eligible form (free action, no spell slot).',
};

// modalName -> setter for automation 'modal' results (exact-match dispatch map).
const MODAL_DISPATCH = {
    teleport: (payload, d) => d.setTeleportModal(payload),
    signatureSpells: (payload, d) => d.setSignatureSpellsModal(payload),
    spellMastery: (payload, d) => d.setSpellMasteryModal(payload),
    combatSuperiority: (payload, d) => d.setCombatSuperiorityModal(payload),
    weaponKindMastery: (payload, d) => d.setWeaponKindMasteryModal(payload),
    weaponMasteryChoice: (payload, d) => d.setWeaponMasteryChoiceModal(payload),
    resourcePool: (payload, d) => d.setResourcePoolModal(payload),
    naturalRecovery: (payload, d) => d.setNaturalRecoveryModal(payload),
    circleOfTheLandSpells: (payload, d) => d.setCircleOfTheLandSpellsModal(payload),
    moonlightStepFallback: (payload, d) => d.setMoonlightStepFallback(payload),
    elementalAffinity: (payload, d) => d.setElementalAffinityModal(payload),
    wildMagicSurge: (payload, d) => d.setWildMagicSurgeModal(payload),
    // B2 (fixpass#1133 — EA fu1 row-economy re-route): the EA row lives HERE
    // (start-of-turn activation, not a bonus action — Superior Defense
    // precedent); the handler's modal result hosts in this lane's local bag.
    elementalAttunement: (payload, d) => d.setElementalAttunementModal(payload),
    strideOfTheElements: (payload, d) => d.setStrideModal(payload),
    elementalEpitome: (payload, d) => d.setEpitomeModal(payload),
    destructiveStride: (payload, d) => d.setDestructiveStrideModal(payload),
    destructiveStrideTarget: (payload, d) => d.setDestructiveStrideTargetModal(payload),
    quiveringPalm: (payload, d) => d.setQuiveringPalmModal(payload),
    stepsOfTheFeyTaunt: (payload, d) => d.setStepsOfTheFeyTauntModal(payload),
    mistyWanderer: (payload, d) => d.setMistyWandererModal(payload),
    twinklingConstellation: (payload, d) => d.setTwinklingConstellationModal(payload),
    hurlThroughHell: (payload, d) => d.setHurlThroughHellModal(payload),
    clairvoyantCombatant: (payload, d) => d.setClairvoyantCombatantModal(payload),
    portentDiceChoice: (payload, d) => d.setPortentModal(payload),
    celestialResilienceModal: (payload, d) => d.setCelestialResilienceModal({ ...payload, playerStats: d.playerStats, campaignName: d.campaignName }),
    fiendishResilience: (payload, d) => d.setFiendishResilienceModal(payload),
    boonOfEnergyResistance: (payload, d) => d.setMultiResistanceModal(payload),
    bolsteringPerformanceTarget: (payload, d) => d.setBolsteringPerformanceModal(payload),
    encouragingSongTarget: (payload, d) => d.setEncouragingSongModal(payload),
    elfishLineage: (payload, d) => d.setElfisLineageModal(payload),
    gnomishLineage: (payload, d) => d.setGnomishLineageModal(payload),
    feyReinforcements: (payload, d) => d.setFeyReinforcementsModal(payload),
    fiendishLegacy: (payload, d) => d.setFiendishLegacyModal(payload),
};

// MN-002: single-use choice modals live in the CharActions tree; the grid
// bridges them via the window events useCharActionsEventListeners listens on
// (mirror of useCombatSuperiorityModal's CHOICE_MODAL_EVENTS). The
// combatStance entry lets the lv14 Power of the Wilds special-grid row open
// the same CombatStanceModal its lv3 Rage-of-the-Wilds twin opens (the modal
// state lives in the CharActions tree, so a bridge event is required —
// pre-fix the {modalName:'combatStance'} result was silently dropped here).
const CHOICE_MODAL_EVENTS = {
    baitAndSwitchChoice: 'bait-and-switch-modal-show',
    commanderStrikeChoice: 'commander-strike-modal-show',
    rallyChoice: 'rally-choice-modal-show',
    sweepingAttackTarget: 'sweeping-attack-modal-show',
    combatStance: 'combat-stance-modal-show',
};

function dispatchModalResult(modalName, payload, d) {
    if (modalName?.includes('Savant')) {
        d.setSavantModal(payload);
        return;
    }
    const setter = MODAL_DISPATCH[modalName];
    if (setter) {
        setter(payload, d);
        return;
    }
    const eventName = CHOICE_MODAL_EVENTS[modalName];
    if (eventName) window.dispatchEvent(new CustomEvent(eventName, { detail: payload }));
}

// Build the dismissable popup HTML for a generic automation popup result.
function buildAutomationPopupHtml(payload, action) {
    const name = payload?.name || action?.name || 'Automation';
    const description = payload?.description || '';
    return `<b>${name}</b><br/>${description}<br/><span class="dice-roll-hint">click to dismiss</span>`;
}

function showPayloadPopup(result, setPopupHtml) {
    if (result?.payload) {
        setPopupHtml(`<b>${result.payload.name}</b><br/>${result.payload.description}<br/><span class="dice-roll-hint">click to dismiss</span>`);
    }
}

// Deduplicated players + non-player combat creatures, for target-choice distribution.
function buildDistributeTargetList(characters, combatSummary) {
    const allCreatures = [
        ...(characters || []).map(c => ({ name: c.name, type: 'player' })),
        ...(combatSummary?.creatures || []).filter(c => c.type !== 'player').map(c => ({ name: c.name, type: 'monster' }))
    ];
    const seen = new Set();
    return allCreatures.filter(c => { if (seen.has(c.name)) return false; seen.add(c.name); return true; });
}

const FIGHTING_STYLE_NAMES = ['Great Weapon Fighting', 'Interception', 'Protection', 'Two-Weapon Fighting'];

// First fighting style that isn't already a special action, appended if it exists in the map.
function appendFightingStyles(specialActions, fightingStylesMap, fightingStyles) {
    const match = FIGHTING_STYLE_NAMES.find(name => fightingStyles.includes(name) && !specialActions.find(sa => sa.name === name));
    if (match && fightingStylesMap[match]) specialActions.push(fightingStylesMap[match]);
}

// Build the Special Actions list: fighting-style additions, minus actions shown elsewhere.
function buildUniqueSpecialActions(playerStats, fightingStylesMap) {
    const specialActions = [...(playerStats.specialActions || [])];
    if (fightingStylesMap && playerStats.class.fightingStyles) {
        appendFightingStyles(specialActions, fightingStylesMap, playerStats.class.fightingStyles);
    }
    const actionNames = new Set(playerStats.actions?.map(action => action.name) || []);
    const bonusActionNames = new Set(playerStats.bonusActions?.map(action => action.name) || []);
    const reactionNames = new Set(playerStats.reactions?.map(action => action.name) || []);
    const characterAdvancementNames = new Set(playerStats.characterAdvancement?.map(feature => feature.name) || []);
    const categories = getCategories(playerStats.rules || '5e');
    const filteredActions = specialActions.filter(action =>
          !actionNames.has(action.name) &&
          !bonusActionNames.has(action.name) &&
          !reactionNames.has(action.name) &&
          !characterAdvancementNames.has(action.name) &&
          !categories.featuresToIgnore.includes(action.name) &&
          !(action.name && action.name.startsWith('Level 1 Spell [Instance'))
      );
    return Array.from(new Map(filteredActions.map(action => [action.name, action])).values());
}

function useReplenishingMeal(playerStats, campaignName, cannotAct, characters, setPopupHtml) {
    const hasReplenishingMeal = (playerStats.automation?.passives ?? []).some(
        p => p.type === 'passive_rule' && p.effect === 'bonus_healing' && p.name === 'Replenishing Meal'
    );
    const replenishingMeals = useRuntimeValue(playerStats.name, 'replenishingMeals', campaignName);
    const replenishingMealMax = hasReplenishingMeal ? 4 + (playerStats.proficiency || 0) : 0;
    const [replenishingMealModal, setReplenishingMealModal] = useState(null);
    const handleReplenishingMealClick = useCallback(async () => {
        // L5-001/RB-1115: cannotAct fed into the gate — blocked press pops the
        // shared reason (UI-only denial).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'special', cannotAct, setPopupHtml, source: 'replenishing-meal' }).allowed) return;
        if (!hasReplenishingMeal) return;
        const current = Number(replenishingMeals ?? replenishingMealMax);
        if (current <= 0) {
            setPopupHtml('<b>Replenishing Meal</b><br/>No meals remaining.<br/><span class="dice-roll-hint">click to dismiss</span>');
            return;
        }
        const combatSummary = await getCombatContext(campaignName);
        const targets = buildDistributeTargetList(characters, combatSummary);
        setReplenishingMealModal({ targets, maxTargets: current });
    }, [cannotAct, hasReplenishingMeal, replenishingMeals, replenishingMealMax, campaignName, characters, setPopupHtml, playerStats.name]);
    const handleReplenishingMealConfirm = useCallback(async (selectedNames) => {
        if (!replenishingMealModal) return;
        const { maxTargets } = replenishingMealModal;
        const count = Math.min(selectedNames.length, maxTargets);
        for (const name of selectedNames.slice(0, count)) {
            setRuntimeValue(name, 'replenishingMeals', 1, campaignName);
        }
        const current = Number(replenishingMeals ?? replenishingMealMax);
        setRuntimeValue(playerStats.name, 'replenishingMeals', Math.max(0, current - count), campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Replenishing Meal',
            description: `${playerStats.name} distributed ${count} replenishing meal${count > 1 ? 's' : ''} to ${selectedNames.slice(0, count).join(', ')}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[charSpecialActions:log-error]", e); });
        const html = `<b>Replenishing Meal</b><br/>Granted ${count} meal${count > 1 ? 's' : ''} to: ${selectedNames.slice(0, count).join(', ')}.<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
        setReplenishingMealModal(null);
    }, [replenishingMealModal, replenishingMeals, replenishingMealMax, campaignName, setPopupHtml, playerStats.name]);
    return { replenishingMealModal, setReplenishingMealModal, handleReplenishingMealClick, handleReplenishingMealConfirm };
}

function useBolsteringTreats(playerStats, campaignName, cannotAct, characters, setPopupHtml) {
    const hasBolsteringTreats = (playerStats.automation?.specialActions ?? []).some(
        p => p.type === 'temp_hp_buff' && p.name === 'Bolstering Treats'
    );
    const chefBolsteringTreats = useRuntimeValue(playerStats.name, 'chefBolsteringTreats', campaignName);
    const bolsteringTreatsMax = hasBolsteringTreats ? (playerStats.proficiency || 0) : 0;
    const [bolsteringTreatsModal, setBolsteringTreatsModal] = useState(null);
    const handleBolsteringTreatsClick = useCallback(async () => {
        // L5-001/RB-1115: cannotAct fed into the gate — blocked press pops the
        // shared reason (UI-only denial).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'special', cannotAct, setPopupHtml, source: 'bolstering-treats' }).allowed) return;
        if (!hasBolsteringTreats) return;
        const current = Number(chefBolsteringTreats ?? bolsteringTreatsMax);
        if (current <= 0) {
            setPopupHtml('<b>Bolstering Treats</b><br/>No treats remaining.<br/><span class="dice-roll-hint">click to dismiss</span>');
            return;
        }
        const combatSummary = await getCombatContext(campaignName);
        const targets = buildDistributeTargetList(characters, combatSummary);
        setBolsteringTreatsModal({ targets, maxTargets: current });
    }, [cannotAct, hasBolsteringTreats, chefBolsteringTreats, bolsteringTreatsMax, campaignName, characters, setPopupHtml, playerStats.name]);
    const handleBolsteringTreatsConfirm = useCallback(async (selectedNames) => {
        if (!bolsteringTreatsModal) return;
        const { maxTargets } = bolsteringTreatsModal;
        const count = Math.min(selectedNames.length, maxTargets);
        for (const name of selectedNames.slice(0, count)) {
            setRuntimeValue(name, 'bolsteringTreat', 1, campaignName);
        }
        const current = Number(chefBolsteringTreats ?? bolsteringTreatsMax);
        setRuntimeValue(playerStats.name, 'chefBolsteringTreats', Math.max(0, current - count), campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Bolstering Treats',
            description: `${playerStats.name} distributed ${count} bolstering treat${count > 1 ? 's' : ''} to ${selectedNames.slice(0, count).join(', ')}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[charSpecialActions:log-error]", e); });
        const html = `<b>Bolstering Treats</b><br/>Granted ${count} treat${count > 1 ? 's' : ''} to: ${selectedNames.slice(0, count).join(', ')}.<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
        setBolsteringTreatsModal(null);
    }, [bolsteringTreatsModal, chefBolsteringTreats, bolsteringTreatsMax, campaignName, setPopupHtml, playerStats.name]);
    return { bolsteringTreatsModal, setBolsteringTreatsModal, handleBolsteringTreatsClick, handleBolsteringTreatsConfirm };
}

// NaN-GATE family PART 2(5) — the Brew Poison gold leg EXTRACTED from
// handleBrewPoisonClick to stay under the complexity ratchet (#295 law,
// spellThiefHandler gateSpellThiefUses precedent): the validate-first guard
// adds a refusal path the ratchet-capped handler cannot carry inline.
// Returns { ok: true, existingGold } when the spend may proceed, or
// { ok: false } after emitting the leg's own refusal — corrupt face: loud
// console.error, NO popup (the insufficient-gold copy would misattribute the
// defect), no log row; insufficient gold: the dedicated popup. ZERO writes on
// either refusal. The `NaN < 50` gate is FALSE-open for NaN/+Infinity
// (pre-fix the spend stamped NaN − 50 = NaN / Infinity − 50 = Infinity into
// the gold bucket). TWO-operand: the default legs (inventory.gold ?? 0) are
// sheet-data faces — a non-finite default is a data defect for its own line
// (#361 precedent); only a PRESENT corrupt stored bucket is refused here.
// Finiteness, not typeof; finite and numeric-string faces untouched.
function gateBrewPoisonGold({ playerName, inventory, campaignName, setPopupHtml }) {
    const storedGold = getRuntimeValue(playerName, 'gold', campaignName);
    const existingGold = Number(storedGold ?? inventory?.gold ?? 0);
    if (storedGold != null && !Number.isFinite(existingGold)) {
        console.error('[charSpecialActions] Refusing Brew Poison — stored gold is not a finite number:', playerName, storedGold);
        return { ok: false };
    }
    if (existingGold < 50) {
        const html = `<b>Brew Poison</b><br/>You need at least 50 GP to brew poison. You have ${existingGold} GP.<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
        return { ok: false };
    }
    return { ok: true, existingGold };
}

function useBrewPoison(playerStats, campaignName, cannotAct, setPopupHtml) {
    const hasPoisonerFeat = (playerStats.automation?.specialActions ?? []).some(
        p => p.type === 'brew_poison' && p.name === 'Brew Poison'
    );
    const poisonDoses = useRuntimeValue(playerStats.name, 'poisonDoses', campaignName);
    const poisonDosesMax = hasPoisonerFeat ? (playerStats.proficiency || 0) : 0;
    const handleBrewPoisonClick = useCallback(async () => {
        // L5-001: gate carries the legacy silent cannotAct semantics (no-op while enforcement off).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'special', cannotAct, setPopupHtml, source: 'brew-poison' }).allowed) return;
        if (!hasPoisonerFeat) return;
        const current = Number(poisonDoses ?? 0);
        const max = poisonDosesMax;
        if (current >= max) {
            const html = `<b>Brew Poison</b><br/>Poison doses are already at maximum (${max}/${max}).<br/>Cost: 50 GP + 1 hour using a Poisoner's Kit.<br/><span class="dice-roll-hint">click to dismiss</span>`;
            setPopupHtml(html);
            return;
        }
        const allItems = [
            ...(playerStats.inventory?.equipped || []),
            ...(playerStats.inventory?.backpack || []),
        ];
        const hasPoisonersKit = allItems.some(item => {
            const itemName = typeof item === 'string' ? item : (item.name || '');
            return itemName.toLowerCase().includes("poisoner's kit");
        });
        if (!hasPoisonersKit) {
            const html = `<b>Brew Poison</b><br/>You need a Poisoner's Kit in your inventory (equipped or backpack) to brew poison.<br/><span class="dice-roll-hint">click to dismiss</span>`;
            setPopupHtml(html);
            return;
        }
        const goldGate = gateBrewPoisonGold({ playerName: playerStats.name, inventory: playerStats.inventory, campaignName, setPopupHtml });
        if (!goldGate.ok) return;
        setRuntimeValue(playerStats.name, 'gold', goldGate.existingGold - 50, campaignName);
        setRuntimeValue(playerStats.name, 'poisonDoses', max, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Brew Poison',
            description: `${playerStats.name} brewed poison doses using a Poisoner's Kit, expending 50 GP and 1 hour. Doses: ${max}/${max}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[charSpecialActions:log-error]", e); });
        const html = `<b>Brew Poison</b><br/>Brewed ${max - current} poison dose${max - current !== 1 ? 's' : ''} using a Poisoner's Kit (50 GP, 1 hour). Poison Doses: ${max}/${max}.<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
    }, [cannotAct, hasPoisonerFeat, poisonDoses, poisonDosesMax, campaignName, setPopupHtml, playerStats.inventory, playerStats.name]);
    return { handleBrewPoisonClick };
}

// Feature-choice prompt tables: auto.type → options list shown when no choice stored yet.
const FEATURE_CHOICE_PROMPTS = {
    defensive_tactics: ['Escape the Horde', 'Multiattack Defense'],
    hunter_prey: ['Colossus Slayer', 'Horde Breaker'],
};

// Opens the feature-choice / animal-aspect modal when the automation needs a
// choice before running. Returns true when the click was consumed.
function openChoicePromptIfNeeded(action, auto, playerStats, campaignName, h) {
    const promptOptions = FEATURE_CHOICE_PROMPTS[auto?.type];
    if (promptOptions) {
        const optionKey = `_${action.name.replace(/\s+/g, '_')}_choice`;
        const chosenOption = getRuntimeValue(playerStats.name, optionKey, campaignName);
        if (!chosenOption) {
            h.setFeatureChoiceModal({ action, options: promptOptions, optionKey });
            return true;
        }
        return false;
    }
    if (auto?.type === 'damage_bonus' && auto.options?.length > 0 && auto.options.every(o => typeof o === 'string')) {
        const optionKey = `_${action.name.replace(/\s+/g, '_')}_option`;
        h.setFeatureChoiceModal({ action, options: auto.options, optionKey });
        return true;
    }
    if (auto?.type === 'animal_aspect') {
        const alreadyUsed = getRuntimeValue(playerStats.name, 'aspectOfTheWildsUsedThisRest', campaignName);
        if (alreadyUsed) {
            const html = `<b>Aspect of the Wilds</b><br/>Already chosen this rest. It can be changed after a Long Rest.<br/><span class="dice-roll-hint">click to dismiss</span>`;
            h.setPopupHtml(html);
            return true;
        }
        h.setAspectOfTheWildsModal(true);
        return true;
    }
    return false;
}

// Simple click delegations keyed on automation type. Returns true when consumed.
const AUTOMATION_CLICK_DELEGATES = [
    { match: (auto) => auto?.type === 'passive_rule' && auto?.effect === 'bonus_healing', run: (h) => h.handleReplenishingMealClick() },
    { match: (auto) => auto?.type === 'temp_hp_buff' && auto?.craftCount, run: (h) => h.handleBolsteringTreatsClick() },
    { match: (auto) => auto?.type === 'brew_poison', run: (h) => h.handleBrewPoisonClick() },
    // CLA-226: the swap UI lives in the Short Rest modal — open it (CharSummary listens).
    { match: (auto) => auto?.type === 'memorize_spell', run: () => window.dispatchEvent(new CustomEvent('open-short-rest')) },
    // SP-103: unpaid shapechange chooser reopen (free RAW form change).
    { match: (auto) => auto?.type === 'shapechange_form_change', run: (h) => h.handleShapeShiftClick() },
];

function delegateAutomationClick(auto, h) {
    const delegate = AUTOMATION_CLICK_DELEGATES.find(d => d.match(auto));
    if (!delegate) return false;
    delegate.run(h);
    return true;
}

function usePerformanceSongHandlers({ bolsteringPerformanceModal, setBolsteringPerformanceModal, encouragingSongModal, setEncouragingSongModal, setPopupHtml }) {
    // Skip commit-face latch (fixpass#561 — #526 restInFlightRef idiom): the
    // picker's Skip lane calls onSkip RAW (zero-write-dismiss law), but this
    // onSkip IS a commit face — skipEncouragingSong writes the ability_use
    // "skipped using X" audit row. Claimed SYNCHRONOUSLY before the await, so
    // a same-tick raw double-dispatch or a re-press inside the addEntry POST
    // window stands down; the state-flag-only guard is re-entered by the
    // second press (stale closure: the clear lands only AFTER the await, so
    // the picker is still mounted and the captured guard value still truthy
    // — a double skip duplicates the audit row). #519 reject-trace: nothing
    // in the awaited chain can reject (addEntry is inline-.catch'd, the popup
    // build is synchronous), so the release at settle is unconditional — no
    // stranding, and the next opened picker skips again (a second skip is a
    // second, deliberate use).
    const encouragingSongSkipInFlightRef = useRef(false);
    const handleBolsteringPerformanceConfirm = useCallback(async (selectedTargets) => {
        if (!bolsteringPerformanceModal) return;
        const result = await confirmBolsteringPerformance(
            bolsteringPerformanceModal.action,
            bolsteringPerformanceModal.playerStats,
            bolsteringPerformanceModal.campaignName,
            selectedTargets,
            bolsteringPerformanceModal.tempHp
        );
        showPayloadPopup(result, setPopupHtml);
        setBolsteringPerformanceModal(null);
    }, [bolsteringPerformanceModal, setPopupHtml, setBolsteringPerformanceModal]);
    const handleEncouragingSongConfirm = useCallback(async (selectedTargets) => {
        if (!encouragingSongModal) return;
        const result = await confirmEncouragingSong(
            encouragingSongModal.action,
            encouragingSongModal.playerStats,
            encouragingSongModal.campaignName,
            selectedTargets
        );
        showPayloadPopup(result, setPopupHtml);
        setEncouragingSongModal(null);
    }, [encouragingSongModal, setPopupHtml, setEncouragingSongModal]);
    const handleEncouragingSongSkip = useCallback(async () => {
        if (!encouragingSongModal) return;
        if (encouragingSongSkipInFlightRef.current) return;
        encouragingSongSkipInFlightRef.current = true;
        const result = await skipEncouragingSong(
            encouragingSongModal.action,
            encouragingSongModal.playerStats,
            encouragingSongModal.campaignName
        );
        showPayloadPopup(result, setPopupHtml);
        setEncouragingSongModal(null);
        encouragingSongSkipInFlightRef.current = false; // settle releases the latch
    }, [encouragingSongModal, setPopupHtml, setEncouragingSongModal]);
    return { handleBolsteringPerformanceConfirm, handleEncouragingSongConfirm, handleEncouragingSongSkip };
}

function useLineageConfirms({ elfishLineageModal, setElfisLineageModal, gnomishLineageModal, setGnomishLineageModal, setPopupHtml }) {
    const handleElfisLineageConfirm = useCallback(async (chosenLineage, playerStats, campaignName) => {
        if (!elfishLineageModal) return;
        const result = await confirmElfisLineage(playerStats, chosenLineage, campaignName);
        showPayloadPopup(result, setPopupHtml);
        setElfisLineageModal(null);
    }, [elfishLineageModal, setPopupHtml, setElfisLineageModal]);
    const handleGnomishLineageConfirm = useCallback(async (chosenLineage, playerStats, campaignName) => {
        if (!gnomishLineageModal) return;
        const result = await confirmGnomishLineage(playerStats, chosenLineage, campaignName);
        showPayloadPopup(result, setPopupHtml);
        setGnomishLineageModal(null);
    }, [gnomishLineageModal, setPopupHtml, setGnomishLineageModal]);
    return { handleElfisLineageConfirm, handleGnomishLineageConfirm };
}

function useFeatureChoiceHandlers({ featureChoiceModal, setFeatureChoiceModal, playerStats, campaignName, setPopupHtml }) {
    const handleFeatureChoiceConfirm = useCallback(async (choice) => {
        if (!featureChoiceModal) return;
        const { action, optionKey } = featureChoiceModal;
        if (action.automation?.type === 'defensive_tactics') {
            const result = await applyChoice(playerStats, campaignName, choice);
            if (result?.type === 'popup') {
                setPopupHtml(result.payload);
            }
            setFeatureChoiceModal(null);
            return;
        }
        if (action.automation?.type === 'hunter_prey') {
            const result = await applyHunterPreyChoice(playerStats, campaignName, choice);
            if (result?.type === 'popup') {
                setPopupHtml(result.payload);
            }
            setFeatureChoiceModal(null);
            return;
        }
        setRuntimeValue(playerStats.name, optionKey, choice, campaignName);
        setFeatureChoiceModal(null);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `Chose option: ${choice}`,
        }).catch((e) => { console.error("[charSpecialActions:log-error]", e); });
        // Dead-arm census (ledger test-maintain-bugs #101, re-verified 2026-10-23):
        // the former 'Short Rest or Long Rest' ternary arm was unreachable — the only
        // paths into this fall-through are FEATURE_CHOICE_PROMPTS (defensive_tactics
        // and hunter_prey, which early-return above with their ranger handler's own
        // rest-message payload: defensiveTacticsHandler.js:51, hunterPreyHandler.js:57)
        // and damage_bonus string-options (openChoicePromptIfNeeded). Actions reaching
        // here are always damage_bonus, so only the generic hint can ever render.
        const html = `<b>${action.name}</b><br/>Option chosen: <b>${choice}</b>. This choice can be changed by clicking the feature again.`;
        setPopupHtml(html);
    }, [featureChoiceModal, playerStats, campaignName, setPopupHtml, setFeatureChoiceModal]);
    const handleFeatureChoiceSkip = useCallback(() => {
        setFeatureChoiceModal(null);
    }, [setFeatureChoiceModal]);
    return { handleFeatureChoiceConfirm, handleFeatureChoiceSkip };
}

const ASPECT_EFFECTS = {
    Owl: 'darkvision_aspect',
    Panther: 'climb_speed_aspect',
    Salmon: 'swim_speed_aspect',
};

function useAspectOfTheWildsHandlers({ setAspectOfTheWildsModal, playerStats, campaignName, setPopupHtml }) {
    const handleAspectOfTheWildsConfirm = useCallback(async (choice) => {
        const existingBuffs = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
        const currentBuffs = Array.isArray(existingBuffs) ? [...existingBuffs] : [];
        const aspectBuff = {
            name: 'Aspect of the Wilds',
            effect: ASPECT_EFFECTS[choice] || ASPECT_EFFECTS.Salmon,
            duration: 'infinite',
            optionName: choice,
        };
        const aspectBuffIndex = currentBuffs.findIndex(b => b.name === 'Aspect of the Wilds');
        if (aspectBuffIndex !== -1) {
            currentBuffs[aspectBuffIndex] = aspectBuff;
        } else {
            currentBuffs.push(aspectBuff);
        }
        setRuntimeValue(playerStats.name, 'activeBuffs', currentBuffs, campaignName);
        setRuntimeValue(playerStats.name, 'aspectOfTheWildsOption', choice, campaignName);
        setRuntimeValue(playerStats.name, 'aspectOfTheWildsUsedThisRest', true, campaignName);
        setAspectOfTheWildsModal(null);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Aspect of the Wilds',
            description: `Chose ${choice} aspect`,
        }).catch((e) => { console.error("[charSpecialActions:log-error]", e); });
        const descriptions = {
            Owl: 'Darkvision 60 ft.',
            Panther: 'Climb speed equal to walking speed',
            Salmon: 'Swim speed equal to walking speed',
        };
        const html = `<b>Aspect of the Wilds</b><br/>Chose <b>${choice}</b>: ${descriptions[choice]}<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
    }, [playerStats, campaignName, setPopupHtml, setAspectOfTheWildsModal]);
    const handleAspectOfTheWildsSkip = useCallback(() => {
        setAspectOfTheWildsModal(null);
    }, [setAspectOfTheWildsModal]);
    return { handleAspectOfTheWildsConfirm, handleAspectOfTheWildsSkip };
}

// Lane-level in-flight latch for the moonlight-step slot-fallback confirm on
// THIS host (fixpass#558 follow-on 3 — the SECOND host of the #546
// double-consume class; the first host's carrier is InlineChoiceModals.jsx's
// moonlightStepSlotInFlight, the #520 M5 idiom). The grid's
// MoonlightStepFallbackBlock "Yes, Consume Slot" (CharSpecialActionsModals.jsx)
// rides handleMoonlightStepFallbackConfirm below, which is UNMOUNT-FIRST
// (setMoonlightStepFallback(null) clears the lane, THEN awaits confirmTeleport)
// behind a nullish guard on the closure state — the same-tick window between
// the press and React's unmount flush leaves the button rendered and unlatched,
// so a double-press re-enters confirmTeleport against the stale closure and
// DOUBLE-CONSUMES a spell slot (consumeSpellSlot decrements the runtime store
// synchronously per dispatch). The carrier cannot be a component ref: the
// lane's state object IS the per-lane-instance key — a re-render during the
// await still reads the SAME object (the clear has not flushed), so every
// generation of the button sees the claim; the next fallback popup builds a
// FRESH payload object, free by construction. The entry is deleted on settle
// (finally) so the set never accumulates (#510-#512 honest-unlatch law). HOLDS
// — no catch-release leg (#519 per-member assessment): confirmTeleport CAN
// reject (resolveTarget / applyTeleportTokenMove / applySharedMoonlight
// awaits), but the host unmounts this modal BEFORE the dispatch call and never
// re-renders it — a reject settles only after this instance is gone, so no
// observable settle exists to release against (#528), and a new popup is a new
// key.
const moonlightStepSlotInFlight = new WeakSet();

// Lane-level in-flight latch for the Stride of the Elements confirm on THIS
// host (fixpass#570 — the #526 audit-dup residual filed from the fixpass#568
// follow-on 1 census). handleStrideConfirm below is UNMOUNT-FIRST
// (setStrideModal(null) clears the lane BEFORE the awaits) behind a nullish
// guard on the closure state — the same-tick window between the press and
// React's unmount flush leaves the face rendered and unlatched, so a double-
// confirm re-enters against the stale closure and both dispatches pass the
// guard. The commit is an idempotent BUFF MERGE (a same-option re-press maps
// onto the existing entry — NOT a decrement, so this is OUTSIDE the #546
// double-consume class), but the ability_use audit row is written per
// dispatch: a same-tick double-confirm writes a DUPLICATE audit row (the
// #526 audit-dup class — cosmetic; the real-user window is closed by the host
// unmount + React 19 discrete flush, but the program's standard regression
// shape treats the same-tick window as real exposure per the #526/#561/#564
// precedents). The carrier is the #568 lane-keyed WeakSet shape: the lane's
// state object IS the per-lane-instance key — a re-render during the await
// still reads the SAME object, so every generation of the callback sees the
// claim; a fresh modal open builds a FRESH payload object
// (strideOfTheElementsHandler.js:32), free by construction — so a second
// DELIBERATE use during the first's await is its own lane and is NOT
// conflated (contrast a plain boolean ref, #561's shape, which would wedge a
// concurrent second lane).
// The entry is deleted on settle (finally) so the set never accumulates
// (#510-#512 honest-unlatch law). HOLDS — no catch-release leg (#519 per-
// member assessment): setRuntimeValue CAN reject (fetch), but the host
// unmounts this modal BEFORE the dispatch and never re-renders it — a reject
// settles only after this instance is gone, so no observable settle exists to
// release against (#528); the finally delete is hygiene, never a retry face.
const strideConfirmInFlight = new WeakSet();

function useStrideMovementHandlers({ strideModal, setStrideModal, moonlightStepFallback, setMoonlightStepFallback, setPopupHtml }) {
    const handleStrideConfirm = useCallback(async (optionName, buffEntry) => {
        if (!strideModal) return;
        const { action, playerStats: modalPlayerStats, campaignName: modalCampaign } = strideModal;
        // fixpass#570: the guard above reads the CLOSURE state and the clear
        // below is unmount-first — a same-tick double-confirm re-enters
        // against the stale closure (the clear has not flushed) and both
        // dispatches pass. The lane-keyed WeakSet claim, set synchronously
        // before the await, is the only guard in that window (census +
        // reject-trace at the declaration above).
        if (strideConfirmInFlight.has(strideModal)) return;
        strideConfirmInFlight.add(strideModal);
        try {
            setStrideModal(null);
            const stored = getRuntimeValue(modalPlayerStats.name, 'activeBuffs', modalCampaign);
            const activeBuffs = Array.isArray(stored) ? stored : [];
            const existingStride = activeBuffs.find(b => b.name === 'Stride of the Elements');
            const newBuffs = existingStride
                ? activeBuffs.map(b => b.name === 'Stride of the Elements' ? { ...b, ...buffEntry } : b)
                : [...activeBuffs, { name: 'Stride of the Elements', ...buffEntry }];
            await setRuntimeValue(modalPlayerStats.name, 'activeBuffs', newBuffs, modalCampaign);
            const descriptions = {
                'Ice Walk': 'You can walk across and climb icy or wet surfaces without needing to make an Ability Check. You ignore difficult terrain that is composed of ice or snow.',
                '+10 Speed': 'Your Speed increases by 10 feet.',
                'Fly Speed': 'You gain a Fly Speed equal to your Speed.',
                'Teleport 30 ft': 'You can teleport up to 30 ft to an unoccupied space you can see.',
            };
            const description = `Chose ${optionName}: ${descriptions[optionName] || optionName}`;
            await addEntry(modalCampaign, {
                type: 'ability_use',
                characterName: modalPlayerStats.name,
                abilityName: action.name,
                description,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[StrideOfTheElements] Error logging:', e); });
            const html = `<b>${action.name}</b><br/>Chose <strong>${optionName}</strong>. ${descriptions[optionName] || optionName}<br/><span class="dice-roll-hint">click to dismiss</span>`;
            setPopupHtml(html);
        } finally {
            strideConfirmInFlight.delete(strideModal);
        }
    }, [strideModal, setPopupHtml, setStrideModal]);
    const handleMoonlightStepFallbackConfirm = useCallback(async () => {
        if (!moonlightStepFallback) return;
        // fixpass#558 follow-on 3: the guard above reads the CLOSURE state and
        // the clear below is unmount-first — a same-tick double-press re-enters
        // against the stale closure (the clear has not flushed) and both
        // dispatches pass the guard. The lane-keyed WeakSet claim, set
        // synchronously before the await, is the only guard in that window
        // (census + reject-trace at the declaration above).
        const lane = moonlightStepFallback;
        if (moonlightStepSlotInFlight.has(lane)) return;
        moonlightStepSlotInFlight.add(lane);
        try {
            const { action, playerStats: fallbackStats, campaignName: fallbackCampaign, slotLevel } = lane;
            setMoonlightStepFallback(null);
            const res = await confirmTeleport(action, fallbackStats, fallbackCampaign, false, slotLevel);
            if (res?.type === 'popup') {
                const payload = res.payload;
                const html = `<b>${payload.name || action.name}</b><br/>${payload.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
                setPopupHtml(html);
            }
        } finally {
            moonlightStepSlotInFlight.delete(lane);
        }
    }, [moonlightStepFallback, setPopupHtml, setMoonlightStepFallback]);
    return { handleStrideConfirm, handleMoonlightStepFallbackConfirm };
}

function useCelestialResilienceHandlers({ celestialResilienceModal, setCelestialResilienceModal, setPopupHtml }) {
    const handleCelestialResilienceConfirm = useCallback(async (selectedTargets) => {
        if (!celestialResilienceModal) return;
        const { action, playerStats: modalPlayerStats, campaignName: modalCampaign, allyTempHp } = celestialResilienceModal;
        if (!selectedTargets || selectedTargets.length === 0) {
            setPopupHtml(`<b>${action.name}</b><br/>No allies selected.<br/><span class="dice-roll-hint">click to dismiss</span>`);
            setCelestialResilienceModal(null);
            return;
        }
        for (const targetName of selectedTargets) {
            await setTempHp(targetName, allyTempHp, modalCampaign);
            // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
            // digest #7): PER-TARGET grant rows — the temp_hp class stamps ONE
            // recipient per row (the summary-row shape can't carry the family's
            // stamps). The popup keeps the summary.
            await addEntry(modalCampaign, {
                type: 'temp_hp',
                targetName,
                amount: allyTempHp,
                sourceName: action.name,
                description: `${modalPlayerStats.name} grants ${allyTempHp} temporary hit points to ${targetName}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[celestialResilience] Error logging:', e); });
        }
        const html = `<b>${action.name}</b><br/>Granted ${allyTempHp} temporary hit points to ${selectedTargets.join(', ')}.<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
        setCelestialResilienceModal(null);
    }, [celestialResilienceModal, setPopupHtml, setCelestialResilienceModal]);
    const handleCelestialResilienceSkip = useCallback(() => {
        if (!celestialResilienceModal) return;
        const { action } = celestialResilienceModal;
        setPopupHtml(`<b>${action.name}</b><br/>No allies selected.<br/><span class="dice-roll-hint">click to dismiss</span>`);
        setCelestialResilienceModal(null);
    }, [celestialResilienceModal, setPopupHtml, setCelestialResilienceModal]);
    return { handleCelestialResilienceConfirm, handleCelestialResilienceSkip };
}

function useDestructiveStrideHandlers({ setDestructiveStrideModal, destructiveStrideTargetModal, setDestructiveStrideTargetModal, setPopupHtml }) {
    const handleDestructiveStrideConfirm = useCallback(async (result) => {
        setDestructiveStrideModal(null);
        if (result?.type === 'modal' && result.modalName === 'destructiveStrideTarget') {
            setDestructiveStrideTargetModal(result.payload);
        } else if (result?.type === 'popup') {
            const html = `<b>${result.payload?.name || 'Destructive Stride'}</b><br/>${result.payload?.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
            setPopupHtml(html);
        }
    }, [setPopupHtml, setDestructiveStrideModal, setDestructiveStrideTargetModal]);
    const handleDestructiveStrideTargetConfirm = useCallback(async (targetName) => {
        if (!destructiveStrideTargetModal) return;
        const { action, playerStats: modalPlayerStats, campaignName: modalCampaign, chosenType, martialArtsDie } = destructiveStrideTargetModal;
        setDestructiveStrideTargetModal(null);
        // CLA-113: applyTargetChoice has an OBJECT-destructure signature — the
        // positional call made every arg land in `action` (campaignName undefined →
        // getCombatSummary(undefined)=null → silent zero damage). Object shape twin
        // of the CharActionModals (host 1) call site.
        const result = await applyDestructiveStrideTargetChoice({
            action,
            playerStats: modalPlayerStats,
            campaignName: modalCampaign,
            targetName,
            chosenType,
            martialArtsDie,
        });
        if (result?.type === 'popup') {
            const html = `<b>${result.payload?.name || 'Destructive Stride'}</b><br/>${result.payload?.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
            setPopupHtml(html);
        }
    }, [destructiveStrideTargetModal, setPopupHtml, setDestructiveStrideTargetModal]);
    const handleDestructiveStrideTargetSkip = useCallback(() => {
        setDestructiveStrideTargetModal(null);
    }, [setDestructiveStrideTargetModal]);
    return { handleDestructiveStrideConfirm, handleDestructiveStrideTargetConfirm, handleDestructiveStrideTargetSkip };
}

function useWizardSpellConfirms({ signatureSpellsModal, setSignatureSpellsModal, spellMasteryModal, setSpellMasteryModal, savantModal, setSavantModal, playerStats, campaignName, setPopupHtml }) {
    const handleSignatureSpellsConfirm = useCallback(async (spell1, spell2) => {
        if (!signatureSpellsModal) return;
        const result = await onSignatureSpellsSelected(signatureSpellsModal.action, playerStats, campaignName, spell1, spell2);
        setSignatureSpellsModal(null);
        if (result?.type === 'popup') {
            const payload = result.payload;
            const html = typeof payload === 'string'
                ? payload
                : `<b><i class="fa-solid fa-magic"></i> ${payload.name || 'Signature Spells'}</b><br/>${payload.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
            setPopupHtml(html);
        }
    }, [signatureSpellsModal, playerStats, campaignName, setPopupHtml, setSignatureSpellsModal]);
    const handleSpellMasteryConfirm = useCallback(async (spell1, spell2) => {
        if (!spellMasteryModal) return;
        const result = await onSpellMasterySelected(spellMasteryModal.action, playerStats, campaignName, spell1, spell2);
        setSpellMasteryModal(null);
        if (result?.type === 'popup') {
            const payload = result.payload;
            const html = typeof payload === 'string'
                ? payload
                : `<b><i class="fa-solid fa-magic"></i> ${payload.name || 'Spell Mastery'}</b><br/>${payload.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
            setPopupHtml(html);
        }
    }, [spellMasteryModal, playerStats, campaignName, setPopupHtml, setSpellMasteryModal]);
    const handleSavantConfirm = useCallback(async (spell1, spell2) => {
        if (!savantModal) return;
        const result = await onSavantSelected({
    action: savantModal.action,
    playerStats,
    campaignName,
    spell1,
    spell2,
    school: savantModal.school,
});
        setSavantModal(null);
        if (result?.type === 'popup') {
            const payload = result.payload;
            const html = typeof payload === 'string'
                ? payload
                : `<b><i class="fa-solid fa-magic"></i> ${payload.name || savantModal.school} Savant</b><br/>${payload.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
            setPopupHtml(html);
        }
    }, [savantModal, playerStats, campaignName, setPopupHtml, setSavantModal]);
    return { handleSignatureSpellsConfirm, handleSpellMasteryConfirm, handleSavantConfirm };
}

function usePortentHandlers({ portentModal, setPortentModal, setPopupHtml }) {
    const handlePortentDieChoice = useCallback(async (chosenDie) => {
        if (!portentModal) return;
        const { action, playerStats: ps, campaignName: cn, targetName, eventType, eventData, context } = portentModal;
        try {
            const result = await applyPortentChoice({ action, playerStats: ps, campaignName: cn, targetName, eventType, eventData, context, chosenDie });
            setPortentModal(null);
            if (result?.type === 'popup') {
                const payload = result.payload;
                const html = `<b>${payload.name || 'Portent'}</b><br/>${payload.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
                setPopupHtml(html);
            }
        } catch (e) {
            console.error('[Portent] Failed to apply die choice:', e);
            setPortentModal(null);
        }
    }, [portentModal, setPopupHtml, setPortentModal]);
    const handlePortentModalClose = useCallback(() => {
        setPortentModal(null);
    }, [setPortentModal]);
    return { handlePortentDieChoice, handlePortentModalClose };
}

function useEpitomeHandlers({ epitomeModal, setEpitomeModal, setPopupHtml }) {
    const handleEpitomeConfirm = useCallback(async (payload) => {
        if (!epitomeModal) return;
        const { action } = epitomeModal;
        setEpitomeModal(null);
        const html = `<b>${action.name}</b><br/>${payload?.description || 'Elemental Epitome activated.'}<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
    }, [epitomeModal, setPopupHtml, setEpitomeModal]);
    const handleEpitomeClose = useCallback(() => {
        setEpitomeModal(null);
    }, [setEpitomeModal]);
    return { handleEpitomeConfirm, handleEpitomeClose };
}

// #38 (owner-ordered W-BUILDS resume-wiring): hoisted OUT of the CharSpecialActions
// body — the component sits at the max-statements ceiling, so the damage-seam
// wiring rides a module-level hook (the fleet hoist-out discipline, the
// CharBonusActions.jsx module-scope precedent). The LOCAL modal bag hosts this
// lane's tacticalMaster RESUME pause (the B4-8 census + the #38 trace assign the
// Riposte face): the seam routes the pause's wired payload here and the
// TacticalMasterModal host renders from it. (The CharReactions.jsx local-bag
// idiom — the seam pauses never ride a prop-controlled state.)
function useSpecialActionsDamageSeam({ playerStats, campaignName, characters, setPopupHtml }) {
    const [damageSeamModalState, setDamageSeamModalState] = useState({});
    const { rollAttack, rollDamage } = useLoggedDiceRoll(playerStats?.name, campaignName, {
        characters,
        autoDamageSource: 'char-special-actions',
        autoDamageRoll: async (autoDamage, isCrit) => {
            const { attack, ctx: ctxOverrides } = normalizeAutoDamage(autoDamage, isCrit, playerStats);
            await resolveAttackDamageStandalone(attack, ctxOverrides, { playerStats, campaignName, setPopupHtml, rollDamage, setModalState: setDamageSeamModalState });
            if (autoDamage.ripostePopup) {
                const payload = autoDamage.ripostePopup;
                const html = typeof payload === 'string'
                ? payload
                : `<b><i class="fa-solid fa-bolt"></i> ${payload.name || 'Combat Superiority'}</b><br/>${payload.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
                setPopupHtml(html);
            }
        },
    });
    return { rollAttack, rollDamage, damageSeamModalState };
}

// B2 (fixpass#1133 — EA fu1 row-economy re-route): the Warrior of the Elements
// modal family's state bag. Hoisted OUT of the CharSpecialActions body for the
// max-statements ceiling (the #38 fleet hoist-out discipline — the same reason
// useSpecialActionsDamageSeam is module-level). The EA entry is the new member:
// the start-of-turn activation modal hosted by this lane (the row left the
// bonus-action economy — MODAL_DISPATCH's elementalAttunement entry).
function useWarriorOfTheElementsModals() {
    const [strideModal, setStrideModal] = useState(null);
    const [epitomeModal, setEpitomeModal] = useState(null);
    const [elementalAttunementModal, setElementalAttunementModal] = useState(null);
    return { strideModal, setStrideModal, epitomeModal, setEpitomeModal, elementalAttunementModal, setElementalAttunementModal };
}

function CharSpecialActions({ playerStats, campaignName, cannotAct, characters, mapName, conditionAttackMode }) {
    const [teleportModal, setTeleportModal] = useState(null);
    const [moonlightStepFallback, setMoonlightStepFallback] = useState(null);
    const [signatureSpellsModal, setSignatureSpellsModal] = useState(null);
    const [spellMasteryModal, setSpellMasteryModal] = useState(null);
    const [savantModal, setSavantModal] = useState(null);
    const [weaponKindMasteryModal, setWeaponKindMasteryModal] = useState(null);
    const [weaponMasteryChoiceModal, setWeaponMasteryChoiceModal] = useState(null);
    const [resourcePoolModal, setResourcePoolModal] = useState(null);
    const [naturalRecoveryModal, setNaturalRecoveryModal] = useState(null);
    const [circleOfTheLandSpellsModal, setCircleOfTheLandSpellsModal] = useState(null);
    const [featureChoiceModal, setFeatureChoiceModal] = useState(null);
    const [aspectOfTheWildsModal, setAspectOfTheWildsModal] = useState(null);
    const [elementalAffinityModal, setElementalAffinityModal] = useState(null);
    const [wildMagicSurgeModal, setWildMagicSurgeModal] = useState(null);
    const {
        strideModal, setStrideModal,
        epitomeModal, setEpitomeModal,
        elementalAttunementModal, setElementalAttunementModal,
    } = useWarriorOfTheElementsModals();
    const [destructiveStrideModal, setDestructiveStrideModal] = useState(null);
    const [destructiveStrideTargetModal, setDestructiveStrideTargetModal] = useState(null);
    const [quiveringPalmModal, setQuiveringPalmModal] = useState(null);
    const [celestialResilienceModal, setCelestialResilienceModal] = useState(null);
    const [fiendishResilienceModal, setFiendishResilienceModal] = useState(null);
    const [fiendishLegacyModal, setFiendishLegacyModal] = useState(null);
    const [multiResistanceModal, setMultiResistanceModal] = useState(null);
    const [stepsOfTheFeyTauntModal, setStepsOfTheFeyTauntModal] = useState(null);
    const [mistyWandererModal, setMistyWandererModal] = useState(null);
    const [twinklingConstellationModal, setTwinklingConstellationModal] = useState(null);
    const [hurlThroughHellModal, setHurlThroughHellModal] = useState(null);
    const [clairvoyantCombatantModal, setClairvoyantCombatantModal] = useState(null);
    const [portentModal, setPortentModal] = useState(null);
    const [bolsteringPerformanceModal, setBolsteringPerformanceModal] = useState(null);
    const [encouragingSongModal, setEncouragingSongModal] = useState(null);
    const [elfishLineageModal, setElfisLineageModal] = useState(null);
    const [gnomishLineageModal, setGnomishLineageModal] = useState(null);
    const [feyReinforcementsModal, setFeyReinforcementsModal] = useState(null);
    const [fightingStylesMap, setFightingStylesMap] = useState(null);
    const { setPopupHtml } = useDiceRollPopup();
    // #38 — the damage-seam wiring (local modal bag + wired autoDamageRoll) is
    // hoisted into the module-level hook; the component stays at its statement cap.
    const { rollAttack, rollDamage, damageSeamModalState } = useSpecialActionsDamageSeam({ playerStats, campaignName, characters, setPopupHtml });
    const {
        combatSuperiorityModal,
        setCombatSuperiorityModal,
        handleCombatSuperiorityConfirm,
        handleCombatSuperiorityReopenSelection,
    // W-COND-OA #30 sibling: the hook's 5th arg is the options bag
    // ({ onPopupHtml, conditionAttackMode } — max-params law). The sheet's net
    // condition attack mode rides the bag verbatim (CharSheet.jsx passes
    // effectiveAttackMode as the conditionAttackMode prop — the same value
    // CharActions/CharReactions receive); the hook's dispatchAttackRollResult
    // folds it (foldConditionAttackMode — a blinded attacker's Riposte rolls
    // at disadvantage, RAW: conditions apply to ALL attack rolls, including
    // OAs/Riposte). Threading pinned by CharSpecialActions.test.jsx.
    } = useCombatSuperiorityModal(playerStats, campaignName, rollAttack, rollDamage, { onPopupHtml: setPopupHtml, conditionAttackMode });
    const {
        replenishingMealModal,
        setReplenishingMealModal,
        handleReplenishingMealClick,
        handleReplenishingMealConfirm,
    } = useReplenishingMeal(playerStats, campaignName, cannotAct, characters, setPopupHtml);
    const {
        bolsteringTreatsModal,
        setBolsteringTreatsModal,
        handleBolsteringTreatsClick,
        handleBolsteringTreatsConfirm,
    } = useBolsteringTreats(playerStats, campaignName, cannotAct, characters, setPopupHtml);
    const { handleBrewPoisonClick } = useBrewPoison(playerStats, campaignName, cannotAct, setPopupHtml);
    const {
        handleBolsteringPerformanceConfirm,
        handleEncouragingSongConfirm,
        handleEncouragingSongSkip,
    } = usePerformanceSongHandlers({ bolsteringPerformanceModal, setBolsteringPerformanceModal, encouragingSongModal, setEncouragingSongModal, setPopupHtml });
    const {
        handleElfisLineageConfirm,
        handleGnomishLineageConfirm,
    } = useLineageConfirms({ elfishLineageModal, setElfisLineageModal, gnomishLineageModal, setGnomishLineageModal, setPopupHtml });
    useEffect(() => {
        let cancelled = false;
        loadFightingStyles().then(styles => {
            if (cancelled) return;
            const map = {};
            styles.forEach(s => { map[s.name] = s; });
            setFightingStylesMap(map);
        });
        return () => { cancelled = true; };
    }, []);
    const {
        handleFeatureChoiceConfirm,
        handleFeatureChoiceSkip,
    } = useFeatureChoiceHandlers({ featureChoiceModal, setFeatureChoiceModal, playerStats, campaignName, setPopupHtml });
    const {
        handleAspectOfTheWildsConfirm,
        handleAspectOfTheWildsSkip,
    } = useAspectOfTheWildsHandlers({ setAspectOfTheWildsModal, playerStats, campaignName, setPopupHtml });
    // SP-103: reopens the shapechange chooser UNPAID while transformed (RAW free
    // form-change action). shapechangeHandler routes cs/targetEffects state and the
    // refusal face covers a row whose effect vanished mid-click.
    const shapechangeActiveEffects = useRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const isShapechanged = shapechangeActiveEffects.some(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return teTarget === playerStats?.name && te.effect === 'shapechange';
    });
    const handleShapeShiftClick = useCallback(async () => {
        // L5-001/RB-1115: cannotAct fed into the gate — blocked press pops the
        // shared reason (UI-only denial).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'special', cannotAct, setPopupHtml, source: 'shapechange' }).allowed) return;
        const action = {
            name: 'Shapechange',
            spell: { name: 'Shapechange', level: 9 },
            spellSlotLevel: null,
            metaCtx: { characters, _shapechangeFormChange: true },
        };
        const result = await runShapechangeHandler(action, playerStats, campaignName, mapName);
        if (result?.type === 'popup') setPopupHtml(result.payload);
    }, [cannotAct, characters, playerStats, campaignName, mapName, setPopupHtml]);
    const handleAutomationClick = useCallback(async (action) => {
        // L5-001/RB-1115: cannotAct fed into the gate — a blocked feature row
        // (Rage:, Use Magic Device, …) pops the shared canTakeAction reason via
        // the setPopupHtml lane (UI-only: zero handler dispatch, writes, logs).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'special', cannotAct, setPopupHtml, source: 'special-action-automation' }).allowed) return;
        const auto = action.automation;
        if (openChoicePromptIfNeeded(action, auto, playerStats, campaignName, { setFeatureChoiceModal, setPopupHtml, setAspectOfTheWildsModal })) return;
        if (delegateAutomationClick(auto, { handleReplenishingMealClick, handleBolsteringTreatsClick, handleBrewPoisonClick, handleShapeShiftClick })) return;
        const result = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (!result) return;
        // MN-002: grid previously dropped handler logEntries — flush the die
        // roll/spend logs (mirror finalizeAutomationOutcome). Handlers that log
        // directly (initiativeHandler etc.) return no logEntries: no duplicates.
        if (result.logEntries) {
            result.logEntries.forEach(entry => addEntry(campaignName, entry).catch((e) => { console.error("[charSpecialActions:log-error]", e); }));
        }
        if (result.type === 'modal') {
            dispatchModalResult(result.modalName, result.payload, {
                playerStats, campaignName,
                setTeleportModal, setSignatureSpellsModal, setSpellMasteryModal, setSavantModal,
                setCombatSuperiorityModal, setWeaponKindMasteryModal, setWeaponMasteryChoiceModal,
                setResourcePoolModal, setNaturalRecoveryModal, setCircleOfTheLandSpellsModal,
                setMoonlightStepFallback, setElementalAffinityModal, setWildMagicSurgeModal,
                setStrideModal, setEpitomeModal, setElementalAttunementModal, setDestructiveStrideModal, setDestructiveStrideTargetModal,
                setQuiveringPalmModal, setStepsOfTheFeyTauntModal, setMistyWandererModal,
                setTwinklingConstellationModal, setHurlThroughHellModal, setClairvoyantCombatantModal,
                setPortentModal, setCelestialResilienceModal, setFiendishResilienceModal,
                setMultiResistanceModal, setBolsteringPerformanceModal, setEncouragingSongModal,
                setElfisLineageModal, setGnomishLineageModal, setFeyReinforcementsModal, setFiendishLegacyModal,
            });
        } else if (result.type === 'popup') {
            setPopupHtml(buildAutomationPopupHtml(result.payload, action));
        }
    }, [playerStats, campaignName, cannotAct, mapName, characters, setCombatSuperiorityModal, setPopupHtml, handleReplenishingMealClick, handleBolsteringTreatsClick, handleBrewPoisonClick, handleShapeShiftClick, setFeyReinforcementsModal, setGnomishLineageModal, setStrideModal, setEpitomeModal, setElementalAttunementModal]);
    const {
        handleStrideConfirm,
        handleMoonlightStepFallbackConfirm,
    } = useStrideMovementHandlers({ strideModal, setStrideModal, moonlightStepFallback, setMoonlightStepFallback, setPopupHtml });
    const {
        handleCelestialResilienceConfirm,
        handleCelestialResilienceSkip,
    } = useCelestialResilienceHandlers({ celestialResilienceModal, setCelestialResilienceModal, setPopupHtml });
    const {
        handleEpitomeConfirm,
        handleEpitomeClose,
    } = useEpitomeHandlers({ epitomeModal, setEpitomeModal, setPopupHtml });
    const {
        handleDestructiveStrideConfirm,
        handleDestructiveStrideTargetConfirm,
        handleDestructiveStrideTargetSkip,
    } = useDestructiveStrideHandlers({ setDestructiveStrideModal, destructiveStrideTargetModal, setDestructiveStrideTargetModal, setPopupHtml });
    const {
        handleSignatureSpellsConfirm,
        handleSpellMasteryConfirm,
        handleSavantConfirm,
    } = useWizardSpellConfirms({ signatureSpellsModal, setSignatureSpellsModal, spellMasteryModal, setSpellMasteryModal, savantModal, setSavantModal, playerStats, campaignName, setPopupHtml });
    const {
        handlePortentDieChoice,
        handlePortentModalClose,
    } = usePortentHandlers({ portentModal, setPortentModal, setPopupHtml });
    const uniqueActions = buildUniqueSpecialActions(playerStats, fightingStylesMap);
    if (isShapechanged && !uniqueActions.find(a => a.name === SHAPE_SHIFT_ACTION.name)) {
        uniqueActions.push(SHAPE_SHIFT_ACTION);
    }
    return (
            <div className='char-special-actions'>
                <div className='sectionHeader'>Special Actions</div>
                <CharSpecialActionsModals
                teleportModal={teleportModal} setTeleportModal={setTeleportModal}
                moonlightStepFallback={moonlightStepFallback} setMoonlightStepFallback={setMoonlightStepFallback}
                signatureSpellsModal={signatureSpellsModal} setSignatureSpellsModal={setSignatureSpellsModal}
                spellMasteryModal={spellMasteryModal} setSpellMasteryModal={setSpellMasteryModal}
                savantModal={savantModal} setSavantModal={setSavantModal}
                combatSuperiorityModal={combatSuperiorityModal} setCombatSuperiorityModal={setCombatSuperiorityModal}
                weaponKindMasteryModal={weaponKindMasteryModal} setWeaponKindMasteryModal={setWeaponKindMasteryModal}
                weaponMasteryChoiceModal={weaponMasteryChoiceModal} setWeaponMasteryChoiceModal={setWeaponMasteryChoiceModal}
                resourcePoolModal={resourcePoolModal} setResourcePoolModal={setResourcePoolModal}
                naturalRecoveryModal={naturalRecoveryModal} setNaturalRecoveryModal={setNaturalRecoveryModal}
                circleOfTheLandSpellsModal={circleOfTheLandSpellsModal} setCircleOfTheLandSpellsModal={setCircleOfTheLandSpellsModal}
                elementalAffinityModal={elementalAffinityModal} setElementalAffinityModal={setElementalAffinityModal}
                wildMagicSurgeModal={wildMagicSurgeModal} setWildMagicSurgeModal={setWildMagicSurgeModal}
                strideModal={strideModal} setStrideModal={setStrideModal}
                epitomeModal={epitomeModal} setEpitomeModal={setEpitomeModal}
                destructiveStrideModal={destructiveStrideModal} setDestructiveStrideModal={setDestructiveStrideModal}
                destructiveStrideTargetModal={destructiveStrideTargetModal} setDestructiveStrideTargetModal={setDestructiveStrideTargetModal}
                quiveringPalmModal={quiveringPalmModal} setQuiveringPalmModal={setQuiveringPalmModal}
                celestialResilienceModal={celestialResilienceModal} setCelestialResilienceModal={setCelestialResilienceModal}
                fiendishResilienceModal={fiendishResilienceModal} setFiendishResilienceModal={setFiendishResilienceModal}
                multiResistanceModal={multiResistanceModal} setMultiResistanceModal={setMultiResistanceModal}
                stepsOfTheFeyTauntModal={stepsOfTheFeyTauntModal} setStepsOfTheFeyTauntModal={setStepsOfTheFeyTauntModal}
                mistyWandererModal={mistyWandererModal} setMistyWandererModal={setMistyWandererModal}
                twinklingConstellationModal={twinklingConstellationModal} setTwinklingConstellationModal={setTwinklingConstellationModal}
                hurlThroughHellModal={hurlThroughHellModal} setHurlThroughHellModal={setHurlThroughHellModal}
                clairvoyantCombatantModal={clairvoyantCombatantModal} setClairvoyantCombatantModal={setClairvoyantCombatantModal}
                portentModal={portentModal} setPortentModal={setPortentModal}
                replenishingMealModal={replenishingMealModal} setReplenishingMealModal={setReplenishingMealModal}
                bolsteringTreatsModal={bolsteringTreatsModal} setBolsteringTreatsModal={setBolsteringTreatsModal}
                bolsteringPerformanceModal={bolsteringPerformanceModal} setBolsteringPerformanceModal={setBolsteringPerformanceModal}
                encouragingSongModal={encouragingSongModal} setEncouragingSongModal={setEncouragingSongModal}
                elfishLineageModal={elfishLineageModal} setElfisLineageModal={setElfisLineageModal}
                gnomishLineageModal={gnomishLineageModal} setGnomishLineageModal={setGnomishLineageModal}
                feyReinforcementsModal={feyReinforcementsModal} setFeyReinforcementsModal={setFeyReinforcementsModal}
                fiendishLegacyModal={fiendishLegacyModal} setFiendishLegacyModal={setFiendishLegacyModal}
                featureChoiceModal={featureChoiceModal} setFeatureChoiceModal={setFeatureChoiceModal}
                aspectOfTheWildsModal={aspectOfTheWildsModal} setAspectOfTheWildsModal={setAspectOfTheWildsModal}
                playerStats={playerStats} campaignName={campaignName}
                handleMoonlightStepFallbackConfirm={handleMoonlightStepFallbackConfirm}
                handleSignatureSpellsConfirm={handleSignatureSpellsConfirm}
                handleSpellMasteryConfirm={handleSpellMasteryConfirm}
                handleSavantConfirm={handleSavantConfirm}
                handleCombatSuperiorityConfirm={handleCombatSuperiorityConfirm}
                handleCombatSuperiorityReopenSelection={handleCombatSuperiorityReopenSelection}
                handleStrideConfirm={handleStrideConfirm}
                handleEpitomeConfirm={handleEpitomeConfirm}
                handleEpitomeClose={handleEpitomeClose}
                handleDestructiveStrideConfirm={handleDestructiveStrideConfirm}
                handleDestructiveStrideTargetConfirm={handleDestructiveStrideTargetConfirm}
                handleDestructiveStrideTargetSkip={handleDestructiveStrideTargetSkip}
                handleCelestialResilienceConfirm={handleCelestialResilienceConfirm}
                handleCelestialResilienceSkip={handleCelestialResilienceSkip}
                handlePortentModalClose={handlePortentModalClose}
                handlePortentDieChoice={handlePortentDieChoice}
                handleFeatureChoiceConfirm={handleFeatureChoiceConfirm}
                handleFeatureChoiceSkip={handleFeatureChoiceSkip}
                handleAspectOfTheWildsConfirm={handleAspectOfTheWildsConfirm}
                handleAspectOfTheWildsSkip={handleAspectOfTheWildsSkip}
                handleReplenishingMealConfirm={handleReplenishingMealConfirm}
                handleBolsteringTreatsConfirm={handleBolsteringTreatsConfirm}
                handleBolsteringPerformanceConfirm={handleBolsteringPerformanceConfirm}
                handleEncouragingSongConfirm={handleEncouragingSongConfirm}
                handleEncouragingSongSkip={handleEncouragingSongSkip}
                handleElfisLineageConfirm={handleElfisLineageConfirm}
                setElfisLineageModal={setElfisLineageModal}
                handleGnomishLineageConfirm={handleGnomishLineageConfirm}
                setGnomishLineageModal={setGnomishLineageModal}
                setPopupHtml={setPopupHtml}
                />
                {damageSeamModalState.tacticalMasterPending && (
                    // #38 — the tacticalMaster RESUME pause host (the seam's
                    // buildTacticalMasterPayload rides the wired onConfirm/onClose:
                    // close + apply + resume the paused chain through the per-call
                    // resumeAttackPipeline). Whole-config spread = the owner ruling
                    // 2026-12-19 (:1121) fulfillment idiom.
                    <TacticalMasterModal {...damageSeamModalState.tacticalMasterPending} />
                )}
                {elementalAttunementModal && (
                    // B2 (fixpass#1133 — EA fu1 row-economy re-route): the
                    // book-true activation modal hosted by the specialActions
                    // lane (the row left the bonus-action economy —
                    // start-of-turn activation, PHB 2024 pp.106-107). The
                    // commit lane is the modal's own (1 FP spend + attunement
                    // flag + the {rounds:100,'combat'} clock); Activate/Cancel
                    // both ride onClose.
                    <ElementalAttunementModal
                        {...elementalAttunementModal}
                        onClose={() => setElementalAttunementModal(null)}
                    />
                )}
                {uniqueActions.map((specialAction, index) => {
                const isInteractive = isInteractiveAutomation(specialAction);
                const auto = specialAction.automation;
                const hasStringOptions = auto?.type === 'damage_bonus' && auto.options?.length > 0 && auto.options.every(o => typeof o === 'string');
                const isClickable = isInteractive || (hasStringOptions);
                return <div key={specialAction.name || `special-action-${index}`}>
                        <b className={isClickable ? "clickable" : ""} onClick={isClickable ? () => handleAutomationClick(specialAction) : undefined}>{specialAction.name}:</b> <span dangerouslySetInnerHTML={{ __html: renderMarkdownInline(specialAction.description) }}></span>
                    </div>
                })}
               </div>
           )
}
export default CharSpecialActions;
