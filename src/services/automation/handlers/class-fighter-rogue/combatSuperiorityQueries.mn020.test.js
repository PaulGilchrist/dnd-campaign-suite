// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-020: poller/rider prompt legs rebuild their own action — the raw 'ability'
// save token + STR/DEX saveAbility must survive the rebuild so the save resolves
// 8 + STR/DEX mod + PB (DC 17 for a STR +3 PB +6 host), never DC 10/14.
//
// Ownership (this file = sole query/prompt-side token-passthrough owner):
//   - handleAttackRiderPrompt payload rebuild carries the character row's raw
//     saveDc/saveAbility/dieExpression tokens (explicit, defaulted, the
//     attackContext-precedence branch on payload.saveDc/saveType, and the
//     row-level ?? leg on saveDc: 0 inside characterSuperioritySaveSpec).
//   - The downstream DC math on those tokens (buildSaveDc → 17, never baked
//     14/10) lives in executeAttackRider.mn020.test.js; ByTrigger offer gate
//     in combatSuperiorityQueries.mn018.test.js; shared-query/live chooser
//     lanes in combatSuperiorityQueries.mn014.test.js; handler barrel routing
//     and the selection-modal payload in combatSuperiorityHandler*.test.js.
//
// Trim/strengthen notes (2026-12-24): consolidated the former context-
// precedence pair ('attackContext saveDc/saveType win…' + 'an authored numeric
// attackContext saveDc: 0 rides through…') into one parameterized pair — both
// ran the same `attackContext?.saveDc ?? spec` leg with the discriminating
// values 15 and 0. Added the row-level companion pin: an authored row saveDc: 0
// rides through characterSuperioritySaveSpec's OWN ?? leg — every other row in
// this file authors 'ability' (== the spec default), so nothing else could tell
// that leg's ?? from || or catch the spec function ignoring the row entirely.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleAttackRiderPrompt } from './combatSuperiorityQueries.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => [
        { name: 'Trip Attack', actionType: 'attack_rider', trigger: 'weapon_attack_hit', effect: 'prone', saveType: 'STR', saveAbility: 'STR', damageBonus: true, sizeLimit: 'large_or_smaller', dieExpression: 'superiority_die' },
    ]),
}));

const CAMPAIGN = 'test-campaign';

// Raw specialActions row mirroring the BM major automation.
const stats = (automation = { type: 'combat_superiority', saveDc: 'ability', saveAbility: ['STR', 'DEX'], dieExpression: 'superiority_die' }) => ({
    name: 'EvasiveFighter',
    rules: '2024',
    specialActions: [{
        name: 'Combat Superiority',
        type: 'combat_superiority',
        automation,
    }],
});

describe('MN-020 handleAttackRiderPrompt — save spec passthrough', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { attackContext: { hit: true, weaponType: 'melee', targetName: 'Knight 1' } };
            if (key === 'BattleMasterManeuvers_selection') return ['Trip Attack'];
            if (key === 'superiorityDice') return 4;
            return undefined;
        });
    });

    it('rebuilds the action automation with the "ability" token, not a number', async () => {
        const result = await handleAttackRiderPrompt({}, stats(), CAMPAIGN, null);

        expect(result.type).toBe('modal');
        expect(result.payload.action.automation.saveDc).toBe('ability');
        expect(result.payload.action.automation.saveAbility).toEqual(['STR', 'DEX']);
        expect(result.payload.action.automation.dieExpression).toBe('superiority_die');
        // Top-level payload defaults from the same row spec (context carries neither).
        expect(result.payload.saveDc).toBe('ability');
        expect(result.payload.saveType).toBeNull();
    });

    it('defaults to the "ability" token and STR/DEX when the row carries no save spec', async () => {
        const result = await handleAttackRiderPrompt({}, stats({ type: 'combat_superiority', dieExpression: 'superiority_die' }), CAMPAIGN, null);

        expect(result.type).toBe('modal');
        expect(result.payload.action.automation.saveDc).toBe('ability');
        expect(result.payload.action.automation.saveAbility).toEqual(['STR', 'DEX']);
        expect(result.payload.saveDc).toBe('ability');
    });

    // ?? not || on the attackContext leg (combatSuperiorityQueries.js:191):
    // an authored numeric saveDc wins at the top level while the rebuilt
    // automation keeps the raw row tokens — and an authored 0 is the
    // discriminating value that tells ?? from || (the old || demoted it to
    // the character's own 'ability' spec; #495 — fixpass#629). MUTANT NOTE:
    // reverting to `||` reddens the 0 row.
    it.each([
        ['an authored numeric saveDc/saveType win at the top level', { saveDc: 15, saveType: 'STR' }, 15, 'STR'],
        ['an authored saveDc of 0 rides through — never demoted to the character spec (#495 — fixpass#629)', { saveDc: 0 }, 0, null],
    ])('attackContext precedence: %s', async (_label, ctxSave, expectedSaveDc, expectedSaveType) => {
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { attackContext: { hit: true, weaponType: 'melee', targetName: 'Knight 1', ...ctxSave } };
            if (key === 'BattleMasterManeuvers_selection') return ['Trip Attack'];
            if (key === 'superiorityDice') return 4;
            return undefined;
        });

        const result = await handleAttackRiderPrompt({}, stats(), CAMPAIGN, null);

        expect(result.payload.saveDc).toBe(expectedSaveDc);
        expect(result.payload.saveType).toBe(expectedSaveType);
        expect(result.payload.action.automation.saveDc).toBe('ability');
        expect(result.payload.action.automation.saveAbility).toEqual(['STR', 'DEX']);
    });

    // ?? not || in characterSuperioritySaveSpec ITSELF (:136) — the row-level
    // twin of the leg above. Every other row here authors saveDc 'ability',
    // equal to the spec default, so only an authored 0 can tell this ?? from
    // || (or catch the spec function ignoring the row and hardcoding the
    // default). Same #495 law; the value rides to BOTH the rebuilt automation
    // and the top-level fallback. MUTANT NOTE: reverting :136 to `||` reddens
    // both assertions.
    it('an authored row saveDc: 0 rides through the spec ?? leg — automation AND top-level fallback', async () => {
        const result = await handleAttackRiderPrompt({}, stats({ type: 'combat_superiority', saveDc: 0 }), CAMPAIGN, null);

        expect(result.type).toBe('modal');
        expect(result.payload.action.automation.saveDc).toBe(0);
        expect(result.payload.saveDc).toBe(0);
    });
});
