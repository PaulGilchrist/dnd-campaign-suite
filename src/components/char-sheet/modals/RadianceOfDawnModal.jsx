import CreatureSelectionModal from './shared/CreatureSelectionModal.jsx';

export default function RadianceOfDawnModal({
    creatureTargets,
    saveType,
    saveDc,
    damageExpression,
    damageType,
    rangeFeet,
    rules,
    onConfirm,
    onSkip,
}) {
    // The success-save clause is ruleset-dependent (fixpass#407): the 5e disk row
    // promises HALF damage on a successful save — the same split the handler's
    // dcSuccess idiom enforces (radianceOfDawnHandler.js: playerStats.rules ===
    // '2024' ? 'none' : 'half'). rulesFactory defaults a missing rules field to
    // '5e' (rulesFactory.js: playerSummary.rules || '5e'), so an undefined rules
    // legitimately renders the half clause. The 2024 row carries no half clause —
    // its face stays no-damage. Both sentences are fleet strings verbatim
    // (SaveAttackAoeModal successSaveSentence / ElementalAttunementModal).
    const successClause = rules === '2024'
        ? 'On a successful save, target takes no damage.'
        : 'On a successful save, target takes half damage.';
    return (
        <CreatureSelectionModal
            title="Radiance of the Dawn"
            icon="fa-sun"
            targets={creatureTargets}
            description={`Select creatures within ${rangeFeet} feet. Each must make a <strong>${saveType}</strong> saving throw (DC ${saveDc}).`}
            note={`On a failed save, target takes ${damageExpression} ${damageType} damage. ${successClause}`}
            confirmLabel="Channel Divinity"
            confirmIcon="fa-sun"
            onConfirm={onConfirm}
            onSkip={onSkip}
        />
    );
}
