// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Last-write note 2026-12-29 (census two-leg applied-stamp fix — NEW pin: the
// save-based attack lane's lastAttack actualDamage/damageApplied now stamp the
// COMBINED applied total (buildSaveAttackDamageFields ← computeSaveDamageOutcome
// totalDamageDealt); refusal/floor/single-leg faces are byte-identical and stay
// pinned):
// Base event-handlers lane for useLoggedDiceRollEventHandlers.setupEventListeners:
// listener registration/install-guard lifecycle, generic save-result event dispatch
// (pending-prompt resolution, resilient-sphere short-circuit, evasion/damage plumbing,
// HP sync, logging, lastAttack ownership, Vicious Mockery, popup), death-save-result
// and concentration-result events. Feature lanes live beside this file:
// useLoggedDiceRollEventHandlers.ma0298-soul-tome.test.js (Soul Tome trap + crit
// secondary doubling) and useLoggedDiceRollEventHandlers.infernal-wound.test.js
// (MA-0367 Infernal Glaive 'full' arm) — their pending-row arms stay there. The
// listener-bucket GM-ownership drain law is owned by the drain-gm-ownership sibling.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const flush = () => new Promise(r => setTimeout(r, 0));

vi.mock('../../services/rules/features/viciousMockeryService.js', () => ({
    triggerViciousMockeryForGeneric: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({ addExpiration: vi.fn() }));
vi.mock('../../services/dice/diceRoller.js', () => ({ rollExpression: vi.fn(), rollExpressionDoubled: vi.fn() }));
vi.mock('../../services/encounters/combatData.js', () => ({ getCombatSummary: vi.fn() }));
vi.mock('../runtime/useRuntimeState.js', () => ({ getRuntimeValue: vi.fn(), setRuntimeValue: vi.fn(), deleteRuntimeKey: vi.fn() }));
// byte mirror of the REAL computeDamageAfterEvasion/save semantics.
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess, evasion) => {
        if (evasion && dcSuccess === 'half') return success ? 0 : Math.floor(raw / 2);
        if (!success) return raw;
        return dcSuccess === 'half' ? Math.floor(raw / 2) : 0;
    }),
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
    normalizeSaveType: vi.fn((saveType) => saveType ? String(saveType).toUpperCase() : ''),
}));
vi.mock('../../services/combat/automation/automationService.js', () => ({ hasIgnoreResistance: vi.fn(() => false), playerIsImmuneToCondition: vi.fn(() => false) }));
vi.mock('../../services/combat/automation/automationPassives.js', () => ({ isResilientSphereActive: vi.fn(() => false) }));
vi.mock('../../services/rules/features/invisibilityService.js', () => ({ endInvisibilityOnHostileAction: vi.fn() }));
vi.mock('../../services/rules/features/soulTomeTrapService.js', () => ({ grantSoulTomeTrap: vi.fn(async () => {}) }));
vi.mock('../../services/rules/features/infernalWoundService.js', () => ({ grantInfernalWound: vi.fn(async () => {}) }));
vi.mock('../../services/ui/utils.js', () => ({ default: { getName: vi.fn((n) => n), guid: vi.fn(() => 'test-guid-1234') } }));
vi.mock('../../services/ui/storage.js', () => ({ default: { set: vi.fn() } }));
vi.mock('./loggedDiceRollUtils.js', () => ({ hasSoulstitchProtection: vi.fn(() => false) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({ isCircleOfPowerActive: vi.fn(() => false) }));
vi.mock('../../services/combat/concentration/concentrationService.js', () => ({ cleanupConcentrationEffects: vi.fn() }));

// Registry modules imported REAL (no vi.mock): pure module-singleton Maps with
// consume-once get semantics — their own behavior is pinned in their dedicated
// lanes (src/services/combat/auras/pendingPopupRegistry.test.js and
// pendingSaveRegistry.test.js). This lane exercises the hook against the real
// registries, not a behavioral duplicate of register/get/consume-once.
import { registerPendingPopupSetter, getPendingPopupSetter } from '../../services/combat/auras/pendingPopupRegistry.js';
import { registerPendingSavePrompt, getPendingSavePrompt } from '../../services/combat/auras/pendingSaveRegistry.js';
import { addExpiration } from '../../services/rules/effects/expirations.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { computeDamageAfterEvasion, applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { playerIsImmuneToCondition } from '../../services/combat/automation/automationService.js';
import { isResilientSphereActive } from '../../services/combat/automation/automationPassives.js';
import { triggerViciousMockeryForGeneric } from '../../services/rules/features/viciousMockeryService.js';
import { endInvisibilityOnHostileAction } from '../../services/rules/features/invisibilityService.js';
import { grantSoulTomeTrap } from '../../services/rules/features/soulTomeTrapService.js';
import { hasSoulstitchProtection } from './loggedDiceRollUtils.js';
import { addEntry } from '../../services/ui/logService.js';
import { rollExpression } from '../../services/dice/diceRoller.js';
import storage from '../../services/ui/storage.js';
import { setupEventListeners } from './useLoggedDiceRollEventHandlers.js';
import { cleanupConcentrationEffects } from '../../services/combat/concentration/concentrationService.js';

const CAMPAIGN = 'test-campaign';
const FROZEN_NOW = 1700000000000;
const deps = { characterName: 'TestWizard', campaignName: CAMPAIGN, logEntry: vi.fn(), charactersRef: { current: [] } };

// Install the window listeners ONCE per file — window persists across tests, and
// the install guard means re-calls are no-ops (asserted in the lifecycle spec).
window.__pendingResultHandlersInstalled = false;
setupEventListeners(deps);

// Real registries are module-singleton Maps with NO reset export: seeded ids
// are tracked here and drained via the real consume-once get API in beforeEach
// (the replacement for the fake's `_registry = {}` reset). Every fire() consumes
// its own seed; the drain covers anything an early-return path leaves behind
// (e.g. a popup setter stranded by a pre-popup short-circuit).
const seededPromptIds = [];

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    for (const id of seededPromptIds) {
        getPendingSavePrompt(id);
        getPendingPopupSetter(id);
    }
    seededPromptIds.length = 0;
    deps.charactersRef.current = [];
    deps.logEntry.mockClear();
    getCombatSummary.mockReturnValue(null);
    getRuntimeValue.mockReset().mockReturnValue(null);
    hasSoulstitchProtection.mockReturnValue(false);
    playerIsImmuneToCondition.mockReturnValue(false);
    isResilientSphereActive.mockReturnValue(false);
    applyDamageToTarget.mockReturnValue({ finalDamage: 10, newHp: 5, damageReduced: false });
    rollExpression.mockReturnValue({ total: 10, rolls: [5, 5], modifier: 0 });
});

// Authored Fireball-style prompt (8d6, DC 15 DEX, half on save) — the canonical
// generic save row this lane dispatches. Seeded through the REAL
// pendingSaveRegistry register API; the hook's getPendingSavePrompt consumes it
// (the id is tracked for the beforeEach drain).
function createSavePrompt(promptId, overrides = {}) {
    const prompt = {
        promptId, targetName: 'Goblin', rawDamage: 15, saveDc: 15, saveType: 'DEX', dcSuccess: 'half',
        damageType: 'fire', attackerName: 'TestWizard', name: 'Fireball', formula: '8d6',
        rolls: [3, 4, 5, 2, 3, 3], modifier: 0, campaignName: CAMPAIGN, setPopupHtml: vi.fn(), ...overrides,
    };
    registerPendingSavePrompt(promptId, prompt);
    seededPromptIds.push(promptId);
    return prompt;
}

async function fire(detail) {
    window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: detail.promptId, targetName: 'Goblin', success: false, roll: 8, total: 11, saveBonus: 3, dcSuccess: 'half', ...detail } }));
    await flush();
    await flush();
}

function findLogEntry(predicate) {
    return deps.logEntry.mock.calls.map(c => c[0]).find(predicate);
}

describe('setupEventListeners — lifecycle', () => {
    it('install guard: a second setupEventListeners call never double-processes an event', () => {
        setupEventListeners(deps);
        window.dispatchEvent(new CustomEvent('death-save-result', { detail: { targetName: 'Ally', roll: 10, success: true } }));
        const deathEntries = deps.logEntry.mock.calls.map(c => c[0]).filter(e => e.type === 'death_save');
        expect(deathEntries).toHaveLength(1);
    });
});

describe('save-result event', () => {
    it('applies damage and logs the save + combined save-damage rows on a failed save (feature lanes inert)', async () => {
        createSavePrompt('p1');
        await fire({ promptId: 'p1', targetName: 'Goblin' });

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget).toHaveBeenCalledWith(null, 'Goblin', 15, ['fire'],
            expect.objectContaining({ campaignName: CAMPAIGN, attackerName: 'TestWizard', suppressHpLog: true, isSpellDamage: false }));
        // Ordered log census: exactly the plain save row, then the combined row.
        expect(deps.logEntry.mock.calls.map(c => c[0].rollType)).toEqual(['save', 'save-damage']);
        expect(deps.logEntry.mock.calls[0][0]).toEqual({
            type: 'roll', characterName: 'Goblin', rollType: 'save', name: 'Fireball',
            rolls: [8], mode: 'normal', total: 11, bonus: 3, isNatural20: false, isNatural1: false,
            targetName: 'Goblin', saveResult: 'failure', attackerName: 'TestWizard', dcSuccess: 'half',
            timestamp: FROZEN_NOW, id: 'test-guid-1234',
        });
        const combined = findLogEntry(e => e.note === 'combined_save_damage_roll');
        expect(combined).toEqual(expect.objectContaining({
            type: 'roll', rollType: 'save-damage', characterName: 'TestWizard', name: 'Fireball',
            formula: '8d6', rolls: [3, 4, 5, 2, 3, 3], total: 15, modifier: 0, damageType: 'fire',
            targetName: 'Goblin', dcSuccess: 'half', saveResult: 'failure', saveRoll: 8, saveBonus: 3,
            forcedMode: 'normal', finalDamage: 10, isAoe: false, aoeAffectedCount: null, soulstitchProtected: false,
        }));
        // generic rows never touch the feature-lane grant services
        expect(grantSoulTomeTrap).not.toHaveBeenCalled();
    });

    it('carries aoe metadata on the combined roll entry when isAoe', async () => {
        createSavePrompt('p2', { isAoe: true });
        await fire({ promptId: 'p2', aoeAffectedCount: 3 });
        expect(findLogEntry(e => e.note === 'combined_save_damage_roll')).toEqual(expect.objectContaining({ isAoe: true, aoeAffectedCount: 3 }));
    });

    it('does nothing when no pending save prompt exists for the promptId', async () => {
        await fire({ promptId: 'nonexistent' });
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(deps.logEntry).not.toHaveBeenCalled();
    });

    // Listener-bucket prune/evict (createSaveListener ids, GM-ownership guard,
    // drain-to-evict DELETE) is owned END-TO-END by the
    // .drain-gm-ownership sibling. The "no damage for a listener id" face is
    // the early return pinned above: a listener id is absent from the
    // pendingSaveRegistry, so that early return IS the whole contract.

    it('soulstitch protection forces zero damage and an auto-success log', async () => {
        hasSoulstitchProtection.mockReturnValue(true);
        createSavePrompt('p4', { targetName: 'Ally' });
        await fire({ promptId: 'p4', targetName: 'Ally', success: true, roll: 18, total: 21 });

        expect(computeDamageAfterEvasion).not.toHaveBeenCalled();
        expect(applyDamageToTarget).toHaveBeenCalledWith(null, 'Ally', 0, ['fire'], expect.any(Object));
        expect(findLogEntry(e => e.note === 'combined_save_damage_roll')).toEqual(expect.objectContaining({ saveResult: 'soulstitch_auto_success', soulstitchProtected: true }));
    });

    it('delivers full save-damage popup data to the registered prompt setter', async () => {
        const setPopupHtml = vi.fn();
        createSavePrompt('p5');
        registerPendingPopupSetter('p5', setPopupHtml);
        await fire({ promptId: 'p5' });
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
            type: 'save-damage', name: 'Fireball', formula: '8d6', targetName: 'Goblin',
            total: 10, finalDamage: 10, targetCurrentHp: 5, damageApplied: true,
            saveResult: { roll: 8, total: 11, bonus: 3, success: false },
        }));
    });

    // --- fixpass#628 ||-face sweep: #613's honest-null contract on the save lane ---
    // The retired `appliedDamage || finalDamage` faces claimed the RAW
    // pre-application total (15) whenever the engine REFUSED (appliedDamage
    // null) or resolved a legitimate 0, and buildSavePopupData hardcoded
    // damageApplied: true. Mutant-discriminating: revert any face → its pin
    // below goes RED.
    it('engine refusal claims NOTHING — lastAttack 0/false, log row finalDamage null, popup unapplied, no hp_change row', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        applyDamageToTarget.mockReturnValue(null);
        const setPopupHtml = vi.fn();
        createSavePrompt('p628r');
        registerPendingPopupSetter('p628r', setPopupHtml);
        await fire({ promptId: 'p628r' });

        // #613's honest-null contract fires — the refusal is loud.
        expect(errSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
        // lastAttack: no fabricated actualDamage/damageApplied (the 'resolved'
        // gates in monsterJinx/GuardianProtection/RedirectAttack read these).
        const lastAttackCall = setRuntimeValue.mock.calls.find(c => c[1] === 'lastAttack');
        expect(lastAttackCall[2]).toMatchObject({ actualDamage: 0, damageApplied: false });
        // combined save-damage row: no finalDamage claim (LogRollEntry's
        // '→ N TYPE damage' suffix gates on != null — stays silent).
        const combined = findLogEntry(e => e.note === 'combined_save_damage_roll');
        expect(combined.finalDamage).toBeNull();
        // popup: unapplied — the renderer's damageApplied gate stays off.
        expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
            total: null, finalDamage: null, damageApplied: false,
        }));
        // No hp_change row on refusal (postSaveHpChange's hpLost<=0 fence).
        expect(addEntry.mock.calls.filter(c => c[1]?.type === 'hp_change')).toHaveLength(0);
        errSpy.mockRestore();
    });

    it('resolved 0 (immunity floor) claims the FLOOR, never the raw total — lastAttack 0/false, log row 0, popup 0+applied', async () => {
        applyDamageToTarget.mockReturnValue({ finalDamage: 0, newHp: 15, oldHp: 15, damageReduced: true, resistanceDetails: [{ status: 'immune' }] });
        const setPopupHtml = vi.fn();
        createSavePrompt('p628z');
        registerPendingPopupSetter('p628z', setPopupHtml);
        await fire({ promptId: 'p628z' });

        const lastAttackCall = setRuntimeValue.mock.calls.find(c => c[1] === 'lastAttack');
        expect(lastAttackCall[2]).toMatchObject({ actualDamage: 0, damageApplied: false });
        const combined = findLogEntry(e => e.note === 'combined_save_damage_roll');
        expect(combined.finalDamage).toBe(0);
        // The renderer's expected immunity face: engine-processed 0 → the
        // applied row prints "0 damage applied" (damageApplied true).
        expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
            total: 0, finalDamage: 0, damageApplied: true,
        }));
    });

    it('refused primary + applied secondary: the hp_change breakdown carries the SECONDARY entry only — no raw primary claim', async () => {
        applyDamageToTarget
            .mockReturnValueOnce(null) // primary — refused
            .mockReturnValue({ finalDamage: 5, newHp: 10, oldHp: 15, damageReduced: false }); // secondary — applied 5
        createSavePrompt('p628s', {
            autoDamageSecondaryFormula: '1d10', autoDamageSecondaryName: 'Secondary',
            autoDamageSecondaryDamageType: 'necrotic',
        });
        await fire({ promptId: 'p628s' });

        const hpCall = addEntry.mock.calls.find(c => c[1]?.type === 'hp_change');
        // The refused primary leg produces NO entry (the old face claimed its
        // raw 15 fire total next to the honest secondary leg).
        expect(hpCall[1].damageBreakdown).toEqual([
            expect.objectContaining({ damageType: 'necrotic', amount: 5 }),
        ]);
    });

    // Census two-leg fix 2026-12-29 (owner ruling — fleet shared-record
    // semantics): the save-based attack lane's lastAttack stamp carries the
    // COMBINED applied total (computeSaveDamageOutcome totalDamageDealt —
    // primary applied 10 + secondary applied 10 → 20), never the pre-fix
    // primary-leg-only 10. The fleet faces (findLastAttack totalDamage / the
    // 'resolved' gates / undo heals / rollbackDamage / SHD) read this ONE face.
    // MUTANT: revert the stamp to appliedDamage → 10 → RED.
    it('two-leg save attack: the lastAttack applied face stamps the COMBINED total (primary 10 + secondary 10 → 20)', async () => {
        createSavePrompt('p628t', {
            autoDamageSecondaryFormula: '1d10', autoDamageSecondaryName: 'Secondary',
            autoDamageSecondaryDamageType: 'necrotic',
        });
        await fire({ promptId: 'p628t' });

        const lastAttackCall = setRuntimeValue.mock.calls.find(c => c[1] === 'lastAttack');
        expect(lastAttackCall[2]).toMatchObject({ actualDamage: 20, damageApplied: true });
    });

    // --- evasion (CLA-211 chooser-gated; pure math owned by computeDamageAfterEvasion lane) ---
    it('own evasion folds only while the target is not incapacitated, and logs its own ledger row', async () => {
        // Face 1: a matching own evasion effect folds the fail (half) and logs
        // the target's own 'Evasion' ledger row.
        deps.charactersRef.current = [{ name: 'Goblin', computedStats: { evasionEffects: [{ saveType: 'DEX' }] } }];
        createSavePrompt('p6');
        await fire({ promptId: 'p6' });
        expect(computeDamageAfterEvasion).toHaveBeenCalledWith(15, false, 'half', true);
        expect(findLogEntry(e => e.rollType === 'evasion')).toEqual(expect.objectContaining({
            name: 'Evasion', characterName: 'Goblin', targetName: 'Goblin', saveResult: 'failure', dcSuccess: 'half', timestamp: FROZEN_NOW, id: 'test-guid-1234',
        }));

        // Face 2: the same evasion shape on an INCAPACITATED target — no fold,
        // no evasion row for that target (the face-1 Goblin row stays).
        getRuntimeValue.mockImplementation((name, prop) =>
            (name === 'Ally' && prop === 'activeConditions') ? ['incapacitated'] : null);
        deps.charactersRef.current = [{ name: 'Ally', computedStats: { evasionEffects: [{ saveType: 'DEX' }] } }];
        createSavePrompt('p7', { targetName: 'Ally' });
        await fire({ promptId: 'p7', targetName: 'Ally' });
        expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(15, false, 'half', false);
        expect(findLogEntry(e => e.rollType === 'evasion' && e.targetName === 'Ally')).toBeUndefined();
    });

    it('CLA-211: shared evasion folds ONLY on the GM chooser stamp — shareable-holder presence alone does not', async () => {
        const holders = [
            { name: 'Bard', computedStats: { evasionEffects: [{ saveType: 'DEX', shareable: true, shareRange: 5 }] } },
            { name: 'Ally', computedStats: {} },
        ];
        // Face 1: a shareable holder is present but the GM never ticked the
        // target — no fold, no ledger row (the pre-CLA-211 bug folded EVERY
        // non-holder making the same half-damage save).
        deps.charactersRef.current = holders;
        createSavePrompt('p8', { targetName: 'Ally' });
        await fire({ promptId: 'p8', targetName: 'Ally' });
        expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(15, false, 'half', false);
        expect(findLogEntry(e => e.rollType === 'evasion')).toBeUndefined();

        // Face 2: the GM's leadingEvasionSelections stamp for THIS prompt folds
        // the shared evasion for the ticked target under the 'Leading Evasion'
        // ledger name.
        getRuntimeValue.mockImplementation((name, prop) =>
            (name === 'campaign' && prop === 'leadingEvasionSelections') ? { 'p9': ['Ally'] } : null);
        createSavePrompt('p9', { targetName: 'Ally' });
        await fire({ promptId: 'p9', targetName: 'Ally' });
        expect(computeDamageAfterEvasion).toHaveBeenLastCalledWith(15, false, 'half', true);
        expect(findLogEntry(e => e.rollType === 'evasion')).toEqual(expect.objectContaining({ name: 'Leading Evasion', characterName: 'Ally' }));
    });

    it('shield absorbs Magic Missile at zero but never gates other spells', async () => {
        getRuntimeValue.mockImplementation((name, prop) =>
            prop === 'activeBuffs' ? [{ effect: 'shield' }] : null);
        createSavePrompt('p10', { targetName: 'ShieldedAlly', name: 'Magic Missile', damageType: 'force' });
        await fire({ promptId: 'p10', targetName: 'ShieldedAlly', success: true, roll: 18, total: 21 });
        expect(computeDamageAfterEvasion).not.toHaveBeenCalled();
        expect(applyDamageToTarget).toHaveBeenCalledWith(null, 'ShieldedAlly', 0, ['force'], expect.any(Object));

        applyDamageToTarget.mockClear();
        createSavePrompt('p11', { targetName: 'ShieldedAlly', name: 'Fireball' });
        await fire({ promptId: 'p11', targetName: 'ShieldedAlly', success: true, roll: 18, total: 21, dcSuccess: 'half' });
        expect(applyDamageToTarget).toHaveBeenCalledWith(null, 'ShieldedAlly', 7, ['fire'], expect.any(Object));
    });

    // --- HP bookkeeping ---
    it('logs hp_change thresholds for kill and bloodied crossings', async () => {
        getCombatSummary.mockReturnValue({ creatures: [{ name: 'Goblin', type: 'npc', currentHp: 15, maxHp: 15 }] });
        applyDamageToTarget.mockReturnValue({ finalDamage: 15, newHp: 0, damageReduced: false });
        createSavePrompt('p12', { rawDamage: 15 });
        await fire({ promptId: 'p12' });
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ type: 'hp_change', targetName: 'Goblin', isUnconscious: true }));

        addEntry.mockClear();
        getCombatSummary.mockReturnValue({ creatures: [{ name: 'Goblin', type: 'npc', currentHp: 30, maxHp: 30 }] });
        applyDamageToTarget.mockReturnValue({ finalDamage: 18, newHp: 12, damageReduced: false });
        createSavePrompt('p13', { rawDamage: 18 });
        await fire({ promptId: 'p13' });
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ type: 'hp_change', targetName: 'Goblin', threshold: 'bloodied' }));
    });

    it('syncs player currentHitPoints and resets death tracking only on the drop to 0', async () => {
        getCombatSummary.mockReturnValue({ creatures: [{ name: 'player-Ally', type: 'player', currentHp: 10, maxHp: 20 }] });
        applyDamageToTarget.mockReturnValue({ finalDamage: 10, newHp: 0, damageReduced: false });
        createSavePrompt('p14', { rawDamage: 10, targetName: 'player-Ally' });
        await fire({ promptId: 'p14', targetName: 'player-Ally' });
        expect(setRuntimeValue).toHaveBeenCalledWith('player-Ally', 'currentHitPoints', 0, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith('player-Ally', 'deathSaves', [false, false, false], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith('player-Ally', 'deathFailures', [false, false, false], CAMPAIGN);

        setRuntimeValue.mockClear();
        applyDamageToTarget.mockReturnValue({ finalDamage: 5, newHp: 5, damageReduced: false });
        createSavePrompt('p15', { rawDamage: 5, targetName: 'player-Ally' });
        await fire({ promptId: 'p15', targetName: 'player-Ally' });
        expect(setRuntimeValue).toHaveBeenCalledWith('player-Ally', 'currentHitPoints', 5, CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalledWith('player-Ally', 'deathSaves', expect.anything(), CAMPAIGN);
    });

    it('ends invisibility on the attacker only when damage is dealt', async () => {
        createSavePrompt('p16');
        await fire({ promptId: 'p16' });
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestWizard', CAMPAIGN);

        endInvisibilityOnHostileAction.mockClear();
        applyDamageToTarget.mockReturnValue({ finalDamage: 0, newHp: 15, damageReduced: true });
        createSavePrompt('p17');
        await fire({ promptId: 'p17' });
        expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
    });

    // --- secondary damage (crit doubling lives in the ma0298 sibling) ---
    it('rolls, applies, and logs a non-crit auto secondary damage leg', async () => {
        createSavePrompt('p18', {
            autoDamageSecondaryFormula: '1d10', autoDamageSecondaryName: 'Secondary',
            autoDamageSecondaryDamageType: 'necrotic',
        });
        await fire({ promptId: 'p18' });
        expect(rollExpression).toHaveBeenCalledWith('1d10');
        // Ordered apply census: primary (concentration total folded in), then secondary.
        const applies = applyDamageToTarget.mock.calls;
        expect(applies).toHaveLength(2); // primary + secondary arity
        expect(applies[0][2]).toBe(15); // unhalved fail damage
        expect(applies[0][4]).toEqual(expect.objectContaining({ concentrationTotalDamage: 25 }));
        expect(applies[1][2]).toBe(10); // secondary roll total
        expect(applies[1][3]).toEqual(['necrotic']);
        expect(applies[1][4]).toEqual(expect.objectContaining({ skipConcentration: true }));
        const combined = findLogEntry(e => e.note === 'combined_save_damage_roll');
        expect(combined).toEqual(expect.objectContaining({
            secondaryName: 'Secondary', secondaryFormula: '1d10', secondaryRolls: [5, 5],
            secondaryTotal: 10, secondaryModifier: 0, secondaryDamageType: 'necrotic', secondaryFinalDamage: 10,
        }));
    });

    // fixpass#671 (INTERCEPT-BLIND census site 7 pins — the #652 sibling-lane
    // completion). Mutants: revert the secondary gate to
    // `secondaryApplyResultData.finalDamage > 0` → the decoy 0 silences the
    // invisibility claim (RED); revert the value to `?? secondaryData.total` →
    // the decoy 0 stamps the combined row (RED).
    it('secondary leg intercepted: invisibility fires on damageDealt and the log carries the applied amount, not the decoy (#671)', async () => {
        applyDamageToTarget
            .mockReturnValueOnce({ finalDamage: 0, newHp: 15, damageReduced: true }) // primary — resolved zero (gate silent)
            .mockReturnValueOnce({ intercepted: true, finalDamage: 0, newHp: 1, oldHp: 6, damageDealt: 5, interceptedFeature: 'Undying Sentinel' }); // secondary — INTERCEPTED
        createSavePrompt('p671i', {
            autoDamageSecondaryFormula: '1d10', autoDamageSecondaryName: 'Secondary',
            autoDamageSecondaryDamageType: 'necrotic',
        });
        await fire({ promptId: 'p671i' });

        // The primary resolved a zero, so the ONLY dealt damage is the
        // intercepted secondary's damageDealt — the raw gate read the decoy 0.
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledTimes(1);
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestWizard', CAMPAIGN);
        const combined = findLogEntry(e => e.note === 'combined_save_damage_roll');
        expect(combined.secondaryFinalDamage).toBe(5); // damageDealt, not the decoy 0
    });

    it('refused secondary leg claims NO damage and NO breakdown chip — honest null, not the raw roll total (#671)', async () => {
        applyDamageToTarget
            .mockReturnValueOnce({ finalDamage: 5, newHp: 10, oldHp: 15, damageReduced: false }) // primary — applied 5
            .mockReturnValueOnce(null); // secondary — REFUSED (null)
        createSavePrompt('p671r', {
            autoDamageSecondaryFormula: '1d10', autoDamageSecondaryName: 'Secondary',
            autoDamageSecondaryDamageType: 'necrotic',
        });
        await fire({ promptId: 'p671r' });

        const hpCall = addEntry.mock.calls.find(c => c[1]?.type === 'hp_change');
        // The refused secondary contributes NOTHING — no chip, and the hp_change
        // delta carries the primary's 5 alone (the old ??-face claimed the raw
        // 10 roll total → delta -15). Mutant: revert the breakdown consumer's
        // != null gate → a null-amount necrotic chip appears (RED).
        expect(hpCall[1].delta).toBe(-5);
        expect(hpCall[1].damageBreakdown).toEqual([
            expect.objectContaining({ damageType: 'fire', amount: 5 }),
        ]);
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledTimes(1); // primary only
    });

    // --- overchannel self-damage: CLA-244 dicePerLevel = max(2, useCount) x spellLevel ---
    it('rolls overchannel backlash as max(2,useCount)x spellLevel d12, silent below useCount 2', async () => {
        createSavePrompt('p19', { overchannelActive: true, overchannelUseCount: 3, overchannelSpellLevel: 2 });
        await fire({ promptId: 'p19' });
        expect(rollExpression).toHaveBeenLastCalledWith('6d12');
        expect(findLogEntry(e => e.rollType === 'overchannel-damage')).toEqual(expect.objectContaining({
            formula: '6d12', damageType: 'Necrotic', characterName: 'TestWizard', targetName: 'TestWizard', total: 10,
        }));

        createSavePrompt('p20', { overchannelActive: true, overchannelUseCount: 2, overchannelSpellLevel: 2 });
        await fire({ promptId: 'p20' });
        expect(rollExpression).toHaveBeenLastCalledWith('4d12');

        rollExpression.mockClear();
        const rowsBefore = deps.logEntry.mock.calls.length;
        createSavePrompt('p21', { overchannelActive: true, overchannelUseCount: 1, overchannelSpellLevel: 2 });
        await fire({ promptId: 'p21' });
        expect(rollExpression).not.toHaveBeenCalled();
        // p21 adds only the two base rows — no overchannel-damage row of its own.
        expect(deps.logEntry.mock.calls.slice(rowsBefore).map(c => c[0].rollType)).toEqual(['save', 'save-damage']);
    });

    // --- status effects on failed save ---
    it('applies statusEffects with a rounds:2 expiry on fail, grants none on success', async () => {
        getCombatSummary.mockReturnValue({ creatures: [{ name: 'Goblin', type: 'npc', conditions: [] }] });
        createSavePrompt('p22', { statusEffects: ['poisoned', 'frightened'], saveType: 'CON' });
        await fire({ promptId: 'p22', saveType: 'CON' });
        expect(addExpiration).toHaveBeenCalledWith({ attackerName: 'TestWizard', targetName: 'Goblin', effects: [{ type: 'condition', condition: 'poisoned' }, { type: 'condition', condition: 'frightened' }], campaignName: CAMPAIGN, rounds: 2 });
        expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['poisoned'], CAMPAIGN);
        // F-5.7-C falsifier (#1003, the PC-prompt twin): no immunity → zero
        // suppression rows (byte-inert grant path).
        expect(addEntry.mock.calls.map(c => c[1]).some(e => e.automationType === 'condition_immunity')).toBe(false);

        addExpiration.mockClear();
        createSavePrompt('p23', { statusEffects: ['poisoned'], saveType: 'CON' });
        await fire({ promptId: 'p23', saveType: 'CON', success: true, roll: 18, total: 21 });
        expect(addExpiration).not.toHaveBeenCalled();
    });

    it('skips status effects when the target is immune to the condition', async () => {
        playerIsImmuneToCondition.mockReturnValue(true);
        getCombatSummary.mockReturnValue({ creatures: [{ name: 'Goblin', type: 'npc', conditions: [] }] });
        deps.charactersRef.current = [{ name: 'Goblin', computedStats: { characterAdvancement: [] } }];
        createSavePrompt('p24', { statusEffects: ['poisoned'], saveType: 'CON' });
        await fire({ promptId: 'p24', saveType: 'CON' });
        expect(addExpiration).not.toHaveBeenCalled();
        // F-5.7-C flip (#1003, the PC-prompt twin of #996's landed row): the
        // skip is NO LONGER silent — exactly one fleet suppression row lands
        // beside the zero-write pin. The lane carries no ward-specific row, so
        // the generic row is the trace ALONE (exactly one, never a double).
        expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditions', expect.anything(), CAMPAIGN);
        const suppression = addEntry.mock.calls.map(c => c[1]).filter(e => e.automationType === 'condition_immunity');
        expect(suppression).toHaveLength(1);
        expect(suppression[0]).toMatchObject({
            type: 'automation',
            characterName: 'Goblin',
            sourceName: 'TestWizard',
            abilityName: 'Fireball',
            description: 'Goblin is immune to Poisoned — condition not applied.',
        });
    });

    // --- generic short-circuit / dispatch seams ---
    it('Resilient Sphere enclosing the target short-circuits the save with zero rows and zero damage', async () => {
        isResilientSphereActive.mockImplementation((name) => name === 'Goblin');
        createSavePrompt('p25');
        await fire({ promptId: 'p25' });
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(deps.logEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('triggers Vicious Mockery disadvantage only on the failed save (CLA-377)', async () => {
        createSavePrompt('p26', { viciousMockerySpell: 'Vicious Mockery', viciousMockeryMapName: 'Cave' });
        await fire({ promptId: 'p26', saveDc: 15 });
        expect(triggerViciousMockeryForGeneric).toHaveBeenCalledTimes(1);
        expect(triggerViciousMockeryForGeneric).toHaveBeenCalledWith('Vicious Mockery', { spellSaveDc: 15, targetName: 'Goblin' }, undefined, CAMPAIGN, 'Cave');

        createSavePrompt('p27', { viciousMockerySpell: 'Vicious Mockery', viciousMockeryMapName: 'Cave' });
        await fire({ promptId: 'p27', success: true, saveDc: 15, roll: 18, total: 21 });
        expect(triggerViciousMockeryForGeneric).toHaveBeenCalledTimes(1); // no second call on success
    });

    it('writes the save lastAttack row unless a spell-save handler already owns lastAttack', async () => {
        createSavePrompt('p28');
        await fire({ promptId: 'p28' });
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({
            attackerName: 'TestWizard', targetName: 'Goblin', rollType: 'attack', saveResult: 'failure',
            damageFormula: '8d6', attackName: 'Fireball', rawDamage: 15, actualDamage: 10, damageApplied: true,
            timestamp: FROZEN_NOW,
        }), CAMPAIGN);

        // Spell-handler ownership skip: an existing 'spell-save' row for the same
        // spell must not be overwritten by this generic lane.
        getRuntimeValue.mockImplementation((name, prop) =>
            (name === 'campaign' && prop === 'lastAttack') ? { rollType: 'spell-save', attackName: 'Fireball' } : null);
        setRuntimeValue.mockClear();
        createSavePrompt('p29');
        await fire({ promptId: 'p29' });
        expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'lastAttack', expect.anything(), CAMPAIGN);
    });

    // fixpass#658 (attack-lane stamp law mirrored — the player sibling of the
    // handleNpcSaveDamage buildSaveLastAttackEntry hunk): the save row
    // OVERWRITES lastAttack after applyDamageToTarget already stamped the
    // PLURAL damageTypes, so the entry must carry the plural itself — the
    // strict plural readers (Thought Shield gate reactionDamageHandler.js:1050,
    // feature text "whenever a creature deals psychic damage to you"; Energy
    // Redirection :1251; damageReductionHandler matchesTrigger) otherwise see
    // NO type on a save-based hit and refuse. Mutant-discriminating: revert
    // the buildSaveAttackDamageFields hunk → RED.
    it('stamps damageTypes plural mirroring the singular stamp ([] when untyped)', async () => {
        createSavePrompt('p658');
        await fire({ promptId: 'p658' });
        const lastAttackCall = setRuntimeValue.mock.calls.find(c => c[1] === 'lastAttack');
        expect(lastAttackCall[2]).toMatchObject({ damageType: 'fire', primaryDamageType: 'fire', damageTypes: ['fire'] });
        expect(lastAttackCall[2].damageTypes[0]).toBe(lastAttackCall[2].primaryDamageType);

        // Untyped face (condition-only save): honest [] — never [null].
        createSavePrompt('p658u', { damageType: null });
        await fire({ promptId: 'p658u' });
        const untypedCall = setRuntimeValue.mock.calls.filter(c => c[1] === 'lastAttack').pop();
        expect(untypedCall[2].damageTypes).toEqual([]);
        expect(untypedCall[2].damageType).toBeNull();
    });
});

describe('death-save-result event', () => {
    it('logs death_save entries mapping nat flags and success/failure tallies', () => {
        window.dispatchEvent(new CustomEvent('death-save-result', { detail: { targetName: 'InjuredAlly', roll: 15, isNat20: false, isNat1: false, success: true, newSaves: [true, false], newFailures: [false] } }));
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({ type: 'death_save', characterName: 'InjuredAlly', roll: 15, success: true, totalSuccesses: 1, totalFailures: 0 }));

        deps.logEntry.mockClear();
        window.dispatchEvent(new CustomEvent('death-save-result', { detail: { targetName: 'InjuredAlly', roll: 20, isNat20: true, isNat1: false, success: true } }));
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({ isNatural20: true }));

        deps.logEntry.mockClear();
        window.dispatchEvent(new CustomEvent('death-save-result', { detail: { targetName: 'InjuredAlly', roll: 1, isNat20: false, isNat1: true, success: false } }));
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({ isNatural1: true }));
    });
});

describe('concentration-result event', () => {
    const failDetail = (overrides = {}) => ({ targetName: 'TestWizard', roll: 5, total: 8, saveBonus: 3, bonusDetail: '+3', spellName: 'Fireball', dc: 15, success: false, ...overrides });

    it('logs the concentration-save roll, mode defaulting to normal', () => {
        window.dispatchEvent(new CustomEvent('concentration-result', { detail: failDetail({ success: true, roll: 18, total: 21 }) }));
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
            type: 'roll', rollType: 'concentration-save', name: 'Constitution', condition: 'Concentration: Fireball', mode: 'normal',
        }));

        deps.logEntry.mockClear();
        window.dispatchEvent(new CustomEvent('concentration-result', { detail: failDetail({ success: true, roll: 18, total: 21, mode: 'disadvantage' }) }));
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({ mode: 'disadvantage' }));
    });

    // bug-concentration-broken-double-log-rows: this hook listener is the ONE
    // window consumer of 'concentration-result' (the Initiative view's duplicate
    // copy was deleted) — each failed dispatch must adjudicate EXACTLY once:
    // one roll row, one storage persist, one cleanup (→ one SP-011 break row).
    it('failed save clears concentration, strips mantle, persists summary, dispatches refresh, runs cleanup', () => {
        const creature = { name: 'TestWizard', concentration: { spell: 'Fireball' } };
        getCombatSummary.mockReturnValue({ creatures: [creature] });        let refreshed = false;
        const onRefresh = () => { refreshed = true; };
        window.addEventListener('combat-summary-updated', onRefresh);

        window.dispatchEvent(new CustomEvent('concentration-result', { detail: failDetail() }));

        expect(creature.concentration).toBeNull();
        expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'mantleOfMajestyActive', null, CAMPAIGN);
        expect(storage.set).toHaveBeenCalledTimes(1);
        expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.any(Object), CAMPAIGN);
        expect(cleanupConcentrationEffects).toHaveBeenCalledTimes(1);
        expect(cleanupConcentrationEffects).toHaveBeenCalledWith('TestWizard', 'Fireball', CAMPAIGN);
        expect(deps.logEntry).toHaveBeenCalledTimes(1);
        expect(refreshed).toBe(true);
        window.removeEventListener('combat-summary-updated', onRefresh);
    });

    it('successful save leaves concentration, storage, and cleanup untouched', () => {
        const creature = { name: 'TestWizard', concentration: { spell: 'Fireball' } };
        getCombatSummary.mockReturnValue({ creatures: [creature] });
        let refreshed = false;
        const onRefresh = () => { refreshed = true; };
        window.addEventListener('combat-summary-updated', onRefresh);

        window.dispatchEvent(new CustomEvent('concentration-result', { detail: failDetail({ success: true, roll: 18, total: 21 }) }));

        expect(creature.concentration).toEqual({ spell: 'Fireball' });
        window.removeEventListener('combat-summary-updated', onRefresh);
        expect(storage.set).not.toHaveBeenCalled();
        expect(refreshed).toBe(false);
        expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    });

    it('matches creatures by name prefix and skips unknown targets', () => {
        getCombatSummary.mockReturnValue({ creatures: [{ name: 'TestWizard Level 5', concentration: 'Fireball' }] });
        window.dispatchEvent(new CustomEvent('concentration-result', { detail: failDetail({ targetName: 'TestWizard Level 5' }) }));
        expect(storage.set).toHaveBeenCalledTimes(1);

        getCombatSummary.mockReturnValue({ creatures: [] });
        window.dispatchEvent(new CustomEvent('concentration-result', { detail: failDetail({ targetName: 'Unknown' }) }));
        expect(storage.set).toHaveBeenCalledTimes(1);
    });
});
