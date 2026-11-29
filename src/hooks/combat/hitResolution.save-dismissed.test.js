// @maintained-by-ai 2026-11-28
// Stuck-listener rollback leak (consolidated item 13 facet): the Unbreakable
// Majesty CHA-save gate in hitResolution.runUnbreakableMajesty awaited a RAW
// `save-result` window listener with no `save-dismissed` companion — the
// 2026-11-05 sweep family (saveOnlyHandler, DivineSparkModal,
// StepsOfTheFeyTauntModal.waitForSaveResult) fixed every sibling site; this
// pipeline-waiting lane was missed. An un-rolled GM Dismiss (SavePromptModal
// broadcasts ONLY save-dismissed, never a save-result) stranded the attack
// pipeline forever AND leaked both window listeners. Pins (house ledger
// idiom, twin of the sanctuary/death-strike dismiss lanes):
//  • resolveHit arms exactly ONE save-result + ONE save-dismissed companion;
//  • matching save-dismissed detaches BOTH under byte-identical handler
//    identities and un-strands NEUTRAL: the attacker keeps the rolled hit
//    (nothing adjudicated cannot auto-miss them) and only the shared
//    logSaveDismissed refusal row lands — never a fabricated save verdict;
//  • stale save-result (success:false) after the dismiss is ZERO-EFFECT
//    (no "attack misses" rewrite, no second row);
//  • mismatched promptId stays inert; a resolved save detaches the companion
//    so a trailing save-dismissed cannot log a phantom refusal.
// The rolled majesty faces live in
// useLoggedDiceRollAttack.target-effects-majesty-save.test.js; this file owns
// only the dismiss path. Harness mirrors hitResolution.death-strike.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { resolveHit } from './hitResolution.js';
import { getRuntimeValue } from '../runtime/useRuntimeState.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import {
    isUnbreakableMajestyActive,
    hasAttackerTriggeredMajesty,
    getUnbreakableMajestySaveDc,
} from '../../services/combat/auras/unbreakableMajesty.js';
import { dispatchUnbreakableMajestySave } from './loggedDiceRollUtils.js';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        DEBUG_FORCE_CRIT: false,
        getName: (n) => n || 'Unknown',
        guid: () => 'test-guid-1234',
    },
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    hasAttackerTriggeredMajesty: vi.fn(() => false),
    markAttackerTriggeredMajesty: vi.fn(),
    getUnbreakableMajestySaveDc: vi.fn(),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    dispatchUnbreakableMajestySave: vi.fn(),
}));

vi.mock('../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationDefense: vi.fn(() => false),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({ creatures: [{ name: 'TestFighter' }] })),
    getTargetFromAttacker: vi.fn(() => null),
}));

const characterName = 'TestFighter';
const campaignName = 'test-campaign';
const MAJESTY_PROMPT_ID = 'majesty-test-guid-1234'; // `majesty-${utils.guid()}`
const MAJESTY_DC = 15;

function callResolveHit(logEntry) {
    return resolveHit({
        characterName,
        campaignName,
        context: {
            rollType: 'attack',
            attackerName: characterName,
            targetName: 'Goblin',
            effectiveBonus: 5,
            bonus: 5,
            isWeaponAttack: true,
        },
        bonus: 5,
        effectiveD20Roll: 15, // 15 + 5 = 20 ≥ AC 12 → hit unless majesty revokes
        target: { name: 'Goblin', ac: 12, type: 'npc' },
        combatSummary: null,
        characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
        logEntry,
    });
}

// Pass-through ledger over the two save events (save-dismissed family harness).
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

// Bounded-poll until both listeners are visible. Returns NOTHING on purpose:
// an async helper RETURNING the pending attack would adopt it (thenable
// adoption) and could never hand control back before the dispatch settles it.
async function armLane() {
    for (let i = 0; i < 50 && ledger.adds.length < 2; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
    expect(ledger.adds.map((a) => a.type).sort()).toEqual(['save-dismissed', 'save-result']);
}

function expectSymmetricPair() {
    for (const { type, fn } of ledger.adds) {
        expect(ledger.removes.some((r) => r.type === type && r.fn === fn)).toBe(true);
    }
    expect(ledger.removes).toHaveLength(ledger.adds.length);
    expect(ledger.open).toBe(0);
}

const dispatch = (type, detail) => window.dispatchEvent(new CustomEvent(type, { detail }));

const refusalRows = () => addEntry.mock.calls
    .map((call) => call[1])
    .filter((entry) => entry?.automationType === 'save_dismissed');

const majestyVerdictRows = (logEntry) => logEntry.mock.calls
    .map((call) => call[0])
    // Verdict rows only — the pre-await prompt line ("…or the attack misses.")
    // is not a verdict.
    .filter((entry) => entry?.abilityName === 'Unbreakable Majesty'
        && /attack misses due to|succeeded on the CHA save/.test(entry?.description || ''));

describe('hitResolution — Unbreakable Majesty save-dismissed detach', () => {
    let logEntry;

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
        getCombatContext.mockResolvedValue({ creatures: [{ name: characterName }] });
        isUnbreakableMajestyActive.mockReturnValue(true);
        hasAttackerTriggeredMajesty.mockReturnValue(false);
        getUnbreakableMajestySaveDc.mockReturnValue(MAJESTY_DC);
        logEntry = vi.fn();
        installListenerLedger();
    });

    afterEach(() => {
        addSpy.mockRestore();
        removeSpy.mockRestore();
    });

    it('arms exactly ONE save-result + ONE save-dismissed companion for the prompt', async () => {
        const attack = callResolveHit(logEntry);
        await armLane();
        dispatch('save-dismissed', { promptId: MAJESTY_PROMPT_ID, targetName: characterName });
        await attack;
        expectSymmetricPair();
        expect(dispatchUnbreakableMajestySave).toHaveBeenCalledWith(
            campaignName, 'Goblin', characterName, MAJESTY_DC, MAJESTY_PROMPT_ID);
    });

    it('matching save-dismissed detaches BOTH, un-strands NEUTRAL (attacker keeps the hit) with only the honest refusal row', async () => {
        const attack = callResolveHit(logEntry);
        await armLane();
        dispatch('save-dismissed', { promptId: MAJESTY_PROMPT_ID, targetName: characterName });

        const result = await attack; // pre-fix this hung forever

        expectSymmetricPair();
        // Neutral: nothing adjudicated cannot auto-miss the attacker (a
        // revoked hit sets isAutoMiss:true — left untouched here).
        expect(result.hit).toBe(true);
        expect(result.isAutoMiss).toBeFalsy();
        // No fabricated save verdict; the shared save_dismissed trace lands.
        expect(majestyVerdictRows(logEntry)).toHaveLength(0);
        expect(refusalRows()).toHaveLength(1);
        expect(refusalRows()[0]).toMatchObject({
            automationDetail: 'save_dismissed',
            characterName,
            targetName: characterName,
            saveDc: MAJESTY_DC,
            saveType: 'CHA',
            abilityName: 'Unbreakable Majesty',
        });
    });

    it('a stale save-result (failure) after the dismiss is ZERO-EFFECT (no auto-miss rewrite, no second row)', async () => {
        const attack = callResolveHit(logEntry);
        await armLane();
        dispatch('save-dismissed', { promptId: MAJESTY_PROMPT_ID, targetName: characterName });
        await attack;

        dispatch('save-result', { promptId: MAJESTY_PROMPT_ID, success: false });
        await new Promise((resolve) => setTimeout(resolve, 5));

        expect(ledger.open).toBe(0);
        expect(majestyVerdictRows(logEntry)).toHaveLength(0);
        expect(refusalRows()).toHaveLength(1);
    });

    it('save-dismissed for a different promptId stays inert; a resolved save detaches the companion (trailing dismiss: no phantom refusal)', async () => {
        const attack = callResolveHit(logEntry);
        await armLane();
        dispatch('save-dismissed', { promptId: 'someone-else', targetName: characterName });
        expect(ledger.open).toBe(2); // still armed — mismatch guard

        dispatch('save-result', { promptId: MAJESTY_PROMPT_ID, success: false });
        const result = await attack;
        // The real failed save still revokes the hit (behavior face owned by
        // the target-effects-majesty-save sibling; asserted here as the
        // companion-detach precondition).
        expect(result.hit).toBe(false);
        expect(result.isAutoMiss).toBe(true);
        expectSymmetricPair();

        dispatch('save-dismissed', { promptId: MAJESTY_PROMPT_ID, targetName: characterName });
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect(refusalRows()).toHaveLength(0);
    });
});
