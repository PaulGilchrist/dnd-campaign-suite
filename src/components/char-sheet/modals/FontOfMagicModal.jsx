
import React from 'react'
import { addStorageChangeListener, getRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js'
import { getClassFeatures } from '../../../services/character/classFeatures.js'
import './FontOfMagicModal.css'

const COSTS_2024 = [0, 2, 3, 4, 5, 6];

function getSlotCosts(playerStats) {
  if (playerStats.rules === '2024') return COSTS_2024;
  const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
  const costs = classLevel?.class_specific?.creating_spell_slots || [];
  const byLevel = [0, 0, 0, 0, 0, 0];
  costs.forEach(c => { if (c.spell_slot_level <= 5) byLevel[c.spell_slot_level] = c.sorcery_point_cost; });
  return byLevel;
}

const SLOT_LEVELS = [1, 2, 3, 4, 5];

function computeMaxSlots(playerStats) {
  const maxSlots = {};
  SLOT_LEVELS.forEach(lvl => {
    maxSlots[lvl] = playerStats.spellAbilities?.[`spell_slots_level_${lvl}`] || 0;
  });
  return maxSlots;
}

// Live runtime reads — shared by the render-time face AND the commit-time
// re-read so both lanes derive the same numbers from the same source
// (single source of truth; the 12decd2f8 stale-dwell idiom — the
// ResourcePoolModal / MoonlightStepResourceModal / WildCompanionModal
// templates).
function readCurrentSP(name, maxSP) {
  const stored = getRuntimeValue(name, 'sorceryPoints');
  return stored != null ? Number(stored) : maxSP;
}

function readCurrentSlots(name, maxSlots) {
  const slots = {};
  for (let lvl = 1; lvl <= 5; lvl++) {
    const stored = getRuntimeValue(name, `spell_slots_level_${lvl}`);
    slots[lvl] = stored != null ? Math.min(maxSlots[lvl], Number(stored)) : maxSlots[lvl];
  }
  return slots;
}

// Conversion arithmetic + gate — ONE predicate shared by the render-time face
// and the commit-time re-read: the render-time gate only polices the render
// that produced the button, so the commit re-runs the SAME gate against the
// live buckets before writing.
function computeConversion(currentSP, currentSlots, deltas, maxSlots) {
  const { netSPChange, toSP, toSlots } = deltas;
  const finalSP = currentSP + netSPChange;
  const finalSlots = {};
  for (let lvl = 1; lvl <= 5; lvl++) {
    finalSlots[lvl] = currentSlots[lvl] - (toSP[lvl] || 0) + (toSlots[lvl] || 0);
  }
  const canApply = netSPChange !== 0 && finalSP >= 0 &&
    [1, 2, 3, 4, 5].every(lvl => toSP[lvl] <= currentSlots[lvl]) &&
    [1, 2, 3, 4, 5].every(lvl => finalSlots[lvl] >= 0 && finalSlots[lvl] <= maxSlots[lvl]);
  return { finalSP, finalSlots, canApply };
}

function FontOfMagicModal({ playerStats, campaignName, onClose }) {
  const name = playerStats.name;
  const maxSlots = computeMaxSlots(playerStats);
  const slotCosts = getSlotCosts(playerStats);

  const maxSP = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
  const currentSP = readCurrentSP(name, maxSP);
  const currentSlots = readCurrentSlots(name, maxSlots);
  const [toSP, setToSP] = React.useState({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  const [toSlots, setToSlots] = React.useState({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

  // Live-adoption (the 52e60a1aa open-modal echo era, ResourcePoolModal's
  // 12decd2f8 idiom): the modal may dwell across an external seam — a cast
  // (spellCastHandler slot spend) or a metamagic spend (useMetamagic) on
  // another tab/device rewrites this character's pool and slot buckets and the
  // change-<campaign>-<char> echo lands in the client mirror. Any bucket
  // change re-renders so the render-time reads above re-anchor every face
  // (summary, Available column, input maxes) immediately.
  const [, setStoreTick] = React.useState(0);
  React.useEffect(() => {
    const reReadHandler = () => setStoreTick(t => t + 1);
    const removeListener = addStorageChangeListener(name, reReadHandler);
    return () => removeListener();
  }, [name]);

  const totalSPGained = Object.entries(toSP).reduce((sum, [lvl, count]) => sum + Number(lvl) * count, 0);
  const totalSPCost = Object.entries(toSlots).reduce((sum, [lvl, count]) => sum + slotCosts[Number(lvl)] * count, 0);
  const netSPChange = totalSPGained - totalSPCost;
  const { finalSP, canApply } = computeConversion(currentSP, currentSlots, { netSPChange, toSP, toSlots }, maxSlots);

  // Stale-dwell commit guard (the 12decd2f8 family — ResourcePoolModal /
  // MoonlightStepResourceModal / WildCompanionModal templates, bug-
  // resourcepool-siblings-stale-dwell-commit-revives-spend-hazards): the
  // commit writes ABSOLUTE final values, so a mid-dwell external write (a
  // cast consuming the very slots on offer, a metamagic spend on another
  // device — the echo can lag the press) would be STOMPED by the render-
  // closure absolutes. Re-read the live buckets at commit time, re-run the
  // same gate, and on refusal write NOTHING — zero batch, zero event, no
  // close, modal stays open; the tick re-render flips the faces to the
  // honest copy. Commits write from the live values so a fresher bucket is
  // never stomped.
  const refuseStaleCommit = () => setStoreTick(t => t + 1);

  // Same-tick double-press latch (ShieldBashChoiceModal fixpass#481 family
  // idiom — 2026-12-17 #540-scan adjudication HEAD 2): handleApply is a sync
  // commit — setRuntimeBatch mirror-writes in-tick and fire-and-forgets the
  // PATCH, the CustomEvent fires, onClose fires unconditionally, and the host
  // (CharActionModals fontOfMagic gate) unmounts this modal on the same beat.
  // Without the latch a same-tick double-press re-fires the commit over the
  // pre-unmount window (duplicate sorcery-points-updated CustomEvent + the
  // cosmetic double-dispatch ride along — B-sev-4 class). Set AFTER the
  // stale-dwell refuse gate: a refusal spends nothing and leaves the press
  // re-armable. Release assessment (#519 discipline): nothing here can reject
  // — setRuntimeBatch mirror-writes sync and fire-and-forgets the PATCH,
  // there is NO log leg at all, and onClose is unconditional — and NO retry
  // face exists (the host unmounts) → the latch HOLDS with no release leg.
  const [dispatched, setDispatched] = React.useState(false);
  const dispatchedRef = React.useRef(false);

  const handleApply = () => {
    if (!canApply || dispatchedRef.current) return;
    const live = computeConversion(
      readCurrentSP(name, maxSP),
      readCurrentSlots(name, maxSlots),
      { netSPChange, toSP, toSlots },
      maxSlots
    );
    if (!live.canApply) {
      refuseStaleCommit();
      return;
    }
    dispatchedRef.current = true;
    setDispatched(true);
    const updates = { sorceryPoints: live.finalSP };
    for (let lvl = 1; lvl <= 5; lvl++) {
      updates[`spell_slots_level_${lvl}`] = live.finalSlots[lvl];
    }
    setRuntimeBatch(name, updates, campaignName);
    window.dispatchEvent(new CustomEvent('sorcery-points-updated'));
    onClose();
  };

  React.useEffect(() => {
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div className="font-of-magic-overlay no-print">
      <div className="font-of-magic-modal">
        <h3><i className="fas fa-fire"></i> Font of Magic</h3>
        <p className="font-of-magic-subtitle">Bonus Action &mdash; Convert between spell slots and sorcery points</p>

        <div className="font-of-magic-summary">
          <span><b>Sorcery Points:</b> {currentSP} &rarr; <span className={finalSP >= 0 ? 'stat--buffed' : 'stat--penalized'}>{finalSP}</span></span>
        </div>

        <div className="font-of-magic-section">
          <h4>Convert Spell Slots to Sorcery Points</h4>
          <p className="font-of-magic-hint">Gain SP equal to the slot&rsquo;s level per slot expended.</p>
          <table className="font-of-magic-table">
            <thead>
              <tr><th>Level</th><th>Available</th><th>Convert</th><th>SP Gained</th></tr>
            </thead>
            <tbody>
              {[1, 2, 3, 4, 5].map(lvl => (
                <tr key={`toSP-${lvl}`}>
                  <td>{lvl}</td>
                  <td>{currentSlots[lvl]} / {maxSlots[lvl]}</td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      max={currentSlots[lvl]}
                      value={toSP[lvl]}
                      onChange={e => {
                        const raw = Math.max(0, Math.min(currentSlots[lvl], Number(e.target.value) || 0));
                        setToSP(prev => ({ ...prev, [lvl]: raw }));
                      }}
                    />
                  </td>
                  <td>+{toSP[lvl] * lvl}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="font-of-magic-total"><b>Total SP gained:</b> +{totalSPGained}</div>
        </div>

        <div className="font-of-magic-section">
          <h4>Convert Sorcery Points to Spell Slots</h4>
          <p className="font-of-magic-hint">Cost per slot shown. Created slots vanish after a Long Rest.</p>
          <table className="font-of-magic-table">
            <thead>
              <tr><th>Level</th><th>SP Cost</th><th>Create</th><th>SP Cost</th></tr>
            </thead>
            <tbody>
              {[1, 2, 3, 4, 5].map(lvl => (
                <tr key={`toSlots-${lvl}`}>
                  <td>{lvl}</td>
                  <td>{slotCosts[lvl]} SP</td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      max={maxSlots[lvl]}
                      value={toSlots[lvl]}
                      onChange={e => {
                        const raw = Math.max(0, Math.min(maxSlots[lvl], Number(e.target.value) || 0));
                        setToSlots(prev => ({ ...prev, [lvl]: raw }));
                      }}
                    />
                  </td>
                  <td>-{toSlots[lvl] * slotCosts[lvl]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="font-of-magic-total"><b>Total SP cost:</b> -{totalSPCost}</div>
        </div>

        {/* Family committed-note (generic face): the committed dispatch is
            why both footer faces are inert. */}
        {dispatched && (
          <p className="sp-note">
            Effects are being applied — this choice is already committed.
          </p>
        )}

        <div className="font-of-magic-actions">
          <button className="char-btn ct-btn ct-btn-primary" onClick={handleApply} disabled={!canApply || dispatched}>
            <i className="fa-solid fa-check"></i> Apply Conversion
          </button>
          <button className="char-btn ct-btn" onClick={onClose} disabled={dispatched}>
            <i className="fa-solid fa-times"></i> Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export default FontOfMagicModal;
