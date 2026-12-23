// @maintained-by-ai 2026-12-11
// CLA-219 / #1885: charm NPC inline adjudication honours the Heightened Spell /
// Magical Ambush disadvantage transport and the charmAdvantages advantage transport —
// 2d20 keep-low/keep-high, applied exactly once per target.
//
// Pair seam map (canonical split recorded in charmSpellUtils.aura-immunity.test.js, #1884):
// - #1884 owns: aura-immunity suppression leg, legacy charmed writes + 600/'rest'
//   expiration latch, no-target and empty-combat refusal popups, the OPEN leg of the
//   saveConditions:['charmed'] prompt spread, every buildCharmSummary branch (full
//   strings), and the rollSaveForCreature result → createAutoResolvedSave payload
//   pass-through.
// - #1885 (THIS file) owns: rollNpcSave's no-creature 2d20 mode math (live for the
//   Crown of Madness / Dominate missing-creature fallback), the foldMagicalAmbush
//   decision table, the metamagicHeighten direct transport, the charmAdvantages
//   advantage transport, resolveCharmTargetNames metaCtx precedence, and the
//   storeSpellLastAttack once-before-loop snapshot.
//
// Pruned here 2026-12-11 as redundant with #1884 (stronger version lives there):
// the no-target refusal popup (full popup equality + aura gate-order there) and the
// saved-only summary branch (full string + zero-write legs pinned by #1884's
// successful-save test). The rollNpcSave creature-path direct test was pruned: the
// transport rows below pin the delegation arg order end-to-end through the REAL
// rollSaveForCreature, and #1884 pins its result pass-through.
//
// foldMagicalAmbush's early-return guard (metamagicHeighten already set) is
// deliberately NOT pinned: removing it re-spreads metaCtx with identical content and
// the same single disadvantage — behaviorally inert; every user-visible outcome is
// covered by the decision-table rows below.
//
// KNOWN FLAG (re-verified 2026-12-11): charmMonsterHandler.js builds its config
// literal INLINE inside handle() (charmMonsterHandler.js:4-10) and exports no config
// object, so the shell pair (charmMonsterHandler.test.js / charmPersonHandler.test.js)
// vi.mock handleCharmSpell and pin the delegation table only; this file hand-writes a
// byte-matched CHARMSHIELD_CONFIG and drives handleCharmSpell directly. It
// DELIBERATELY omits saveConditions (charmPerson-only key, charmPersonHandler.js:9) —
// the exact-shape promptFor() below pins the CLOSED leg of the
// `...(config.saveConditions ? … : {})` spread; #1884 pins the OPEN leg.
//
// Caller liveness (grep-verified 2026-12-11): automation/index.js dispatches
// charm_person/charm_monster → the two shells → handleCharmSpell. The multi-target
// chooser lane (charmMonsterService.triggerCharmMonster → charmActionMetaCtx) rebuilds
// the action carrying metamagicHeighten + charmMonsterTargets + charmMonsterAdvantages
// and re-enters executeHandler, bypassing executeSpellCast's choke-point fold — which
// is exactly why foldMagicalAmbush exists in this util. The magical_ambush passive is
// real: public/data/classes.json ("effect": "magical_ambush"). No game timers —
// turn-based; every promise settles per-cast via await.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const logEntries = [];
const callOrder = [];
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

// Keep-real spy: the production rollSaveForCreature (bonus math + 2d20 mode resolution)
// stays LIVE under the transport rows, while the spy captures the delegation arg order
// (creature, 'WIS', dc, disadvantage, advantage).
vi.mock('../../../rules/combat/applyDamage.js', async (importActual) => {
    const actual = await importActual();
    return { ...actual, rollSaveForCreature: vi.fn(actual.rollSaveForCreature) };
});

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

import { rollNpcSave, handleCharmSpell } from './charmSpellUtils.js';
import { rollD20 } from '../../../dice/diceRoller.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { createAutoResolvedSave } from '../../common/savePrompt.js';
import { storeSpellLastAttack } from '../../common/damageRollback.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'AasimarTest';

// Byte-matched to the inline literal in charmMonsterHandler.js:4-10 — see KNOWN FLAG
// header. Omits saveConditions (charmPerson-only key).
const CHARMSHIELD_CONFIG = {
    targetsKey: 'charmMonsterTargets',
    advantagesKey: 'charmMonsterAdvantages',
    rollType: 'save-charm-monster',
    noTargetDescription: 'No target selected. Charm Monster has no effect.',
    logPrefix: '[charmMonster] Error:',
};

const ambushPlayerStats = () => ({
    name: CASTER,
    level: 20,
    proficiency: 6,
    automation: { passives: [{ type: 'passive_rule', effect: 'magical_ambush' }] },
});

const plainPlayerStats = () => ({
    name: CASTER,
    level: 20,
    proficiency: 6,
    automation: { passives: [] },
});

function bandit(name = 'Bandit 1') {
    return { name, type: 'npc', saveBonuses: { wis: 2 } };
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

async function cast({ metaCtx = {}, automationOverrides = {}, playerStats = ambushPlayerStats() } = {}) {
    return handleCharmSpell(charmAction({ metaCtx, automationOverrides }), playerStats, CAMPAIGN, CHARMSHIELD_CONFIG);
}

// Exact-shape prompt object: charmMonster's config omits saveConditions, so this shape
// proves the `...(config.saveConditions ? … : {})` spread leg stays CLOSED on this lane.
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

function getCombatContextResolved(creatures = [bandit()]) {
    // getCombatContext is a module mock — re-resolve roster per test via the vi.fn.
    getCombatContext.mockResolvedValue({ creatures });
}

beforeEach(() => {
    vi.clearAllMocks();
    logEntries.length = 0;
    callOrder.length = 0;
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];

    rollD20.mockReturnValue(5);
    getCombatContextResolved();
    // Bandit boards are NPC — cast-time saves ride the prompt-free auto lane
    // (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-after-auto-resolve).
    createAutoResolvedSave.mockImplementation((campaignName, cfg) => {
        callOrder.push(`auto:${cfg.targetName}`);
        return { promptId: null, promise: Promise.resolve({ success: false, roll: 5, total: 5, bonus: 0 }) };
    });
    storeSpellLastAttack.mockImplementation(() => { callOrder.push('storeSpellLastAttack'); });
});

describe('rollNpcSave — no-creature 2d20 mode math', () => {
    // Live lane: Crown of Madness / Dominate pass `creatures.find(...)` straight in,
    // which is undefined when the creature is missing. The creature path delegates to
    // rollSaveForCreature — its arg order is pinned end-to-end by the transport rows
    // below, and its result pass-through into createAutoResolvedSave is pinned in
    // charmSpellUtils.aura-immunity.test.js (#1884).
    it.each([
        { label: 'plain roll keeps the first die', advantage: false, disadvantage: false, rolls: [15, 4], roll: 15, success: true },
        { label: 'advantage keeps the higher die', advantage: true, disadvantage: false, rolls: [5, 18], roll: 18, success: true },
        { label: 'disadvantage keeps the lower die', advantage: false, disadvantage: true, rolls: [15, 4], roll: 4, success: false },
    ])('$label', ({ advantage, disadvantage, rolls, roll, success }) => {
        rollD20.mockReturnValueOnce(rolls[0]).mockReturnValueOnce(rolls[1]);

        const result = rollNpcSave(null, 14, advantage, disadvantage);

        expect(result.roll).toBe(roll);
        expect(result.success).toBe(success);
        expect(result.rawRolls).toEqual(rolls);
    });
});

describe('CLA-219 disadvantage transport — foldMagicalAmbush decision table + Heightened Spell direct leg', () => {
    it.each([
        {
            label: 'folds Magical Ambush: Invisible caster + passive, no flag in metaCtx',
            conditions: ['Invisible'],
            ambush: true,
            metaCtx: {},
            disadvantage: true,
        },
        {
            label: 'direct transport: metaCtx.metamagicHeighten alone (plain caster, no fold)',
            conditions: [],
            ambush: false,
            metaCtx: { metamagicHeighten: true },
            disadvantage: true,
        },
        {
            label: 'no fold: caster visible despite the passive',
            conditions: [],
            ambush: true,
            metaCtx: {},
            disadvantage: false,
        },
        {
            label: 'no fold: Invisible caster without the magical_ambush passive',
            conditions: ['Invisible'],
            ambush: false,
            metaCtx: {},
            disadvantage: false,
        },
    ])('$label', async ({ conditions, ambush, metaCtx, disadvantage }) => {
        runtimeStore[`${CASTER}:activeConditions`] = conditions;

        await cast({
            metaCtx: { charmMonsterTargets: ['Bandit 1'], ...metaCtx },
            playerStats: ambush ? ambushPlayerStats() : plainPlayerStats(),
        });

        // Exact-shape prompt: the charmMonster config's CLOSED saveConditions spread leg.
        expect(createAutoResolvedSave).toHaveBeenCalledTimes(1);
        expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, promptFor('Bandit 1', { disadvantage }), expect.anything());
        // Arg-order catcher: rollSaveForCreature(creature, 'WIS', dc, disadvantage,
        // advantage) through the REAL rollSaveForCreature (keep-real spy).
        expect(rollSaveForCreature).toHaveBeenCalledTimes(1);
        expect(rollSaveForCreature).toHaveBeenCalledWith(banditMatcher('Bandit 1'), 'WIS', 14, disadvantage, false);
        const suffix = disadvantage ? ' with Disadvantage' : '';
        expect(logEntries.find(e => e.type === 'ability_use').description)
            .toBe(`AasimarTest casts Charm Monster on Bandit 1! Bandit 1 must make a WIS save (DC 14)${suffix} or become Charmed.`);
    });
});

describe('CLA-219 charmAdvantages — advantage transport (both producer shapes)', () => {
    it.each([
        {
            label: 'per-target map from the multi-target chooser (metaCtx.charmMonsterAdvantages)',
            castOpts: { metaCtx: { charmMonsterTargets: ['Bandit 1'], charmMonsterAdvantages: { 'Bandit 1': true } } },
        },
        {
            label: 'automation.advantage fallback (single-target chooser shape)',
            castOpts: { automationOverrides: { targetName: 'Bandit 1', advantage: true } },
        },
    ])('charm advantage via $label', async ({ castOpts }) => {
        await cast(castOpts);

        expect(createAutoResolvedSave).toHaveBeenCalledTimes(1);
        expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, promptFor('Bandit 1', { advantage: true }), expect.anything());
        // Arg-order catcher: advantage is the 5th arg (disadvantage 4th stays false).
        expect(rollSaveForCreature).toHaveBeenCalledWith(banditMatcher('Bandit 1'), 'WIS', 14, false, true);
        expect(logEntries.find(e => e.type === 'ability_use').description)
            .toBe('AasimarTest casts Charm Monster on Bandit 1! Bandit 1 must make a WIS save (DC 14) with Advantage or become Charmed.');
    });
});

describe('resolveCharmTargetNames — metaCtx precedence', () => {
    it('metaCtx.charmMonsterTargets beats a stale automation.targetName (chooser rebuild shape)', async () => {
        getCombatContextResolved([bandit('Bandit 1'), bandit('Bandit 2')]);

        await cast({
            metaCtx: { charmMonsterTargets: ['Bandit 1'] },
            automationOverrides: { targetName: 'Bandit 2' },
        });

        // Only the metaCtx target is adjudicated; the decoy never enters the pipeline.
        expect(createAutoResolvedSave).toHaveBeenCalledTimes(1);
        expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, promptFor('Bandit 1'), expect.anything());
    });
});

describe('storeSpellLastAttack — once per cast, before the target loop', () => {
    it('multi-target cast writes the rollback snapshot exactly once, ahead of every save', async () => {
        getCombatContextResolved([bandit('Bandit 1'), bandit('Bandit 2')]);

        await cast({ metaCtx: { charmMonsterTargets: ['Bandit 1', 'Bandit 2'] } });

        // The snapshot the rollback lane consumes. attackScope stays 'single' even
        // multi-target (banishment precedent).
        expect(storeSpellLastAttack).toHaveBeenCalledTimes(1);
        expect(storeSpellLastAttack).toHaveBeenCalledWith(CAMPAIGN, {
            casterName: CASTER,
            spellName: 'Charm Monster',
            saveType: 'WIS',
            saveDc: 14,
            attackScope: 'single',
        });
        // Ordered commit census: snapshot lands before the first save; saves run in target order.
        expect(callOrder).toEqual(['storeSpellLastAttack', 'auto:Bandit 1', 'auto:Bandit 2']);
    });
});

// fixpass#1260 (S225 staged plan batch 2 — the gated charm lanes): the CLA-312
// face. The service's `spell,` passthrough carries the producer's faces onto the
// action (charmMonsterService.js:117): `level` = the disk base, `upcastLevel`
// = the paid slot IFF upcast (SpellDetailPopup :592/:602) — so
// `action.spell?.upcastLevel ?? action.spell?.level` IS the paid level. The
// runner's metaCtx carrier is NOT the route (the gated pendings carry NO metaCtx
// carrier at all; fixpass#1268 deleted the runner's dead wrong-key `_metaCtx`
// spread there, Class E — #1253 trace §4).
describe('storeSpellLastAttack — upcast threading (fixpass#1260, CLA-312 face)', () => {
    it('upcast cast stamps the PAID slot level, not the base', async () => {
        getCombatContextResolved([bandit('Bandit 1')]);

        await handleCharmSpell({
            name: 'Charm Monster',
            automation: { type: 'charm_monster', saveDc: 14 },
            metaCtx: { charmMonsterTargets: ['Bandit 1'] },
            // Paid 6 vs the fixture spell face's base 5 — a `spell.level` read
            // would stamp 5 and redden; an unthreaded cfg stamps nothing.
            spell: { name: 'Charm Monster', level: 5, upcastLevel: 6 },
        }, plainPlayerStats(), CAMPAIGN, CHARMSHIELD_CONFIG);

        expect(storeSpellLastAttack).toHaveBeenCalledWith(CAMPAIGN,
            expect.objectContaining({ spellName: 'Charm Monster', overchannelSpellLevel: 6 }));
    });

    it('base cast (no upcastLevel) stamps the base level — the derivation `?? level` leg', async () => {
        getCombatContextResolved([bandit('Bandit 1')]);

        await handleCharmSpell({
            name: 'Charm Monster',
            automation: { type: 'charm_monster', saveDc: 14 },
            metaCtx: { charmMonsterTargets: ['Bandit 1'] },
            spell: { name: 'Charm Monster', level: 5 },
        }, plainPlayerStats(), CAMPAIGN, CHARMSHIELD_CONFIG);

        expect(storeSpellLastAttack).toHaveBeenCalledWith(CAMPAIGN,
            expect.objectContaining({ spellName: 'Charm Monster', overchannelSpellLevel: 5 }));
    });
});