// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// #1884 charmSpellUtils.aura-immunity — canonical home of the REAL charmPerson lane:
// handle() → real handleCharmSpell (charmSpellUtils.js), covering the CLA-020 Aura of
// Devotion suppression leg and the charmed write path it gates.
//
// Pair + canonical-home split:
// - Shell pair (#1883): charmPersonHandler.test.js / charmMonsterHandler.test.js vi.mock
//   handleCharmSpell and pin the delegation config tables only. #1885
//   (charmSpellUtils.metamagic-disadvantage.test.js) calls handleCharmSpell directly with a
//   charmMonster config: rollNpcSave 2d20 math, foldMagicalAmbush, advantage/disadvantage
//   transport, metaCtx target precedence, the storeSpellLastAttack snapshot, and the CLOSED
//   saveConditions spread leg. THIS file is the only pair file driving the real charmPerson
//   shell live.
// - Owned here: the applyCharmFailure immunity gate (auraCoversCondition('charmed')) +
//   suppression leg (real logAuraConditionImmunity log copy), the charmed write path
//   (case-fold dedup, non-array store guard, meta merge, 600-rounds/'rest' addExpiration
//   latch, condition/save_result/ability_use logs), resolveCharmTargetNames refusal popups,
//   charmPerson's OPEN saveConditions:['charmed'] prompt spread, the prompt-free NPC auto
//   lane × suppression, the successful-save short-circuit, the multi-target immunity
//   differential, and both buildCharmSummary branches with the immune tail (full strings).
// - The aura channel itself is unit-pinned in combat/auras/auraConditionImmunity.test.js
//   (inert guard, covers/split/log pure functions) — so the frightened-only parity case
//   stays dropped here as redundant: that file pins auraCoversCondition({immunities:
//   ['frightened']}, 'CHARMED') === false, and the write leg is pinned by the control test.
//
// Mock boundaries: only computeAuraComboEffects (the roster/range scan) is stubbed;
// getAuraConditionImmunities, auraCoversCondition and logAuraConditionImmunity run REAL,
// so the gate, guard and log copy under test are the production ones. spellNoticePopup is
// the REAL builder; its import-graph deps (concentrationService/combatData/storage) are
// stubbed for isolation only — never called on this lane. rollD20 stays mocked as a
// determinism guard — every NPC here is in the combat list, so the no-creature auto-roll
// path is never reached.
//
// Timestamps: Date.now frozen to FROZEN_TS; the two stamped outlets are the immunity log
// and the condition-applied log. No wall-clock advancement — turn-based, per no-timers.
//
// Pruned 2026-12-13 (redundancy pass): the empty-roster threading test — the inert guard +
// no-delegation is pinned in auraConditionImmunity.test.js and "uncovered ⇒ charmed with no
// immunity log" by the control test's exact log census; the residual assertion was internal
// arg shape only. Dirty-store dedup + non-array guard consolidated into one table; the two
// refusal popups consolidated into one table.
//
// Caller liveness: automation/index.js dynamically dispatches charm_person/charm_monster →
// the two shells → handleCharmSpell. Registration is the live production lane.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const logEntries = [];
const addedResults = [];
const FROZEN_TS = 1700000000000;

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 16),
    createSaveListener: vi.fn(),
    createAutoResolvedSave: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

const runtimeStore = {};
const setCalls = [];
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}:${key}`],
    setRuntimeValue: (name, key, value) => { setCalls.push({ name, key, value }); runtimeStore[`${name}:${key}`] = value; },
    setRuntimeObject: (name, updates) => { for (const [key, value] of Object.entries(updates)) setCalls.push({ name, key, value }); },
    getAllStoreKeys: () => [],
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { logEntries.push(entry); return Promise.resolve(); },
}));

const expirationCalls = [];
vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn((args) => { expirationCalls.push(args); }),
}));

// Base impl survives vi.clearAllMocks (impl, not mockReturnValue). Every NPC auto-roll on
// this lane hits the creature path; the fixed-failure die feeds the dispatch payload pin.
vi.mock('../../../rules/combat/applyDamage.js', () => ({
    rollSaveForCreature: vi.fn(() => ({ success: false, roll: 3, total: 5, bonus: 2, rawRolls: [3] })),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 8), // determinism guard — never invoked on this lane
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
    sendSaveResult: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn((campaignName, r) => { addedResults.push(r); return Promise.resolve(); }),
}));

// REAL spellNoticePopup; only its import-graph deps stubbed (never called on this lane).
vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));
vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));
vi.mock('../../../ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn() },
}));

// Aura channel: ElderPaladin hosts Aura of Devotion (charmed); Thug 1 is the control.
// Only the roster/range scan is stubbed — the empty-roster inert guard, auraCoversCondition
// and logAuraConditionImmunity stay REAL, so the gate + log shape under test are production.
vi.mock('../../../combat/auras/auraComboEffects.js', () => ({
    computeAuraComboEffects: vi.fn(async ({ targetName }) => (
        targetName === 'Thug 1'
            ? { immunities: [], immunitySources: {} }
            : { immunities: ['charmed'], immunitySources: { charmed: 'ElderPaladin' } }
    )),
}));
vi.mock('../../../combat/auras/auraConditionImmunity.js', async (importActual) => {
    const actual = await importActual();
    return { ...actual, getAuraConditionImmunities: vi.fn(actual.getAuraConditionImmunities) };
});

import { handle } from './charmPersonHandler.js';
import { createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import { storeSpellLastAttack } from '../../common/damageRollback.js';
import { getAuraConditionImmunities } from '../../../combat/auras/auraConditionImmunity.js';
import { computeAuraComboEffects } from '../../../combat/auras/auraComboEffects.js';

const campaignName = 'test-campaign';

const FAILED_SAVE = { success: false, roll: 5, total: 5, saveBonus: 0 };

const devotionCharacters = [
    { name: 'ElderPaladin', computedStats: { automation: { passives: [{ name: 'Aura of Protection' }, { name: 'Aura of Devotion', type: 'passive_buff', target: 'allies_in_range', range_expression: '10_ft', conditionImmunity: 'charmed', casting_time: 'passive' }] } } },
];

function playerStats() {
    return { name: 'HexWarlock', level: 14, proficiency: 5, abilities: [{ name: 'Charisma', bonus: 3 }] };
}

// Merges overrides (lane convention: makeAction-style helpers merge unless documented).
function makeAction(overrides = {}) {
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Charm Person',
        automation: { type: 'charm_person', saveDc: 16, ...automationOverrides },
        metaCtx: { characters: devotionCharacters },
        ...rest,
    };
}

async function castCharmPerson(targetName, { metaCtx = { characters: devotionCharacters }, saveResult = FAILED_SAVE } = {}) {
    getCombatContext.mockResolvedValue({ creatures: [{ name: targetName, type: 'player' }] });
    createSaveListener.mockReturnValue({ promptId: 'p-1', promise: Promise.resolve(saveResult) });
    return await handle(makeAction({ metaCtx, automation: { targetName } }), playerStats(), campaignName, null);
}

const abilityUseLog = (targetName, description) => ({
    type: 'ability_use',
    characterName: 'HexWarlock',
    abilityName: 'Charm Person',
    description,
    promptId: 'p-1',
});
const immunityLog = (targetName) => ({
    type: 'automation',
    automationType: 'condition_immunity_aura',
    characterName: targetName,
    sourceName: 'ElderPaladin',
    abilityName: 'Charm Person',
    description: `${targetName} is immune to Charmed (Aura of Devotion from ElderPaladin) — condition not applied.`,
    timestamp: FROZEN_TS,
});
const saveResultLog = (targetName, description) => ({
    type: 'save_result',
    characterName: 'HexWarlock',
    rollType: 'save-charm-person',
    targetName,
    saveDc: 16,
    saveType: 'WIS',
    success: false,
    description,
});

let dateNowSpy;
beforeEach(() => {
    vi.clearAllMocks();
    logEntries.length = 0;
    setCalls.length = 0;
    addedResults.length = 0;
    expirationCalls.length = 0;
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    // Re-baseline EVERY overridable stub (clearAllMocks keeps mockReturnValue).
    getCombatContext.mockResolvedValue({ creatures: [] });
    createSaveListener.mockReturnValue({ promptId: 'p-1', promise: Promise.resolve(FAILED_SAVE) });
    createAutoResolvedSave.mockReturnValue({ promptId: 'p-1', promise: Promise.resolve(FAILED_SAVE) });
    dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(FROZEN_TS);
});
afterEach(() => {
    dateNowSpy.mockRestore();
});

describe('charmSpellUtils (real charmPerson shell) — aura suppression + charmed write path', () => {
    it('aura-covered ally: failed WIS save SUPPRESSES charmed — zero writes, ordered full-shape immunity logs, immune-tail summary', async () => {
        const popup = await castCharmPerson('EvasiveFighter');

        expect(runtimeStore['EvasiveFighter:activeConditions']).toBeUndefined();
        expect(setCalls).toHaveLength(0);
        expect(expirationCalls).toHaveLength(0);
        expect(addedResults).toEqual([{ targetName: 'EvasiveFighter', saveResult: 'failure', roll: 5, total: 5, conditions: [], appliedDamage: 0 }]);
        // The devotion roster is threaded from metaCtx to the aura scan boundary.
        expect(computeAuraComboEffects).toHaveBeenCalledWith({ targetName: 'EvasiveFighter', characters: devotionCharacters });

        // Ordered full-array commit census: cast prompt, then suppression log, then save_result.
        expect(logEntries).toEqual([
            abilityUseLog('EvasiveFighter', 'HexWarlock casts Charm Person on EvasiveFighter! EvasiveFighter must make a WIS save (DC 16) or become Charmed.'),
            immunityLog('EvasiveFighter'),
            saveResultLog('EvasiveFighter', 'EvasiveFighter failed WIS save against Charm Person but is immune to Charmed — condition not applied.'),
        ]);

        // Suppression-only cast: immune tail on the "No creatures charmed" summary branch,
        // composed by the REAL spellNoticePopup builder.
        expect(popup).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Charm Person',
                description: 'No creatures charmed. 0 creature(s) saved: . 1 creature(s) immune: EvasiveFighter.',
            },
        });
    });

    it('control target outside aura: failed WIS save applies charmed (legacy byte-shape intact)', async () => {
        const popup = await castCharmPerson('Thug 1');

        expect(runtimeStore['Thug 1:activeConditions']).toEqual(['charmed']);
        expect(runtimeStore['Thug 1:activeConditionMeta']).toEqual({ charmed: { dc: 16, ability: 'wis' } });
        // Ordered commit census: exactly the two runtime writes, conditions before meta.
        expect(setCalls).toEqual([
            { name: 'Thug 1', key: 'activeConditions', value: ['charmed'] },
            { name: 'Thug 1', key: 'activeConditionMeta', value: { charmed: { dc: 16, ability: 'wis' } } },
        ]);
        expect(expirationCalls).toEqual([{
            attackerName: 'HexWarlock',
            targetName: 'Thug 1',
            effects: [{ type: 'charmed', condition: 'charmed' }],
            campaignName,
            // LANE G1 (owner ruling D4=A 2026-11-29): Charm Person/Charm
            // Monster author '1 hour' c:false on BOTH disk rulesets ⇒ FINITE
            // 600-round clock + the DERIVED class (600 ⇒ 'rest' — rests only,
            // never an initiative roll; see the 600/'rest' seam matrix pinned
            // in avengingAngelHandler.frightfulAura.test.js and
            // protectionFromPoisonHandler.test.js — identical entry class).
            // Pre-fix this latch pinned a no-rounds/no-until ghost hold: the
            // charm never aged, never swept, only manual GM action cleared
            // it. Damage-ends-the-charm stays the primary ender.
            rounds: 600,
            until: 'rest',
        }]);
        expect(addedResults).toEqual([{ targetName: 'Thug 1', saveResult: 'failure', roll: 5, total: 5, conditions: ['charmed'], appliedDamage: 0 }]);
        // Control IS queried through the channel — just uncovered (no suppression branch).
        expect(computeAuraComboEffects).toHaveBeenCalledWith({ targetName: 'Thug 1', characters: devotionCharacters });

        expect(logEntries).toEqual([
            abilityUseLog('Thug 1', 'HexWarlock casts Charm Person on Thug 1! Thug 1 must make a WIS save (DC 16) or become Charmed.'),
            {
                type: 'condition',
                action: 'applied',
                characterName: 'Thug 1',
                condition: 'Charmed',
                reason: 'Charm Person spell',
                note: 'Thug 1 is Charmed by HexWarlock and regards them as a friendly acquaintance. The spell ends if HexWarlock or their companions do anything harmful to Thug 1.',
                timestamp: FROZEN_TS,
            },
            saveResultLog('Thug 1', 'Thug 1 failed WIS save against Charm Person and is Charmed.'),
        ]);
        expect(popup.payload.description).toBe('1 creature(s) charmed: Thug 1. 0 creature(s) saved: .');
    });

    // applyCharmFailure's write path over a dirty store: the case-folded filter drops an
    // existing 'CHARMED' (any case) while preserving other conditions, the meta spread keeps
    // foreign keys and prior charmed sub-keys, and a corrupted non-array store is replaced
    // rather than spread character-by-character.
    it.each([
        {
            label: 're-cast over dirty state: case-folded dedup, other conditions preserved, meta merge keeps unrelated keys',
            seed: {
                'Thug 1:activeConditions': ['Poisoned', 'CHARMED'],
                'Thug 1:activeConditionMeta': { poisoned: { dc: 12 }, charmed: { dc: 10, source: 'earlier-cast' } },
            },
            expectedConditions: ['Poisoned', 'charmed'],
            expectedMeta: { poisoned: { dc: 12 }, charmed: { dc: 16, ability: 'wis', source: 'earlier-cast' } },
        },
        {
            label: 'corrupted non-array store is replaced, not spread (a spread would yield ["c","h",…,"d","charmed"])',
            seed: { 'Thug 1:activeConditions': 'charmed' },
            expectedConditions: ['charmed'],
            expectedMeta: { charmed: { dc: 16, ability: 'wis' } },
        },
    ])('legacy charmed write — $label', async ({ seed, expectedConditions, expectedMeta }) => {
        Object.assign(runtimeStore, seed);

        await castCharmPerson('Thug 1');

        expect(runtimeStore['Thug 1:activeConditions']).toEqual(expectedConditions);
        expect(runtimeStore['Thug 1:activeConditionMeta']).toEqual(expectedMeta);
        // Fresh charmed over an existing one: exactly one applied-log and one expiration latch ride out.
        expect(logEntries.filter(e => e.type === 'condition' && e.action === 'applied')).toHaveLength(1);
        expect(expirationCalls).toHaveLength(1);
    });

    it('NPC auto-save × aura immunity: suppressed leg rides the inline adjudication', async () => {
        const gnoll = { name: 'Gnoll', type: 'npc', saveBonuses: { wis: 2 } };
        getCombatContext.mockResolvedValue({ creatures: [gnoll] });

        const popup = await handle(makeAction({ automation: { type: 'charm_person', saveDc: 16, targetName: 'Gnoll' } }), playerStats(), campaignName, null);

        // Inline adjudication arg order: rollSaveForCreature(creature, 'WIS', dc, disadvantage, advantage).
        expect(rollSaveForCreature).toHaveBeenCalledWith(gnoll, 'WIS', 16, false, false);
        // Prompt-free auto lane (bug-animal-friendship-npc-saveroll-prompt-
        // mounts-stale-after-auto-resolve): no saveResult booking, no prompt.
        expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.anything(), {
            success: false,
            roll: 3,
            total: 5,
            bonus: 2,
            rawRolls: [3],
        });
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(sendSaveResult).not.toHaveBeenCalled();

        expect(runtimeStore['Gnoll:activeConditions']).toBeUndefined();
        expect(setCalls).toHaveLength(0);
        expect(expirationCalls).toHaveLength(0);
        expect(addedResults).toEqual([{ targetName: 'Gnoll', saveResult: 'failure', roll: 5, total: 5, conditions: [], appliedDamage: 0 }]);

        expect(logEntries).toEqual([
            abilityUseLog('Gnoll', 'HexWarlock casts Charm Person on Gnoll! Gnoll must make a WIS save (DC 16) or become Charmed.'),
            immunityLog('Gnoll'),
            saveResultLog('Gnoll', 'Gnoll failed WIS save against Charm Person but is immune to Charmed — condition not applied.'),
        ]);
        expect(popup.payload.description).toBe('No creatures charmed. 0 creature(s) saved: . 1 creature(s) immune: Gnoll.');
    });

    it('charmPerson save prompt carries saveConditions:["charmed"] — OPEN leg of the config spread (the shell table alone does not prove utils forwards it; #1885 pins the CLOSED leg)', async () => {
        await castCharmPerson('Thug 1');

        expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
            targetName: 'Thug 1',
            attackerName: 'HexWarlock',
            saveType: 'WIS',
            saveDc: 16,
            dcSuccess: 'none',
            advantage: false,
            disadvantage: false,
            condition: 'charmed',
            saveConditions: ['charmed'],
        });
    });

    it('successful save on covered target: nothing lands, aura channel never read (success leg short-circuits before the gate)', async () => {
        const popup = await castCharmPerson('EvasiveFighter', { saveResult: { success: true, roll: 19, total: 19, saveBonus: 0 } });

        expect(runtimeStore['EvasiveFighter:activeConditions']).toBeUndefined();
        expect(setCalls).toHaveLength(0);
        // Gate-ORDER pin: the success leg returns via logSaveSuccess before applyCharmFailure,
        // so the aura channel is not read at all.
        expect(getAuraConditionImmunities).not.toHaveBeenCalled();
        expect(addedResults).toEqual([{ targetName: 'EvasiveFighter', saveResult: 'success', roll: 19, total: 19, conditions: [], appliedDamage: 0 }]);

        expect(logEntries).toEqual([
            abilityUseLog('EvasiveFighter', 'HexWarlock casts Charm Person on EvasiveFighter! EvasiveFighter must make a WIS save (DC 16) or become Charmed.'),
            {
                type: 'save_result',
                characterName: 'HexWarlock',
                rollType: 'save-charm-person',
                targetName: 'EvasiveFighter',
                saveDc: 16,
                saveType: 'WIS',
                success: true,
                description: 'EvasiveFighter succeeded on WIS save against Charm Person.',
            },
        ]);
        expect(popup.payload.description).toBe('No creatures charmed. 1 creature(s) saved: EvasiveFighter.');
    });

    it('multi-target differential: protected suppressed, control charmed, summary reports both', async () => {
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'EvasiveFighter', type: 'player' },
                { name: 'Thug 1', type: 'player' },
            ],
        });

        const popup = await handle(makeAction({ metaCtx: { charmPersonTargets: ['EvasiveFighter', 'Thug 1'], characters: devotionCharacters } }), playerStats(), campaignName, null);

        // metaCtx.charmPersonTargets precedence + ordered per-target prompts.
        expect(createSaveListener.mock.calls.map(c => c[1].targetName)).toEqual(['EvasiveFighter', 'Thug 1']);
        expect(runtimeStore['EvasiveFighter:activeConditions']).toBeUndefined();
        expect(runtimeStore['Thug 1:activeConditions']).toEqual(['charmed']);
        // Only the control writes; order conditions→meta, Thug 1 only.
        expect(setCalls).toEqual([
            { name: 'Thug 1', key: 'activeConditions', value: ['charmed'] },
            { name: 'Thug 1', key: 'activeConditionMeta', value: { charmed: { dc: 16, ability: 'wis' } } },
        ]);
        expect(logEntries.filter(e => e.automationType === 'condition_immunity_aura').map(e => e.characterName)).toEqual(['EvasiveFighter']);
        expect(popup.payload.description).toBe('1 creature(s) charmed: Thug 1. 0 creature(s) saved: . 1 creature(s) immune: EvasiveFighter.');
    });

    // handleCharmSpell's refusal gates: both popups come back before any side effect — no
    // rollback snapshot, no prompt, no aura read, no writes, no logs.
    it.each([
        {
            label: 'empty combat refuses before target resolution',
            creatures: [],
            automation: { type: 'charm_person', saveDc: 16, targetName: 'Thug 1' },
            description: 'No creatures in combat. Charm Person has no effect.',
        },
        {
            label: 'no target selected refuses with config.noTargetDescription',
            creatures: [{ name: 'Nobody', type: 'player' }],
            automation: { type: 'charm_person', saveDc: 16 },
            description: 'No target selected. Charm Person has no effect.',
        },
    ])('refusal popup — $label', async ({ creatures, automation, description }) => {
        getCombatContext.mockResolvedValue({ creatures });

        const popup = await handle(makeAction({ automation }), playerStats(), campaignName, null);

        expect(popup).toEqual({
            type: 'popup',
            payload: { type: 'automation_info', name: 'Charm Person', description },
        });
        expect(storeSpellLastAttack).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(getAuraConditionImmunities).not.toHaveBeenCalled();
        expect(setCalls).toHaveLength(0);
        expect(logEntries).toEqual([]);
    });
});