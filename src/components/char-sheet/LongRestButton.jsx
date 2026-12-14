
import { applyLongRest } from '../../services/rules/effects/restRules.js'
import { hasTranceTrait } from '../../services/rules/effects/tranceRules.js'
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js'
import { addEntry } from '../../services/ui/logService.js'
import CreatureSelectionModal from './modals/shared/CreatureSelectionModal.jsx'
import React from 'react'

function LongRestButton({ playerStats, campaignName, onLongRest }) {
  const hasTrance = hasTranceTrait(playerStats)
  const [celestialResilienceModal, setCelestialResilienceModal] = React.useState(null)
  // In-flight double-click latch (run2#1976, confirmStartedRef idiom): one
  // click = at most one long rest. Held from click until the flow SETTLES —
  // the normal path's onLongRest tail, or the Celestial Resilience modal's
  // confirm/skip when the grant defers the rest. The settle itself releases
  // the latch (never a timer), so both a settled rest and a rejected rest
  // re-arm the button for the next one.
  const restInFlightRef = React.useRef(false)

  const handleCelestialResilienceConfirm = async (selectedAllies) => {
    if (!celestialResilienceModal) return;
    const { allyTempHp, creatureTargets } = celestialResilienceModal;
    for (const allyName of selectedAllies) {
      const ally = creatureTargets.find(a => a.name === allyName);
      if (!ally) continue;
      setTempHp(ally.name, allyTempHp, campaignName);
    }
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: 'Celestial Resilience',
      description: `${playerStats.name} grants ${allyTempHp} temporary hit points to ${selectedAllies.join(', ')}.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[celestialResilience] Error logging:', e); });
    setCelestialResilienceModal(null);
    onLongRest && onLongRest();
    restInFlightRef.current = false; // the modal settle releases the latch
  };

  const handleCelestialResilienceSkip = () => {
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: 'Celestial Resilience',
      description: `${playerStats.name} skipped ally selection for Celestial Resilience (long rest).`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[celestialResilience] Error logging:', e); });
    setCelestialResilienceModal(null);
    onLongRest && onLongRest();
    restInFlightRef.current = false; // the modal settle releases the latch
  };

  const handleLongRest = async () => {
    if (restInFlightRef.current) return; // in-flight double-click guard
    restInFlightRef.current = true;
    try {
      const result = await applyLongRest(playerStats, campaignName)
      if (result?.celestialResilienceAllies) {
        setCelestialResilienceModal({
          ...result.celestialResilienceAllies,
          playerStats,
          campaignName
        });
        return; // the picker owns the settle now: confirm/skip releases the latch
      }
      onLongRest && onLongRest();
      restInFlightRef.current = false;
    } catch (e) {
      // A rejected rest releases the latch (a failure never bricks the
      // button) and propagates exactly as the pre-latch handler did.
      restInFlightRef.current = false;
      throw e;
    }
   };

  return (
    <>
      <button className="char-btn ct-btn" onClick={handleLongRest} title={hasTrance ? "Long Rest (4 hours): restore all HP, spell slots, hit dice, and class resources" : "Long Rest: restore all HP, spell slots, hit dice, and class resources"}>
        <i className="fas fa-bed"></i> Long Rest{hasTrance ? ' (4 hours)' : ''}
      </button>
      {celestialResilienceModal && (
        <CreatureSelectionModal
          title="Celestial Resilience"
          icon="fa-shield-heart"
          targets={celestialResilienceModal.creatureTargets}
          maxTargets={celestialResilienceModal.maxTargets}
          description={`Choose up to ${celestialResilienceModal.maxTargets} allies to gain temporary hit points from your Celestial Resilience.`}
          note={`You gain ${celestialResilienceModal.selfTempHp} temporary hit points. Each selected ally gains ${celestialResilienceModal.allyTempHp} temporary hit points.`}
          confirmLabel="Grant Resilience"
          confirmIcon="fa-shield-heart"
          onConfirm={handleCelestialResilienceConfirm}
          onSkip={handleCelestialResilienceSkip}
        />
      )}
    </>
  );
}

export default LongRestButton;
