// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0268 BASE lane: the generic staged-roar engine in roarService.js on the
// Androsphinx-canonical path — hardcoded ROAR_STAGES default-table bytes
// (DC 18 ladder) verbatim envelope swap (cited by
// MonsterCardModal.staged-roar.test.jsx: "stage leg table bytes + exhausted→
// null owned by roarService.test.js"), the roarStageNumber parser + strict
// isStagedRoarAction flag, the loud-resolve/silent-build split, and the
// default-table 4-click escalation. STAGED_ROAR_MAX_DEFAULT (demoted #1411 —
// zero external importers) is pinned live only via the no-authored-uses
// default arm in the parser test.
// FIREWALL vs MA-1502 lane (roarService.ma1502-sphinx-of-valor.test.js):
// the Valor roar_stages[] payload, authored-row guards, the real-disk
// near-miss rows (lion / Valor 'First Roar'), un-staged→null resolves and the
// androsphinx payload-absence firewall live THERE — re-cited, not re-grown
// here. The corrupt-face pair is reciprocal: authoredStageMech's retired
// Thunder tail is pinned THERE, defaultStageMech's tail here. Generic
// gate/spend formats are owned by monsterAbilityUses.test.js (gate truth
// table, spend-log description bytes, refusal popup/log builder,
// double-spend guard bytes): this lane COMPOSES them on the default-table row
// without re-pinning their byte formats. Per-stage click ctx (saveType/
// dc_success/formula/conditions/repeatSave as the save lane sees them) is
// owned by MonsterCardModal.staged-roar.test.jsx — this lane pins the
// service-level envelope bytes only.
// repeat_save seam (verbatim ownership): this lane STAMPS the seam bytes only —
// round-seam clock = MA-0048 owner (saveProcessing.armRepeatSaveClause →
// trackFrightfulPresence), generic repeat roller owner repeatSaveService
// #1405. NO-CLOCK mandatory: the stamped repeat_save carries an exact
// key-set with NO rounds/seconds/expiry keys and NO `effect` key (⇒ never the
// generic roller); the minutes×10 recipe is NOT executed in roarService.js.
// fix#347 retired by the no-legacy-compat sweep (2026-11-16): string-uses rows
// were the last non-numeric shape on disk, so the retired arm's surviving
// behavior (non-numeric uses folds silently to the default cap) is pinned as
// the default-cap arm below.
// 2026-12-25 maintain pass (trim): dropped within-test redundancy — the
// gate/resolve/parser consistency loop (dup of the 4-click escalation compose
// + modal per-stage ctx pins), the duplicate overrun branch, direct
// build(0)/build(-1) calls (the used:-1 bypass resolve covers the stage-0
// path), key-ORDER pins (the full-envelope toEqual already pins values AND
// extra-key absence), `not.toBe` identity (input-purity toEqual covers),
// per-click save_type (CANON envelope owns the bytes), the row
// roar_stages-absence line (already in the key-set toEqual + MA-1502
// reciprocal), stagedRoarMaxUses(realRow) (row census owns maxUses).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cloneDeep } from 'lodash';
import monstersData from '../../../../public/data/monsters.json';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { addEntry } from '../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import {
    isStagedRoarAction,
    roarStageNumber,
    buildRoarStageAction,
    resolveRoarStageAction,
    stagedRoarMaxUses,
} from './roarService.js';
import {
    monsterAbilitySaveUsesGate,
    spendMonsterAbilityUse,
    MONSTER_SPELL_USES_KEY,
} from '../../encounters/monsterAbilityUses.js';
import { extractConditionsFromSaveEffect } from '../../../components/encounter/MonsterCardHelpers.js';
import { extractDamageDiceFromDescription } from '../../../components/encounter/MonsterCardModal.jsx';

const monsterName = 'Androsphinx 1';
const campaignName = 'test-campaign';

function rawRoarRow() {
    return monstersData.find(m => m.index === 'androsphinx').actions.find(a => a.name === 'Roar');
}

// Argument-keyed STATEFUL store fake: THROW on unknown owner/key/campaign/arity;
// reads return snapshots so escalation composes against what prior spends
// actually wrote (no hand-maintained counter).
function installStore() {
    const state = {};
    getRuntimeValue.mockImplementation(function (...args) {
        const [target, key] = args;
        if (args.length !== 2 || target !== monsterName || key !== MONSTER_SPELL_USES_KEY) {
            throw new Error(`[MA-0268 base test] unexpected getRuntimeValue call: ${JSON.stringify(args)}`);
        }
        return { ...(state[key] ?? {}) };
    });
    setRuntimeValue.mockImplementation(async function (...args) {
        const [target, key, value, campaign] = args;
        if (args.length !== 4 || target !== monsterName || key !== MONSTER_SPELL_USES_KEY || campaign !== campaignName) {
            throw new Error(`[MA-0268 base test] unexpected setRuntimeValue call: ${JSON.stringify(args)}`);
        }
        if (!value || typeof value !== 'object') {
            throw new Error(`[MA-0268 base test] setRuntimeValue payload must be the uses map, got ${JSON.stringify(value)}`);
        }
        state[key] = value;
    });
    return state;
}

// Verbatim ROAR_STAGES canonical bytes (the base lane OWNS these strings —
// the modal lane cites them, the Valor lane never sees them). The stage-3
// repeat_save:null and stages-1/2 exact repeat_save key-sets inside these
// fixtures ARE the NO-CLOCK census: nothing in the stamped envelope can carry
// rounds/seconds/expiry keys or an `effect` key.
const CANON_STAGES = [
    {
        name: 'Roar 1 of 3',
        saveType: 'Wisdom',
        dcSuccess: 'none',
        damage: null,
        damageType: null,
        description: 'First Roar (1 of 3). The sphinx emits a magical roar. Each creature within 500 feet of the sphinx and able to hear the roar must make a saving throw. Each creature that fails a DC 18 Wisdom saving throw is frightened for 1 minute. A frightened creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. This roar deals no damage.',
        saveEffect: 'First Roar (1 of 3): Failure: frightened for 1 minute. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. Success: no effect. This effect deals no damage.',
        conditions: ['frightened'],
        repeatSave: { condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 },
    },
    {
        name: 'Roar 2 of 3',
        saveType: 'Wisdom',
        dcSuccess: 'none',
        damage: null,
        damageType: null,
        description: 'Second Roar (2 of 3). The sphinx emits a louder magical roar. Each creature within 500 feet of the sphinx and able to hear the roar must make a saving throw. Each creature that fails a DC 18 Wisdom saving throw is deafened and frightened for 1 minute. A frightened creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. This roar deals no damage.',
        saveEffect: 'Second Roar (2 of 3): Failure: deafened and frightened for 1 minute. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. Success: no effect. This effect deals no damage.',
        conditions: ['deafened', 'frightened'],
        repeatSave: { condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 },
    },
    {
        name: 'Roar 3 of 3',
        saveType: 'Constitution',
        dcSuccess: 'half',
        damage: '8d10',
        damageType: 'Thunder',
        description: 'Third Roar (3 of 3). The sphinx emits its loudest magical roar. Each creature within 500 feet of the sphinx and able to hear the roar must make a saving throw. Each creature makes a DC 18 Constitution saving throw. On a failed save, a creature takes 44 (8d10) thunder damage and is knocked prone. On a successful save, the creature takes half as much damage and isn\'t knocked prone.',
        saveEffect: 'Third Roar (3 of 3): Failure: 44 (8d10) thunder damage and knocked prone. Success: half damage and not knocked prone.',
        conditions: ['prone'],
        repeatSave: null,
    },
];

beforeEach(() => {
    vi.resetAllMocks();
    installStore();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('MA-0268 disk: Androsphinx Roar row arms the base engine (DC 18, maxUses 3)', () => {
    it('exact row key-set — stage-neutral (no dc_success/roar_stages keys); numeric 3/day gate; union 8d10 prose for the swap to shed', () => {
        const row = rawRoarRow();
        // The key-set IS the census: no authored roar_stages payload (default
        // table selected by payload ABSENCE — reciprocal firewall pinned in
        // the MA-1502 lane) and no row-level dc_success (§MA-1436 stage
        // neutrality: the CON leg + half live ONLY in ROAR_STAGES).
        expect(Object.keys(row)).toEqual(['name', 'description', 'save_dc', 'maxUses', 'staged_roar', 'usage', 'save_type', 'save_effect', 'damage_dice_primary', 'damage_type_primary']);
        expect(row.staged_roar).toBe(true);
        expect(row.maxUses).toBe(3);
        expect(row.save_dc).toBe(18);
        expect(row.save_type).toBe('Wisdom');
        expect(row.usage).toEqual({ type: 'per day', times: 3 });
        // The row's row-level 8d10/Thunder + union prose are what the per-
        // stage swap sheds on the damageless stages:
        expect(row.damage_dice_primary).toBe('8d10');
        expect(row.damage_type_primary).toBe('Thunder');
        expect(row.description).toMatch(/First Roar\. Each creature that fails a DC 18 Wisdom/);
        expect(row.description).toMatch(/Third Roar\. Each creature makes a DC 18 Constitution/);
    });
});

describe('MA-0268 canonical stage swap — exact envelope bytes (cited by MonsterCardModal.staged-roar lane)', () => {
    it('stages 1-3 build full envelopes verbatim; damageless stages shed the union 8d10 including the description fallback; repeat_save stamps the MA-0048 seam with no clock keys', () => {
        const row = rawRoarRow();
        const pristine = cloneDeep(row);
        CANON_STAGES.forEach((c, i) => {
            const stage = i + 1;
            const s = buildRoarStageAction(row, stage);
            // Full-envelope toEqual: every row key preserved, the stage legs
            // swapped, dc_success/repeat_save appended, NOTHING else — the
            // extra-key absence is what makes the stamped repeat_save a
            // NO-CLOCK seam (no rounds/seconds/expiry keys, no `effect` key
            // ⇒ saveProcessing routes to the FP-specific MA-0048 leg, never
            // the generic repeatSaveService #1405; minute→rounds conversion
            // is NOT here):
            expect(s).toEqual({
                ...pristine,
                name: c.name,
                description: c.description,
                save_dc: 18,
                save_type: c.saveType,
                dc_success: c.dcSuccess,
                damage_dice_primary: c.damage,
                damage_type_primary: c.damageType,
                save_effect: c.saveEffect,
                repeat_save: c.repeatSave,
            });
            // the swap MUST defeat extractDamageDiceFromDescription's fallback
            // (pre-fix union re-extraction of 8d10 on the damageless stages):
            expect(extractDamageDiceFromDescription(s.description, s.damage_dice_primary)).toBe(c.damage);
            expect(extractConditionsFromSaveEffect(s.save_effect)).toEqual(c.conditions);
        });
        // input purity: building never mutates the disk row.
        expect(row).toEqual(pristine);
    });
});

describe('MA-0268 stage parser + strict flag + default cap', () => {
    it('roarStageNumber derives stage from the persisted counter (0→1, 2→3, exhausted→null, non-numeric→0→1); flag is strict true; no-authored-uses rows fold silently to the default cap 3', () => {
        const row = rawRoarRow();
        expect(roarStageNumber(row, {})).toBe(1);
        expect(roarStageNumber(row, { Roar: 1 })).toBe(2);
        expect(roarStageNumber(row, { Roar: 2 })).toBe(3);
        expect(roarStageNumber(row, { Roar: 3 })).toBeNull();
        expect(roarStageNumber(row, { Roar: 5 })).toBeNull();
        // :0-swallow census: non-numeric stored counter coerces to 0 → stage 1.
        expect(roarStageNumber(row, { Roar: 'junk' })).toBe(1);

        // Strict flag is the ONLY qualifier — string 'true' and numeric 1 are
        // NOT true (real-disk near-miss rows pinned in the MA-1502 lane):
        expect(isStagedRoarAction({ name: 'Roar', staged_roar: 'true' })).toBe(false);
        expect(isStagedRoarAction({ name: 'Roar', staged_roar: 1 })).toBe(false);

        // Default-cap arm (STAGED_ROAR_MAX_DEFAULT, demoted #1411): a row
        // authoring NO numeric uses folds silently to a 3-stage ladder — the
        // null side of ??, no NaN arm (fix#347 retired), zero loud noise:
        expect(stagedRoarMaxUses({})).toBe(3);
        const noUses = { name: 'Roar', staged_roar: true };
        expect(roarStageNumber(noUses, {})).toBe(1);
        expect(roarStageNumber(noUses, { Roar: 3 })).toBeNull(); // exhausts at the default cap
        // omitted usesGate: used defaults to 0 → stage 1 resolves from the
        // default table with no row-level save_dc invented:
        const s = resolveRoarStageAction({ action: noUses, usesGate: null });
        expect(s.name).toBe('Roar 1 of 3');
        expect(s.save_dc).toBeUndefined();
    });
});

describe('MA-0268 loud-vs-silent split (base row) — resolve is loud, build is silent', () => {
    it('overrun refusal prints exact console.error bytes (em-dash included), never a phantom stage; out-of-index build stays silent — even via the negative-used loud-guard bypass', () => {
        const row = rawRoarRow();
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(resolveRoarStageAction({ action: row, usesGate: { used: 3, maxUses: 3 } })).toBeNull();
        expect(err).toHaveBeenCalledWith('[roarService] MA-0268 stage overrun: Roar stage 4 > max 3 — no stage resolution.');
        // silent arm (split pinned reciprocal at MA-1502 lane): out-of-index
        // build resolves null WITHOUT console:
        err.mockClear();
        expect(buildRoarStageAction(row, 4)).toBeNull();
        // loud-guard bypass quirk: used:-1 → stage 0 passes the `>` check and
        // dies silently inside build — still never a phantom stage.
        expect(resolveRoarStageAction({ action: row, usesGate: { used: -1, maxUses: 3 } })).toBeNull();
        expect(err).not.toHaveBeenCalled();
        err.mockRestore();
    });
});

describe('MA-0268 4-click escalation — stateful compose: spends advance the stage, 4th refuses zero-write', () => {
    it('clicks 1-3 spend one use each through the store fake (exact write tuples); click 4: exhausted gate, loud overrun + double-spend refusal, one refusal log, zero 4th write', async () => {
        const row = rawRoarRow();
        const state = installStore();

        for (let click = 1; click <= 3; click++) {
            const stored = getRuntimeValue(monsterName, MONSTER_SPELL_USES_KEY);
            const usesGate = monsterAbilitySaveUsesGate(row, stored);
            expect(usesGate.exhausted).toBe(false);
            expect(roarStageNumber(row, stored)).toBe(click);
            const stageAction = resolveRoarStageAction({ action: row, usesGate });
            expect(stageAction.name).toBe(`Roar ${click} of 3`);
            const spend = await spendMonsterAbilityUse({
                monsterName,
                use: { useKey: usesGate.useKey, maxUses: usesGate.maxUses, actionName: stageAction.name },
                targetName: 'TestPC',
                campaignName,
                deps: { getRuntimeValue, setRuntimeValue, addEntry },
            });
            expect(spend).toBe(3 - click);
            // store advanced through the fake's WRITE path, not by hand:
            expect(state[MONSTER_SPELL_USES_KEY]).toEqual({ Roar: click });
        }

        // write-budget full tuples (#1341 — exactly 3, audited positionally):
        expect(setRuntimeValue.mock.calls).toEqual([
            [monsterName, MONSTER_SPELL_USES_KEY, { Roar: 1 }, campaignName],
            [monsterName, MONSTER_SPELL_USES_KEY, { Roar: 2 }, campaignName],
            [monsterName, MONSTER_SPELL_USES_KEY, { Roar: 3 }, campaignName],
        ]);

        // click 4: exhausted gate — no stage, no spend, one refusal log, no
        // 4th write. Both refusals stay loud (exact bytes owned by the
        // loud/silent split test above and monsterAbilityUses.test.js):
        const finalGate = monsterAbilitySaveUsesGate(row, getRuntimeValue(monsterName, MONSTER_SPELL_USES_KEY));
        expect(finalGate.exhausted).toBe(true);
        expect(roarStageNumber(row, getRuntimeValue(monsterName, MONSTER_SPELL_USES_KEY))).toBeNull();
        addEntry.mockClear();
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(resolveRoarStageAction({ action: row, usesGate: finalGate })).toBeNull();
        expect(await spendMonsterAbilityUse({
            monsterName,
            use: { useKey: finalGate.useKey, maxUses: finalGate.maxUses, actionName: 'Fourth click' },
            targetName: 'TestPC',
            campaignName,
            deps: { getRuntimeValue, setRuntimeValue, addEntry },
        })).toBeNull();
        expect(err).toHaveBeenCalledTimes(2); // overrun + double-spend guard
        // seam identity only (builder COPY owned by monsterAbilityUses.test.js):
        // roar_refused fired, abilityName canonical, no spend logged:
        const logs = addEntry.mock.calls.map(c => c[1]);
        expect(logs).toHaveLength(1);
        expect(logs[0].type).toBe('automation');
        expect(logs[0].automationType).toBe('roar_refused');
        expect(logs[0].abilityName).toBe('Roar');
        expect(setRuntimeValue.mock.calls.length).toBe(3);
        err.mockRestore();
    });
});

describe('MA-0268 corrupt default-table face — the Thunder fabrication retired (fixpass#1142, S80 face [c])', () => {
    it('a damage stage with NO authored row type stamps honest null + loud error; damageless stages stay silent', () => {
        const row = rawRoarRow();
        // Corrupt face: the disk row's authored Thunder removed (census: the
        // real Androsphinx row authors it → this is corrupt-only).
        const corrupt = { ...row, damage_type_primary: undefined };
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        // stages 1-2 carry no dice → no type, no noise (the damageDice gate —
        // byte-identical to the healthy face):
        expect(buildRoarStageAction(corrupt, 1).damage_type_primary).toBeNull();
        expect(buildRoarStageAction(corrupt, 2).damage_type_primary).toBeNull();
        expect(err).not.toHaveBeenCalled();
        // stage 3 deals 8d10 with no authored type → honest null + loud:
        const s3 = buildRoarStageAction(corrupt, 3);
        expect(s3.damage_dice_primary).toBe('8d10');
        expect(s3.damage_type_primary).toBeNull();
        expect(err).toHaveBeenCalledWith(expect.stringContaining('NO authored damage_type_primary'));
        // MUTANT: revert the `?? 'Thunder'` tails → the null pin reddens.
        err.mockRestore();
    });
});