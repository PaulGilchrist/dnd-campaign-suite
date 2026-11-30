import { evaluateAutoExpression } from '../automationExpressions.js'

const CONSTELLATION_OPTIONS = ['Archer', 'Chalice', 'Dragon'];

export const starryHandlers = {
    'starry_form': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'starry_form',
            name: feature.name,
            effect: auto.effect || 'starry_form',
            // Q8 (owner ruling 2026-11-29): default reconciled '1_minute' →
            // '10_minutes' to match the migrated disk row (2024 classes.json
            // Starry Form automation.duration). This byte FEEDS
            // starryFormHandler's ceiling-clock derivation — a stale
            // '1_minute' default would launder a missing/defect disk byte
            // into a fabricated 10-round clock instead of the handler's
            // loud refusal.
            duration: auto.duration || '10_minutes',
            options: auto.options || CONSTELLATION_OPTIONS,
            resourceKey: auto.resourceKey || 'starryFormUses',
            uses: auto.uses || 0,
            hasAutomation: true
        }
    },

    'cosmic_omen': (feature, playerStats) => {
        const auto = feature.automation
        let usesMax = 0;
        if (auto.uses_expression) {
            usesMax = evaluateAutoExpression(auto.uses_expression, playerStats) || 0;
        }
        return {
            type: 'cosmic_omen',
            name: feature.name,
            usesMax,
            usesRecharge: auto.recharge || 'long_rest',
            action: auto.action || 'action',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'twinkling_constellations': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'twinkling_constellations',
            name: feature.name,
            options: auto.options || CONSTELLATION_OPTIONS,
            hasAutomation: true
        }
    }
}
