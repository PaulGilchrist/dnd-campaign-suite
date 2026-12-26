// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-138 STAMP LANE (#1976-IMPROVE-AND-TRIM 2026-12-13) — Fey Reinforcements'
// arm-time "Skip Concentration" choice rides the modified-spell stamp
// (_noConcentrationChoice) produced by spellPreparationService.cla138. This
// file owns ONLY that stamp lane:
//   • the stamped cast writes ZERO caster concentration (Bug A kill);
//   • the no-Conc branch arms ONE hard expiry clock for EVERY summon (Bug B
//     kill — pre-fix only Create Thrall was clocked), under the owner duration
//     law (AGENTS.md 2026-11-29: 1 round = 6 seconds): ≥1-minute ⇒ FINITE
//     minutes×10 / hours×600 + the universal-ladder class marker (lane C:
//     'combat' <1h, 'rest' ≥1h — the it.each matrix rides every rung:
//     10 minutes ⇒ combat, 1 hour ⇒ rest, 2 rounds ⇒ null);
//     'Instantaneous' ⇒ ZERO clock, SILENT (lawful RAW verdict, not a defect);
//     unparseable ⇒ LOUD console.error refusal with NO fabricated default
//     (fix#351(b) deleted the `|| 10`);
//   • the free-cast / no-Concentration log label (Bug C kill).
//   • the te marker + cast label state the STAMPED duration (run2#1972 —
//     pre-fix BOTH hardcoded '1_minute'/'1 minute' regardless of the stamp):
//     '1 minute' ⇒ '1_minute', 'Up to 10 minutes' ⇒ '10_minutes',
//     'Up to 1 hour' ⇒ '1_hour', '2 rounds' ⇒ '2_rounds';
//     Instantaneous/unparseable ⇒ NO duration key
//     (the claim rides the same parser verdict as the clock).
// Fix commit 7f73b4a1b reverted-bug surface (A/B/C) is killed by the tests below.
// Scope boundaries (siblings read-only, homes honored — do NOT restate here):
//   • default (unstamped) lane — concentration + finite clock + slot log — is the
//     differential CONTROL owned by summonSpiritHandler.test.js (full commit
//     census). The stamp-vs-no-stamp toggle is proven across the suite: these
//     tests kill "stamp ignored" (concentration would be written), main's census
//     kills "always no-Concentration" (concentration must be written).
//   • the real expirationQueue consumer (finite+marker maturity + seam sweep) is
//     owned by expirationQueue.test.js (queue semantics) + addExpiration.test.js
//     (arming). The handler's PRODUCED args are pinned here, so no inline queue
//     re-run lives in this file — the wardingBondHandler twin defers the same way.
//   • the duration PARSER scaling (10 minutes ⇒ 100, 2 rounds ⇒ 2) is owned by
//     zoneDurationClock.test.js; the legs below ride it through the handler.
// Marker pins the SP-005 numbered displayName: getNextUniqueMonsterName always
// suffixes the sequence ("… 1" while combatSummary holds only the caster); the
// cast label carries the raw variant.name.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { confirmSummonSpirit } from './summonSpiritHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
    __esModule: true,
    default: { get: vi.fn(), set: vi.fn().mockResolvedValue({}) },
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../buffs/tempHpService.js', () => ({
    setTempHpOnKey: vi.fn(),
}));

vi.mock('../../../encounters/encounterToInitiative.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getMonsterSaveBonuses: vi.fn(() => ({ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 })),
    };
});

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { setTempHpOnKey } from '../buffs/tempHpService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'FeyRanger';
const VARIANT = 'Fey Spirit (Trickster)';
const DISPLAY = `${VARIANT} 1`; // SP-005 numbered displayName
const NOW = 1_735_000_000_000; // frozen sentinel: stamps ALL Date.now() outlets

const feySpiritTrickster = {
    index: 'fey-spirit-trickster', name: VARIANT, type: 'fey',
    armor_class: 12, hit_points: 30, damage_resistances: [], damage_immunities: [], immunities: [],
    saving_throws: {}, actions: [], reactions: [],
};

function rangerStats() {
    return {
        name: CASTER,
        level: 17,
        proficiency: 6,
        abilities: [{ name: 'Wisdom', bonus: 4 }, { name: 'Charisma', bonus: 0 }],
        spellAbilities: { toHit: 13, saveDc: 17, modifier: 4 },
    };
}

function summonFeyAction(spellOverrides = {}, metaCtx = {}) {
    return {
        name: 'Summon Fey',
        automation: {
            type: 'summon_spirit',
            typeLabel: 'Fey Spirit',
            baseLevel: 4,
            hpPerLevelAbove: 10,
            variants: [{ name: VARIANT, monsterIndex: 'fey-spirit-trickster' }],
        },
        spell: {
            level: 4,
            concentration: true,
            duration: 'Concentration, up to 1 hour',
            ...spellOverrides,
        },
        metaCtx,
    };
}

const despawnEffects = [{ type: 'remove_summoned_creatures', spell: 'Summon Fey' }];

function summonLogCalls() {
    return addEntry.mock.calls.filter(c => c[1].type === 'summons');
}

// CLA-138 label face (buildSummonCastLabel): free-cast pay truth + no-Conc
// prose carrying the STAMPED duration clause (run2#1972 — derived from the
// stamp, never hardcoded). ONE fixture template for every duration face:
// clause null ⇒ no parenthetical (Instantaneous/refused claims carry none).
const freeCastLabel = (clause) => `${CASTER} casts Summon Fey (free cast — no spell slot consumed), summoning ${VARIANT} (30/30 HP) — does not require Concentration${clause ? ` (duration ${clause})` : ''}.`;
const CLA138_LABEL = freeCastLabel('1 minute');

function teWrites() {
    return setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign' && c[1] === 'targetEffects');
}

describe('CLA-138 summonSpirit honors runtime no-Concentration choice', () => {
    let combatFixture;
    let dateSpy;
    let consoleSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        dateSpy = vi.spyOn(Date, 'now').mockReturnValue(NOW);
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        window.dispatchEvent = vi.fn();
        const store = { targetEffects: [] };
        getRuntimeValue.mockImplementation((entity, key) => (key in store && entity === 'campaign' ? store[key] : null));
        setRuntimeValue.mockImplementation((entity, key, value) => { store[key] = value; });
        combatFixture = {
            creatures: [{ name: CASTER, initiative: '15', initiativeBonus: 3, concentration: null }],
        };
        getCombatSummary.mockReturnValue(combatFixture);
        loadMonsters.mockResolvedValue([feySpiritTrickster]);
    });

    afterEach(() => {
        dateSpy.mockRestore();
        consoleSpy.mockRestore();
    });

    it('_noConcentrationChoice: NO caster concentration, one finite+marker clock, full-shape popup + runtime/log-parity free-cast log', async () => {
        // Spell shape mirrors the spellPreparationService CLA-138 stamp exactly.
        const action = summonFeyAction(
            { concentration: false, duration: '1 minute', _noConcentrationChoice: true },
            { freeCastUsed: true }
        );

        const result = await confirmSummonSpirit(action, rangerStats(), CAMPAIGN, VARIANT);

        // Full-shape popup (no timestamp — popup outlets carry none).
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Summon Fey',
                automationType: 'summon_spirit',
                description: `${CASTER} casts Summon Fey, summoning ${VARIANT}. It acts right after ${CASTER}.`,
                automation: action.automation,
            },
            logEntries: [{
                type: 'summons',
                characterName: CASTER,
                summonName: 'Fey Spirit',
                description: CLA138_LABEL,
                summonedCreatures: [DISPLAY],
                timestamp: NOW,
            }],
        });

        // Bug A kill: the stamp alone must drop the caster concentration write.
        expect(addConcentration).not.toHaveBeenCalled();

        // Bug B kill: ONE hard expiry clock with the full CLA-138 payload
        // (§38 one-clock rule; pre-fix, only createThrall got a clock here).
        // Owner duration law: the '1 minute' stamp is ≥1 minute ⇒ FINITE
        // minutes×10 = 10 rounds at 1 round = 6 seconds + until:'combat' sweep.
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: CASTER,
            targetName: CASTER,
            effects: despawnEffects,
            campaignName: CAMPAIGN,
            rounds: 10,
            until: 'combat',
        });

        // Exact-key pin: one targetEffects write carrying the stamped
        // '1 minute' clause ('1_minute' token — run2#1972 derived; byte-stable
        // with the pre-fix literal on THIS face because the stamp reads '1 minute').
        expect(teWrites()).toHaveLength(1);
        expect(teWrites()[0][2]).toEqual([
            { target: DISPLAY, source: CASTER, effect: 'summoned', summonSource: 'spell', duration: '1_minute' },
        ]);

        // Bug C kill: full-shape own-composition log entry under the frozen
        // NOW (payment truth + clock truth + SP-005 numbered summon name).
        const summonLogs = summonLogCalls();
        expect(summonLogs).toHaveLength(1);
        expect(summonLogs[0][1]).toEqual({
            type: 'summons',
            characterName: CASTER,
            summonName: 'Fey Spirit',
            description: CLA138_LABEL,
            summonedCreatures: [DISPLAY],
            timestamp: NOW,
        });

        // No-side-effect guard: CLA-138 free cast is not the CLA-066 thrall lane —
        // no create_thrall_applied prose, no thrall temp HP writes.
        expect(addEntry.mock.calls.some(c => c[1].automationType === 'create_thrall_applied')).toBe(false);
        expect(setTempHpOnKey).not.toHaveBeenCalled();
    });

    it.each([
        { label: '≥1 minute scales (10 minutes ⇒ 100 rounds — not a hardcoded 10)', duration: 'Up to 10 minutes', rounds: 100, until: 'combat', marker: '10_minutes', clause: '10 minutes' },
        { label: '≥1 hour rides the rest ladder (1 hour ⇒ 600 rounds, until rest — not combat)', duration: 'Up to 1 hour', rounds: 600, until: 'rest', marker: '1_hour', clause: '1 hour' },
        { label: 'sub-minute stays a finite rounds:N clock (until null, no marker)', duration: '2 rounds', rounds: 2, until: null, marker: '2_rounds', clause: '2 rounds' },
    ])('stamped no-Conc finite duration — $label', async ({ duration, rounds, until, marker, clause }) => {
        const action = summonFeyAction(
            { concentration: false, duration, _noConcentrationChoice: true },
            { freeCastUsed: true }
        );

        await confirmSummonSpirit(action, rangerStats(), CAMPAIGN, VARIANT);

        expect(addConcentration).not.toHaveBeenCalled();
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: CASTER,
            targetName: CASTER,
            effects: despawnEffects,
            campaignName: CAMPAIGN,
            rounds,
            until,
        });
        // run2#1972: the te marker's duration CLAIMS THE STAMPED clause — the
        // pre-fix hardcoded '1_minute' regardless of the stamp is dead here.
        // Marker, label, and clock all derive from the same stamped duration.
        expect(teWrites()).toHaveLength(1);
        expect(teWrites()[0][2]).toEqual([
            { target: DISPLAY, source: CASTER, effect: 'summoned', summonSource: 'spell', duration: marker },
        ]);
        // Label face: the prose claims the stamped clause too.
        const summonLogs = summonLogCalls();
        expect(summonLogs).toHaveLength(1);
        expect(summonLogs[0][1].description).toBe(freeCastLabel(clause));
    });

    it('_noConcentrationChoice with an instantaneous stamped duration: ZERO clock, board still commits (#351(b) guard)', async () => {
        // The guard-leg: even a stamped-choice cast whose duration text reads
        // 'Instantaneous' must NOT inherit a fabricated clock — same RAW law that
        // keeps Find Steed despawn-free — yet the summon itself still lands
        // (popup, marker).
        const action = summonFeyAction(
            { concentration: false, duration: 'Instantaneous', _noConcentrationChoice: true },
            { freeCastUsed: true }
        );

        const result = await confirmSummonSpirit(action, rangerStats(), CAMPAIGN, VARIANT);

        expect(result.type).toBe('popup');
        expect(addConcentration).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        // SILENT-legitimate pin: Instantaneous is a lawful RAW verdict (disk
        // Find Steed), not a data defect — the LOUD-refusal console.error must
        // NOT fire here (contrast the unparseable test below). A mutant that
        // drops the instantaneous guard falls through to the parser's loud
        // refusal with the SAME zero-clock/zero-claim outcome; the silent
        // console is the only observable difference, so it is pinned here.
        expect(consoleSpy).not.toHaveBeenCalled();
        // run2#1972: Instantaneous claims NO duration — the marker carries no
        // duration key at all (pre-fix it hardcoded '1_minute' here too) and
        // the label prose carries no parenthetical.
        expect(teWrites()).toHaveLength(1);
        expect(teWrites()[0][2]).toEqual([
            { target: DISPLAY, source: CASTER, effect: 'summoned', summonSource: 'spell' },
        ]);
        const summonLogs = summonLogCalls();
        expect(summonLogs).toHaveLength(1);
        expect(summonLogs[0][1].description).toBe(freeCastLabel(null));
    });

    it('_noConcentrationChoice with an unparseable stamped duration: LOUD refusal, no clock, no fabricated default (fix#351(b))', async () => {
        // The loud seam: an unparseable, NON-instantaneous duration on the no-Conc
        // lane must console.error the refusal verdict and clock NOTHING (the
        // deleted `|| 10` must not resurrect) while the summon itself still
        // commits. The :355-era SILENT concentration-path counterpart is now a
        // LOUD refusal pinned in main — this is a different seam.
        const action = summonFeyAction(
            { concentration: false, duration: 'Until dispelled', _noConcentrationChoice: true },
            { freeCastUsed: true }
        );

        const result = await confirmSummonSpirit(action, rangerStats(), CAMPAIGN, VARIANT);

        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('Unparseable no-Concentration summon duration "Until dispelled"')
        );
        expect(result.type).toBe('popup');
        expect(addConcentration).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        // run2#1972: a refused clock claims nothing — the marker carries no
        // duration key (the pre-fix '1_minute' hardcode is dead here too).
        expect(teWrites()).toHaveLength(1);
        expect(teWrites()[0][2]).toEqual([
            { target: DISPLAY, source: CASTER, effect: 'summoned', summonSource: 'spell' },
        ]);
    });
});
