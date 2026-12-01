// @maintained-by-ai 2026-11-28
// Stuck-listener rollback leak (consolidated item 13 facet): Death Strike's
// resolveDeathStrike waited on a RAW `save-result` window listener with no
// `save-dismissed` companion — the 2026-11-05 sweep family (saveOnlyHandler,
// DivineSparkModal, StepsOfTheFeyTauntModal.waitForSaveResult) fixed every
// sibling site, these four pipeline-waiting lanes were missed. An un-rolled
// GM Dismiss (SavePromptModal.jsx broadcasts ONLY save-dismissed, never a
// save-result) stranded the damage pipeline forever AND leaked both window
// listeners. This lane pins the dismiss hygiene:
//  • resolveDeathStrike arms EXACTLY ONE save-result + ONE save-dismissed
//    companion, both under byte-identical handler identities on removal;
//  • matching save-dismissed detaches BOTH, un-strands the lane with the
//    NEUTRAL outcome (damage NOT doubled, no fabricated save_result row,
//    no delta damage leg) and leaves the shared logSaveDismissed trace;
//  • stale save-result dispatch after the dismiss is ZERO-EFFECT;
//  • mismatched promptId stays inert; a resolved save detaches the
//    companion so a trailing save-dismissed cannot log a phantom refusal.
// Happy-path save faces stay owned by useLoggedDiceRollDamage.death-strike
// and handlers/handlePlainDamage.deathStrike.test.js — harness mirrors the
// latter (same entry: createLogDamageAndShow).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    formatDamageFormula: vi.fn((formula) => formula),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(),
    processAoeNpcs: vi.fn(),
    sendAoePlayerSends: vi.fn(),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    readAoeContext: vi.fn(),
    hasPotentCantrip: vi.fn(),
    isMagicMissileImmune: vi.fn(),
    hasSoulstitchProtection: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success, _dcSuccess) => success ? Math.floor(total / 2) : total),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../../combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(),
}));

vi.mock('../../rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(),
}));

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../services/ui/logService.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

const PROMPT_ID = 'test-guid-1234';
const HIT = {
    name: 'Longsword',
    formula: '1d8+3',
    total: 8,
    rolls: [5, 3],
    modifier: 3,
    context: { targetName: 'Goblin', damageType: 'slashing' },
};

// Pass-through ledger over the two save events: exact add/remove handler
// identities plus a live-listener count. Bounded polling only (no game
// timers — AGENTS.md "No Game Timers").
let ledger;
let addSpy;
let removeSpy;

function installListenerLedger() {
    ledger = { open: 0, adds: [], removes: [] };
    const realAdd = window.addEventListener.bind(window);
    const realRemove = window.removeEventListener.bind(window);
    addSpy = vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
        if (type === 'save-result' || type === 'save-dismissed') {
            ledger.open += 1;
            ledger.adds.push({ type, fn });
        }
        return realAdd(type, fn, opts);
    });
    removeSpy = vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, opts) => {
        if (type === 'save-result' || type === 'save-dismissed') {
            ledger.open -= 1;
            ledger.removes.push({ type, fn });
        }
        return realRemove(type, fn, opts);
    });
}

async function waitForArm() {
    for (let i = 0; i < 50 && ledger.adds.length < 2; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
}

function expectSymmetricPair() {
    // Every armed handler is removed under its OWN identity, one-for-one.
    expect(ledger.adds.map((a) => a.type).sort()).toEqual(['save-dismissed', 'save-result']);
    for (const { type, fn } of ledger.adds) {
        expect(ledger.removes.some((r) => r.type === type && r.fn === fn)).toBe(true);
    }
    expect(ledger.removes).toHaveLength(ledger.adds.length);
    expect(ledger.open).toBe(0);
}

const dispatch = (type, detail) => window.dispatchEvent(new CustomEvent(type, { detail }));

describe('Death Strike waitForSaveResult — save-dismissed detach', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        characters: [{ name: 'TestFighter' }, { name: 'Goblin' }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    beforeEach(() => {
        getRuntimeValue.mockReset().mockReturnValue(null);
        loadCombatSummary.mockReset().mockResolvedValue({
            creatures: [{ name: 'Goblin', type: 'npc', ac: 12, currentHp: 10, maxHp: 10 }],
        });
        applyDamageToTarget.mockReset().mockReturnValue({ finalDamage: 8, newHp: 5, damageReduced: false });
        addEntry.mockClear();
        deps.logEntry.mockClear();
        deps.setPopupHtml.mockClear();
        getRuntimeValue.mockImplementation((key, prop) =>
            (key === 'campaign' && prop === 'targetEffects')
                ? [{ effect: 'death_strike', target: 'Goblin', saveDc: 15, saveType: 'CON' }]
                : null);
        installListenerLedger();
    });

    afterEach(() => {
        addSpy.mockRestore();
        removeSpy.mockRestore();
    });

    const refusalRows = () => addEntry.mock.calls
        .map((call) => call[1])
        .filter((entry) => entry?.automationType === 'save_dismissed');

    const saveVerdictRows = () => deps.logEntry.mock.calls
        .map((call) => call[0])
        .filter((entry) => entry?.type === 'save_result' || entry?.note === 'death_strike_double_delta');

    it('arms exactly ONE save-result + ONE save-dismissed companion for the prompt', async () => {
        const run = createLogDamageAndShow(deps)(HIT);
        await waitForArm();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Goblin' });
        await run;

        expectSymmetricPair();
    });

    it('matching save-dismissed detaches BOTH, un-strands the lane with the NEUTRAL outcome, and leaves only the honest refusal row', async () => {
        const run = createLogDamageAndShow(deps)(HIT);
        await waitForArm();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Goblin' });
        await run; // must settle — pre-fix this hung forever

        expectSymmetricPair();
        // Neutral: base damage leg only, never the CLA-080 doubling delta leg.
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        // No fabricated save verdict, only the shared save_dismissed trace.
        expect(saveVerdictRows()).toHaveLength(0);
        expect(refusalRows()).toHaveLength(1);
        expect(refusalRows()[0]).toMatchObject({
            automationDetail: 'save_dismissed',
            characterName: 'TestFighter',
            targetName: 'Goblin',
            saveDc: 15,
            saveType: 'CON',
            abilityName: 'Death Strike',
        });
    });

    it('a stale save-result after the dismiss is ZERO-EFFECT (no delta leg, no second row)', async () => {
        const run = createLogDamageAndShow(deps)(HIT);
        await waitForArm();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Goblin' });
        await run;

        dispatch('save-result', { promptId: PROMPT_ID, success: false, roll: 4, total: 6, saveBonus: 2, rawRolls: [4] });
        await new Promise((resolve) => setTimeout(resolve, 5));

        expect(ledger.open).toBe(0);
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(saveVerdictRows()).toHaveLength(0);
        expect(refusalRows()).toHaveLength(1);
    });

    it('save-dismissed for a different promptId stays inert; the real save still resolves and detaches the companion', async () => {
        const run = createLogDamageAndShow(deps)(HIT);
        await waitForArm();
        dispatch('save-dismissed', { promptId: 'someone-else', targetName: 'Goblin' });
        expect(ledger.open).toBe(2); // still armed — mismatch guard

        dispatch('save-result', { promptId: PROMPT_ID, success: true, roll: 18, total: 21, saveBonus: 3, rawRolls: [18] });
        await run;
        expectSymmetricPair();

        // Trailing dismiss after a resolved save: phantom refusal impossible.
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Goblin' });
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect(refusalRows()).toHaveLength(0);
    });
});
