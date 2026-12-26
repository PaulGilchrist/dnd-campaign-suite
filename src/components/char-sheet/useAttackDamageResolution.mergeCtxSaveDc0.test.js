// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// fixpass#655 lane: the THIRD saveDc 0 transport face in useAttackDamageResolution.js
// — mergeDamagePipelineCtx's saveDc leg (the map-aware buildCtx/buildCtxSync branch
// of proceedWithDamage, routed through the pipelineCtxValue helper). An authored
// numeric saveDc: 0 arrives via EITHER merge leg (pipelineCtx, or pendingCtxOverrides
// — buildNormalizedCtx passes it raw) and must survive to the rollDamage seam
// context; the old `pipelineCtx?.[key] || ... || null` merge collapsed it (0 is
// falsy), erasing the 0≠null distinction the landed minimalCtx twins (fixpass#647,
// pinned by useAttackDamageResolution.saveDc0.test.js) preserve with ?? null
// (#495/#629 idiom). The helper's sibling legs (saveType/dcSuccess/secondary/
// tavernBrawlerRerolls) stay on `||` — the twins' adjudicated per-field shapes —
// so this lane pins ONLY the saveDc leg. The byte-exact merged-ctx null-shape for
// the no-override case lives in useAttackDamageResolution.test.jsx's
// BASE_DAMAGE_CTX; the control row below pins the saveDc leg specifically.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/combat/steps/index.js', () => ({
    buildPipelineForAction: vi.fn(),
}));

import useAttackDamageResolution from './useAttackDamageResolution.js';
import { buildPipelineForAction } from '../../services/combat/steps/index.js';

const attack = { name: 'Glaive', damage: '1d10+5', damageType: 'Slashing', hitBonus: 9 };
const playerStats = { name: 'EvasiveFighter', attacks: [attack] };

// Mirrors attackRollPostDamage's handoff — the pipeline gives proceedWithDamage
// the finished damage tuple with the live pipeline ctx attached. buildCtxSync
// resolves the rebuilt ctx; the merge leg under test runs in the .then.
function RunMerge({ pipelineCtx, ctxOverrides }, rollDamage) {
    buildPipelineForAction.mockReturnValue({
        run: vi.fn(async (_event, ctx) => {
            ctx.proceedWithDamage({ attack, formula: '1d10+5', total: 8, rolls: [3], modifier: 5, pipelineCtx });
        }),
    });
    const api = useAttackDamageResolution({
        playerStats,
        campaignName: 'test-campaign',
        mapName: null,
        popupHtml: null,
        setPopupHtml: vi.fn(),
        rollDamage,
        buildCtx: vi.fn(),
        buildCtxSync: vi.fn(() => Promise.resolve({ targetName: 'Bandit 1' })),
        setModalState: vi.fn(),
        setPendingDamage: vi.fn(),
        resumeRef: { current: null },
    });
    return api.resolveAttackDamage(attack, ctxOverrides);
}

describe('mergeDamagePipelineCtx saveDc transport (fixpass#655)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    // MUTANT NOTE: reverting the saveDc leg to `pipelineCtxValue(...)` (the ||
    // helper) reddens BOTH rows — 0 is falsy, so the merge collapsed it to null
    // on either leg and the damage pipeline lost the 0≠null distinction.
    it.each(['pipeline', 'pending'])(
        'an authored saveDc: 0 rides to the rollDamage seam context — %s merge leg',
        async (leg) => {
            const rollDamage = vi.fn();
            const fixture = leg === 'pipeline'
                ? { pipelineCtx: { saveDc: 0 }, ctxOverrides: { targetName: 'Bandit 1' } }
                : { pipelineCtx: {}, ctxOverrides: { targetName: 'Bandit 1', saveDc: 0 } };

            await RunMerge(fixture, rollDamage);

            expect(rollDamage).toHaveBeenCalledTimes(1);
            expect(rollDamage.mock.calls[0][0].context.saveDc).toBe(0);
        },
    );

    it('absent saveDc renders the honest null at the rollDamage seam — control', async () => {
        const rollDamage = vi.fn();

        await RunMerge({ pipelineCtx: {}, ctxOverrides: { targetName: 'Bandit 1' } }, rollDamage);

        expect(rollDamage).toHaveBeenCalledTimes(1);
        expect(rollDamage.mock.calls[0][0].context.saveDc).toBeNull();
    });

    // CONTRACT guard (not a mutant discriminator — the old || helper and the ??
    // chain agree on truthy values): the fix inlines a three-source ?? chain, so
    // the pipeline-preferred precedence must stay pinned against a flipped order.
    it('the pipeline leg keeps precedence over the pending override', async () => {
        const rollDamage = vi.fn();

        await RunMerge({ pipelineCtx: { saveDc: 15 }, ctxOverrides: { targetName: 'Bandit 1', saveDc: 9 } }, rollDamage);

        expect(rollDamage).toHaveBeenCalledTimes(1);
        expect(rollDamage.mock.calls[0][0].context.saveDc).toBe(15);
    });
});