// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: the STANDALONE (no-hook) path of useAttackDamageResolution.js — the only
// entry point exercised here is resolveAttackDamageStandalone;
// every assertion is a pure function call through the pipeline seam, no React render.
// Owned here (unique to this path, distinct from the hook twin):
//   • byte-exact run-ctx DEFAULT full-set pin + the override-spread leg (subset
//     check — the defaults are row 1's job, so a mutation reddens exactly one)
//     and the exact callable ctx surface pipeline steps consume;
//   • the per-call resumeRef armed with the pipelineStash BEFORE the run
//     (#819 follow-on, owner ruling 2026-12-19 BATCH 4 — the standalone lane
//     hosts the cantrip temp-HP picker pause; the pre-fix throwaway
//     `{ current: null }` arg stranded it — the picker faces + resume mechanics
//     are pinned in .standaloneCantripPicker.test.js);
//   • the modal-setter forwarding contract — the setters write through to the
//     lane's setModalState dep (the hook twin's shape); the pre-fix
//     `_setModalState`-ignored no-op contract is retired with the migration;
//   • byte-exact minimalCtx at the rollDamage seam, including the keys the
//     STANDALONE path has and the hook twin omits: attackName, overridable
//     attackerName (o.attackerName || attack.name), doubledRolls, playerStats,
//     metamagicTwinTarget/metamagicHeighten.
// Split rationale (two describes, no merge): the pipeline.run stubs differ beyond
// parameters — inert run vs a run() that invokes proceedWithDamage pin different
// seams (run-ctx snapshot vs rollDamage payload); merging would branch assertions
// and blur attribution.
// Not owned here: normalizeAutoDamage full-shape/crit/registry/EE -> normalizeAutoDamage.test.js;
// hook-seam ctx matrix + ...ctxOverrides trailing-spread precedence -> .ctxOverrides.test.js;
// OA-true transport at both gates + hook-path parity -> .opportunity-transport.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock audit: the only collaborator reachable from resolveAttackDamageStandalone's
// live path is buildPipelineForAction → pipeline.run → ctx.proceedWithDamage → the
// injected rollDamage, so only the pipeline seam is stubbed. Purged mocks: applyDamage
// (the source module never imports it at all — fully dead), diceRoller, automationService,
// combatSuperiorityHandler, postCastRiderService (only reachable from the hook path /
// normalizeAutoDamage, never from this path; they load cleanly unmocked in jsdom, proven
// by the sibling .opportunity-transport suite which leaves them real).
vi.mock('../../services/combat/steps/index.js', () => ({
    buildPipelineForAction: vi.fn(),
}));

import { resolveAttackDamageStandalone } from './useAttackDamageResolution.js';
import { buildPipelineForAction } from '../../services/combat/steps/index.js';

const CAMPAIGN = 'test-campaign';

function makeAttack() {
    return { name: 'Longsword', damage: '1d8+3', damageType: 'slashing' };
}

function makePlayerStats() {
    return { name: 'TestFighter', level: 5, abilities: [], automation: { actions: [], passives: [] } };
}

// The exact callable surface pipeline steps may invoke on the standalone ctx
// (#819 follow-on: resumeAttackPipeline joined the surface — the picker's
// resume channel).
const CTX_FN_KEYS = [
    'proceedWithDamage', 'resumeAttackPipeline', 'rollDamage', 'setAttackRiderManeuverPrompt', 'setAttackRiderModal',
    'setDamageTypeChoice', 'setDivineFuryChoice', 'setPopupHtml', 'setSecondaryTargetModal',
    'setSweepingAttackTargetModal',
];

function splitCtx(ctx) {
    const data = {};
    const fnKeys = [];
    for (const [key, value] of Object.entries(ctx)) {
        if (typeof value === 'function') fnKeys.push(key);
        else data[key] = value;
    }
    return { data, fnKeys: fnKeys.sort() };
}

describe('resolveAttackDamageStandalone — pipeline seam', () => {
    let setPopupHtml;
    let rollDamage;

    beforeEach(() => {
        vi.resetAllMocks();
        setPopupHtml = vi.fn();
        rollDamage = vi.fn();
        buildPipelineForAction.mockReturnValue({ run: vi.fn().mockResolvedValue(undefined) });
    });

    // Runs the seam once against the inert mocked pipeline and returns the
    // single pipeline.run call plus the identity-verified build args.
    async function lastRun(ctxOverrides) {
        const attack = makeAttack();
        const playerStats = makePlayerStats();
        await expect(
            resolveAttackDamageStandalone(attack, ctxOverrides, {
                playerStats, campaignName: CAMPAIGN, setPopupHtml, rollDamage,
            })
        ).resolves.toBeUndefined();
        expect(buildPipelineForAction).toHaveBeenCalledWith(attack, playerStats);
        const pipeline = buildPipelineForAction.mock.results[0].value;
        expect(pipeline.run).toHaveBeenCalledTimes(1);
        return { pipeline, attack, playerStats, call: pipeline.run.mock.calls[0] };
    }

    it('empty ctxOverrides → every default pinned byte-exact; resumeRef armed with the stash BEFORE the run', async () => {
        const { pipeline, attack, playerStats, call } = await lastRun({});
        const [event, ctx, resumeArg] = call;
        expect(event).toBe('housekeeping:do');
        // #819 follow-on: the run arg is the seam's per-call resumeRef, armed
        // with the pipelineStash BEFORE the run (the hook twin :793 shape) — the
        // picker's resume closure and the pause routing both read it back.
        expect(resumeArg.current?.pipelineStash?.pipeline).toBe(pipeline);
        expect(resumeArg.current?.pipelineStash?.ctx).toBe(ctx);
        expect(typeof resumeArg.current?.pipelineStash?.ctx?.resumeAttackPipeline).toBe('function');

        const { data, fnKeys } = splitCtx(ctx);
        expect(data).toEqual({
            attack, playerStats, campaignName: CAMPAIGN,
            mapName: null, popupHtml: null,
            hit: true, isCrit: false, isNatural20: false, targetName: null,
            isBonusActionAttack: false,
            formula: null, total: 0, rolls: [], modifier: 0,
            sneakDice: 0, effectiveSneakDice: 0, isMeleeOrUnarmed: false,
            buildCtxResult: null, autoFormulaOverride: null,
            overchannelActive: false, overchannelUseCount: 0, overchannelSpellLevel: 1,
            autoDamageSaveDc: null, empoweredEvocationModifier: 0,
            buildCtx: null, buildCtxSync: null,
        });
        expect(fnKeys).toEqual(CTX_FN_KEYS);
        // Injected deps reach ctx by identity; pipeline never rolls or pops here —
        // only the mocked pipeline seam runs.
        expect(ctx.rollDamage).toBe(rollDamage);
        expect(ctx.setPopupHtml).toBe(setPopupHtml);
        expect(rollDamage).not.toHaveBeenCalled();
        expect(setPopupHtml).not.toHaveBeenCalled();
    });

    it('ctxOverrides ride into the run ctx verbatim — including fields with no default (attackerName)', async () => {
        const overrides = {
            hit: false, isCrit: true, isNatural20: true, targetName: 'Goblin',
            isBonusActionAttack: true, overchannelActive: true,
            overchannelUseCount: 2, overchannelSpellLevel: 3,
            sneakDice: 4, effectiveSneakDice: 4, isMeleeOrUnarmed: true,
            autoFormulaOverride: 'custom formula', autoDamageSaveDc: 12,
            empoweredEvocationModifier: 2, attackerName: 'Custom Attacker',
        };
        const { call } = await lastRun(overrides);
        expect(call[1]).toMatchObject(overrides);
    });

    it('modal setters forward to the lane setModalState dep — the hook twin shape (the pre-fix absorbed-silently no-op is retired with the #819 follow-on migration)', async () => {
        // The #819 follow-on (owner ruling 2026-12-19 BATCH 4) retires the
        // `_setModalState`-ignored contract: the setters are the picker's close
        // channel (cantripBonuses closeAndResume calls ctx.setSecondaryTargetModal),
        // so every choice must land on the lane's REAL setModalState — the same
        // shape the hook twin writes (:768-773).
        const SETTER_TO_KEY = {
            setDamageTypeChoice: 'damageTypeChoice', setDivineFuryChoice: 'divineFuryChoice',
            setAttackRiderModal: 'attackRiderModal', setAttackRiderManeuverPrompt: 'attackRiderManeuverPrompt',
            setSweepingAttackTargetModal: 'sweepingAttackTargetModal', setSecondaryTargetModal: 'secondaryTargetModal',
        };

        const setModalState = vi.fn();
        await resolveAttackDamageStandalone(makeAttack(), {}, {
            playerStats: makePlayerStats(), campaignName: CAMPAIGN,
            setPopupHtml, rollDamage, setModalState,
        });

        const ctx = buildPipelineForAction.mock.results[0].value.run.mock.calls[0][1];
        for (const [setter, key] of Object.entries(SETTER_TO_KEY)) {
            // A missing/non-function setter throws here and reddens the row —
            // no separate not.toThrow leg needed.
            ctx[setter]('choice');
            expect(setModalState).toHaveBeenCalledWith({ [key]: 'choice' });
        }
    });
});

describe('resolveAttackDamageStandalone — proceedWithDamage minimalCtx at rollDamage seam', () => {
    // FT-101 PARITY FIXED (fix#OA-parity 2026-10-22): the hook-path proceedWithDamage
    // minimalCtx (useAttackDamageResolution.js:369-383) previously omitted
    // isOpportunityAttack while this standalone twin included it; the hook branch now
    // mirrors this byte (`isOpportunityAttack: o.isOpportunityAttack || false`,
    // same pendingCtxOverrides/ctxOverrides source). Hook-path pins live in
    // .opportunity-transport.test.js; the false-default pin below stays intact.
    const innerAttack = { name: 'Rapier', damageType: 'piercing' };
    let rollDamage;

    beforeEach(() => {
        vi.resetAllMocks();
        rollDamage = vi.fn();
        buildPipelineForAction.mockReturnValue({
            run: vi.fn(async (_event, ctx) => {
                // Mirrors attackRollPostDamage handing proceedWithDamage the finished
                // damage tuple; the inner attack arg is what names the payload.
                ctx.proceedWithDamage({
                    attack: innerAttack, formula: '1d8+4', total: 9, rolls: [5, 4], modifier: 4,
                });
            }),
        });
    });

    it.each([
        {
            label: 'supplied overrides pass through verbatim (isCrit rides as isAutoCrit)',
            ctxOverrides: {
                attackerName: 'Player', isCrit: true, doubledRolls: [5, 5],
                autoDamageSecondaryFormula: '1d6', autoDamageSecondaryName: 'Secondary',
                autoDamageSecondaryDamageType: 'fire', saveDc: 15, saveType: 'Dexterity',
                dcSuccess: 'half', metamagicTwinTarget: 'Orc', metamagicHeighten: true,
                playerStats: { name: 'CtxOnly' },
            },
            expectedContext: {
                attackName: 'Rapier', damageType: 'piercing', targetName: null,
                attackerName: 'Player', isAutoCrit: true, doubledRolls: [5, 5],
                playerStats: { name: 'CtxOnly' },
                autoDamageSecondaryFormula: '1d6', autoDamageSecondaryName: 'Secondary',
                autoDamageSecondaryDamageType: 'fire', saveDc: 15, saveType: 'Dexterity',
                dcSuccess: 'half', metamagicTwinTarget: 'Orc', metamagicHeighten: true,
                isOpportunityAttack: false,
                // fixpass#300 (#22): dynamicHealToken joined the minimalCtx contract — null = byte-inert no-heal row.
                dynamicHealToken: null,
            },
        },
        {
            label: 'empty ctxOverrides → all-null defaults; attackerName falls back to the inner attack name',
            ctxOverrides: {},
            expectedContext: {
                attackName: 'Rapier', damageType: 'piercing', targetName: null,
                attackerName: 'Rapier', isAutoCrit: false, doubledRolls: null,
                playerStats: null,
                autoDamageSecondaryFormula: null, autoDamageSecondaryName: null,
                autoDamageSecondaryDamageType: null, saveDc: null, saveType: null,
                dcSuccess: null, metamagicTwinTarget: null, metamagicHeighten: false,
                isOpportunityAttack: false,
                // fixpass#300 (#22): dynamicHealToken joined the minimalCtx contract — null = byte-inert no-heal row.
                dynamicHealToken: null,
            },
        },
    ])('$label', async ({ ctxOverrides, expectedContext }) => {
        await resolveAttackDamageStandalone(makeAttack(), ctxOverrides, {
            playerStats: makePlayerStats(), campaignName: CAMPAIGN,
            setPopupHtml: vi.fn(), rollDamage,
        });

        expect(rollDamage).toHaveBeenCalledTimes(1);
        expect(rollDamage).toHaveBeenCalledWith({
            name: 'Rapier', formula: '1d8+4', total: 9, rolls: [5, 4], modifier: 4,
            context: expectedContext,
        });
    });
});
