export function buildResultMessage({ targetName, option, saveDc, saveType, success }) {
    const effectDesc = getEffectDescription(option);
    if (success) {
        return `${targetName} rolled a ${saveType} save (DC ${saveDc}): <strong>Success</strong>.<br/>No effect applied.`;
    }
    return `${targetName} rolled a ${saveType} save (DC ${saveDc}): <strong>Failure</strong>.<br/>${effectDesc} applied to ${targetName}.`;
}

function getEffectDescription(option) {
    if (option.effect === 'push_15ft') return `${option.name} — target pushed 15 ft away`;
    if (option.effect === 'prone') return `${option.name} — target gains the Prone condition`;
    return option.name;
}
