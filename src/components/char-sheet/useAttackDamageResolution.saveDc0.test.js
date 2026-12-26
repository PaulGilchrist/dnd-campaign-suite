// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// fixpass#647 lane: the minimalCtx saveDc: 0 transport — BOTH twins of
// useAttackDamageResolution.js (standalone resolveAttackDamageStandalone's
// minimalCtx + the hook resolveAttackDamage's buildCtxSync-null else-branch
// minimalCtx). An authored numeric saveDc: 0 arrives via the autoDamage
// transport (buildNormalizedCtx passes it raw) and must survive to the
// rollDamage seam context; the old `o.saveDc || null` collapsed it to null,
// erasing the 0≠null distinction the lastAttack consumers read with != null
// (#495/#629 idiom — null stays the honest no-save value). The byte-exact
// minimalCtx key sets are pinned by the sibling suites (standalone.test.js
// full-set rows; tacticalMaster/shieldBashResume/stalkersFlurryResume
// else-branch assertions; opportunity-transport.test.js OA seams) — this file
// pins ONLY the authored-0 leg plus the byte-identical absent control.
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

    it.each(['standalone', 'hook'])('an authored saveDc: 0 rides to the rollDamage seam context — %s twin', async (twin) => {
        // MUTANT NOTE: reverting either twin to `o.saveDc || null` reddens its
        // pin (null) — the damage pipeline then loses the 0≠null distinction.
        const rollDamage = vi.fn();

        await runTwin(twin, { targetName: 'Bandit 1', saveDc: 0 }, rollDamage);

        expect(rollDamage).toHaveBeenCalledTimes(1);
        expect(rollDamage.mock.calls[0][0].context.saveDc).toBe(0);
    });

    it.each(['standalone', 'hook'])('absent saveDc renders the honest null at the rollDamage seam — %s twin', async (twin) => {
        const rollDamage = vi.fn();

        await runTwin(twin, { targetName: 'Bandit 1' }, rollDamage);

        expect(rollDamage).toHaveBeenCalledTimes(1);
        expect(rollDamage.mock.calls[0][0].context.saveDc).toBeNull();
    });
});