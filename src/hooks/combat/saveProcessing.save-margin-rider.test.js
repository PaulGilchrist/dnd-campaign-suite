// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// GENERIC save-margin-rider authority (MA-0639 origin: Drow Hand Crossbow
// "If the saving throw fails by 5 or more, the target is also unconscious
// while poisoned in this way"). applySaveMarginRider is armed SOLELY by the
// structured context.saveMargin {failsBy, also} (parser: parseSaveMarginClause,
// live monsters.json save_margin rows) and rides BOTH save forks gated on the
// base condition actually landing ("unconscious WHILE poisoned"): the
// rider-only damageless composite (applyDamagelessSaveConditions, MA-0560)
// and the damage-bearing leg (applySaveDamage, MA-1351). Margin = saveDc −
// saveTotal (all bane/bless/omen folds already in saveTotal); lands at
// margin >= failsBy, never below. ONE merged clock per grant carries both
// legs, its expiry derived from the base clause's AUTHORED duration via the
// canonical zoneDurationClock parsers (OWNER DURATION LAW, AGENTS.md restated
// 2026-11-29 — 1 round = 6 seconds: sub-minute "N rounds" stays a plain
// finite clock with NO marker; ≥1-minute durations arm the FINITE count at
// that rate — "1 minute" Thri-Kreen ⇒ 10 + until:'combat', "1 hour" drow ⇒
// 600 + until:'rest' — maturity OR sweep, whichever hits first;
// `rounds: Infinity` is RETIRED). A row with NO numeric authored duration
// rides a sweep-marker clock with NO fabricated count (MA-1215) — a
// DEFENSIVE lane only: every live save_margin row authors a duration (the
// Homunculus Bite composite harvests "for 1 minute" from its DESCRIPTION via
// the parser's description fallback, MonsterCardHelpers.js:399-402, and
// rides the finite 10-round clock — its live-row bands are pinned in
// saveProcessing.ma1000-homunculus-margin-band.test.js). Byte-inert for
// every clauseless row. Genericity is proved on the Thri-Kreen Bite live row
// (also: 'paralyzed', DC 11) — threshold AND rider condition come from data,
// not the drow's 5/'unconscious'.
// 2026-12-13 trim (cite-skips, never re-anchored here): the two live rows'
// disk bytes + parsed margins (drow: MonsterCardHelpers.save-margin.test.js;
// Thri-Kreen row bytes, parse, repeat_save AND the shallow fail arm:
// MonsterCardModal.ma1584-thri-kreen-bite-margin.test.jsx — the latter via
// the real buildSaveOptions transport); the queue-side ladder/maturity/seam
// proof (expirationQueue.test.js) and twin-condition expiry eviction
// (clearExpirationEffects.condition-expiry-log.test.js). The former
// clauseless / duration-less / sub-minute clock-shape tests consolidated
// into ONE margin-shape matrix below.
// Maintained twins delegate here for generic rider mechanics:
// - saveProcessing.ma1000-homunculus-margin-band.test.js (rider-only bands)
// - saveProcessing.ma1351-pseudodragon-sting-margin.test.js (damage-bearing bands)
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const conditionLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
    // Recorded merged writes: the combat-scoped regression runs the REAL
    // clearExpirationEffects, whose condition legs go through
    // setRuntimeObject (clearExpirationEffects.js:62).
    setRuntimeObject: (name, obj) => { runtimeStore[`${name}.__merged`] = obj; },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        guid: () => 'id-' + Math.random().toString(36).slice(2),
        // Real-name passthrough: the combat-scoped regression below runs the
        // REAL clearExpirationEffects (stripConditionsMerged uses
        // utils.getName); identity keeps the filter honest.
        getName: (name) => String(name ?? '').trim(),
    },
}));

const rollExpression = vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => ({ promise: new Promise(() => {}) }),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { conditionLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Drow 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 11 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toLowerCase(),
    computeDamageAfterEvasion: (total, saveSuccess) => (saveSuccess ? Math.floor(total / 2) : total),
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    // Lane C (2026-11-29): mirrors of the real pure ladder exports
    // (expirationQueue.js re-exports ./durationLadder.js) — this suite owns
    // the addExpiration bytes; the exhaustive ladder proof lives in
    // expirationQueue.test.js.
    sweepClassForRounds: (rounds) => {
        if (!Number.isFinite(rounds)) return undefined;
        if (rounds < 10) return undefined;
        if (rounds < 600) return 'combat';
        if (rounds < 14400) return 'rest';
        return 'longRest';
    },
    sweepClassEarlyEndCopy: (until) => {
        if (until === 'combat') return 'a new combat or a rest ends it earlier';
        if (until === 'rest') return 'a rest ends it earlier';
        if (until === 'longRest') return 'a long rest ends it earlier';
        return null;
    },
    addExpiration: (...args) => addExpiration(...args),
}));

import { readFileSync } from 'node:fs';
import { processSaveRoll } from './saveProcessing.js';
import { parseSaveMarginClause } from '../../components/encounter/MonsterCardHelpers.js';

const campaignName = 'test-campaign';
const DROW = 'Drow 1';
const THRI_KREEN = 'Thri-Kreen 1';
const TARGET = 'Bandit 1';

// Live monsters.json rows — the disk save_margin keys buildAbilitySaveRollContext
// forwards into the rider-only save-chip context (autoDamageFormula null: the
// rider-only composite fork, MA-0560 — the save chip pays NO damage).
const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const rowOf = (monster, action) => monsters.find(m => m.name === monster).actions.find(a => a.name === action);
const DROW_ROW = rowOf('Drow', 'Hand Crossbow');
const TK_ROW = rowOf('Thri-Kreen', 'Bite');
// Real parser (live-lane parity): { failsBy, also } + the base clause's
// authored duration ("1 hour" / "1 minute") used by the grant-log prose.
const marginOf = row => parseSaveMarginClause(row);

// Rider-only save-chip context: shallow-band saveConditions carry the base
// condition; the deep-band rider rides the structured saveMargin key.
const saveChipContext = (total, { saveDc, attackerName, actionName, saveMargin }) => ({
    saveDc,
    saveType: 'CON',
    attackerName,
    actionName,
    dcSuccess: null,
    autoDamageFormula: null,
    saveConditions: ['poisoned'],
    saveMargin,
    effectiveD20: total,
    effectiveBonus: 0,
});

const drowContext = (total, saveMargin = marginOf(DROW_ROW)) =>
    saveChipContext(total, { saveDc: DROW_ROW.save_dc, attackerName: DROW, actionName: DROW_ROW.name, saveMargin });

// Thri-Kreen context carries the row's structured repeat_save exactly as the
// live disk-row transport does — its repeat-save leg lands as an `automation`
// row (repeatSaveService) outside the applied-condition pins, and its
// presence forks the rider grant-log's release advisory onto the honest
// turn-END repeat-save copy (vs the drow wake-on-damage/shake shape).
const thriKreenContext = (total) => ({
    ...saveChipContext(total, { saveDc: TK_ROW.save_dc, attackerName: THRI_KREEN, actionName: TK_ROW.name, saveMargin: marginOf(TK_ROW) }),
    repeatSave: TK_ROW.repeat_save,
});

async function resolveNpcSave(context) {
    await processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'npc' },
        characterName: TARGET,
        campaignName,
        context: { ...context, effectiveBonus: 0 },
        bonus: 0,
        r1: context.effectiveD20,
        r2: null,
        logEntry: vi.fn(),
        setPopupHtml: vi.fn(),
    });
}

const appliedLogs = () => conditionLogs.filter(e => e.type === 'condition' && e.action === 'applied');

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    conditionLogs.length = 0;
});

describe('save-margin-rider (generic)', () => {
    it.each([
        { label: 'boundary — deep (margin === failsBy)', total: 8, conditions: ['poisoned', 'unconscious'], clock: true },
        { label: 'shallow — base only (margin 4 < failsBy)', total: 9, conditions: ['poisoned'], clock: false },
        { label: 'success (margin 0)', total: 13, conditions: undefined, clock: false },
    ])('drow band, total $total: $label', async ({ total, conditions, clock }) => {
        await resolveNpcSave(drowContext(total));

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(conditions);
        expect(addExpiration).toHaveBeenCalledTimes(clock ? 1 : 0);
    });

    it('deep fail (nat 3, margin 10): full grant contract — meta, named log, ONE merged owner-law clock, NO damage', async () => {
        await resolveNpcSave(drowContext(3));

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['poisoned', 'unconscious']);
        expect(runtimeStore[`${TARGET}.activeConditionMeta`].unconscious).toMatchObject({ source: DROW });
        const uncons = appliedLogs().find(e => e.condition === 'Unconscious');
        expect(appliedLogs().map(e => e.condition)).toEqual(['Poisoned', 'Unconscious']);
        expect(uncons.sourceName).toBe(DROW);
        expect(uncons.sourceAbility).toBe('Hand Crossbow');
        // Parity pin: the drow-shaped grant-log copy is byte-locked — the
        // data-driven template must keep emitting the canonical drow prose,
        // now with the finite owner-law round math (1 hour × 600 at 1 round
        // = 6 seconds) + the CLASS-TRUE early-end copy (lane C ladder: an
        // hour-scale rider reads 'a rest ends it earlier', never the
        // initiative-roll claim) derived from the authored duration.
        expect(uncons.description).toBe('Bandit 1 failed the save by 10 (DC 13, total 3) — also unconscious while poisoned (1 hour — lasts 600 rounds at 1 round = 6 seconds; a rest ends it earlier; waking on damage/shake is GM-enforced).');
        expect(addExpiration).toHaveBeenCalledTimes(1);
        // Owner duration law (AGENTS.md restated 2026-11-29, lane C ladder):
        // the authored "1 hour" is the FINITE count at 1 round = 6 seconds
        // (hours × 600) carrying the class until:'rest' — ≥1h <24h drains at
        // a short OR long rest ONLY, never an initiative roll; `rounds:
        // Infinity` retired.
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            attackerName: DROW,
            targetName: TARGET,
            campaignName,
            rounds: 600,
            until: 'rest',
            effects: [
                { type: 'condition', condition: 'poisoned' },
                { type: 'condition', condition: 'unconscious' },
            ],
        }));
        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });

    // Genericity pin (bug save-margin-rider-hardcoded-log-prose, was a
    // deliberate it.fails FIXME): deep fail at the Thri-Kreen's own threshold
    // proves threshold AND rider condition come from data, the merged clock
    // follows the row's authored duration ("1 minute" ⇒ the FINITE 10-round
    // owner-law count + until:combat marker — 1 round = 6 seconds), and the
    // grant-log prose is
    // data-derived — naming margin.also (Paralyzed), the row's duration +
    // derived round math, and the row's release advisory (turn-END repeat
    // save from the structured
    // repeat_save key) — never the drow-specific facts.
    it('deep fail at the data threshold: paralyzed + merged finite owner-law clock (10 rounds + marker) + data-derived prose', async () => {
        await resolveNpcSave(thriKreenContext(TK_ROW.save_dc - 5));

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['poisoned', 'paralyzed']);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            rounds: 10,
            until: 'combat',
            effects: [
                { type: 'condition', condition: 'poisoned' },
                { type: 'condition', condition: 'paralyzed' },
            ],
        }));
        const log = appliedLogs().find(e => e.condition === 'Paralyzed');
        expect(log.description).toBe('Bandit 1 failed the save by 5 (DC 11, total 6) — also paralyzed while poisoned (1 minute — lasts 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier; the poisoned target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success).');
        expect(log.description).not.toMatch(/unconscious/i);
        expect(log.description).not.toMatch(/1 hour/i);
    });

    // Margin-shape → grant+clock matrix (owner duration law rungs + the two
    // defensive shapes; AGENTS.md restated 2026-11-29). The finite+marker
    // rungs on LIVE rows are pinned elsewhere in this file (drow "1 hour" ⇒
    // 600/rest in the full-contract pin, Thri-Kreen "1 minute" ⇒ 10/combat
    // in the genericity pin); this matrix owns the remaining three shapes:
    // clauseless (byte-inert — no rider, no clock), no authored duration
    // (MA-1215 — the rider lands but the merged clock rides the until:'combat'
    // sweep marker with NO fabricated count; a DEFENSIVE lane — no live disk
    // row exercises it, every save_margin row authors a duration), and
    // sub-minute (policy floor — plain finite rounds:N, NO marker).
    // Fixtures arm through the REAL parseSaveMarginClause transport (a
    // synthetic save_effect that authors no "for N" duration) rather than a
    // hand-built key clone; the parser contract itself (duration-less parse,
    // "2 rounds" harvest) is owned by MonsterCardHelpers.save-margin.test.js.
    const DURATIONLESS_MARGIN = parseSaveMarginClause({
        save_margin: { fails_by: 5, also: 'Unconscious' },
        save_effect: 'Failure: be poisoned.',
    });
    const SUB_MINUTE_MARGIN = parseSaveMarginClause({
        save_margin: { fails_by: 5, also: 'Unconscious' },
        save_effect: 'Failure: the target is poisoned for 2 rounds.',
    });

    it.each([
        {
            label: 'clauseless row (no structured key): byte-inert — base poisoned only, no rider, no clock',
            margin: null,
            conditions: ['poisoned'],
            logs: ['Poisoned'],
            clock: null,
        },
        {
            label: 'no authored duration (MA-1215): rider + sweep-owned clock, NO fabricated count',
            margin: DURATIONLESS_MARGIN,
            conditions: ['poisoned', 'unconscious'],
            logs: ['Poisoned', 'Unconscious'],
            clock: { rounds: null, until: 'combat' }, // never a laundered constant, never Infinity
        },
        {
            label: 'sub-minute authored (policy floor): plain finite rounds:2 clock, NO marker',
            margin: SUB_MINUTE_MARGIN,
            conditions: ['poisoned', 'unconscious'],
            logs: ['Poisoned', 'Unconscious'],
            clock: { rounds: 2, until: null },
        },
    ])('saveMargin shape — $label', async ({ margin, conditions, logs, clock }) => {
        await resolveNpcSave(drowContext(3, margin));

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(conditions);
        expect(appliedLogs().map(e => e.condition)).toEqual(logs);
        expect(addExpiration).toHaveBeenCalledTimes(clock ? 1 : 0);
        if (clock) {
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                rounds: clock.rounds,
                until: clock.until,
                effects: [
                    { type: 'condition', condition: 'poisoned' },
                    { type: 'condition', condition: 'unconscious' },
                ],
            }));
        }
    });

    it('immunity to the base condition blocks the rider too (unconscious WHILE poisoned)', async () => {
        const automationService = await import('../../services/combat/automation/automationService.js');
        automationService.playerIsImmuneToCondition.mockImplementationOnce(() => true);
        // _characters feeds applyFailedSaveConditions' ward-identity lookup.
        await resolveNpcSave({ ...drowContext(3), _characters: [{ name: TARGET }] });

        expect(runtimeStore[`${TARGET}.activeConditions`]).toBeUndefined();
        expect(appliedLogs()).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalled();
    });

    it('no double-grant when unconscious already present: condition unchanged, still one clock', async () => {
        runtimeStore[`${TARGET}.activeConditions`] = ['unconscious'];
        await resolveNpcSave(drowContext(3));

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['unconscious', 'poisoned']);
        expect(addExpiration).toHaveBeenCalledTimes(1);
    });

    // DURATION POLICY regression (fix#9 pattern, wardingBondHandler.test.js
    // twin): route the PRODUCED stamp (addExpiration args captured below)
    // through the REAL expirationQueue consumer — the drow's FINITE 600-round
    // owner-law clock does not mature BEFORE its count at round seams (no
    // wall-clock advance) and drains EARLY at the rest-seam sweep (the
    // until:'rest' marker wins the race whenever a short OR long rest lands
    // before appliedRound + 600; a new initiative roll must NOT drain it).
    it('finite+marker rider clock does not mature before its count and drains at the seam sweep', async () => {
        const queue = await vi.importActual('../../services/rules/effects/expirationQueue.js');

        await resolveNpcSave(drowContext(3)); // drow row: authored "1 hour"

        const args = addExpiration.mock.calls[0][0];
        expect(args.rounds).toBe(600); // 1 hour × 600 at 1 round = 6 seconds — finite, never Infinity
        expect(args.until).toBe('rest'); // lane C ladder: hour-scale rider ⇒ 'rest'

        // Producer args feed the real queue (mocked runtime store backend).
        queue.addExpiration(args);
        const armed = runtimeStore[`${DROW}.pendingExpirations`];
        expect(armed).toHaveLength(1);
        expect(armed[0]).toMatchObject({
            target: TARGET, expiryRounds: 600, until: 'rest', expireOnCreatureName: null,
        });

        // Round seam BELOW the count (appliedRound 1 + 600 = 601): retained
        // SILENT, zero writes — the clock ages only with round seams, never
        // wall-clock, and never before its authored count matures.
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(queue.processExpirationList(armed, 600, DROW, campaignName, TARGET))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();

        // Combat-boundary seam (lane C drain matrix): a NEW INITIATIVE ROLL
        // must NOT drain the 'rest' class — the entry SURVIVES newCombat —
        // then the short-rest sweeper clears it BEFORE maturity: both
        // condition legs are cleared and the queue empties.
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: DROW })).toBe(0);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: DROW, seam: 'shortRest' })).toBe(1);
        expect(runtimeStore[`${DROW}.pendingExpirations`]).toEqual([]);
        // The swept entry's clearExpirationEffects ran: the merged condition
        // write strips both legs (clearExpirationEffects.js:62 lane).
        const cleared = runtimeStore[`${TARGET}.__merged`];
        expect(cleared.activeConditions).toEqual([]);
    });
});
