// @maintained-by-ai 2026-12-11
// Registry lane #1998 (CLA-384) — the save_attack sorcery_points+restoreCost
// fingerprint branch in resolveHandler (index.js): Warping Implosion ships
// type 'save_attack' in prod data, so the generic save_attack handler would
// otherwise always win and the dedicated handler is unreachable. The
// fingerprint branch is the ONLY live path — the redundant
// warping_implosion HANDLER_MAP row was dead-purged 2026-11-29.
//
// This lane owns EXCLUSIVELY:
//   • Disk-truth pins (data authority): the verbatim Aberrant Sorcery row in
//     public/data/2024/classes.json carries the fingerprint and is the UNIQUE
//     match across both ruleset files (5e has none); partial-key siblings are
//     never save_attack rows; no disk row declares type 'warping_implosion'.
//   • Fingerprint routing: full 5-arg forward to handleWarpingImplosion +
//     modal result pass-through.
//   • Discrimination matrix: every key combo short of the full fingerprint
//     falls through to HANDLER_MAP['save_attack'] — mutation-kills BOTH
//     predicate legs (dropping `&& auto.restoreCost` breaks the
//     sorcery_points-alone leg; dropping the resourceCost equality breaks the
//     restoreCost-alone legs).
//
// Shed elsewhere: generic save_attack table mechanics, null early-outs, error
// popup → index.test.js (#1997); auto_effect→effect route → #1996; misty
// prefer-branch → #1995; web_area_save family → #1999; handler internals
// (SP restore gate, uses ledger, refusal logs, te marker) →
// handlers/class-sorcerer/warpingImplosionHandler.test.js. Both handlers
// mocked → zero side effects; no timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { executeHandler } from './index.js';
import classes2024 from '../../../public/data/2024/classes.json';
import classes5e from '../../../public/data/classes.json';

vi.mock('./handlers/combat/saveAttackHandler.js', () => ({
    handle: vi.fn(async () => ({ type: 'popup', payload: { type: 'automation_info', name: 'GENERIC' } })),
}));

vi.mock('./handlers/class-sorcerer/warpingImplosionHandler.js', () => ({
    handle: vi.fn(async () => ({ type: 'modal', modalName: 'warpingImplosion', payload: { teleportRange: 120, restoreCost: 5 } })),
}));

const { handle: handleSaveAttack } = await import('./handlers/combat/saveAttackHandler.js');
const { handle: handleWarpingImplosion } = await import('./handlers/class-sorcerer/warpingImplosionHandler.js');

const playerStats = { name: 'AberrantSorcerer', level: 18 };

// Verbatim public/data/2024/classes.json → Sorcerer → majors 'Aberrant
// Sorcery' → features 'Warping Implosion' automation (the sorcery_points +
// restoreCost 5 fingerprint lives here on disk).
const IMPLOSION_ROW = {
    type: 'save_attack',
    action: 'action',
    casting_time: '1 action',
    damage: '3d10',
    damageType: 'Force',
    saveType: 'STR',
    saveDc: 'ability',
    saveAbility: 'CHA',
    shape: 'emanation_30ft',
    range: '30_ft',
    uses: 1,
    recharge: 'long_rest',
    resourceCost: 'sorcery_points',
    restoreCost: 5,
    hasOptions: true,
    optionDetails: {
        _Warping_Implosion_option: {
            damage: '3d10',
            shape: 'emanation_30ft',
            range: '30_ft',
        },
    },
};

// Mirrors the prod resolveHandler fingerprint predicate for the disk scans.
const matchesFingerprint = (a) => a.type === 'save_attack' && a.resourceCost === 'sorcery_points' && Boolean(a.restoreCost);

function automationRows(doc) {
    const rows = [];
    (function walk(node) {
        if (Array.isArray(node)) {
            node.forEach(walk);
        } else if (node && typeof node === 'object') {
            const autos = Array.isArray(node.automation) ? node.automation : [node.automation];
            for (const auto of autos) {
                if (auto && typeof auto === 'object') rows.push(auto);
            }
            Object.values(node).forEach(walk);
        }
    })(doc);
    return rows;
}

describe('executeHandler — save_attack sorcery_points+restoreCost fingerprint (CLA-384, lane #1998)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('disk truth: the verbatim Aberrant Sorcery row carries the fingerprint — unique across both ruleset files, siblings never save_attack, no row declares warping_implosion', () => {
        const aberrant = classes2024.find(c => c.name === 'Sorcerer').majors.find(m => m.name === 'Aberrant Sorcery');
        expect(aberrant.features.find(f => f.name === 'Warping Implosion').automation).toEqual(IMPLOSION_ROW);

        // Uniqueness: exactly ONE match in 2024 data, zero in 5e — the branch
        // can only ever capture the Warping Implosion row.
        expect(automationRows(classes2024).filter(matchesFingerprint)).toEqual([IMPLOSION_ROW]);
        expect(automationRows(classes5e).filter(matchesFingerprint)).toEqual([]);

        // Lane separation: rows carrying partial fingerprint keys are never
        // save_attack rows, so no other disk row sits ambiguously at the branch.
        const partialSiblings = automationRows([...classes2024, ...classes5e])
            .filter(a => !matchesFingerprint(a) && (a.resourceCost === 'sorcery_points' || a.restoreCost != null));
        expect(partialSiblings.length).toBeGreaterThan(0); // anti-vacuity guard
        expect(partialSiblings.every(a => a.type !== 'save_attack')).toBe(true);

        // Dead-purge census (2026-11-29): the warping_implosion HANDLER_MAP
        // row had zero producers and was removed — no disk row may re-stamp it.
        for (const doc of [classes2024, classes5e]) {
            expect(automationRows(doc).filter(a => a.type === 'warping_implosion')).toEqual([]);
        }
    });

    it('routes the verbatim fingerprint row: full 5-arg forward to the warping handler + modal pass-through', async () => {
        const action = { name: 'Warping Implosion', automation: IMPLOSION_ROW };
        const characters = [{ name: 'AberrantSorcerer' }];

        const result = await executeHandler(action, playerStats, 'test-campaign', 'battlemap', characters);

        expect(handleWarpingImplosion).toHaveBeenCalledTimes(1);
        expect(handleWarpingImplosion).toHaveBeenCalledWith(action, playerStats, 'test-campaign', 'battlemap', characters);
        expect(handleSaveAttack).not.toHaveBeenCalled();
        expect(result).toEqual({ type: 'modal', modalName: 'warpingImplosion', payload: { teleportRange: 120, restoreCost: 5 } });
    });

    it('fingerprint matrix: every key combo SHORT of the full fingerprint falls through to generic save_attack (both mutation legs pinned)', async () => {
        const fingerprint = { ...IMPLOSION_ROW };
        const sorceryAlone = { ...IMPLOSION_ROW }; delete sorceryAlone.restoreCost;
        const restoreAlone = { ...IMPLOSION_ROW }; delete restoreAlone.resourceCost;
        const wrongResource = { ...IMPLOSION_ROW, resourceCost: 'ki_points' };
        const falsyCost = { ...IMPLOSION_ROW, restoreCost: 0 };

        const MATRIX = [
            { name: 'both keys (full fingerprint)', automation: fingerprint, warping: true },
            // Mutation leg A: dropping `&& auto.restoreCost` routes this to
            // warping → fail.
            { name: 'sorcery_points alone (restoreCost key absent)', automation: sorceryAlone, warping: false },
            // Mutation leg B: dropping `auto.resourceCost === 'sorcery_points'`
            // routes these to warping → fail.
            { name: 'restoreCost alone (resourceCost key absent)', automation: restoreAlone, warping: false },
            { name: 'wrong resourceCost value + restoreCost', automation: wrongResource, warping: false },
            { name: 'truthy guard: restoreCost 0', automation: falsyCost, warping: false },
        ];

        for (const { name, automation, warping } of MATRIX) {
            vi.clearAllMocks();
            const result = await executeHandler({ name: 'Warping Implosion', automation }, playerStats, 'test-campaign', null);

            if (warping) {
                expect(handleWarpingImplosion, name).toHaveBeenCalledTimes(1);
                expect(handleSaveAttack, name).not.toHaveBeenCalled();
                expect(result.modalName, name).toBe('warpingImplosion');
            } else {
                expect(handleSaveAttack, name).toHaveBeenCalledTimes(1);
                expect(handleWarpingImplosion, name).not.toHaveBeenCalled();
                expect(result.payload.name, name).toBe('GENERIC');
            }
        }
    });

    it('dead map row stays dead: synthetic type warping_implosion resolves to null — the fingerprint route is the only live path', async () => {
        const synthetic = { name: 'Warping Implosion', automation: { type: 'warping_implosion', casting_time: '1 action' } };
        const result = await executeHandler(synthetic, playerStats, 'test-campaign', null);

        expect(result).toBeNull();
        expect(handleWarpingImplosion).not.toHaveBeenCalled();
        expect(handleSaveAttack).not.toHaveBeenCalled();
    });
});