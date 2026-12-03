// Regression pin for bug-blindnessdeafness-multi-select-drops-targets-and-
// freezes-stacker. The filed face: the picker accepted ANY number of ticks,
// handleApplyOverride resolved ONLY the first selection (later targets were
// silently dropped — zero prompts, zero writes, zero log rows), and because
// the real base gate is `results.length >= selected.size`, a 2-tick commit
// never reached allResolved → buttonless overlay freeze (no Done, no
// "All targets resolved.", Escape/backdrop no-op, reload-only escape).
// Unlike the sibling lanes (which mock the base), this lane mounts the REAL
// AreaEffectTargetModalBase so the completion gate and the Done button are
// pinned end-to-end, plus the maxTargets picker clamp.
import { render, screen, fireEvent, within, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import BlindnessDeafnessModal from './BlindnessDeafnessModal.jsx';

const baseCombatSummary = {
    creatures: [
        { name: 'Witch1', type: 'player' },
        { name: 'Goblin1', type: 'npc', saveBonuses: { con: 2 } },
        { name: 'Orc Warrior', type: 'npc', saveBonuses: { con: 4 } },
        { name: 'Elf Mage', type: 'player', saveBonuses: { con: 1 } },
        { name: 'Viconia', type: 'player', saveBonuses: { con: 3 } },
    ],
};

const BLENDED = { key: 'blinded', label: 'Blinded', condition: 'blinded' };
const DEAFENED = { key: 'deafened', label: 'Deafened', condition: 'deafened' };

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => 'test-guid-123'),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/spells/blindnessDeafnessHandler.js', () => ({
    handle: vi.fn(),
    getEffectOptions: vi.fn(() => [BLENDED, DEAFENED]),
}));

import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as conditionSaveService from '../../../services/combat/conditions/conditionSaveService.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import utils from '../../../services/ui/utils.js';

function makeProps(overrides = {}) {
    return {
        combatSummary: baseCombatSummary,
        attackerName: 'Witch1',
        attackerPos: null,
        saveDc: 14,
        campaignName: 'test-campaign',
        mapData: null,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Blindness/Deafness',
        rangeFeet: 120,
        ...overrides,
    };
}

// Walks the live picker: mount → effect chooser → tick names → commit CTA.
function selectEffectAndTick(ticks) {
    fireEvent.click(screen.getByRole('button', { name: /Blinded/ }));
    ticks.forEach(name => {
        const row = [...document.querySelectorAll('label.abjure-target-row')]
            .find(l => l.textContent.includes(name));
        fireEvent.click(within(row).getByRole('checkbox'));
    });
}

const selectionNote = () =>
    [...document.querySelectorAll('.sp-note')].find(n => n.textContent.includes('Targets selected'));
const allResolvedLine = () =>
    [...document.querySelectorAll('.sp-note')].find(n => n.textContent.includes('All targets resolved'));

describe('BlindnessDeafnessModal multi-target (real base)', () => {
    beforeEach(() => {
        diceRoller.rollD20.mockReturnValue(1);
        runtimeState.getRuntimeValue.mockReturnValue(null);
        utils.guid.mockReturnValue('test-guid-123');
    });

    afterEach(() => {
        cleanup();
        diceRoller.rollD20.mockReset();
        utils.guid.mockReset();
        runtimeState.getRuntimeValue.mockReset();
        runtimeState.setRuntimeValue.mockReset();
        expirations.addExpiration.mockReset();
        conditionSaveService.addCondition.mockReset();
        savePromptService.sendSavePrompt.mockReset();
        savePromptService.sendSaveResult.mockReset();
    });

    it('caps the picker at the slot-derived maxTargets and discloses (max 1) — the L2 payload face', () => {
        // Level-2 cast: the handler payload carries maxTargets: 1 (1 + (2−2)).
        render(<BlindnessDeafnessModal {...makeProps({ maxTargets: 1 })} />);
        selectEffectAndTick(['Goblin1', 'Orc Warrior']);

        // Second tick is refused by the base toggleTarget clamp: still 1/4
        // (5 board rows − the caster), copy names the cap.
        expect(selectionNote().textContent).toBe('Targets selected: 1/4 (max 1)');
        const cta = screen.getByRole('button', { name: /Blindness\/Deafness/ });
        expect(cta.textContent).toContain('(1 target)');
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
    });

    it('caps at the level-4 cap (max 3): a 4th tick is visibly refused', () => {
        // Level-4 upcast payload: maxTargets = 1 + (4−2) = 3.
        render(<BlindnessDeafnessModal {...makeProps({ maxTargets: 3 })} />);
        selectEffectAndTick(['Goblin1', 'Orc Warrior', 'Elf Mage', 'Viconia']);

        expect(selectionNote().textContent).toBe('Targets selected: 3/4 (max 3)');
        expect(screen.getByRole('button', { name: /Blindness\/Deafness/ }).textContent)
            .toContain('(3 targets)');
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
    });

    // Backlog AG 2026-12-03: the over-cap tick was a SILENT refusal. At cap
    // the un-ticked rows now render visibly disabled with a Max-N title cue,
    // the ticked row stays operable (deselect is the escape lane), and the
    // below-cap face (count copy, tickability) is unchanged.
    it('at cap disables un-ticked rows with a refusal cue, refuses the over-cap click, and deselect re-enables', () => {
        render(<BlindnessDeafnessModal {...makeProps({ maxTargets: 1 })} />);
        fireEvent.click(screen.getByRole('button', { name: /Blinded/ }));

        const rowFor = name => [...document.querySelectorAll('label.abjure-target-row')]
            .find(l => l.textContent.includes(name));

        // Below cap: every row tickable, no cue anywhere.
        expect(rowFor('Orc Warrior')).not.toHaveClass('abjure-target-disabled');
        expect(rowFor('Orc Warrior')).not.toHaveAttribute('title');

        fireEvent.click(rowFor('Goblin1').querySelector('input'));

        // At-cap face: ticked row stays fully operable, un-ticked rows dim
        // with the explanatory title (the testable refusal cue).
        expect(selectionNote().textContent).toBe('Targets selected: 1/4 (max 1)');
        expect(rowFor('Goblin1')).not.toHaveClass('abjure-target-disabled');
        expect(rowFor('Goblin1').querySelector('input')).toBeEnabled();
        const capped = rowFor('Orc Warrior');
        expect(capped).toHaveClass('abjure-target-disabled');
        expect(capped.querySelector('input')).toBeDisabled();
        expect(capped).toHaveAttribute('title', 'Max 1 target — deselect one first');

        // Refused click (checkbox AND name-span label lane) adds nothing.
        fireEvent.click(capped.querySelector('input'));
        fireEvent.click(capped.querySelector('.abjure-target-name'));
        expect(selectionNote().textContent).toBe('Targets selected: 1/4 (max 1)');

        // Deselect at cap works, and the rows return to the tickable face.
        fireEvent.click(rowFor('Goblin1').querySelector('input'));
        expect(selectionNote().textContent).toBe('Targets selected: 0/4 (max 1)');
        expect(rowFor('Orc Warrior')).not.toHaveClass('abjure-target-disabled');
        fireEvent.click(rowFor('Orc Warrior').querySelector('input'));
        expect(selectionNote().textContent).toBe('Targets selected: 1/4 (max 1)');
    });

    it('auto-resolves EVERY selected NPC and reaches All targets resolved. + Done', () => {
        diceRoller.rollD20.mockReturnValue(1); // 1+2=3 and 1+4=5 — both fail DC 14
        render(<BlindnessDeafnessModal {...makeProps({ maxTargets: 2 })} />);
        selectEffectAndTick(['Goblin1', 'Orc Warrior']);

        expect(screen.getByRole('button', { name: /Blindness\/Deafness/ }).textContent)
            .toContain('(2 targets)'); // pluralized CTA

        fireEvent.click(screen.getByRole('button', { name: /Blindness\/Deafness/ }));

        // The dropped-target face is dead: BOTH NPCs appear in the stacker.
        const stacker = document.querySelector('.sp-overlay');
        expect(stacker.textContent).toContain('Goblin1: Failed — Blinded!');
        expect(stacker.textContent).toContain('Orc Warrior: Failed — Blinded!');
        expect(allResolvedLine()).toBeTruthy();
        // Both failing saves land the full write contract…
        expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(2);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
        // …and the freeze is dead: Done renders.
        const done = within(stacker).getByRole('button', { name: 'Done' });
        expect(done).toBeTruthy();
    });

    it('queues one save prompt per selected player, resolves both, and Done closes', () => {
        let seq = 0;
        utils.guid.mockImplementation(() => `prompt-${++seq}`);
        const props = makeProps({ maxTargets: 2 });
        render(<BlindnessDeafnessModal {...props} />);
        selectEffectAndTick(['Elf Mage', 'Viconia']);

        fireEvent.click(screen.getByRole('button', { name: /Blindness\/Deafness/ }));

        // Both players are pending — the second is no longer silently dropped.
        expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(2);
        expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            promptId: 'prompt-1', targetName: 'Elf Mage', saveType: 'CON', saveDc: 14, sourceName: 'Witch1',
        }));
        expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            promptId: 'prompt-2', targetName: 'Viconia',
        }));
        const stacker = document.querySelector('.sp-overlay');
        expect(stacker.textContent).toContain('Elf Mage: Waiting for save roll...');
        expect(stacker.textContent).toContain('Viconia: Waiting for save roll...');
        expect(allResolvedLine()).toBeFalsy(); // adjudication waits indefinitely

        // Resolve the first save (success → no condition), then dismiss path
        // parity via a second resolved save (failure → condition lands).
        act(() => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'prompt-1', success: true, roll: 20, total: 21, saveBonus: 1 },
            }));
        });
        act(() => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: 'prompt-2', success: false, roll: 2, total: 5, saveBonus: 3 },
            }));
        });

        expect(stacker.textContent).toContain('Elf Mage: Saved — unaffected');
        expect(stacker.textContent).toContain('Viconia: Failed — Blinded!');
        expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(1);
        expect(conditionSaveService.addCondition).toHaveBeenCalledWith(expect.objectContaining({
            creatureName: 'Viconia', dc: 14, ability: 'CON',
        }));
        expect(allResolvedLine()).toBeTruthy();

        fireEvent.click(within(stacker).getByRole('button', { name: 'Done' }));
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });
});
