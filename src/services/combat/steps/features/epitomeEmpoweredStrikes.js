import { rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

export const epitomeEmpoweredStrikes = {
    name: 'epitomeEmpoweredStrikes',
    condition: (ctx) => {
        const epitomeActive = getRuntimeValue(ctx.playerStats.name, 'elementalEpitomeActive', ctx.campaignName);
        if (!epitomeActive) return false;
        return ctx.attack?.weaponType === 'unarmed';
    },
    handler: async (ctx, prevData) => {
        const round = getCurrentCombatRound(ctx.campaignName);
        // W11(a) single-shape read: the canonical { round, activeCreature } record.
        const storedLatch = getRuntimeValue(ctx.playerStats.name, 'epitomeEmpoweredUsedRound', ctx.campaignName);
        const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
        // Validate-first guard (fixpass#849 census F7 — ROUND-LATCH FAMILY FIX
        // WAVE BATCH A, the damageReductionHandler:165-182 #361 fail-open
        // LATCH mirror): a corrupt stored latch resolves to a non-finite round
        // (a non-record face has no .round; a record's .round can be NaN/'abc'),
        // and `?.round === round` FAILED OPEN — +1dX re-applied within the same
        // round (a DECISION leak, not a NaN write — the stamp side writes a
        // finite round). The null-leg 0 default is provably finite and
        // getCurrentCombatRound never returns 0, so the unset baseline stays
        // byte-identical. FAIL CLOSED: loud console.error + this lane's
        // pass-through refusal face, ZERO writes (no latch stamp), no
        // refusal-log row (developer guard — a corrupt store is NOT an
        // already-used row). Finiteness, not typeof.
        if (!Number.isFinite(latchRound)) {
            console.error('[epitomeEmpoweredStrikes] Refusing Empowered Strikes — stored round latch is not a finite number:', ctx.playerStats.name, 'epitomeEmpoweredUsedRound');
            return { data: prevData };
        }
        if (latchRound === round) return { data: prevData };

        const classLevel = ctx.playerStats.class?.class_levels?.find(cl => cl.level === ctx.playerStats.level);
        const martialArtsDie = classLevel?.martial_arts_die || 4;

        const r = rollExpression(`1d${martialArtsDie}`);
        if (!r) return { data: prevData };

        return {
            data: {
                formula: `${prevData.formula} + 1d${martialArtsDie} [Empowered Strikes]`,
                total: prevData.total + r.total,
                rolls: [...prevData.rolls, ...r.rolls],
            },
            sideEffects: async () => {
                // W11(a): canonical { round, activeCreature } record shape.
                await setRuntimeValue(ctx.playerStats.name, 'epitomeEmpoweredUsedRound', { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);
                await addEntry(ctx.campaignName, {
                    type: 'ability_use',
                    characterName: ctx.playerStats.name,
                    abilityName: 'Elemental Epitome - Empowered Strikes',
                    description: `${ctx.playerStats.name}'s Unarmed Strike deals +1d${martialArtsDie} damage (Empowered Strikes) against ${ctx.targetName || 'target'}.`,
                    targetName: ctx.targetName,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[epitomeEmpoweredStrikes:log-error]", e); });
            },
        };
    },
};
