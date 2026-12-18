// @maintained-by-ai 2026-12-10
// MA-0048 frightful-presence-specific seam ONLY: the Adult Blue Dracolich
// "Frightful Presence" disk row (monsters.json, DC 18 WIS, dc_success none,
// legacy repeat_save with NO `effect` key) byte-builds the save context
// through extractConditionsFromSaveEffect and the FAILED-save player-prompt
// lane routes armRepeatSaveClause down the FP-specific trackFrightfulPresence
// leg — frightful_presence te + ONE merged owner-law finite clock
// (2026-11-29 duration-law reversion: authored 1 minute at 1 round = 6
// seconds ⇒ rounds: 10 + the until: 'combat' sweep marker; `rounds: Infinity`
// RETIRED, the laundering-hardcoded constant stays gone)
// that strips te + Frightened then grants the 24h immunity via the
// frightful_presence_immunity_grant clause, zero damage.
// Lane 6 facet 3 (2026-11-29): armRepeatSaveClause forwards the authored
// repeat_save.duration_minutes as the service's autoSuccessMinutes — the
// minutes:2 leg proves the thread actually forwards (not a hardcoded 1);
// the Charisma-shape leg pins the row's save_type winning the repeat fork
// and a minutes-less row riding the service default without fabrication.
// W1(a) ROUTING RULING (2026-12-18, .opencode/plans/test-maintain-gated.md
// SESSION 25 Wave 1): the FP leg keys on repeat_save.condition==='frightened'
// — NOT on the absence of `effect` — so the arcanaloth Banishing Claw legacy
// shape (repeat_save={save_type:'Charisma'}, no condition) arms NOTHING here
// (its turn-END repeat is owned by soulTomeTrapService). The old
// "arcanaloth-shape rides the FP service default" pin is flipped to the
// fixed-routing census (shape leg + disk-honest end-to-end leg below).
// (2026-12-10 trim: the disk-verbatim duration_minutes:1 leg was redundant —
// the end-to-end test below resolves the disk row verbatim and pins the same
// envelope/clock; its fingerprint folded into that test.)
// Generic legs are owned elsewhere: fail/success condition grants —
// saveProcessing.failed-save-conditions.test.js; FP success face + refusal
// gate on disk rows (NPC inline lane) —
// saveProcessing.ma1997-smaug-frightful-presence.test.js (+ ma2026-tiamat
// twin); service-internal arming, dedup, guards, default-minutes path and
// turn-END repeat consumer —
// services/rules/features/frightfulPresenceService.test.js; immunity_grant
// expiry — services/rules/effects/clearExpirationEffects.frightful-presence.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const conditionLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

const rollExpression = vi.fn(() => ({ total: 17, rolls: [5, 6, 6], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
}));

let pendingSaveResolve = null;
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => {
        const promise = new Promise((resolve) => { pendingSaveResolve = resolve; });
        return { promise };
    },
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { conditionLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Adult Blue Dracolich 1' }),
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 224 }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toLowerCase(),
    computeDamageAfterEvasion: (total, saveSuccess) => (saveSuccess ? Math.floor(total / 2) : total),
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
    playerIsImmuneToCondition: () => false,
}));

const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: (...args) => addExpiration(...args),
}));

import { processSaveRoll } from './saveProcessing.js';
import { extractConditionsFromSaveEffect } from '../../components/encounter/MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const DRACOLICH = 'Adult Blue Dracolich 1';
const TARGET = 'ElderPaladin';
const FP_ROW = monstersData.find(m => m.index === 'adult-blue-dracolich').actions.find(a => a.name === 'Frightful Presence');
const ARCANALOTH = monstersData.find(m => m.index === 'arcanaloth');
const BANISHING_CLAW_ROW = ARCANALOTH.actions.find(a => a.name === 'Banishing Claw (Requires Soul Tome)');

// Context byte-built from the DATA row itself — the modal forwards exactly
// these fields (buildAbilitySaveRollContext: save_dc/dc_success/
// success_immunity/repeat_save verbatim, saveConditions via the extractor),
// so the kept test locks row → FP-arm end to end.
const fpContext = () => ({
    saveDc: FP_ROW.save_dc,
    saveType: FP_ROW.save_type,
    attackerName: DRACOLICH,
    actionName: FP_ROW.name,
    dcSuccess: FP_ROW.dc_success,
    autoDamageFormula: null,
    saveConditions: extractConditionsFromSaveEffect(FP_ROW.save_effect),
    successImmunity: FP_ROW.success_immunity,
    repeatSave: FP_ROW.repeat_save,
});

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    conditionLogs.length = 0;
});

describe('MA-0048 Frightful Presence adjudication', () => {
    it('failed save vs disk-row context (DC 18 WIS, fail-only fear, legacy repeat_save): grants Frightened, FP te + merged finite owner-law clock (rounds: 10 + until:combat marker) with 24h-immunity-grant leg armed, zero damage, no success-face immunity', async () => {
        const promise = processSaveRoll({
            rollType: 'save',
            target: { name: TARGET, type: 'player' },
            characterName: TARGET,
            campaignName,
            context: fpContext(),
            logEntry: vi.fn(),
            setPopupHtml: vi.fn(),
        });
        pendingSaveResolve({ success: false, roll: 4, total: 4, saveBonus: 0, rawRolls: [], mode: 'normal' });
        await promise;

        // Row → context extraction lock (DC 18, fail-only fear, W1(a) FP
        // fork: repeat_save names NO te `effect` AND keys condition:
        // 'frightened' → trackFrightfulPresence; duration_minutes:1 disk
        // fingerprint folded in from the retired disk-verbatim leg — the
        // envelope below pins its forwarded value).
        expect(fpContext()).toMatchObject({
            saveDc: 18,
            dcSuccess: 'none',
            saveConditions: ['frightened'],
            successImmunity: { effect: 'frightful_presence_immunity', duration: '24_hours', duration_minutes: 1440 },
            repeatSave: { condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 },
        });
        expect(FP_ROW.repeat_save.effect).toBeUndefined();

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['frightened']);
        const applied = conditionLogs.find(e => e.type === 'condition' && e.action === 'applied');
        expect(applied).toMatchObject({ characterName: TARGET, condition: 'Frightened', sourceName: DRACOLICH });

        const tes = runtimeStore['campaign.targetEffects'] || [];
        // Exact envelope (strongest form): the duration byte carries the
        // authored minute clause; NO rounds byte on the te — the retired
        // laundering-hardcoded constant must never return to the envelope.
        expect(tes).toEqual([{
            target: TARGET, effect: 'frightful_presence', source: DRACOLICH,
            condition: 'frightened', saveType: 'Wisdom', dc: FP_ROW.save_dc,
            duration: '1_minute', autoSuccessMinutes: 1, until: 'combat',
        }]);
        // ONE merged owner-law clock — FINITE 10 rounds (authored 1 minute at
        // 1 round = 6 seconds) + the until:'combat' sweep marker: strip te +
        // Frightened, then grant the 24h immunity ("or the effect ends").
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toEqual({
            attackerName: DRACOLICH, targetName: TARGET, campaignName,
            rounds: 10, until: 'combat',
            effects: [
                { type: 'remove_target_effect', effectKey: 'frightful_presence', source: DRACOLICH, target: TARGET },
                { type: 'condition', condition: 'frightened' },
                { type: 'frightful_presence_immunity_grant' },
            ],
        });
        expect(conditionLogs.some(e => e.automationType === 'frightful_presence_tracked')).toBe(true);
        // success-immunity must NOT fire on the fail face
        expect(tes.some(te => te.effect === 'frightful_presence_immunity')).toBe(false);
        expect(conditionLogs.some(e => e.automationType === 'frightful_presence_immunity_granted')).toBe(false);

        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });
});

// LANE 6 FACET 3 (2026-11-29): armRepeatSaveClause no longer DROPS the
// authored repeat_save.duration_minutes byte — it forwards it as the FP
// service's autoSuccessMinutes parameter (fix#29 signature), retiring the
// service-side FP_FRIGHTENED_MINUTES stopgap assumption for authored rows.
// The minutes:2 leg proves the thread actually forwards (all seven disk FP
// rows author duration_minutes:1, value-identical to the default — pinned
// end-to-end by the MA-0048 test above); the Charisma-shape leg pins that a
// condition-carrying row authoring NO minutes still rides the service default
// (undefined hits the parameter default — nothing is fabricated here) AND that
// the row's save_type wins the `repeatSave.save_type || saveType` repeat fork.
// W1(a) (2026-12-18): the arcanaloth Banishing Claw shape (no effect, no
// condition) is the NO-CONSUMER census — the FP leg stays barred; the old pin
// that routed it through trackFrightfulPresence is flipped below.
describe('lane 6 facet 3: repeat_save bytes forwarded through armRepeatSaveClause', () => {
    async function resolveWithRepeatSave(repeatSave) {
        const promise = processSaveRoll({
            rollType: 'save',
            target: { name: TARGET, type: 'player' },
            characterName: TARGET,
            campaignName,
            context: { ...fpContext(), repeatSave },
            logEntry: vi.fn(),
            setPopupHtml: vi.fn(),
        });
        pendingSaveResolve({ success: false, roll: 4, total: 4, saveBonus: 0, rawRolls: [], mode: 'normal' });
        await promise;
    }

    it('forwarded-authored leg: synthesized duration_minutes:2 row arms rounds:20 + autoSuccessMinutes:2 + "2_minutes" te byte — the authored value reaches the service, not the stopgap default', async () => {
        await resolveWithRepeatSave({ ...FP_ROW.repeat_save, duration_minutes: 2 });

        expect(runtimeStore['campaign.targetEffects']).toEqual([{
            target: TARGET, effect: 'frightful_presence', source: DRACOLICH,
            condition: 'frightened', saveType: 'Wisdom', dc: FP_ROW.save_dc,
            duration: '2_minutes', autoSuccessMinutes: 2, until: 'combat',
        }]);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toEqual(expect.objectContaining({ rounds: 20, until: 'combat' }));
        const tracked = conditionLogs.find(e => e.automationType === 'frightful_presence_tracked');
        expect(tracked.description).toContain('auto-succeeds after 2 minutes — lasts 20 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier');
    });

    it('row-save_type leg (Adult White/Gold Charisma FP disk shape, condition-keyed per W1(a)): the row save_type wins the repeat fork over the context save, undefined minutes rides the service default (autoSuccessMinutes:1, rounds:10) — this seam fabricates nothing', async () => {
        await resolveWithRepeatSave({ condition: 'frightened', save_type: 'Charisma' });

        expect(runtimeStore['campaign.targetEffects']).toEqual([{
            target: TARGET, effect: 'frightful_presence', source: DRACOLICH,
            condition: 'frightened', saveType: 'Charisma', dc: FP_ROW.save_dc,
            duration: '1_minute', autoSuccessMinutes: 1, until: 'combat',
        }]);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toEqual(expect.objectContaining({ rounds: 10, until: 'combat' }));
    });

    it('W1(a) no-consumer leg (arcanaloth Banishing Claw disk shape repeat_save={save_type:"Charisma"} — no effect, no condition): the FP leg stays BARRED — zero te writes, zero clocks, zero tracked logs (the misroute the ruling closed: it used to arm frightful_presence + strip a Frightened condition never held + grant immunity + log a false FP row)', async () => {
        expect(BANISHING_CLAW_ROW.repeat_save).toEqual({ save_type: 'Charisma' }); // honest legacy non-FP disk fingerprint
        await resolveWithRepeatSave(BANISHING_CLAW_ROW.repeat_save);

        expect(runtimeStore['campaign.targetEffects']).toBeUndefined();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(conditionLogs.some(e => e.automationType === 'frightful_presence_tracked')).toBe(false);
    });

    it('W1(a) disk-honest leg: the real arcanaloth Banishing Claw row (context byte-built from the row exactly like buildAbilitySaveRollContext) routes NO FP state — its turn-END repeat is owned by soulTomeTrapService, not this fork', async () => {
        const promise = processSaveRoll({
            rollType: 'save',
            target: { name: TARGET, type: 'player' },
            characterName: TARGET,
            campaignName,
            context: {
                saveDc: BANISHING_CLAW_ROW.save_dc,
                saveType: BANISHING_CLAW_ROW.save_type,
                attackerName: ARCANALOTH.name,
                actionName: BANISHING_CLAW_ROW.name,
                dcSuccess: BANISHING_CLAW_ROW.dc_success,
                autoDamageFormula: null,
                saveConditions: extractConditionsFromSaveEffect(BANISHING_CLAW_ROW.save_effect),
                successImmunity: BANISHING_CLAW_ROW.success_immunity,
                repeatSave: BANISHING_CLAW_ROW.repeat_save,
            },
            logEntry: vi.fn(),
            setPopupHtml: vi.fn(),
        });
        pendingSaveResolve({ success: false, roll: 4, total: 4, saveBonus: 0, rawRolls: [], mode: 'normal' });
        await promise;

        expect(runtimeStore['campaign.targetEffects']).toBeUndefined();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(conditionLogs.some(e => e.automationType === 'frightful_presence_tracked')).toBe(false);
    });
});
