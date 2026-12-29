import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary, setCombatSummaryCache } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { setTempHp } from '../buffs/tempHpService.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { getMonsterSaveBonuses } from '../../../encounters/encounterToInitiative.js';
import { hasUnlimitedWildShape } from '../../../rules/features/archdruidWildShapeService.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const WILD_SHAPE_EFFECT = 'wild_shape';

function getTargetEffects() {
    const stored = getRuntimeValue('campaign', 'targetEffects');
    return stored || [];
}

function markDruidCreature(combatSummary, druidName, baseMonster) {
    if (!combatSummary?.creatures) return;
    const druidCreature = combatSummary.creatures.find(c => c.name === druidName && c.type === 'player');
    if (druidCreature) {
        druidCreature.wildShapeSource = druidName;
        druidCreature.beastIndex = baseMonster.index;
        druidCreature.beastName = baseMonster.name;
    }
}

function clearDruidCreature(combatSummary, druidName) {
    if (!combatSummary?.creatures) return;
    const druidCreature = combatSummary.creatures.find(c => c.name === druidName && c.type === 'player');
    if (druidCreature?.wildShapeSource) {
        delete druidCreature.wildShapeConSaveBonus;
        delete druidCreature.saving_throws;
        delete druidCreature.wildShapeSource;
        delete druidCreature.beastIndex;
        delete druidCreature.beastName;
        delete druidCreature.lunarFormAction;
    }
    combatSummary.creatures = combatSummary.creatures.filter(c => !(c.wildShapeSource === druidName && c.type !== 'player'));
}

export function cleanupWildShape(druidName, campaignName) {
    const combatSummary = getCombatSummary(campaignName);
    if (combatSummary) {
        clearDruidCreature(combatSummary, druidName);
        storage.set('combatSummary', combatSummary, campaignName);
        setCombatSummaryCache(combatSummary, campaignName);
    }

    const targetEffects = getTargetEffects();
    const filtered = targetEffects.filter(te => !(te.effect === WILD_SHAPE_EFFECT && te.source === druidName));
    if (filtered.length !== targetEffects.length) {
        writeTargetEffectsBucket(filtered, campaignName, true);
    }

    const activeBuffs = getRuntimeValue(druidName, 'activeBuffs') || [];
    setRuntimeValue(druidName, 'activeBuffs', activeBuffs.filter(b => b.effect !== 'shape_shift'), campaignName);

    setRuntimeValue(druidName, 'tempHp', 0, campaignName);
    setRuntimeValue(druidName, 'circleFormsAC', null, campaignName);
}

async function applyCircleOfTheMoon(combatSummary, druidName, baseMonster, druidStats, campaignName) {
    const wis = druidStats.abilities?.find(a => a.name === 'Wisdom');
    // Class A (no-fallback law) + family direct-row shape: the `?? 0` tail launders a
    // missing/corrupt Wisdom row — a MISSING row FABRICATES the 13-floor circleFormsAC
    // override (a verdict-feeding AC write: displayCreatureUtils + npcClickFormHandlers
    // consume it), and a NON-NUMERIC bonus folds NaN into that same AC write AND the
    // CON-save retrofit (wildShapeConSaveBonus / saving_throws.con.modifier). Validate-
    // first: non-finite → loud console.error + FORFEIT ALL THREE wisMod-driven writes
    // (the adjustment is refused — the base beast form rides: no circleFormsAC override,
    // so the effective-AC lane falls back to the beast's base AC; no save retrofit).
    // ZERO writes for this face, no refusal-log row (the face's own idiom — the
    // wildShapeUses guard below is console-only). Rules-true 0/negative WIS is finite
    // and folds unchanged (the healthy Moon tests own those faces).
    const wisMod = Number(wis?.bonus);
    if (!Number.isFinite(wisMod)) {
        console.error('[wildShapeCreatureBuilder] Circle of the Moon adjustments forfeited — the Wisdom modifier is missing or corrupt; the base beast form rides (no fabricated circleFormsAC / CON-save bonus):', druidName, druidStats.abilities);
        return;
    }
    const beastAC = typeof baseMonster.armor_class === 'number' ? baseMonster.armor_class : 10;
    const circleFormsAC = Math.max(beastAC, 13 + wisMod);
    setRuntimeValue(druidName, 'circleFormsAC', circleFormsAC, campaignName);

    const monsters = await loadMonsters();
    const baseMonsterData = monsters.find(m => m.index === baseMonster.index);
    if (!baseMonsterData) return;

    const beastSaves = getMonsterSaveBonuses(baseMonsterData);
    const beastConSave = beastSaves.con ?? 0;
    const druidCreature = combatSummary.creatures?.find(c => c.name === druidName && c.type === 'player');
    if (!druidCreature) return;

    druidCreature.wildShapeConSaveBonus = beastConSave + wisMod;
    const saving_throws = {};
    for (const [abbr, bonus] of Object.entries(beastSaves)) {
        saving_throws[abbr] = { modifier: bonus };
    }
    saving_throws.con.modifier = beastConSave + wisMod;
    druidCreature.saving_throws = saving_throws;

    if (druidStats.level >= 14) {
        druidCreature.lunarFormAction = {
            name: 'Lunar Form',
            damage_dice_primary: '2d10',
            damage_type_primary: 'Radiant',
            description: 'Once per turn on a hit with a Wild Shape form attack, you can deal an extra 2d10 Radiant damage to the target.',
        };
    }
}

function spendAndLogWildShapeUse(druidName, baseMonster, druidStats, campaignName) {
    // CLA-013: 5e lv20 Archdruid activations never consume a use (unlimited).
    const unlimitedWS = hasUnlimitedWildShape(druidStats);
    if (!unlimitedWS) {
        const maxWS = druidStats.class?.class_levels?.find(cl => cl.level === druidStats.level)?.wild_shape || 0;
        const currentWS = Number(getRuntimeValue(druidName, 'wildShapeUses', campaignName) ?? maxWS);
        // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
        // naturesSanctuaryHandler.js:72 / wrathOfTheSeaHandler.js:71 /
        // oceanicGiftHandler.js:123 templates — same wildShapeUses shape;
        // fixpass#842 census NaN-GATE TIER-2 FENCE M lane 9): a non-numeric
        // wildShapeUses bucket coerces to NaN through Number(), and THIS spend
        // has NO zero gate at all — the write would land NaN−1 = NaN (every
        // later `<= 0` / `< cost` comparison FALSE = infinite uses). The
        // default leg is provably finite (wild_shape || 0, coerced), so
        // non-finite can ONLY be a corrupt stored bucket. Refuse the spend
        // loudly — ZERO writes (no NaN−1, and no activation log for a refused
        // spend), NO refusal-log row (a corrupt store is NOT a uses-exhausted
        // row). Finiteness, not typeof.
        if (!Number.isFinite(currentWS)) {
            console.error('[wildShapeCreatureBuilder] Refusing Wild Shape spend — stored wildShapeUses is not a finite number:', druidName);
            return;
        }
        setRuntimeValue(druidName, 'wildShapeUses', currentWS - 1, campaignName);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: druidName,
        abilityName: 'Wild Shape',
        description: unlimitedWS
            ? `${druidName} activated Wild Shape as ${baseMonster.name} (CR ${baseMonster.challenge_rating}) — unlimited uses (Archdruid), none consumed.`
            : `${druidName} activated Wild Shape as ${baseMonster.name} (CR ${baseMonster.challenge_rating}).`,
    }).catch((e) => { console.error("[wildShapeCreatureBuilder:log-error]", e); });
}

export async function activateWildShape(druidName, baseMonster, druidStats, campaignName) {
    setRuntimeValue(druidName, 'activeConditions', [], campaignName);

    const combatSummary = await getCombatContext(campaignName) || { creatures: [] };
    clearDruidCreature(combatSummary, druidName);
    markDruidCreature(combatSummary, druidName, baseMonster);

    let amount = druidStats.level || 1;
    const isMoonDruid = druidStats.class?.major?.name === 'Circle of the Moon' || druidStats.class?.subclass?.name === 'Circle of the Moon';
    if (isMoonDruid) amount = 3 * amount;
    setTempHp(druidName, amount, campaignName);

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
    // digest #7; ruling 4.5 conversion): temp HP is neither the heal hp_change
    // family nor a bare ability_use — the form's temp-HP grant rides temp_hp
    // with the family's canonical stamps. The activation row (ability_use)
    // keeps its own event; this is the sibling grant row.
    addEntry(campaignName, {
        type: 'temp_hp',
        targetName: druidName,
        amount,
        sourceName: 'Wild Shape',
        description: `${druidName} assumes beast form and gains ${amount} temporary hit points from Wild Shape.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[wildShapeCreatureBuilder:log-error]', e); });

    if (isMoonDruid) {
        await applyCircleOfTheMoon(combatSummary, druidName, baseMonster, druidStats, campaignName);
    }

    await storage.set('combatSummary', combatSummary, campaignName);
    setCombatSummaryCache(combatSummary, campaignName);

    const targetEffects = getTargetEffects();
    const wildShapeEffect = {
        target: druidName,
        source: druidName,
        effect: WILD_SHAPE_EFFECT,
        beastName: baseMonster.name,
    };
    // New-array spread: mutating the store's array in place makes valuesEqual
    // see a===b and silently skip the POST (playbook 44d).
    const updatedTargetEffects = [
        ...targetEffects.filter(te => !(te.effect === WILD_SHAPE_EFFECT && te.target === druidName)),
        wildShapeEffect,
    ];
    writeTargetEffectsBucket(updatedTargetEffects, campaignName);

    spendAndLogWildShapeUse(druidName, baseMonster, druidStats, campaignName);

    return { name: baseMonster.name, index: baseMonster.index };
}
