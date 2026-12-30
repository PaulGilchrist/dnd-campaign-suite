// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// THEME 3 (owner ruling 2026-12-21 — Symbol build, "scope as its own wave")
// — symbolHandler pins. Disk rows QUOTED (both carry NO automation block —
// the GZ leg synthesizes the token; the glyph tables were cross-checked
// VERBATIM against the rows' prose + the ruling's parenthetical tables):
//   5e   spells.json:10021 — "Until dispelled", 8 glyphs / 4 save types
//        (Death CON 10d10 necrotic half · Discord CON · Fear WIS ·
//        Hopelessness CHA · Insanity INT · Pain CON · Sleep WIS 10min ·
//        Stunning WIS). NO dc / NO damage field on the row.
//   2024 2024/spells.json:13247 — "Until dispelled or triggered", 6 glyphs /
//        2 save types (Hopelessness+Insanity cut, Discord CON→WIS, Fear's
//        drops clause removed), dc {WIS}, damage {Necrotic 10d10}.
// Division of labor: clauseDurationClock runs REAL (the duration law — its own
// arithmetic is owned by zoneDurationClock.test.js); computeDamageAfterSave
// runs REAL (guardian harness twin); the latch internals are owned by
// oncePerTurn.test.js; the registry census of the three symbol_* te keys is
// owned by targetEffectDefinitions.test.js — here only the handler seam is
// pinned.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    KEY: 'pendingExpirations',
}));

vi.mock('../../../encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 3),
}));

// Keep-real SPY computeDamageAfterSave + normalizeSaveType (guardian harness
// twin — the real half/full arithmetic executes live); damage APPLICATION
// stays mocked (lane boundary).
vi.mock('../../../rules/combat/applyDamage.js', async (importActual) => {
    const actual = await importActual();
    return {
        applyDamageToTarget: vi.fn(),
        computeDamageAfterSave: vi.fn(actual.computeDamageAfterSave),
        normalizeSaveType: vi.fn(actual.normalizeSaveType),
    };
});

vi.mock('../../../dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollExpression: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(),
}));

vi.mock('../../common/oncePerTurn.js', () => ({
    checkOncePerTurn: vi.fn(),
    markOncePerTurn: vi.fn(),
}));

// refusalLog stays REAL — its featureSlug frames the '<slug>_refused' token
// (the 'symbol_refused' row shape is part of this lane's contract).
vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../common/damageRollback.js', () => ({
    addTargetResult: vi.fn(),
}));

// getEffectDefinition stays REAL (the REGISTRY-FIRST gate consults the live
// registry — a deleted symbol key would refuse the arm and fail these pins);
// registerTargetEffect stays mocked (its bucket-write mechanics are owned by
// targetEffectsBucket.test.js).
vi.mock('../../../combat/conditions/targetEffectDefinitions.js', async (importActual) => {
    const actual = await importActual();
    return {
        getEffectDefinition: vi.fn(actual.getEffectDefinition),
        registerTargetEffect: vi.fn(),
    };
});

vi.mock('../../../combat/automation/automationService.js', () => ({
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn(async () => ({ immunities: [] })),
    auraCoversCondition: vi.fn(() => false),
    logAuraConditionImmunity: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
    default: {
        guid: vi.fn(() => 'symbol-test-guid'),
        getName: vi.fn((name) => name),
    },
}));

import {
    handle,
    armSymbolGlyph,
    dispelSymbolGlyph,
    triggerSymbolGlyph,
    resolveSymbolTargetSave,
    SYMBOL_GLYPHS_5E,
    SYMBOL_GLYPHS_2024,
} from './symbolHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as combatData from '../../../encounters/combatData.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as dice from '../../../dice/diceRoller.js';
import * as savePromptCommon from '../../common/savePrompt.js';
import * as oncePerTurn from '../../common/oncePerTurn.js';
import * as logPoster from '../../../ui/logService.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as teDefs from '../../../combat/conditions/targetEffectDefinitions.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as auraImmunity from '../../../combat/auras/auraConditionImmunity.js';
import * as savePromptService from '../../../combat/conditions/savePromptService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'Wizard1';

function runtimeByStore(stores) {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => stores[`${name}.${key}`]);
}

function makePlayerStats(overrides = {}) {
    return {
        name: CASTER,
        rules: '5e',
        proficiency: 4,
        spellAbilities: { saveDc: 17 },
        abilities: [],
        ...overrides,
    };
}

function makeAction(spell = {}) {
    return {
        name: 'Symbol',
        spell: { level: 7, ...spell },
        automation: { type: 'symbol' },
    };
}

// The armed-record fixture (the arm face's output shape — mirrored by every
// trigger/resolve pin below).
function armedRecord(overrides = {}) {
    return {
        name: 'Symbol (Death)',
        effect: 'symbol',
        glyph: 'death',
        label: 'Death',
        saveType: 'CON',
        dcSuccess: 'half',
        teKey: null,
        condition: null,
        damageExpression: '10d10',
        damageType: 'Necrotic',
        durationText: null,
        saveDc: 17,
        slotLevel: 7,
        caster: CASTER,
        armedRound: 1,
        phase: 'armed',
        activeRound: null,
        ...overrides,
    };
}

const FEAR_RECORD = armedRecord({
    name: 'Symbol (Fear)', glyph: 'fear', label: 'Fear', saveType: 'WIS',
    dcSuccess: 'none', damageExpression: null, damageType: null,
    durationText: '1 minute', condition: 'frightened',
});

const SLEEP_RECORD = armedRecord({
    name: 'Symbol (Sleep)', glyph: 'sleep', label: 'Sleep', saveType: 'WIS',
    dcSuccess: 'none', damageExpression: null, damageType: null,
    durationText: '10 minutes', condition: 'unconscious',
});

const DISCORD_RECORD = armedRecord({
    name: 'Symbol (Discord)', glyph: 'discord', label: 'Discord', saveType: 'CON',
    dcSuccess: 'none', damageExpression: null, damageType: null,
    durationText: '1 minute', teKey: 'symbol_discord', condition: null,
});

function csOf(creatures) {
    return { creatures };
}

describe('Symbol glyph tables (edition split from the rows\' own glyph data)', () => {
    it('2014: 8 glyphs / 4 save types — the ruling table verbatim against spells.json:10021 prose', () => {
        expect(SYMBOL_GLYPHS_5E).toHaveLength(8);
        const byKey = Object.fromEntries(SYMBOL_GLYPHS_5E.map(g => [g.key, g]));
        expect(Object.keys(byKey)).toEqual(['death', 'discord', 'fear', 'hopelessness', 'insanity', 'pain', 'sleep', 'stunning']);
        expect(byKey.death.saveType).toBe('CON');
        expect(byKey.death.dcSuccess).toBe('half');
        expect(byKey.discord.saveType).toBe('CON');
        expect(byKey.fear.saveType).toBe('WIS');
        expect(byKey.hopelessness.saveType).toBe('CHA');
        expect(byKey.insanity.saveType).toBe('INT');
        expect(byKey.pain.saveType).toBe('CON');
        expect(byKey.sleep.saveType).toBe('WIS');
        expect(byKey.stunning.saveType).toBe('WIS');
        expect(new Set(SYMBOL_GLYPHS_5E.map(g => g.saveType))).toEqual(new Set(['CON', 'WIS', 'CHA', 'INT']));
    });

    it('2024: 6 glyphs / 2 save types — Hopelessness+Insanity cut, Discord CON→WIS (2024/spells.json:13247 prose)', () => {
        expect(SYMBOL_GLYPHS_2024).toHaveLength(6);
        const byKey = Object.fromEntries(SYMBOL_GLYPHS_2024.map(g => [g.key, g]));
        expect(Object.keys(byKey)).toEqual(['death', 'discord', 'fear', 'pain', 'sleep', 'stunning']);
        expect(byKey.discord.saveType).toBe('WIS');
        expect(byKey.death.saveType).toBe('CON');
        expect(byKey.fear.saveType).toBe('WIS');
        expect(byKey.pain.saveType).toBe('CON');
        expect(byKey.sleep.saveType).toBe('WIS');
        expect(byKey.stunning.saveType).toBe('WIS');
        expect(new Set(SYMBOL_GLYPHS_2024.map(g => g.saveType))).toEqual(new Set(['CON', 'WIS']));
    });

    it('edition diffs: Fear\'s drops-holding clause rides the 2014 chooser only; Sleep authors the 10-minute clause in BOTH editions', () => {
        expect(SYMBOL_GLYPHS_5E.find(g => g.key === 'fear').chooserText).toMatch(/drops whatever it is holding/);
        expect(SYMBOL_GLYPHS_2024.find(g => g.key === 'fear').chooserText).not.toMatch(/drops/i);
        expect(SYMBOL_GLYPHS_5E.find(g => g.key === 'sleep').durationText).toBe('10 minutes');
        expect(SYMBOL_GLYPHS_2024.find(g => g.key === 'sleep').durationText).toBe('10 minutes');
    });
});

describe('symbolHandler.handle — the cast face (chooser modal)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        savePromptCommon.buildSaveDc.mockReturnValue(15);
    });

    it('5e caster: the symbolGlyph modal carries the 8-glyph table, the spell-save DC, and the book-constant Death damage (the 5e row authors no damage field)', async () => {
        const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('symbolGlyph');
        expect(result.payload.attackerName).toBe(CASTER);
        expect(result.payload.saveDc).toBe(17);
        expect(result.payload.campaignName).toBe(CAMPAIGN);
        expect(result.payload.slotLevel).toBe(7);
        expect(result.payload.edition).toBe('5e');
        expect(result.payload.glyphs).toBe(SYMBOL_GLYPHS_5E);
        expect(result.payload.deathDamageExpression).toBe('10d10');
    });

    it('2024 caster: the 6-glyph table + the ROW\'S OWN damage ladder wins for Death (Data Authority)', async () => {
        const stats = makePlayerStats({ rules: '2024' });
        // A DISTINGUISHABLE rung ('8d10' ≠ the book constant '10d10') — proves
        // the resolver reads the row's ladder, not the constant.
        const spell = { level: 7, damage: { damage_type: 'Necrotic', damage_at_slot_level: { '7': '8d10', '8': '10d10', '9': '10d10' } } };

        const result = await handle(makeAction(spell), stats, CAMPAIGN, null);

        expect(result.payload.edition).toBe('2024');
        expect(result.payload.glyphs).toBe(SYMBOL_GLYPHS_2024);
        expect(result.payload.deathDamageExpression).toBe('8d10');
    });

    it('the Death ladder reads the highest rung AT or BELOW the cast level; with no rung below it the book constant stands (never a fabricated higher rung)', async () => {
        const stats = makePlayerStats({ rules: '2024' });
        const ladderAction = (ladder) => ({
            name: 'Symbol',
            spell: { level: 7, damage: { damage_type: 'Necrotic', damage_at_slot_level: ladder } },
            automation: { type: 'symbol' },
        });

        const below = await handle(ladderAction({ '5': '6d10', '8': '12d10', '9': '14d10' }), stats, CAMPAIGN, null);
        expect(below.payload.deathDamageExpression).toBe('6d10');

        const noneBelow = await handle(ladderAction({ '8': '12d10', '9': '14d10' }), stats, CAMPAIGN, null);
        expect(noneBelow.payload.deathDamageExpression).toBe('10d10');
    });

    it('falls back to buildSaveDc when the caster carries no spellAbilities.saveDc', async () => {
        const stats = makePlayerStats();
        delete stats.spellAbilities;

        const result = await handle(makeAction(), stats, CAMPAIGN, null);

        expect(savePromptCommon.buildSaveDc).toHaveBeenCalledWith({ saveDc: 'spell_save_dc' }, stats);
        expect(result.payload.saveDc).toBe(15);
    });

    it('Class A #1072: a spell row with NO level refuses the cast face — null (no modal), loud console.error, zero writes', async () => {
        // Built inline: makeAction's spell merge always carries level 7; the
        // corrupt face is a row WITHOUT a level — the retired `|| 7` tails (the
        // modal-payload slotLevel + the Death-glyph ladder rung) used to
        // fabricate it into the chooser modal and the armed record.
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = await handle(
            { name: 'Symbol', spell: { name: 'Symbol' }, automation: { type: 'symbol' } },
            makePlayerStats(), CAMPAIGN, null,
        );
        expect(result).toBeNull();
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][0]).toContain('symbolHandler');
        errorSpy.mockRestore();
    });
});

describe('symbolHandler.armSymbolGlyph — the armed-state write', () => {
    let errorSpy;
    beforeEach(() => {
        vi.clearAllMocks();
        // The honest-logging gate (bug-symbol-second-glyph-arm-silently-dropped):
        // the success faces require a CONFIRMED write receipt — the lane resolves
        // the final response; the unconfirmed faces are pinned below.
        runtimeState.setRuntimeValue.mockResolvedValue({ ok: true });
        combatData.getCurrentCombatRound.mockReturnValue(3);
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('writes the exact armed record onto the caster\'s activeBuffs + the symbol_armed log row', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [] });

        const result = await armSymbolGlyph({ casterName: CASTER, glyphKey: 'death', saveDc: 17, slotLevel: 7, edition: '5e', deathDamageExpression: '10d10', campaignName: CAMPAIGN });

        expect(result.armed).toBe(true);
        expect(result.record).toMatchObject({
            name: 'Symbol (Death)',
            effect: 'symbol',
            glyph: 'death',
            label: 'Death',
            saveType: 'CON',
            dcSuccess: 'half',
            damageExpression: '10d10',
            damageType: 'Necrotic',
            saveDc: 17,
            slotLevel: 7,
            caster: CASTER,
            armedRound: 3,
            phase: 'armed',
            activeRound: null,
        });
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(CASTER, 'activeBuffs', [result.record], CAMPAIGN);
        const armRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_armed');
        expect(armRow).toBeDefined();
        expect(armRow.characterName).toBe(CASTER);
        expect(armRow.description).toMatch(/inscribes a Symbol \(Death\)/);
        expect(armRow.description).toMatch(/armed until dispelled or triggered/);
        expect(armRow.description).toMatch(/CONSTITUTION|CON/);
    });

    it('a re-cast REFRESHES the standing record in place (the single-standing boundary) and drops any queued glow clock for the buff name', async () => {
        const stale = armedRecord({ phase: 'active', activeRound: 2 });
        runtimeByStore({
            [`${CASTER}.activeBuffs`]: [{ name: 'Bless', effect: 'bless' }, stale],
            [`${CASTER}.pendingExpirations`]: [
                { effects: [{ type: 'remove_active_buff', buffName: 'Symbol (Death)' }], rounds: 100 },
                { effects: [{ type: 'condition', condition: 'frightened' }], rounds: 10 },
            ],
        });

        await armSymbolGlyph({ casterName: CASTER, glyphKey: 'death', saveDc: 17, slotLevel: 7, edition: '5e', deathDamageExpression: '10d10', campaignName: CAMPAIGN });

        // The queued glow clock for THIS buff name is evicted; the unrelated
        // condition clock survives.
        const expiryWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations');
        expect(expiryWrites).toHaveLength(1);
        expect(expiryWrites[0][2]).toEqual([{ effects: [{ type: 'condition', condition: 'frightened' }], rounds: 10 }]);
        const buffWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeBuffs');
        expect(buffWrites).toHaveLength(1);
        expect(buffWrites[0][2]).toHaveLength(2);
        expect(buffWrites[0][2][0]).toEqual({ name: 'Bless', effect: 'bless' });
        expect(buffWrites[0][2][1].phase).toBe('armed');
        expect(buffWrites[0][2][1].activeRound).toBeNull();
    });

    it('refuses LOUD with zero writes on an unknown glyph key (the edition table is the authority)', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [] });

        const result = await armSymbolGlyph({ casterName: CASTER, glyphKey: 'hopelessness', saveDc: 17, slotLevel: 7, edition: '2024', campaignName: CAMPAIGN });

        expect(result.armed).toBe(false);
        expect(result.description).toMatch(/2024 glyph table has no "hopelessness"/);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('[symbolHandler] armSymbolGlyph refused'));
        // Zero STATE writes — the W13=A refusal ROW is the fleet contract.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        const refusalRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_refused');
        expect(refusalRow).toMatchObject({ reason: 'glyph_not_in_edition_table', characterName: CASTER });
    });

    it('refuses LOUD with zero writes on a non-finite save DC (no-fallback law)', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [] });

        const result = await armSymbolGlyph({ casterName: CASTER, glyphKey: 'death', saveDc: 'seventeen', slotLevel: 7, edition: '5e', campaignName: CAMPAIGN });

        expect(result.armed).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('is not finite'));
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('REGISTRY-FIRST: refuses LOUD with zero writes when the glyph\'s te key is missing from the registry', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [] });
        teDefs.getEffectDefinition.mockReturnValueOnce(undefined);

        const result = await armSymbolGlyph({ casterName: CASTER, glyphKey: 'discord', saveDc: 17, slotLevel: 7, edition: '5e', campaignName: CAMPAIGN });

        expect(result.armed).toBe(false);
        expect(result.description).toMatch(/symbol_discord.*not registered/);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('missing from the registry'));
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    // Honest-logging law (bug-symbol-second-glyph-arm-silently-dropped): the
    // symbol_armed row used to land before/independently of the server's merge
    // verdict — a 200 with `skipped:["Symbol (Fear)"]` (the record never
    // existed) still logged "inscribes a Symbol (Fear)". The write lane now
    // confirms every reachable shape; an UNCONFIRMED write refuses loudly with
    // zero log claims (the fleet refusal-row contract), never {armed:true}.
    it('refuses LOUD with ZERO log claims when the record write is unconfirmed (transport swallowed — no receipt)', async () => {
        runtimeState.setRuntimeValue.mockResolvedValueOnce(undefined);
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord({ name: 'Symbol (Pain)', glyph: 'pain', label: 'Pain' })] });

        const result = await armSymbolGlyph({ casterName: CASTER, glyphKey: 'fear', saveDc: 17, slotLevel: 7, edition: '5e', campaignName: CAMPAIGN });

        expect(result.armed).toBe(false);
        expect(result.description).toMatch(/could not be confirmed/);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('could not be confirmed'));
        const armRows = logPoster.addEntry.mock.calls.map(c => c[1]).filter(e => e.automationType === 'symbol_armed');
        expect(armRows).toHaveLength(0);
        const refusalRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_refused');
        expect(refusalRow).toMatchObject({ reason: 'record_write_unconfirmed', characterName: CASTER });
    });

    it('refuses LOUD with ZERO log claims when the record write is REFUSED by the server (non-ok receipt)', async () => {
        runtimeState.setRuntimeValue.mockResolvedValueOnce({ ok: false, status: 500 });
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [] });

        const result = await armSymbolGlyph({ casterName: CASTER, glyphKey: 'death', saveDc: 17, slotLevel: 7, edition: '5e', deathDamageExpression: '10d10', campaignName: CAMPAIGN });

        expect(result.armed).toBe(false);
        expect(result.description).toMatch(/could not be confirmed/);
        const armRows = logPoster.addEntry.mock.calls.map(c => c[1]).filter(e => e.automationType === 'symbol_armed');
        expect(armRows).toHaveLength(0);
        const refusalRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_refused');
        expect(refusalRow).toMatchObject({ reason: 'record_write_unconfirmed' });
    });
});

describe('symbolHandler.dispelSymbolGlyph — the class-5 GM-manual ender', () => {
    let errorSpy;
    beforeEach(() => {
        vi.clearAllMocks();
        // The honest-logging gate twin of the arm describe: a confirmed receipt
        // is required before the symbol_dispelled row may claim the removal.
        runtimeState.setRuntimeValue.mockResolvedValue({ ok: true });
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('removes the record, drops the queued glow clock, and logs the dispel', async () => {
        runtimeByStore({
            [`${CASTER}.activeBuffs`]: [armedRecord({ phase: 'active', activeRound: 2 })],
            [`${CASTER}.pendingExpirations`]: [{ effects: [{ type: 'remove_active_buff', buffName: 'Symbol (Death)' }], rounds: 100 }],
        });

        const result = await dispelSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN });

        expect(result.dispelled).toBe(true);
        const buffWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeBuffs');
        expect(buffWrites[0][2]).toEqual([]);
        const expiryWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations');
        expect(expiryWrites[0][2]).toEqual([]);
        const dispelRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_dispelled');
        expect(dispelRow.description).toMatch(/dispelled — the glyph ends without triggering/);
    });

    it('refuses LOUD with zero writes when no record stands', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [] });

        const result = await dispelSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN });

        expect(result.dispelled).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('dispelSymbolGlyph refused'));
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    // Honest-logging law twin: a one-of-many removal that the server could not
    // confirm must NOT log "is dispelled" — the record may still stand.
    it('refuses LOUD with ZERO log claims when the removal write is unconfirmed (no receipt)', async () => {
        runtimeState.setRuntimeValue.mockResolvedValueOnce(undefined);
        runtimeByStore({
            [`${CASTER}.activeBuffs`]: [
                armedRecord({ name: 'Symbol (Pain)', glyph: 'pain', label: 'Pain' }),
                armedRecord({ phase: 'active', activeRound: 2 }),
            ],
        });

        const result = await dispelSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN });

        expect(result.dispelled).toBe(false);
        expect(result.description).toMatch(/could not be confirmed/);
        const dispelRows = logPoster.addEntry.mock.calls.map(c => c[1]).filter(e => e.automationType === 'symbol_dispelled');
        expect(dispelRows).toHaveLength(0);
        const refusalRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_refused');
        expect(refusalRow).toMatchObject({ reason: 'record_write_unconfirmed', characterName: CASTER });
    });
});

describe('symbolHandler.triggerSymbolGlyph — the GM trigger (round latch + glow clock + dispatch)', () => {
    let errorSpy;
    beforeEach(() => {
        vi.clearAllMocks();
        runtimeState.setRuntimeValue.mockResolvedValue(undefined);
        // Booking-lane default (the player branch destructures the receipt): a
        // test that reaches dispatchTargetSaves' player leg without setting its
        // own receipt still gets a valid { promptId, promise } shape.
        savePromptCommon.createSaveListener.mockReturnValue({ promptId: 'symbol-test-guid', promise: Promise.resolve({}) });
        combatData.getCurrentCombatRound.mockReturnValue(5);
        combatData.loadCombatSummary.mockResolvedValue(csOf([
            { name: 'Goblin', type: 'monster', saveBonuses: { con: 1 } },
            { name: 'Fighter1', type: 'player' },
        ]));
        oncePerTurn.checkOncePerTurn.mockResolvedValue(null);
        oncePerTurn.markOncePerTurn.mockResolvedValue({ round: 5, activeCreature: CASTER });
        dice.rollD20.mockReturnValue(10);
        dice.rollExpression.mockReturnValue({ total: 55, rolls: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], modifier: 0, formula: '10d10' });
        applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: 55 });
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('refuses LOUD with zero writes when no armed record stands (no latch stamp, no dispatch)', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [] });

        const result = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Goblin'] });

        expect(result.triggered).toBe(false);
        expect(result.description).toMatch(/No armed Symbol \(death\) glyph/);
        expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('the once-per-turn ROUND LATCH refuses a same-round re-trigger (fleet popup, zero writes)', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord()] });
        oncePerTurn.checkOncePerTurn.mockResolvedValue({ type: 'popup', payload: { description: 'Symbol (Death) can only be used once per turn.' } });

        const result = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Goblin'] });

        expect(result.triggered).toBe(false);
        expect(result.popup.payload.description).toBe('Symbol (Death) can only be used once per turn.');
        expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('consults + stamps the latch on the caster\'s own store (holder-scoped, round-suffixed key)', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord()] });

        await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Goblin'] });

        expect(oncePerTurn.checkOncePerTurn).toHaveBeenCalledWith('Symbol (Death)', '_Symbol_death_triggerRound', CASTER, CAMPAIGN);
        expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith('Symbol (Death)', '_Symbol_death_triggerRound', { name: CASTER }, CAMPAIGN);
        // Family-doctrine double-burn guard (Class C latch-count family): the
        // commit face stamps the latch exactly once — a second same-round
        // trigger is refused by checkOncePerTurn before this face re-fires.
        expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
    });

    it('FIRST trigger: flips the record active, arms the 100-round GLOW clock (until:combat — the owner duration law), and logs the activation', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord()] });

        const result = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Goblin'] });

        expect(result.triggered).toBe(true);
        expect(result.glowArmed).toBe(true);
        // The record flipped to active (clone-first write).
        const buffWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeBuffs');
        expect(buffWrites[0][2][0].phase).toBe('active');
        expect(buffWrites[0][2][0].activeRound).toBe(5);
        // The glow clock: the book's "glows … for 10 minutes" ⇒ FINITE 100
        // rounds + until:'combat' (clauseDurationClock REAL — never Infinity).
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: CASTER,
            targetName: CASTER,
            effects: [{ type: 'remove_active_buff', buffName: 'Symbol (Death)' }],
            campaignName: CAMPAIGN,
            rounds: 100,
            until: 'combat',
        });
        const triggerRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_triggered');
        expect(triggerRow.description).toMatch(/is triggered! The glyph glows/);
        expect(triggerRow.description).toMatch(/100 rounds armed at 1 round = 6 seconds/);
    });

    it('a LATER-round re-trigger re-fires the glowing glyph WITHOUT re-arming the clock', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord({ phase: 'active', activeRound: 2 })] });

        const result = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Goblin'] });

        expect(result.triggered).toBe(true);
        expect(result.glowArmed).toBe(false);
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        const triggerRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_triggered');
        expect(triggerRow.description).toMatch(/glowing Symbol \(Death\) fires again/);
    });

    it('selection guard: an empty selection refuses BEFORE the latch stamp (zero writes); an unknown name is skipped loud while the known rows dispatch', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord()] });

        // Empty selection: refused before markOncePerTurn, zero state writes.
        const empty = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: [] });
        expect(empty.triggered).toBe(false);
        expect(empty.description).toMatch(/No creatures were selected/);
        expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

        // Partial selection: the unknown name is skipped loud; the known row dispatches.
        const partial = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['NotOnBoard', 'Goblin'] });
        expect(partial.triggered).toBe(true);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('"NotOnBoard" is not on the combat summary'));
        expect(partial.results).toHaveLength(1);
    });

    it('monsters auto-roll (fixpass#728 routing) — the Death glyph applies the rolled 10d10 Necrotic through the verified damage lane', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord()] });
        // rollD20 10 + con bonus 1 = 11 < DC 17 → failed save → FULL 55.
        dice.rollD20.mockReturnValue(10);

        const result = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Goblin'] });

        expect(savePromptService.sendSaveResult).toHaveBeenCalledWith(CAMPAIGN, 'Goblin', expect.objectContaining({ success: false, roll: 10, total: 11, saveBonus: 1 }));
        expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
            expect.anything(), 'Goblin', 55, ['Necrotic'],
            expect.objectContaining({ campaignName: CAMPAIGN, attackerName: CASTER, ignoreResistance: false }),
        );
        expect(result.results[0].text).toMatch(/takes 55 Necrotic from the Death glyph \(full/);
        expect(damageRollback.addTargetResult).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ targetName: 'Goblin', saveResult: 'failure', appliedDamage: 55 }));
    });

    it('players get the indefinite save prompt BOOKED through the fleet lane (createSaveListener — the book redispatchSaveResult reads for the cross-tab drain) + the pending save_result row (success: null) + the pending descriptor', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord()] });
        savePromptCommon.createSaveListener.mockReturnValue({ promptId: 'symbol-test-guid', promise: Promise.resolve({}) });

        const result = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Fighter1'] });

        // The booking lane (bug-symbol-trigger-modal-vanishes-player-saves-
        // unresolvable leg C): createSaveListener stamps the promptId into the
        // campaign's pendingSaveListenerPrompts book — the channel App.jsx
        // redispatchSaveResult reads to fire save-result table-wide. The raw
        // sendSavePrompt lane that left the promptId unbooked is GONE.
        expect(savePromptCommon.createSaveListener).toHaveBeenCalledWith(CAMPAIGN, {
            targetName: 'Fighter1',
            attackerName: CASTER,
            saveType: 'CON',
            saveDc: 17,
            sourceName: CASTER,
            suppressOutcomeLog: true,
        });
        expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
        expect(result.pending).toEqual([{ promptId: 'symbol-test-guid', targetName: 'Fighter1', saveType: 'CON', saveDc: 17 }]);
        const pendingRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'save_result' && e.targetName === 'Fighter1');
        expect(pendingRow.success).toBeNull();
        expect(pendingRow.description).toMatch(/must make a CON save \(DC 17\)/);
        // No auto-roll happened for the player.
        expect(dice.rollD20).not.toHaveBeenCalled();
    });

    it('refuses when the combat summary is unavailable (zero writes)', async () => {
        runtimeByStore({ [`${CASTER}.activeBuffs`]: [armedRecord()] });
        combatData.loadCombatSummary.mockResolvedValue(null);

        const result = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Goblin'] });

        expect(result.triggered).toBe(false);
        expect(result.description).toMatch(/combat summary is unavailable/);
        expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
    });
});

describe('symbolHandler.resolveSymbolTargetSave — per-glyph effect faces', () => {
    let errorSpy;
    beforeEach(() => {
        vi.clearAllMocks();
        runtimeState.setRuntimeValue.mockResolvedValue(undefined);
        combatData.loadCombatSummary.mockResolvedValue(csOf([{ name: 'Goblin', type: 'monster' }]));
        dice.rollExpression.mockReturnValue({ total: 55, rolls: [], modifier: 0, formula: '10d10' });
        applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: 55 });
        // Explicit per-test defaults — the immunity mocks are mutated by their
        // own tests and clearAllMocks does NOT strip mockReturnValue.
        automationService.playerIsImmuneToCondition.mockReturnValue(false);
        auraImmunity.auraCoversCondition.mockReturnValue(false);
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('Death FAILED: full 10d10 Necrotic through the verified damage lane + the save_result row', async () => {
        const result = await resolveSymbolTargetSave({ record: armedRecord(), targetName: 'Goblin', success: false, detail: { roll: 4, total: 5 }, characters: [], campaignName: CAMPAIGN });

        expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin', 55, ['Necrotic'], expect.objectContaining({ attackerName: CASTER }));
        const row = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'save_result');
        expect(row).toMatchObject({ success: false, saveType: 'CON', saveDc: 17, rollType: 'save-symbol', targetName: 'Goblin' });
        expect(result.text).toMatch(/takes 55 Necrotic/);
    });

    it('Death SUCCEEDED: HALF the roll (computeDamageAfterSave REAL arithmetic — 55 → 27)', async () => {
        // The verified damage lane echoes the post-resistance amount it dealt —
        // with no resistance on the row the dealt figure IS the halved 27.
        applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: 27 });

        const result = await resolveSymbolTargetSave({ record: armedRecord(), targetName: 'Goblin', success: true, detail: { roll: 18, total: 19 }, characters: [], campaignName: CAMPAIGN });

        expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin', 27, ['Necrotic'], expect.anything());
        expect(result.text).toMatch(/takes 27 Necrotic.*half/);
    });

    it('Discord FAILED (te glyph): the registry key stamps + the remove_target_effect clock (10 rounds / combat) + the grant row', async () => {
        const result = await resolveSymbolTargetSave({ record: DISCORD_RECORD, targetName: 'Goblin', success: false, detail: { roll: 4, total: 5 }, characters: [], campaignName: CAMPAIGN });

        expect(teDefs.registerTargetEffect).toHaveBeenCalledWith(CAMPAIGN, 'Goblin', 'symbol_discord', CASTER, { dc: 17, saveType: 'CON', duration: '1 minute' });
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: CASTER,
            targetName: 'Goblin',
            effects: [{ type: 'remove_target_effect', effectKey: 'symbol_discord', source: CASTER, target: 'Goblin' }],
            campaignName: CAMPAIGN,
            rounds: 10,
            until: 'combat',
        });
        const grantRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'symbol_discord_granted');
        expect(grantRow.description).toMatch(/10 rounds at 1 round = 6 seconds/);
        expect(result.text).toMatch(/the Discord effect takes hold/);
    });

    it.each([
        ['Fear', FEAR_RECORD, 'frightened', 'Frightened', 10, '1 minute'],
        ['Sleep', SLEEP_RECORD, 'unconscious', 'Unconscious', 100, '10 minutes'],
    ])('condition glyph FAILED (%s): the Tasha\'s-idiom stamp — condition + meta + the %i-round combat clock (the duration law) + the applied row', async (_name, record, condition, label, rounds, durationText) => {
        runtimeByStore({ 'Goblin.activeConditions': [], 'Goblin.activeConditionMeta': {} });

        const result = await resolveSymbolTargetSave({ record, targetName: 'Goblin', success: false, detail: { roll: 4, total: 5 }, characters: [], campaignName: CAMPAIGN });

        const condWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(condWrites[0][2]).toEqual([condition]);
        const metaWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditionMeta');
        expect(metaWrites[0][2][condition]).toEqual({ dc: 17, ability: String(record.saveType).toLowerCase() });
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: CASTER,
            targetName: 'Goblin',
            effects: [{ type: 'condition', condition }],
            campaignName: CAMPAIGN,
            rounds,
            until: 'combat',
        });
        const appliedRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'condition' && e.action === 'applied');
        expect(appliedRow).toMatchObject({ characterName: 'Goblin', condition: label, reason: 'Symbol spell' });
        expect(result.text).toMatch(new RegExp(`${label} for ${durationText}`));
    });

    it('a condition-immune target suppresses the stamp on a failed save (CLA-019 gate — Eyebite twin) and logs the auto-success', async () => {
        automationService.playerIsImmuneToCondition.mockReturnValue(true);
        // The character-level gate consults the target's character row
        // (Eyebite twin: `targetStats &&` — no row, no character-immune
        // answer; the aura lane above covers the row-less face).
        const result = await resolveSymbolTargetSave({ record: FEAR_RECORD, targetName: 'Goblin', success: false, detail: { roll: 4, total: 5 }, characters: [{ name: 'Goblin', computedStats: { name: 'Goblin' } }], campaignName: CAMPAIGN });

        const condWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(condWrites).toHaveLength(0);
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        const immuneRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'save_result');
        expect(immuneRow.success).toBe(true);
        expect(immuneRow.description).toMatch(/immune to frightened and automatically succeeds/);
        expect(damageRollback.addTargetResult).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ targetName: 'Goblin', saveResult: 'immune' }));
        expect(result.text).toMatch(/immune to frightened/);
    });

    it('an aura-covered condition suppresses too (the aura lane logs its own row)', async () => {
        auraImmunity.auraCoversCondition.mockReturnValue(true);

        const result = await resolveSymbolTargetSave({ record: FEAR_RECORD, targetName: 'Goblin', success: false, detail: { roll: 4, total: 5 }, characters: [], campaignName: CAMPAIGN });

        expect(auraImmunity.logAuraConditionImmunity).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Goblin', conditionKey: 'frightened' }));
        expect(result.text).toMatch(/immune/);
    });

    it('an aura-immunity lookup rejection aborts the resolution LOUD — no fail-open (no save_result row, no condition stamp)', async () => {
        auraImmunity.getAuraConditionImmunities.mockRejectedValueOnce(new Error('aura store down'));

        const result = await resolveSymbolTargetSave({ record: FEAR_RECORD, targetName: 'Goblin', success: false, detail: { roll: 4, total: 5 }, characters: [], campaignName: CAMPAIGN });

        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Aura immunity lookup failed'), expect.any(Error));
        expect(result.resolved).toBe(false);
        const saveRows = logPoster.addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'save_result');
        expect(saveRows).toHaveLength(0);
        const condWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(condWrites).toHaveLength(0);
    });

    it('a non-Death SUCCESS lands no effect (save_result + the success target-result only)', async () => {
        const result = await resolveSymbolTargetSave({ record: FEAR_RECORD, targetName: 'Goblin', success: true, detail: { roll: 18, total: 19 }, characters: [], campaignName: CAMPAIGN });

        const condWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(condWrites).toHaveLength(0);
        expect(teDefs.registerTargetEffect).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(damageRollback.addTargetResult).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ targetName: 'Goblin', saveResult: 'success', conditions: [] }));
        expect(result.text).toMatch(/succeeded on the WIS save/);
    });

    it('an unresolvable Death damage expression refuses LOUD (never fabricates damage)', async () => {
        dice.rollExpression.mockReturnValue(null);

        const result = await resolveSymbolTargetSave({ record: armedRecord(), targetName: 'Goblin', success: false, detail: {}, characters: [], campaignName: CAMPAIGN });

        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('unresolvable'));
        expect(result.text).toMatch(/could not be rolled/);
    });
});