// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1502: Sphinx of Valor "Roar" launcher — row-authored staged roar payload.
// Pre-fix the row was ['name','description','uses'] ONLY with uses:"3/Day"
// STRING (Number()=NaN → gate-null; that string→null class is owned by
// monsterAbilityUses.test.js) and no staged_roar key → byte-inert prose
// launcher (§949 fingerprint). The fix reuses the MA-0268 canonical staged-
// roar path, generalized via a ROW-AUTHORED structured `roar_stages[]`
// payload (§88 rays[] / §MA-1436 variants[] convention) carrying Valor's own
// DC 20 ladder:
//   stage 1 (WIS DC 20): fail → frightened 1 minute, ZERO damage;
//   stage 2 (WIS DC 20): fail → paralyzed 1 minute + prose repeat-save clause
//     (turn-END repeater §70 GM-enforced — repeat_save:null authored on ALL
//     three stages on purpose: the MA-0048 fallback arms the frightened FP te
//     and would over-grant Frightened/Paralysis machinery Valor doesn't own);
//   stage 3 (CON DC 20): fail → 8d10 thunder + prone / success half.
// THIS lane owns: the Valor disk census (row + authored payload), the
// authored-payload stage-swap envelopes (buildRoarStageAction over
// roar_stages[] — the authoredStageMech branch), the authored-payload corrupt
// face (fixpass#1142), and launcher exclusivity (single staged entrypoint,
// real-disk near-misses, un-staged→null, the androsphinx payload-absence
// firewall). Cited, not re-pinned: engine parser + loud-vs-silent split +
// default-table escalation compose and the exhausted→null return with exact
// overrun bytes → roarService.test.js (MA-0268 base lane); gate truth-table,
// spend cycle, refusal + double-spend bytes → monsterAbilityUses.test.js;
// click threading (picker legs, spend-log stage labels, 4th-click refusal
// face) → MonsterCardModal.ma1502-staged-roar.test.jsx. Dual-ruleset note:
// monsters.json is shared data (no 2024/ monster corpus — public/data/2024/
// holds classes/spells/etc only), so DC/legs are disk-identical under both
// rulesets; nothing here branches on rules version.
import { describe, it, expect, vi } from 'vitest';
import { cloneDeep } from 'lodash';
import monstersData from '../../../../public/data/monsters.json';

import {
    isStagedRoarAction,
    roarStageNumber,
    buildRoarStageAction,
    resolveRoarStageAction,
} from './roarService.js';
import { monsterAbilitySaveUsesGate } from '../../encounters/monsterAbilityUses.js';
import { extractConditionsFromSaveEffect } from '../../../components/encounter/MonsterCardHelpers.js';
import { extractDamageDiceFromDescription } from '../../../components/encounter/MonsterCardModal.jsx';

function valorRoarRow() {
    return monstersData.find(m => m.index === 'sphinx-of-valor').actions.find(a => a.name === 'Roar');
}

function androsphinxRoarRow() {
    return monstersData.find(m => m.index === 'androsphinx').actions.find(a => a.name === 'Roar');
}

// REAL disk near-miss names (zero invented rows): lion's plain 'Roar' and
// Valor's coexisting manual 'First Roar' carry no staged_roar flag.
const lionRoarRow = () => monstersData.find(m => m.index === 'lion').actions.find(a => a.name === 'Roar');
const valorFirstRoarRow = () => monstersData.find(m => m.index === 'sphinx-of-valor').actions.find(a => a.name === 'First Roar');

describe('MA-1502 disk: Valor Roar launcher row arms the numeric gate (NaN-string fix)', () => {
    it('exact row key-set, numeric uses:3 (NaN-string fingerprint locked out), DC 20 stage-neutral row, live gate', () => {
        const row = valorRoarRow();
        expect(Object.keys(row)).toEqual(['name', 'description', 'uses', 'maxUses', 'staged_roar', 'save_dc', 'save_type', 'save_effect', 'damage_dice_primary', 'damage_type_primary', 'range', 'usage', 'roar_stages']);
        expect(row.uses).toBe(3);
        expect(row.maxUses).toBe(3);
        expect(row.staged_roar).toBe(true);
        expect(row.save_dc).toBe(20);
        expect(row.usage).toEqual({ type: 'per day', times: 3 });
        // §MA-1436: row-level fields stay stage-neutral (union prose, first-stage save).
        expect(row.save_type).toBe('Wisdom');
        expect(row.range).toBe('500-foot Emanation');

        // Regression fingerprint: the OLD shape (uses:"3/Day" string, no
        // maxUses) produced NO gate at all. The string→null gate class itself
        // is pinned by monsterAbilityUses.test.js (legacy NaN uses-string
        // row); pinned here is that the REAL row arms a live gate and
        // exhausts at 3:
        expect(monsterAbilitySaveUsesGate(row, {})).toEqual({ useKey: 'Roar', maxUses: 3, used: 0, remaining: 3, exhausted: false });
        expect(monsterAbilitySaveUsesGate(row, { Roar: 3 }).exhausted).toBe(true);
    });
});

describe('MA-1502 authored roar_stages[] payload (row beats hardcoded table)', () => {
    it('3-deep DC 20 ladder with Valor legs, repeat_save:null on ALL stages (FP fallback barred), exact key-sets double as the NO-CLOCK census', () => {
        const stages = valorRoarRow().roar_stages;
        expect(stages.length).toBe(3);
        expect(stages.map(s => s.stage)).toEqual([1, 2, 3]);
        expect(stages.map(s => s.label)).toEqual(['First Roar (1 of 3)', 'Second Roar (2 of 3)', 'Third Roar (3 of 3)']);
        expect(stages.map(s => s.save_dc)).toEqual([20, 20, 20]);
        expect(stages.map(s => s.save_type)).toEqual(['Wisdom', 'Wisdom', 'Constitution']);
        expect(stages.map(s => s.dc_success)).toEqual(['none', 'none', 'half']);
        // Exact dict key-sets (stages 1/2 share one shape; only stage 3 authors
        // damage). The key-set census IS the NO-CLOCK census: nothing outside
        // these lists can carry minutes/rounds/seconds/expiry keys — "1 minute"
        // is combat-scoped prose only, never a minutes×10 countdown.
        expect(Object.keys(stages[0])).toEqual(['stage', 'label', 'description', 'save_dc', 'save_type', 'dc_success', 'save_effect', 'repeat_save']);
        expect(Object.keys(stages[1])).toEqual(['stage', 'label', 'description', 'save_dc', 'save_type', 'dc_success', 'save_effect', 'repeat_save']);
        expect(Object.keys(stages[2])).toEqual(['stage', 'label', 'description', 'save_dc', 'save_type', 'dc_success', 'damage_dice_primary', 'damage_type_primary', 'save_effect', 'repeat_save']);
        expect(stages[2].damage_dice_primary).toBe('8d10');
        expect(stages[2].damage_type_primary).toBe('Thunder');
        // MA-0048 armer stays barred for the WHOLE ladder (§70 GM-enforced):
        expect(stages.map(s => s.repeat_save)).toEqual([null, null, null]);
    });
});

describe('MA-1502 stage swap: payload beats default table (cited stage leg bytes)', () => {
    it('stages 1-3 resolve exact full envelopes from the authored payload — zero-damage stages shed the union 8d10', () => {
        const row = valorRoarRow();
        const pristine = cloneDeep(row);
        // Per-stage literal canaries lock STAGE ALIGNMENT (which dict lands on
        // which click); the derived envelope locks SWAP COMPLETENESS.
        const CANARY = [
            { name: 'First Roar (1 of 3)', saveType: 'Wisdom', dcSuccess: 'none', damage: null, conditions: ['frightened'] },
            { name: 'Second Roar (2 of 3)', saveType: 'Wisdom', dcSuccess: 'none', damage: null, conditions: ['paralyzed'] },
            { name: 'Third Roar (3 of 3)', saveType: 'Constitution', dcSuccess: 'half', damage: '8d10', conditions: ['prone'] },
        ];
        CANARY.forEach((c, i) => {
            const stage = i + 1;
            const authored = row.roar_stages[i];
            const s = buildRoarStageAction(row, stage);
            expect(s).not.toBe(row);
            // dc_success + repeat_save are NEW keys absent from the row and
            // append after the spread's 13 keys — exact set AND order pinned.
            expect(Object.keys(s)).toEqual([...Object.keys(pristine), 'dc_success', 'repeat_save']);
            expect(s).toEqual({
                ...pristine,
                name: c.name,
                description: authored.description,
                save_dc: 20,
                save_type: c.saveType,
                dc_success: c.dcSuccess,
                damage_dice_primary: c.damage,
                damage_type_primary: c.damage ? 'Thunder' : null,
                save_effect: authored.save_effect,
                repeat_save: null,
            });
            // the row itself authors union 8d10 — stages 1/2 MUST null it and
            // the description fallback MUST NOT re-extract it (pre-fix union):
            expect(extractDamageDiceFromDescription(s.description, s.damage_dice_primary)).toBe(c.damage);
            expect(extractConditionsFromSaveEffect(s.save_effect)).toEqual(c.conditions);
        });
        // input purity: building never mutates the disk row.
        expect(row).toEqual(pristine);
    });
});

describe('MA-1502 launcher exclusivity: only the Roar row arms the engine; every near-miss stays inert', () => {
    it('single staged entrypoint on disk; real-disk near-misses and un-staged rows never qualify; payload-without-flag inert; androsphinx authors no payload key', () => {
        const row = valorRoarRow();
        // Exactly ONE staged entrypoint on Valor — the launcher; the manual
        // siblings must never double-arm the stage resolver.
        const actions = monstersData.find(m => m.index === 'sphinx-of-valor').actions;
        expect(actions.filter(a => a.staged_roar === true).map(a => a.name)).toEqual(['Roar']);
        for (const name of ['First Roar', 'Second Roar', 'Third Roar']) {
            const sib = actions.find(a => a.name === name);
            expect(sib.staged_roar).toBeUndefined();
            expect(sib.roar_stages).toBeUndefined();
        }
        // The flag is the ONLY qualifier: real-disk near-misses stay out, and
        // a payload WITHOUT the flag is inert too:
        expect(isStagedRoarAction(lionRoarRow())).toBe(false);
        expect(isStagedRoarAction(valorFirstRoarRow())).toBe(false);
        expect(isStagedRoarAction({ name: 'Roar', roar_stages: row.roar_stages })).toBe(false);
        // Un-staged rows are inert end-to-end (real-disk lion row):
        expect(roarStageNumber(lionRoarRow(), {})).toBeNull();
        expect(resolveRoarStageAction({ action: lionRoarRow(), usesGate: null })).toBeNull();
        // Androsphinx byte-inertia firewall (reciprocal with roarService.test.js):
        // its disk row authors NO roar_stages key, so it resolves from the
        // ROAR_STAGES defaults — the canonical default-table bytes are owned by
        // the MA-0268 base lane; only the payload-absence selection is pinned here.
        expect(androsphinxRoarRow().roar_stages).toBeUndefined();
    });
});

describe('MA-1502 corrupt authored-stage face — the Thunder fabrication retired (fixpass#1142, S80 face [c])', () => {
    it('a damage stage dict with NO authored type stamps honest null + loud error; damageless stage dicts stay silent', () => {
        const row = valorRoarRow();
        // Corrupt face: the stage-3 dict's authored Thunder removed (census:
        // the real Valor stage 3 authors it → this is corrupt-only).
        const corruptStages = row.roar_stages.map((s, i) => (i === 2 ? { ...s, damage_type_primary: undefined } : s));
        const corrupt = { ...row, roar_stages: corruptStages };
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        // stages 1-2 (no dice in their dicts): silent null — the damageDice
        // gate (byte-identical to the healthy face):
        expect(buildRoarStageAction(corrupt, 1).damage_type_primary).toBeNull();
        expect(buildRoarStageAction(corrupt, 2).damage_type_primary).toBeNull();
        expect(err).not.toHaveBeenCalled();
        // stage 3 deals 8d10 with no authored type → honest null + loud:
        const s3 = buildRoarStageAction(corrupt, 3);
        expect(s3.damage_dice_primary).toBe('8d10');
        expect(s3.damage_type_primary).toBeNull();
        expect(err).toHaveBeenCalledWith(expect.stringContaining('NO authored damage_type_primary'));
        // MUTANT: revert the authoredStageMech `?? 'Thunder'` tail → the null
        // pin reddens. (The base lane's corrupt-face test covers the
        // defaultStageMech tail only — this authored-branch pin is unique.)
        err.mockRestore();
    });
});