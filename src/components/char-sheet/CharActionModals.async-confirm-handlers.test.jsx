// @maintained-by-ai 2026-12-24
// Async confirm-handler wiring in CharActionModals (host 1) and
// CharActionModals.SecondaryModals: modal confirm click → source modal
// cleared → handler awaited with the documented args → setPopupHtml/
// setModalState with the handler result. Starry Chalice confirm (full heal +
// popup contract) lives in CharActionModals.handler-callbacks.test.jsx;
// modal rendering by CharActionModals.rendering.test.jsx; the host 2
// (CharSpecialActions) twin of the Destructive Stride wiring by
// CharSpecialActions.combatHandlers.test.jsx — not duplicated here.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';

// ── Mocks ──

vi.mock('./modals/divine/HealingPoolModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="healing-pool-modal"><button data-testid="healing-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/shared/HandOfHealingModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="hand-of-healing-modal">HandOfHealingModal</div>; },
}));
vi.mock('./modals/FontOfMagicModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="font-of-magic-modal">FontOfMagicModal</div>; },
}));
vi.mock('./modals/ResourcePoolModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="resource-pool-modal">ResourcePoolModal</div>; },
}));
vi.mock('./modals/WildCompanionModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="wild-companion-modal">WildCompanionModal</div>; },
}));
vi.mock('./modals/shared/SetConditionModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="set-condition-modal">SetConditionModal</div>; },
}));
vi.mock('./modals/EyebiteEffectModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="eyebite-effect-modal">EyebiteEffectModal</div>; },
}));
vi.mock('./modals/shared/AttackRiderModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="attack-rider-modal"><button data-testid="attack-rider-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/OpenHandTechniqueModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="open-hand-technique-modal">
        <button data-testid="open-hand-close" onClick={onClose}>Close</button>
        <button data-testid="open-hand-confirm" onClick={() => onConfirm('grappled')}>Grapple</button>
      </div>
    );
  },
}));
vi.mock('./modals/WeaponMasteryModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="weapon-mastery-modal"><button data-testid="weapon-mastery-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/WeaponMasteryChoiceModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="weapon-mastery-choice-modal">
        <button data-testid="weapon-mastery-confirm" onClick={() => onConfirm('test-choice')}>Confirm</button>
        <button data-testid="weapon-mastery-close" onClick={onClose}>Close</button>
      </div>
    );
  },
}));
vi.mock('./modals/WeaponKindMasteryModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="weapon-kind-mastery-modal"><button data-testid="weapon-kind-mastery-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/shared/CombatStanceModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="combat-stance-modal"><button data-testid="combat-stance-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/TeleportModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="teleport-modal"><button data-testid="teleport-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/shared/HealingIllusionModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="healing-illusion-modal"><button data-testid="healing-illusion-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((character, key) => {
    if (key === 'activeBuffs') return [];
    if (key === 'currentHitPoints') return 50;
    if (key === 'hitPoints') return 100;
    if (key === '_cunningStrikeCostUsed') return 0;
    if (key === '_Stalkers_Flurry_option') return 'attack';
    return null;
  }),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/automation/common/healingRoll.js', () => ({
  logHealingToSSE: vi.fn(),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'humanoid', currentHp: 10, maxHp: 30 }] }),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./modals/shared/SaveAttackHealModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="save-attack-heal-modal">SaveAttackHealModal</div>; },
}));
vi.mock('./modals/shared/SaveAttackAoeModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="save-attack-aoe-modal">SaveAttackAoeModal</div>; },
}));
vi.mock('./modals/shared/AOEConditionModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="aoe-condition-modal">AOEConditionModal</div>; },
}));
// fix#308: vi.mock('./modals/shared/FearModal.jsx') block removed — component retired
// census-dead (zero importers after SecondaryModals fearModal lane deletion).
vi.mock('./modals/shared/HypnoticPatternModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="hypnotic-pattern-modal">HypnoticPatternModal</div>; },
}));
vi.mock('./modals/shared/MassSuggestionModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="mass-suggestion-modal">MassSuggestionModal</div>; },
}));
vi.mock('./modals/shared/CalmEmotionsModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="calm-emotions-modal">CalmEmotionsModal</div>; },
}));
vi.mock('./modals/shared/TashasLaughterModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="tashas-laughter-modal">TashasLaughterModal</div>; },
}));
vi.mock('./modals/SilenceModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="silence-modal">SilenceModal</div>; },
}));
vi.mock('./modals/ElementalAttunementModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="elemental-attunement-modal">ElementalAttunementModal</div>; },
}));
vi.mock('./modals/ElementalBurstModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="elemental-burst-modal">ElementalBurstModal</div>; },
}));
vi.mock('./modals/divine/DivineSparkModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="divine-spark-modal">DivineSparkModal</div>; },
}));
vi.mock('./modals/divine/DivineInterventionModal.jsx', () => ({
  default: function TestModal({ onClose, onSelect }) {
    return (
      <div data-testid="divine-intervention-modal">
        <button data-testid="divine-intervention-close" onClick={onClose}>Close</button>
        {onSelect && <button data-testid="divine-intervention-cast" onClick={() => onSelect('cast')}>Cast</button>}
      </div>
    );
  },
}));
vi.mock('./modals/arcane/ArcaneChargeModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="arcane-charge-modal">ArcaneChargeModal</div>; },
}));
vi.mock('./modals/WarMagicCantripModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="war-magic-cantrip-modal">WarMagicCantripModal</div>; },
}));
vi.mock('./modals/WarMagicSpellModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="war-magic-spell-modal">WarMagicSpellModal</div>; },
}));
vi.mock('./modals/divine/SacredWeaponModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="sacred-weapon-modal">SacredWeaponModal</div>; },
}));
vi.mock('./modals/PrimalCompanionBonusActionModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="primal-companion-bonus-action-modal">PrimalCompanionBonusActionModal</div>; },
}));
vi.mock('./modals/PrimalCompanionSummonModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="primal-companion-summon-modal">PrimalCompanionSummonModal</div>; },
}));
vi.mock('./modals/MistyWandererModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="misty-wanderer-modal">MistyWandererModal</div>; },
}));
vi.mock('./modals/FeyReinforcementsModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="fey-reinforcements-modal">FeyReinforcementsModal</div>; },
}));
vi.mock('./modals/StepsOfTheFeyTauntModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="steps-of-the-fey-taunt-modal">StepsOfTheFeyTauntModal</div>; },
}));
vi.mock('./modals/shared/BonusActionChoiceModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="bonus-action-choice-modal">BonusActionChoiceModal</div>; },
}));
vi.mock('./modals/shared/StealthAttackModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="stealth-attack-modal">StealthAttackModal</div>; },
}));
vi.mock('./modals/CelestialRevelationModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="celestial-revelation-modal">CelestialRevelationModal</div>; },
}));
vi.mock('./modals/RevelationInFleshModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="revelation-in-flesh-modal"><button data-testid="revelation-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/ElementalAffinityModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="elemental-affinity-modal">ElementalAffinityModal</div>; },
}));
vi.mock('./modals/SingleResistanceSelectionModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="single-resistance-selection-modal">SingleResistanceSelectionModal</div>; },
}));
vi.mock('./modals/shared/ChoiceListModal.jsx', () => ({
  ChoiceListModal: function TestModal() { return <div data-testid="choice-list-modal">ChoiceListModal</div>; },
}));
vi.mock('./modals/DragonCompanionModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="dragon-companion-modal">DragonCompanionModal</div>; },
}));
vi.mock('./modals/WildMagicDoubleRollModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="wild-magic-double-roll-modal">WildMagicDoubleRollModal</div>; },
}));
vi.mock('./modals/WildMagicTamedModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="wild-magic-tamed-modal">WildMagicTamedModal</div>; },
}));
vi.mock('./modals/arcane/ThirdEyeModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="third-eye-modal">ThirdEyeModal</div>; },
}));
vi.mock('./modals/arcane/SoulstitchSpellsModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="soulstitch-spells-modal">SoulstitchSpellsModal</div>; },
}));
vi.mock('./modals/arcane/IllusoryRealityModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="illusory-reality-modal">IllusoryRealityModal</div>; },
}));
vi.mock('./modals/FiendishLegacyModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="fiendish-legacy-modal"><button data-testid="fiendish-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/racial/BreathWeaponShapeModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="breath-weapon-shape-modal"><button data-testid="breath-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/shared/HypnoticPatternShakeModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="hypnotic-pattern-shake-modal"><button data-testid="hypnotic-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/arcane/ArcaneWardRestoreModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="arcane-ward-restore-modal">ArcaneWardRestoreModal</div>; },
}));
vi.mock('./modals/CombatSuperiorityModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="combat-superiority-modal"><button data-testid="combat-superiority-close" onClick={onClose}>Close</button></div>;
  },
}));
vi.mock('./modals/AttackRiderManeuverPrompt.jsx', () => ({
  default: function TestModal({ onSkip }) {
    return <div data-testid="attack-rider-maneuver-prompt"><button data-testid="maneuver-skip" onClick={onSkip}>Skip</button></div>;
  },
}));
vi.mock('./modals/ConstellationSelectionModal.jsx', () => ({
  default: function TestModal({ onConfirm, onClose }) {
    return (
      <div data-testid="constellation-selection-modal">
        <button data-testid="const-confirm" onClick={() => onConfirm('test-option')}>Confirm</button>
        <button data-testid="const-close" onClick={onClose}>Close</button>
      </div>
    );
  },
}));
vi.mock('./modals/divine/BastionOfLawModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="bastion-of-law-modal">
        <button data-testid="bastion-close" onClick={onClose}>Close</button>
        {onConfirm && <button data-testid="bastion-confirm" onClick={() => onConfirm(5, 'target')}>Confirm</button>}
      </div>
    );
  },
}));
vi.mock('./modals/MoonlightStepResourceModal.jsx', () => ({
  default: function TestModal() { return <div data-testid="moonlight-step-resource-modal">MoonlightStepResourceModal</div>; },
}));
vi.mock('./modals/BulwarkOfForceModal.jsx', () => ({
  default: function TestModal({ onSkip }) {
    return (
      <div data-testid="bulwark-of-force-modal">
        <button data-testid="bulwark-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));
vi.mock('./modals/CoronaEnemySelectionModal.jsx', () => ({
  default: function TestModal({ onSkip }) {
    return (
      <div data-testid="corona-enemy-selection-modal">
        <button data-testid="corona-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));
vi.mock('./modals/RadianceOfDawnModal.jsx', () => ({
  default: function TestModal({ onSkip }) {
    return (
      <div data-testid="radiance-of-dawn-modal">
        <button data-testid="radiance-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));
vi.mock('./modals/MantleOfInspirationModal.jsx', () => ({
  default: function TestModal({ onSkip }) {
    return (
      <div data-testid="mantle-of-inspiration-modal">
        <button data-testid="mantle-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));
vi.mock('./modals/CelestialResilienceModal.jsx', () => ({
  default: function TestModal({ onSkip, onConfirm }) {
    return (
      <div data-testid="celestial-resilience-modal">
        <button data-testid="celestial-resilience-skip" onClick={onSkip}>Skip</button>
        <button data-testid="celestial-resilience-confirm" onClick={() => onConfirm([])}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/VitalityOfTheTreeModal.jsx', () => ({
  default: function TestModal({ onSkip, onConfirm }) {
    return (
      <div data-testid="vitality-of-the-tree-modal">
        <button data-testid="vitality-skip" onClick={onSkip}>Skip</button>
        <button data-testid="vitality-confirm" onClick={() => onConfirm([])}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/InspiringSmiteModal.jsx', () => ({
  default: function TestModal({ onSkip, onConfirm }) {
    return (
      <div data-testid="inspiring-smite-modal">
        <button data-testid="inspiring-smite-skip" onClick={onSkip}>Skip</button>
        <button data-testid="inspiring-smite-confirm" onClick={() => onConfirm([])}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: function TestModal({ title, targets, onTargetSelected, onSkip, confirmLabel, description, showHp }) {
    return (
      <div data-testid="secondary-target-modal">
        <div data-testid="secondary-title">{title}</div>
        {description && <div data-testid="secondary-desc">{description}</div>}
        {showHp && <div data-testid="secondary-show-hp">true</div>}
        {targets.map((target, i) => (
          <label key={i} data-testid={`secondary-target-${target.name}`} onClick={() => onTargetSelected(target.name)}>
            {target.name}
          </label>
        ))}
        <button data-testid="secondary-confirm" onClick={() => onTargetSelected(targets[0]?.name)}>{confirmLabel}</button>
        <button data-testid="secondary-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));
vi.mock('./modals/shared/CreatureSelectionModal.jsx', () => ({
  default: function TestModal({ title, targets, onConfirm, onSkip, confirmLabel, note }) {
    return (
      <div data-testid="creature-selection-modal">
        <div data-testid="creature-title">{title}</div>
        {note && <div data-testid="creature-note">{note}</div>}
        {targets.map((target, i) => (
          <label key={i} data-testid={`creature-target-${target.name}`} onClick={() => onConfirm([target.name])}>
            {target.name}
          </label>
        ))}
        <button data-testid="creature-confirm" onClick={() => onConfirm(targets.map(t => t.name))}>{confirmLabel}</button>
        <button data-testid="creature-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));
vi.mock('../../services/automation/handlers/class-cleric-paladin/bastionOfLawHandler.js', () => ({
  handle: vi.fn().mockResolvedValue(undefined),
  handleSpendDice: vi.fn().mockResolvedValue(undefined),
  handleApply: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/rules/spells/postCastHealService.js', () => ({
  applyStarryChaliceHeal: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../services/automation/handlers/combat/elementalEpitomeHandler.js', () => ({
  handle: vi.fn(),
  handleElementalEpitome: vi.fn(),
  applyResistanceChoice: vi.fn(),
}));
vi.mock('../../services/automation/handlers/combat/destructiveStrideHandler.js', () => ({
  handle: vi.fn(),
  applyDamageTypeChoice: vi.fn(),
  applyTargetChoice: vi.fn(),
  skipTargetChoice: vi.fn(),
}));
vi.mock('../../services/automation/common/oncePerTurn.js', () => ({
  setSkipFlag: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn().mockReturnValue({ total: 5, rolls: [5], modifier: 0 }),
  rollExpressionDoubled: vi.fn().mockReturnValue({ total: 10, rolls: [5, 5], modifier: 0 }),
}));
vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));
vi.mock('./popups/FlurryOfBlowsTargetPopup.jsx', () => ({
  default: function TestModal({ onSkip, onConfirm }) {
    return (
      <div data-testid="flurry-of-blows-popup">
        <button data-testid="flurry-skip" onClick={onSkip}>Skip</button>
        <button data-testid="flurry-confirm" onClick={() => onConfirm('target')}>Confirm</button>
      </div>
    );
  },
}));
// CLA-113 twin (epitome): ElementalEpitomeModal SELF-APPLIES applyResistanceChoice and
// passes the RESULT PAYLOAD to onConfirm — the mock mirrors that verified contract
// (previously it passed a raw type string, pinning the phantom shape that made the
// host-1 confirm handler double-apply and swallow the popup).
vi.mock('./modals/ElementalEpitomeModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="elemental-epitome-modal">
        <button data-testid="epitome-close" onClick={onClose}>Close</button>
        <button data-testid="epitome-confirm" onClick={() => onConfirm({ type: 'automation_info', name: 'Elemental Epitome', description: 'Damage Resistance set to fire.' })}>Confirm</button>
      </div>
    );
  },
}));
// CLA-113: DestructiveStrideModal SELF-APPLIES applyDamageTypeChoice and passes
// the RESULT OBJECT to onConfirm — the mock mirrors that verified contract
// (previously it passed a raw type string, pinning the phantom shape that made
// the host-1 confirm handler double-apply and swallow the picker).
vi.mock('./modals/DestructiveStrideModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="destructive-stride-modal">
        <button data-testid="stride-close" onClick={onClose}>Close</button>
        <button data-testid="stride-confirm" onClick={() => onConfirm({ type: 'modal', modalName: 'destructiveStrideTarget', payload: { action: {}, chosenType: 'Fire', martialArtsDie: 12, targets: [] } })}>Confirm</button>
        <button data-testid="stride-confirm-popup" onClick={() => onConfirm({ type: 'popup', payload: { description: 'done' } })}>ConfirmPopup</button>
      </div>
    );
  },
}));
vi.mock('./modals/shared/RecklessAttackModal.jsx', () => ({
  default: function TestModal({ onConfirm, onCancel, mode }) {
    return (
      <div data-testid="reckless-attack-modal">
        <div data-testid="reckless-mode">{mode}</div>
        <button data-testid="reckless-confirm" onClick={() => onConfirm({}, 'test-choice')}>Confirm</button>
        <button data-testid="reckless-cancel" onClick={() => onCancel()}>Cancel</button>
      </div>
    );
  },
}));
vi.mock('./modals/AnimateDeadModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="animate-dead-modal">
        <button data-testid="animate-dead-close" onClick={onClose}>Close</button>
        <button data-testid="animate-dead-confirm" onClick={() => onConfirm({ zombieCount: 2, skeletonCount: 1 })}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/CreateUndeadModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="create-undead-modal">
        <button data-testid="create-undead-close" onClick={onClose}>Close</button>
        <button data-testid="create-undead-confirm" onClick={() => onConfirm({ ghoulCount: 1 })}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('./modals/SummonSpiritModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm }) {
    return (
      <div data-testid="summon-spirit-modal">
        <button data-testid="summon-spirit-close" onClick={onClose}>Close</button>
        <button data-testid="summon-spirit-confirm" onClick={() => onConfirm('air')}>Confirm</button>
      </div>
    );
  },
}));
vi.mock('../../services/automation/handlers/spells/animateDeadHandler.js', () => ({
  handle: vi.fn(),
  confirmAnimateDead: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/automation/handlers/spells/createUndeadHandler.js', () => ({
  handle: vi.fn(),
  confirmCreateUndead: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/automation/handlers/spells/summonSpiritHandler.js', () => ({
  handle: vi.fn(),
  confirmSummonSpirit: vi.fn().mockResolvedValue(undefined),
}));

// ── Tests ──

describe('CharActionModals — async confirm handlers with setPopupHtml', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── Undead/Spirit summon modal async confirm handlers ──
  // Each wiring is distinct (own modalKey, handler, and selection payload),
  // so each pins its own confirmX(action, playerStats, campaignName, selection)
  // → setPopupHtml(result.payload) contract.

  describe('Undead/Spirit summon modal async confirm handlers', () => {
    const handlers = [
      {
        name: 'AnimateDead',
        modalKey: 'animateDeadModal',
        confirmTestId: 'animate-dead-confirm',
        handlerPath: '../../services/automation/handlers/spells/animateDeadHandler.js',
        mockResult: { payload: '<b>Animate Dead</b><br/>Created 2 zombies' },
        modalPayload: { maxTargets: 3, action: {}, playerStats: {}, campaignName: 'test-campaign' },
        // Selection emitted by the modal mock and forwarded as the 4th argument
        selection: { zombieCount: 2, skeletonCount: 1 },
      },
      {
        name: 'CreateUndead',
        modalKey: 'createUndeadModal',
        confirmTestId: 'create-undead-confirm',
        handlerPath: '../../services/automation/handlers/spells/createUndeadHandler.js',
        mockResult: { payload: '<b>Create Undead</b><br/>Created 1 ghoul' },
        modalPayload: { maxTargets: 3, action: {}, playerStats: {}, campaignName: 'test-campaign' },
        selection: { ghoulCount: 1 },
      },
      {
        name: 'SummonSpirit',
        modalKey: 'summonSpiritModal',
        confirmTestId: 'summon-spirit-confirm',
        handlerPath: '../../services/automation/handlers/spells/summonSpiritHandler.js',
        mockResult: { payload: '<b>Summon Spirit</b><br/>Air spirit summoned' },
        modalPayload: { action: {}, playerStats: {}, campaignName: 'test-campaign' },
        selection: 'air',
      },
    ];

    for (const { name, modalKey, confirmTestId, handlerPath, mockResult, modalPayload, selection } of handlers) {
      it(`${name} confirm closes the modal, forwards the modal selection to confirm${name}, and shows the result popup`, async () => {
        const setPopupHtml = vi.fn();
        const setModalState = vi.fn();
        const handlerModule = await import(handlerPath);
        const confirmHandler = handlerModule[`confirm${name}`];
        confirmHandler.mockResolvedValue(mockResult);

        render(<CharActionModals
          {...createBaseProps({ setPopupHtml })}
          modalState={{ [modalKey]: modalPayload }}
          setModalState={setModalState}
        />);

        fireEvent.click(screen.getByTestId(confirmTestId));

        await waitFor(() => {
          expect(setModalState).toHaveBeenCalledWith({ [modalKey]: null });
          expect(confirmHandler).toHaveBeenCalledWith(
            modalPayload.action,
            modalPayload.playerStats,
            modalPayload.campaignName,
            selection,
          );
          expect(setPopupHtml).toHaveBeenCalledWith(mockResult.payload);
        });
      });
    }
  });

  // ── handleEpitomeConfirm ──

  // CLA-113 twin (epitome): the modal SELF-APPLIES applyResistanceChoice and passes the
  // RESULT PAYLOAD to onConfirm. The host must NOT re-call applyResistanceChoice
  // (double-apply with the payload as chosenType → null at the invalid-type guard → the
  // confirm popup was swallowed). It mounts the payload straight onto the host slot — the
  // CharSpecialActions (host 2) popup-only twin.
  describe('handleEpitomeConfirm (CLA-113 result-payload contract)', () => {
    it('closes the modal and mounts the self-applied payload — no double applyResistanceChoice call', async () => {
      const setPopupHtml = vi.fn();
      const setModalState = vi.fn();
      const { applyResistanceChoice } = await import('../../services/automation/handlers/combat/elementalEpitomeHandler.js');

      render(<CharActionModals
        {...createBaseProps({ setPopupHtml })}
        modalState={{ epitomeModal: { action: {}, playerStats: {}, campaignName: 'test-campaign', currentResistance: 'cold' } }}
        setModalState={setModalState}
      />);

      fireEvent.click(screen.getByTestId('epitome-confirm'));

      await waitFor(() => {
        expect(setModalState).toHaveBeenCalledWith({ epitomeModal: null });
        expect(setPopupHtml).toHaveBeenCalledWith({
          type: 'automation_info',
          name: 'Elemental Epitome',
          description: 'Damage Resistance set to fire.',
        });
      });
      expect(applyResistanceChoice).not.toHaveBeenCalled();
    });
  });

  // ── handleDestructiveStrideConfirm ──

  // CLA-113: the modal SELF-APPLIES applyDamageTypeChoice and passes the RESULT
  // OBJECT to onConfirm. The host must NOT re-call applyDamageTypeChoice
  // (double-apply with the result object as chosenType → null → picker never
  // mounted). It mounts result.payload straight onto the host slot.
  describe('handleDestructiveStrideConfirm (CLA-113 result-object contract)', () => {
    it('mounts the target picker from the self-applied result and closes the source modal — no double applyDamageTypeChoice call', async () => {
      const setModalState = vi.fn();
      const { applyDamageTypeChoice } = await import('../../services/automation/handlers/combat/destructiveStrideHandler.js');

      render(<CharActionModals
        {...createBaseProps()}
        modalState={{ destructiveStrideModal: { action: {}, playerStats: {}, campaignName: 'test-campaign' } }}
        setModalState={setModalState}
      />);

      fireEvent.click(screen.getByTestId('stride-confirm'));

      await waitFor(() => {
        expect(setModalState).toHaveBeenCalledWith({ destructiveStrideModal: null });
        expect(setModalState).toHaveBeenCalledWith({
          destructiveStrideTargetModal: { action: {}, chosenType: 'Fire', martialArtsDie: 12, targets: [] },
        });
      });
      expect(applyDamageTypeChoice).not.toHaveBeenCalled();
    });

    it('closes the source modal and sets popupHtml when the self-applied result is a popup', async () => {
      const setPopupHtml = vi.fn();
      const setModalState = vi.fn();

      render(<CharActionModals
        {...createBaseProps({ setPopupHtml })}
        modalState={{ destructiveStrideModal: { action: {}, playerStats: {}, campaignName: 'test-campaign' } }}
        setModalState={setModalState}
      />);

      fireEvent.click(screen.getByTestId('stride-confirm-popup'));

      await waitFor(() => {
        expect(setModalState).toHaveBeenCalledWith({ destructiveStrideModal: null });
        expect(setPopupHtml).toHaveBeenCalledWith({ description: 'done' });
      });
    });
  });

  // ── handleDestructiveStrideTargetConfirm / Skip ──
  // CLA-113 parity: applyTargetChoice takes a single OBJECT and surfaces the
  // handler payload as a popup. The SKIP leg is the #567 zero-write mirror —
  // it commits nothing (see its own describe below).

  describe('handleDestructiveStrideTargetConfirm', () => {
    it('confirms the selected target with the CLA-113 object signature, closes the picker, and shows the payload popup', async () => {
      const setPopupHtml = vi.fn();
      const setModalState = vi.fn();
      const { applyTargetChoice } = await import('../../services/automation/handlers/combat/destructiveStrideHandler.js');
      applyTargetChoice.mockResolvedValue({ payload: 'Target damage applied' });

      render(<CharActionModals
        {...createBaseProps({ setPopupHtml })}
        modalState={{ destructiveStrideTargetModal: { targets: [{ name: 'Goblin' }], action: {}, chosenType: 'fire', martialArtsDie: 4 } }}
        setModalState={setModalState}
      />);

      fireEvent.click(screen.getByTestId('secondary-confirm'));

      await waitFor(() => {
        expect(setModalState).toHaveBeenCalledWith({ destructiveStrideTargetModal: null });
        // Single-object argument (toHaveBeenCalledWith pins the exact arity):
        expect(applyTargetChoice).toHaveBeenCalledWith({
          action: {},
          playerStats: { name: 'Test Character' },
          campaignName: 'test-campaign',
          targetName: 'Goblin',
          chosenType: 'fire',
          martialArtsDie: 4,
        });
        expect(setPopupHtml).toHaveBeenCalledWith('Target damage applied');
      });
    });
  });

  // ── handleDestructiveStrideTargetSkip ──

  // #567 scan fix #1 (no-legacy flip — the old pin honestly encoded the
  // duplicate-commit wiring): the type-picker stage already committed the
  // activation via applyDamageTypeChoice, so the picker skip must be a
  // ZERO-WRITE raw clear — the CharSpecialActions (host 2) mirror shape.
  // Re-running skipTargetChoice here double-committed (second "no target
  // chosen" ability_use row — false at this stage — second addExpiration arm
  // from grantStrideSpeedBuff, misleading popup). The legit skip lane is
  // inside DestructiveStrideModal (pre-commit), pinned by its own test.
  describe('handleDestructiveStrideTargetSkip', () => {
    it('closes the picker with ZERO writes — no skipTargetChoice re-commit, no audit writer, no popup', async () => {
      const setPopupHtml = vi.fn();
      const setModalState = vi.fn();
      const { skipTargetChoice, applyDamageTypeChoice, applyTargetChoice } = await import('../../services/automation/handlers/combat/destructiveStrideHandler.js');
      skipTargetChoice.mockResolvedValue({ payload: 'Skipped' });

      render(<CharActionModals
        {...createBaseProps({ setPopupHtml })}
        modalState={{ destructiveStrideTargetModal: { targets: [{ name: 'Goblin' }], action: {}, chosenType: 'fire', martialArtsDie: 4 } }}
        setModalState={setModalState}
      />);

      fireEvent.click(screen.getByTestId('secondary-skip'));

      await waitFor(() => {
        expect(setModalState).toHaveBeenCalledWith({ destructiveStrideTargetModal: null });
      });
      // Zero-write mirror: NO service call of any kind — the three handler
      // exports are the only audit/buff writers, so "not called" IS the
      // no-addEntry-row / no-addExpiration-arm guarantee at this layer.
      // Mutant-discriminating: restoring the old skipTargetChoice wiring
      // fails all four not-called pins below.
      expect(skipTargetChoice).not.toHaveBeenCalled();
      expect(applyDamageTypeChoice).not.toHaveBeenCalled();
      expect(applyTargetChoice).not.toHaveBeenCalled();
      expect(setPopupHtml).not.toHaveBeenCalled();
    });
  });
});
