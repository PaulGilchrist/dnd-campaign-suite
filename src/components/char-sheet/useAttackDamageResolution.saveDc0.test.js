// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:32:57
// fixpass#647 lane: the minimalCtx saveDc: 0 transport — BOTH twins of
// useAttackDamageResolution.js (standalone resolveAttackDamageStandalone's
// minimalCtx + the hook resolveAttackDamage's buildCtxSync-null else-branch
// minimalCtx). An authored numeric saveDc: 0 arrives via the autoDamage
// transport (buildNormalizedCtx passes it raw) and must survive to the
// rollDamage seam context; the old `o.saveDc || null` collapsed it to null,
// erasing the 0≠null distinction the lastAttack consumers read with != null
// (#495/#629 idiom — null stays the honest no-save value). This file pins
// ONLY the authored-0 leg — the `|| null` regression's discriminator, which
// no sibling covers. The byte-exact minimalCtx key sets AND the honest
// absent→null control leg are pinned by the sibling suites (standalone.test.js
// full-set rows; cantripTempHpResume.test.js's canonical FULL else-branch
// minimalCtx pin; tacticalMaster/shieldBashResume/stalkersFlurryResume
// else-branch assertions; opportunity-transport.test.js OA seams) — the
// control rows this lane used to carry were removed as redundant against
// those byte-exact pins in the 2026-12-27 maintenance pass.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/combat/steps/index.js', () => ({
    buildPipelineForAction: vi.fn(),
}));

import useAttackDamageResolution, { resolveAttackDamageStandalone } from './useAttackDamageResolution.js';
import { buildPipelineForAction } from '../../services/combat/steps/index.js';

const attack = { name: 'Glaive', damage: '1d10+5', damageType: 'Slashing', hitBonus: 9 };
const playerStats = { name: 'EvasiveFighter', attacks: [attack] };

// Mirrors attackRollPostDamage's handoff — the pipeline gives proceedWithDamage
// the finished damage tuple with the live pipeline ctx attached.
const mockPipelineHandoff = () => ({
    run: vi.fn(async (_event, ctx) => {
        ctx.proceedWithDamage({ attack, formula: '1d10+5', total: 8, rolls: [3], modifier: 5, pipelineCtx: ctx });
    }),
});

// Capitalized (component-like) so react-hooks/rules-of-hooks accepts the hook
// call inside — the mn015SaveDc.test.js `UseAttackDamageResolution` precedent.
function UseResolution(ctxOverrides, rollDamage) {
    const api = useAttackDamageResolution({
        playerStats,
        campaignName: 'test-campaign',
        mapName: null,
        popupHtml: null,
        setPopupHtml: vi.fn(),
        rollDamage,
        buildCtx: vi.fn(),
        buildCtxSync: null,
        setModalState: vi.fn(),
        setPendingDamage: vi.fn(),
        resumeRef: { current: null },
    });
    return api.resolveAttackDamage(attack, ctxOverrides);
}

async function runTwin(twin, ctxOverrides, rollDamage) {
    if (twin === 'standalone') {
        return resolveAttackDamageStandalone(attack, ctxOverrides, {
            playerStats, campaignName: 'test-campaign', setPopupHtml: vi.fn(), rollDamage,
        });
    }
    return UseResolution(ctxOverrides, rollDamage);
}

describe('minimalCtx saveDc transport (fixpass#647)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        buildPipelineForAction.mockReturnValue(mockPipelineHandoff());
    });

    // MUTANT NOTE: reverting either twin to `o.saveDc || null` reddens its
    // pin (null) — the damage pipeline then loses the 0≠null distinction.
    // The absent→null control leg is deliberately NOT duplicated here: it is
    // pinned byte-exact by the sibling minimalCtx full-set rows (see header).
    it.each(['standalone', 'hook'])('an authored saveDc: 0 rides to the rollDamage seam context — %s twin', async (twin) => {
        const rollDamage = vi.fn();

        await runTwin(twin, { targetName: 'Bandit 1', saveDc: 0 }, rollDamage);

        expect(rollDamage).toHaveBeenCalledTimes(1);
        expect(rollDamage.mock.calls[0][0].context.saveDc).toBe(0);
    });
});