// CLA-044 / dup-extraction: shared, PURE Brutal Strike grant logic for both the
// legacy sheet-attack lane (automation/contextBuilder-sync.js) and the combat
// pipeline step (combat/steps/attackRollBonuses.js). No store reads/writes, no
// logging, no randomness — callers wire up setRuntimeValue/addExpiration/addEntry.

// WM-008 family byte-shape: feet parsed from option.value token
// ("15_ft_until_start_of_next_turn") or effect key ("push_15ft") — registered
// te consumers compute te.value||10, so value MUST be numeric (MA-0995/MA-1147).
// No-fallback law (B5-13 / charter Class A — fixpass#1247 S207 batch 1): the
// retired `return fallback` launders FABRICATED a feet value for an option that
// authors no parsable token. Producer census: every live option embeds the feet
// in a token (Forceful Blow "push_15ft", Hamstring Blow "15_ft_..." —
// 2024/classes.json:409/414), so an unparsable option is corrupt-only →
// refuse loudly with null (both callers already skip a null grant — zero
// writes, the :66 unregistered-effect idiom).
function brutalStrikeFeet(option) {
    const fromValue = Number(String(option.value ?? '').match(/(\d+)/)?.[1]);
    if (Number.isFinite(fromValue)) return fromValue;
    const fromEffect = Number(String(option.effect ?? '').match(/(\d+)/)?.[1]);
    if (Number.isFinite(fromEffect)) return fromEffect;
    console.error(`[brutalStrike] option "${option.name}" authors no parsable feet token (value/effect) — refusing to fabricate a grant value (B5-13):`, option.value, option.effect);
    return null;
}

// CLA-044: resolve a Brutal Strike option to a registered te grant.
// Data-driven over ALL rider option keys (lv9 push_15ft/speed_reduction,
// lv13/17 adds disadvantage_on_next_save/next_attack_bonus).
export function brutalStrikeTeForOption(option, playerName, targetName) {
    if (option.effect === 'disadvantage_on_next_save' || option.effect === 'next_attack_bonus') {
        // No-fallback law (B5-13 — fixpass#1247 S207 batch 1, the producer-side
        // sibling of the conditionEffects next_attack_bonus fold guard): the
        // retired `|| 5` launders FABRICATED a +5 attack bonus for a corrupt
        // option — the same family as the guarded fold leg. Producer census:
        // both live Sundering Blow rows author value: 5 (2024/classes.json:581/
        // 745), so a valueless option is corrupt-only → refuse loudly with null
        // (zero writes). The disadvantage_on_next_save leg keeps `|| null` —
        // valueless BY DESIGN for that effect (its fold ignores the value).
        if (option.effect === 'next_attack_bonus') {
            const bonus = Number(option.value);
            if (!Number.isFinite(bonus) || bonus <= 0) {
                console.error(`[brutalStrike] next_attack_bonus option "${option.name}" authors no valid bonus value — refusing to fabricate one (B5-13):`, option.value);
                return null;
            }
        }
        return {
            te: {
                target: targetName,
                source: playerName,
                option: option.name,
                effect: option.effect,
                value: option.effect === 'next_attack_bonus' ? option.value : (option.value || null),
                noOpportunityAttacks: option.noOpportunityAttacks || false,
                duration: 'until_start_of_next_turn',
            },
            replace: false,
            clock: false,
        };
    }
    if (option.effect === 'speed_reduction') {
        const feet = brutalStrikeFeet(option);
        if (feet == null) return null;
        return {
            te: {
                target: targetName,
                source: playerName,
                option: option.name,
                effect: 'speed_reduction',
                value: feet,
                duration: 'until_start_of_next_turn',
            },
            // Hamstring: "only one at a time — the most recent one"
            replace: true,
            clock: true,
        };
    }
    if (String(option.effect || '').startsWith('push')) {
        // MA-0079/MA-0138 push marker te: instant, NO clock (badge residual).
        const feet = brutalStrikeFeet(option);
        if (feet == null) return null;
        return {
            te: {
                target: targetName,
                source: playerName,
                option: option.name,
                effect: 'push',
                value: feet,
                duration: 'instant',
            },
            replace: true,
            clock: false,
        };
    }
    console.error(`[brutalStrike] Unregistered Brutal Strike option effect "${option.effect}" — no grant`);
    return null;
}

// Build the campaign-log entry payload for a granted te. fix#167 single-source:
// the logged distance comes from te.value (never a hardcoded "15 feet"), so any
// data-driven variant reports honestly. Caller posts it via addEntry.
export function buildBrutalStrikeGrantEntry(option, te, playerName, targetName) {
    const description = te.effect === 'speed_reduction'
        ? `${option.name}: ${targetName} speed reduced ${te.value} ft until start of ${playerName}'s next turn`
        : te.effect === 'push'
            ? `${option.name}: ${targetName} pushed ${te.value} ft straight away (token position GM-enforced)`
            : `${option.name} applied to ${targetName}`;
    return {
        type: 'ability_use',
        characterName: playerName,
        abilityName: option.name,
        description,
        targetName,
    };
}
