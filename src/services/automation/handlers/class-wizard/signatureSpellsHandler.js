import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { loadSpells } from '../../../ui/dataLoader.js';

// S164/#1201: the Signature Spells universe is CLASS-GATED by both books — the
// 2014 text picks "two 3rd-level wizard spells in your spellbook" (explicit);
// the 2024 text picks "two level 3 spells in your spellbook" (the spellbook is
// the Wizard's own book). Mirrors the wizard-chooser sibling filter (the
// SavantHandler classes?.includes('Wizard') idiom; disk casing is uniformly
// 'Wizard' in both rulesets' spells.json).
async function loadWizardLevel3Options(rules) {
    const allSpells = await loadSpells(rules || '2024');
    return allSpells.filter(s => s.level === 3 && s.classes?.includes('Wizard'));
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const playerName = playerStats.name;
    const currentSpells = getRuntimeValue(playerName, 'SignatureSpells_selection', campaignName);
    const selectedSpells = Array.isArray(currentSpells) ? currentSpells : [];

    if (!selectedSpells.length) {
        const level3Spells = await loadWizardLevel3Options(playerStats.rules);

        if (!level3Spells.length) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: 'No level 3 spells available.',
                },
            };
        }

        // Class E #1194: the optionDetails builder (with #1183's casting_time
        // guard — its disk target, the 2024 Aura of Vitality row, was stamped by
        // #1187) is RETIRED — proven zero consumers: SignatureSpellsModal
        // destructures { level3Options, selectedSpells } only. The repo's only
        // optionDetails readers are the WarMagic modals (their own payloads) and
        // saveAttackHandler.applyOptionDetails (action.automation.optionDetails —
        // data-authored, a different object graph). Do not re-add.
        return {
            type: 'modal',
            modalName: 'signatureSpells',
            payload: {
                action,
                playerStats,
                campaignName,
                level3Options: level3Spells.map(s => s.name),
                selectedSpells: [],
            },
        };
    }

    const availableSpells = [];
    for (const sn of selectedSpells) {
        const usedKey = `SignatureSpells_${sn.replace(/\s+/g, '_')}_used`;
        const used = getRuntimeValue(playerName, usedKey, campaignName);
        if (!used) {
            availableSpells.push(sn);
        }
    }

    if (availableSpells.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'All signature spells have been used. Finish a Short or Long Rest to regain them.',
                automation: action.automation,
            },
        };
    }

    // Load level 3 options for the modal (needed for the change/clear UI)
    const level3Spells = await loadWizardLevel3Options(playerStats.rules);

    return {
        type: 'modal',
        modalName: 'signatureSpells',
        payload: {
            action,
            playerStats,
            campaignName,
            level3Options: level3Spells.map(s => s.name),
            selectedSpells,
        },
    };
}

export async function onSignatureSpellsSelected(action, playerStats, campaignName, spell1, spell2) {
    const playerName = playerStats.name;

    // Clear selection
    if (!spell1 && !spell2) {
        await setRuntimeValue(playerName, 'SignatureSpells_selection', null, campaignName, true);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Signature Spells selection cleared.',
            },
        };
    }

    if (!spell1 || !spell2 || spell1 === spell2) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Two different level 3 spells must be selected.',
            },
        };
    }

    // S181/#1217: validate-first universe guard (B5-13 shape). The book universe is
    // "two 3rd-level wizard spells in your spellbook" (2014 PHB p.115) / "two level 3
    // spells in your spellbook" (2024 PHB). The modal's selects can only offer
    // loadWizardLevel3Options names, but a stale store selection (spells.json data
    // drift) or a programmatic caller can carry names OUTSIDE that universe —
    // re-confirming them must not launder them back into state. Loud + honest
    // refusal + zero writes. (The direct runtime-store write face is architectural —
    // every game-state key is client-writable by the server-first design — and is
    // NOT closable here; the consumption seams own that question.)
    const universe = (await loadWizardLevel3Options(playerStats.rules)).map(s => s.name);
    const outside = [spell1, spell2].filter(name => !universe.includes(name));
    if (outside.length) {
        console.error(`[signatureSpellsHandler] selection refused — outside the wizard level-3 universe: ${outside.join(', ')}`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Signature spells must be level 3 wizard spells from your spellbook. The selection was not saved.',
            },
        };
    }

    await setRuntimeValue(playerName, 'SignatureSpells_selection', [spell1, spell2], campaignName, true);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `Signature Spells: You can now cast <b>${spell1}</b> and <b>${spell2}</b> once at level 3 without expending a spell slot. Recharges on a Short or Long Rest.`,
            automation: action.automation,
        },
    };
}

