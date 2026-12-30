// bug-command-no-target-silent-slot-consumption — CommandModal popup routing.
// The handler's popup-type result (its no-target face "No target selected.
// Command has no effect.", reachable when the armed target is cleared between
// modal open and confirm) must REACH the sheet popup through the SAME
// Telekinetic-Movement sibling idiom (CharActionModals.SecondaryModals.jsx
// :795 — `if (result?.type === 'popup') setPopupHtml(result.payload)`), never
// be discarded by a bare onClose (the pre-fix defect: the cast closed
// SILENTLY). The host passes setPopupHtml the same way TashasLaughterModal
// receives it in SpellEffectModals.
//
// triggerCommand is the mocked seam (commandService.test.js owns the service's
// own contract: validate-first DC/slot guards + the handler-rejection swallow
// to null). This file pins ONLY the modal's routing face: popup → setPopupHtml
// (payload identity) + onClose; null (swallow path) → onClose, zero popup.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import CommandModal from './CommandModal.jsx';

vi.mock('../../services/rules/features/commandService.js', () => ({
    triggerCommand: vi.fn(),
}));

import * as commandService from '../../services/rules/features/commandService.js';

const baseSpell = { name: 'Command', level: 1 };
const baseMetaCtx = { spellSaveDc: 14, characters: [] };
const basePlayerStats = { name: 'AasimarTest', spellAbilities: { saveDc: 14 } };

const noTargetPopup = {
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: 'Command',
        description: 'No target selected. Command has no effect.',
    },
};

function makeProps(overrides = {}) {
    return {
        spell: baseSpell,
        metaCtx: baseMetaCtx,
        playerStats: basePlayerStats,
        campaignName: 'test-campaign',
        mapName: null,
        setPopupHtml: vi.fn(),
        onClose: vi.fn(),
        ...overrides,
    };
}

function renderModal(overrides = {}) {
    const props = makeProps(overrides);
    return { props, ...render(<CommandModal {...props} />) };
}

afterEach(() => {
    commandService.triggerCommand.mockReset();
});

describe('CommandModal — handler result routing (CLA-389 popup family)', () => {
    it('routes a popup-type handler result to setPopupHtml (payload identity) and closes — never discards it', async () => {
        commandService.triggerCommand.mockResolvedValue(noTargetPopup);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));

        await waitFor(() => expect(commandService.triggerCommand).toHaveBeenCalledTimes(1));
        // Same-object identity — the payload is forwarded verbatim, never rebuilt.
        expect(props.setPopupHtml).toHaveBeenCalledWith(noTargetPopup.payload);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    it('forwards the selected command choice and the verbatim props to triggerCommand', async () => {
        commandService.triggerCommand.mockResolvedValue(null);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('radio', { name: /Grovel/ }));
        fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));

        await waitFor(() => expect(commandService.triggerCommand).toHaveBeenCalledTimes(1));
        expect(commandService.triggerCommand).toHaveBeenCalledWith({
            spell: baseSpell,
            commandChoice: 'Grovel',
            metaCtx: baseMetaCtx,
            playerStats: basePlayerStats,
            campaignName: 'test-campaign',
            mapName: null,
        });
        // The null swallow face (commandService logs + returns null on a
        // handler rejection): the modal STAYS OPEN (pre-existing retry face —
        // unchanged by the routing fix), zero popup, zero close.
        expect(props.setPopupHtml).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
        await waitFor(() => expect(screen.getByRole('button', { name: /Cast Spell/ })).toBeEnabled());
    });

    it('defaults the choice to Approach when nothing is selected', async () => {
        commandService.triggerCommand.mockResolvedValue(null);
        renderModal();

        fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));

        await waitFor(() => expect(commandService.triggerCommand).toHaveBeenCalledTimes(1));
        expect(commandService.triggerCommand.mock.calls[0][0].commandChoice).toBe('Approach');
    });

    it('a Cast result with no popup face (undefined) keeps the modal open — zero popup, zero close', async () => {
        commandService.triggerCommand.mockResolvedValue(undefined);
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));

        await waitFor(() => expect(commandService.triggerCommand).toHaveBeenCalledTimes(1));
        expect(props.setPopupHtml).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
        await waitFor(() => expect(screen.getByRole('button', { name: /Cast Spell/ })).toBeEnabled());
    });
});