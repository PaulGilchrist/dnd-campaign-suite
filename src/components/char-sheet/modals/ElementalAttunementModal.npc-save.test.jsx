// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
/**
 * ElementalAttunementModal — NO-NPC-EFFECT census (fixpass#1058 flip).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): this lane used to pin the
 * fabricated NPC save resolution — auto-rolled DEX/CON saves against DC, 1d10/1d8/1d6
 * damage through the resistance fold, speed-reduction condition writes and push te
 * writes ON THE NPC's store, persistAndNotify, and the processing 'roll' log content.
 * None of that exists in the book: the book-true Elemental Attunement (PHB 2024,
 * Warrior of the Elements, pp. 106-107) is a SELF-IMBUE — it targets NO creature.
 *
 * The book-true inverse, pinned here:
 *   1. the write census — Activate writes ONLY the player's own keys (the 1-FP spend +
 *      the active flag); no creature name appears in ANY store write;
 *   2. the dead-lane zero-call census — combat state is never read, no dice are rolled,
 *      no damage is applied, no save prompts are sent (the mocks stay armed as
 *      regression guards: re-adding any fabricated dependency trips these pins);
 *   3. no save listeners armed (the fabrication's save-result drain never mounts);
 *   4. the armed clock's effects touch only the player's keys + the sibling buff names.
 *
 * Ownership map (siblings, do not duplicate):
 * - .phase-flow.test.jsx — the commit writes' exact args + double-tap.
 * - .deactivation.test.jsx — the exact CLA-113 arm payload + write ORDER.
 * - .player-save.test.jsx — the player-side prompt/p Listener census.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// Dead-lane regression guards: the fabricated manifestation's dependencies. The book-true
// modal imports NONE of them — these mocks stay armed so re-introducing any read/roll/
// damage/prompt dependency trips the zero-call pins below.
vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
    setCombatSummaryCache: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(() => []),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', async (importOriginal) => ({
    ...await importOriginal(),
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 })),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as aoeService from '../../../services/rules/combat/aoeService.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import { rollExpression } from '../../../services/dice/diceRoller.js';

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';
const NPC = 'Goblin1';

const BOOK_DESCRIPTION = 'At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated condition. You gain the following benefits while this feature is active. <ul><li><b>Reach.</b> When you make an Unarmed Strike, your reach is 10 feet greater than normal, as elemental energy extends from you.</li><li><b>Elemental Strikes.</b> Whenever you hit with your Unarmed Strike, you can cause it to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its normal damage type. When you deal one of these types with it, you can also force the target to make a Strength saving throw. On a failed save, you can move the target up to 10 feet toward or away from you, as elemental energy swirls around it.</li></ul>';

const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    description: BOOK_DESCRIPTION,
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', saveDc: 'ability', saveAbility: 'WIS' }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

// A combat IS live (the mocks would serve it) — the book-true activation must not read it.
const combatFixture = Object.freeze({
    creatures: Object.freeze([
        Object.freeze({ name: NPC, type: 'monster', currentHp: 7, maxHp: 7 }),
    ]),
});

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    expirations.addExpiration.mockReset();
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    aoeService.getAffectedCreatures.mockReset().mockReturnValue([]);
    applyDamageToTarget.mockReset();
    sendSavePrompt.mockReset();
    rollExpression.mockReset().mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
});

describe('ElementalAttunementModal — activation touches no NPC', () => {

    it('Activate writes ONLY the player keys — the 1-FP spend + the active flag; no creature name in ANY store write', () => {
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 5 : null));
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // Exact write census: two writes, both the player's own keys.
        expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(runtime.setRuntimeValue).toHaveBeenNthCalledWith(1, PLAYER, 'focusPoints', 4, CAMPAIGN);
        expect(runtime.setRuntimeValue).toHaveBeenNthCalledWith(2, PLAYER, 'elementalAttunementActive', true, CAMPAIGN);
        // No write anywhere names a creature: the fabrication wrote 'activeConditions'
        // (speed_reduction) and 'push' te effects onto NPC stores — none of it exists.
        for (const call of runtime.setRuntimeValue.mock.calls) {
            expect(call[0]).toBe(PLAYER);
            expect(call[0]).not.toBe(NPC);
        }
    });

    it('the dead lanes stay dead — combat state unread, no dice rolled, no damage applied, no prompts sent', () => {
        combatData.getCombatSummary.mockReturnValue(combatFixture);
        aoeService.getAffectedCreatures.mockReturnValue([{ creature: combatFixture.creatures[0] }]);
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 5 : null));
        render(<ElementalAttunementModal {...makeProps()} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // The book-true activation is a SELF-IMBUE: it never enumerates targets, never
        // rolls a save or a damage die, never writes HP, never prompts.
        expect(combatData.getCombatSummary).not.toHaveBeenCalled();
        expect(aoeService.getAffectedCreatures).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(sendSavePrompt).not.toHaveBeenCalled();
    });

    it('no save listeners arm — the fabrication\'s save-result drain never mounts, even across the commit', () => {
        const addSpy = vi.spyOn(window, 'addEventListener');
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 5 : null));
        render(<ElementalAttunementModal {...makeProps()} />);

        expect(addSpy).not.toHaveBeenCalledWith('save-result', expect.any(Function));
        expect(addSpy).not.toHaveBeenCalledWith('save-dismissed', expect.any(Function));

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        expect(addSpy).not.toHaveBeenCalledWith('save-result', expect.any(Function));
        expect(addSpy).not.toHaveBeenCalledWith('save-dismissed', expect.any(Function));
    });

    it('the armed clock\'s effects touch only the player keys + the sibling buff names — no creature-targeted effect', () => {
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 5 : null));
        render(<ElementalAttunementModal {...makeProps()} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        const arm = expirations.addExpiration.mock.calls[0][0];
        // The clock is owner-anchored (attacker + target both the player)...
        expect(arm.attackerName).toBe(PLAYER);
        expect(arm.targetName).toBe(PLAYER);
        // ...and every effect is a player-key clear or a named sibling buff — the
        // fabrication's NPC-side effect writes (speed_reduction / push) have no analogue.
        for (const effect of arm.effects) {
            if (effect.type === 'clear_runtime_value') {
                expect(effect.creatureName).toBe(PLAYER);
            } else {
                expect(effect.type).toBe('remove_active_buff');
                expect(typeof effect.buffName).toBe('string');
            }
        }
        // No 'activeConditions' write anywhere (the speed-reduction condition lane).
        expect(runtime.setRuntimeValue.mock.calls.some(([, key]) => key === 'activeConditions')).toBe(false);
    });
});
