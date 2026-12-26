// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-177 lane: branches unique to Naturally Stealthy in handleHideAction —
// the hasNaturallyStealthy eligibility gate, larger-obscuring-creature
// resolution (inline combatSummary size vs monsters.json fallback, the
// downed-creature skip, the 5-ft reach seam), and the byte-exact trait
// citation clause in the success AND failure popup/log copy. Plus the
// Class A #1016 player-size validation face: a missing/corrupt size refuses
// the obscured-by comparison loudly — no fabricated 'Medium'. Baseline
// popup/log copy, cannotAct + already-hidden gates, forcedMode channels,
// Skulker copy, and Invisible/advantage_on_stealth stamping (identical
// payload for Naturally Stealthy hides — the trait only changes copy, per
// buildHide*Messages) are owned by useCharActionsHideAction.test.js — not
// duplicated here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsBaseActions from './useCharActionsBaseActions.js';
import { isWithinRange } from '../../services/rules/combat/rangeCheck.js';
import {
    createHooks,
    mockGetMonsterData,
    mockSetPopupHtml,
    mockAddEntry,
    campaignName,
    basePlayerStats,
} from './useCharActionsBaseActions.test-utils.js';

// The 5-ft reach gate is the ONLY thing between an adjacent Ogre and a
// cross-board Ogre for the obscured-by citation. Default in-reach (matches the
// real rangeCheck's lenient no-active-map face, which is what the un-mocked
// lane always saw); the range-gate test flips it per call.
vi.mock('../../services/rules/combat/rangeCheck.js', async (importOriginal) => ({
    ...(await importOriginal()),
    isWithinRange: vi.fn(async () => true),
}));

// lv5 halfling carrying the Naturally Stealthy passive_rule (automationPassives.hasNaturallyStealthy shape).
// race.size 'Small (about 2-3 feet tall)' exercises the startsWith size normalization.
function halflingStats() {
    return {
        ...basePlayerStats,
        rules: '2024',
        race: { name: 'Halfling', size: 'Small (about 2-3 feet tall)' },
        automation: { passives: [{ type: 'passive_rule', effect: 'naturally_stealthy' }] },
    };
}

// Character is visible (no activeConditions) so the already-hidden gate passes;
// supplies the stubbed Stealth roll that the popup/log math reads.
function visibleGrv(lastAttack) {
    return vi.fn((_charKey, key) => {
        if (key === 'activeConditions') return [];
        if (key === 'lastAttack') return lastAttack;
        return undefined;
    });
}

// Baseline (no-citation) success copy — the face emitted by every "no
// obscured-by citation" gate (same-size boundary, downed creature, out of
// reach, refused player size). Byte-exact pins double as the absence proof.
const BASELINE_SUCCESS_POPUP = 'Hide successful! (d20: 12 + 0 = 18) You gain the Invisible condition and advantage on Dexterity (Stealth) checks until you attack, take damage, or use Lesser Restoration to remove the condition.';
const BASELINE_SUCCESS_LOG = 'Stealth check: 18 (d20: 12 + 0) vs DC 15 — Success. Gained Invisible condition and advantage on Stealth checks.';

describe('handleHideAction — Naturally Stealthy (CLA-177)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // Inline combatSummary size: the creature scan must short-circuit before any
    // monsters.json lookup, and the trait clause appears byte-exact in both the
    // success and failure copy (the two buildHide*Messages obscurement branches).
    it.each([
        {
            name: 'success',
            lastAttack: { total: 18, d20: 12 },
            popup: 'Hide successful! (Naturally Stealthy - obscured by Ogre 1 (Large, at least one size larger)) (d20: 12 + 0 = 18) You gain the Invisible condition and advantage on Dexterity (Stealth) checks until you attack, take damage, or use Lesser Restoration to remove the condition.',
            log: 'Stealth check: 18 (Naturally Stealthy - obscured by Ogre 1 (Large, at least one size larger)) (d20: 12 + 0) vs DC 15 — Success. Gained Invisible condition and advantage on Stealth checks.',
        },
        {
            name: 'failure',
            lastAttack: { total: 10, d20: 4 },
            popup: 'Hide failed! (Naturally Stealthy - obscured by Ogre 1 (Large, at least one size larger)) (d20: 4 + 0 = 10) You remain visible.',
            log: 'Stealth check: 10 (Naturally Stealthy - obscured by Ogre 1 (Large, at least one size larger)) (d20: 4 + 0) vs DC 15 — Failure. Did not gain the Invisible condition.',
        },
    ])('cites the trait byte-exact in popup and log on $name when a Large creature is within reach', async ({ lastAttack, popup, log }) => {
        const loadCombatSummary = vi.fn().mockResolvedValue({
            creatures: [{ name: 'TestFighter' }, { name: 'Ogre 1', size: 'Large' }],
        });
        const hooks = createHooks({
            getRuntimeValue: visibleGrv(lastAttack),
            playerStats: halflingStats(),
            loadCombatSummary,
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(mockGetMonsterData).not.toHaveBeenCalled();
        expect(mockSetPopupHtml).toHaveBeenCalledWith({ type: 'automation_info', name: 'Hide', description: popup });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Hide',
            description: log,
        });
    });

    it('resolves size via monsters.json only when the combatSummary entry lacks one', async () => {
        const creatures = [{ name: 'TestFighter' }, { name: 'Ogre 1' }];
        const loadCombatSummary = vi.fn().mockResolvedValue({ creatures });
        const getMonsterData = vi.fn().mockResolvedValue({ name: 'Ogre', size: 'Large' });
        const hooks = createHooks({
            getRuntimeValue: visibleGrv({ total: 18, d20: 12 }),
            playerStats: halflingStats(),
            loadCombatSummary,
            getMonsterData,
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(getMonsterData).toHaveBeenCalledWith('Ogre 1', creatures);
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Hide',
            description: 'Hide successful! (Naturally Stealthy - obscured by Ogre 1 (Large, at least one size larger)) (d20: 12 + 0 = 18) You gain the Invisible condition and advantage on Dexterity (Stealth) checks until you attack, take damage, or use Lesser Restoration to remove the condition.',
        });
    });

    // Provable boundaries that must emit the plain baseline copy: a same-size
    // creature fails the one-size-larger test, a downed creature is skipped
    // before the size comparison (a corpse obscures no one), and an ineligible
    // character never runs the scan at all.
    it.each([
        {
            name: 'no creature is larger (same-size Kobold boundary)',
            playerStats: halflingStats(),
            creatures: [{ name: 'TestFighter' }, { name: 'Kobold 1', size: 'Small' }],
            scanRan: true,
        },
        {
            name: 'the only larger creature is downed (currentHp 0)',
            playerStats: halflingStats(),
            creatures: [{ name: 'TestFighter' }, { name: 'Ogre 1', size: 'Large', currentHp: 0 }],
            scanRan: true,
        },
        {
            name: 'the character lacks the passive (never scans)',
            playerStats: { ...basePlayerStats, rules: '2024' },
            creatures: [{ name: 'TestFighter' }, { name: 'Ogre 1', size: 'Large' }],
            scanRan: false,
        },
    ])('emits baseline copy with no trait citation when $name', async ({ playerStats, creatures, scanRan }) => {
        const loadCombatSummary = vi.fn().mockResolvedValue({ creatures });
        const hooks = createHooks({
            getRuntimeValue: visibleGrv({ total: 18, d20: 12 }),
            playerStats,
            loadCombatSummary,
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        if (scanRan) {
            expect(loadCombatSummary).toHaveBeenCalledWith(campaignName);
        } else {
            expect(loadCombatSummary).not.toHaveBeenCalled();
        }
        expect(mockGetMonsterData).not.toHaveBeenCalled();
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Hide',
            description: BASELINE_SUCCESS_POPUP,
        });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Hide',
            description: BASELINE_SUCCESS_LOG,
        });
    });

    // The 5-ft reach seam: a larger creature the player cannot reach does NOT
    // obscure them — the gate refuses the citation and the baseline copy emits
    // (the same face as "no larger creature at all"). Without the gate the scan
    // would cite ANY larger creature on the board, adjacency be damned.
    it('does not cite a larger creature beyond the 5-ft reach seam', async () => {
        isWithinRange.mockResolvedValueOnce(false);
        const loadCombatSummary = vi.fn().mockResolvedValue({
            creatures: [{ name: 'TestFighter' }, { name: 'Ogre 1', size: 'Large' }],
        });
        const hooks = createHooks({
            getRuntimeValue: visibleGrv({ total: 18, d20: 12 }),
            playerStats: halflingStats(),
            loadCombatSummary,
        });
        await useCharActionsBaseActions(hooks).handleHideAction();

        expect(loadCombatSummary).toHaveBeenCalledWith(campaignName);
        // The gate ran at the 5-ft seam against the larger candidate...
        expect(isWithinRange).toHaveBeenCalledWith('TestFighter', 'Ogre 1', 5);
        // ...and refused the citation — baseline copy, no obscured-by clause.
        expect(mockSetPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Hide',
            description: BASELINE_SUCCESS_POPUP,
        });
        expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Hide',
            description: BASELINE_SUCCESS_LOG,
        });
    });
});

// Class A #1016 (charter Class A — no-fallback law): the player-size leg of the
// obscured-by comparison validates FIRST. The old `|| 'Medium'` tail FABRICATED
// a Medium size for a sheet whose size was unreadable, so the scan compared
// against a size the sheet never carried. A missing/corrupt size now refuses the
// check loudly (console.error names the seam + the field) BEFORE the
// combat-summary scan, and the baseline copy makes no size claim. Differential
// proof the fabrication is dead: the within-reach Large Ogre WOULD have been
// cited against a fabricated Medium (Large >= 2+1) — the honest face cites
// nothing. Valid sizes stay byte-identical (the pins above are the positive
// control — every real race row carries a size).
describe('handleHideAction — player-size validation (Class A #1016)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // Two distinct corrupt faces: an absent size (the plain guard) and a corrupt
    // top-level size that SHADOWS a valid race size — playerStats.size wins the
    // `size || race.size` read, so a corrupt top-level value refuses instead of
    // being silently rescued by the race row. Other garbage shapes (numeric,
    // unrecognizable string) hit the same sizeIndexFor refusal as the absent
    // case — one pin each, no duplication.
    it.each([
        ['a missing size (race carries no size field)', { race: { name: 'Halfling' } }],
        ['a corrupt top-level size shadowing a valid race size', { size: 42, race: { name: 'Halfling', size: 'Small (about 2-3 feet tall)' } }],
    ])('refuses the obscured-by comparison LOUDLY on %s — no scan, no fabricated Medium citation, baseline copy', async (_label, playerShape) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const loadCombatSummary = vi.fn().mockResolvedValue({
                creatures: [{ name: 'TestFighter' }, { name: 'Ogre 1', size: 'Large' }],
            });
            const hooks = createHooks({
                getRuntimeValue: visibleGrv({ total: 18, d20: 12 }),
                playerStats: {
                    ...basePlayerStats,
                    rules: '2024',
                    ...playerShape,
                    automation: { passives: [{ type: 'passive_rule', effect: 'naturally_stealthy' }] },
                },
                loadCombatSummary,
            });
            await useCharActionsBaseActions(hooks).handleHideAction();

            // The comparison refused BEFORE the scan — the check does zero work.
            expect(loadCombatSummary).not.toHaveBeenCalled();
            expect(mockGetMonsterData).not.toHaveBeenCalled();
            // One loud error naming the seam + the character.
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(errSpy).toHaveBeenCalledWith(
                expect.stringContaining('findLargerObscuringCreature'),
            );
            expect(errSpy).toHaveBeenCalledWith(
                expect.stringContaining('TestFighter'),
            );
            // The Hide action itself is size-independent and proceeds on its own
            // contract — baseline copy with NO obscured-by citation (the
            // fabricated-Medium face would have cited "Ogre 1 (Large, at least
            // one size larger)").
            expect(mockSetPopupHtml).toHaveBeenCalledWith({
                type: 'automation_info',
                name: 'Hide',
                description: BASELINE_SUCCESS_POPUP,
            });
            expect(mockAddEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: 'TestFighter',
                abilityName: 'Hide',
                description: BASELINE_SUCCESS_LOG,
            });
        } finally {
            errSpy.mockRestore();
        }
    });
});