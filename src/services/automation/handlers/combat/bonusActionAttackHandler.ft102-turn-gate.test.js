// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// FT-102: Polearm Master / Pole Strike "immediately after the Attack action"
// turn gate. The old checkPolearmRequirement only matched the weapon name on the
// campaign-global lastAttack — a stale polearm lastAttack from a previous turn
// (or another creature's polearm lastAttack) fired the bonus attack with no
// Attack action this turn. The fix reuses the verified CLA-143 round latch
// `_attackActionTakenRound` (armed by the Attack-action row lane in
// useCharActionsAttackHandlers.js) + requires lastAttack.attackerName to be
// the player, with the round read fresh from getCombatContext (playbook §5).
// This file owns the gate branch only (the armedRound === round === attackerName
// conjunction, pinned on the production 2024 Pole Strike row shape). The
// weapon-name refusal branch (#803 rollType gate), the attack_roll leg shape,
// and the S303/S308 gates belong to the main lane
// bonusActionAttackHandler.test.js.
// Deterministic: every module dependency (runtime store, lastAttack, polearm
// util, combat context, log, leg seams) is module-mocked; the gate is a pure
// round/identity ledger test that needs no churn when the app changes.
// @schema-version: 1
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './bonusActionAttackHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../common/polearmUtils.js', () => ({
    isPolearmWeapon: vi.fn(),
}));

vi.mock('../../../combat/baseCombatActions.js', () => ({
    MELEE_REACH_FEET: 5,
}));

vi.mock('../../../shared/popupResponse.js', () => ({
    automationInfoPopup: vi.fn((action) => ({
        type: 'popup',
        payload: { type: 'automation_info', name: action.name, automation: action.automation },
    })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

// Owner-rider B4-7 (2026-12-20) + 2026-12-24 re-maintain: leg-seam mocks —
// the disengage leg (stampDisengageActionEvent/addExpiration/
// writeTargetEffectsBucket) and the uses-expression resolver
// (evaluateAutoExpression) never run in this gate-only file; the mocks keep
// the module graph deterministic per this file's every-dependency-mocked law
// (the 2026-10-15 pass had left the two 2026-12 seams unmocked). Those legs'
// contracts are pinned in the main lane bonusActionAttackHandler.test.js.
vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectsBucket.js', () => ({
    writeTargetEffectsBucket: vi.fn(),
}));

vi.mock('../../common/disengageEvent.js', () => ({
    stampDisengageActionEvent: vi.fn(),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { isPolearmWeapon } from '../../common/polearmUtils.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

const CAMPAIGN = 'test-campaign';
const PLAYER = 'EvasiveFighter';

const TURN_GATE_REFUSAL = 'Pole Strike must be taken immediately after you attack with a Quarterstaff, Spear, or a Heavy and Reach weapon as part of the Attack action on your current turn.';

// Mirrors the production 2024 Pole Strike row (public/data/2024/feats.json):
// BOTH gate operands declared (trigger + weaponRequirement face).
const poleStrikeAction = () => ({
    name: 'Pole Strike',
    description: 'Bonus action attack with the opposite end of the weapon.',
    automation: {
        type: 'bonus_action_attack',
        action: 'bonus_action',
        damage: '1d4',
        damageType: 'Bludgeoning',
        weaponRequirement: 'quarterstaff_spear_heavy_reach',
        trigger: 'after_attack_action_with_polearm',
        casting_time: '1 bonus action',
    },
});

const playerStats = () => ({ name: PLAYER, proficiency: 8, attacks: [] });

// Arm every fresh-turn input: CLA-143 latch + fresh combat round + own
// polearm lastAttack resolved this round (mirrors useCharActionsAttackHandlers).
function armFreshPoleAttack({ round = 2, weapon = 'Glaive' } = {}) {
    isPolearmWeapon.mockResolvedValue(true);
    getCombatContext.mockResolvedValue({ round });
    getRuntimeValue.mockImplementation((name, key) => (
        // B5-1: the CLA-143 arm marker is the canonical { round, activeCreature } record.
        key === '_attackActionTakenRound' ? { round, activeCreature: PLAYER } : null
    ));
    findLastAttack.mockResolvedValue({
        attackEvent: { rollType: 'attack', attackerName: PLAYER, attackName: weapon, bonus: 8, hit: true },
        targetName: 'Bandit 1',
    });
}

function refusalLogCalls() {
    return addEntry.mock.calls
        .map(([, entry]) => entry)
        .filter(e => e && e.type === 'automation' && /_refused$/.test(e.automationType || ''));
}

describe('FT-102 Pole Strike Attack-action turn gate', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('passes the gate on the production row when the player attacked with a polearm this turn', async () => {
        armFreshPoleAttack();

        const result = await handle(poleStrikeAction(), playerStats(), CAMPAIGN, 'map', []);

        // The conjunction holding must PRODUCE the attack — without this pin an
        // always-refuse gate would still satisfy the table below. Gate-only
        // contract; the leg's full payload shape is owned by the main lane.
        expect(result.type).toBe('attack_roll');
        expect(result.payload.targetName).toBe('Bandit 1');
        expect(refusalLogCalls()).toHaveLength(0);
    });

    // Each case breaks exactly ONE leg of the conjunction
    // (armedRound > 0 && armedRound === currentRound && attackerName === player),
    // or the null-record fall-through the attacker-identity leg must catch.
    it.each([
        [
            'the latch + lastAttack stamp a previous round (the FT-102 stale-turn exploit)',
            () => {
                // Repro of the FT-102 exploit: round advanced to 3, Attack action
                // (and lastAttack) still stamp round 2 — stale-turn click.
                getCombatContext.mockResolvedValue({ round: 3 });
            },
        ],
        [
            'the latch was never armed this round despite a fresh polearm lastAttack',
            () => {
                getRuntimeValue.mockImplementation(() => null);
            },
        ],
        [
            'the last polearm attack belongs to another creature',
            () => {
                findLastAttack.mockResolvedValue({
                    attackEvent: { rollType: 'attack', attackerName: 'Bandit 1', attackName: 'Glaive', bonus: 5 },
                    targetName: PLAYER,
                });
            },
        ],
        [
            'there is no lastAttack at all (null attackEvent)',
            () => {
                // isPolearmWeapon stays true on the undefined weapon name —
                // without the attacker-identity leg of the gate a null
                // lastAttack passes.
                findLastAttack.mockResolvedValue({ attackEvent: null, targetName: null });
            },
        ],
    ])('refuses with popup + refusal log when %s', async (_label, breakOneLeg) => {
        armFreshPoleAttack({ round: 2 });
        breakOneLeg();

        const result = await handle(poleStrikeAction(), playerStats(), CAMPAIGN, 'map', []);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(TURN_GATE_REFUSAL);
        expect(refusalLogCalls()).toHaveLength(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            automationType: 'pole_strike_refused',
            characterName: PLAYER,
        }));
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});