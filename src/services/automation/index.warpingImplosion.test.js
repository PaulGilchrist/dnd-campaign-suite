// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:27:18
// Registry lane #1998 (CLA-384 successor) — Warping Implosion type routing:
// the 2024 Aberrant Sorcery lv18 capstone row in public/data/2024/classes.json
// declares type 'warping_implosion' (owner ruling 2026-12-19 — the data row
// honestly names the feature; the row's old generic 'save_attack' type plus the
// CLA-384 sorcery_points+restoreCost fingerprint branch in resolveHandler are
// RETIRED together — no-legacy, no dead dual-path left behind).
//
// 2026-12-27 trim 4→3: the synthetic bare-row face (warping_implosion type
// with NO sorcery-point keys) is REMOVED as low value — same HANDLER_MAP
// dispatch path as the verbatim-row test, resolveHandler reads only `type`
// for this key, and the mutation it alone could kill (a shape-conditional
// dispatch entry demanding sorcery-point keys) is contrived; the only
// production row carries the keys. The type-not-fingerprint law stays
// pinned from the inverted face (retired-branch census) below.
//
// This lane owns EXCLUSIVELY:
//   • Disk-truth pins (data authority): the verbatim Aberrant Sorcery row
//     carries the dedicated type and is the UNIQUE 'warping_implosion' row
//     across both ruleset files (5e has none); the retired fingerprint
//     (save_attack + sorcery_points + restoreCost) matches ZERO disk rows.
//   • Type routing: the disk row routes end-to-end to the dedicated
//     warpingImplosionHandler via HANDLER_MAP['warping_implosion'] — full
//     5-arg forward + modal result pass-through.
//   • Retired-branch census (mutation kill): a save_attack row carrying the
//     OLD fingerprint falls through to the generic save_attack handler —
//     re-adding the CLA-384 dual-path branch reddens this pin.
//
// Shed elsewhere: generic save_attack table mechanics, null early-outs, error
// popup → index.test.js (#1997); auto_effect→effect route → #1996; misty
// prefer-branch → #1995; web_area_save family → #1999; handler internals
// (SP restore gate, uses ledger, refusal logs, te marker) →
// handlers/class-sorcerer/warpingImplosionHandler.test.js; info-builder
// envelope (input type 'warping_implosion' renamed to output 'save_attack')
// → automationInfoBuilder/sorcery.test.js. Both handlers mocked → zero side
// effects; no timers.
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
// Sorcery' → features 'Warping Implosion' automation (the dedicated
// 'warping_implosion' type — owner ruling 2026-12-19).
const IMPLOSION_ROW = {
    type: 'warping_implosion',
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

// Mirrors the RETIRED CLA-384 fingerprint predicate for the disk scans —
// after the ruling, NO row in either ruleset file may match it any more.
const matchesRetiredFingerprint = (a) => a.type === 'save_attack' && a.resourceCost === 'sorcery_points' && Boolean(a.restoreCost);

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

describe('executeHandler — warping_implosion type routing (CLA-384 successor, lane #1998)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('disk truth: the verbatim Aberrant Sorcery row carries the dedicated type — unique across both ruleset files, and the retired fingerprint matches zero rows', () => {
        const aberrant = classes2024.find(c => c.name === 'Sorcerer').majors.find(m => m.name === 'Aberrant Sorcery');
        expect(aberrant.features.find(f => f.name === 'Warping Implosion').automation).toEqual(IMPLOSION_ROW);

        // Uniqueness: exactly ONE 'warping_implosion' row in 2024 data, zero in 5e.
        expect(automationRows(classes2024).filter(a => a.type === 'warping_implosion')).toEqual([IMPLOSION_ROW]);
        expect(automationRows(classes5e).filter(a => a.type === 'warping_implosion')).toEqual([]);

        // Retired-fingerprint census: the old save_attack+sorcery_points+restoreCost
        // fingerprint matches ZERO rows in either file — the branch is gone AND the
        // data no longer feeds it (a re-stamped row would redden this pin).
        for (const doc of [classes2024, classes5e]) {
            expect(automationRows(doc).filter(matchesRetiredFingerprint)).toEqual([]);
        }
    });

    it('routes the verbatim disk row end-to-end: HANDLER_MAP type dispatch → full 5-arg forward to the warping handler + modal pass-through', async () => {
        const action = { name: 'Warping Implosion', automation: IMPLOSION_ROW };
        const characters = [{ name: 'AberrantSorcerer' }];

        const result = await executeHandler(action, playerStats, 'test-campaign', 'battlemap', characters);

        expect(handleWarpingImplosion).toHaveBeenCalledTimes(1);
        expect(handleWarpingImplosion).toHaveBeenCalledWith(action, playerStats, 'test-campaign', 'battlemap', characters);
        expect(handleSaveAttack).not.toHaveBeenCalled();
        expect(result).toEqual({ type: 'modal', modalName: 'warpingImplosion', payload: { teleportRange: 120, restoreCost: 5 } });
    });

    it('retired-fingerprint census (inverted dead-row face): a save_attack row carrying the OLD fingerprint falls through to generic save_attack — re-adding the CLA-384 dual-path branch reddens this pin', async () => {
        const legacyShape = { ...IMPLOSION_ROW, type: 'save_attack' };
        const result = await executeHandler({ name: 'Warping Implosion', automation: legacyShape }, playerStats, 'test-campaign', null);

        expect(handleSaveAttack).toHaveBeenCalledTimes(1);
        expect(handleWarpingImplosion).not.toHaveBeenCalled();
        expect(result.payload.name).toBe('GENERIC');
    });
});