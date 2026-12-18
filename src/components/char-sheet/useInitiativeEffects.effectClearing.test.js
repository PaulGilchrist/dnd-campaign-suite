// @maintained-by-ai 2026-11-30
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useInitiativeEffects from './useInitiativeEffects.js';

// Lane map (#346-#352 family): this file owns ONLY the INITIATIVE_CLEARED_EFFECT_KEYS
// wholesale sweep — clearCampaignEffectsWith(effectKey + effectInvolves) in the
// initiative-rolled handler. Each of the 3 swept keys (blur, globe_barrier,
// beacon_of_hope — all authored 'Up to 1 minute' ⇒ 'combat' sweep class) is
// removed from campaign targetEffects when the row involves the roller,
// re-reading the store per sweep (sequential snapshot semantics).
// W18=A FLIP (owner ruling 2026-11-30 — the 2026-11-29 duration law in
// AGENTS.md SUPERSEDES the 2026-11-10 initiative-clear ruling):
// pass_without_trace_bonus, forcecage, antimagic_field and regenerate
// (all authored hour-scale ⇒ ≥1 h <24 h 'rest' rung) are NO LONGER swept
// here — a new initiative roll never clears 'rest'-class rows. Below,
// the 'rest'-rung pins assert they SURVIVE initiative byte-identical;
// the still-cleared-at-rests legs live in the rest-lane suites (sole
// owners, GF-cited): restRules-shortRest.test.js (SR_TARGET_EFFECT_KEYS
// membership :146, globe row filter :402, regenerateActive :436) and
// restRules-longRest.test.js (survivor sweep :648, regenerateActive
// :732) + restRules-longRest-special.test.js (:221 pwt, :223 regen).
// Distinct from siblings (grep for the swept keys across all
// useInitiativeEffects.*.test.js matches nothing outside this file):
//   - source-scoped clears (clearSourceEffects tables) → #350/#351/#348
//   - per-character activeBuffs / activeConditions / tracker resets → #346
//   - unowned guards (Perfect Focus FP>=max, falsy concentration on found
//     creature) → edgeCases #352
//   - regenerate restore lane — RETIRED AT THIS SEAM 2026-11-30 (W18=A);
//     invisibilityRegen.test.js pins the initiative-side SURVIVAL, the
//     rest suites own the rest-side restore.
// Known source defect (never enshrined here): restoreCalmEmotions multi-condition
// clobber — owned by #351 lane.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    // Exactly the three exports live in this import graph: useInitiativeEffects.js:2
    // imports getRuntimeValue/setRuntimeBatch/setRuntimeValue; its loaded
    // collaborator boonOfCombatProwess.js:2 imports getRuntimeValue/setRuntimeValue.
    // Dead-mock purge: getStore/useSyncedState/listeners were never read by any
    // module loaded here — and useSyncedState is not even an export of that file.
    // getAllStoreKeys retired too (#2070/#2138 per-creature-seam law; bisect-
    // confirmed in the buffClearing twin lane) — not an export of useRuntimeState.
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
}));

// Each factory supplies every named binding useInitiativeEffects.js imports (:3-10);
// inert defaults keep the non-owned lanes (invisibility, shapechange, dice, storage,
// concentration) silent so only the targetEffects sweep is observed
// (edgeCases #352 precedent).
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
    },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        set: vi.fn(),
    },
}));

vi.mock('../../services/rules/features/invisibilityService.js', () => ({
    endInvisibility: vi.fn(),
    endGreaterInvisibility: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
    revertPolymorph: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({
    revertShapechange: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../../hooks/runtime/useRuntimeState.js';

describe('useInitiativeEffects - wholesale campaign targetEffects sweep', () => {
    const campaignName = 'test-campaign';
    const TE = 'targetEffects';

    const playerStats = {
        name: 'TestMonk',
        level: 15,
        class: {
            name: 'Monk',
            class_levels: [{ level: 15, focus_points: 6 }],
        },
        abilities: [{ name: 'Wisdom', bonus: 4 }],
        automation: {
            passives: [],
            actions: [],
        },
        actions: [],
    };

    // One entry per key the sweep touches, in INITIATIVE_CLEARED_EFFECT_KEYS
    // table order (blur, globe_barrier, beacon_of_hope), plus one entry per
    // W18=A-RETIRED 'rest'-rung key (pass_without_trace_bonus, forcecage,
    // antimagic_field, regenerate) that must now SURVIVE.
    // Per-creature seam law (owner ruling 2026-11-10, still bounding WHICH
    // rows the surviving lawful sweeps clear): the sweep clears ONLY rows
    // INVOLVING the roller (source OR target) — every cleared row below
    // carries 'TestMonk' on one side. FOREIGN twins share swept keys but
    // involve nobody else — they must survive byte-identical (the old
    // source-agnostic board wipe is retired).
    const SURVIVOR = { effect: 'other_effect', source: 'Ally' };
    const PWT_MONK = { effect: 'pass_without_trace_bonus', source: 'TestMonk' };
    const PWT_ON_MONK = { effect: 'pass_without_trace_bonus', target: 'TestMonk' };
    const BLUR = { effect: 'blur', target: 'TestMonk' };
    const GLOBE = { effect: 'globe_barrier', source: 'TestMonk' };
    const CAGE = { effect: 'forcecage', target: 'TestMonk' };
    const ANTI = { effect: 'antimagic_field', source: 'TestMonk' };
    const REGEN = { effect: 'regenerate', target: 'TestMonk' };
    const BEACON = { effect: 'beacon_of_hope', source: 'TestMonk' };
    const FOREIGN_PWT = { effect: 'pass_without_trace_bonus', target: 'Ally2', source: 'Ally3' };
    const FOREIGN_BLUR = { effect: 'blur', target: 'Enemy', source: 'EnemyCaster' };

    // Production-faithful fake store (#348/#350 pattern): setRuntimeValue updates
    // the value the NEXT getRuntimeValue sees, so the sequential per-key re-read
    // is observable — a write built from a stale single snapshot resurrects an
    // already-cleared key and fails the byte-exact sequence below.
    let store;

    beforeEach(() => {
        vi.clearAllMocks();
        store = new Map();
        getRuntimeValue.mockImplementation((name, key) =>
            store.has(`${name}|${key}`) ? store.get(`${name}|${key}`) : null
        );
        setRuntimeValue.mockImplementation((name, key, value) => {
            store.set(`${name}|${key}`, value);
        });
    });

    function rollInitiative() {
        window.dispatchEvent(
            new CustomEvent('initiative-rolled', {
                detail: { characterName: 'TestMonk', roll: 15 },
            })
        );
    }

    const teWrites = () =>
        setRuntimeValue.mock.calls.filter(([name, key]) => name === 'campaign' && key === TE);

    it('clears every swept-key row involving the roller, re-reading the store per sweep; foreign rows AND the hour-scale W18=A survivors ride every payload', () => {
        store.set(`campaign|${TE}`, [PWT_MONK, SURVIVOR, FOREIGN_PWT, PWT_ON_MONK, FOREIGN_BLUR, BLUR, GLOBE, CAGE, ANTI, REGEN, BEACON]);

        renderHook(() => useInitiativeEffects(playerStats, campaignName, vi.fn()));
        rollInitiative();

        // One write per table key, shrinking byte-exactly in table order; every
        // call pins campaign scoping with the exact 4-arg setRuntimeValue
        // signature — a 5th arg is ignored by the callee and must
        // never reappear; these clears originate locally and must POST/broadcast.
        // Foreign rows (never source/target TestMonk) ride every payload, and
        // so do the four 'rest'-rung rows (PWT_MONK, PWT_ON_MONK, CAGE, ANTI,
        // REGEN): the 2026-11-29 duration law rung ≥1 h <24 h ⇒ 'rest'
        // — an initiative roll NEVER clears them (owner ruling W18=A,
        // 2026-11-30, superseding the 2026-11-10 ruling at this seam).
        expect(teWrites()).toEqual([
            ['campaign', TE, [PWT_MONK, SURVIVOR, FOREIGN_PWT, PWT_ON_MONK, FOREIGN_BLUR, GLOBE, CAGE, ANTI, REGEN, BEACON], campaignName],
            ['campaign', TE, [PWT_MONK, SURVIVOR, FOREIGN_PWT, PWT_ON_MONK, FOREIGN_BLUR, CAGE, ANTI, REGEN, BEACON], campaignName],
            ['campaign', TE, [PWT_MONK, SURVIVOR, FOREIGN_PWT, PWT_ON_MONK, FOREIGN_BLUR, CAGE, ANTI, REGEN], campaignName],
        ]);
    });

    it('W18=A survivors: TestMonk-involved hour-scale rows are byte-identical in the final store after the initiative sweep', () => {
        // The dedicated survives-initiative leg (owner ruling W18=A, 2026-11-30):
        // Pass Without Trace ('Up to 1 hour'), Forcecage ('1 hour'/
        // 'Concentration, up to 1 hour'), Antimagic Field ('Up to 1 hour') and
        // Regenerate ('1 hour') are 'rest'-class — they must survive the roller's
        // own initiative UNTOUCHED, including rows PLACED ON or CAST BY the
        // roller. Their enders: BOTH rest sweeps (restRules-shortRest.js:353/
        // :30/:32, restRules-longRest.js:124/:30/:32 — pinned by
        // restRules-shortRest.test.js / restRules-longRest.test.js /
        // restRules-longRest-special.test.js), the {600,'rest'} clocks armed
        // by forcecageHandler/antimagicFieldHandler, caster-concentration
        // breaks (concentrationService.js:255 for duration:'concentration'
        // rows), and manual GM.
        store.set(`campaign|${TE}`, [PWT_MONK, SURVIVOR, FOREIGN_PWT, PWT_ON_MONK, FOREIGN_BLUR, BLUR, GLOBE, CAGE, ANTI, REGEN, BEACON]);

        renderHook(() => useInitiativeEffects(playerStats, campaignName, vi.fn()));
        rollInitiative();

        const final = store.get(`campaign|${TE}`);
        for (const survivor of [PWT_MONK, PWT_ON_MONK, CAGE, ANTI, REGEN]) {
            expect(final).toContainEqual(survivor);
        }
        // The lawful 'combat'-rung clears still fired (absence bites).
        expect(final).not.toContainEqual(BLUR);
        expect(final).not.toContainEqual(GLOBE);
        expect(final).not.toContainEqual(BEACON);
    });

    it.each([
        ['a null store (key never written)', null],
        [
            'only unlisted bystanders',
            [SURVIVOR, { effect: 'bless_bonus', source: 'Cleric' }, { effect: 'bane_penalty', source: 'OtherCaster' }],
        ],
    ])('writes no campaign targetEffects for any swept key when the store holds %s', (_label, seed) => {
        store.set(`campaign|${TE}`, seed);

        renderHook(() => useInitiativeEffects(playerStats, campaignName, vi.fn()));
        rollInitiative();

        // Seam fired (batch is the handler's last statement), so the absence of
        // writes is the length-guard blocking them — not a dead seam or an
        // exception before the sweep.
        expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
        expect(teWrites()).toHaveLength(0);
        expect(store.get(`campaign|${TE}`)).toEqual(seed);
    });
});
