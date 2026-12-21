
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
    // Real re-entry guard (fixpass#520 M4 — the partial latch made whole): this
    // confirm IS the picker settle that releases the rest latch, so a same-tick
    // re-entry (sync-shaped lane: the second call runs before React flushes the
    // picker unmount — a raw double-dispatch, the #511 mutant shape) arrives
    // AFTER the first call released the latch. The released latch is the
    // stale-entry signal: stand down. A legitimate first confirm always runs
    // while the rest is in flight — handleLongRest arms the latch before the
    // picker opens and holds it across the dwell ("the picker owns the settle").
    if (!restInFlightRef.current) return;
    const { allyTempHp, creatureTargets } = celestialResilienceModal;
    for (const allyName of selectedAllies) {
      const ally = creatureTargets.find(a => a.name === allyName);
      if (!ally) continue;
      setTempHp(ally.name, allyTempHp, campaignName);
      // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
      // digest #7): PER-TARGET grant rows — the temp_hp class stamps ONE
      // recipient per row (the summary-row shape can't carry the family's
      // stamps).
      addEntry(campaignName, {
        type: 'temp_hp',
        targetName: ally.name,
        amount: allyTempHp,
        sourceName: 'Celestial Resilience',
        description: `${playerStats.name} grants ${allyTempHp} temporary hit points to ${ally.name}.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error('[celestialResilience] Error logging:', e); });
    }
    setCelestialResilienceModal(null);
    onLongRest && onLongRest();
    restInFlightRef.current = false; // the modal settle releases the latch
  };

  const handleCelestialResilienceSkip = () => {
    // Skip-lane re-entry guard (fixpass#526 — the skip twin of the #520 M4(b)
    // guard on the confirm handler above): this skip IS the picker settle that
    // releases the rest latch, so a same-tick stale re-entry (raw double-
    // dispatch, the #511 mutant shape) arrives AFTER the first call released
    // the latch. The released latch is the stale-entry signal: stand down (the
    // double-skip mutant duplicated this "skipped" audit row). A legitimate
    // first skip always runs while the rest is in flight — handleLongRest arms
    // the latch before the picker opens and holds it across the dwell.
    if (!restInFlightRef.current) return;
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
