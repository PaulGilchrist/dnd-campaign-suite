// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Regression pins for bug-extra-attack-chain-swing-under-rider-prompt-loses-damage-and-popup:
// the drain watcher's commitPendingSeen bridge must be satisfied ONLY by the
// commit's real damage-applied result face (popupHtml.damageApplied === true),
// never by a rider chooser / save-prompt dwell. Live witness (2026-12-02 run V
// + fixer ride, test-campaign): a 3-swing chain whose swing-1 Done mounts the
// Charger chooser, then CANCELs it, passed through an all-drained frame while
// the async damage commit was still in flight — the watcher advanced there,
// swing 2's roll row landed ~8 ms after the Shield Bash prompt arm, its staged
// popup was clobbered by the commit's own pending damage face, and its damage
// silently never committed (3 HIT roll rows, 2 damage/hp_change pairs, Ogre
// 37/68). With the bridge fixed, the chain holds across the chooser→damage→
// prompt seams and stages the next swing only AFTER the damage face mounted and
// every commit overlay drained. Harness idiom mirrors useExtraAttackChain.test.jsx.
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useExtraAttackChain from './useExtraAttackChain.js';
import { getCurrentCombatRound, getActiveCreatureName } from '../../services/encounters/combatData.js';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../../services/encounters/combatData.js', () => ({
    getActiveCreatureName: vi.fn(() => null),
    getCurrentCombatRound: vi.fn(() => 1),
    getCombatSummary: vi.fn(() => null),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const PLAYER = 'EvasiveFighter';
const GLAIVE = { name: 'Glaive', type: 'Action', weaponType: 'melee', damage: '1d10+3', hitBonus: 9 };
const HIT_POPUP = { type: 'd20', rollType: 'attack', name: 'Glaive', hit: true, targetName: 'Ogre', autoDamage: { name: 'Glaive', attackerName: PLAYER } };
const DAMAGE_POPUP = { type: 'damage', name: 'Glaive', damageApplied: true, targetName: 'Ogre' };

// lv18 2024 Battle Master — the fixture the live ride used (3 swings, Charger
// chooser + Shield Master save prompt stacked on every staged HIT Done).
const playerStats = {
    name: PLAYER,
    level: 18,
    rules: '2024',
    class: { name: 'Fighter', class_levels: [{ level: 18, extra_attacks: 2 }] },
};

function makeControl() {
    return {
        buildCtx: vi.fn(() => Promise.resolve({ hitBonus: 9 })),
        rollAttack: vi.fn(),
        store: { activeCreatureName: PLAYER },
    };
}

function Harness({ control, popupHtml = null, sheetModalMounted = false, chainPromptArmed = false }) {
    control.result = useExtraAttackChain({
        playerName: PLAYER,
        campaignName: 'test-campaign',
        playerStats,
        popupHtml,
        sheetModalMounted,
        chainPromptArmed,
        buildCtx: control.buildCtx,
        rollAttack: control.rollAttack,
        exhaustionPenalty: 0,
        getRuntimeValue: (charKey, key) => (charKey === 'campaign'
            ? control.store.activeCreatureName
            : control.store[key] ?? null),
        setRuntimeValue: (charKey, key, value) => { control.store[key] = value; },
    });
    return null;
}

async function settle(view, control, props) {
    await act(async () => { view.rerender(<Harness control={control} {...props} />); });
    await act(async () => {});
}

describe('useExtraAttackChain — rider commit bridge (damage face, not chooser dwell)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getCurrentCombatRound.mockReturnValue(1);
        getActiveCreatureName.mockReturnValue(null);
    });

    it('chooser Cancel before the damage face NEVER advances the next swing; the chain drains only after the damage face mounted and the whole rider chain resolved', async () => {
        const control = makeControl();
        const view = render(<Harness control={control} />);
        expect(control.result.beginExtraAttackChain(GLAIVE)).toEqual({ swing: 1, of: 3 });

        // Swing 1's staged HIT popup dwells…
        await settle(view, control, { popupHtml: HIT_POPUP });

        // …Done: dispatches dice-roll-done, closes the popup, and the CHARGER
        // CHOOSER mounts BEFORE the weapon damage commits (EF fixture law).
        act(() => {
            window.dispatchEvent(new CustomEvent('dice-roll-done', {
                detail: { autoDamage: HIT_POPUP.autoDamage, isCrit: false, hit: true },
            }));
        });
        await settle(view, control, { popupHtml: null, sheetModalMounted: true });
        expect(control.rollAttack).not.toHaveBeenCalled();

        // THE BUG FRAME: chooser Cancelled — every UI signal is drained, but
        // the async damage commit is still in flight (no damage face yet, the
        // Shield Bash prompt has not armed). The old bridge counted the
        // chooser dwell as "commit seen" and advanced here, firing the next
        // swing UNDER the arming prompt.
        await settle(view, control, { popupHtml: null, sheetModalMounted: false });
        expect(control.rollAttack).not.toHaveBeenCalled();

        // The damage face itself mounts (that — and only that — satisfies the
        // bridge) and is auto-retired by the arming Shield Bash prompt.
        await settle(view, control, { popupHtml: DAMAGE_POPUP });
        await settle(view, control, { popupHtml: null, chainPromptArmed: true });
        expect(control.rollAttack).not.toHaveBeenCalled();

        // The prompt→chooser transition gap (save resolved, push/prone chooser
        // not yet mounted) must not advance either while the prompt book still
        // reads armed at the last seen frame; the full drain does advance.
        await settle(view, control, { popupHtml: null, sheetModalMounted: true, chainPromptArmed: false });
        expect(control.rollAttack).not.toHaveBeenCalled();

        // Everything drained → swing 2 finally rolls, ordinal intact.
        await settle(view, control, {});
        expect(control.rollAttack).toHaveBeenCalledTimes(1);
        expect(control.rollAttack).toHaveBeenCalledWith('Glaive', 9,
            { hitBonus: 9, extraAttackSwing: { swing: 2, of: 3 } });

        // Swing 2's popup mounts and resolves riderlessly: its own Done commits
        // damage (bridge re-armed), and the drain after the damage face stages
        // swing 3 — one commitable Done per swing, one damage pair per HIT.
        await settle(view, control, { popupHtml: { ...HIT_POPUP } });
        act(() => {
            window.dispatchEvent(new CustomEvent('dice-roll-done', {
                detail: { autoDamage: HIT_POPUP.autoDamage, isCrit: false, hit: true },
            }));
        });
        await settle(view, control, {});
        expect(control.rollAttack).toHaveBeenCalledTimes(1); // holds — no damage face yet
        await settle(view, control, { popupHtml: DAMAGE_POPUP });
        await settle(view, control, {});
        expect(control.rollAttack).toHaveBeenCalledTimes(2);
        expect(control.rollAttack).toHaveBeenLastCalledWith('Glaive', 9,
            { hitBonus: 9, extraAttackSwing: { swing: 3, of: 3 } });
    });

    it('a rider chooser dwell alone never satisfies the bridge even when it is the ONLY overlay the commit shows', async () => {
        const control = makeControl();
        const view = render(<Harness control={control} />);
        control.result.beginExtraAttackChain(GLAIVE);

        await settle(view, control, { popupHtml: HIT_POPUP });
        act(() => {
            window.dispatchEvent(new CustomEvent('dice-roll-done', {
                detail: { autoDamage: HIT_POPUP.autoDamage, isCrit: false, hit: true },
            }));
        });
        // The chooser mounts (dwell) and is Cancelled; the commit is over ONLY
        // when its damage face mounts and drains.
        await settle(view, control, { sheetModalMounted: true });
        await settle(view, control, {});
        expect(control.rollAttack).not.toHaveBeenCalled();

        await settle(view, control, { popupHtml: DAMAGE_POPUP });
        await settle(view, control, {});
        expect(control.rollAttack).toHaveBeenCalledTimes(1);
    });

    it('the grant row still rides the first ADVANCE (never earlier than the drained commit)', async () => {
        const control = makeControl();
        const view = render(<Harness control={control} />);
        control.result.beginExtraAttackChain(GLAIVE);

        await settle(view, control, { popupHtml: HIT_POPUP });
        act(() => {
            window.dispatchEvent(new CustomEvent('dice-roll-done', {
                detail: { autoDamage: HIT_POPUP.autoDamage, isCrit: false, hit: true },
            }));
        });
        await settle(view, control, { sheetModalMounted: true }); // chooser dwell
        await settle(view, control, {});                          // Cancel gap frame
        expect(addEntry.mock.calls.filter(c => c[1]?.automationType === 'extra_attack')).toHaveLength(0);

        await settle(view, control, { popupHtml: DAMAGE_POPUP }); // damage face
        await settle(view, control, {});                          // full drain → advance
        expect(addEntry.mock.calls.filter(c => c[1]?.automationType === 'extra_attack')).toHaveLength(1);
    });
});
