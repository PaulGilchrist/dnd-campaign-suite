import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';

const SUPERIORITY_BONUS_SOURCES = [
    // Feinting Attack superiority die damage bonus
    { key: 'feintingAttackDieValue', resetKeys: [] },
    // Commander's Strike superiority die damage bonus (from ally) — MN-003:
    // label the folded die with the maneuver name ([Commander's Strike]) read
    // from the source stamp BEFORE reset, not the weapon damage type.
    { key: 'commanderStrikeBonus', resetKeys: ['commanderStrikeActive', 'commanderStrikeSource'], labelKey: 'commanderStrikeSource', fallbackLabel: "Commander's Strike" },
    // Lunging Attack superiority die damage bonus (melee hit only)
    { key: 'lungingAttackDieValue', resetKeys: [] },
    // Attack-rider maneuver superiority die damage bonus (Goading et al.)
    { key: 'attackRiderDieValue', resetKeys: [] },
];

// fixpass#1154 (S86 — #1148's S70 6a/6b ruling family, this lane's fold face).
// The retired `|| 'same_as_weapon'` tail FABRICATED the declaration token as
// the folded-die label whenever context.damageType was absent (the builder's
// '' absence idiom included) — a token is a DECLARATION, never a default.
// A DECLARED 'same_as_weapon' here has NO authored legs to resolve through
// (#1148's sameAsWeaponRiderLabel resolves a rider name / an attack-row type;
// this lane carries neither — context is the damage-roll context), so the
// token face is equally unresolvable: refusing it also retires the raw-token
// leak into player-facing formula copy (the declared-token face reaches this
// lane only through the cleave lane's own `|| 'same_as_weapon'` stamp —
// useCharActionsCleave.js:69/83, the S87 family). Explicit types ride
// VERBATIM (byte-identical to the old interpolation — the healthy face is
// unchanged; no case normalization is added). null = the caller's loud
// zero-contribution refusal (the sticky stays armed — re-armable, the #1148
// latch/uses-untouched doctrine: a spent superiority die is never consumed
// on a corrupt face).
function superiorityDieLabel(authored) {
    if (typeof authored !== 'string' || authored.trim() === '') return null;
    if (authored === 'same_as_weapon') return null;
    return authored;
}

export function applySuperiorityDamageBonuses({ characterName, campaignName, formula, total, rolls, context }) {
    let newFormula = formula;
    let newTotal = total;
    let newRolls = rolls;
    const authoredDamageType = context?.damageType;

    for (const { key, resetKeys, labelKey, fallbackLabel } of SUPERIORITY_BONUS_SOURCES) {
        const bonus = Number(getRuntimeValue(characterName, key));
        if (!(bonus > 0)) continue;
        // MN-003: read the source stamp BEFORE it is cleared so the folded die
        // logs as [Commander's Strike] instead of the weapon damage type. The
        // labelKey sources carry their OWN label system (the maneuver name) and
        // never consult the context type — they fold honestly under a typeless
        // context. The context-type sources refuse PER-SOURCE when the type is
        // unresolvable: zero contribution, zero writes, that sticky stays armed.
        const label = labelKey
            ? (getRuntimeValue(characterName, labelKey) || fallbackLabel)
            : superiorityDieLabel(authoredDamageType);
        if (label === null) {
            console.error(`[handleSuperiorityBonuses] superiority bonus "${key}" cannot fold — context carries no resolvable damage-type label (damageType absent/empty, or the same_as_weapon token which this lane has no authored legs to resolve): zero contribution, sticky untouched`);
            continue;
        }
        newFormula += ` + ${bonus} [${label}]`;
        newTotal += bonus;
        newRolls = [...newRolls, bonus];
        setRuntimeValue(characterName, key, null, campaignName);
        for (const resetKey of resetKeys) {
            setRuntimeValue(characterName, resetKey, null, campaignName);
        }
    }

    return { formula: newFormula, total: newTotal, rolls: newRolls };
}
