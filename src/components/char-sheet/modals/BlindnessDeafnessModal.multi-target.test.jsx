// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:04:55
// Regression pin for bug-blindnessdeafness-multi-select-drops-targets-and-
// freezes-stacker. The filed face: the picker accepted ANY number of ticks,
// handleApplyOverride resolved ONLY the first selection (later targets were
// silently dropped — zero prompts, zero writes, zero log rows), and because
// the real base gate is `results.length >= selected.size`, a 2-tick commit
// never reached allResolved → buttonless overlay freeze (no Done, no
// "All targets resolved.", Escape/backdrop no-op, reload-only escape).
// Unlike the sibling lanes (which mock the base), this lane mounts the REAL
// AreaEffectTargetModalBase so the completion gate and the Done button are
// pinned end-to-end.
//
// Coverage boundaries (do NOT re-add here):
//  • The picker's cap FACE — disabled un-ticked rows + Max-N title, ticked
//    row stays operable (deselect escape lane), over-cap click refusal — is
//    pinned in shared/AreaEffectTargetModalBase.utils.test.jsx (renderTarget
//    List) and shared/AreaEffectTargetModalBase.interactions.test.jsx
//    (toggleTarget clamp). This lane only pins that maxTargets is WIRED
//    through to the picker (one assertion in the cap test below).
//  • Deep write contracts (sendSaveResult payload, addCondition/addExpiration
//    shapes, log rows, consequence contract) → .handlers.test.jsx; the
//    single-prompt resolve seam → .saveResult.test.jsx; the dismissed-save
//    seam → .save-dismissed.test.jsx.

import { render, screen, fireEvent, within, act } from '@testing-library/react';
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

const targetRow = (name) =>
    [...document.querySelectorAll('label.abjure-target-row')]
        .find(l => l.textContent.includes(name));

// Walks the live picker: mount → effect chooser → tick names. Clicking the
// commit CTA is the caller's job.
function selectEffectAndTick(ticks) {
    fireEvent.click(screen.getByRole('button', { name: /Blinded/ }));
    ticks.forEach(name => {
        fireEvent.click(within(targetRow(name)).getByRole('checkbox'));
    });
}

const selectionNote = () =>
    [...document.querySelectorAll('.sp-note')].find(n => n.textContent.includes('Targets selected'));
const allResolvedLine = () =>
    [...document.querySelectorAll('.sp-note')].find(n => n.textContent.includes('All targets resolved'));

describe('BlindnessDeafnessModal multi-target (real base)', () => {
    beforeEach(() => {
        // Roll 1: every NPC save lands below DC 14 (1+2=3, 1+4=5) — the
        // failed-save face the drop-bug silently skipped.
        diceRoller.rollD20.mockReturnValue(1);
        runtimeState.getRuntimeValue.mockReturnValue(null);
        utils.guid.mockReturnValue('test-guid-123');
    });

    afterEach(() => {
        // setup.js already runs RTL cleanup() + clearActiveInstances() after
        // each test. mockReset (not clearAllMocks) so return stubs cannot
        // leak across tests.
        diceRoller.rollD20.mockReset();
        utils.guid.mockReset();
        runtimeState.getRuntimeValue.mockReset();
        runtimeState.setRuntimeValue.mockReset();
        expirations.addExpiration.mockReset();
        conditionSaveService.addCondition.mockReset();
        savePromptService.sendSavePrompt.mockReset();
        savePromptService.sendSaveResult.mockReset();
    });

    // ── Picker cap wiring (the slot-derived maxTargets payload) ──

    it.each([
        // L2 cast: the handler payload ships maxTargets 1 + (2−2) = 1.
        { maxTargets: 1, ticks: ['Goblin1', 'Orc Warrior'] },
        // L4 upcast payload: 1 + (4−2) = 3.
        { maxTargets: 3, ticks: ['Goblin1', 'Orc Warrior', 'Elf Mage', 'Viconia'] },
    ])('caps the picker at maxTargets $maxTargets: the over-cap tick is refused and disclosed, never resolved', ({ maxTargets, ticks }) => {
        render(<BlindnessDeafnessModal {...makeProps({ maxTargets })} />);
        selectEffectAndTick(ticks);

        // The final tick exceeds the cap: the base's toggleTarget clamp holds
        // the count at maxTargets (5 board rows − the caster = 4 eligible),
        // the note discloses the cap, and the CTA pluralizes off the clamped
        // count. Ticking alone never rolls.
        const selected = ticks.length - 1;
        expect(selectionNote().textContent).toBe(`Targets selected: ${selected}/4 (max ${maxTargets})`);
        expect(screen.getByRole('button', { name: /Blindness\/Deafness/ }).textContent)
            .toContain(`(${selected} target${selected === 1 ? '' : 's'})`);
        // The refused tick's row shows the capped-face cue — proof the modal
        // wires maxTargets through to the picker (the face behaviour itself
        // is pinned in the base utils lane).
        expect(targetRow(ticks[ticks.length - 1])).toHaveClass('abjure-target-disabled');
        expect(diceRoller.rollD20).not.toHaveBeenCalled();
    });

    // ── NPC lane: EVERY selected target resolves through the REAL base ──

    it('auto-resolves EVERY selected NPC and reaches All targets resolved. + Done', () => {
        render(<BlindnessDeafnessModal {...makeProps({ maxTargets: 2 })} />);
        selectEffectAndTick(['Goblin1', 'Orc Warrior']);

        expect(screen.getByRole('button', { name: /Blindness\/Deafness/ }).textContent)
            .toContain('(2 targets)'); // pluralized CTA

        fireEvent.click(screen.getByRole('button', { name: /Blindness\/Deafness/ }));

        // The dropped-target face is dead: BOTH NPCs appear in the stacker.
        const stacker = document.querySelector('.sp-overlay');
        expect(stacker.textContent).toContain('Goblin1: Failed — Blinded!');
        expect(stacker.textContent).toContain('Orc Warrior: Failed — Blinded!');
        // fix#313 recipe pin: the former style={{ marginTop: '8px' }} static on
        // the resolved note is now .blindness-deafness-resolved-note in
        // BlindnessDeafnessModal.css (computed margin identical — .sp-body p's
        // 8px 0 already supplied it).
        const resolvedNote = allResolvedLine();
        expect(resolvedNote).toBeTruthy();
        expect(resolvedNote.classList.contains('sp-note')).toBe(true);
        expect(resolvedNote.classList.contains('blindness-deafness-resolved-note')).toBe(true);
        expect(resolvedNote.getAttribute('style')).toBeNull();
        // Both failing saves land the full write contract…
        expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(2);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
        // …and the freeze is dead: Done renders.
        expect(within(stacker).getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });

    // ── Player lane: one prompt per selected player, resolved through the
    // base's window-event routing; adjudication waits indefinitely. ──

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