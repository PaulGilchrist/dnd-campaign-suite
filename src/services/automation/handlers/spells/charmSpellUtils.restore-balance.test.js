// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2) seam of
// charmSpellUtils.charmOneTarget: the NPC branch auto-resolves at cast time —
// this lane rolls the d20 itself (rollNpcSave), so it consults
// consumeArmedRestoreBalance exactly like the two #777 save lanes
// (useLoggedDiceRollSaves.restore-balance.test.js — the twin shape). All-or-
// nothing: EITHER flag set triggers ONE consumption that clears BOTH mode flags
// (no partial effects — pinned parameterized per flag source); a consume
// miss leaves the computed mode standing (the reaction stays armed); a normal
// save is never consulted. rollNpcSave keeps the LOWER die when both flags are
// set, so EITHER flag means the roll IS affected. The PLAYER branch routes
// through the extended SavePromptModal (#777 covers it) — pinned here as
// NEVER-consulted routing proof. The consumed flags ride EVERYTHING downstream:
// the roll, the saveConfig (generic save_result row) and the ability_use cast
// line — one honest mode across the lane. Owned ELSEWHERE: the consume's
// campaign-log row + arming/range/blinded internals (restoreBalanceState.test.js)
// — the consume owns the row, this lane stamps no second one; rollNpcSave's
// 2d20 mode math (charmSpellUtils.metamagic-disadvantage.test.js); the aura-
// immunity/outcome legs (charmSpellUtils.aura-immunity.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const logEntries = [];
const runtimeStore = {};

vi.mock('../../../dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 10),
}));

vi.mock('../../../combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn(() => Promise.resolve(null)),
    auraCoversCondition: vi.fn(() => false),
    logAuraConditionImmunity: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 14),
    createSaveListener: vi.fn(),
    createAutoResolvedSave: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve({ creatures: [] })),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    rollSaveForCreature: vi.fn(),
}));

// Import-graph isolation only: the real applyDamage module reaches savePromptService;
// the charm NPC lane never books a save result through it.
vi.mock('../../../combat/conditions/savePromptService.js', () => ({
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((name, key) => runtimeStore[`${name}:${key}`]),
    setRuntimeValue: vi.fn((name, key, value) => { runtimeStore[`${name}:${key}`] = value; }),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn((campaignName, entry) => { logEntries.push(entry); return Promise.resolve(); }),
}));

vi.mock('./areaSpellUtils.js', () => ({
    spellNoticePopup: vi.fn((name, description) => ({ type: 'popup', payload: { type: 'automation_info', name, description } })),
}));

vi.mock('../../../combat/restoreBalanceState.js', () => ({
    consumeArmedRestoreBalance: vi.fn(async () => null),
    isRestoreBalanceArmed: vi.fn(() => false),
    armRestoreBalance: vi.fn(async () => {}),
    RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
    RESTORE_BALANCE_RANGE_FT: 60,
}));

import { handleCharmSpell } from './charmSpellUtils.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { createAutoResolvedSave, createSaveListener } from '../../common/savePrompt.js';
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'AasimarTest';

// Byte-matched to the inline literal in charmMonsterHandler.js:4-10 (same
// byte-matched config the metamagic-disadvantage twin drives).
const CHARMSHIELD_CONFIG = {
    targetsKey: 'charmMonsterTargets',
    advantagesKey: 'charmMonsterAdvantages',
    rollType: 'save-charm-monster',
    noTargetDescription: 'No target selected. Charm Monster has no effect.',
    logPrefix: '[charmMonster] Error:',
};

function bandit(type = 'npc') {
    return { name: 'Bandit 1', type, saveBonuses: { wis: 2 } };
}

function banditMatcher(name) {
    // toHaveBeenCalledWith deep-equals, so hand the exact creature object the utils found.
    return expect.objectContaining({ name, type: 'npc' });
}

function charmAction({ metaCtx = {}, automationOverrides = {}, name = 'Charm Monster' } = {}) {
    return {
        name,
        automation: { type: 'charm_monster', saveDc: 14, ...automationOverrides },
        metaCtx,
    };
}

async function cast({ metaCtx = {}, automationOverrides = {} } = {}) {
    return handleCharmSpell(charmAction({ metaCtx, automationOverrides }), { name: CASTER, level: 20, proficiency: 6, automation: { passives: [] } }, CAMPAIGN, CHARMSHIELD_CONFIG);
}

// Exact-shape saveConfig the lane builds (the charmMonster config's CLOSED
// saveConditions spread leg — same shape owner as the metamagic twin).
function promptFor(targetName, { advantage = false, disadvantage = false } = {}) {
    return {
        targetName,
        attackerName: CASTER,
        saveType: 'WIS',
        saveDc: 14,
        dcSuccess: 'none',
        advantage,
        disadvantage,
        condition: 'charmed',
    };
}

const SAVED = { success: true, roll: 15, total: 17, bonus: 2 };

// The save-honest consult argument shape: campaign, live combat summary, the
// ROLLER (the save target), the spell name, rollType 'save' — the #777
// vocabulary for a saving throw.
function expectedConsumeArgs(cs) {
    return [CAMPAIGN, cs, 'Bandit 1', 'Charm Monster', 'save'];
}

function castLine() {
    return logEntries.find(e => e.type === 'ability_use')?.description;
}

// The live combat summary the lane hands to the consume — captured so assertions
// reference the SAME object rather than re-resolving the mock inside expects.
let combatSummary;

beforeEach(() => {
    vi.clearAllMocks();
    logEntries.length = 0;
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];

    rollSaveForCreature.mockReturnValue({ roll: 15, total: 17, bonus: 2, success: true, rawRolls: [15, 4] });
    combatSummary = { creatures: [bandit()] };
    getCombatContext.mockResolvedValue(combatSummary);
    createAutoResolvedSave.mockImplementation(() => ({
        promptId: null,
        promise: Promise.resolve(SAVED),
    }));
    createSaveListener.mockReturnValue({ promptId: 'player-prompt', promise: Promise.resolve(SAVED) });
    // clearAllMocks does not reset implementations — pin the no-holder default.
    consumeArmedRestoreBalance.mockResolvedValue(null);
});

describe('Restore Balance seam in charmOneTarget (CLA-295, BATCH-2)', () => {
    // One execution path per flag source: the OR gate consults when EITHER flag
    // is set, and consumption clears BOTH (all-or-nothing — no partial effects).
    // Each row proves the row's flag no longer reaches the roll, the saveConfig
    // or the cast line: the standing computed mode is never what any surface sees.
    it.each([
        { label: 'Heightened disadvantage', metaCtx: { metamagicHeighten: true } },
        { label: 'charmAdvantages advantage', metaCtx: { charmMonsterAdvantages: { 'Bandit 1': true } } },
        { label: 'both flags', metaCtx: { charmMonsterAdvantages: { 'Bandit 1': true }, metamagicHeighten: true } },
    ])('NPC + $label + armed holder ⇒ the WHOLE roll forces to normal', async ({ metaCtx }) => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');

        await cast({ metaCtx: { charmMonsterTargets: ['Bandit 1'], ...metaCtx } });

        expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(1);
        expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(combatSummary));
        // Both flags false on the roll — the row's flag AND its partner are gone.
        expect(rollSaveForCreature).toHaveBeenCalledWith(banditMatcher('Bandit 1'), 'WIS', 14, false, false);
        // The generic save_result row reads the EFFECTIVE mode (honest row).
        expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, promptFor('Bandit 1'), expect.anything());
        expect(castLine()).toBe('AasimarTest casts Charm Monster on Bandit 1! Bandit 1 must make a WIS save (DC 14) or become Charmed.');
    });

    it('NPC + disadvantaged save + consume miss ⇒ the computed mode stands (reaction stays armed)', async () => {
        consumeArmedRestoreBalance.mockResolvedValue(null);

        await cast({ metaCtx: { charmMonsterTargets: ['Bandit 1'], metamagicHeighten: true } });

        expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(combatSummary));
        expect(rollSaveForCreature).toHaveBeenCalledWith(banditMatcher('Bandit 1'), 'WIS', 14, true, false);
        expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, promptFor('Bandit 1', { disadvantage: true }), expect.anything());
        expect(castLine()).toBe('AasimarTest casts Charm Monster on Bandit 1! Bandit 1 must make a WIS save (DC 14) with Disadvantage or become Charmed.');
    });

    // Routing proof: the PLAYER branch of the charm lane arms a save prompt
    // (createSaveListener → pendingSavePrompts → the extended SavePromptModal,
    // #777) — the lane itself NEVER consults the armed flag for it.
    it('PLAYER target + advantage ⇒ the lane never consults (the extended modal lane covers it)', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
        getCombatContext.mockResolvedValue({ creatures: [bandit('player')] });

        await cast({ metaCtx: { charmMonsterTargets: ['Bandit 1'] }, automationOverrides: { targetName: 'Bandit 1', advantage: true } });

        expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
        expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, promptFor('Bandit 1', { advantage: true }));
        expect(rollSaveForCreature).not.toHaveBeenCalled();
    });

    it('NPC + normal save ⇒ never consults Restore Balance — the reaction stays armed', async () => {
        consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');

        await cast({ metaCtx: { charmMonsterTargets: ['Bandit 1'] } });

        expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
        expect(rollSaveForCreature).toHaveBeenCalledWith(banditMatcher('Bandit 1'), 'WIS', 14, false, false);
    });
});