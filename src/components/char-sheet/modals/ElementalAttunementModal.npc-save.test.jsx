// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:42:16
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
 * The book-true inverse, pinned here (single census):
 *   - the dead-lane zero-call census — with a live combat AND an affected-creature list
 *     on offer through the mocks, the commit reads no combat state, enumerates no
 *     targets, rolls no dice, applies no damage, and sends no save prompts (the mocks
 *     stay armed as regression guards: re-adding any fabricated dependency trips this
 *     pin), while the commit itself still lands (onClose proves a completed
 *     self-imbue, not a silent refusal — a refusal would also show zero calls).
 *
 * Ownership map (siblings, do not duplicate):
 * - .phase-flow.test.jsx — the commit writes' exact args + double-tap.
 * - .deactivation.test.jsx — the exact CLA-113 arm payload + write ORDER.
 * - .player-save.test.jsx — the player-side prompt/listener census + the exact
 *   player-only write census (no creature name in any store write).
 * - .save-dismissed.test.jsx — the dismissed-lane deadness.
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
// damage/prompt dependency trips the zero-call pin below.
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

    it('the dead lanes stay dead — with a live combat + an affected-creature list on offer, the commit reads no combat state, rolls no dice, applies no damage, sends no prompts', () => {
        // The mocks SERVE the fabricated dependencies' raw material — a live combat with
        // the NPC in it and an affected-creature list containing it — so any re-introduced
        // read/enumeration gets non-empty data and trips the zero-call pin below.
        combatData.getCombatSummary.mockReturnValue(combatFixture);
        aoeService.getAffectedCreatures.mockReturnValue([{ creature: combatFixture.creatures[0] }]);
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 5 : null));
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // The commit actually landed: the census below pins a COMPLETED self-imbue, not a
        // silent refusal (a refusal path would also show zero calls to every dependency).
        expect(props.onClose).toHaveBeenCalledTimes(1);

        // The book-true activation is a SELF-IMBUE: it never reads combat state, never
        // enumerates targets, never rolls a save or a damage die, never writes damage,
        // never prompts. The fabricated manifestation's whole dependency set stays cold.
        expect(combatData.getCombatSummary).not.toHaveBeenCalled();
        expect(aoeService.getAffectedCreatures).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(sendSavePrompt).not.toHaveBeenCalled();
    });
});
