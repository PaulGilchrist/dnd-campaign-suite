// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Charger row-copy face (MA 2026-11-18 backlog): the Charge Attack chooser
// rendered "Push 10 ft— Push 10 ft" (description echoed the label). Every
// option row must read `label — distinct explanation`; the Push explanation
// derives from the Charger feat rules text ("push the target up to 10 feet
// away if it is no more than one size larger than you"). This is the ONLY
// face pinned here — selection gating, the applyRiderOption payload/result/
// close flow and the no-target instruction variant live in
// AttackRiderModal.test.jsx; option aria-labels in
// AttackRiderModal.option-aria-labels.test.jsx. Do not re-add duplicates.
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import AttackRiderModal from './AttackRiderModal.jsx';

// Module-load guards only (the component statically imports both): the
// versatileTricksterHandler mock the old version carried is unreachable here —
// it is only reached via the VT flow's dynamic import, which never fires.
vi.mock('../../../../services/automation/handlers/combat/attackRiderHandler.js', () => ({
  applyRiderOption: vi.fn(),
  // automation/index.js imports handle statically — mock full surface
  handle: vi.fn(),
}));
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

// Option bytes exactly as attackRollRiders.js feeds them for the 2024 Charger
// feat (public/data/2024/feats.json Charge Attack automation.effects via
// automationInfoBuilder/attack.js mapAutomationEffectOption/mapPushEffectOption).
const chargerAction = {
  name: 'Charge Attack',
  automation: {
    type: 'attack_rider',
    trigger: 'melee_hit_after_10ft_charge',
    chooseOne: true,
    oncePerTurn: true,
    maxEffects: 1,
    options: [
      { name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d8' },
      { name: 'Push 10 ft', effect: 'push', value: 10, sizeLimit: 'one_size_larger' },
    ],
  },
};

describe('AttackRiderModal Charge Attack chooser rows (label — distinct explanation)', () => {
  it('each row reads label + distinct rules-derived explanation — no label echo, size clause present', () => {
    render(
      <AttackRiderModal
        action={chargerAction}
        playerStats={{ name: 'EvasiveFighter' }}
        campaignName="test-campaign"
        targetName="Goblin"
        characters={[]}
        onClose={vi.fn()}
      />,
    );
    const rows = [...document.querySelectorAll('.sp-body label')];
    // Exact-text pin: kills the 2026-11-18 echo mutant ("Push 10 ft— Push
    // 10 ft") and pins the feat-derived size clause the kitchen-sink and
    // aria-label siblings do not carry (both cover push WITHOUT sizeLimit).
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toBe('Damage Bonus— 1d8 damage');
    expect(rows[1].textContent).toBe(
      'Push 10 ft— Push target 10 feet away from you (no more than one size larger than you)',
    );
  });
});