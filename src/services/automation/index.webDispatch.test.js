// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — 4→2 tests: web dispatch merged with verbatim-row pin; trio discrimination merged with bare-'web' control
// ── Registry QUINTET lane #1999 index.webDispatch.test.js — web_area_save dispatch seam ──
//
// SP-126 regression: the Web live confirmer (useSimpleSpellHandlers) stamped
// type 'web', which has NO HANDLER_MAP entry — executeHandler returned null and
// the whole effect body (DEX saves, Restrained, logs) never ran although the
// slot + concentration were already paid. 'web_area_save' must dispatch to
// handleWebAreaSave (index.js L560).
//
// Registry-thin lane: dispatch + registration identity ONLY. All handler
// internals live in the closed webAreaSaveHandler quintet (.areaSave #1989 /
// .edgeCases #1990 / .errors #1991 / .test main #1992 / .zone #1993); generic
// mechanics (5-arg forwarding, pass-through, table-miss null) are canonical in
// index.test.js (#1997); the live caller stamp is pinned by
// useSpellMetamagicFlow.webStamp.test.js. THIS file pins only what is unique
// to this seam:
//   • 'web_area_save' resolves to handleWebAreaSave and forwards all five args
//     (roster joined the areaExecute call 2026-11-24 for the stinking-cloud
//     cast-time immunity gate; web handler ignores the extra param).
//   • the verbatim Web automation[1] row is byte-identical across
//     public/data/spells.json and public/data/2024/spells.json (unique pin —
//     no sibling test checks this row's cross-ruleset identity); the generic
//     action-by-reference pass-through is canonical in #1997.
//   • exact-key discrimination: the area_save trio (index.js L559-561
//     grease/web/sleet) routes each key to its OWN handler, and the pre-fix
//     bare 'web' stamp still resolves to nothing (null, no fallback).
// All three handlers mocked → zero side effects; fetch spy guards zero I/O.
// No timers; turn-based row-click dispatch only; test-campaign only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { executeHandler } from './index.js';
import spells5e from '../../../public/data/spells.json';
import spells2024 from '../../../public/data/2024/spells.json';

vi.mock('./handlers/spells/webAreaSaveHandler.js', () => ({
    handle: vi.fn(async () => ({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Web',
            description: 'WEB handler dispatch sentinel',
        },
    })),
}));

vi.mock('./handlers/spells/sleetStormHandler.js', () => ({
    handle: vi.fn(async () => ({ type: 'popup', payload: { type: 'automation_info', name: 'SLEET' } })),
}));

vi.mock('./handlers/spells/greaseAreaSaveHandler.js', () => ({
    handle: vi.fn(async () => ({ type: 'popup', payload: { type: 'automation_info', name: 'GREASE' } })),
}));

const { handle: handleWebAreaSave } = await import('./handlers/spells/webAreaSaveHandler.js');
const { handle: handleSleetStorm } = await import('./handlers/spells/sleetStormHandler.js');
const { handle: handleGreaseAreaSave } = await import('./handlers/spells/greaseAreaSaveHandler.js');

const playerStats = { name: 'DivinationWizard', level: 20, proficiency: 6, spellAbilities: { saveDc: 19 } };

// verbatim public/data/spells.json + public/data/2024/spells.json Web automation[1]
const WEB_ROW_VERBATIM = {
    type: 'web_area_save',
    saveType: 'DEX',
    shape: 'cube',
    size: '20-foot',
    conditionInflicted: 'Restrained',
    duration: 'Concentration, up to 1 hour',
};

describe('executeHandler — web_area_save dispatch family (index.js L560, SP-126)', () => {
    let fetchSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        fetchSpy = vi.spyOn(globalThis, 'fetch');
    });

    afterEach(() => {
        // registry-thin lane: table lookup + mocked-invocation only, zero I/O
        expect(fetchSpy).not.toHaveBeenCalled();
        fetchSpy.mockRestore();
    });

    it('dispatches the verbatim Web row to handleWebAreaSave with the live-caller 5-arg shape — both rulesets ship the identical row', async () => {
        // data authority: the on-disk Web automation[1] row is byte-identical
        // across rulesets (unique pin — no sibling test checks this identity)
        const web5e = spells5e.find(s => s.name === 'Web');
        const web2024 = spells2024.find(s => s.name === 'Web');
        expect(web5e.automation[1]).toEqual(WEB_ROW_VERBATIM);
        expect(web2024.automation[1]).toEqual(WEB_ROW_VERBATIM);
        expect(web2024.automation).toEqual(web5e.automation);

        // exact shape of useSimpleSpellHandlers areaAction output: automation is
        // EXACTLY three keys ({ type, saveDc, saveType }) — data-row fields never
        // cross the caller seam; areaExecute calls executeHandler 5-ARG with the
        // App roster, which the registry must forward verbatim
        const action = {
            name: 'Web',
            spell: { name: 'Web', level: 6 },
            automation: { type: 'web_area_save', saveDc: 19, saveType: 'DEX' },
            metaCtx: { targets: ['Zombie 1'] },
        };
        const roster = [{ name: 'Zombie 1' }];
        await executeHandler(action, playerStats, 'test-campaign', null, roster);

        expect(handleWebAreaSave).toHaveBeenCalledTimes(1);
        expect(handleWebAreaSave).toHaveBeenCalledWith(action, playerStats, 'test-campaign', null, roster);
    });

    it('discriminates by exact key: sleet/grease route to their OWN handlers, and the pre-fix bare web stamp resolves to nothing', async () => {
        await executeHandler(
            { name: 'Sleet Storm', automation: { type: 'sleet_storm_area_save', saveDc: 15, saveType: 'DEX' } },
            playerStats, 'test-campaign', null,
        );
        await executeHandler(
            { name: 'Grease', automation: { type: 'grease_area_save', saveDc: 15, saveType: 'DEX' } },
            playerStats, 'test-campaign', null,
        );
        expect(handleSleetStorm).toHaveBeenCalledTimes(1);
        expect(handleGreaseAreaSave).toHaveBeenCalledTimes(1);
        expect(handleWebAreaSave).not.toHaveBeenCalled();

        // SP-126 fingerprint control: the broken pre-fix stamp has no table row
        const result = await executeHandler(
            { name: 'Web', automation: { type: 'web', saveDc: 19, saveType: 'DEX' }, metaCtx: { targets: ['Zombie 1'] } },
            playerStats, 'test-campaign', null,
        );
        expect(result).toBeNull();
        expect(handleWebAreaSave).not.toHaveBeenCalled();
    });
});