function resolveTempBuffUsesMax(auto, playerStats) {
    if (auto.uses === 'proficiency_bonus') return playerStats.proficiency || 0;
    if (typeof auto.uses !== 'string' || !auto.uses.endsWith('_level')) return auto.uses || null;
    const className = auto.uses.replace('_level', '');
    if (playerStats.class?.name?.toLowerCase() === className) return playerStats.level;
    return playerStats.class?.levels || playerStats.level || 0;
}

function pickDefault(auto, key, fallback) {
    return auto[key] || fallback;
}

export const tempHandlers = {
    'temp_buff': (feature, playerStats) => {
        const auto = feature.automation
        const usesMax = resolveTempBuffUsesMax(auto, playerStats);
        return {
            type: 'temp_buff',
            name: feature.name,
            effect: pickDefault(auto, 'effect', ''),
            // BATCH-D (lane G12d, owner ruling 2026-11-30, G12c-2=A): the
            // G12c-annotated '1_minute' KEEP is KILLED — the 6 genuinely
            // durationless type=temp_buff features (Shadow Step 5e+2024,
            // Instinctive Pounce, Travel Along the Tree, Moonlight Step,
            // Adrenaline Rush, Blink Steps — disk rows author NO duration)
            // now render the ABSENT-display idiom established by G12c's trio
            // conversions (save.js/healing.js `|| ''`): no duration line.
            // A disk-authored duration always wins (pass-through leg pinned
            // in temp.test.js).
            duration: pickDefault(auto, 'duration', ''),
            action: pickDefault(auto, 'action', 'bonus_action'),
            recharge: pickDefault(auto, 'recharge', 'long_rest'),
            distance: pickDefault(auto, 'distance', ''),
            extendedDistance: pickDefault(auto, 'extendedDistance', ''),
            oncePerRage: !!auto.oncePerRage,
            bringAllies: !!auto.bringAllies,
            allyCount: pickDefault(auto, 'allyCount', 0),
            teleportRange: pickDefault(auto, 'teleportRange', ''),
            enemiesDisadvantageSaves: pickDefault(auto, 'enemies_disadvantage_saves', []),
            triggerOnRage: !!auto.triggerOnRage,
            distanceExpression: pickDefault(auto, 'distanceExpression', ''),
            casting_time: pickDefault(auto, 'casting_time', ''),
            trigger: pickDefault(auto, 'trigger', null),
            uses: pickDefault(auto, 'uses', null),
            usesMax,
            multiTarget: !!auto.multiTarget,
            targets: pickDefault(auto, 'targets', null),
            resourceCost: pickDefault(auto, 'resourceCost', ''),
            freeFirstUseAfterLongRest: !!auto.freeFirstUseAfterLongRest,
            // CLA-301: preserve options so choice-pickers (e.g. Sacred Weapon
            // Normal/Radiant damage type) reach the row handler.
            options: pickDefault(auto, 'options', []),
            hasAutomation: true
        }
    },

    'temp_hp_buff': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'temp_hp_buff',
            name: feature.name,
            // FT-046: carry the originating feat name (featBuffService tags every
            // feat feature with featName) so tempHpBuffHandler can resolve
            // featAbilityChoices keys like "Inspiring Leader-0".
            featName: feature.featName || '',
            description: feature.description || '',
            buffExpression: auto.buffExpression || '',
            range: auto.range || '60_ft',
            targets: auto.targets || 1,
            targetsExpression: auto.targetsExpression || '',
            bonusMovement: !!auto.bonusMovement,
            extraEffect: auto.extraEffect || null,
            tempHpExpression: auto.tempHpExpression || '',
            triggerOnRage: !!auto.trigger_on_rage,
            ongoingHealingExpression: auto.ongoingHealingExpression || '',
            healingStartOfTurn: !!auto.healingStartOfTurn,
            healingRange: auto.healingRange || '',
            casting_time: auto.casting_time || '1 bonus action',
            includesSelf: !!auto.includesSelf,
            multiTargetAlly: !!auto.multiTargetAlly,
            craftCount: auto.craftCount || null,
            craftTime: auto.craftTime || '',
            hasAutomation: true
        }
    },

    'sacred_weapon': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'temp_buff',
            name: feature.name,
            effect: 'sacred_weapon',
            // G6d kill (lane G12c): '10_minutes' fallback dead — the only
            // Sacred Weapon disk row (2024 classes.json, type temp_buff +
            // effect sacred_weapon) authors '10_minutes', and no disk row
            // carries type 'sacred_weapon' at all (arm is fixture-only);
            // absent renders ''.
            duration: auto.duration || '',
            resourceCost: auto.resourceCost || '',
            options: auto.options || [],
            casting_time: auto.casting_time || '',
            hasAutomation: true
        }
    },

    'avenging_angel': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'temp_buff',
            name: feature.name,
            effect: auto.effect || 'avenging_angel',
            // G6d kill (lane G12a, no-fallbacks law): the '10_minutes' fallback laundered
            // the RETIRED pre-W15 5e byte — 5e Avenging Angel authors '1_hour' on disk
            // (W15 cold migration), 2024 authors '10_minutes'; per-ruleset bytes mean no
            // single default is honest. Both rows author a duration, so this is latent-
            // dead; absent renders '' (save.js/healing.js absent-display idiom).
            duration: auto.duration || '',
            action: auto.action || 'bonus_action',
            flySpeed: auto.flySpeed || 60,
            hover: !!auto.hover,
            auraRange: auto.auraRange || 'aura_of_protection',
            saveType: auto.saveType || 'WIS',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row to the save-DC lane as 0 (buildSaveDc contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            hasAutomation: true
        }
    },

    'holy_nimbus': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'holy_nimbus',
            name: feature.name,
            // G6d kill (lane G12c): disk authors duration in BOTH rulesets —
            // fallback dead; '' on absent. BATCH-D (G12c-1=A 2026-11-30) closed
            // the quoted data-drift ticket: 5e classes.json holy_nimbus byte
            // flipped '10_minutes' → '1_minute' (row prose 'For 1 minute' + SRD);
            // 2024 twin stays '10_minutes'. This arm reads the per-ruleset byte.
            duration: auto.duration || '',
            casting_time: auto.casting_time || '1_bonus_action',
            resourceCost: auto.resourceCost || '',
            hasAutomation: true
        }
    },

    'cloak_of_shadows': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'cloak_of_shadows',
            name: feature.name,
            effect: auto.effect || '',
            // G6d kill (lane G12c): 2024 classes.json Cloak of Shadows
            // authors '1_minute' (5e twin is type temp_buff, separate arm) —
            // fallback dead; '' on absent.
            duration: auto.duration || '',
            hasAutomation: true
        }
    },

    'peerless_athlete': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'peerless_athlete',
            name: feature.name,
            // G6d kill (lane G12c): 2024 classes.json Peerless Athlete
            // authors '1_hour' — fallback dead; '' on absent.
            duration: auto.duration || '',
            casting_time: auto.casting_time || '1_bonus_action',
            resourceCost: auto.resourceCost || 'channel_divinity',
            hasAutomation: true
        }
    },

    'dragon_wings': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'dragon_wings',
            name: feature.name,
            action: auto.action || 'bonus_action',
            // G6d kill (lane G12c): Dragon Wings authors '1_hour' on disk in
            // BOTH rulesets (5e + 2024 classes.json) — fallback dead; '' on
            // absent.
            duration: auto.duration || '',
            flySpeed: auto.flySpeed || 60,
            hover: auto.hover || false,
            uses: auto.uses ?? 1,
            recharge: auto.recharge || 'long_rest',
            resourceCost: auto.resourceCost || '',
            restoreCost: auto.restoreCost || 3,
            hasAutomation: true
        }
    },

    'revelation_in_flesh': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'revelation_in_flesh',
            name: feature.name,
            options: auto.options || [],
            // G6d kill (lane G12c): 2024 classes.json Revelation in Flesh
            // authors '10_minutes' — fallback dead; '' on absent.
            duration: auto.duration || '',
            action: auto.action || 'bonus_action',
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'living_legend': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'living_legend',
            name: feature.name,
            // G6d kill (lane G12c): 2024 classes.json Living Legend authors
            // '10_minutes' — fallback dead; '' on absent.
            duration: auto.duration || '',
            casting_time: auto.casting_time || '1 bonus action',
            unerringStrikeTrigger: auto.unerring_strike_trigger || 'attack_miss',
            unerringStrikeOncePerTurn: !!auto.unerring_strike_once_per_turn,
            saveRerollTarget: auto.save_reroll_target || 'saving_throw',
            charismaCheckAdvantage: !!auto.charisma_check_advantage,
            hasAutomation: true
        }
    },

    'holy_aura': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'holy_aura',
            name: feature.name,
            // G6d kill (lane G12c): Holy Aura authors 'Concentration, up to 1
            // minute' on disk in BOTH rulesets (5e + 2024 spells.json) —
            // fallback dead; '' on absent.
            duration: auto.duration || '',
            auraRange: auto.auraRange || 30,
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'elder_champion': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'elder_champion',
            name: feature.name,
            // G6d kill (lane G12c): 2024 classes.json Elder Champion authors
            // '1_minute' — fallback dead; '' on absent.
            duration: auto.duration || '',
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'dark_ones_blessing': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'dark_ones_blessing',
            name: feature.name,
            tempHpExpression: auto.tempHpExpression || '',
            range: auto.range || '10_ft',
            hasAutomation: true
        }
    },

    'large_form': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'large_form',
            name: feature.name,
            // G6d kill (lane G12c): 2024 races.json Large Form authors
            // '10_minutes' — fallback dead; '' on absent.
            duration: auto.duration || '',
            casting_time: auto.casting_time || '1_bonus_action',
            resourceCost: auto.resourceCost || 'long_rest',
            hasAutomation: true
        }
    }
}
